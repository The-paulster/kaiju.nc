// Codes a machine lists as not being moves (nonMotionCodes).
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { getToolRanges } = require("../src/MetaToolModel");
const { getProgramSections } = require("../src/MetaProgramSections");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const { getSenseOptions } = require("../src/kaijuSense/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MACHINES = "kaijuNC.machineProfiles.customProfiles";
const CODES = "G325, G330, M25, M26, M625, M626, M434, M435, M712, M713";
const BLOCK = "G325 W1. A-655. B-640. C0. Q5. T3. U2. R1. S0.3";
const lathe = changes => ({ ...machine.GENERIC_MACHINE_PROFILE, id: "nlx", label: "NLX", machineMode: "latheDiameter", gCodeDialectId: "dmgMori", nonMotionCodes: CODES, ...changes });
function use(changes) {
	configurationValues.set(MACHINES, [lathe(changes)]);
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "nlx");
}
test.beforeEach(() => { configurationValues.clear(); use(); });

const program = (...extra) => ["T0101", "G97 S500 M3", "G0 X50. Z2.", "G1 Z-20. F0.2", "G0 X60. Z5.", ...extra, "G1 X40. F0.2", "G3 X44. Z3. R2.", "M30"].join("\n");
function run(source, traced = true) {
	const document = makeDocument(source);
	const trace = traced ? buildExecutionTrace(document, { includeExecutionEntries: true }) : undefined;
	const executionTrace = trace;
	const vision = motion.analyzeVisionRange(document, undefined, { ...getVisionOptions(document), executionTrace });
	const chronoblade = motion.analyzeChronobladeRange(document, undefined, { ...getChronobladeOptions(document), executionTrace });
	return { document, vision, chronoblade, tools: getToolRanges(document, getVisionOptions(document)), events: vision.rows.filter(row => row.markerKind === "machineCommand") };
}
// Everything but the command's own rows and the line numbers it shifts.
const plain = result => JSON.stringify([
	result.vision.rows.filter(row => row.markerKind !== "machineCommand"), result.vision.positionEvents,
	result.chronoblade.rows.filter(row => !row.notSimulated), result.chronoblade.summary.totalDistance,
	result.tools.map(range => [range.tool, range.colorIndex])
], (key, value) => ["lineNumber", "sourceLineNumber", "executionIndex", "traceLine", "decompositionLineNumber"].includes(key) ? undefined : value);
const alerts = source => {
	let found;
	updateDiagnostics(makeDocument(source), { set(_uri, values) { found = values; }, delete() {} });
	return found;
};
const cut = result => result.vision.rows.filter(row => row.type === "motion" && row.motionCode === 1).reduce((sum, row) => sum + row.distance, 0);

for (const traced of [true, false]) {
	test(`a listed block changes no row, tool range or total (${traced ? "trace" : "as written"})`, () => {
		const without = run(program("(x)"), traced);
		for (const block of [BLOCK, "G325 W1. T5. U3. A120. B100. C20. Q0.5 R0 S0", "G330", "G0 X1. G325 F9. G91", "M25"]) {
			const listed = run(program(block), traced);
			assert.equal(plain(listed), plain(without).replaceAll("\"sourceLine\":\"(x)\"", JSON.stringify(block)), block);
			assert.equal(listed.events.length, 1, block);
		}
		assert.equal(cut(without), 32);
		assert.equal(cut(run(program(BLOCK), traced)), 32);
	});
}

test("with an empty list the block is read as before", () => {
	const before = run(program("G65 P1"));
	use({ nonMotionCodes: "" });
	const empty = run(program(BLOCK));
	assert.equal(empty.events.length, 0);
	assert.notEqual(plain(empty), plain(before));
	assert.deepEqual(empty.tools.map(range => range.tool), ["T0101", "T3"]);
	use({ nonMotionCodes: undefined });
	assert.equal(plain(run(program(BLOCK))), plain(empty), "a missing field means none");
});

test("macro words are evaluated at each occurrence; G and T from macros too", () => {
	const source = program("#1=0", "WHILE[#1LT3]DO1", "#1=#1+1", "G325 W#1 U[#1*2.] T#1 C20.", "END1", "#9=325", "G#9 T7 X99.");
	const result = run(source);
	assert.deepEqual(result.events.map(event => event.machineCommand.words.find(word => word.letter === "U")?.value), [2, 4, 6, undefined]);
	assert.deepEqual(result.events[1].machineCommand.words, [
		{ letter: "W", value: 2, raw: "#1" }, { letter: "U", value: 4, raw: "[#1*2.]" }, { letter: "T", value: 2, raw: "#1" }, { letter: "C", value: 20, raw: "20." }
	]);
	assert.equal(result.events[3].machineCommand.code, "G325");
	assert.deepEqual(result.events.map(event => event.lineNumber), [9, 9, 9, 12]);
	assert.ok(result.events.every((event, index) => !index || event.executionIndex > result.events[index - 1].executionIndex));
	assert.deepEqual(result.tools.map(range => range.tool), ["T0101"]);
	assert.equal(cut(result), 32);
});

test("a block skipped by GOTO has no event", () => {
	assert.equal(run(program("GOTO 10", BLOCK, "N10")).events.length, 0);
});

test("an unresolved value is null with its raw text, also where Trace assumed zero", () => {
	const [event] = run(program("G325 W#500 C2.")).events;
	assert.deepEqual(event.machineCommand.words[0], { letter: "W", value: null, raw: "#500" });
	const [assumed] = run(program("IF[#500 GT 4] GOTO 10", "G325 W#500 U[#500+1]", "N10")).events;
	assert.deepEqual(assumed.machineCommand.words.map(word => word.value), [null, null]);
	const [real] = run(program("#500=0", "IF[#500 GT 4] GOTO 10", "G325 W#500", "N10")).events;
	assert.equal(real.machineCommand.words[0].value, 0);
});

test("an M-code shares its line with a move, and two codes give two events", () => {
	const result = run(program("M25 G0 X70. Z5."));
	assert.equal(result.events.length, 1);
	assert.equal(result.events[0].position.x, 60, "the position before the move");
	assert.ok(result.vision.rows.some(row => row.type === "motion" && row.lineNumber === 6 && row.end.x === 70));
	const pair = run(program("M26 G325 W1.")).events;
	assert.deepEqual(pair.map(event => [event.machineCommand.code, event.machineCommand.words.length]), [["M26", 0], ["G325", 1]]);
	assert.equal(run(program("G00325 W1.")).events.length, 1);
	assert.equal(run(program("G325.1 W1.")).events.length, 0);
	assert.equal(run(program("(G325 W1.)")).events.length, 0);
});

test("time is unknown, except a listed M-code with its own time", () => {
	use({ customTimes: { M25: 3 } });
	const rows = run(program("M25", "M26", BLOCK, "G330 M25")).chronoblade.rows.filter(row => row.type === "other").map(row => [row.instruction, row.timeSeconds]);
	assert.deepEqual(rows, [["M25", 3], ["M26", NaN], ["G325", NaN], ["G330", NaN], ["M25", 3]]);
});

test("Sense, sections and corners aren't affected", () => {
	const document = makeDocument(program(BLOCK));
	const same = makeDocument(program("(x)"));
	const options = getSenseOptions(document);
	assert.deepEqual(motion.getModalStateAtLine(document, 5, options), motion.getModalStateAtLine(same, 5, options));
	assert.deepEqual(motion.estimateMotionAtLine(document, 6, { code: 1 }, options), motion.estimateMotionAtLine(same, 6, { code: 1 }, options));
	assert.deepEqual(getProgramSections(document).toolGroups.map(group => group.tool), ["T0101"]);
	const corner = middle => program("G1 X60. Z0. ,R1.", middle, "G1 X80.");
	assert.equal(plain(run(corner(BLOCK))), plain(run(corner("(x)"))).replaceAll("\"sourceLine\":\"(x)\"", JSON.stringify(BLOCK)));
});

test("Alert: not unbound, recognised, and a motion code on the block is flagged", () => {
	configurationValues.set("kaijuNC.alerts.unboundGCodes.enabled", true);
	const codes = source => alerts(program(source)).map(item => item.code);
	assert.ok(!codes(BLOCK).includes("unboundGCode"));
	assert.ok(codes(BLOCK).includes("notSimulated"));
	assert.ok(codes("G325.1 W1.").includes("unboundGCode"));
	assert.ok(codes("G0 G325 X1.").includes("machineCommandMotion"));
	assert.ok(!codes("M25 G0 X1.").includes("machineCommandMotion"));
	// A bad arc or low feed word on the block is the command's, not the program's.
	assert.deepEqual(alerts(program("G325 I9. K9. F0")).filter(item => /arc|zero feed/i.test(item.message)), []);
});

test("the list is normalised, and bad or conflicting entries are refused by name", () => {
	const list = text => machine.normalizeMachineProfiles([lathe({ nonMotionCodes: text })])[0].nonMotionCodes;
	assert.equal(list("g0325,M025  G325\nG330.1"), "G325, M25, G330.1");
	assert.equal(list(undefined), "");
	assert.throws(() => list("G325, T5"), /NLX.*"T5"/);
	assert.throws(() => list(["G325"]), /must be text/);
	assert.throws(() => list("G1"), /G1 can't.*bound to ".+" \(lathe\)/);
	for (const core of ["G20", "G41", "M30", "M98"]) assert.throws(() => list(core), new RegExp(core));
});

test("export and import keep the list, and import refuses a bad one", () => {
	const [made] = machine.normalizeMachineProfiles([lathe()]);
	const file = machine.makeMachineFile(made);
	assert.equal(file.format, "kaiju-machine/1");
	assert.equal(machine.parseMachineFile(JSON.stringify(file)).machine.nonMotionCodes, CODES);
	assert.throws(() => machine.parseMachineFile({ ...file, machine: { ...file.machine, nonMotionCodes: "G1" } }), /G1/);
	delete file.machine.nonMotionCodes;
	assert.equal(machine.parseMachineFile(file).machine.nonMotionCodes, "");
});

test("a stored bad list doesn't stop other machines saving, and isn't analysed as none", async () => {
	for (const bad of ["G1", "nonsense"]) {
		const stored = lathe({ nonMotionCodes: bad });
		configurationValues.set(MACHINES, [stored]);
		const document = makeDocument(program(BLOCK));
		const opened = machine.getMachineProfiles(document).filter(item => !machine.isBuiltInMachineId(item.id));
		assert.equal(opened[0].nonMotionCodes, bad, "shown for repair");
		await machine.saveMachineProfiles(document, [...opened, lathe({ id: "two", label: "Two", nonMotionCodes: "M25" })]);
		assert.equal(configurationValues.get(MACHINES)[1].nonMotionCodes, "M25");
		assert.equal(configurationValues.get(MACHINES)[0].nonMotionCodes, bad);
		assert.match(machine.getMachineModeForDocument(document).profileError, /NLX/);
		await assert.rejects(machine.saveMachineProfiles(document, [{ ...opened[0], nonMotionCodes: "G2" }]), /G2/);
	}
});

// ---- Turret position after a code ------------------------------------------
const AFTER = { nonMotionCodes: `${CODES}, G479`, afterCode: "G479" };
const nextMove = result => result.vision.rows.find(row => row.type === "motion" && row.lineNumber > 6);
const offsets = { G54: { x: 10, y: 0, z: 100, c: 0 } };

test("the next move starts from the machine position, with no row for the change", () => {
	use({ ...AFTER, workOffsets: offsets, afterZ: 0 });
	const result = run(program("G479 Q1. V-300."));
	assert.equal(result.events[0].position.z, 5, "the event keeps the position before it");
	assert.match(result.events[0].warnings.join(" "), /machine Z 0/);
	assert.deepEqual([nextMove(result).start.x, nextMove(result).start.z, nextMove(result).end.z], [60, -100, -100]);
	assert.equal(nextMove(result).startCoordinateSystem, "G54");
	assert.equal(result.vision.rows.filter(row => row.lineNumber === 6 && row.type === "motion").length, 0);
	const options = getSenseOptions(result.document);
	assert.equal(motion.estimateMotionAtLine(result.document, 6, { code: 1 }, options).start.z, -100);
	assert.equal(cut(result), 32);
});

test("U, V and W shift, and a letter takes the block's word, else the number", () => {
	const z = (changes, block) => { use({ ...AFTER, ...changes }); return nextMove(run(program(block))).start.z; };
	assert.equal(z({ afterW: -50 }, "G479"), -45);
	assert.equal(z({ afterWWord: "v" }, "G479 V-300."), -295);
	assert.equal(z({ afterZWord: "V", afterZ: 7 }, "G479 V-300."), -300);
	assert.equal(z({ afterZWord: "V", afterZ: 7 }, "G479"), 7);
	assert.equal(z({ afterZWord: "V" }, "G479"), 5);
	assert.equal(z({ afterZWord: "V", afterZ: 7 }, "G325 V-300."), 5, "another listed code");
	assert.equal(z({}, "G479 V-300."), 5, "no boxes filled");
	use({ ...AFTER, afterX: 80 });
	assert.equal(nextMove(run(program("G479"))).start.x, 80);
	use({ ...AFTER, afterXWord: "V" });
	assert.equal(nextMove(run(program("G479 V33."))).start.x, 33, "V read as X");
});

test("the letter follows macros in a loop; an unresolved word leaves the axis", () => {
	use({ ...AFTER, afterZWord: "V" });
	const loop = run(program("#1=0", "WHILE[#1LT2]DO1", "#1=#1+1", "G479 V[#1*-10.]", "G1 X50.", "END1"));
	const starts = loop.vision.rows.filter(row => row.type === "motion" && row.lineNumber === 10).map(row => row.start.z);
	assert.deepEqual(starts, [-10, -20]);
	for (const value of ["[#500+1.]", "#500"]) {
		const unknown = run(program(`G479 V${value}`), false);
		assert.equal(nextMove(unknown).start.z, 5, value);
		assert.match(unknown.events[0].warnings.join(" "), /couldn't be resolved/, value);
	}
});

test("a corner doesn't carry across a position change", () => {
	use({ ...AFTER, afterZ: -50 });
	const row = run(program("G1 X60. Z0. ,R1.", "G479", "G1 X80.")).vision.rows.find(item => /,R1/.test(item.warnings.join(" ")));
	assert.ok(row, "the corner is refused with a reason");
});

test("after-code fields are validated, default to empty and survive export", () => {
	const make = changes => machine.normalizeMachineProfiles([lathe({ ...AFTER, ...changes })])[0];
	assert.throws(() => make({ afterX: 1, afterU: 1 }), /NLX.*X or U/);
	assert.throws(() => make({ afterYWord: "A", afterV: 1 }), /Y or V/);
	assert.throws(() => make({ afterZWord: "G" }), /letter for Z/);
	assert.throws(() => make({ afterZWord: "VW" }), /letter for Z/);
	assert.throws(() => make({ afterZ: "5" }), /number or blank/);
	assert.throws(() => make({ afterCode: "G480" }), /G480/);
	assert.throws(() => make({ afterCode: "M25" }), /M25/);
	assert.throws(() => make({ afterCode: "", afterZ: 1 }), /enter the code/);
	const old = lathe();
	for (const key of Object.keys(old).filter(name => name.startsWith("after"))) delete old[key];
	const [clean] = machine.normalizeMachineProfiles([old]);
	assert.deepEqual([clean.afterCode, clean.afterX, clean.afterXWord], ["", null, ""]);
	const made = make({ afterZWord: "v", afterZ: 2 });
	const back = machine.parseMachineFile(JSON.stringify(machine.makeMachineFile(made))).machine;
	assert.deepEqual([back.afterCode, back.afterZ, back.afterZWord], ["G479", 2, "V"]);
});

test("the page has one plain field per machine field", () => {
	const html = require("../src/kaijuMachineMode/machineProfileEditor").renderMachineProfilesHtml({ profiles: [lathe()], dialects: [], currentId: "nlx", defaultId: "nlx" });
	for (const key of Object.keys(machine.GENERIC_MACHINE_PROFILE).filter(name => name.startsWith("after"))) {
		assert.match(html, new RegExp(`<div class="field"><label for="${key}">[^<]+</label><input id="${key}"`), key);
	}
	assert.match(html, /<div id="commandRows"[^>]*><\/div><button id="addCommand" type="button">\+ Add code<\/button>/);
	for (const [, script] of html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)) new Function(script);
});

// Names and groups (nonMotionCodeLabels): M80 Open door and M81 Close door in Door.
const DOOR = { nonMotionCodes: `${CODES}, M80, M81, M254`, nonMotionCodeLabels: {
	M80: { name: "Open door", group: "Door" }, m081: { name: " Close   door ", group: "Door" }, M254: { name: "Probe on" }, M25: { group: "Tailstock" }, M26: { group: "Tailstock" }
} };

test("names and groups are kept for listed codes only, and older files have none", () => {
	const [clean] = machine.normalizeMachineProfiles([lathe({ ...DOOR, nonMotionCodeLabels: { ...DOOR.nonMotionCodeLabels, M99: { name: "Not listed" }, M712: { name: " ", group: "" } } })]);
	assert.deepEqual(clean.nonMotionCodeLabels, {
		M80: { name: "Open door", group: "Door" }, M81: { name: "Close door", group: "Door" }, M254: { name: "Probe on" }, M25: { group: "Tailstock" }, M26: { group: "Tailstock" }
	});
	assert.deepEqual(machine.normalizeMachineProfiles([lathe()])[0].nonMotionCodeLabels, {}, "a machine saved before names");
	for (const bad of [[], "M80 Open door", { M80: "Open door" }, { M80: { name: 5 } }, { M80: { name: "x".repeat(61) } }, { M80: { group: "x".repeat(31) } }, { "M80, M81": { name: "Both" } }]) {
		assert.throws(() => machine.normalizeMachineProfiles([lathe({ ...DOOR, nonMotionCodeLabels: bad })]), /^Error: NLX: /, JSON.stringify(bad));
	}
	const back = machine.parseMachineFile(JSON.stringify(machine.makeMachineFile(machine.normalizeMachineProfiles([lathe(DOOR)])[0]))).machine;
	assert.equal(back.nonMotionCodeLabels.M81.name, "Close door", "shared with the machine file");
	// A list that can't be used as a whole keeps the names of the codes it can read.
	const [broken] = machine.normalizeMachineProfiles([lathe({ ...DOOR, nonMotionCodes: "M80, M3" })], { validateGCodeProfiles: false });
	assert.deepEqual(broken.nonMotionCodeLabels, { M80: { name: "Open door", group: "Door" } });
});

test("a group's last code is on the Sense bar, following the program as it runs", async () => {
	use(DOOR);
	const bar = (source, line, execution) => {
		const document = makeDocument(source);
		const { applyModalNames } = require("../src/kaijuSense/statusBar");
		const options = getSenseOptions(document);
		const state = applyModalNames(motion.getModalStateAtLine(document, line, options, execution), options);
		return { text: motion.formatModalStateStatus(state, true), entries: state.modalGroups.filter(entry => entry.command) };
	};
	const source = ["G0 X50. Z2.", "M80", "G1 Z-5. F0.2", "M25", "M254", "M81", "G0 X60.", "M30"].join("\n");
	assert.deepEqual(bar(source, 0).entries, [], "no entry until a code of the group runs");
	assert.deepEqual(bar(source, 2).entries.map(entry => [entry.code, entry.shortLabel, entry.label]), [["M80", "Open door", "Open door (Door)"]]);
	assert.match(bar(source, 2).text, /M80 \(Open door\)$/);
	assert.deepEqual(bar(source, 6).entries.map(entry => [entry.code, entry.shortLabel]), [["M81", "Close door"], ["M25", "Tailstock"]], "in the order the groups were first used");
	assert.ok(!bar(source, 6).text.includes("M254"), "a code without a group is a one-off");
	configurationValues.set("kaijuNC.sense.modalNames", { M80: "Not this" });
	assert.equal(bar(source, 2).entries[0].shortLabel, "Open door", "the machine's own name wins");
	configurationValues.delete("kaijuNC.sense.modalNames");
	// A grouped G-code takes its whole block, and still sets its group.
	use({ ...DOOR, nonMotionCodeLabels: { G325: { name: "Tailstock move", group: "Tailstock" } } });
	assert.deepEqual(bar(`${BLOCK}\nG0 X1.`, 1).entries.map(entry => entry.code), ["G325"]);
	use({ ...DOOR, nonMotionCodeLabels: {} });
	assert.deepEqual(bar(source, 6).entries, [], "no groups, no entries");
});

test("the bar follows a GOTO past a group's code", async () => {
	use(DOOR);
	const trace = require("../src/MetaExecutionTrace");
	const { getSenseExecution } = require("../src/kaijuSense/occurrence");
	const document = makeDocument(["M80", "GOTO 10", "M81", "N10 G0 X1.", "M30"].join("\n"), { uri: "door-goto.nc" });
	configurationValues.set("kaijuNC.trace.debounceMs", 50);
	trace.scheduleExecutionTrace(document);
	configurationValues.delete("kaijuNC.trace.debounceMs");
	for (let tries = 0; tries < 1000 && (!trace.getExecutionTrace(document) || trace.getExecutionTrace(document).status === "running"); tries++) await new Promise(resolve => setTimeout(resolve, 10));
	const options = getSenseOptions(document);
	const door = motion.getModalStateAtLine(document, 3, options, getSenseExecution(document, 3).execution).modalGroups.find(entry => entry.command);
	assert.equal(door.code, "M80");
});

test("a named code is named in Vision, Chronoblade and Alert", () => {
	use(DOOR);
	const result = run(program("M80", "M254", "M435"));
	assert.deepEqual(result.events.map(row => [row.instruction, row.machineCommand.name]), [
		["M80 (Open door) not simulated", "Open door"], ["M254 (Probe on) not simulated", "Probe on"], ["M435 not simulated", undefined]
	]);
	assert.match(result.events[0].warnings[0], /^M80 Open door: recognised, but not simulated/);
	assert.match(result.events[2].warnings[0], /^M435 Machine command: recognised/);
	assert.ok(result.chronoblade.rows.some(row => row.notSimulated && row.instruction === "M80 (Open door)"));
	const hints = alerts(program("M80")).filter(item => /M80/.test(item.message));
	assert.equal(hints.length, 1);
	assert.match(hints[0].message, /^M80 Open door: recognised/);
	const { readCodeWords } = motion;
	const document = makeDocument("M80 M435");
	assert.deepEqual(readCodeWords("M80 M435", getSenseOptions(document)).map(item => [item.word.raw, item.commandName]), [["80", "Open door"], ["435", undefined]]);
});
