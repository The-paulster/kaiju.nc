// Role: 5-axis mill rotary kinematics (table/head chains, TCP, FANUC G53.1/G53.6
// orientation) and FANUC G68.2/G68.4 tilted working plane math (P0-P4).
// Pure math; no VS Code APIs.
const { metaText } = require("./MetaText");

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const ROTARY_LETTERS = ["A", "B", "C"];

function dot(a, b) {
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
	return [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	];
}

function add(a, b) {
	return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub(a, b) {
	return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a, k) {
	return [a[0] * k, a[1] * k, a[2] * k];
}

function norm(a) {
	return Math.sqrt(dot(a, a));
}

function unit(a) {
	const n = norm(a);
	return n > 1e-12 ? scale(a, 1 / n) : null;
}

// Rodrigues' rotation of vector `v` by `radians` about unit axis `u`.
function rotate(u, radians, v) {
	if (radians === 0) return [v[0], v[1], v[2]];
	const c = Math.cos(radians);
	const s = Math.sin(radians);
	const uv = dot(u, v);
	const uxv = cross(u, v);
	return [
		v[0] * c + uxv[0] * s + u[0] * uv * (1 - c),
		v[1] * c + uxv[1] * s + u[1] * uv * (1 - c),
		v[2] * c + uxv[2] * s + u[2] * uv * (1 - c)
	];
}

function turnPoint(joint, degrees, pivot, p) {
	if (degrees === 0) return [p[0], p[1], p[2]];
	return add(rotate(joint.axis, degrees * DEG_TO_RAD, sub(p, pivot)), pivot);
}

function nearestTurn(base, now, min, max) {
	const lo = Number.isFinite(min) ? Math.ceil((min - 1e-9 - base) / 360) : -Infinity;
	const hi = Number.isFinite(max) ? Math.floor((max + 1e-9 - base) / 360) : Infinity;
	if (lo > hi) return null;
	const ideal = Math.round((now - base) / 360);
	const clamped = Math.max(lo, Math.min(hi, ideal));
	return base + 360 * clamped;
}

// A machine's rotary axes as stored, checked: { letter, carries, axis, pivot, positive, min,
// max, rapidRate }. The first is the one nearest the part (table) or the tool (head). A row
// without a letter isn't an axis.
function normalizeRotaryAxes(value) {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) throw new Error(metaText("Rotary axes must be a list."));
	const letters = new Set();
	return value.filter(axis => axis && axis.letter).map(raw => {
		const letter = String(raw.letter).toUpperCase();
		if (!ROTARY_LETTERS.includes(letter) || letters.has(letter)) throw new Error(metaText("Each rotary axis needs its own letter: A, B or C."));
		letters.add(letter);
		const fail = () => { throw new Error(metaText("Check rotary axis {0}: its direction, centre, angles and rapid rate must be numbers, with the lowest angle below the highest.", letter)); };
		const vector = (given, fallback) => {
			const values = given === undefined || given === null ? fallback : given;
			if (!Array.isArray(values) || values.length !== 3) fail();
			return values.map(number => number === null ? 0 : typeof number === "number" && Number.isFinite(number) ? number : fail());
		};
		const optional = number => number === undefined || number === null ? undefined : typeof number === "number" && Number.isFinite(number) ? number : fail();
		const axis = vector(raw.axis, ROTARY_LETTERS.map(name => name === letter ? 1 : 0));
		const [min, max, rapidRate] = [raw.min, raw.max, raw.rapidRate].map(optional);
		if (!unit(axis) || min !== undefined && max !== undefined && min >= max || rapidRate < 0) fail();
		if (![undefined, "table", "head"].includes(raw.carries) || ![undefined, "rightHanded", "leftHanded"].includes(raw.positive)) fail();
		return {
			letter, carries: raw.carries || "table", axis, pivot: vector(raw.pivot, [0, 0, 0]), positive: raw.positive || "rightHanded",
			...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }), ...(rapidRate === undefined ? {} : { rapidRate })
		};
	});
}

function createKinematics(rotaryAxes) {
	if (!Array.isArray(rotaryAxes) || !rotaryAxes.length) return null;
	const table = [];
	const head = [];
	const spindle = [0, 0, 1];
	for (const r of rotaryAxes) {
		if (!r || typeof r !== "object") continue;
		const letterIdx = ROTARY_LETTERS.indexOf(String(r.letter || "").toUpperCase());
		if (letterIdx < 0) continue;
		const axis = unit(Array.isArray(r.axis) ? r.axis : [0, 0, 0]);
		if (!axis) continue;
		const pivot = Array.isArray(r.pivot) && r.pivot.length === 3 ? r.pivot.map(Number) : [0, 0, 0];
		const joint = {
			letter: letterIdx,
			axis,
			pivot,
			sign: r.positive === "leftHanded" ? -1 : 1,
			min: Number.isFinite(r.min) ? r.min : undefined,
			max: Number.isFinite(r.max) ? r.max : undefined,
			rapidRate: Number.isFinite(r.rapidRate) && r.rapidRate > 0 ? r.rapidRate : undefined
		};
		if (r.carries === "head") head.push(joint);
		else table.push(joint);
	}
	if (!table.length && !head.length) return null;

	function hasIndex(i) {
		return table.some(j => j.letter === i) || head.some(j => j.letter === i);
	}

	function jointByIndex(i) {
		return table.find(j => j.letter === i) || head.find(j => j.letter === i);
	}

	function headPivot(j, slides, length) {
		return [
			slides[0] + j.pivot[0] + spindle[0] * length,
			slides[1] + j.pivot[1] + spindle[1] * length,
			slides[2] + j.pivot[2] + spindle[2] * length
		];
	}

	function partFromHead(angles, length) {
		let p = [0, 0, 0];
		for (const j of head) {
			p = turnPoint(j, j.sign * angles[j.letter], headPivot(j, [0, 0, 0], length), p);
		}
		return p;
	}

	function toolDirection(angles, v) {
		let d = [v[0], v[1], v[2]];
		for (const j of head) {
			d = rotate(j.axis, j.sign * angles[j.letter] * DEG_TO_RAD, d);
		}
		for (let i = table.length - 1; i >= 0; i--) {
			const j = table[i];
			d = rotate(j.axis, -j.sign * angles[j.letter] * DEG_TO_RAD, d);
		}
		return d;
	}

	function toolAxis(angles) {
		return toolDirection(angles, spindle);
	}

	function toolTurn(angles) {
		return [
			toolDirection(angles, [1, 0, 0]),
			toolDirection(angles, [0, 1, 0]),
			toolDirection(angles, [0, 0, 1])
		];
	}

	function partFromSlides(slides, angles, toolLength) {
		let p = [slides[0], slides[1], slides[2]];
		if (head.some(j => angles[j.letter] !== 0)) {
			if (!Number.isFinite(toolLength)) return null;
			for (const j of head) {
				p = turnPoint(j, j.sign * angles[j.letter], headPivot(j, slides, toolLength), p);
			}
		}
		for (let i = table.length - 1; i >= 0; i--) {
			const j = table[i];
			p = turnPoint(j, -j.sign * angles[j.letter], j.pivot, p);
		}
		return p;
	}

	function slidesFromPart(part, angles, toolLength) {
		let p = [part[0], part[1], part[2]];
		for (const j of table) {
			p = turnPoint(j, j.sign * angles[j.letter], j.pivot, p);
		}
		if (head.some(j => angles[j.letter] !== 0)) {
			if (!Number.isFinite(toolLength)) return null;
			const turned = partFromHead(angles, toolLength);
			p = sub(p, turned);
		}
		return p;
	}

	function slidesDirection(v, angles) {
		let d = [v[0], v[1], v[2]];
		for (const j of table) {
			d = rotate(j.axis, j.sign * angles[j.letter] * DEG_TO_RAD, d);
		}
		return d;
	}

	function isTurned(angles) {
		for (const j of [...table, ...head]) {
			if (Number.isFinite(angles[j.letter]) && Math.abs(angles[j.letter]) > 1e-12) return true;
		}
		return false;
	}

	// FANUC G53.1 / G53.6 angle selection (Series 0i-F, B-64604EN-2/01, 5.7.3.1).
	function orient(direction, current) {
		const applied = [];
		for (const j of head) applied.push([j, j.sign]);
		for (let i = table.length - 1; i >= 0; i--) applied.push([table[i], -table[i].sign]);
		if (applied.length !== 2) return { error: "notTwoAxes" };

		const [[j1, s1], [j2, s2]] = applied;
		const first = table.length ? table[table.length - 1] : head[head.length - 1];
		const u1 = j1.axis;
		const u2 = j2.axis;
		const s = spindle;
		const d = unit(direction);
		if (!d) return { error: "unreachable" };

		const along = dot(u1, s);
		const a = along * dot(u1, u2);
		const b = dot(u2, sub(s, scale(u1, along)));
		const c = dot(u2, cross(u1, s));
		const r = Math.hypot(b, c);
		if (r < 1e-12) return { error: "notTwoAxes" };
		const k = (dot(u2, d) - a) / r;
		if (Math.abs(k) > 1 + 1e-9) return { error: "unreachable" };

		const centre = Math.atan2(c, b);
		const spread = Math.acos(Math.max(-1, Math.min(1, k)));
		const dAcross = sub(d, scale(u2, dot(u2, d)));

		let best = null;
		let tied = null;
		for (const phi1 of [centre + spread, centre - spread]) {
			const w = rotate(u1, phi1, s);
			const wAcross = sub(w, scale(u2, dot(u2, w)));
			const base2 = norm(wAcross) < 1e-9
				? null
				: s2 * Math.atan2(dot(u2, cross(wAcross, dAcross)), dot(wAcross, dAcross)) * RAD_TO_DEG;
			const base1 = s1 * phi1 * RAD_TO_DEG;
			const angles = [...current];
			let valid = true;
			for (const [j, base] of [[j1, base1], [j2, base2]]) {
				const now = current[j.letter];
				if (!Number.isFinite(now)) return { error: "anglesUnknown" };
				const target = nearestTurn(base === null ? now : base, now, j.min, j.max);
				if (target === null) {
					valid = false;
					break;
				}
				angles[j.letter] = Math.abs(target - now) < 1e-9 ? now : target;
			}
			if (!valid) continue;

			const other = first === j1 ? j2 : j1;
			const offTurn = v => Math.abs(v - 360 * Math.round(v / 360));
			const key = [
				Math.abs(angles[first.letter] - current[first.letter]),
				Math.abs(angles[other.letter] - current[other.letter]),
				offTurn(angles[first.letter]),
				offTurn(angles[other.letter])
			];
			if (!best) {
				best = { key, angles };
			} else {
				let cmp = 0;
				for (let idx = 0; idx < 4; idx++) {
					if (Math.abs(key[idx] - best.key[idx]) > 1e-9) {
						cmp = key[idx] < best.key[idx] ? -1 : 1;
						break;
					}
				}
				if (cmp < 0) {
					best = { key, angles };
					tied = null;
				} else if (cmp === 0 && best.angles.some((v, idx) => Math.abs(v - angles[idx]) > 1e-9)) {
					tied = [best.angles, angles];
				}
			}
		}
		if (!best) return { error: "beyondTravel" };
		if (!tied) return { angles: best.angles };
		// Both point the tool the same way on the part. The first axis turning forward goes first.
		const [angles, other] = tied.sort((left, right) => right[first.letter] - left[first.letter]);
		return { angles, other };
	}

	return {
		table,
		head,
		hasIndex,
		jointByIndex,
		toolAxis,
		toolTurn,
		partFromSlides,
		slidesFromPart,
		slidesDirection,
		isTurned,
		orient
	};
}

// ---- Tilted working plane math (FANUC G68.2 / G68.4) ------------------------

// Column-major 3x3 rotation about X (0), Y (1), or Z (2).
function aboutAxis(axis, degrees) {
	const rad = degrees * DEG_TO_RAD;
	const s = Math.sin(rad);
	const c = Math.cos(rad);
	const a = (axis + 1) % 3;
	const b = (axis + 2) % 3;
	const m = [
		[0, 0, 0],
		[0, 0, 0],
		[0, 0, 0]
	];
	m[axis][axis] = 1;
	m[a][a] = c;
	m[a][b] = s;
	m[b][a] = -s;
	m[b][b] = c;
	return m;
}

function mulColumns(a, b) {
	return b.map(col => [
		a[0][0] * col[0] + a[1][0] * col[1] + a[2][0] * col[2],
		a[0][1] * col[0] + a[1][1] * col[1] + a[2][1] * col[2],
		a[0][2] * col[0] + a[1][2] * col[1] + a[2][2] * col[2]
	]);
}

function turnAboutZ(m, degrees) {
	if (!degrees) return m;
	const rad = degrees * DEG_TO_RAD;
	const s = Math.sin(rad);
	const c = Math.cos(rad);
	return [
		add(scale(m[0], c), scale(m[1], s)),
		add(scale(m[0], -s), scale(m[1], c)),
		m[2]
	];
}

const FIXED_ORDERS = Object.freeze({
	123: [0, 1, 2],
	132: [0, 2, 1],
	213: [1, 0, 2],
	231: [1, 2, 0],
	312: [2, 0, 1],
	321: [2, 1, 0]
});

function buildTiltedP0(ijk) {
	return mulColumns(mulColumns(aboutAxis(2, ijk[0]), aboutAxis(0, ijk[1])), aboutAxis(2, ijk[2]));
}

function buildTiltedP1(q, ijk) {
	const order = FIXED_ORDERS[q === undefined ? 123 : q];
	if (!order) return { warning: metaText("G68.2 P1 Q{0} names no order of X, Y and Z.", q) };
	let m = aboutAxis(0, 0);
	for (const axis of order) m = mulColumns(aboutAxis(axis, ijk[axis]), m);
	return { turn: m };
}

function buildTiltedP2(points, r) {
	const [p1, p2, p3] = points;
	const x = unit(sub(p2, p1));
	if (!x) return { warning: metaText("G68.2 P2: the first two points are the same.") };
	const toThird = sub(p3, p1);
	const perp = sub(toThird, scale(x, dot(x, toThird)));
	if (norm(perp) <= 1e-6) return { warning: metaText("G68.2 P2: the three points are on one line.") };
	const y = unit(perp);
	return { turn: turnAboutZ([x, y, cross(x, y)], r || 0) };
}

function buildTiltedP3(xDir, zDir) {
	const x = unit(xDir);
	const zRaw = unit(zDir);
	if (!x || !zRaw) return { warning: metaText("G68.2 P3: direction vector cannot be zero.") };
	if (Math.abs(dot(x, zRaw)) >= Math.sin(5 * DEG_TO_RAD)) {
		return { warning: metaText("G68.2 P3: X and Z directions are 5 degrees or more off square.") };
	}
	const z = unit(sub(zRaw, scale(x, dot(x, zRaw))));
	return { turn: [x, cross(z, x), z] };
}

function buildTiltedP4(ijk) {
	const a = aboutAxis(1, ijk[0])[0];
	const b = aboutAxis(0, ijk[1])[1];
	const n = cross(a, b);
	if (norm(n) < Math.sin(1 * DEG_TO_RAD)) {
		return { warning: metaText("G68.2 P4: the turned X and Y axes are less than 1 degree apart.") };
	}
	const z = scale(n, 1 / norm(n));
	return { turn: turnAboutZ([a, cross(z, a), z], ijk[2]) };
}

function tiltedDirection(tilted, v) {
	const t = tilted.turn;
	return [
		t[0][0] * v[0] + t[1][0] * v[1] + t[2][0] * v[2],
		t[0][1] * v[0] + t[1][1] * v[1] + t[2][1] * v[2],
		t[0][2] * v[0] + t[1][2] * v[1] + t[2][2] * v[2]
	];
}

function tiltedToFrame(tilted, p) {
	return add(tilted.origin, tiltedDirection(tilted, p));
}

function tiltedFromFrame(tilted, w) {
	const d = sub(w, tilted.origin);
	return [dot(tilted.turn[0], d), dot(tilted.turn[1], d), dot(tilted.turn[2], d)];
}

function composeTilted(outer, inner) {
	return {
		origin: tiltedToFrame(outer, inner.origin),
		turn: inner.turn.map(axis => tiltedDirection(outer, axis)),
		frame: outer.frame
	};
}

module.exports = {
	normalizeRotaryAxes,
	createKinematics,
	buildTiltedP0,
	buildTiltedP1,
	buildTiltedP2,
	buildTiltedP3,
	buildTiltedP4,
	tiltedDirection,
	tiltedToFrame,
	tiltedFromFrame,
	composeTilted
};
