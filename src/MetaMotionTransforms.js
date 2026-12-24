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

const DEFAULT_SCALING = Object.freeze({
	unit: 0.00001, // FANUC SCR: 0.00001 (hundred-thousandth)
	perAxis: false, // FANUC XSC: false (P scales all axes alike)
	x: true,
	y: true,
	z: true
});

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
	const unit = s.unit === "thousandth" || s.unit === 0.001 ? 0.001 : 0.00001;
	return {
		unit,
		perAxis: Boolean(s.perAxis),
		x: s.x !== false,
		y: s.y !== false,
		z: s.z !== false
	};
}

// Rewrites `words` in place for active coordinate transforms on a mill.
// Returns { turnedOn, transformMotionCode, warnings }.
function transformBlockWords(words, motionCode, matches, state, options, helpers) {
	const warnings = [];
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
	const activeMotionBefore = Number.isFinite(motionCode) ? motionCode : state.motionCode;
	const idle = !x.polar && !isTransformOn(x) && !x.absoluteFirst.some(Boolean) && x.motion === activeMotionBefore;
	if (!isTransformMatch && idle) return { turnedOn: false, transformMotionCode: undefined, warnings };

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

	// Inside a tilted working plane, G68/G16/G15 are refused by the tilted plane handler.
	if (state.tiltedPlane && (hasOp(G_CODE_OPERATIONS.ROTATION_ON) || hasOp(G_CODE_OPERATIONS.POLAR_COORDINATES_ON) || hasOp(G_CODE_OPERATIONS.POLAR_COORDINATES_OFF))) {
		return { turnedOn: false, transformMotionCode: undefined, warnings };
	}

	const place = [
		Number.isFinite(state.position.x) ? state.position.x : NaN,
		Number.isFinite(state.position.y) ? state.position.y : NaN,
		Number.isFinite(state.position.z) ? state.position.z : NaN
	];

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
			warnings.push(metaText("G51.1 with scaling (G51) or coordinate rotation (G68) on: FANUC expects the mirror image given first."));
		} else {
			const at = LETTERS.map(l => lastValue(words, l));
			if (!at.some(Number.isFinite)) {
				warnings.push(metaText("G51.1 names no axis to mirror."));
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
			warnings.push(metaText("G51 with scaling (G51) or coordinate rotation (G68) on: FANUC expects scaling given once, before rotation."));
		} else {
			const cfg = getScalingConfig(options);
			let factor;
			if (cfg.perAxis) {
				factor = ["I", "J", "K"].map(letter => {
					const v = lastValue(words, letter);
					if (!Number.isFinite(v)) return NaN;
					if (v === 0) {
						warnings.push(metaText("G51 {0}0: a magnification of 0 is invalid.", letter));
						return NaN;
					}
					return v * cfg.unit;
				});
			} else {
				const p = lastValue(words, "P");
				if (!Number.isFinite(p)) {
					warnings.push(metaText("G51 without P: magnification is unknown."));
				} else if (p <= 0) {
					warnings.push(metaText("G51 requires a positive P magnification."));
				} else {
					const f = p * cfg.unit;
					factor = [f, f, f];
				}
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
						warnings.push(metaText("G51 without a centre on {0}, where the tool position is not known.", LETTERS[k]));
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
			warnings.push(metaText("G68 with I, J, K (3D coordinate conversion) is not applied yet."));
		} else if (x.rotation) {
			warnings.push(metaText("G68 with coordinate rotation already on is not applied."));
		} else {
			const degrees = lastValue(words, "R");
			if (!Number.isFinite(degrees)) {
				warnings.push(metaText("G68 without R: rotation angle is unknown."));
			} else {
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
					warnings.push(metaText("G68 expects both centre coordinates in the plane, or neither."));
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
				} else if (warnings.length === 0) {
					warnings.push(metaText("G68 without a centre, where the tool position is not known."));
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
	const isDwell = hasOp(G_CODE_OPERATIONS.DWELL);
	const isMachineCoord = hasOp(G_CODE_OPERATIONS.MACHINE_COORDINATE);
	const hasCycleOp = matches.some(m => helpers.isRuntimeCycle(m.operation));
	const isCycle = !isCycleCancel && !isCoordSet && !Number.isFinite(motionCode)
		&& (hasCycleOp || (Boolean(state.cannedCycle) && words.some(w => "XYZRUVW".includes(w.letter))));
	const isMoving = !isCycle && !isRefReturn && !isDwell && !isMachineCoord && words.some(w => "XYZ".includes(w.letter));
	if (!isCycle && !isMoving) return { turnedOn: false, transformMotionCode: undefined, warnings };

	const isArc = isMoving && (programmed === 2 || programmed === 3);
	const ends = [null, null, null];
	const axisLimit = isCycle ? 2 : 3;
	for (let k = 0; k < axisLimit; k++) {
		const v = lastValue(words, LETTERS[k]);
		if (Number.isFinite(v)) ends[k] = { incremental, value: v };
	}

	if (x.polar) {
		const [i, j] = fanucAxes(plane);
		const radius = lastValue(words, LETTERS[i]);
		const angle = lastValue(words, LETTERS[j]);
		if (Number.isFinite(radius) || Number.isFinite(angle)) {
			if (Number.isFinite(radius)) {
				x.polar.radius = radius;
				x.polar.fromTool = incremental;
			} else if (x.polar.fromTool) {
				x.polar.radius = 0;
			}
			if (Number.isFinite(angle)) {
				x.polar.angle = incremental ? x.polar.angle + angle : angle;
			}
			const [s, c] = sinCosDeg(x.polar.angle);
			const di = x.polar.radius * c;
			const dj = x.polar.radius * s;
			ends[i] = { incremental: x.polar.fromTool, value: di };
			ends[j] = { incremental: x.polar.fromTool, value: dj };
		}
	}

	for (let k = 0; k < 3; k++) {
		if (ends[k] && ends[k].incremental && x.absoluteFirst[k]) {
			warnings.push(metaText("Incremental move on {0} straight after G69, G50 or G50.1: FANUC expects an absolute move first.", LETTERS[k]));
		}
	}

	const absolute = ends.map(e => Boolean(e && !e.incremental));
	const out = [null, null, null];
	if (!isTransformOn(x)) {
		for (let k = 0; k < 3; k++) {
			if (!ends[k]) continue;
			out[k] = ends[k].incremental
				? [place[k] + ends[k].value, ends[k].value]
				: [ends[k].value, ends[k].value - place[k]];
		}
	} else {
		const [before, back] = computeChain(x);
		if (absolute.some(Boolean)) {
			const programmedNow = affineApply(back, place);
			const end = [0, 1, 2].map(k => {
				if (!ends[k]) return programmedNow[k];
				return ends[k].incremental ? programmedNow[k] + ends[k].value : ends[k].value;
			});
			settleCentres(x, absolute);
			const [after] = computeChain(x);
			const tool = affineApply(after, end);
			for (let k = 0; k < 3; k++) {
				if (ends[k] || [0, 1, 2].some(j => j !== k && ends[j] && after.m[k][j] !== 0)) {
					out[k] = [tool[k], tool[k] - place[k]];
				}
			}
		} else {
			const steps = [0, 1, 2].map(k => (ends[k] && ends[k].incremental ? ends[k].value : 0));
			const step = linear(before.m, steps);
			for (let k = 0; k < 3; k++) {
				if (ends[k] || [0, 1, 2].some(j => j !== k && ends[j] && before.m[k][j] !== 0)) {
					out[k] = [place[k] + step[k], step[k]];
				}
			}
		}
	}

	for (let k = 0; k < 3; k++) {
		if (out[k]) {
			const v = incremental ? out[k][1] : out[k][0];
			if (Number.isFinite(v)) setWordValue(words, LETTERS[k], v);
			else warnings.push(metaText("Move under coordinate transform from an unknown position on {0}.", LETTERS[k]));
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
			let updated = false;
			for (let i = 0; i < words.length; i++) {
				if (words[i].letter === "G" && (words[i].value === 2 || words[i].value === 3)) {
					words[i] = { ...words[i], value: actual };
					updated = true;
				}
			}
			if (!updated) words.push({ letter: "G", value: actual, raw: String(actual) });
		}
	}

	return { turnedOn: false, transformMotionCode, warnings };
}

module.exports = {
	createTransformState,
	cloneTransformState,
	transformBlockWords,
	DEFAULT_SCALING
};
