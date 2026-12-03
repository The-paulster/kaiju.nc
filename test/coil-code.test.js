// Coil's code, run through the shared engine and Alert: every circle, helix and spiral
// it writes must cut the size and depth asked for, and every arc the shape solved.
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const { initializeMachineMode } = require("../src/MetaMachineMode");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { evaluateNumericExpression } = require("../src/MetaMacroEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { writeTurns, writeArc } = require("../src/kaijuCoil/code");
const { followMacros } = require("../src/kaijuCoil/formulas");
const { makeShape, solveArc, give, readShape } = require("../src/kaijuCoil/arc");
const terms = require("../src/kaijuCoil/terms");

const CODES = { rapid: "G0", linear: "G1", cw: "G2", ccw: "G3", xy: "G17", xz: "G18", yz: "G19", absolute: "G90", incremental: "G91" };
const AXES = { xy: ["x", "y", "z"], xz: ["z", "x", "y"], yz: ["y", "z", "x"] };
const MACROS = new Map([["#501", 42], ["#502", 12], ["#503", 3], ["#504", 1], ["#505", -10], ["#506", 30], ["#507", 5]]);
const evaluate = (text, values = MACROS) => evaluateNumericExpression(`[${text}]`, values, new Map());
const DEGREES = Math.PI / 180;

test.before(() => {
	configurationValues.clear();
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
});

function run(source, options = {}) {
	const document = makeDocument(source);
	const trace = buildExecutionTrace(document, { includeDecompositionData: true });
	const vision = analyzeVisionRange(document, undefined, { machineMode: "mill", xAxisMode: "radius", rapidRate: 10000, ...options, executionTrace: trace });
	let findings = [];
	updateDiagnostics(document, { set: (uri, found) => { findings = found; }, delete() {} });
	return {
		problems: trace.problems.map(problem => problem.message),
		findings: findings.map(finding => finding.message),
		moves: vision.rows.filter(row => row.type === "motion"),
		warnings: vision.rows.flatMap(row => row.warnings || []).filter(text => !/zero\.|Rapid rate/.test(text))
	};
}

const makeBlock = changes => ({
	shape: "helix", turn: 1, given: "hole", arcIn: true, flat: true, even: true, feedAtWall: true, loop: "", mark: "(KAIJU HELIX)", ...changes,
	fields: { centreU: "0.", centreV: "0.", hole: "42.", tool: "12.", radius: "15.", startAngle: "0.", top: "0.", bottom: "-10.", pitch: "3.", step: "5.", feed: "900.", ...changes.fields }
});
const makeSetting = changes => ({ plane: "xy", programPlane: "xy", incremental: false, programIncremental: false, codes: CODES, places: 3, ...changes });
const getTexts = (block, setting = {}) => writeTurns(makeBlock(block), makeSetting(setting), evaluate).map(line => line.text);

function* variants() {
	let index = 0;
	for (const plane of ["xy", "xz", "yz"]) for (const shape of ["helix", "spiral", "circle"]) for (const turn of [1, -1]) for (const incremental of [false, true]) {
		for (const arcIn of [true, false]) for (const even of [true, false]) for (const loop of ["", "#100"]) for (const macros of [false, true]) {
			if (shape !== "helix" && !even) continue;
			index++;
			yield { plane, shape, turn, incremental, programIncremental: index % 3 === 0, arcIn, even, loop, macros, startAngle: ["0.", "90.", "-30.", "#506"][index % 4] };
		}
	}
}

test("every variant cuts the asked size and depth, without an alert", () => {
	for (const variant of variants()) {
		const { plane, shape, incremental, programIncremental, macros, even } = variant;
		const helix = shape === "helix";
		const sizes = macros ? { hole: "#501", tool: "#502", pitch: "#503", step: "#507" } : { hole: "42.", tool: "12.", pitch: "3.", step: "5." };
		// The tool is at 3, 3, 5; the hole at 10, -5, from 1 down to -10.
		const heights = !incremental ? macros ? { top: "#504", bottom: "#505" } : { top: "1.", bottom: "-10." } : { top: "-4.", bottom: helix ? "-11." : "-15." };
		const fields = { ...sizes, ...heights, startAngle: variant.startAngle, centreU: incremental ? "7." : "10.", centreV: incremental ? "-8." : "-5." };
		const lines = getTexts({ ...variant, fields }, { plane, incremental, programIncremental });
		const [u, v, w] = AXES[plane];
		const start = { [u]: 3, [v]: 3, [w]: 5 };
		const head = [...[...MACROS].map(([name, value]) => `${name}=${value}.`), "G90 G17 G21 G54 G94", "M3 S6500", `G0 X${start.x}. Y${start.y}. Z${start.z}.`, ...(programIncremental ? ["G91"] : [])];
		const result = run([...head, ...lines, "M30"].join("\n"));
		const where = JSON.stringify(variant) + "\n" + lines.join("\n");
		assert.deepEqual([result.problems, result.findings, result.warnings], [[], [], []], where);
		const moves = result.moves.slice(1);
		const fromCentre = point => Math.hypot(point[u] - 10, point[v] + 5);
		const arcs = moves.filter(move => move.motionCode > 1);
		assert.ok(Math.abs(Math.max(...arcs.flatMap(move => move.points.map(fromCentre))) - 15) < 0.02, `size: ${where}`);
		assert.ok(Math.abs(Math.min(...moves.map(move => move.end[w])) + 10) < 0.002, `depth: ${where}`);
		if (shape !== "spiral") assert.ok(fromCentre(moves[moves.length - 1].end) < 0.002, `back at the centre: ${where}`);
		const drops = arcs.map(move => Math.round((move.start[w] - move.end[w]) * 100) / 100).filter(drop => drop > 0.001);
		assert.deepEqual(drops, !helix ? [] : even ? [2.75, 2.75, 2.75, 2.75] : [3, 3, 3, 2], where);
	}
});

test("the feed at the wall is right for small feeds, per revolution and in inch", () => {
	const feedsOf = (block, setting) => [...new Set(getTexts(block, setting).slice(1).join(" ").match(/F[^ ]+/g))];
	const small = { hole: "30.", tool: "12." };
	for (const [feed, words] of [["0.15", ["F0.15", "F0.09"]], ["0.1", ["F0.1", "F0.06"]], ["0.08", ["F0.08", "F0.048"]], ["0.0005", ["F0.0005", "F0.0003"]], ["0.00015", ["F0.00015", "F0.00009"]], ["7.3", ["F7.3", "F4.38"]], ["500.", ["F500.", "F300."]], ["1234.5", ["F1234.5", "F740.7"]]]) {
		for (const places of [3, 4]) assert.deepEqual(feedsOf({ fields: { ...small, feed } }, { places }), words, feed);
		assert.deepEqual(feedsOf({ fields: { ...small, feed }, feedAtWall: false }), [words[0]], "as typed");
		assert.deepEqual(feedsOf({ shape: "spiral", fields: { ...small, feed } }), [words[0]], "as typed");
	}
	assert.deepEqual(feedsOf({ fields: { ...small, feed: "#504/10." } }), ["F[#504/10.]", "F[[#504/10.]*3./5.]"]);
	// What the engine makes of it.
	const cases = [["G21", "G95", [0.3, 0.15, 0.1, 0.08, 0.033, 0.005, 0.0007]], ["G20", "G95", [0.012, 0.004, 0.0015, 0.0008, 0.0002]], ["G20", "G94", [20, 1.5, 0.35, 0.02]], ["G21", "G94", [900, 35, 4, 0.5]]];
	for (const [units, mode, feeds] of cases) for (const feed of feeds) for (const [hole, tool] of [[30, 12], [42, 12], [12.7, 12], [20, 6.35]]) for (const shape of ["circle", "helix"]) {
		const inch = units === "G20";
		const text = value => terms.formatNumber(inch ? value / 25.4 : value, inch ? 4 : 3);
		const sizes = { hole: text(hole), tool: text(tool), bottom: text(-10), pitch: text(3), feed: terms.formatNumber(feed, 6) };
		const lines = getTexts({ shape, fields: sizes }, { places: inch ? 4 : 3 });
		const result = run([`G90 G17 ${units} G54 ${mode}`, "M3 S1000", "G0 X0. Y0. Z5.", ...lines, "M30"].join("\n"));
		const where = `${units} ${mode} F${feed} ${hole} ${tool}\n${lines.join("\n")}`;
		assert.deepEqual([result.problems, result.findings], [[], []], where);
		const [wide, narrow] = [Number(sizes.hole), Number(sizes.tool)];
		for (const move of result.moves.filter(item => item.motionCode > 1)) {
			const real = move.distance / move.timeSeconds * 60 / (mode === "G95" ? 1000 : 1);
			const wanted = feed * (wide - narrow) / wide;
			assert.ok(Math.abs(real / wanted - 1) < 0.011, `${real} for ${wanted}: ${where}`);
		}
	}
});

test("plain numbers are plain lines, and only typed macros appear", () => {
	assert.deepEqual(getTexts({}), [
		"(KAIJU HELIX)", "G0 X0. Y0.", "G1 Z0. F900.", "G3 X15. Y0. I7.5 J0. F642.9",
		"G3 Z-2.5 I-15. J0.", "G3 Z-5. I-15. J0.", "G3 Z-7.5 I-15. J0.", "G3 Z-10. I-15. J0.", "G3 I-15. J0.", "G3 X0. Y0. I-7.5 J0.", "(KAIJU END)"
	]);
	const macros = getTexts({ fields: { hole: "#501", pitch: "#503" }, loop: "#100" }).join("\n");
	assert.deepEqual([...new Set(macros.match(/#\d+/g))].sort(), ["#100", "#501", "#503"]);
	assert.match(macros, /WHILE\[#100LT\[FUP\[10\.\/ABS\[#503\]\]\]\]DO1/);
});

test("with a loop macro the control counts the turns, and a bad depth per turn can't loop forever", () => {
	const block = getTexts({ fields: { hole: "#501", tool: "12.", pitch: "#503" }, loop: "#100" });
	for (const [pitch, turns] of [[3, 4], [2.5, 4], [1, 10], [-3, 4], [0.5, 20]]) {
		const result = run([`#501=42.`, `#503=${pitch}`, "G90 G17 G94", "M3 S1000", "G0 X0. Y0. Z5.", ...block, "M30"].join("\n"));
		assert.deepEqual(result.problems, [], `pitch ${pitch}`);
		const arcs = result.moves.filter(move => move.motionCode > 1);
		const drops = arcs.filter(move => move.start.z - move.end.z > 1e-6);
		assert.equal(drops.length, turns, `pitch ${pitch}`);
		assert.ok(Math.abs(arcs[arcs.length - 1].end.z + 10) < 1e-6);
	}
});

test("inch programs get four decimals, and a lathe U and W in diameter", () => {
	assert.match(getTexts({ fields: { hole: "1.3125", tool: "0.5", feed: "20." } }, { places: 4 }).join("\n"), /G3 X0\.4063 Y0\. I0\.2031 J0\./);
	const lathe = getTexts({ fields: { top: "0.", bottom: "-10." } }, { incremental: true, uvw: true, diameter: true, programPlane: "xz" });
	assert.deepEqual(lathe.slice(1, 5), ["G17", "G1 W0. F900.", "G3 U30. I7.5 J0. F642.9", "G3 W-2.5 I-15. J0."]);
	assert.ok(!lathe.some(line => /G9[01]/.test(line)));
	assert.equal(lathe.at(-2), "G18");
});

test("terms print what was typed, with numbers and factors kept short", () => {
	const { typed, num, add, subtract, multiply, divide, scale, word, call } = terms;
	const a = typed("#501", evaluate);
	const b = typed("-#502", evaluate);
	const cases = [
		[a, "X#501"], [b, "X-#502"], [typed("#501+1.", evaluate), "X[#501+1.]"], [typed("[#501]/[#502]", evaluate), "X[[#501]/[#502]]"], [typed("#BORE", () => 42), "X#BORE"],
		[scale(scale(a, 0.5), 0.5), "X[#501/4.]"], [scale(a, -0.5), "X-[#501/2.]"], [scale(a, 0.342), "X[#501*0.342]"], [scale(a, Math.SQRT2), "X[#501*1.414214]"],
		[add(num(10), a), "X[10.+#501]"], [add(add(a, num(3)), num(-3)), "X#501"], [subtract(a, a), "X0."], [subtract(num(10), scale(a, 0.5)), "X[10.-#501/2.]"],
		[subtract(num(10), add(a, b)), "X[10.-[#501-#502]]"], [multiply(add(a, num(1)), b), "X-[[1.+#501]*#502]"], [divide(a, add(b, num(2))), "X[#501/[2.-#502]]"], [divide(num(-6), a), "X-[6./#501]"],
		[call("SIN", num(180)), "X0."], [multiply(num(10), call("COS", typed("#506", evaluate))), "X[COS[#506]*10.]"]
	];
	for (const [term, text] of cases) {
		assert.equal(word("X", term, 3), text);
		if (!text.includes("BORE")) assert.ok(Math.abs(evaluate(text.slice(1)) - term.value) < 5e-5, `${text} = ${term.value}`);
	}
	assert.equal(word("X", num(-0.0001), 3), "X0.");
});

// ---- The arc solver

// A repeatable random number.
function makeRandom(seed) {
	let state = seed;
	return (from, to) => {
		state = (state * 1664525 + 1013904223) % 4294967296;
		return from + (to - from) * state / 4294967296;
	};
}

const READ = {
	startAngle: shape => shape.startAngle / DEGREES, endAngle: shape => shape.endAngle / DEGREES, outAngle: shape => shape.outAngle / DEGREES, sweep: shape => shape.sweep / DEGREES,
	radius: shape => shape.radius, endU: shape => shape.end[0], endV: shape => shape.end[1], centreU: shape => shape.centre[0], centreV: shape => shape.centre[1],
	outLength: shape => shape.outLength, outU: shape => shape.out[0], outV: shape => shape.out[1], outAlongU: shape => shape.out[0] - shape.end[0], outAlongV: shape => shape.out[1] - shape.end[1]
};
const SETS = [
	["tangentIn", "endU", "endV", "outU", "outV"], ["tangentIn", "tangentOut", "outAngle", "radius", "outLength"], ["tangentIn", "tangentOut", "outAngle", "endV", "outU"],
	["tangentIn", "tangentOut", "outU", "outV", "radius"], ["tangentIn", "tangentOut", "outAngle", "outU", "outV"], ["startAngle", "sweep", "radius", "outAngle", "outU"],
	["endU", "endV", "radius", "tangentOut", "outLength"], ["endU", "endV", "centreU", "outU", "outV"], ["centreU", "centreV", "endAngle", "tangentOut", "outAlongU"],
	["tangentIn", "sweep", "radius", "tangentOut", "outLength"], ["endU", "endV", "endAngle", "tangentOut", "outLength"]
];

test("five values give the shape they came from, or one that has them all", () => {
	const random = makeRandom(7);
	let exact = 0;
	let count = 0;
	for (let round = 0; round < 12; round++) for (const names of SETS) {
		const turn = random(0, 1) < 0.5 ? 1 : -1;
		const start = [random(-40, 40), random(-40, 40)];
		const startAngle = random(-3, 3);
		const sweep = random(0.4, 2.6);
		const shape = makeShape([startAngle, sweep, random(3, 30), names.includes("tangentOut") ? startAngle + turn * sweep : startAngle + turn * sweep + random(-1, 1), random(5, 40)], turn, start);
		const givens = Object.fromEntries(names.map(name => [name, READ[name] ? READ[name](shape) : true]));
		const problem = { start, lineInAngle: startAngle, turn, givens };
		const from = makeShape([startAngle + random(-0.3, 0.3), sweep + random(-0.2, 0.2), shape.radius * random(0.8, 1.2), shape.outAngle + random(-0.2, 0.2), shape.outLength * random(0.8, 1.2)], turn, start);
		const { shape: found, others, failed } = solveArc(problem, from);
		count++;
		assert.ok(!failed, names.join());
		for (const name of names.filter(item => READ[item])) {
			const gap = READ[name](found) - givens[name];
			assert.ok(Math.abs(/Angle/.test(name) ? Math.sin(gap * DEGREES / 2) : gap) < 1e-5, `${name} in ${names}`);
		}
		if ([found, ...others].some(item => Math.hypot(item.centre[0] - shape.centre[0], item.centre[1] - shape.centre[1], item.out[0] - shape.out[0], item.out[1] - shape.out[1]) < 1e-3)) exact++;
	}
	assert.ok(exact / count > 0.97, `${exact} of ${count} found the shape they came from`);
});

test("a new value lets go of as little as it must, its own kind first", () => {
	const shape = readShape({ start: [-30, 10], end: [-20, 20], centre: [-20, 10], turn: -1, out: [30, 20] });
	const problem = { start: [-30, 10], lineInAngle: Math.PI / 2, turn: -1, givens: { tangentIn: true, endU: -20, endV: 20, outU: 30, outV: 20 } };
	const line = give(problem, shape, "outAngle", 20);
	assert.equal(line.released.length, 1);
	assert.match(line.released[0], /^out[UV]$/);
	const tangent = give({ ...problem, givens: line.givens }, line.result.shape, "tangentOut", true);
	assert.ok(Math.abs(tangent.result.shape.endAngle - 20 * DEGREES) < 1e-6);
	assert.ok(Math.abs(tangent.result.shape.outAngle - 20 * DEGREES) < 1e-6);
	assert.ok("tangentIn" in tangent.givens && "outAngle" in tangent.givens, "the tangent and the forced angle are kept");
	assert.ok(give(problem, shape, "radius", -4).result.failed, "no arc has a negative radius");
});

test("without a line after it three values fix an arc", () => {
	const shape = readShape({ start: [0, 0], end: [10, 10], centre: [0, 10], turn: 1 });
	const problem = { start: [0, 0], lineInAngle: 0, turn: 1, hasLine: false, givens: { tangentIn: true, radius: 10, sweep: 90 } };
	const given = give(problem, shape, "endU", 8);
	assert.equal(Object.keys(given.givens).length, 3);
	assert.ok(Math.abs(given.result.shape.end[0] - 8) < 1e-6);
});

// ---- Formulas that follow the macros

// [given values as texts, the words that may be fixed numbers]
const FORMULAS = [
	[{ tangentIn: "", tangentOut: "", outAngle: "#506", endV: "20.", outU: "40." }, []],
	[{ tangentIn: "", tangentOut: "", outAngle: "#506", radius: "#502", outLength: "20." }, []],
	[{ tangentIn: "", tangentOut: "", outAngle: "#506", outU: "40.", outV: "30." }, []],
	[{ tangentIn: "", tangentOut: "", radius: "#502", outAngle: "15.", outLength: "#501" }, []],
	[{ tangentIn: "", sweep: "#506", radius: "10.", outAngle: "#506", outAlongU: "25." }, []],
	[{ tangentIn: "", endU: "#507", endV: "20.", outU: "40.", outV: "30." }, []],
	[{ tangentIn: "", endU: "#507-2.", endV: "20.", outAngle: "#506", outU: "40." }, []],
	[{ startAngle: "#506+60.", endU: "0.", endV: "20.", tangentOut: "", outLength: "20." }, ["X", "Y", "I", "J"]],
	[{ tangentIn: "", radius: "#502", endV: "19.", outU: "40.", outV: "30." }, ["X"]]
];

test("worked-out words follow the macros, or are listed as fixed", () => {
	let followed = 0;
	for (const turn of [-1, 1]) for (const [texts, mayBeFixed] of FORMULAS) {
		const start = [-20, 10];
		const lineInAngle = turn < 0 ? Math.PI / 2 : 0;
		const given = texts;
		const toGivens = values => Object.fromEntries(Object.entries(given).map(([name, text]) => [name, text === "" ? true : evaluate(text, values)]));
		const from = makeShape([lineInAngle, 1, 12, lineInAngle + turn, 30], turn, start);
		const problem = values => ({ start, lineInAngle, turn, givens: toGivens(values) });
		const solved = solveArc(problem(MACROS), from);
		if (solved.failed) continue;
		const shape = solved.shape;
		if (shape.turn !== turn) continue;
		const typedTerms = {};
		const known = {};
		if ("tangentIn" in given) known.startAngle = terms.num(lineInAngle / DEGREES);
		if ("tangentOut" in given) known.tangentOut = terms.num(0);
		for (const [name, text] of Object.entries(given)) {
			if (!text) continue;
			const term = terms.typed(text, evaluate);
			const index = name.endsWith("V") ? 1 : 0;
			const quantity = { endU: "dU", endV: "dV", outU: "oU", outV: "oV", outAlongU: "pU" }[name];
			known[quantity || name] = /^(end|out)[UV]$/.test(name) ? terms.subtract(term, terms.num(start[index])) : term;
			if (!terms.isNum(term) && /^(end|out)[UV]$/.test(name)) typedTerms[name] = term;
		}
		const used = [...new Set(Object.values(given).join(" ").match(/#\d+/g))];
		const follow = followMacros({
			shape, known, startTerms: start.map(terms.num), macros: used.map(name => [name, MACROS.get(name)]),
			solveWith: values => { const result = solveArc(problem(new Map([...MACROS, ...values])), shape); return result.failed ? undefined : result.shape; },
			evaluate: (text, values) => evaluate(text, new Map([...MACROS, ...values]))
		});
		const code = writeArc({ shape, texts: typedTerms, withLine: true }, makeSetting({}), follow);
		const where = JSON.stringify({ turn, given }) + ` ${code.words.join(" ")} / ${code.line.join(" ")}`;
		for (const letter of code.fixed) assert.ok(mayBeFixed.includes(letter), `${letter} is fixed: ${where}`);
		if (code.fixed.length) continue;
		// Change every macro by a tenth: the same text must still be the solver's arc.
		const changed = new Map([...MACROS].map(([name, value]) => [name, value * 1.1]));
		const again = solveArc(problem(changed), shape);
		if (again.failed || again.shape.turn !== turn) continue;
		followed++;
		const read = (letter, words) => { const found = words.find(word => word.startsWith(letter)); return found && evaluate(found.slice(1), changed); };
		const expected = { X: again.shape.end[0], Y: again.shape.end[1], I: again.shape.centre[0] - start[0], J: again.shape.centre[1] - start[1] };
		for (const [letter, value] of Object.entries(expected)) assert.ok(Math.abs(read(letter, code.words) - value) < 0.002, `${letter} with changed macros: ${where}`);
		const lineX = read("X", code.line);
		if (lineX !== undefined) assert.ok(Math.abs(lineX - again.shape.out[0]) < 0.002, `line X with changed macros: ${where}`);
		const lineY = read("Y", code.line);
		if (lineY !== undefined) assert.ok(Math.abs(lineY - again.shape.out[1]) < 0.002, `line Y with changed macros: ${where}`);
	}
	assert.ok(followed >= 10, `${followed} followed`);
});
