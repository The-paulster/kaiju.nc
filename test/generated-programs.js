// Writes random mill programs together with where every move must end on the part. The
// answers are worked out here with plain 4x4 matrices, never with KAIJU's own modules, so a
// mistake in the engine can't be repeated in the check.
const D = Math.PI / 180;

// ---- Matrices (row by row) -----------------------------------------------------
const identity = () => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
const mul = (...list) => list.reduce((a, b) => a.map(row => [0, 1, 2, 3].map(c => row.reduce((sum, value, k) => sum + value * b[k][c], 0))));
const at = (m, [x, y, z]) => m.slice(0, 3).map(row => row[0] * x + row[1] * y + row[2] * z + row[3]);
const shift = ([x, y, z]) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const stretch = ([x, y, z]) => [[x, 0, 0, 0], [0, y, 0, 0], [0, 0, z, 0], [0, 0, 0, 1]];
const minus = v => v.map(value => -value);
const plus = (a, b) => a.map((value, i) => value + b[i]);
const less = (a, b) => a.map((value, i) => value - b[i]);
const size = v => Math.hypot(...v);
const dotOf = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossOf = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
// From a quaternion: right-handed about a unit vector.
function turn([x, y, z], degrees) {
	const s = Math.sin(degrees * D / 2), w = Math.cos(degrees * D / 2);
	const [i, j, k] = [x * s, y * s, z * s];
	return [[1 - 2 * (j * j + k * k), 2 * (i * j - k * w), 2 * (i * k + j * w), 0], [2 * (i * j + k * w), 1 - 2 * (i * i + k * k), 2 * (j * k - i * w), 0], [2 * (i * k - j * w), 2 * (j * k + i * w), 1 - 2 * (i * i + j * j), 0], [0, 0, 0, 1]];
}
const about = (matrix, centre) => mul(shift(centre), matrix, shift(minus(centre)));
// Gauss-Jordan.
function invert(m) {
	const rows = m.map((row, r) => [...row, ...identity()[r]]);
	for (let c = 0; c < 4; c++) {
		const best = [c, c + 1, c + 2, c + 3].filter(r => r < 4).sort((a, b) => Math.abs(rows[b][c]) - Math.abs(rows[a][c]))[0];
		[rows[c], rows[best]] = [rows[best], rows[c]];
		rows[c] = rows[c].map((value, _, row) => value / row[c]);
		for (let r = 0; r < 4; r++) if (r !== c) rows[r] = rows[r].map((value, k) => value - rows[r][c] * rows[c][k]);
	}
	return rows.map(row => row.slice(4));
}

// ---- The machines the programs run on -------------------------------------------
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const table = (letter, axis, pivot, positive, extra) => ({ letter, carries: "table", axis, pivot, positive, ...extra });
const head = (letter, axis, pivot, positive, extra) => ({ ...table(letter, axis, pivot, positive, extra), carries: "head" });
const MACHINES = [
	{ name: "3 axes" },
	{ name: "3 axes, dogleg rapids", rapidPath: "independent", rapidRates: { x: 9000, y: 6000, z: 4000 } },
	{ name: "A/C table", rotaryAxes: [table("C", Z, [40, -30, 0], "rightHanded", { min: -3600, max: 3600, rapidRate: 7200 }), table("A", X, [0, -30, -55], "rightHanded", { min: -120, max: 120, rapidRate: 3600 })] },
	{ name: "A/C table, left-handed, dogleg", rapidPath: "independent", rapidRates: { x: 9000, y: 6000, z: 4000 }, rotaryAxes: [table("C", Z, [-10, 5, 0], "leftHanded", { min: -3600, max: 3600, rapidRate: 7200 }), table("A", X, [0, 5, 12], "leftHanded", { min: -120, max: 120, rapidRate: 3600 })] },
	{ name: "B/C table", rotaryAxes: [table("C", Z, [0, 0, 0], "leftHanded", { rapidRate: 7200 }), table("B", Y, [15, 0, -20], "leftHanded", { rapidRate: 3600 })] },
	{ name: "B head, C table", rotaryAxes: [table("C", Z, [12, 7, 0], "rightHanded", { rapidRate: 7200 }), head("B", Y, [0, 0, 150], "rightHanded", { min: -110, max: 110, rapidRate: 3600 })] },
	{ name: "A and C head", rotaryAxes: [head("A", X, [0, 0, 180], "rightHanded", { rapidRate: 3600 }), head("C", Z, [0, 0, 260], "rightHanded", { rapidRate: 7200 })] },
	{ name: "A table only", rotaryAxes: [table("A", X, [0, 20, -10], "rightHanded", { rapidRate: 3600 })] }
];

function makeRandom(seed) {
	let state = seed >>> 0;
	const next = () => {
		state = (state + 0x6D2B79F5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return { next, chance: p => next() < p, pick: list => list[Math.floor(next() * list.length)], between: (low, high) => low + next() * (high - low), int: (low, high) => low + Math.floor(next() * (high - low + 1)) };
}

const PLANES = { G17: { code: "G17", u: 0, v: 1, n: 2, normal: Z, polar: [0, 1] }, G18: { code: "G18", u: 0, v: 2, n: 1, normal: Y, polar: [2, 0] }, G19: { code: "G19", u: 1, v: 2, n: 0, normal: X, polar: [1, 2] } };
const AXES = ["X", "Y", "Z"];
const round = value => Number(value.toFixed(5));
const write = value => { const text = round(value).toFixed(5).replace(/0+$/, ""); return text === "-0." ? "0." : text; };

// One program: { text, options, checks, used }. \`checks\` say what a line must draw.
function makeProgram(seed, { length = 24 } = {}) {
	const random = makeRandom(seed);
	const machine = MACHINES[seed % MACHINES.length];
	const axes = machine.rotaryAxes || [];
	const offsets = Object.fromEntries(["G54", "G55", "G56"].map((name, i) => [name, seed % 3 ? [round(random.between(-80, 80)), round(random.between(-80, 80)), round(random.between(-60, 60))] : [i * 10, 0, 0]]));
	const steps = random.pick(["hundredThousandth", "thousandth", "factor"]);
	const lines = [], checks = [], used = new Set();
	const use = (...names) => names.forEach(name => used.add(name));
	const w = {
		p: [0, 0, 0], slides: [0, 0, 0], frame: "G54", local: [0, 0, 0], plane: PLANES.G17, incremental: false, feed: 0,
		mirror: undefined, scale: undefined, rotation: undefined, polar: undefined, tilt: undefined, tcp: false, oriented: false, angles: { A: 0, B: 0, C: 0 }, length: undefined
	};
	const say = text => lines.push(text);

	// ---- Where things are ----
	// Mirror, then scale, then rotate, each about its centre as the ones before it leave it.
	const chain = () => {
		let whole = identity();
		if (w.mirror) whole = about(stretch(w.mirror.by), w.mirror.centre);
		if (w.scale) whole = mul(about(stretch(w.scale.by), at(whole, w.scale.centre)), whole);
		if (w.rotation) whole = mul(about(turn(w.rotation.plane.normal, w.rotation.degrees), at(whole, w.rotation.centre)), whole);
		return whole;
	};
	const origin = () => shift(plus(offsets[w.frame], w.local));
	const joint = (axis, angle, centre) => about(turn(axis.axis, (axis.positive === "leftHanded" ? -1 : 1) * angle), centre);
	// The part as the table holds it, and how a head moves the tip away from the slides.
	const tableTurn = angles => axes.filter(axis => axis.carries === "table").reduce((m, axis) => mul(joint(axis, angles[axis.letter], axis.pivot), m), identity());
	const headOffset = angles => axes.filter(axis => axis.carries === "head").reduce((tip, axis) => at(joint(axis, angles[axis.letter], plus(axis.pivot, [0, 0, w.length || 0])), tip), [0, 0, 0]);
	const toPart = (slides, angles = w.angles) => at(invert(tableTurn(angles)), plus(slides, headOffset(angles)));
	const toSlides = (part, angles = w.angles) => less(at(tableTurn(angles), part), headOffset(angles));
	const spin = (axis, angle, v) => at(turn(axis.axis, (axis.positive === "leftHanded" ? -1 : 1) * angle), v);
	const toolOn = angles => {
		const spindle = axes.filter(axis => axis.carries === "head").reduce((v, axis) => spin(axis, angles[axis.letter], v), Z);
		return axes.filter(axis => axis.carries === "table").reduceRight((v, axis) => spin(axis, -angles[axis.letter], v), spindle);
	};
	const isOnPart = () => Boolean(w.tilt || w.tcp);
	const placement = () => mul(origin(), w.tilt || identity());
	// A programmed point as slides, and as a place on the part.
	const slidesOf = (tool, angles) => isOnPart() ? toSlides(at(placement(), tool), angles) : at(placement(), tool);
	const toolNow = () => at(invert(placement()), isOnPart() ? toPart(w.slides) : w.slides);
	const readAgain = () => { w.p = at(invert(chain()), toolNow()); };

	// ---- Checks ----
	const expect = check => checks.push({ line: lines.length, ...check });
	const finish = (check, before, angles = w.angles) => {
		const degrees = Math.hypot(...axes.map(axis => w.angles[axis.letter] - before.angles[axis.letter]));
		expect({ from: before.part, to: toPart(w.slides), axis: axes.length && !(w.tilt && !w.oriented) ? toolOn(w.angles) : undefined, degrees, slidesFrom: before.slides, slidesTo: w.slides, turns: Object.fromEntries(axes.map(axis => [axis.letter, w.angles[axis.letter] - before.angles[axis.letter]])), onPart: isOnPart(), tcp: w.tcp && !check.inMachine, inverse: w.inverse, isTipStraight: w.tcp && !check.inMachine && axes.some(axis => w.angles[axis.letter] || before.angles[axis.letter]), feed: w.feed, anglesUsed: { ...angles }, ...check });
	};
	const now = () => ({ part: toPart(w.slides), slides: [...w.slides], angles: { ...w.angles } });

	// Words for a move of some axes to a programmed point.
	function wordsTo(target, named) {
		return named.map(k => AXES[k] + write(w.incremental ? target[k] - w.p[k] : target[k])).join(" ");
	}
	function takeWords(target, named) {
		return w.p.map((value, k) => !named.includes(k) ? value : w.incremental ? value + round(target[k] - value) : round(target[k]));
	}
	// The tool goes to a programmed point. A step is a step, wherever the centre is.
	function moveTo(p) {
		const before = toolNow();
		const linear = chain();
		const tool = w.incremental ? plus(before, less(at(linear, p), at(linear, w.p))) : at(linear, p);
		w.p = p;
		return tool;
	}
	const point = () => [random.between(-60, 60), random.between(-60, 60), random.between(-20, 40)];
	const someAxes = () => { const named = [0, 1, 2].filter(() => random.chance(0.6)); return named.length ? named : [random.int(0, 2)]; };
	const isScaledEvenly = () => !w.scale || Math.abs(w.scale.by[w.plane.u]) === Math.abs(w.scale.by[w.plane.v]);
	const canArc = () => isScaledEvenly() && (!w.rotation || w.rotation.plane === w.plane) && !w.polar;
	const needsAbsolute = () => Boolean(w.fresh);

	function absolute(flag = true) {
		if (w.incremental !== flag) return;
		w.incremental = !flag;
		say(flag ? "G90" : "G91");
		use(flag ? "G90" : "G91");
	}

	const actions = {
		line() {
			if (w.polar) return actions.polarMove();
			const rapid = random.chance(0.35), named = needsAbsolute() ? [0, 1, 2] : someAxes();
			const target = takeWords(point(), named), before = now();
			const words = wordsTo(target, named);
			if (!rapid) w.feed = random.int(50, 900);
			say(rapid ? `G0 ${words}` : `G1 ${words} F${w.feed}.`);
			w.slides = slidesOf(moveTo(target));
			w.fresh = false;
			use(rapid ? "G0" : "G1");
			if (rapid && machine.rapidPath) use("dogleg");
			finish({ kind: rapid ? "rapid" : "feed" }, before);
		},
		polarMove() {
			const { polar: [i, j], n } = w.plane, before = now();
			const radius = round(random.between(5, 50)), angle = round(random.between(-200, 200));
			const isStep = w.incremental;
			if (isStep && !w.polar.angleKnown) return;
			const isRapid = random.chance(0.3);
			if (!isRapid) w.feed = random.int(50, 900);
			const parts = isStep ? [AXES[j] + write(angle)] : [AXES[i] + write(radius), AXES[j] + write(angle)];
			if (isStep) w.polar.angle += angle; else Object.assign(w.polar, { radius, angle, angleKnown: true });
			const target = [...w.p];
			target[i] = w.polar.radius * Math.cos(w.polar.angle * D);
			target[j] = w.polar.radius * Math.sin(w.polar.angle * D);
			let depth = "";
			if (random.chance(0.3) && !isStep) { target[n] = round(random.between(-10, 20)); depth = ` ${AXES[n]}${write(target[n])}`; }
			say(isRapid ? `G0 ${parts.join(" ")}${depth}` : `G1 ${parts.join(" ")}${depth} F${w.feed}.`);
			// The radius is from the program's zero, so this is a place, not a step.
			const tool = at(chain(), target);
			w.p = target;
			w.slides = slidesOf(tool);
			use("G16", isStep ? "G16 in G91" : "G16 in G90", ...(isRapid ? ["rapid in G16"] : []));
			finish({ kind: isRapid ? "rapid" : "feed" }, before);
		},
		arc() {
			if (!canArc() || needsAbsolute()) return;
			const { u, v, n, normal } = w.plane, before = now();
			const radius = random.between(3, 40), lean = random.between(0, 360) * D, isCcw = random.chance(0.5);
			const byRadius = random.chance(0.35);
			const isFull = !byRadius && random.chance(0.15);
			const sweep = isFull ? 360 : random.between(15, byRadius ? 340 : 345);
			if (byRadius && Math.abs(sweep - 180) < 8) return;
			const centre = [...w.p];
			centre[u] += round(radius * Math.cos(lean));
			centre[v] += round(radius * Math.sin(lean));
			const target = at(about(turn(normal, isCcw ? sweep : -sweep), centre), w.p);
			const rise = random.chance(0.3) ? round(random.between(-8, 8)) : 0;
			target[n] += rise;
			const named = isFull ? rise ? [n] : [] : [u, v, ...(rise ? [n] : [])];
			const end = takeWords(target, named);
			const words = wordsTo(target, named);
			const r = Math.hypot(centre[u] - w.p[u], centre[v] - w.p[v]);
			const shape = byRadius ? `R${write(sweep > 180 ? -r : r)}` : `${"IJK"[u]}${write(centre[u] - w.p[u])} ${"IJK"[v]}${write(centre[v] - w.p[v])}`;
			w.feed = random.int(50, 900);
			say(`${isCcw ? "G3" : "G2"} ${[words, shape].filter(Boolean).join(" ")} F${w.feed}.`);
			const linear = chain(), whole = mul(isOnPart() ? identity() : invert(tableTurn(w.angles)), placement(), linear);
			const place = p => isOnPart() ? at(whole, p) : plus(at(whole, p), axes.length ? less(toPart(at(placement(), at(linear, p))), at(whole, p)) : [0, 0, 0]);
			const middle = at(about(turn(normal, (isCcw ? sweep : -sweep) / 2), centre), w.p);
			middle[n] += rise / 2;
			const factor = w.scale ? Math.abs(w.scale.by[u]) : 1, up = w.scale ? Math.abs(w.scale.by[n]) : 1;
			const start = w.p;
			w.slides = slidesOf(moveTo(end));
			use(isCcw ? "G3" : "G2", byRadius ? "arc by R" : "arc by I J K", w.plane.code, ...(rise ? ["helix"] : []), ...(isFull ? ["full circle"] : []));
			finish({ kind: "arc", middle: place(middle), centre: place(centre), above: place(plus(centre, normal)), radius: r * factor, length: Math.hypot(r * factor * sweep * D, rise * up), start }, before);
		},
		corner() {
			if (w.plane.code !== "G17" || !canArc() || needsAbsolute() || w.incremental || w.inverse) return;
			const isChamfer = random.chance(0.4), before = now();
			const first = [round(random.between(-60, 60)), round(random.between(-60, 60)), w.p[2]], second = [round(random.between(-60, 60)), round(random.between(-60, 60)), w.p[2]];
			const a = less(w.p, first), b = less(second, first);
			const angle = Math.acos(Math.max(-1, Math.min(1, dotOf(a, b) / size(a) / size(b))));
			if (!(size(a) > 15 && size(b) > 15 && angle > 0.5 && angle < 2.6)) return;
			const cut = isChamfer ? round(random.between(0.5, 6)) : round(random.between(0.5, 6) * Math.tan(angle / 2));
			const back = isChamfer ? cut : cut / Math.tan(angle / 2);
			w.feed = random.int(50, 900);
			const linear = chain(), place = p => toPart(slidesOf(at(linear, p)));
			const leave = plus(first, a.map(value => value / size(a) * back)), join = plus(first, b.map(value => value / size(b) * back));
			say(`G1 X${write(first[0])} Y${write(first[1])} ,${isChamfer ? "C" : "R"}${write(cut)} F${w.feed}.`);
			expect({ kind: "corner", from: before.part, leave: place(leave), to: place(join) });
			say(`G1 X${write(second[0])} Y${write(second[1])}`);
			w.slides = slidesOf(moveTo(second));
			use(isChamfer ? ",C" : ",R");
			finish({ kind: "feed" }, { ...before, part: place(join), slides: slidesOf(at(linear, join)) });
		},
		plane() {
			if (w.polar || w.rotation) return;
			w.plane = random.pick(Object.values(PLANES));
			say(w.plane.code);
			use(w.plane.code);
		},
		distance() { if (!needsAbsolute()) absolute(!w.incremental ? false : true); },
		feedMode() {
			if (w.tilt) return;
			w.inverse = !w.inverse;
			say(w.inverse ? "G93" : "G94");
			use(w.inverse ? "G93" : "G94");
		},
		frame() {
			if (w.tilt || needsAbsolute()) return;
			w.frame = random.pick(Object.keys(offsets));
			say(w.frame);
			readAgain();
			use(w.frame, ...(w.tcp ? ["work offset in G43.4"] : []));
		},
		local() {
			if (w.tilt || w.mirror || w.scale || w.rotation || w.polar) return;
			absolute();
			w.local = random.chance(0.4) ? [0, 0, 0] : [0, 1, 2].map(() => round(random.between(-20, 20)));
			say(`G52 ${w.local.map((value, k) => AXES[k] + write(value)).join(" ")}`);
			readAgain();
			use("G52");
		},
		machineMove() {
			if (needsAbsolute()) return;
			absolute();
			const before = now(), k = random.int(0, 2);
			const target = [...w.slides];
			target[k] = round(random.between(-40, 60));
			const turned = random.chance(0.4) ? axes.filter(() => random.chance(0.6)) : [];
			const angles = { ...w.angles, ...Object.fromEntries(turned.map(axis => [axis.letter, random.chance(0.5) ? 0 : round(random.between(-90, 90))])) };
			say(`G53 G0 ${AXES[k]}${write(target[k])}${turned.map(axis => ` ${axis.letter}${write(angles[axis.letter])}`).join("")}`);
			w.slides = target;
			w.angles = angles;
			readAgain();
			use("G53", ...(turned.length ? ["G53 with a turn"] : []));
			const halfway = Object.fromEntries(Object.keys(angles).map(letter => [letter, (angles[letter] + before.angles[letter]) / 2]));
			finish({ kind: "rapid", inMachine: true, isTurn: turned.length > 0, middle: turned.length ? toPart(before.slides.map((value, i) => (value + w.slides[i]) / 2), halfway) : undefined }, before);
		},
		home() {
			if (needsAbsolute()) return;
			const before = now(), k = random.int(0, 2), form = random.pick(["step", "point", "turn"]);
			let through;
			// Its point isn't allowed with a rotation, a scale or a mirror on.
			if (form === "point" && !w.polar && !w.rotation && !w.scale && !w.mirror) {
				absolute();
				const target = takeWords(point(), [k]);
				say(`G28 ${AXES[k]}${write(target[k])}`);
				w.slides = slidesOf(moveTo(target));
				through = toPart(w.slides);
				use("G28 through a point");
			} else if (form === "turn" && axes.length && !w.tcp && !w.tilt) {
				absolute(false);
				say(`G28 ${AXES[k]}0. ${axes.map(axis => `${axis.letter}0.`).join(" ")}`);
				w.angles = { A: 0, B: 0, C: 0 };
				use("G28 of a rotary axis");
			} else {
				absolute(false);
				say(`G28 ${AXES[k]}0.`);
			}
			// A tilted or turned axis can move all three to the point, and only the one goes home.
			w.slides = w.slides.map((value, i) => i === k ? 0 : value);
			readAgain();
			use("G28");
			finish({ kind: "home", through }, before);
			absolute();
		},
		mirror() {
			if (w.tilt || w.scale || w.rotation || w.polar) return;
			absolute();
			if (w.mirror) {
				say(random.chance(0.5) ? "G50.1" : `G50.1 ${[0, 1].filter(k => w.mirror.by[k] < 0).map(k => `${AXES[k]}0.`).join(" ")}`);
				w.mirror = undefined;
				readAgain();
				use("G50.1");
				w.fresh = true;
				return;
			}
			const named = random.pick([[0], [1], [0, 1]]), centre = [0, 0, 0], by = [1, 1, 1];
			for (const k of named) { centre[k] = round(random.between(-20, 20)); by[k] = -1; }
			say(`G51.1 ${named.map(k => AXES[k] + write(centre[k])).join(" ")}`);
			w.mirror = { by, centre };
			w.fresh = true;
			use("G51.1");
		},
		scale() {
			if (w.tilt || w.rotation || w.polar) return;
			absolute();
			if (w.scale) {
				say("G50");
				w.scale = undefined;
				readAgain();
				use("G50");
				w.fresh = true;
				return;
			}
			const unit = { hundredThousandth: 0.00001, thousandth: 0.001, factor: 1 }[steps];
			const isPerAxis = random.chance(0.4), centre = [0, 1, 2].map(() => round(random.between(-15, 15)));
			const factor = () => {
				const value = Number(random.pick([0.25, 0.5, 0.75, 1.5, 2, 3]).toFixed(3)), isWhole = Number.isInteger(value / unit) && random.chance(0.7);
				use(isWhole ? `G51 in ${steps}` : "G51 with a decimal point");
				return [value, isWhole ? String(Math.round(value / unit)) : write(value)];
			};
			const list = isPerAxis ? [factor(), factor(), factor()] : Array(3).fill(factor());
			if (isPerAxis && random.chance(0.5)) list[1] = list[0];
			// A negative one mirrors the axis as well.
			if (isPerAxis && random.chance(0.3)) { const k = random.int(0, 1); list[k] = [-list[k][0], `-${list[k][1]}`]; use("negative G51"); }
			w.scale = { by: list.map(([value]) => value), centre };
			say(`G51 ${centre.map((value, k) => AXES[k] + write(value)).join(" ")} ${isPerAxis ? list.map(([, text], k) => "IJK"[k] + text).join(" ") : `P${list[0][1]}`}`);
			w.fresh = true;
			use(isPerAxis ? "G51 I J K" : "G51 P");
		},
		rotate() {
			if (w.tilt || w.polar || w.fresh && w.rotation) return;
			if (w.rotation && random.chance(0.6)) {
				absolute();
				say("G69");
				w.rotation = undefined;
				readAgain();
				w.fresh = true;
				use("G69");
				return;
			}
			const isAdded = Boolean(w.rotation) && random.chance(0.5);
			absolute(!isAdded);
			const { u, v } = w.plane, centre = [0, 0, 0], angle = round(random.pick([90, 45, 30, -90, 180, random.between(-170, 170)]));
			centre[u] = round(random.between(-20, 20));
			centre[v] = round(random.between(-20, 20));
			say(`G68 ${AXES[u]}${write(centre[u])} ${AXES[v]}${write(centre[v])} R${write(angle)}`);
			use("G68", ...(w.rotation ? [isAdded ? "G68 added in G91" : "G68 replaced"] : []), ...(w.plane.code === "G17" ? [] : [`G68 in ${w.plane.code}`]));
			w.rotation = { plane: w.plane, centre, degrees: isAdded ? w.rotation.degrees + angle : angle };
			absolute();
			w.fresh = true;
		},
		polar() {
			if (w.tilt || w.fresh) return;
			absolute();
			say(w.polar ? "G15" : "G16");
			use(w.polar ? "G15" : "G16");
			w.polar = w.polar ? undefined : { radius: 0, angle: 0 };
			if (w.polar) actions.polarMove();
		},
		cycle() {
			if (w.plane.code !== "G17" || w.fresh || w.inverse || w.rotation && w.rotation.plane !== PLANES.G17) return;
			absolute();
			const code = random.pick(["G81", "G82", "G83", "G73", "G84", "G85", "G89"]), returns = random.pick(["G98", "G99"]);
			const r = round(random.between(1, 6)), bottom = round(r - random.between(3, 12)), before = now();
			const top = at(invert(chain()), toolNow())[2];
			if (top < r + 0.5) return;
			const extra = { G83: " Q2.5", G73: " Q2.5", G82: " P300", G89: " P300" }[code] || "";
			w.feed = random.int(50, 900);
			const rest = returns === "G98" ? top : r, sites = [];
			const drill = (x, y) => { sites.push([x, y]); w.p = [x, y, rest]; };
			const finishHoles = kind => {
				const linear = chain(), place = p => toPart(slidesOf(at(linear, p)));
				w.slides = slidesOf(at(linear, w.p));
				finish({ kind: "holes", holes: sites.splice(0).map(([x, y]) => [place([x, y, bottom]), place([x, y, r])]) }, kind);
			};
			if (w.polar) {
				const radius = round(random.between(8, 45)), angle = round(random.between(0, 180));
				const spot = degrees => [radius * Math.cos(degrees * D), radius * Math.sin(degrees * D)];
				say(`${returns} ${code} X${write(radius)} Y${write(angle)} Z${write(bottom)} R${write(r)}${extra} F${w.feed}.`);
				drill(...spot(angle));
				finishHoles(before);
				const next = now(), step = round(random.pick([30, 45, 60, 90, random.between(10, 100)])), count = random.int(2, 7);
				absolute(false);
				say(`Y${write(step)} ${random.pick("KL")}${count}`);
				for (let i = 1; i <= count; i++) drill(...spot(angle + step * i));
				Object.assign(w.polar, { radius, angle: angle + step * count, angleKnown: true });
				use("G16 repeated holes");
				finishHoles(next);
				absolute();
			} else {
				let x = round(random.between(-50, 50)), y = round(random.between(-50, 50));
				if (random.chance(0.3)) {
					// In G91 R is from where the tool is, and Z from R.
					absolute(false);
					const [dx, dy, dr, dz] = [x - w.p[0], y - w.p[1], r - top, bottom - r].map(round);
					say(`${returns} ${code} X${write(dx)} Y${write(dy)} Z${write(dz)} R${write(dr)}${extra} F${w.feed}.`);
					[x, y] = [w.p[0] + dx, w.p[1] + dy];
					use("cycle in G91");
				} else say(`${returns} ${code} X${write(x)} Y${write(y)} Z${write(bottom)} R${write(r)}${extra} F${w.feed}.`);
				drill(x, y);
				finishHoles(before);
				const next = now();
				if (random.chance(0.5)) {
					const dx = round(random.between(-12, 12)), dy = round(random.between(-12, 12)), count = random.int(1, 4);
					absolute(false);
					say(`X${write(dx)} Y${write(dy)} K${count}`);
					for (let i = 1; i <= count; i++) drill(x + dx * i, y + dy * i);
					use("repeated holes");
					finishHoles(next);
					absolute();
				} else {
					absolute();
					const to = round(random.between(-50, 50));
					say(`X${write(to)}`);
					drill(to, y);
					finishHoles(next);
				}
			}
			say("G80");
			use(code, returns, "G80");
		},
		compensation() {
			say(random.pick(["G41 D1", "G42 D1", "G40"]));
			use("G41", "G42", "G40");
		},
		turnAxes() {
			if (!axes.length || w.fresh || w.polar) return;
			const isStep = random.chance(0.25);
			absolute(!isStep);
			const named = axes.filter(() => random.chance(0.75)), before = now();
			if (!named.length) return;
			const angles = { ...w.angles };
			for (const axis of named) angles[axis.letter] = round(random.between(Math.max(axis.min ?? -100, -100), Math.min(axis.max ?? 100, 100)));
			const words = named.map(axis => axis.letter + write(isStep ? angles[axis.letter] - w.angles[axis.letter] : angles[axis.letter])).join(" ");
			if (isStep) for (const axis of named) angles[axis.letter] = w.angles[axis.letter] + round(angles[axis.letter] - w.angles[axis.letter]);
			const isAlone = random.chance(0.45), isRapid = random.chance(0.5);
			// In a tilted plane a step starts from where the turned tool is.
			const isReread = isStep && w.tilt && !w.tcp, old = w.angles;
			if (isReread) { w.angles = angles; readAgain(); w.angles = old; }
			const target = takeWords(point(), [0, 1, 2]);
			if (!isRapid) w.feed = random.int(50, 900);
			say(`${isRapid ? "G0" : "G1"} ${isAlone ? "" : `${wordsTo(target, [0, 1, 2])} `}${words}${isRapid ? "" : ` F${w.feed}.`}`);
			if (isReread) w.angles = angles;
			const tool = isAlone ? toolNow() : moveTo(target);
			w.angles = angles;
			// Only G43.4 moves the slides for a turn of its own.
			if (!isAlone || w.tcp) w.slides = slidesOf(tool, angles);
			readAgain();
			w.oriented = Boolean(w.tilt);
			if (w.tilt) use("turn in G68.2");
			if (isStep) use("turn in G91");
			use(...named.map(axis => `${axis.letter} on a ${axis.carries}`), w.tcp ? "turn in G43.4" : "turn");
			const halfway = Object.fromEntries(Object.keys(angles).map(letter => [letter, (angles[letter] + before.angles[letter]) / 2]));
			const middle = w.tcp ? undefined : toPart(before.slides.map((value, k) => (value + w.slides[k]) / 2), halfway);
			finish({ kind: isRapid ? "rapid" : "feed", isTurn: true, isAlone, middle }, before);
			absolute();
		},
		tcp() {
			if (!axes.length || w.tilt || w.fresh || w.polar || w.mirror || w.scale || w.rotation) return;
			say(w.tcp ? "G49" : random.pick(["G43.4 H1", "G43.5 H1"]));
			if (w.tcp && w.length !== undefined && random.chance(0.5)) say("G43 H1");
			w.tcp = !w.tcp;
			readAgain();
			use("G43.4", "G49");
		},
		tilt() {
			if (w.fresh || w.polar || w.mirror || w.scale || w.rotation) return;
			absolute();
			if (w.tilt && random.chance(0.6)) {
				say("G69");
				w.tilt = undefined;
				w.oriented = false;
				readAgain();
				use("G69 after G68.2");
				return;
			}
			if (w.tilt && !random.chance(0.5)) return;
			const isAdded = Boolean(w.tilt), code = isAdded ? "G68.4" : "G68.2";
			const o = [0, 1, 2].map(() => round(random.between(-25, 25))), small = () => round(random.between(-70, 70)), form = random.int(0, 4);
			const place = (matrix, from = o) => mul(shift(from), matrix);
			const fromColumns = (x, y, z) => [[x[0], y[0], z[0], 0], [x[1], y[1], z[1], 0], [x[2], y[2], z[2], 0], [0, 0, 0, 1]];
			const unitOf = v => v.map(value => value / size(v));
			const words = (letters, values) => values.map((value, i) => letters[i] + write(value)).join(" ");
			const [i, j, k] = [small(), small(), small()];
			let own;
			if (form === 0) {
				say(`${code} ${words("XYZ", o)} ${words("IJK", [i, j, k])}`);
				own = place(mul(turn(Z, i), turn(X, j), turn(Z, k)));
			} else if (form === 1) {
				const order = random.pick([123, 132, 213, 231, 312, 321]);
				say(`${code} P1 Q${order} ${words("XYZ", o)} ${words("IJK", [i, j, k])}`);
				own = place(String(order).split("").reduce((m, digit) => mul(turn([X, Y, Z][digit - 1], [i, j, k][digit - 1]), m), identity()));
			} else if (form === 2) {
				const [a, b, c] = [0, 1, 2].map(() => [0, 1, 2].map(() => round(random.between(-30, 30))));
				const x = less(b, a), side = less(c, a), up = crossOf(x, side);
				if (size(x) < 5 || size(up) / size(x) < 5 || Math.abs(up[2]) / size(up) < 0.15) return;
				const more = [0, 1, 2].map(() => round(random.between(-5, 5))), extra = round(random.between(-40, 40));
				say(`${code} P2 Q0 ${words("XYZ", more)} R${write(extra)}`);
				for (const [index, value] of [a, b, c].entries()) say(`${code} P2 Q${index + 1} ${words("XYZ", value)}`);
				const z = unitOf(up);
				const facing = mul(fromColumns(unitOf(x), crossOf(z, unitOf(x)), z), turn(Z, extra));
				own = mul(shift(a), facing, shift(more));
			} else if (form === 3) {
				const m = mul(turn(Z, i), turn(X, j)), [x, z] = [[1000, 0, 0], [0, 0, 1000]].map(v => at(m, v).map(round));
				say(`${code} P3 Q1 ${words("XYZ", o)} ${words("IJK", x)}`);
				say(`${code} P3 Q2 ${words("IJK", z)}`);
				own = place(fromColumns(unitOf(x), crossOf(unitOf(z), unitOf(x)), unitOf(z)));
			} else {
				// X turned about Y by I, and Y turned about X by J, lie in the plane; K turns it.
				const x = at(turn(Y, i), X), y = at(turn(X, j), Y), z = unitOf(crossOf(x, y));
				if (size(crossOf(x, y)) < 0.2) return;
				say(`${code} P4 ${words("XYZ", o)} ${words("IJK", [i, j, k])}`);
				own = place(mul(fromColumns(x, crossOf(z, x), z), turn(Z, k)));
			}
			w.tilt = isAdded ? mul(w.tilt, own) : own;
			w.oriented = false;
			readAgain();
			use(`${code}`, `G68.2 P${form}`);
			if (axes.length === 2 && random.chance(0.8)) actions.orient();
		},
		orient() {
			if (!w.tilt || axes.length !== 2 || w.oriented) return;
			const keepsTip = random.chance(0.4), before = now(), rotation = less(at(w.tilt, Z), at(w.tilt, [0, 0, 0]));
			say(keepsTip ? "G53.6" : "G53.1");
			use(keepsTip ? "G53.6" : "G53.1");
			// Which of the angles that fit is the machine's choice: found by trying them.
			const solved = findAngles(rotation);
			if (!solved) { if (solved === undefined) expect({ kind: "unreachable" }); w.oriented = false; w.lost = true; say("G0 X0. Y0. Z0."); return; }
			const tip = toPart(w.slides);
			w.angles = solved;
			if (keepsTip) w.slides = toSlides(tip);
			readAgain();
			w.oriented = true;
			const halfway = Object.fromEntries(Object.keys(solved).map(letter => [letter, (solved[letter] + before.angles[letter]) / 2]));
			finish({ kind: "orient", keepsTip, middle: keepsTip ? undefined : toPart(before.slides, halfway) }, before);
		}
	};

	// The nearest angles that square the tool to a plane, by Newton's method from all around.
	function findAngles(direction) {
		const [first, second] = axes, letters = [first.letter, second.letter], found = [];
		const off = (a, b) => less(toolOn({ [letters[0]]: a, [letters[1]]: b }), direction);
		for (let a0 = -170; a0 < 190; a0 += 45) for (let b0 = -165; b0 < 195; b0 += 45) {
			let a = a0, b = b0, error = off(a, b);
			for (let i = 0; i < 25 && size(error) > 1e-12; i++) {
				const da = less(off(a + 1e-4, b), off(a - 1e-4, b)).map(value => value / 2e-4), db = less(off(a, b + 1e-4), off(a, b - 1e-4)).map(value => value / 2e-4);
				const [aa, ab, bb, ae, be] = [dotOf(da, da), dotOf(da, db), dotOf(db, db), dotOf(da, error), dotOf(db, error)], det = aa * bb - ab * ab;
				if (Math.abs(det) < 1e-14) break;
				const limit = value => Math.max(-40, Math.min(40, value));
				a -= limit((bb * ae - ab * be) / det);
				b -= limit((aa * be - ab * ae) / det);
				error = off(a, b);
			}
			if (size(error) > 1e-9) continue;
			const wrap = value => ((value + 180) % 360 + 360) % 360 - 180;
			[a, b] = [wrap(a), wrap(b)];
			const same = (x, y) => Math.abs(wrap(x - y)) < 1e-4;
			if (!found.some(([x, y]) => same(x, a) && same(y, b))) found.push([a, b]);
		}
		// Close to straight up the search can miss the answer, and then nothing is claimed.
		if (!found.length) return null;
		// Every whole turn of each that the axis can reach, the nearest one.
		const reach = (axis, base) => {
			const now = w.angles[axis.letter];
			return Array.from({ length: 41 }, (_, k) => base + (k - 20) * 360).filter(angle => angle >= (axis.min ?? -Infinity) - 1e-9 && angle <= (axis.max ?? Infinity) + 1e-9).sort((x, y) => Math.abs(x - now) - Math.abs(y - now))[0];
		};
		const options = found.map(([a, b]) => [reach(first, a), reach(second, b)]).filter(pair => pair.every(value => value !== undefined));
		if (!options.length) return undefined;
		// FANUC: the axis nearest the machine's bed moves least, then the other.
		const last = axes.filter(axis => axis.carries === "table").at(-1) || second;
		const cost = ([a, b]) => { const moves = [Math.abs(a - w.angles[letters[0]]), Math.abs(b - w.angles[letters[1]])]; return last === first ? moves : moves.reverse(); };
		options.sort((p, q) => { const [a, b] = cost(p), [c, d] = cost(q); return Math.abs(a - c) > 1e-3 ? a - c : b - d; });
		// Square already, the other axis can be anywhere. Two answers as near as each other are
		// told, and for two that only nearly are, nothing is claimed.
		const apart = options.length > 1 ? Math.max(...cost(options[0]).map((value, k) => Math.abs(value - cost(options[1])[k]))) : Infinity;
		if (found.length > 2 || apart >= 1e-9 && apart < 1e-2) return null;
		if (apart < 1e-9) return undefined;
		return { ...w.angles, [letters[0]]: options[0][0], [letters[1]]: options[0][1] };
	}

	// ---- The program ----
	say("G21 G17 G90 G94 G40 G49 G80");
	say("G54");
	if (axes.some(axis => axis.carries === "head")) {
		w.length = round(random.between(40, 160));
		say(`G10 L10 P1 R${write(w.length)}`);
		say("G43 H1");
		use("G10 L10", "G43");
	}
	w.p = [5, -5, 30];
	w.slides = slidesOf(w.p);
	say(`G0 X5. Y-5. Z30.${axes.map(axis => ` ${axis.letter}0.`).join("")}`);
	const names = Object.keys(actions).filter(name => name !== "polarMove");
	const weights = { line: 6, arc: 5, corner: 2, rotate: 3, scale: 2, mirror: 2, polar: 2, cycle: 3, turnAxes: axes.length ? 4 : 0, tilt: 3, tcp: axes.length ? 2 : 0 };
	const bag = names.flatMap(name => Array(weights[name] ?? 1).fill(name));
	for (let i = 0; i < length && !w.lost; i++) {
		if (w.fresh) actions.line();
		actions[random.pick(bag)]();
	}
	say("M30");
	const options = {
		machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", rapidRate: 6000,
		workOffsets: Object.fromEntries(Object.entries(offsets).map(([name, [x, y, z]]) => [name, { x, y, z }])),
		scaling: { unit: steps }, ...(machine.rapidPath ? { rapidPath: machine.rapidPath, rapidRates: machine.rapidRates } : {}),
		...(axes.length ? { rotaryAxes: axes } : {})
	};
	return { seed, machine: machine.name, text: lines.join("\n"), options, checks, used: [...used] };
}

module.exports = { makeProgram, makeRandom, MACHINES };
