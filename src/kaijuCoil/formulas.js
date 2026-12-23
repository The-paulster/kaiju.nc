// Role: write an arc's worked-out values so that they follow the macros typed into its
// other fields. A formula is only used after it gives the solver's answer for changed
// macro values too; otherwise the value is fixed at today's number.
const { num, isNum, symbol, scale, add, subtract, multiply, divide, call, show } = require("./terms");

const DEGREES = Math.PI / 180;
// A slope is measured over a small step, and checked over larger ones that show a curve.
const STEP = 0.01;
const getReach = value => Math.max(0.05, Math.abs(value) * 0.02);
// A sine is as good as straight over less than a few degrees.
const ANGLE_REACH = 5;

// shape: the answer on show. known: the given quantities as terms, named as in RULES.
// macros: [[text, value, isAngle]] for the macros typed. solveWith(values) gives the shape
// for other macro values, or undefined. evaluate(text, values) gives a formula's value.
// unsure: whether a typed value reads a macro that can't be told, as #[..] does.
// startTerms: where the arc starts. Returns follow(quantity, by, from): the quantity
// times `by`, counted from zero instead of from the start when `from` is the index of
// its axis, as undefined (it doesn't depend on a macro), { term } or { fixed: true }.
function followMacros({ shape, known, macros, startTerms, unsure, solveWith, evaluate }) {
	// What was given as a number follows no macro.
	const isGiven = (quantity, from) => known[quantity] && isNum(known[quantity]) && (from === undefined || isNum(startTerms[from]));
	if (unsure) return (quantity, by, from) => isGiven(quantity, from) ? undefined : { fixed: true };
	if (!macros.length) return () => undefined;
	const solve = shift => {
		const values = new Map(macros.map(([name, value], index) => [name, value + shift[index]]));
		return { shift, values, shape: solveWith(values) };
	};
	const solveOne = (index, by) => solve(macros.map((macro, other) => other === index ? by : 0));
	const reach = (index, sign) => {
		const [, value, isAngle] = macros[index];
		const wide = isAngle && solveOne(index, sign * Math.max(ANGLE_REACH, getReach(value)));
		// There may be no arc that far on, as when a small sweep would turn negative.
		return wide && wide.shape ? wide : solveOne(index, sign * getReach(value));
	};
	const trials = [
		...macros.flatMap((macro, index) => [solveOne(index, STEP), reach(index, -1), reach(index, 1)]),
		solve(macros.map(([, value], index) => (index % 2 ? -1 : 1) * getReach(value) / 2))
	];
	let quantities;
	return (quantity, by = 1, from = undefined) => {
		if (isGiven(quantity, from)) return undefined;
		const read = item => ((from === undefined ? 0 : item.start[from]) + MEASURES[quantity](item)) * by;
		const now = read(shape);
		if (trials.some(trial => !trial.shape)) return { fixed: true };
		if (trials.every(trial => Math.abs(read(trial.shape) - now) < 1e-6)) return undefined;
		const line = followLine(read, now, trials, macros);
		if (line) return { term: line };
		quantities = quantities || deriveQuantities(shape, known);
		if (!quantities[quantity]) return { fixed: true };
		const term = scale(from === undefined ? quantities[quantity] : add(startTerms[from], quantities[quantity]), by);
		if (isNum(term)) return { fixed: true };
		const matches = trials.every(trial => Math.abs(evaluate(show(term), trial.values) - read(trial.shape)) < 5e-4);
		return matches ? { term } : { fixed: true };
	};
}

// A value that changes in straight proportion to the macros.
function followLine(read, now, trials, macros) {
	const slopes = macros.map((macro, index) => (read(trials[index * 3].shape) - now) / STEP);
	const straight = trials.every(trial => Math.abs(now + slopes.reduce((sum, slope, index) => sum + slope * trial.shift[index], 0) - read(trial.shape)) < 1e-6);
	if (!straight) return undefined;
	const clean = slopes.map(slope => Math.abs(slope) < 1e-5 ? 0 : Math.abs(slope - Math.round(slope)) < 1e-5 ? Math.round(slope) : slope);
	const rest = now - macros.reduce((sum, [, value], index) => sum + clean[index] * value, 0);
	const terms = macros.map(([name, value], index) => scale(symbol(name, value), clean[index]));
	return terms.reduce(add, num(Math.abs(rest) < 1e-6 ? 0 : Math.round(rest * 1e6) / 1e6));
}

// What each quantity is in a solved shape, to check a rule against. Angles in degrees.
// d: start to end, i: start to centre, o: start to the end of the line, p: that line.
const MEASURES = {
	radius: shape => shape.radius,
	startAngle: shape => shape.startAngle / DEGREES,
	endAngle: shape => shape.endAngle / DEGREES,
	sweep: shape => shape.sweep / DEGREES,
	outAngle: shape => shape.outAngle / DEGREES,
	outLength: shape => shape.outLength,
	dU: shape => shape.end[0] - shape.start[0],
	dV: shape => shape.end[1] - shape.start[1],
	iU: shape => shape.centre[0] - shape.start[0],
	iV: shape => shape.centre[1] - shape.start[1],
	oU: shape => shape.out[0] - shape.start[0],
	oV: shape => shape.out[1] - shape.start[1],
	pU: shape => shape.out[0] - shape.end[0],
	pV: shape => shape.out[1] - shape.end[1]
};
const ANGLES = new Set(["startAngle", "endAngle", "outAngle"]);

const sine = term => call("SIN", term);
const cosine = term => call("COS", term);
// [what it gives, what it needs, how]. `t` is the turn.
const RULES = [
	["endAngle", ["startAngle", "sweep"], (t, a, sweep) => add(a, scale(sweep, t))],
	["startAngle", ["endAngle", "sweep"], (t, b, sweep) => subtract(b, scale(sweep, t))],
	["outAngle", ["endAngle", "tangentOut"], (t, b) => b],
	["endAngle", ["outAngle", "tangentOut"], (t, out) => out],
	["iU", ["radius", "startAngle"], (t, r, a) => scale(multiply(r, sine(a)), -t)],
	["iV", ["radius", "startAngle"], (t, r, a) => scale(multiply(r, cosine(a)), t)],
	["radius", ["iU", "startAngle"], (t, i, a) => scale(divide(i, sine(a)), -t)],
	["radius", ["iV", "startAngle"], (t, i, a) => scale(divide(i, cosine(a)), t)],
	["radius", ["dU", "startAngle", "endAngle"], (t, d, a, b) => scale(divide(d, subtract(sine(b), sine(a))), t)],
	["radius", ["dV", "startAngle", "endAngle"], (t, d, a, b) => scale(divide(d, subtract(cosine(a), cosine(b))), t)],
	["dU", ["radius", "startAngle", "endAngle"], (t, r, a, b) => scale(multiply(r, subtract(sine(b), sine(a))), t)],
	["dV", ["radius", "startAngle", "endAngle"], (t, r, a, b) => scale(multiply(r, subtract(cosine(a), cosine(b))), t)],
	// Through a point, leaving the start at a known angle.
	["radius", ["startAngle", "dU", "dV"], (t, a, u, v) => scale(divide(add(multiply(u, u), multiply(v, v)), subtract(multiply(v, cosine(a)), multiply(u, sine(a)))), t / 2)],
	// Tangent to a line of known angle through a known point.
	["radius", ["startAngle", "outAngle", "oU", "oV", "tangentOut"], (t, a, b, u, v) => scale(divide(subtract(multiply(u, sine(b)), multiply(v, cosine(b))), subtract(num(1), call("COS", subtract(b, a)))), t)],
	["oU", ["dU", "pU"], (t, d, p) => add(d, p)],
	["oV", ["dV", "pV"], (t, d, p) => add(d, p)],
	["pU", ["oU", "dU"], (t, o, d) => subtract(o, d)],
	["pV", ["oV", "dV"], (t, o, d) => subtract(o, d)],
	["dU", ["oU", "pU"], (t, o, p) => subtract(o, p)],
	["dV", ["oV", "pV"], (t, o, p) => subtract(o, p)],
	["pU", ["outLength", "outAngle"], (t, length, angle) => multiply(length, cosine(angle))],
	["pV", ["outLength", "outAngle"], (t, length, angle) => multiply(length, sine(angle))],
	["pV", ["pU", "outAngle"], (t, u, angle) => multiply(u, call("TAN", angle))],
	["pU", ["pV", "outAngle"], (t, v, angle) => divide(v, call("TAN", angle))]
];

// Everything the given quantities lead to, as terms.
function deriveQuantities(shape, known) {
	const found = { ...known };
	const agrees = (name, term) => {
		const gap = term.value - MEASURES[name](shape);
		return Math.abs(ANGLES.has(name) ? Math.sin(gap * DEGREES / 2) * 2 / DEGREES : gap) < 1e-5;
	};
	for (let more = true; more;) {
		more = false;
		for (const [name, needs, make] of RULES) {
			if (found[name] || !needs.every(need => found[need])) continue;
			const term = make(shape.turn, ...needs.map(need => found[need]));
			if (!Number.isFinite(term.value) || !agrees(name, term)) continue;
			found[name] = term;
			more = true;
		}
	}
	return found;
}

module.exports = { followMacros };
