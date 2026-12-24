// Canned cycles made of a card and a macro file: KAIJU's own library, and a user's.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const cycles = require("../src/MetaCannedCycles");
const cards = require("../src/MetaCannedCycles/cards");
const motion = require("../src/MetaMotionEngine");
require("../src/MetaCycleMacro");

const library = cards.getCycleLibrary();
const base = {
	mill: { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", rapidRate: 600 },
	lathe: { machineMode: "latheDiameter", xAxisMode: "diameter", defaultFeedMode: "perRev", rapidRate: 6000, rapidRates: { c: 36000 } }
};

// Options for a machine that has these codes: { "cycle.peck_cycle_haas": 83 }.
function withCodes(codes, mode = "mill") {
	const bindings = { [mode]: Object.fromEntries(Object.entries(codes).map(([cycle, code]) => [cycle, { code }])) };
	const own = dialect.compileMachineCodes("fanucIso", bindings, "Cycle files test");
	return { ...base[mode], gCodeDialectId: own ? own.profile.id : "fanucIso" };
}

const round = value => Number(value.toFixed(4)) + 0;
const showTurningMove = ({ instruction, end }) => `${instruction} X${round(end.x)} Z${round(end.z)}${end.c === undefined ? "" : ` C${round(end.c)}`}`;
const showMove = row => `${row.instruction} X${round(row.end.x)} Y${round(row.end.y)} Z${round(row.end.z)}`;
function run(text, options) {
	const document = makeDocument(text);
	const vision = motion.analyzeVisionRange(document, undefined, options);
	const time = motion.analyzeChronobladeRange(document, undefined, options);
	return { rows: vision.rows, moves: vision.rows.filter(row => row.cycleId).map(row => row.end.y === undefined ? showTurningMove(row) : showMove(row)), time,
		warnings: [...new Set([...vision.rows, ...time.rows].flatMap(row => row.warnings || []))] };
}

function makeCard(card = {}) {
	return { format: "kaiju-cycle/1", label: "My cycle", code: "G185", words: { Z: "depth", R: "start", F: "feed" }, ...card };
}

function useShop(t, files) {
	const entries = [], problems = [];
	for (const [name, [card, macro]] of Object.entries(files)) {
		try { entries.push(cards.makeCardEntry(name, card, macro)); }
		catch (error) { problems.push({ name, message: error.message }); }
	}
	dialect.setCustomCycles(entries, problems);
	t.after(() => dialect.setCustomCycles([], []));
	return { entries, problems };
}

test("every library card has a macro, a name of its own and a place in the catalog", () => {
	const files = fs.readdirSync(cards.LIBRARY_DIRECTORY);
	assert.equal(files.length, library.length * 2, "each cycle is a card and a macro");
	assert.equal(new Set(library.map(entry => entry.id)).size, library.length);
	for (const entry of library) {
		const inCatalog = cycles.getCannedCycle(entry.id);
		assert.equal(inCatalog.name, entry.name);
		assert.equal(inCatalog.commonCode, entry.commonCode, entry.name);
		assert.equal(inCatalog.label, entry.label, entry.name);
		assert.ok(Object.keys(entry.makers).length, `${entry.name} names a maker`);
		assert.match(entry.macro, /\([^)]*#\d/, `${entry.name}'s macro explains its variables`);
	}
	for (const name of ["peck_cycle_fanuc", "peck_cycle_haas", "bolt_circle_cycle_mitsubishi"]) assert.ok(library.some(entry => entry.name === name), name);
});

for (const entry of library.filter(entry => entry.mode === "lathe")) {
	test(`${entry.name} makes the moves its card says`, () => {
		const { program, moves } = entry.example;
		const { rows, warnings, time } = run(["G21 G18 G99", "G97 S1000 M3", ...program].join("\n"), withCodes({ [entry.id]: entry.commonCode }, "lathe"));
		assert.deepEqual(warnings, []);
		assert.equal(time.summary.unknownTimeRows, 0);
		assert.deepEqual(rows.filter(row => row.cycleId === entry.id).map(showTurningMove), moves);
		// Every word the example gives the cycle is one its card explains.
		const own = program.filter(line => new RegExp(`\\bG${entry.commonCode}\\b`).test(line)).join(" ");
		const known = [...entry.letters, ...(entry.firstLine?.letters || []), ..."GXZUWYVCH"];
		for (const [, letter] of own.matchAll(/ ([A-Z])-?\d/g)) assert.ok(known.includes(letter), `${entry.name} explains ${letter}`);
	});
}

for (const entry of library.filter(entry => entry.mode === "mill" && !entry.builtIn)) {
	test(`${entry.name} makes the moves its card says`, () => {
		const { block, before = "", from, moves, holes } = entry.example;
		const options = withCodes({ [entry.id]: entry.commonCode });
		const result = run(`G17 G90 G94\nG0 ${from}\n${before}\n${block}\nG80\nG0 Z50.`, options);
		assert.deepEqual(result.warnings, []);
		assert.equal(result.time.summary.unknownTimeRows, 0);
		if (moves) assert.deepEqual(result.moves, moves);
		else assert.deepEqual(result.moves.filter(move => move.startsWith("G1")).map(move => move.split(" ").slice(1, 3).join(" ")), holes);
		// Every value the card's words are given in reaches the block the example shows.
		for (const [, letter] of block.matchAll(/ ([A-Z])-?\d/g)) if (!"GXY".includes(letter)) assert.ok(entry.words[letter], `${entry.name} explains ${letter}`);
	});
}

test("a macro of one of KAIJU's own cycles makes the same moves as the cycle", () => {
	const holes = "X20. Y5.\nX30. R4.\nG98 X40. Z-7.\nG80\nG0 X0. Y0.";
	for (const entry of library.filter(entry => entry.builtIn)) {
		const name = "macro_copy";
		const card = { format: "kaiju-cycle/1", label: "Copy", code: `G${entry.commonCode}`, words: entry.words };
		dialect.setCustomCycles([cards.makeCardEntry(name, card, entry.macro)], []);
		for (const words of ["Z-10. R2. Q3. P500", "Z-10. R2. Q4. P0", "Z-0.7 R0.2 Q0.1 P1.5", "Z-10. R2. Q50."]) {
			for (const extra of [{}, { peckClearance: 0.2, chipBreakRetract: 3 }]) {
				const used = Object.keys(entry.words);
				const block = words.split(" ").filter(word => used.includes(word[0])).join(" ");
				const text = `G17 G90 G94\nG0 X0. Y0. Z10.\nG99 G${entry.commonCode} X10. ${block} F120.\n${holes}`;
				const script = run(text, { ...withCodes({ [entry.id]: entry.commonCode }), ...extra });
				const macro = run(text, { ...withCodes({ [`cycle.${name}`]: entry.commonCode }), ...extra });
				assert.ok(script.moves.length > 10, entry.name);
				assert.deepEqual(macro.moves, script.moves, `${entry.name} ${block}`);
				assert.ok(Math.abs(macro.time.summary.totalTimeSeconds - script.time.summary.totalTimeSeconds) < 1e-6, `${entry.name} ${block} takes as long`);
				assert.deepEqual(macro.warnings, script.warnings);
			}
		}
	}
	dialect.setCustomCycles([], []);
});

test("a cycle's words stay for later holes, and a new choice drops the old one", () => {
	const options = withCodes({ "cycle.peck_cycle_haas": 83 });
	const bottoms = text => run(`G17 G90 G94\nG0 X0. Y0. Z10.\n${text}\nG80`, options).moves.filter(move => move.startsWith("G1")).map(move => move.replace(/.*Z/, ""));
	assert.deepEqual(bottoms("G99 G83 X1. Z-10. R0. I6. J2. K3. F100.\nX2. Z-6."), ["-6", "-10", "-6"]);
	// Q instead of I, J and K; and a repeated G83 without words of its own keeps them.
	assert.deepEqual(bottoms("G99 G83 X1. Z-10. R0. I6. J2. K3. F100.\nG83 X2. Q5."), ["-6", "-10", "-5", "-10"]);
	assert.deepEqual(bottoms("G99 G83 X1. Z-10. R0. I6. J2. K3. F100.\nG83 X2."), ["-6", "-10", "-6", "-10"]);
});

test("a cycle KAIJU can't work out says why and draws no made-up moves", () => {
	const options = withCodes({ "cycle.peck_cycle_haas": 83, "cycle.mill.haas.boltCircle": 70 });
	const say = text => run(`G17 G90 G94\nG0 X0. Y0. Z10.\n${text}`, options);
	assert.match(say("G83 X5. Z-10. R2. F100.").warnings.join(), /peck_cycle_haas\.nc line 7: .*NEEDS Q OR I/);
	assert.match(say("G83 X5. Z-10. R2. Q3. E500. F100.").warnings.join(), /E isn't a word peck_cycle_haas reads/);
	assert.match(say("G83 X5. Z-10. R2. I#1 F100.").warnings.join(), /can't work out the value of I|needs/i);
	assert.match(say("G18 G83 X5. Z-10. R2. Q3. F100.").warnings.join(), /requires G17/);
	// A pattern that fails leaves the tool nowhere KAIJU knows.
	const lost = say("G81 Z-5. R2. F100. L0\nG70 I10. J0.\nG80\nG0 X30.\nG1 Y5. F100.");
	assert.match(lost.warnings.join(), /NEEDS L/);
	assert.match(lost.warnings.join(), /known since G70/);
	assert.equal(lost.moves.length, 0);
});

// Haas mill operator's manual, NGC, 2022, p. 359: L is the number of holes in G91.
test("a drilling cycle made of files repeats with L in G91", () => {
	const options = withCodes({ "cycle.peck_cycle_haas": 83 });
	const holes = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG91 G99 G83 X5. Z-12. R-8. Q6. L2 F100.\nG80", options);
	assert.deepEqual(holes.warnings, []);
	assert.deepEqual(holes.moves.filter(move => move.startsWith("G1")), ["G1 X5 Y0 Z-4", "G1 X5 Y0 Z-10", "G1 X10 Y0 Z-4", "G1 X10 Y0 Z-10"]);
});

test("a pattern leaves the drilling cycle on, and only positions without one", () => {
	const options = withCodes({ "cycle.mill.haas.boltCircle": 70 });
	const after = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG99 G81 Z-5. R2. F100. L0\nG70 I10. J0. L2\nX50. Y0.\nG80\nG0 X0.", options);
	assert.deepEqual(after.moves.filter(move => move.startsWith("G1")), ["G1 X10 Y0 Z-5", "G1 X-10 Y0 Z-5", "G1 X50 Y0 Z-5"]);
	const alone = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG70 I10. J0. L2\nG1 X20. F100.", options);
	assert.deepEqual(alone.moves, ["G0 X10 Y0 Z10", "G0 X-10 Y0 Z10"]);
	assert.equal(showMove(alone.rows.at(-1)), "G1 X20 Y0 Z10");
	// One hole the drilling cycle can't make: nothing half drawn, and why.
	const bad = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG83 Z-5. R2. F100. L0\nG70 I10. J0. L2", options);
	assert.match(bad.warnings.join(), /positive Q/);
	assert.equal(bad.moves.length, 0);
});

test("a pattern's holes aren't left out in silence, and inverse time stays unknown", () => {
	const options = withCodes({ "cycle.mill.haas.boltCircle": 70, "cycle.mill.hurco.rigidTapping": 84.2, "cycle.peck_cycle_haas": 83 });
	const pattern = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG84.2 Z-5. R2. F100. L0\nG70 I10. J0. L2", options);
	assert.match(pattern.warnings.join(), /The cycle that is on isn't simulated/);
	assert.equal(pattern.moves.length, 0);
	// Another cycle takes the place of one KAIJU only recognises, without a G80 between.
	const next = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG84.2 X5. Z-5. R2. F100.\nG99 G83 X10. Z-5. R2. Q9. F100.\nX20.", options);
	assert.deepEqual(next.rows.filter(row => row.notSimulated).map(row => row.lineNumber), [3]);
	const inverse = run("G17 G90 G93\nG0 X0. Y0. Z10.\nG99 G83 X1. Z-5. R2. Q3. F2.", options);
	assert.equal(inverse.time.summary.unknownTimeRows, 3);
});

test("a user's own cycle works like KAIJU's, with arcs, dwells and its own modes", t => {
	useShop(t, {
		ring_cycle_mine: [makeCard({ code: "G112", runs: "once", words: { I: "radius", Z: "depth", F: "feed" } }),
			"%\nO0001 (RING)\nG91 G1 X#4 F#9\nG90 Z#26\nG3 I-#4 J0\nG4 P1500\nG0 Z#27\nM99\n%"],
		step_cycle_mine: [makeCard({ words: { Z: "depth", R: "start", B: "step", F: "feed" } }), "WHILE[#18GT#26]DO1\n#18=#18-#2\nIF[#18LT#26]THEN #18=#26\nG1 Z#18 F#9\nEND1\nM99"]
	});
	const options = withCodes({ "cycle.ring_cycle_mine": 112, "cycle.step_cycle_mine": 185 });
	const ring = run("G17 G90 G94\nG0 X10. Y10. Z5.\nG112 I4. Z-2. F200.\nX20.", options);
	assert.deepEqual(ring.moves, ["G1 X14 Y10 Z5", "G1 X14 Y10 Z-2", "G3 X14 Y10 Z-2", "G0 X14 Y10 Z5"]);
	const circle = ring.rows.find(row => row.instruction === "G3");
	assert.ok(Math.abs(circle.distance - 8 * Math.PI) < 0.01, `a full circle: ${circle.distance}`);
	assert.equal(ring.time.rows.find(row => row.type === "dwell").timeSeconds, 1.5);
	// G91, the feed and G4 were the macro's: the next line is the program's own G90 G0.
	assert.equal(showMove(ring.rows.at(-1)), "G0 X20 Y10 Z5");
	const step = run("G17 G90 G94\nG0 X0. Y0. Z5.\nG99 G185 X1. Z-5. R1. B4. F100.\nG80", options);
	assert.deepEqual(step.moves.filter(move => move.startsWith("G1")), ["G1 X1 Y0 Z-3", "G1 X1 Y0 Z-5"]);
	assert.equal(dialect.G_CODE_OPERATION_DEFINITIONS["cycle.step_cycle_mine"].label, "My cycle");
});

test("a macro that never ends, guesses a value or can't be read stops with its own line", t => {
	useShop(t, {
		endless_cycle: [makeCard(), "N1 G1 Z#26 F#9\n#1=#1+1\nGOTO1\nM99"],
		guess_cycle: [makeCard(), "IF[#500GT1]GOTO2\nN2 G1 Z#26 F#9\nM99"],
		word_cycle: [makeCard(), "G1 Z[#26+#500] F#9\nM99"],
		jump_cycle: [makeCard(), "G1 Z#26 F#9\nGOTO7\nM99"]
	});
	const say = name => run("G17 G90 G94\nG0 X0. Y0. Z10.\nG185 X5. Z-10. R2. F100.", withCodes({ [`cycle.${name}`]: 185 })).warnings.join();
	assert.match(say("endless_cycle"), /endless_cycle\.nc line \d: /);
	assert.match(say("guess_cycle"), /guess_cycle\.nc uses #500, which it doesn't set/);
	assert.match(say("word_cycle"), /word_cycle\.nc line 1: KAIJU can't work out Z\[#26\+#500\]/);
	assert.match(say("jump_cycle"), /jump_cycle\.nc line 2: /);
});

test("a card says what is wrong with it", () => {
	const macro = "G1 Z#26 F#9\nM99";
	const check = (name, card, text, pattern) => assert.throws(() => cards.makeCardEntry(name, card, text), pattern);
	assert.equal(cards.makeCardEntry("my_cycle", makeCard(), macro).id, "cycle.my_cycle");
	check("My Cycle", makeCard(), macro, /small letters/);
	check("cancel", makeCard(), macro, /underscore/);
	check("my_cycle", [], macro, /JSON object/);
	check("my_cycle", makeCard({ format: "x" }), macro, /kaiju-cycle\/1/);
	check("my_cycle", makeCard({ label: " " }), macro, /"label"/);
	check("my_cycle", makeCard({ code: "M83" }), macro, /G code/);
	check("my_cycle", makeCard({ mode: "router" }), macro, /"mill" or "lathe"/);
	check("my_cycle", makeCard({ runs: "twice" }), macro, /"hole".*"once"/);
	check("my_cycle", makeCard({ words: { Z: "depth" } }), macro, /Z .*and R/);
	check("my_cycle", makeCard({ words: { Z: "depth", R: "start", G: "no" } }), macro, /"G" can't be/);
	check("my_cycle", makeCard({ words: { Z: "depth", R: "start", constructor: "no" } }), macro, /can't be/);
	check("my_cycle", makeCard({ counts: ["K"] }), macro, /"counts"/);
	check("my_cycle", makeCard(), " ", /my_cycle\.nc is missing or empty/);
});

test("a lathe card says what is wrong with it", () => {
	const macro = "G1 Z#26 F#9\nM99";
	const words = { X: "end X", Z: "end Z", P: "first line", Q: "last line", F: "feed" };
	const make = card => cards.makeCardEntry("my_cycle", makeCard({ mode: "lathe", words, ...card }), macro);
	const check = (card, pattern) => assert.throws(() => make(card), pattern);
	assert.deepEqual([make({}).mode, make({}).support, make({}).id], ["lathe", "Simulated", "cycle.my_cycle"]);
	check({ runs: "twice" }, /"hole".*"pass".*"once"/);
	check({ along: "Y" }, /"along" must be "Z"/);
	check({ words: { X: "depth" } }, /hole along Z needs Z/);
	check({ along: "X", words: { Z: "depth" } }, /hole along X needs X/);
	check({ runs: "pass", words: { X: "end X" } }, /needs X and Z/);
	check({ runs: "once", shape: "other" }, /"rough".*"finish"/);
	check({ runs: "hole", shape: "rough" }, /needs "runs": "once"/);
	check({ runs: "once", shape: "rough", words: { X: "end X" } }, /needs "runs": "once", and P and Q/);
	check({ firstLine: { words: { R: "back off" } } }, /"firstLine" is for a cycle with "runs": "once"/);
	check({ runs: "once", firstLine: {} }, /its own "words"/);
	check({ runs: "once", firstLine: { words: { G: "no" } } }, /"G" can't be/);
	check({ runs: "once", firstLine: { words: { R: "back off" }, counts: ["K"] } }, /"counts" must list/);
	check({ smallestStep: ["K"] }, /"smallestStep" must list letters/);
	check({ repeats: "K" }, /"repeats"/);
	check({ repeats: ["P", "K"] }, /"repeats"/);
	check({ seconds: ["K"] }, /"seconds" must list letters/);
	check({ words: { ...words, R: "start" }, ignoresSign: ["R"] }, /"ignoresSign" is for the R of a hole that is also in "fromStart"/);
	check({ words: { ...words, R: "start" }, runs: "once", fromStart: ["R"], ignoresSign: ["R"] }, /"ignoresSign" is for the R of a hole/);
	check({ keepsFeed: true }, /"keepsFeed" can only be true, in a cycle with "runs": "once"/);
	check({ ends: "finish" }, /"ends" can only be "start"/);
});

test("a copy of a library cycle's card is a card that works the same", () => {
	for (const entry of library) {
		const copy = cards.makeCardEntry("my_copy", JSON.parse(JSON.stringify(cards.makeOwnCard(entry))), entry.macro);
		for (const part of ["mode", "runs", "along", "shape", "words", "counts", "cuts", "smallestStep", "seconds", "fromStart", "ignoresSign", "everyBlock", "repeats", "ends", "startsSpindle", "keepsFeed"]) assert.deepEqual(copy[part], entry[part], `${entry.name}: ${part}`);
		assert.deepEqual(copy.firstLine?.words, entry.firstLine?.words, entry.name);
	}
});

test("a machine keeps the code of a cycle whose files are gone, and says so", t => {
	useShop(t, {});
	const options = withCodes({ "cycle.gone_cycle_mine": 183 });
	const result = run("G17 G90 G94\nG0 X0. Y0. Z10.\nG183 X5. Z-10. R2. F100.\nX10.\nG80\nG0 X20.", options);
	assert.match(result.warnings.join(), /gone_cycle_mine\.kaiju-cycle\.json wasn't found/);
	assert.equal(result.moves.length, 0);
	for (const cycle of ["cycle.mill.nobody.madeUp", "cycle.nobody"]) assert.throws(() => withCodes({ [cycle]: 1 }), /Unknown canonical/);
	// It works as soon as its files are back, and says what's wrong when they can't be used.
	useShop(t, { gone_cycle_mine: [makeCard(), "G1 Z#26 F#9\nM99"] });
	assert.equal(run("G17 G90 G94\nG0 X0. Y0. Z10.\nG183 X5. Z-10. R2. F100.", options).moves.length, 4);
	useShop(t, { gone_cycle_mine: [makeCard({ label: "" }), "G1 Z#26 F#9\nM99"] });
	assert.match(run("G17 G90 G94\nG0 X0. Y0. Z10.\nG183 X5. Z-10. R2. F100.", options).warnings.join(), /gone_cycle_mine can't be used\. The card needs a "label"/);
	// KAIJU's own names can't be taken.
	useShop(t, { peck_cycle_haas: [makeCard({ label: "Mine" }), "G1 Z#26 F#9\nM99"] });
	assert.equal(cycles.getCannedCycle("cycle.peck_cycle_haas").label, "Peck drilling - Haas");
});

test("folders with odd files give the good cards and name the bad ones", t => {
	const folder = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "kaiju-cycles-"));
	t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
	const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
	write("good_cycle.kaiju-cycle.json", `\uFEFF${JSON.stringify(makeCard())}`);
	write("good_cycle.nc", "\uFEFFG1 Z#26 F#9\r\nM99\r\n");
	write("broken_cycle.kaiju-cycle.json", "{ nope");
	write("alone_cycle.kaiju-cycle.json", JSON.stringify(makeCard()));
	write("other.nc", "M30");
	const { entries, problems } = cards.readCycleFolder(folder);
	assert.deepEqual(entries.map(entry => entry.name), ["good_cycle"]);
	assert.deepEqual(problems.map(problem => problem.name), ["alone_cycle", "broken_cycle"]);
	assert.match(problems[0].message, /alone_cycle\.nc is missing/);
	assert.match(problems[1].message, /isn't valid JSON/);
	assert.deepEqual(cards.readCycleFolder(path.join(folder, "nowhere")), { entries: [], problems: [] });
});

test("the cycle built on the make-your-own page makes the moves the page lists", t => {
	const page = fs.readFileSync(path.join(__dirname, "..", "codex/canned-cycles/make-your-own.md"), "utf8").replace(/\r\n/g, "\n");
	const block = language => page.match(new RegExp("```" + language + "\\n([\\s\\S]*?)```"))[1];
	useShop(t, { peck_cycle_mine: [JSON.parse(block("json")), block("text")] });
	const options = { ...withCodes({ "cycle.peck_cycle_mine": 83 }), peckClearance: 2 };
	const { moves, warnings } = run(block("gcode"), options);
	assert.deepEqual(warnings, []);
	const hole = x => [`G0 X${x} Y0 Z3`, `G1 X${x} Y0 Z-9`, `G0 X${x} Y0 Z3`, `G0 X${x} Y0 Z-7`, `G1 X${x} Y0 Z-16.5`, `G0 X${x} Y0 Z3`, `G0 X${x} Y0 Z-14.5`, `G1 X${x} Y0 Z-24`, `G0 X${x} Y0 Z3`];
	assert.deepEqual(moves.slice(0, 9), hole(0));
	assert.deepEqual(moves.slice(-9).slice(1), hole(20).slice(1));
	const refused = run(block("gcode").replace(" I12.", ""), options);
	assert.match(refused.warnings.join(), /NEEDS I/);
});

test("the lathe cycle on the make-your-own page parts off at its two feeds and goes back", t => {
	const page = fs.readFileSync(path.join(__dirname, "..", "codex/canned-cycles/make-your-own.md"), "utf8").replace(/\r\n/g, "\n");
	const [, lathe] = page.split("## On a lathe\n");
	const block = language => lathe.match(new RegExp("```" + language + "\\n([\\s\\S]*?)```"))[1];
	useShop(t, { part_off_cycle_mine: [JSON.parse(block("json")), block("text")] });
	const { moves, warnings, time } = run(block("gcode"), withCodes({ "cycle.part_off_cycle_mine": 175 }, "lathe"));
	assert.deepEqual(warnings, []);
	assert.deepEqual(moves, ["G1 X15 Z-30", "G1 X-1 Z-30", "G0 X42 Z-30"]);
	assert.deepEqual(time.rows.filter(row => row.cycleId && row.instruction === "G1").map(row => row.feed), [0.1, 0.04]);
});

test("a computed number of holes is rounded as a count, not as a length", () => {
	const options = withCodes({ "cycle.bolt_circle_cycle_mitsubishi": 34 });
	const holes = count => run(`G17 G90 G94\nG0 X0. Y0. Z10.\nG81 Z-5. R2. F100. L0\nG34 X0. Y0. I10. J0. K${count}\nG80`, options);
	const feeds = result => result.rows.filter(row => row.instruction === "G1").length;
	assert.equal(feeds(holes("6")), 6);
	assert.deepEqual([feeds(holes("[ROUND[5.6]]")), holes("[ROUND[5.6]]").warnings], [6, []]);
});

// Timed against holes that each need a run of their own, so a slow or busy machine doesn't matter.
test("thousands of holes stay quick: the macro runs once for holes that match", () => {
	const options = withCodes({ "cycle.peck_cycle_haas": 83 });
	const time = (count, depth) => {
		const holes = Array.from({ length: count }, (_, index) => `X${index % 50}. Y${Math.floor(index / 50)}.${depth(index)}`).join("\n");
		const started = performance.now();
		const rows = motion.analyzeVisionRange(makeDocument(`G17 G90 G94\nG0 X0. Y0. Z10.\nG99 G83 Z-10. R2. I4. J1. K1. F100.\n${holes}\nG80`), undefined, options).rows;
		assert.ok(rows.length > count * 12);
		return performance.now() - started;
	};
	time(200, () => "");
	const own = time(2000, index => ` Z-${(10 + (index + 1) / 100000).toFixed(5)}`);
	const matching = time(2000, () => "");
	assert.ok(matching < own * 0.75, `${Math.round(matching)} ms for 2,000 holes that match, ${Math.round(own)} ms for 2,000 that don't`);
});
