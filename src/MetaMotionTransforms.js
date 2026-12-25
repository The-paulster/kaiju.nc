// Role: FANUC Series 0i-F coordinate transforms — polar coordinates (G16/G15),
// programmable mirror image (G51.1/G50.1), scaling (G51/G50), and coordinate
// rotation (G68/G69). Rewrites each block's words into tool coordinates before
// motion and cycle evaluation. Pure math; no VS Code APIs.
const { metaText } = require("./MetaText");
const { G_CODE_OPERATIONS, G_CODE_OPERATION_DEFINITIONS } = require("./MetaGCodeDialect");

const LETTERS = ["X", "Y", "Z"];
const IDENTITY = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1]
];

// How a whole-number P, I, J or K is read: in steps of 0.00001 or 0.001 (the control's
// parameter), or as the factor itself (Haas). `isSet` is whether the machine says.
const SCALING_UNITS = Object.freeze({ hundredThousandth: 0.00001, thousandth: 0.001, factor: 1 });
const DEFAULT_SCALING = Object.freeze({
	unit: 0.00001,
	isSet: false,
	perAxis: false, // P scales all axes alike
	x: true,
	y: true,
	z: true
});
// More holes than this in one block is a mistake, which the cycle itself reports.
const MAX_REPEATED_SITES = 1000;

function createTransformState() {
	return {
		polar: null,
		mirror: null,
		scaling: null,
		rotation: null,
		motion: undefined,
		absoluteFirst: [false, false, false]
	};
}

function cloneCentre(c) {
	return c ? { given: [...c.given], place: [...c.place], pending: [...c.pending] } : null;
}

function cloneTransformState(t) {
	if (!t) return createTransformState();
	return {
		polar: t.polar ? { ...t.polar } : null,
		mirror: t.mirror ? { axes: [...t.mirror.axes], centre: cloneCentre(t.mirror.centre) } : null,
		scaling: t.scaling ? { factor: [...t.scaling.factor], centre: cloneCentre(t.scaling.centre) } : null,
		rotation: t.rotation ? { plane: t.rotation.plane, degrees: t.rotation.degrees, centre: cloneCentre(t.rotation.centre) } : null,
		motion: t.motion,
		absoluteFirst: [...(t.absoluteFirst || [false, false, false])]
	};
}

function linear(m, x) {
	return [0, 1, 2].map(i => {
		let sum = 0;
		for (let j = 0; j < 3; j++) {
			if (m[i][j] !== 0) sum += m[i][j] * x[j];
		}
		return sum;
	});
}

function diagonal(d) {
	return [
		[d[0], 0, 0],
		[0, d[1], 0],
		[0, 0, d[2]]
	];
}

function transpose(m) {
	return [
		[m[0][0], m[1][0], m[2][0]],
		[m[0][1], m[1][1], m[2][1]],
		[m[0][2], m[1][2], m[2][2]]
	];
}

function affineAbout(m, c) {
	const mc = linear(m, c);
	return { m, t: [c[0] - mc[0], c[1] - mc[1], c[2] - mc[2]] };
}

function affineApply(a, x) {
	const l = linear(a.m, x);
	return [l[0] + a.t[0], l[1] + a.t[1], l[2] + a.t[2]];
}

function affineAfter(second, first) {
	const m = [0, 1, 2].map(i => [0, 1, 2].map(j => {
		let sum = 0;
		for (let k = 0; k < 3; k++) {
			if (second.m[i][k] !== 0 && first.m[k][j] !== 0) sum += second.m[i][k] * first.m[k][j];
		}
		return sum;
	}));
	const lt = linear(second.m, first.t);
	return { m, t: [lt[0] + second.t[0], lt[1] + second.t[1], lt[2] + second.t[2]] };
}

function sinCosDeg(degrees) {
	const quarter = degrees / 90;
	if (quarter === Math.round(quarter)) {
		const q = ((Math.round(quarter) % 4) + 4) % 4;
		if (q === 0) return [0, 1];
		if (q === 1) return [1, 0];
		if (q === 2) return [0, -1];
		return [-1, 0];
	}
	const rad = degrees * Math.PI / 180;
	return [Math.sin(rad), Math.cos(rad)];
}

// Plane's (u, v) axes in standard order: xy -> (0,1), xz -> (0,2), yz -> (1,2).
function planeAxes(plane) {
	if (plane === "xz") return [0, 2];
	if (plane === "yz") return [1, 2];
	return [0, 1];
}

// FANUC's polar/rotation order: G17 X-Y, G18 Z-X, G19 Y-Z.
function fanucAxes(plane) {
	if (plane === "xz") return [2, 0];
	if (plane === "yz") return [1, 2];
	return [0, 1];
}

function turnMatrix(plane, degrees) {
	const [i, j] = fanucAxes(plane);
	const [s, c] = sinCosDeg(degrees);
	const m = [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1]
	];
	m[i][i] = c;
	m[i][j] = -s;
	m[j][i] = s;
	m[j][j] = c;
	return m;
}

function axesOf(plane) {
	const [u, v] = planeAxes(plane);
	return [0 === u || 0 === v, 1 === u || 1 === v, 2 === u || 2 === v];
}

function isTransformOn(t) {
	return Boolean(t.mirror || t.scaling || t.rotation);
}

function getStages(t) {
	const stages = [];
	if (t.mirror) {
		const d = diagonal(t.mirror.axes.map(a => a ? -1 : 1));
		stages.push([d, d, t.mirror.centre]);
	}
	if (t.scaling) {
		stages.push([diagonal(t.scaling.factor), diagonal(t.scaling.factor.map(f => 1 / f)), t.scaling.centre]);
	}
	if (t.rotation) {
		const m = turnMatrix(t.rotation.plane, t.rotation.degrees);
		stages.push([m, transpose(m), t.rotation.centre]);
	}
	return stages;
}

function computeChain(t) {
	let forward = { m: IDENTITY, t: [0, 0, 0] };
	let back = { m: IDENTITY, t: [0, 0, 0] };
	for (const [m, inverse, c] of getStages(t)) {
		const given = affineApply(forward, c.given);
		const centre = [0, 1, 2].map(k => c.pending[k] ? c.place[k] : given[k]);
		forward = affineAfter(affineAbout(m, centre), forward);
		back = affineAfter(back, affineAbout(inverse, centre));
	}
	return [forward, back];
}

function settleCentres(t, absolute) {
	for (const stage of [t.mirror, t.scaling]) {
		if (!stage) continue;
		for (let k = 0; k < 3; k++) {
			if (absolute[k]) stage.centre.pending[k] = false;
		}
	}
	if (t.rotation) {
		const inPlane = axesOf(t.rotation.plane);
		if ([0, 1, 2].some(k => inPlane[k] && absolute[k])) {
			t.rotation.centre.pending = [false, false, false];
		}
	}
}

function checkInPlane(m, plane) {
	const [u, v] = planeAxes(plane);
	for (const k of [u, v]) {
		if (Number.isNaN(m[k][k])) {
			return { warning: metaText("A move on {0} under G51 has no magnification ({1}).", LETTERS[k], ["I", "J", "K"][k]) };
		}
	}
	const w = 3 - u - v;
	if (m[w][u] !== 0 || m[w][v] !== 0 || m[u][w] !== 0 || m[v][w] !== 0) {
		return { warning: metaText("Arc or corner in another plane than the coordinate rotation (G68) is not applied.") };
	}
	const a = [m[u][u], m[v][u]];
	const b = [m[u][v], m[v][v]];
	const aa = a[0] * a[0] + a[1] * a[1];
	const bb = b[0] * b[0] + b[1] * b[1];
	const ab = a[0] * b[0] + a[1] * b[1];
	if (Math.abs(aa - bb) > 1e-12 * aa || Math.abs(ab) > 1e-12 * aa) {
		return { warning: metaText("Arc or corner under unequal axis scaling (G51) is not applied.") };
	}
	const det = a[0] * b[1] - a[1] * b[0];
	return { flipped: det < 0, scale: Math.sqrt(Math.abs(det)) };
}

function lastValue(words, letter) {
	for (let i = words.length - 1; i >= 0; i--) {
		if (words[i].letter === letter && Number.isFinite(words[i].value)) return words[i].value;
	}
	return undefined;
}

function hasLetter(words, letter) {
	return words.some(w => w.letter === letter);
}

function setWordValue(words, letter, value) {
	let kept = false;
	for (let i = words.length - 1; i >= 0; i--) {
		if (words[i].letter !== letter) continue;
		if (!kept) {
			words[i] = { ...words[i], value };
			kept = true;
		} else {
			words.splice(i, 1);
		}
	}
	if (!kept) words.push({ letter, value, raw: String(value) });
}

function getScalingConfig(options) {
	const s = options && options.scaling;
	if (!s || typeof s !== "object") return DEFAULT_SCALING;
	const unit = SCALING_UNITS[s.unit] ?? (Object.values(SCALING_UNITS).includes(s.unit) ? s.unit : undefined);
	return {
		unit: unit ?? DEFAULT_SCALING.unit,
		isSet: unit !== undefined,
		perAxis: Boolean(s.perAxis),
		x: s.x !== false,
		y: s.y !== false,
		z: s.z !== false
	};
}

// A magnification as a factor. One written with a decimal point, or that isn't whole, is
// the factor itself on every control that takes it.
const SMALLEST_STEPPED_SCALE = 0.01;

function readFactor(word, unit) {
	const raw = String(word.raw).trim();
	// P#1 has no decimal point to go by: a whole number there is steps where that gives a scale
	// anyone would use, so 150000 is 1.5 and 2 is 2.
	const isValueOnly = !/^[-+]?\s*[\d.]+$/.test(raw) && Math.abs(word.value * unit) < SMALLEST_STEPPED_SCALE;
	const isWritten = /^[-+]?\s*(?:\d+\.\d*|\.\d+)$/.test(raw) || !Number.isInteger(word.value) || isValueOnly;
	return { factor: isWritten ? word.value : word.value * unit, isStepped: !isWritten };
}

function lastWordOf(words, letter) {
	return words.findLast(word => word.letter === letter && Number.isFinite(word.value));
}

// Where a tool position is in the program's own coordinates, before the transforms.
function toProgramPosition(t, place) {
	return t && isTransformOn(t) ? affineApply(computeChain(t)[1], place) : place;
}

const REFUSABLE = Object.freeze({
	rotation: G_CODE_OPERATIONS.ROTATION_ON, scaling: G_CODE_OPERATIONS.SCALING_ON,
	mirror: G_CODE_OPERATIONS.MIRROR_ON, polarCoordinates: G_CODE_OPERATIONS.POLAR_COORDINATES_ON
});

function isIdle(x, motionCode, state) {
	return !x.polar && !isTransformOn(x) && !x.absoluteFirst.some(Boolean) && x.motion === (Number.isFinite(motionCode) ? motionCode : state.motionCode);
}

// Whether a block without a transform's own code passes through unchanged, as nearly all do.
function passesUnchanged(motionCode, state) {
	const x = state.transformState;
	if (!x) return false;
	if (Number.isFinite(motionCode)) x.motion = motionCode;
	return isIdle(x, motionCode, state);
}

// Rewrites `words` in place for active coordinate transforms on a mill. Returns
// { turnedOn, transformMotionCode, warnings, refused, sites }: `refused` are the kinds of
// transform the block asks for but that aren't applied, and `sites` the holes of a repeated
// cycle that don't lie one step apart.
function transformBlockWords(words, motionCode, matches, state, options, helpers) {
	const refused = [];
	const result = transformBlock(words, motionCode, matches, state, options, helpers, refused);
	return { ...result, refused };
}

function transformBlock(words, motionCode, matches, state, options, helpers, refused) {
	const warnings = [];
	const refuse = (kind, message) => {
		warnings.push(message);
		if (!refused.includes(kind)) refused.push(kind);
	};
	if (options.machineMode !== "mill") return { turnedOn: false, transformMotionCode: undefined, warnings };
	if (!state.transformState) state.transformState = createTransformState();
	const x = state.transformState;
	const hasOp = op => matches.some(m => m.operation === op);
	const programmed = Number.isFinite(motionCode) ? motionCode : x.motion;
	x.motion = programmed;

	const isTransformMatch = matches.some(m => {
		const def = G_CODE_OPERATION_DEFINITIONS[m.operation];
		return def && def.transform && def.transform !== "tiltedPlane";
	});
	if (!isTransformMatch && isIdle(x, motionCode, state)) return { turnedOn: false, transformMotionCode: undefined, warnings };

	let blockPlane;
	for (const m of matches) {
		if (m.operation === G_CODE_OPERATIONS.PLANE_XY) blockPlane = "xy";
		else if (m.operation === G_CODE_OPERATIONS.PLANE_XZ) blockPlane = "xz";
		else if (m.operation === G_CODE_OPERATIONS.PLANE_YZ) blockPlane = "yz";
	}
	const plane = blockPlane || state.arcPlane || "xy";
	const incremental = hasOp(G_CODE_OPERATIONS.DISTANCE_INCREMENTAL) ? true
		: hasOp(G_CODE_OPERATIONS.DISTANCE_ABSOLUTE) ? false
			: state.distanceMode === "incremental";

	if (state.tiltedPlane) {
		for (const kind of ["rotation", "polarCoordinates"]) {
			const match = matches.find(m => m.operation === REFUSABLE[kind]);
			if (match) refuse(kind, metaText("G{0} inside a tilted working plane is not applied.", match.code));
		}
		if (refused.length) return { turnedOn: true, transformMotionCode: undefined, warnings };
	}

	// Where the tool is, in the frame this block's own words are in.
	const placed = helpers.getPosition ? helpers.getPosition(matches) : state.position;
	const place = ["x", "y", "z"].map(axis => Number.isFinite(placed[axis]) ? placed[axis] : NaN);

	// 1. Cancellations (last-given first: rotation -> scaling -> mirror -> polar).
	if (hasOp(G_CODE_OPERATIONS.ROTATION_OFF)) {
		if (x.rotation) {
			const inPlane = axesOf(x.rotation.plane);
			for (let k = 0; k < 3; k++) x.absoluteFirst[k] = x.absoluteFirst[k] || inPlane[k];
			x.rotation = null;
		}
	}
	if (hasOp(G_CODE_OPERATIONS.SCALING_OFF)) {
		if (x.rotation) warnings.push(metaText("G50 with coordinate rotation (G68) on: FANUC expects rotation ended (G69) before scaling."));
		if (x.scaling) {
			for (let k = 0; k < 3; k++) {
				if (x.scaling.factor[k] !== 1) x.absoluteFirst[k] = true;
			}
			x.scaling = null;
		}
	}
	if (hasOp(G_CODE_OPERATIONS.MIRROR_OFF)) {
		if (x.rotation || x.scaling) warnings.push(metaText("G50.1 with scaling (G51) or coordinate rotation (G68) on: FANUC expects them ended before the mirror image."));
		const named = LETTERS.map(l => hasLetter(words, l));
		if (x.mirror) {
			if (!named.some(Boolean)) {
				// Bare G50.1 cancels all mirrored axes cleanly in editor preview.
				for (let k = 0; k < 3; k++) {
					if (x.mirror.axes[k]) x.absoluteFirst[k] = true;
				}
				x.mirror = null;
			} else {
				for (let k = 0; k < 3; k++) {
					if (named[k] && x.mirror.axes[k]) {
						x.mirror.axes[k] = false;
						x.mirror.centre.given[k] = 0;
						x.mirror.centre.pending[k] = false;
						x.absoluteFirst[k] = true;
					}
				}
				if (!x.mirror.axes.some(Boolean)) x.mirror = null;
			}
		}
	}
	if (hasOp(G_CODE_OPERATIONS.POLAR_COORDINATES_OFF)) {
		x.polar = null;
	}

	// 2. Activations (mirror -> scaling -> rotation -> polar).
	let turnedOn = false;
	if (hasOp(G_CODE_OPERATIONS.MIRROR_ON)) {
		turnedOn = true;
		if (x.scaling || x.rotation) {
			refuse("mirror", metaText("G51.1 with scaling (G51) or coordinate rotation (G68) on: FANUC expects the mirror image given first."));
		} else {
			const at = LETTERS.map(l => lastValue(words, l));
			if (!at.some(Number.isFinite)) {
				refuse("mirror", metaText("G51.1 names no axis to mirror."));
			} else {
				const programmedPos = affineApply(computeChain(x)[1], place);
				if (!x.mirror) {
					x.mirror = { axes: [false, false, false], centre: { given: [0, 0, 0], place: [0, 0, 0], pending: [false, false, false] } };
				}
				for (let k = 0; k < 3; k++) {
					if (!Number.isFinite(at[k])) continue;
					x.mirror.axes[k] = true;
					x.mirror.centre.given[k] = at[k];
					x.mirror.centre.place[k] = programmedPos[k];
					x.mirror.centre.pending[k] = true;
				}
			}
		}
	}
	if (hasOp(G_CODE_OPERATIONS.SCALING_ON)) {
		turnedOn = true;
		if (x.scaling || x.rotation) {
			refuse("scaling", metaText("G51 with scaling (G51) or coordinate rotation (G68) on: FANUC expects scaling given once, before rotation."));
		} else {
			const cfg = getScalingConfig(options);
			const own = ["I", "J", "K"].map(letter => lastWordOf(words, letter));
			const p = lastWordOf(words, "P");
			let factor;
			const stepped = [];
			const read = word => {
				const { factor: value, isStepped } = readFactor(word, cfg.unit);
				if (isStepped) stepped.push([word, value]);
				return value;
			};
			// Without a P, I, J and K can only be a factor for each axis.
			if (own.some(Boolean) && (cfg.perAxis || !p)) {
				if (own.some(word => word && word.value === 0)) refuse("scaling", metaText("G51: a magnification of 0 is invalid."));
				else {
					factor = own.map(word => word ? read(word) : 1);
					const missing = LETTERS.filter((_, k) => !own[k] && [cfg.x, cfg.y, cfg.z][k]);
					if (missing.length) warnings.push(metaText("G51 gives no magnification for {0}, so KAIJU leaves it as it is. On some controls a parameter scales it.", missing.join(" and ")));
				}
			} else if (!p) {
				refuse("scaling", hasLetter(words, "P") ? metaText("G51: its P couldn't be worked out.")
					: metaText("G51 without P uses a magnification set on the control, which KAIJU doesn't know."));
			} else if (p.value <= 0) {
				refuse("scaling", metaText("G51 requires a positive P magnification."));
			} else {
				const f = read(p);
				factor = [f, f, f];
			}
			if (factor && !cfg.isSet && stepped.length) {
				const [word, value] = stepped[0];
				warnings.push(metaText("G51 {0} is read as {1} times, in steps of 0.00001. Some controls use steps of 0.001: set Scaling steps on the machine page to be sure.", `${word.letter}${word.raw}`, Number(value.toPrecision(6))));
			}
			if (factor) {
				const scales = [cfg.x, cfg.y, cfg.z];
				factor = factor.map((f, k) => scales[k] ? f : 1);
				const programmedPos = affineApply(computeChain(x)[1], place);
				const centre = { given: [0, 0, 0], place: [0, 0, 0], pending: [false, false, false] };
				let ok = true;
				for (let k = 0; k < 3; k++) {
					if (factor[k] === 1 || Number.isNaN(factor[k])) continue;
					const given = lastValue(words, LETTERS[k]);
					centre.given[k] = Number.isFinite(given) ? given : programmedPos[k];
					centre.place[k] = place[k];
					centre.pending[k] = true;
					if (!Number.isFinite(centre.given[k])) {
						refuse("scaling", metaText("G51 without a centre on {0}, where the tool position is not known.", LETTERS[k]));
						ok = false;
					}
				}
				if (ok) x.scaling = { factor, centre };
			}
		}
	}
	if (hasOp(G_CODE_OPERATIONS.ROTATION_ON)) {
		turnedOn = true;
		if (["I", "J", "K"].some(l => hasLetter(words, l))) {
			refuse("rotation", metaText("G68 with I, J, K (3D coordinate conversion) is not applied yet."));
		} else {
			const angle = lastValue(words, "R");
			if (!Number.isFinite(angle)) {
				refuse("rotation", hasLetter(words, "R") ? metaText("G68: its R couldn't be worked out.")
					: metaText("G68 without R uses an angle set on the control, which KAIJU doesn't know."));
			} else {
				// Given again, it takes the place of the rotation that is on. In G91, R adds to it.
				const before = x.rotation;
				const isAdded = Boolean(before) && incremental && before.plane === plane;
				const degrees = isAdded ? before.degrees + angle : angle;
				if (isAdded) warnings.push(metaText("G68 in G91 adds its R to the rotation that is on, so it is now {0} degrees. Some controls need a setting for this.", Number(degrees.toFixed(6))));
				x.rotation = null;
				const [u, v] = planeAxes(plane);
				const programmedPos = affineApply(computeChain(x)[1], place);
				const gu = lastValue(words, LETTERS[u]);
				const gv = lastValue(words, LETTERS[v]);
				let givenU;
				let givenV;
				if (Number.isFinite(gu) && Number.isFinite(gv)) {
					givenU = gu;
					givenV = gv;
				} else if (gu === undefined && gv === undefined) {
					givenU = programmedPos[u];
					givenV = programmedPos[v];
				} else {
					refuse("rotation", metaText("G68 expects both centre coordinates in the plane, or neither."));
				}
				if (Number.isFinite(givenU) && Number.isFinite(givenV)) {
					const centre = { given: [0, 0, 0], place: [0, 0, 0], pending: [false, false, false] };
					centre.given[u] = givenU;
					centre.given[v] = givenV;
					centre.place[u] = place[u];
					centre.place[v] = place[v];
					centre.pending[u] = true;
					centre.pending[v] = true;
					x.rotation = { plane, degrees, centre };
				} else {
					if (!refused.includes("rotation")) refuse("rotation", metaText("G68 without a centre, where the tool position is not known."));
					x.rotation = before;
				}
			}
		}
	}
	if (hasOp(G_CODE_OPERATIONS.POLAR_COORDINATES_ON)) {
		turnedOn = true;
		x.polar = { plane, fromTool: false, radius: 0, angle: 0 };
	}

	if (x.polar && x.polar.plane !== plane) {
		x.polar = { plane, fromTool: false, radius: 0, angle: 0 };
	}
	if (turnedOn) return { turnedOn: true, transformMotionCode: undefined, warnings };

	// Mirror-only cancel block (G50.1 X0.) names axes to cancel, not a move.
	if (hasOp(G_CODE_OPERATIONS.MIRROR_OFF)) {
		return { turnedOn: true, transformMotionCode: undefined, warnings };
	}
	// G52 and G92 place the frame itself: their X, Y and Z aren't points in it.
	const frameShift = matches.find(m => m.operation === G_CODE_OPERATIONS.LOCAL_COORDINATE_SHIFT || m.operation === G_CODE_OPERATIONS.POSITION_SET);
	if (frameShift) {
		if (x.polar || isTransformOn(x)) warnings.push(metaText("G{0} while a coordinate transform is on: many controls don't allow it. KAIJU shifts the frame, and the transform keeps its centre in the shifted frame.", frameShift.code));
		return { turnedOn: true, transformMotionCode: undefined, warnings };
	}

	const [forward0] = computeChain(x);
	const planeCheck0 = isTransformOn(x) ? checkInPlane(forward0.m, plane) : { flipped: false, scale: 1 };
	const flipped = Boolean(planeCheck0.flipped);
	if (flipped) {
		for (let i = 0; i < words.length; i++) {
			if (words[i].letter === "G" && (words[i].value === 41 || words[i].value === 42)) {
				words[i] = { ...words[i], value: 83 - words[i].value };
			}
		}
	}

	// 3. Rewrite motion and canned cycle words.
	const isCycleCancel = hasOp(G_CODE_OPERATIONS.CYCLE_CANCEL);
	const isCoordSet = hasOp(G_CODE_OPERATIONS.COORDINATE_SETTING);
	const isRefReturn = hasOp(G_CODE_OPERATIONS.REFERENCE_RETURN) || hasOp(G_CODE_OPERATIONS.SECOND_REFERENCE_RETURN)
		|| hasOp(G_CODE_OPERATIONS.REFERENCE_RETURN_CHECK) || hasOp(G_CODE_OPERATIONS.RETURN_FROM_REFERENCE);
	if (isRefReturn && isTransformOn(x) && words.some(w => "XYZ".includes(w.letter) && (!incremental || w.value !== 0))) {
		warnings.push(metaText("KAIJU takes the point of this reference return as it's written, without the rotation, scaling or mirror image that is on. FANUC asks for those to be cancelled first."));
	}
	const isDwell = hasOp(G_CODE_OPERATIONS.DWELL);
	const isMachineCoord = hasOp(G_CODE_OPERATIONS.MACHINE_COORDINATE);
	// A cycle of one block, such as a bolt circle, runs in the program's own coordinates.
	if (matches.some(m => helpers.isOnceCycle?.(m.operation))) return { turnedOn: false, transformMotionCode: undefined, warnings };
	const hasCycleOp = matches.some(m => helpers.isRuntimeCycle(m.operation) || G_CODE_OPERATION_DEFINITIONS[m.operation]?.modalCycle);
	const isCycle = !isCycleCancel && !isCoordSet && !isRefReturn && !isDwell && !isMachineCoord && !Number.isFinite(motionCode)
		&& (hasCycleOp || (Boolean(state.cannedCycle || state.recognisedCycle) && words.some(w => "XYZRUVW".includes(w.letter))));
	// A full circle needs no X, Y or Z: G2 I-10.
	const isMoving = !isCycle && !isRefReturn && !isDwell && !isMachineCoord && (words.some(w => "XYZ".includes(w.letter)) || Boolean(helpers.isFullCircle?.()));
	if (!isCycle && !isMoving) return { turnedOn: false, transformMotionCode: undefined, warnings };

	const isArc = isMoving && (programmed === 2 || programmed === 3);
	const ends = [null, null, null];
	const axisLimit = isCycle ? 2 : 3;
	for (let k = 0; k < axisLimit; k++) {
		const v = lastValue(words, LETTERS[k]);
		if (Number.isFinite(v)) ends[k] = { incremental, value: v };
	}

	const polarAxes = x.polar ? fanucAxes(plane) : [];
	const polarRadius = x.polar ? lastValue(words, LETTERS[polarAxes[0]]) : undefined;
	const polarAngle = x.polar ? lastValue(words, LETTERS[polarAxes[1]]) : undefined;
	const isPolarMove = Number.isFinite(polarRadius) || Number.isFinite(polarAngle);
	// The next end in polar coordinates. In G91 the angle goes on from the last one.
	const takePolarStep = () => {
		if (Number.isFinite(polarRadius)) {
			x.polar.radius = polarRadius;
			x.polar.fromTool = incremental;
		} else if (x.polar.fromTool) {
			x.polar.radius = 0;
		}
		if (Number.isFinite(polarAngle)) x.polar.angle = incremental ? x.polar.angle + polarAngle : polarAngle;
		const [sin, cos] = sinCosDeg(x.polar.angle);
		ends[polarAxes[0]] = { incremental: x.polar.fromTool, value: x.polar.radius * cos };
		ends[polarAxes[1]] = { incremental: x.polar.fromTool, value: x.polar.radius * sin };
	};
	if (isPolarMove) takePolarStep();

	for (let k = 0; k < 3; k++) {
		if (ends[k] && ends[k].incremental && x.absoluteFirst[k]) {
			warnings.push(metaText("Incremental move on {0} straight after G69, G50 or G50.1: FANUC expects an absolute move first.", LETTERS[k]));
		}
	}

	// Each axis's end and step in tool coordinates, for a move to `ends` from a tool position.
	const moveFrom = from => {
		const absolute = ends.map(e => Boolean(e && !e.incremental));
		const out = [null, null, null];
		if (!isTransformOn(x)) {
			for (let k = 0; k < 3; k++) {
				if (!ends[k]) continue;
				out[k] = ends[k].incremental
					? [from[k] + ends[k].value, ends[k].value]
					: [ends[k].value, ends[k].value - from[k]];
			}
		} else {
			const [before, back] = computeChain(x);
			if (absolute.some(Boolean)) {
				const programmedNow = affineApply(back, from);
				const end = [0, 1, 2].map(k => {
					if (!ends[k]) return programmedNow[k];
					return ends[k].incremental ? programmedNow[k] + ends[k].value : ends[k].value;
				});
				settleCentres(x, absolute);
				const [after] = computeChain(x);
				const tool = affineApply(after, end);
				for (let k = 0; k < 3; k++) {
					if (ends[k] || [0, 1, 2].some(j => j !== k && ends[j] && after.m[k][j] !== 0)) {
						out[k] = [tool[k], tool[k] - from[k]];
					}
				}
			} else {
				const steps = [0, 1, 2].map(k => (ends[k] && ends[k].incremental ? ends[k].value : 0));
				const step = linear(before.m, steps);
				for (let k = 0; k < 3; k++) {
					if (ends[k] || [0, 1, 2].some(j => j !== k && ends[j] && before.m[k][j] !== 0)) {
						out[k] = [from[k] + step[k], step[k]];
					}
				}
			}
		}
		return out;
	};
	const absolute = ends.map(e => Boolean(e && !e.incremental));
	const lost = [];
	const out = moveFrom(place);

	// Each repeat of a cycle takes the angle step again, so its holes aren't in a line.
	const sites = [];
	const repeats = isCycle && isPolarMove && incremental && helpers.getCycleRepeats ? helpers.getCycleRepeats(words, matches) : 1;
	if (repeats > 1 && repeats <= MAX_REPEATED_SITES) {
		let at = place.map((value, k) => out[k] ? out[k][0] : value);
		sites.push(at);
		while (sites.length < repeats) {
			takePolarStep();
			const next = moveFrom(at);
			at = at.map((value, k) => next[k] ? next[k][0] : value);
			sites.push(at);
		}
	}
	for (let k = 0; k < 3; k++) {
		if (out[k]) {
			const v = incremental ? out[k][1] : out[k][0];
			if (Number.isFinite(v)) setWordValue(words, LETTERS[k], v);
			else {
				// Its programmed value would be a wrong place: the axis is lost instead.
				lost.push(["x", "y", "z"][k]);
				for (let i = 0; i < words.length; i++) if (words[i].letter === LETTERS[k]) words[i] = { ...words[i], value: NaN };
			}
		}
		if (absolute[k]) x.absoluteFirst[k] = false;
	}

	const [forward] = computeChain(x);
	if (isCycle && isTransformOn(x)) {
		const m = forward.m;
		if (m[2][0] === 0 && m[2][1] === 0 && m[0][2] === 0 && m[1][2] === 0 && m[2][2] > 0) {
			for (const letter of ["Z", "R"]) {
				const v = lastValue(words, letter);
				if (Number.isFinite(v)) {
					setWordValue(words, letter, incremental ? m[2][2] * v : m[2][2] * v + forward.t[2]);
				}
			}
		} else {
			warnings.push(metaText("Canned cycle with Z mirrored or rotated with X or Y is not applied."));
		}
	}

	if (isMoving && isTransformOn(x) && (isArc || hasLetter(words, ",R") || hasLetter(words, ",C"))) {
		const check = checkInPlane(forward.m, plane);
		if (check.warning) {
			warnings.push(check.warning);
		} else {
			if (isArc) {
				const [u, v] = planeAxes(plane);
				const offsets = ["I", "J", "K"];
				if (hasLetter(words, offsets[u]) || hasLetter(words, offsets[v])) {
					const iVal = lastValue(words, offsets[u]) || 0;
					const jVal = lastValue(words, offsets[v]) || 0;
					const m = forward.m;
					setWordValue(words, offsets[u], m[u][u] * iVal + m[u][v] * jVal);
					setWordValue(words, offsets[v], m[v][u] * iVal + m[v][v] * jVal);
				}
				const rVal = lastValue(words, "R");
				if (Number.isFinite(rVal)) setWordValue(words, "R", check.scale * rVal);
			}
			for (const letter of [",R", ",C"]) {
				const v = lastValue(words, letter);
				if (Number.isFinite(v)) setWordValue(words, letter, check.scale * v);
			}
		}
	}

	let transformMotionCode;
	if (isArc) {
		const actual = flipped ? 5 - programmed : programmed;
		if (actual !== programmed) {
			transformMotionCode = actual;
		}
	}

	return { turnedOn: false, transformMotionCode, warnings, ...(lost.length ? { lost } : {}), ...(sites.length ? { sites: sites.map(([sx, sy]) => ({ x: sx, y: sy })) } : {}) };
}

module.exports = {
	createTransformState,
	cloneTransformState,
	transformBlockWords,
	passesUnchanged,
	toProgramPosition,
	SCALING_UNITS: Object.freeze(Object.keys(SCALING_UNITS)),
	DEFAULT_SCALING
};
