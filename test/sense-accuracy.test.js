// What Sense says must be what the other features say: motion hovers against
// Vision's moves, and the bottom bar against the engine's own modal state.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { provideKaijuSenseHover } = require("../src/kaijuSense/hover");
const { Position } = host;

test.before(() => host.activate());
test.beforeEach(() => {
	configurationValues.clear();
	vscode.window.activeColorTheme = { kind: 2 };
	vscode.ColorThemeKind = { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 };
});

const MILL = { machineMode: "mill", xAxisMode: "radius", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perMinute", rapidRate: 10000 };
const LATHE = { machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "fanucIso", samples: 24, defaultFeedMode: "perRev", rapidRate: 10000 };

let documents = 0;
const program = source => makeDocument(source, { uri: `accuracy-${documents++}.nc` });

async function open(source, mode = "mill") {
	const document = host.makeTextDocument(source, `accuracy-hover-${documents++}.nc`);
	await machine.setMachineMode(document, mode);
	await host.showEditor(document, 0);
	return document;
}

const readable = hover => hover && (hover.contents[0] || hover.contents).value.replace(/<\/td>/g, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const hoverAt = async (document, line, character) => readable(await provideKaijuSenseHover(document, new Position(line, character)));

const EXAMPLES = path.join(__dirname, "..", "examples");
const PROGRAMS = [
	...fs.readdirSync(EXAMPLES).filter(name => name.endsWith(".nc"))
		.map(name => ({ name, text: fs.readFileSync(path.join(EXAMPLES, name), "utf8"), options: /^0[125]/.test(name) ? LATHE : MILL })),
	{ name: "dwells", options: MILL, text: "G90 G0 X0. Y0. Z0.\nG4 X5.\nG1 X10. F100.\nG04 P500\nG1 Y5.\nG91 G4 X1.\nG1 X2." },
	{ name: "lathe dwells", options: LATHE, text: "G0 X20. Z1.\nG1 Z-5. F.1\nG04 U2.\nG1 X30.\nG4 X1.5\nG0 X50." },
	{ name: "reference returns", options: MILL, text: "G90 G0 X0. Y0. Z5.\nG1 X5. Y5. F100.\nG91 G0 G28 Z0.\nG90 G0 G28 X8. Y9.\nG0 X1.\nG28 Y0.\nG1 Y3." },
	{ name: "lathe reference returns", options: LATHE, text: "G0 X20. Z1.\nG1 Z-5. F.1\nG0 G28 U0. W0.\nG0 X5. Z5.\nG1 X7." },
	{ name: "frames", options: MILL, text: "G90 G0 X0. Y0. Z5.\nG10 L2 P1 X10. Y10. Z0.\nG1 X5. F100.\nG52 X3.\nG1 X6.\nG92 X0.\nG1 X7.\nG53 G0 Z-10.\nG55 G0 X1." },
	{ name: "cycles", options: MILL, text: "G90 G0 X0. Y0. Z5.\nG98 G81 X1. Z-5. R1. F100.\nX2.\nG80 G0 X20.\nG83 X3. Z-5. R1. Q1.\nG0 Z50.\nG1 X0. F100." },
	{ name: "calls and transforms", options: MILL, text: "G90 G0 X0. Y0. Z5.\nG65 P9000 X50. Y20. Z3.\nG1 X5. F100.\nG68 X10. Y10. R45.\nG1 X9.\nG69\nG1 X6." },
	{ name: "corners", options: MILL, text: "G90 G0 X0. Y0. Z0.\nG1 X10. ,R2. F100.\nG1 Y10. ,C1.\nG1 X0." },
	{ name: "probing", options: MILL, text: "G90 G0 X0. Y0. Z5.\nG31 Z-10. F100. (TOUCH [@-3.2])\nG0 X5.\nG1 Z0." }
];

test("a motion hover gives the distance, time, start and end Vision and Chronoblade give", () => {
	let compared = 0;
	for (const { name, text, options } of PROGRAMS) {
		const document = program(text);
		const vision = motion.analyzeVisionRange(document, undefined, options).rows.filter(row => row.type === "motion" && !row.cycleId && !/^,/.test(row.instruction));
		const times = new Map();
		for (const row of motion.analyzeChronobladeRange(document, undefined, options).rows) {
			if (!row.cycleId && !/^,/.test(row.instruction) && Number.isFinite(row.timeSeconds) && row.distance > 0) times.set(row.lineNumber, (times.get(row.lineNumber) || 0) + row.timeSeconds);
		}
		for (let line = 0; line < document.lineCount; line++) {
			const words = motion.parseWords(motion.maskCodeLine(document.lineAt(line).text, options));
			const code = words.filter(word => word.letter === "G").map(word => motion.getMotionCodeForGCode(word.value, options)).filter(Number.isFinite).at(-1);
			const rows = vision.filter(row => row.lineNumber === line + 1);
			if (code === undefined || !rows.length) continue;
			const where = `${name}, line ${line + 1}: ${document.lineAt(line).text.trim()}`;
			const estimate = motion.estimateMotionAtLine(document, line, { code }, options);
			assert.ok(estimate, where);
			const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 1e-6, `${where}: ${what} ${actual}, not ${expected}`);
			near(estimate.distance, rows.reduce((sum, row) => sum + row.distance, 0), "distance");
			if (times.has(line + 1)) near(estimate.timeSeconds, times.get(line + 1), "time");
			for (const axis of ["x", "y", "z"]) {
				if (Number.isFinite(rows[0].start[axis])) near(estimate.start[axis], rows[0].start[axis], `start ${axis}`);
				if (Number.isFinite(rows.at(-1).end[axis])) near(estimate.end[axis], rows.at(-1).end[axis], `end ${axis}`);
			}
			compared++;
		}
	}
	assert.ok(compared > 80, `${compared} moves compared`);
});

test("a dwell's X or U is a time everywhere: arcs, system variables and hovers", () => {
	const arc = dwell => [...motion.analyzeArcsInDocument(program(`G90 G17 G0 X0. Y0. Z0.\n${dwell}\nG2 X10. Y0. I5. J0. F100.`), MILL).values()].map(({ validation }) => validation.valid);
	assert.deepEqual(arc("G4 X5."), [true]);
	const system = motion.createSystemMacroReader(MILL);
	for (const block of ["G90 G54 G0 X1. Y0. Z0.", "G4 X5."]) system.advance(block, new Map(), new Map());
	assert.equal(system.read("#5041"), 1);
	assert.equal(motion.estimateMotionAtLine(program("G90 G0 X0. Y0. Z0.\nG1 G4 X5."), 1, { code: 1 }, MILL), undefined, "a dwell isn't a move");
});

test("a motion code has a hover however the block is spaced", async () => {
	for (const [block, text] of [["G01X10.F100.", "G01"], ["N10G01 X10. F100.", "G01"], ["G90G1X10.F100.", "G1"], ["g1x10f100", "g1"], ["G 1 X10. F100.", "G 1"], ["N5 G90 G1 X10. F100.", "G1"]]) {
		const document = await open(`G90 G0 X0. Y0. Z0.\n${block}`);
		const start = block.lastIndexOf(text);
		for (const character of [start, start + text.length]) assert.match(await hoverAt(document, 1, character) || "none", /Linear feed/, `${block} at ${character}`);
	}
	const document = await open("G90 G0 X0. Y0. Z0.\n(G1 X5.) G0 X1.\nG90G0X2.");
	assert.equal(await hoverAt(document, 1, 2), undefined, "a comment");
	assert.equal(await hoverAt(document, 2, 1), "G90 Absolute programming KAIJU Sense", "another code on the line");
	assert.match(await hoverAt(document, 2, 3), /Rapid move/, "between two codes");
});

test("a reference return's hover is the whole return", async () => {
	const document = await open("G90 G0 X0. Y0. Z0.\nG1 X5. Y5. Z5. F100.\nG0 G28 X8.\nG0 G28");
	const text = await hoverAt(document, 2, 1);
	assert.match(text, /Reference return to machine zero/);
	assert.match(text, /X 5\.000 0\.000 -5\.000/);
	assert.match(text, /Path length 11\.000/);
	assert.doesNotMatch(text, /distance is zero/);
	assert.equal(await hoverAt(document, 3, 1), "G0 Rapid positioning KAIJU Sense", "no axis, no move");

	const others = await open("G90 G0 X0. Y0. Z5.\nG0 G27 X5.\nG0 G30 Z2.\nG0 X1.\nG0 G29 Z1.");
	assert.match(await hoverAt(others, 1, 1), /Reference position check .*Path length 5\.000/);
	const unset = await hoverAt(others, 2, 1);
	assert.match(unset, /Reference return to 2nd reference position .*isn't set for Z/);
	assert.match(unset, /Z 5\.000 unknown unknown .*Path length unknown/);
	assert.match(await hoverAt(others, 4, 1), /Return from reference/);
});
