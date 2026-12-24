// Coil in a program: what it reads at a line, what changes there do, the lines it
// writes, reading its own blocks back, and the sidebar view.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { configurationValues, makeDocument, vscode } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");

const host = installFakeHost();
const { initializeMachineMode, getMotionOptions } = require("../src/MetaMachineMode");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { buildExecutionTrace, getExecutionTrace, scheduleExecutionTrace } = require("../src/MetaExecutionTrace");
const { inspectOrphanMacros } = require("../src/MetaMacroInspection");
const { buildAliasEntries } = require("../src/MetaMacroEngine");
const { readProgram } = require("../src/kaijuCoil/reader");
const { createSession } = require("../src/kaijuCoil/session");
const { replaceWords } = require("../src/kaijuCoil/lines");
const { selectOccurrence } = require("../src/kaijuSense/occurrence");
const { renderCoilHtml } = require("../src/kaijuCoil/page");
const { registerKaijuCoil } = require("../src/kaijuCoil");
const { parseWords } = require("../src/MetaMotionEngine");
const { compileMachineCodes, G_CODE_OPERATIONS } = require("../src/MetaGCodeDialect");

const MILL = `%
O1008 (BEARING PLATE)
#501=42. (BORE DIAMETER)
#502=12. (TOOL DIAMETER)
#503=3. (DEPTH PER TURN)
#505=20. (ANGLE)
G90 G17 G54 G94 (T1 D12 ENDMILL)
G0 X-30. Y-40. S6500 M3
G43 H1 Z5. M8
G1 Z-6. F300.
Y10. F900.
N5 G2 X-20. Y20. I10. J0. F500. (CORNER)
G1 X30. M9
G0 Z5.
N20 (BORE)
G0 X0. Y0.

G90 G0 Z50. M9
M30
%`;
const LATHE = `O2
G18 G97 S1000 M3
G0 X20. Z2.
G1 Z-10. F0.2
G2 X30. Z-15. R5.
G1 X50.
Z-30.
G3 U10. W-5. K-5. (INC)
G1 W-10.

M30`;

let mode = "mill";
test.beforeEach(() => {
	configurationValues.clear();
	initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	setMode("mill");
});
function setMode(value) {
	mode = value;
	configurationValues.set("kaijuNC.chronoblade.machineMode", value);
}

// A session on a program. Lines are counted from 1, as in the editor.
function open(source, uri = `${mode}.nc`, change = {}) {
	const session = createSession();
	const document = makeDocument(source, { uri });
	const options = { ...getMotionOptions(document), ...change };
	return {
		session, document,
		at(line) { session.follow(readProgram(document, line - 1, options)); return this.view(); },
		type(name, text) {
			session.handle({ type: "focus", name });
			for (let length = 1; length <= text.length; length++) session.handle({ type: "input", name, text: text.slice(0, length) });
			session.handle({ type: "blur", name });
			return this.view();
		},
		send(type, values) { session.handle({ type, ...values }); return this.view(); },
		view() { return session.view(); },
		code() { session.view(); return session.written ? session.written.lines.map(line => line.text) : undefined; },
		written() { session.view(); return applyEdits(document.getText(), session.written.edits); }
	};
}
async function runTrace(document) {
	configurationValues.set("kaijuNC.trace.debounceMs", 50);
	scheduleExecutionTrace(document);
	configurationValues.delete("kaijuNC.trace.debounceMs");
	await host.waitFor(() => (getExecutionTrace(document) || { status: "running" }).status !== "running", "the trace");
}
function applyEdits(source, edits) {
	const lines = source.split("\n");
	for (const { line, count, texts } of [...edits].map((edit, index) => ({ ...edit, index })).sort((a, b) => b.line - a.line || b.count - a.count || b.index - a.index)) lines.splice(line, count, ...texts);
	return lines.join("\n");
}
const getField = (model, name) => model.fields.find(field => field.name === name);
const getNotes = model => model.notes.map(note => note.text).join(" ");
function getMoves(source, line) {
	const document = makeDocument(source, { uri: `${mode}.nc` });
	const trace = buildExecutionTrace(document, { includeDecompositionData: true });
	return analyzeVisionRange(document, undefined, { ...getMotionOptions(document), executionTrace: trace }).rows.filter(row => row.type === "motion" && (line === undefined || row.lineNumber === line));
}

// ---- Arcs that are already there

test("an arc is read with the lines around it", () => {
	const p = open(MILL);
	const model = p.at(12);
	assert.equal(model.shape, "arc");
	assert.equal(model.applyLabel, "Replace");
	assert.equal(model.canApply, false, "nothing to write until something changes");
	assert.deepEqual(model.groups.map(group => [group.label, group.join.label]), [["Arc, line 12", "Tangent with line 11"], ["Line out, line 13", "Tangent with the arc"]]);
	assert.deepEqual(model.fields.filter(field => !field.auto).map(field => [field.name, field.text]), [["endU", "-20."], ["endV", "20."], ["outU", "30."], ["outV", "20."]]);
	assert.deepEqual([getField(model, "radius").text, getField(model, "sweep").text, getField(model, "startAngle").text], ["10.", "90.", "90."]);
	assert.equal(getNotes(model), "Tangent at both ends.");
	assert.deepEqual(p.code(), ["N5 G2 X-20. Y20. I10. J0. F500. (CORNER)", "G1 X30. M9"], "unchanged code is written as it was");
});

test("the line out can be forced to an angle and made tangent, and the rest of both lines stays", () => {
	const p = open(MILL);
	p.at(12);
	p.type("outAngle", "20");
	let model = p.send("join", { name: "tangentOut" });
	assert.equal(getNotes(model), "Let go of End X to fit it. Tangent at both ends.");
	assert.deepEqual(p.code(), ["N5 G2 X-22.998 Y20. I10.642 J0. F500. (CORNER)", "G1 X30. Y39.29 M9"]);
	const moves = getMoves(p.written());
	const arc = moves.find(move => move.lineNumber === 12);
	const line = moves.find(move => move.lineNumber === 13);
	assert.deepEqual(arc.warnings, []);
	assert.ok(Math.abs(Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * 180 / Math.PI - 20) < 0.01);
	model = p.send("reset");
	assert.equal(model.canApply, false);
});

test("a macro angle is written as SIN and COS, and follows the macro", () => {
	const p = open(MILL);
	p.at(12);
	p.type("outAngle", "#505");
	p.send("join", { name: "tangentOut" });
	assert.ok(p.code().every(line => line.includes("#505")), p.code().join("\n"));
	for (const angle of [20, 35, 10, -15]) {
		const moves = getMoves(p.written().replace("#505=20.", `#505=${angle}.`));
		const line = moves.find(move => move.lineNumber === 13);
		assert.ok(Math.abs(Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * 180 / Math.PI - angle) < 0.01, `${angle}`);
		assert.deepEqual(moves.find(move => move.lineNumber === 12).warnings, [], `${angle}`);
	}
});

test("an angle macro that is about 0 today is followed as a curve", () => {
	const at = (angle, ...changes) => {
		const p = open(`#505=${angle}\n#501=.25\nG90 G17 G20 G94\nG0 X-2. Y0. Z0. S1000 M3\nG1 X0. F50.\n\nG0 Z5.\nM30`);
		p.at(6);
		p.send("shape", { value: "arc" });
		p.send("line", { value: true });
		for (const [name, text] of changes) p.type(name, text);
		return p;
	};
	const run = (p, angle, now) => getMoves(p.written().replace(`#505=${now}`, `#505=${angle}`)).filter(move => move.lineNumber >= 6);
	for (const now of ["0.", "1.", "-2."]) for (const changes of [[["outAngle", "#505"]], [["radius", "#501"], ["outAngle", "#505"]], [["startAngle", "#505"], ["radius", "#501"]]]) {
		const p = at(now, ...changes);
		const where = `${now} ${JSON.stringify(changes)}\n${p.code().join("\n")}`;
		assert.doesNotMatch(getNotes(p.view()), /can't follow/, where);
		assert.doesNotMatch(p.code().join(), /#505\*0\./, where);
		for (const angle of ["10.", "45."]) {
			const [arc, line] = run(p, angle, now);
			assert.deepEqual(arc.warnings, [], where);
			if (changes.at(-1)[0] === "outAngle") assert.ok(Math.abs(Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * 180 / Math.PI - Number(angle)) < 0.05, where);
			else {
				const [sin, cos] = [Math.sin, Math.cos].map(of => of(Number(angle) * Math.PI / 180) * 0.25);
				assert.ok(Math.hypot(arc.end.x - (cos - sin), arc.end.y - (cos + sin)) < 1e-6, where);
			}
		}
	}
});

test("an axis the line out keeps isn't written, also with a macro that can't be told", () => {
	const p = open("#1=2.\n#2=30.\nG90 G17 G94\nM3 S500\nG0 X0. Y0. Z0.\nG1 Y10. F100.\nG2 X10. Y#[#1] I10. J10.\nG1 X50.\nM30");
	p.at(7);
	p.type("outU", "45.");
	assert.equal(p.code()[1], "G1 X45.");
	assert.match(getNotes(p.view()), / I can't follow the macro here/);
});

test("a value that can't follow its macro is fixed, and says so", () => {
	const p = open(MILL);
	p.at(12);
	const model = p.type("radius", "#502");
	assert.match(getNotes(model), /X can't follow the macro here, so it is fixed at today's value\./);
	assert.deepEqual(p.code()[0], "N5 G2 X-24.633 Y20. I#502 J0. F500. (CORNER)");
	const index = model.notes.findIndex(note => note.button === "Write R instead");
	p.send("fix", { index });
	assert.equal(p.code()[0], "N5 G2 X-24.633 Y20. R#502 F500. (CORNER)");
});

test("a box that was cleared gives back the arc from before typing", () => {
	const p = open(MILL);
	p.at(12);
	p.type("radius", "14.");
	const [code, others] = [p.code(), p.view().drawing.others];
	p.send("focus", { name: "radius" });
	for (const text of ["14", "1", ""]) p.send("input", { name: "radius", text });
	assert.match(getNotes(p.view()), /Radius needs a number/);
	const model = p.send("blur", { name: "radius" });
	assert.deepEqual([getField(model, "radius").text, p.code(), model.drawing.others], ["14.", code, others]);
});

test("nothing turns a full circle into another arc", () => {
	const source = "G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X20. F100.\nG2 I-20. J0. (BORE)\nG1 X0.\nM30";
	const p = open(source);
	p.at(4);
	const code = p.code();
	for (const change of [["turn", { value: 1 }], ["incremental", { value: true }], ["input", { name: "radius", text: "15." }], ["name", { name: "radius" }], ["join", { name: "tangentOut" }], ["option", { name: "useRadius", value: true }], ["drag", { handle: "mid", u: 9, v: 9 }]]) {
		const model = p.send(...change);
		assert.deepEqual([p.code(), model.canApply, model.touched], [code, false, false], change[0]);
		assert.match(getNotes(model), /A full circle has no other end to change/, change[0]);
	}
	const model = p.send("shape", { value: "helix" });
	assert.deepEqual([model.shape, model.canApply], ["helix", true]);
	assert.equal(p.send("shape", { value: "arc" }).shape, "arc");
});

test("an arc that doesn't fit its end says so, and the line after it keeps its own", () => {
	const at = arc => {
		const p = open(`G90 G17 G94\nG0 X-20. Y0. Z0. S500 M3\nG1 X0. F100.\n${arc}\nG1 Y-40.\nM30`);
		p.at(4);
		return p;
	};
	const p = at("G2 X10. Y-10. I0. J-8.");
	assert.match(p.view().notes[0].text, /^Illegal arc: /);
	assert.equal(p.view().notes[0].kind, "error");
	const model = p.type("radius", "10");
	assert.deepEqual([p.code(), model.canApply], [["G2 X10. Y-10. I0. J-10.", "G1 Y-40."], true]);
	assert.doesNotMatch(getNotes(model), /Illegal/);
	const near = at("G2 X10. Y-10. I0. J-9.985");
	assert.doesNotMatch(getNotes(near.view()), /Illegal/, "within what the engine accepts");
	near.type("radius", "12");
	assert.equal(near.code()[1], "G1 X10. Y-40.");
	assert.equal(getField(at("G2 Y-10. I0. J-8.").view(), "endU").text, "0.", "an axis that isn't written");
});

test("a line in the other distance mode than the arc keeps its end", () => {
	const at = (arc, line, next = "G90 G0 Z50.") => {
		const p = open(`G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X20. F100.\n${arc}\n${line}\n${next}\nM30`);
		p.at(4);
		return p;
	};
	const p = at("G2 X30. Y-10. R10.", "G91 G1 Y-40.", "G1 X10.");
	assert.equal(p.view().groups[1].label, "");
	p.send("incremental", { value: true });
	assert.deepEqual(getMovesAfter(p.written(), 6), ["1 y-50.000", "1 x40.000"]);
	assert.equal(at("G91 G2 X10. Y-10. R10.", "G90 G1 Y-40.").view().groups[1].label, "");
	assert.equal(at("G91 G2 X10. Y-10. R10.", "G1 Y-40.").view().groups[1].label, "Line out, line 5");
	const same = at("G2 X30. Y-10. R10.", "G90 G1 Y-40. M8", "X10.");
	assert.deepEqual(same.code(), ["G2 X30. Y-10. R10.", "G90 G1 Y-40. M8"]);
	same.send("incremental", { value: true });
	assert.deepEqual(same.code(), ["G91 G2 X10. Y-10. R10.", "G1 Y-30. M8", "G90"]);
	assert.deepEqual(getMovesAfter(same.written(), 5), ["1 y-40.000", "1 x10.000"]);
	// A new arc after G91, written with G90.
	const q = open("G90 G17 G94\n#1=15.\nG0 X0. Y0. Z0. S500 M3\nG91\nG1 X20. F100.\nG1 X#1 Y-30.\nG90 G0 Z50.\nM30");
	q.at(5);
	q.send("shape", { value: "arc" });
	q.send("incremental", { value: false });
	q.send("line", { value: true });
	for (const [value, x] of [["15.", 35], ["18.", 38]]) {
		const line = getMoves(q.written().replace("#1=15.", `#1=${value}`), 7)[0];
		assert.deepEqual([line.end.x, line.end.y], [x, -30]);
	}
});

test("typing a longer number goes from where typing began, not from each key", () => {
	const p = open(MILL);
	p.at(12);
	p.type("radius", "14.5");
	assert.equal(getField(p.view(), "radius").text, "14.5");
	assert.equal(p.code()[0], "N5 G2 X-26. Y20. I14.5 J0. F500. (CORNER)");
	const model = p.type("radius", "#999");
	assert.equal(getField(model, "radius").text, "14.5", "a macro without a value is let go of");
	assert.equal(getNotes(p.send("input", { name: "radius", text: "#999" })).split(".")[0], "#999 has no value here");
});

test("absolute and incremental say the same, and macros get their text back", () => {
	const p = open(MILL);
	p.at(12);
	p.type("endU", "#501-62.");
	const absolute = p.code();
	assert.equal(absolute[0], "N5 G2 X[#501-62.] Y20. I[10.+[#501-42.]] J0. F500. (CORNER)".replace("I[10.+[#501-42.]]", absolute[0].match(/I\S+/)[0]));
	p.send("incremental", { value: true });
	const incremental = p.code();
	assert.match(incremental[0], /^N5 G91 G2 X\[/);
	assert.equal(incremental[2], "G90");
	const ends = [absolute, incremental].map(lines => getMoves(MILL.replace("N5 G2 X-20. Y20. I10. J0. F500. (CORNER)\nG1 X30. M9", lines.join("\n"))).filter(move => [12, 13].includes(move.lineNumber)).map(move => [move.end.x, move.end.y].map(value => Math.round(value * 1000) / 1000)));
	assert.deepEqual(ends[0], ends[1]);
	p.send("incremental", { value: false });
	assert.equal(getField(p.view(), "endU").text, "#501-62.");
	assert.deepEqual(p.code(), absolute);
});

test("turning the other way keeps what it can", () => {
	const p = open(MILL);
	p.at(12);
	const model = p.send("turn", { value: 1 });
	assert.equal(model.turn, 1);
	assert.match(getNotes(model), /^Let go of Tangent in to turn that way\./);
	assert.match(p.code()[0], /^N5 G3 X-20\. Y20\. I/);
	assert.deepEqual(getMoves(p.written(), 12)[0].warnings, []);
});

test("an arc's macros are kept as they are written", () => {
	const p = open("#1=10.\n#2=30.\nG90 G17 G94\nM3 S500\nG0 X0. Y0. Z0.\nG1 Y10. F100.\nG2 X#1 Y[#1*2.] I#1 J0.\nG1 X#2\nM30");
	const model = p.at(7);
	assert.deepEqual(model.fields.filter(field => !field.auto).map(field => field.text), ["#1", "[#1*2.]", "#1", "#2", "[#1*2.]"]);
	assert.deepEqual(p.code(), ["G2 X#1 Y[#1*2.] I#1 J0.", "G1 X#2"]);
	p.type("outU", "#2+5.");
	assert.deepEqual(p.code(), ["G2 X#1 Y[#1*2.] I#1 J0.", "G1 X[#2+5.]"]);
});

test("modal arcs, compact code, arcs after arcs and lines that can't be a line out", () => {
	const p = open("G90G17G94\nM3S500\nG0X0.Y0.Z0.\nG1Y10.F100.\nN10G02X10.Y20.I10.J0.F50.(A)\nX20.Y10.I0.J-10.\nGOTO20\nN20G1X30.\nG2X40.Y20.R10.\nG1X50.,R2.\nM30");
	assert.deepEqual([p.at(5).groups[0].label, p.view().groups[1].label], ["Arc, line 5", ""], "the next move is an arc, not a line");
	p.type("radius", "12");
	assert.match(p.code()[0], /^N10G02X\S+Y\S+I12\.J0\.F50\.\(A\)$/);
	assert.equal(p.at(6).groups[0].join.label, "Tangent with line 5");
	assert.equal(getNotes(p.view()), "Tangent going in.");
	p.type("endU", "19");
	assert.match(p.code()[0], /^X19\.Y\S+I\S+J\S+$/, "a modal arc needs no code");
	assert.match(p.send("turn", { value: 1 }) && p.code()[0], /^G3X/, "until it turns the other way");
	assert.equal(p.at(9).groups[1].label, "", "a corner rounds that line");
	assert.equal(p.at(6).groups[1].label, "", "a GOTO comes first");
});

const LOOP = `O1
G90 G17 G54 G94
G0 X0. Y0. S1000 M3
G0 Z5.
#100=0
WHILE[#100LT3]DO1
#101=20.*#100
#102=#101/4.
G0 X#101 Y#102
G1 Z-5. F#504
G1 Y[#102+10.]
G2 X[#101+5.] Y[#102+15.] R5.
G1 X[#101+8.]
G0 Z5.

#100=#100+1
END1
M30`.replace("#100=0", "#100=0\n#504=100.");

// Each pass of the loop has to cut the same shape as the first one, moved.
function assertSameEachPass(source, where) {
	const moves = getMoves(source).filter(move => move.motionCode);
	const passes = [];
	for (const move of moves) {
		if (move.motionCode === 1 && move.end.z < move.start.z && move.end.x === move.start.x && move.start.z === 5) passes.push([]);
		passes[passes.length - 1].push(move);
	}
	assert.equal(passes.length, 3, where);
	const shape = pass => pass.map(move => ["x", "y"].map(axis => Number((move.end[axis] - pass[0].start[axis]).toFixed(2))).concat(Number(move.distance.toFixed(2))));
	for (const pass of passes) {
		assert.deepEqual(shape(pass), shape(passes[0]), where);
		assert.deepEqual(pass.flatMap(move => move.warnings.filter(text => /arc/i.test(text))), [], where);
	}
}

test("an arc whose start is set by macros follows them, in every pass of a loop", () => {
	const p = open(LOOP);
	const changes = [
		[["type", "outAngle", "20"]], [["type", "outAngle", "20"], ["join", "tangentOut"]], [["type", "radius", "7"]], [["type", "endV", "#102+16."]],
		[["join", "tangentIn"], ["type", "radius", "6"]], [["incremental"], ["type", "outAngle", "15"], ["join", "tangentOut"]], [["type", "outAngle", "20"], ["join", "tangentOut"], ["incremental"]],
		[["type", "sweep", "60"]], [["type", "centreU", "#101+6."]], [["option", "useRadius"], ["type", "radius", "6"]]
	];
	for (const change of changes) {
		p.at(13);
		p.send("reset");
		assert.deepEqual(p.code(), ["G2 X[#101+5.] Y[#102+15.] R5.", "G1 X[#101+8.]"]);
		for (const [kind, name, value] of change) {
			if (kind === "type") p.type(name, value);
			else if (kind === "join") p.send("join", { name });
			else if (kind === "option") p.send("option", { name, value: false });
			else p.send("incremental", { value: true });
		}
		const where = `${JSON.stringify(change)}\n${p.code().join("\n")}`;
		assert.doesNotMatch(getNotes(p.view()), /can't follow|needs|fits/, where);
		assertSameEachPass(p.written(), where);
	}
});

test("what is new starts from the macros that put the tool there", () => {
	const p = open(LOOP);
	p.at(12);
	p.send("shape", { value: "arc" });
	p.send("line", { value: false });
	assert.deepEqual(p.code(), ["G3 X[-10.+#101] Y[20.+#102] I-10. J0."]);
	p.at(16);
	const model = p.send("shape", { value: "helix" });
	assert.deepEqual(["centreU", "centreV", "feed"].map(name => [getField(model, name).text, getField(model, name).value]), [["[#101+8.]", "8"], ["[#102+15.]", "15"], ["#504", "100"]]);
	assert.equal(p.code()[1], "G0 X[#101+8.] Y[#102+15.]");
	p.send("incremental", { value: true });
	assert.deepEqual(p.code().slice(1, 3), ["G91", "G1 Z-5. F#504"], "the tool is already at the centre");
});

test("a line that runs again from elsewhere says so, and Inc fits both", async () => {
	const source = "G90 G17 G94\nG0 X0. Y0. Z0. S100 M3\nM98 P50 L2\nM30\nO50\nG91\nG1 X5. F100.\nG90\nG1 Y20.\nM99";
	const p = open(source, "again.nc");
	await runTrace(p.document);
	p.at(9);
	let model = p.send("shape", { value: "arc" });
	const index = model.notes.findIndex(note => note.button === "Use Inc");
	assert.match(model.notes[index].text, /comes here again from another place/);
	assert.equal(model.canApply, true);
	model = p.send("fix", { index });
	assert.deepEqual(p.code(), ["G91 G3 X-10. Y10. I-10. J0.", "G90"]);
	assert.doesNotMatch(getNotes(model), /again/);
	p.at(3);
	assert.doesNotMatch(getNotes(p.view()), /again/);
});

test("in a loop it shows the pass chosen in Sense", async () => {
	const p = open(LOOP, "passes.nc");
	await runTrace(p.document);
	p.at(13);
	assert.deepEqual([p.session.state.arc.start[0], p.view().groups[0].join.is], [0, true]);
	selectOccurrence(p.document, 12, 2);
	p.at(13);
	assert.deepEqual([p.session.state.arc.start[0], p.view().groups[0].join.is, getField(p.view(), "endU").value], [40, true, "45"]);
	p.type("outAngle", "20");
	p.send("join", { name: "tangentOut" });
	assertSameEachPass(p.written(), p.code().join("\n"));
	assert.doesNotMatch(getNotes(p.view()), /comes here again/);
});

test("the first run of a line is the one shown, and code that never runs isn't", async () => {
	const p = open("G90 G17 G94\nG0 X0. Y0. Z0. S100 M3\nGOTO 10\nG0 X500.\nN10 G1 X10. F100.\nG3 X20. Y10. R10.\nM30", "skipped.nc");
	await runTrace(p.document);
	p.at(6);
	assert.deepEqual([getField(p.view(), "centreU").text, getField(p.view(), "centreV").text, getNotes(p.view())], ["10.", "10.", "Tangent going in."]);
});

test("the alternatives to a shape are offered and can be picked", () => {
	const p = open(MILL);
	p.at(12);
	const model = p.type("radius", "14");
	assert.equal(model.drawing.others.length, 1);
	p.send("alternative", { index: 0 });
	assert.match(p.code()[0], /X-6\.202 Y20\. I14\./);
});

test("dragging moves only what is given, and bends the arc by its middle", () => {
	const p = open(MILL);
	p.at(12);
	p.send("drag", { handle: "end", u: -17.4, v: 22.6 });
	assert.deepEqual([getField(p.view(), "endU").text, getField(p.view(), "endV").text], ["-17.", "23."]);
	p.send("drag", { handle: "mid", u: -28, v: 18 });
	assert.ok(!getField(p.view(), "radius").auto);
	p.send("drag", { handle: "nothing", u: NaN, v: NaN });
	assert.ok(p.code());
});

// ---- New arcs

test("in inch the next arc has to fit as closely as in mm", () => {
	const program = (unit, scale) => `${unit} G90 G17 G54 G94\nG0 X0. Y0. S3000 M3\nG1 Z-${0.1 * scale} F10.\nG2 X${scale}. Y0. I${0.5 * scale} J0.\nG3 X${2 * scale}. Y0. I${0.5 * scale} J0.\nG0 Z${scale}.\nM30`;
	for (const [unit, scale, far, near] of [["G20", 1, "1.018", "1.0005"], ["G21", 25, "25.45", "25.012"], ["", 25, "25.45", "25.012"]]) {
		const p = open(program(unit, scale));
		p.at(4);
		p.type("endU", far);
		assert.match(getNotes(p.view()), /The arc on line 5 starts where this ends, and no longer fits\./, unit);
		p.type("endU", near);
		assert.doesNotMatch(getNotes(p.view()), /fits/, unit);
	}
});

test("a small arc can be made and kept in inch", () => {
	const p = open("G20 G90 G17 G54 G94\nG0 X0. Y0. Z.1 S3000 M3\nG1 Z-.1 F20.\nG1 X1.\n\nM30");
	p.at(5);
	p.send("shape", { value: "arc" });
	for (const [radius, code] of [[".004", "G3 X1.004 Y0.004 I0. J0.004"], [".001", "G3 X1.001 Y0.001 I0. J0.001"]]) {
		p.type("radius", radius);
		assert.deepEqual(p.code(), [code]);
	}
	const q = open("G20 G90 G17 G54 G94\nG0 X0. Y0. Z.1 S3000 M3\nG1 Z-.1 F20.\nG1 X1.\nG3 X1.004 Y.004 R.004\nG1 Y1.\nM30");
	q.at(5);
	q.type("outV", "2");
	assert.match(q.code()[0], /^G3 X1\.004 Y\.?0?\.?004 R\.?0?\.?004$/);
	const metric = open("G21 G90 G17 G54 G94\nG0 X0. Y0. Z1. S3000 M3\nG1 Z-1. F20.\nG1 X1.\n\nM30");
	metric.at(5);
	metric.send("shape", { value: "arc" });
	metric.type("radius", ".0004");
	assert.deepEqual(metric.code(), ["G3 X11. Y10. I0. J10."], "too small to write in mm");
});

test("a new arc starts tangent where the tool is, and can have a line out", () => {
	const p = open(MILL);
	p.at(13);
	let model = p.send("shape", { value: "arc" });
	assert.deepEqual([model.applyLabel, model.groups[0].join.label, model.groups[1].addLabel], ["Insert", "Tangent with line 13", "Add a line out"]);
	assert.deepEqual(p.code(), ["G3 X40. Y30. I0. J10."]);
	model = p.send("line", { value: true });
	assert.deepEqual(p.code(), ["G3 X40. Y30. I0. J10.", "G1 Y50."]);
	assert.equal(getNotes(model), "Tangent at both ends.");
	assert.equal(p.written().split("\n").slice(12, 16).join("\n"), "G1 X30. M9\nG3 X40. Y30. I0. J10.\nG1 Y50.\nG0 Z5.");
	p.send("line", { value: false });
	assert.deepEqual(p.code(), ["G3 X40. Y30. I0. J10."]);
	p.send("plane", { value: "xz" });
	assert.deepEqual(p.code(), ["G18 G3 X40. Z-16. I0. K-10.", "G17"]);
});

test("a new arc can end on the next line, which keeps its end", () => {
	const p = open("G90 G17 G94\nM3 S500\nG0 X0. Y0. Z0.\nG1 Y10. F100.\nX30. Y25. M8\nM30");
	p.at(4);
	let model = p.send("shape", { value: "arc" });
	assert.equal(model.groups[1].addLabel, "Use line 5 as the line out");
	model = p.send("line", { value: true });
	assert.equal(getNotes(model), "Tangent at both ends.");
	const lines = p.written().split("\n");
	assert.match(lines[4], /^G2 X\S+ Y\S+ I\S+ J\S+$/);
	assert.equal(lines[5], "G1 X30. Y25. M8", "it says G1 now that an arc comes before it");
	assert.ok(getMoves(p.written()).every(move => !(move.warnings || []).some(text => /arc/i.test(text))));
});

// The program changed while a change waits: what would be written into it now.
function rebase(p, source, line) {
	const document = makeDocument(source, { uri: "changed.nc" });
	p.session.rebase(readProgram(document, line - 1, getMotionOptions(document)));
	p.view();
	return applyEdits(source, p.session.written.edits).split("\n");
}
const STARTS_AGAIN = /The program changed here, so this starts again\./;

test("a new arc's line out is found again when lines move, and nothing else is written over", () => {
	const source = "O1\nG90 G17 G21 G94\nG0 X-20. Y0. Z5. S1000 M3\nG1 Z-2. F100.\nG1 X0. F500.\nG1 X30. Y30.\nG0 Z50.\nM30";
	const at = () => {
		const p = open(source);
		p.at(5);
		p.send("shape", { value: "arc" });
		p.send("line", { value: true });
		return p;
	};
	const p = at();
	assert.equal(p.view().groups[1].label, "Line out, line 6");
	const [arc] = p.code();
	const noted = rebase(p, source.replace("O1", "O1\n(SETUP NOTE)\n(ANOTHER)"), 7);
	assert.deepEqual(noted.slice(6, 9), ["G1 X0. F500.", arc, "G1 X30. Y30."]);
	assert.deepEqual(p.view().groups.map(group => [group.label, group.join.label]), [["New arc", "Tangent with line 7"], ["Line out, line 8", "Tangent with the arc"]]);
	assert.doesNotMatch(getNotes(p.view()), STARTS_AGAIN);
	const commented = rebase(at(), source.replace("G1 X30.", "(WALL)\nG1 X30."), 5);
	assert.deepEqual(commented.slice(5, 8), [arc, "(WALL)", "G1 X30. Y30."]);
	for (const change of ["M8\nG1 X30. Y30.", "G1 X40. Y30.", "G91 G1 X30. Y30.", "M8"]) {
		const q = at();
		const lines = rebase(q, source.replace("G1 X30. Y30.", change), 5);
		assert.match(getNotes(q.view()), STARTS_AGAIN, change);
		assert.ok(lines.join("\n").includes(`\n${change}\nG0 Z50.`), change);
	}
	// Not in use yet, or added by hand after asking for one.
	const q = open(source);
	q.at(5);
	q.send("shape", { value: "arc" });
	q.type("radius", "8");
	rebase(q, source.replace("G1 X30. Y30.", "G1 X40. Y30."), 5);
	assert.doesNotMatch(getNotes(q.view()), STARTS_AGAIN);
	q.send("line", { value: true });
	assert.equal(q.code()[1], "G1 X40. Y30.");
	const bare = source.replace("G1 X30. Y30.\n", "");
	const r = open(bare);
	r.at(5);
	r.send("shape", { value: "arc" });
	r.send("line", { value: true });
	assert.deepEqual(rebase(r, source, 5).slice(5, 9), [...r.code(), "G1 X30. Y30.", "G0 Z50."]);
});

test("a changed arc or block starts again when the lines it writes over were edited", () => {
	const source = "G90 G17 G21 G94\nG0 X-20. Y0. Z5. S1000 M3\nG1 X0. F500.\nG2 X10. Y-10. R10.\nG1 Y-40.\nG1 X50.\nG0 Z50.\nM30";
	for (const change of ["G1 Y-60.\n", "G1 X40. Y-60. F250.\n", ""]) {
		const p = open(source);
		p.at(4);
		p.type("radius", "12");
		const edited = source.replace("G1 Y-40.\n", change);
		assert.equal(rebase(p, edited, 4).join("\n"), edited);
		assert.match(getNotes(p.view()), STARTS_AGAIN);
	}
	const p = open(source);
	p.at(4);
	p.type("radius", "12");
	assert.deepEqual(rebase(p, `(NOTE)\n${source}`.replace("G1 Y-40.", "(WALL)\nG1 Y-40."), 5).slice(4, 8), ["G2 X11.832 Y-10. R12.", "(WALL)", "G1 X10. Y-40.", "G1 X50."]);
	const q = open(MILL);
	q.at(17);
	q.send("shape", { value: "helix" });
	const written = q.written();
	const block = open(written);
	block.at(19);
	block.type("bottom", "-12.");
	rebase(block, `(NOTE)\n${written}`, 20);
	assert.equal(getField(block.view(), "bottom").text, "-12.");
	rebase(block, written.replace("D30.", "D40."), 19);
	assert.match(getNotes(block.view()), STARTS_AGAIN);
	assert.equal(getField(block.view(), "hole").text, "40.");
});

test("an arc with nowhere known to start says so", () => {
	const p = open("G90 G17\nM30");
	p.at(1);
	const model = p.send("shape", { value: "arc" });
	assert.match(getNotes(model), /position isn't known here/);
	assert.equal(model.canApply, false);
});

// ---- Circles, helixes and spirals

test("a helix takes macros and expressions in its fields, and only those", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	p.type("hole", "#501");
	p.type("tool", "#502");
	p.type("pitch", "#503");
	let model = p.type("loop", "#100");
	assert.deepEqual(["hole", "tool", "pitch"].map(name => getField(model, name).value), ["42", "12", "3"]);
	assert.deepEqual(p.code(), [
		"(KAIJU HELIX CCW X0. Y0. D#501 T#502 TOP0. BOTTOM-10. PITCH#503 F500. LOOP#100)", "G0 X0. Y0.", "G1 Z0. F500.",
		"G3 X[[#501-#502]/2.] Y0. I[[#501-#502]/4.] J0. F[[#501-#502]/#501*500.]", "#100=0.", "WHILE[#100LT[FUP[10./ABS[#503]]]]DO1", "#100=#100+1.",
		"G3 Z-[#100/FUP[10./ABS[#503]]*10.] I-[[#501-#502]/2.] J0.", "END1", "G3 I-[[#501-#502]/2.] J0.", "G3 X0. Y0. I-[[#501-#502]/4.] J0.", "G0 F500.", "(KAIJU END)"
	].map(line => line.replaceAll("500.", getField(model, "feed").text)));
	assert.equal(p.written().split("\n")[16].slice(0, 12), "(KAIJU HELIX", "it goes on the blank line");
	model = p.type("loop", "#501");
	assert.match(getNotes(model), /#501 is also used on line 3\./);
	model = p.type("loop", "100");
	assert.match(getNotes(model), /Loop takes one macro/);
	assert.equal(model.canApply, false);
});

test("sizes that can't be cut are refused, with a way out", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	const refused = (name, text, message) => {
		const was = getField(p.view(), name).text;
		const model = p.type(name, text);
		assert.match(getNotes(model), message);
		assert.equal(model.canApply, false, message.source);
		p.type(name, was);
	};
	refused("hole", "8", /A ⌀12 tool doesn't fit in a ⌀8 hole/);
	refused("pitch", "0", /would never finish/);
	refused("pitch", "-1", /would never finish/);
	refused("bottom", "5", /Final Z has to be below the top/);
	refused("feed", "#777", /#777 has no value here/);
	refused("centreU", "abc", /Centre X needs a number, a macro or an expression/);
	refused("pitch", "0.001", /more than Coil writes/);
	p.type("bottom", "5");
	const index = p.view().notes.findIndex(note => note.button === "Swap them");
	assert.equal(p.send("fix", { index }).canApply, true);
	assert.equal(p.view().drawing.depth, -5);
});

test("turns, ramp and path radius can be given instead, and even turns are a choice", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	let model = p.type("turns", "4");
	assert.equal(getField(model, "pitch").text, "2.5");
	model = p.type("pitch", "3");
	assert.equal(model.drawing.each, 2.5, "even turns are no deeper than asked");
	model = p.send("option", { name: "even", value: false });
	assert.deepEqual([model.drawing.each, model.drawing.last], [3, 1]);
	assert.match(getNotes(model), /The last turn is 1\./);
	model = p.type("radius", "20");
	assert.equal(getField(model, "hole").text, "52.");
	model = p.type("ramp", "2");
	assert.equal(Math.round(model.drawing.pitch * 1000) / 1000, 4.388);
});

const getHeights = lines => lines.filter(line => /^G3 Z/.test(line)).map(line => /Z(\S+)/.exec(line)[1]);

test("the turns that are typed are the turns that are written", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	p.type("turns", "3");
	assert.deepEqual(getHeights(p.code()), ["-3.333", "-6.667", "-10."]);
	for (const even of [true, false]) for (const [depth, turns] of [["-1.", 3], ["-2.", 14], ["-8.", 300], ["-10.", 9], ["-25.", 12]]) {
		p.send("option", { name: "even", value: even });
		p.type("bottom", depth);
		p.type("turns", String(turns));
		const heights = getHeights(p.code());
		assert.deepEqual([heights.length, heights.at(-1)], [turns, depth], `${even} ${depth} ${turns}`);
	}
	p.type("turns", "3");
	p.type("bottom", "0-#503");
	assert.doesNotMatch(getNotes(p.view()), /today's values/);
	p.type("loop", "#100");
	assert.ok(p.code().includes("WHILE[#100LT3.]DO1"), p.code().join("\n"));
	p.type("turns", "#503");
	assert.ok(p.code().includes("WHILE[#100LT[FUP[#503]]]DO1"), p.code().join("\n"));
	const again = open(p.written());
	assert.doesNotMatch(getNotes(again.at(19)), /no longer matches/);
	for (const turns of [3, 5]) {
		const down = getMoves(p.written().replace("#503=3.", `#503=${turns}.`)).filter(move => move.motionCode === 3 && move.end.z < move.start.z - 1e-6);
		assert.deepEqual([down.length, down.at(-1).end.z], [turns, -turns]);
	}
	p.type("loop", "#100");
	p.send("input", { name: "loop", text: "" });
	assert.match(getNotes(p.view()), /3 turns at today's values\. With a Loop macro/);
});

test("ten turns are shown as ten", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	for (const [depth, turns] of [["-20.", "10"], ["-60.", "30"], ["-200.", "100"], ["-210.", "105"]]) assert.equal(getField(p.type("bottom", depth), "turns").text, turns);
});

test("a spiral says that its passes don't follow a macro", () => {
	const at = (...typed) => {
		const p = open(MILL);
		p.at(17);
		p.send("shape", { value: "spiral" });
		for (const [name, text] of typed) p.type(name, text);
		return getNotes(p.view());
	};
	assert.doesNotMatch(at(), /today's values/);
	assert.match(at(["hole", "#501"]), /6 half turns at today's values, in a loop too\./);
	assert.match(at(["step", "#502/2."], ["loop", "#100"]), /half turns at today's values/);
	assert.match(at(["radius", "#501/2."]), /half turns at today's values/);
	assert.doesNotMatch(at(["tool", "#502"], ["radius", "20."], ["centreU", "#501"]), /today's values/, "the tool isn't what sets the path then");
});

test("a new shape comes along with the caret, with the sizes typed", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	p.type("hole", "50");
	let model = p.at(13);
	assert.deepEqual([getField(model, "hole").text, getField(model, "centreU").text, getField(model, "centreV").text], ["50.", "30.", "20."]);
	assert.equal(p.at(12).shape, "arc", "an arc on the way is still shown");
	model = p.at(17);
	assert.equal(getField(model, "hole").text, "50.");
	p.type("centreU", "7");
	assert.equal(getField(p.at(13), "centreU").text, "7.", "a typed centre stays");
});

test("millimetres typed for a new shape don't become inches", () => {
	const p = open("G21 G90 G17 G94\nG0 X5. Y5. Z5. S500 M3\nG1 Z0. F500.\n\nG20\nG0 X1. Y1.\n\nG21\n\nM30");
	const sizes = model => ["hole", "tool", "bottom", "pitch"].map(name => getField(model, name).text);
	p.at(4);
	p.type("hole", "40");
	assert.deepEqual(sizes(p.view()), ["40.", "12.", "-10.", "2."]);
	assert.deepEqual(sizes(p.at(7)), ["1.", "0.5", "-0.5", "0.1"]);
	assert.equal(getField(p.type("tool", ".25"), "hole").text, "1.");
	assert.deepEqual(sizes(p.at(9)), ["40.", "12.", "-10.", "2."], "back in mm it is still there");
	assert.deepEqual(sizes(p.at(7)), ["1.", "0.25", "-0.5", "0.1"]);
	p.send("reset");
	assert.deepEqual([sizes(p.at(4))[0], sizes(p.at(7))[1]], ["40.", "0.5"], "a reset is for one of them");
});

test("a new shape is where the tool is at each place, in any mode and plane", () => {
	const source = "G90 G17 G21 G94\nG0 X30. Y-40. Z5. S1000 M3\n(FIRST)\nG0 X100. Y20.\n(SECOND)\nG91\n(THIRD)\nG90 G0 Z50.\nM30";
	const at = () => {
		const p = open(source);
		p.at(3);
		p.send("shape", { value: "helix" });
		p.type("hole", "40");
		return p;
	};
	const centre = model => ["centreU", "centreV"].map(name => getField(model, name).text);
	const p = at();
	p.send("incremental", { value: true });
	assert.deepEqual(centre(p.at(5)), ["0.", "0."]);
	assert.ok(getMoves(p.written()).filter(move => move.motionCode > 1).every(move => Math.hypot(move.end.x - 100, move.end.y - 20) < 14.001));
	assert.deepEqual(centre(p.send("incremental", { value: false })), ["100.", "20."], "and not where it was switched");
	const q = at();
	q.at(7);
	assert.deepEqual([q.view().incremental, ...centre(q.view())], [false, "100.", "20."]);
	const r = at();
	r.send("plane", { value: "xz" });
	assert.deepEqual(centre(r.at(5)), ["5.", "100."]);
	r.send("plane", { value: "xy" });
	r.type("centreU", "77");
	r.send("incremental", { value: true });
	assert.deepEqual(centre(r.at(3)), ["-23.", "0."], "a typed travel stays one");
	assert.deepEqual(centre(r.send("incremental", { value: false })), ["7.", "-40."]);
	r.send("incremental", { value: true });
	r.send("plane", { value: "yz" });
	assert.deepEqual(centre(r.send("incremental", { value: false })), ["-63.", "5."], "in another plane too");
});

test("an arc's line out moved since it was made incremental is absolute where it is now", () => {
	const p = open(MILL);
	p.at(12);
	p.send("incremental", { value: true });
	p.type("endU", "20");
	assert.equal(getField(p.view(), "outU").text, "50.");
	assert.equal(getField(p.send("incremental", { value: false }), "outU").text, "40.");
});

test("a new shape can be picked on a line that has an arc, and the arc again", () => {
	const p = open(MILL);
	p.at(12);
	let model = p.send("shape", { value: "helix" });
	assert.deepEqual([model.shape, model.applyLabel, p.session.program.insertLine], ["helix", "Insert", 12]);
	model = p.send("shape", { value: "arc" });
	assert.deepEqual([model.applyLabel, model.groups[0].label], ["Replace", "Arc, line 12"]);
});

test("every plane and both modes cut the same hole", () => {
	for (const plane of ["xy", "xz", "yz"]) for (const shape of ["circle", "helix", "spiral"]) for (const incremental of [false, true]) {
		const p = open(MILL);
		p.at(17);
		p.send("shape", { value: shape });
		p.send("plane", { value: plane });
		p.type("bottom", "-8");
		if (incremental) p.send("incremental", { value: true });
		const where = `${plane} ${shape} ${incremental}`;
		const source = p.written();
		const [u, v, w] = { xy: ["x", "y", "z"], xz: ["z", "x", "y"], yz: ["y", "z", "x"] }[plane];
		const moves = getMoves(source).filter(move => move.lineNumber > 17 && move.lineNumber < 17 + p.code().length);
		const centre = plane === "xy" ? [0, 0] : plane === "xz" ? [5, 0] : [0, 5];
		const size = Math.max(...moves.filter(move => move.motionCode > 1).flatMap(move => move.points.map(point => Math.hypot(point[u] - centre[0], point[v] - centre[1]))));
		assert.ok(Math.abs(size - 9) < 0.02, `${where}: ${size}`);
		assert.ok(Math.abs(Math.min(...moves.map(move => move.end[w])) + 8) < 1e-6, where);
		assert.deepEqual(moves.flatMap(move => move.warnings.filter(text => /arc/i.test(text))), [], where);
		const after = source.split("\n").slice(17).find(line => line.startsWith("(KAIJU END"));
		assert.ok(after, where);
		assert.equal(getMoves(source).at(-1).end.z, 50, `${where}: the program goes on in its own plane and mode`);
	}
});

// ---- Reading blocks back

test("every block reads back as the values it was written from", () => {
	const changes = [
		[], [["type", "loop", "#100"]], [["option", "even", false], ["option", "flat", false]], [["option", "arcIn", false], ["option", "feedAtWall", false]],
		[["type", "hole", "#501"], ["type", "startAngle", "#505+10."], ["type", "pitch", "[#503/2.]"]], [["type", "turns", "4"]], [["type", "ramp", "2"]], [["type", "radius", "SQRT[400]"]],
		[["incremental"]], [["plane", "xz"]], [["plane", "yz"], ["incremental"]], [["turn"]]
	];
	for (const shape of ["circle", "helix", "spiral"]) for (const change of changes) {
		const p = open(MILL);
		p.at(17);
		p.send("shape", { value: shape });
		for (const [kind, name, value] of change) {
			if (kind === "type" && p.view().fields.some(field => field.name === name)) p.type(name, value);
			else if (kind === "option") p.send("option", { name, value });
			else if (kind === "incremental") p.send("incremental", { value: true });
			else if (kind === "plane") p.send("plane", { value: name });
			else if (kind === "turn") p.send("turn", { value: -1 });
		}
		const where = `${shape} ${JSON.stringify(change)}`;
		const lines = p.code();
		const before = p.view();
		const again = open(p.written());
		const model = again.at(19);
		assert.equal(again.session.program.kind, "block", where);
		assert.ok(!/no longer matches/.test(getNotes(model)), `${where}\n${lines.join("\n")}\n${again.code().join("\n")}`);
		assert.deepEqual(again.code(), lines, where);
		for (const name of ["turn", "plane", "incremental"]) assert.equal(model[name], before[name], `${where}: ${name}`);
		assert.deepEqual(model.options, before.options, where);
		assert.equal(model.canApply, false, where);
	}
});

test("a block is read however it was numbered and spaced, but not once it was edited", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	const source = p.written();
	const start = 16;
	const reformatted = source.split("\n").map((line, index) => index > start && index < start + p.code().length - 1 ? `N${index * 10} ${line.replace(/G3/g, "G03").replace(/ /g, "").replace(/-10\.(?!\d)/, "-10.000")};` : line).join("\n");
	const read = open(reformatted);
	assert.ok(!/no longer matches/.test(getNotes(read.at(19))), getNotes(read.view()));
	const edited = open(source.replace("G3 Z-4.", "G3 Z-4.5"));
	let model = edited.at(19);
	assert.match(getNotes(model), /no longer matches its values/);
	assert.equal(model.canApply, false, "it is left alone");
	model = edited.send("fix", { index: model.notes.findIndex(note => note.button === "Write it again") });
	assert.equal(model.canApply, true);
	assert.equal(edited.written(), source);
});

test("changing a block replaces exactly its lines", () => {
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	const again = open(p.written());
	again.at(20);
	again.type("pitch", "5");
	const model = again.view();
	assert.equal(model.applyLabel, "Replace");
	const lines = again.written().split("\n");
	assert.equal(lines.length, MILL.split("\n").length - 1 + again.code().length);
	assert.equal(lines[15], "G0 X0. Y0.");
	assert.equal(lines[16 + again.code().length], "G90 G0 Z50. M9");
	again.send("shape", { value: "spiral" });
	assert.match(again.written(), /\(KAIJU SPIRAL CCW/);
});

test("a block's comments make no aliases or orphans", () => {
	const p = open(MILL.replace("#503=3. (DEPTH PER TURN)\n", ""));
	p.at(16);
	p.send("shape", { value: "helix" });
	p.type("hole", "#501");
	const before = buildAliasEntries(p.document);
	const document = makeDocument(p.written());
	assert.deepEqual(buildAliasEntries(document).map(entry => [entry.macro, entry.alias]), before.map(entry => [entry.macro, entry.alias]));
	const { undefinedReferences } = inspectOrphanMacros(document, { ignoredMacros: new Set() });
	assert.deepEqual((undefinedReferences || []).filter(item => item.macro !== "#501"), []);
});

test("a loop takes a DO number that is free where it stands", () => {
	const source = "G90 G17 G94\nM3 S500\nG0 X0. Y0. Z5.\n#1=0\nWHILE[#1LT2]DO1\n#1=#1+1\nG0 X5.\nEND1\nM30";
	const p = open(source);
	p.at(7);
	p.send("shape", { value: "helix" });
	p.type("loop", "#100");
	assert.ok(p.code().some(line => /DO2$/.test(line)) && p.code().includes("END2"));
	p.at(3);
	assert.ok(p.code().some(line => /DO1$/.test(line)));
	const starts = line => { p.at(line); return p.code().find(text => /^WHILE/.test(text)).slice(-3); };
	assert.deepEqual([4, 5, 7, 8].map(starts), ["DO1", "DO2", "DO2", "DO1"], "after the WHILE line is inside it, after END1 is not");
});

// ---- Lathes

test("on a lathe X is a diameter, and incremental is U and W", () => {
	setMode("latheDiameter");
	const p = open(LATHE);
	const model = p.at(5);
	assert.deepEqual([model.plane, getField(model, "endV").text, getField(model, "centreV").text, getField(model, "radius").text], ["xz", "30.", "30.", "5."]);
	assert.equal(getNotes(model), "Tangent at both ends.");
	assert.deepEqual(p.code(), ["G2 X30. Z-15. R5.", "G1 X50."]);
	p.send("incremental", { value: true });
	assert.deepEqual(p.code(), ["G2 U10. W-5. R5.", "G1 U20."]);
	const [arc] = getMoves(p.written(), 5);
	assert.deepEqual([arc.end.x, arc.end.z, arc.warnings], [30, -15, []]);
	p.send("reset");
	p.type("radius", "6");
	assert.equal(p.code()[0], "G2 X30. Z-15.916 R6.");
	assert.deepEqual(getMoves(p.written(), 5)[0].warnings, []);
	const incremental = p.at(8);
	assert.equal(incremental.incremental, true);
	p.send("incremental", { value: false });
	assert.deepEqual(p.code(), ["G3 X60. Z-35. I0. K-5. (INC)", "G1 Z-45."]);
});

test("U and W beside X and Z on a lathe are travels from where the arc puts the tool", () => {
	setMode("latheDiameter");
	const at = (arc, line) => {
		const p = open(`#1=30.\n#2=20.\nG18 G97 S1000 M3\nG0 X#2 Z2.\nG1 Z-10. F0.2\n${arc}\n${line}\nG0 X100.\nM30`);
		p.at(6);
		return p;
	};
	const getEnds = p => getMoves(p.written()).filter(move => [6, 7].includes(move.lineNumber)).map(({ end }) => [end.x, end.z]);
	const p = at("G2 X#1 Z-15. R5.", "G1 U20. W-10.");
	p.type("radius", "6");
	assert.deepEqual(getEnds(p), [[30, -15], [50, -25]]);
	assert.equal(p.code()[1], "G1 X[20.+#1] Z-25.");
	const q = at("G2 U10. Z-15. R5.", "G1 W-10.");
	assert.equal(getField(q.view(), "endV").value, "30");
	q.type("radius", "6");
	assert.deepEqual(getEnds(q), [[30, -15], [30, -25]]);
	const r = at("G2 U10. W-5. R5.", "G1 X50. Z-20.");
	r.type("radius", "6");
	assert.deepEqual([r.code(), getEnds(r)[1]], [["G2 U10. W-5.916 R6."], [50, -20]]);
});

test("G90 or G91 on an arc's own line counts on a lathe too", () => {
	setMode("latheDiameter");
	const at = (before, arc) => {
		const p = open(`G18 G97 S1000 M3\nG0 X20. Z2.\nG1 Z-10. F0.2${before}\n${arc}\nG90 G0 X60.\nM30`);
		p.at(4 + (before ? 1 : 0));
		return p;
	};
	const p = at("", "G91 G2 X10. Z-5. R5.");
	assert.deepEqual([p.view().incremental, getField(p.view(), "endV").text, p.code()], [true, "10.", ["G91 G2 X10. Z-5. R5."]]);
	p.type("radius", "8");
	assert.deepEqual(p.code(), ["G91 G2 X10. Z-7.416 R8."]);
	assert.equal(getMoves(p.written(), 4)[0].end.x, 30);
	assert.deepEqual([at("\nG91", "G90 G2 X30. Z-15. R5.").view().incremental, at("\nG91", "G90 G2 U10. W-5. R5.").view().incremental], [false, true]);
});

test("on a lathe a macro end follows as a diameter", () => {
	setMode("latheDiameter");
	const p = open(LATHE.replace("O2", "O2\n#500=30."));
	p.at(6);
	p.send("option", { name: "useRadius", value: false });
	p.type("endV", "#500");
	assert.deepEqual(p.code()[0], "G2 X#500 Z-15. I[-10.+#500/2.] K0.".replace("I[-10.+#500/2.] K0.", p.code()[0].match(/I.*/)[0]));
	for (const diameter of [30, 34]) {
		const [arc] = getMoves(p.written().replace("#500=30.", `#500=${diameter}.`), 6);
		assert.equal(arc.end.x, diameter);
		assert.deepEqual(arc.warnings, []);
	}
});

test("a helix going in along X ramps by its real depth, and is drawn at its programmed one", () => {
	const at = diameter => {
		setMode(diameter ? "latheDiameter" : "latheRadius");
		const p = open("G19 G97 S1000 M3\nG0 X60. Y0. Z-20.\nG1 X52. F0.1\n\nG0 X100.\nM30");
		p.at(4);
		p.send("shape", { value: "helix" });
		p.type("top", "50");
		p.type("bottom", "30");
		return p;
	};
	for (const diameter of [true, false]) {
		const p = at(diameter);
		assert.equal(getField(p.view(), "ramp").text, diameter ? "1.01" : "2.03");
		const model = p.type("ramp", "2");
		assert.equal(getField(model, "turns").text, diameter ? "6" : "11");
		const heights = model.moves.filter(move => move.part === "turns").flatMap(move => move.points.map(point => point[2]));
		assert.deepEqual([model.drawing.topShown, Math.max(...heights), Math.min(...heights)], [50, 50, 30]);
	}
});

// ---- Where Coil doesn't write

// ---- What is around it

// Every move after the written code, as the whole program runs.
function getMovesAfter(source, from) {
	return getMoves(source).filter(move => move.lineNumber >= from).map(move => [move.motionCode, ...["x", "y", "z"].filter(axis => Math.abs(move.end[axis] - move.start[axis]) > 1e-6).map(axis => axis + move.end[axis].toFixed(3))].join(" "));
}
const getRates = (source, from) => getMoves(source).filter(move => move.lineNumber >= from && move.motionCode && Number.isFinite(move.timeSeconds)).map(move => (move.distance / move.timeSeconds * 60).toFixed(1));

test("what comes after a block keeps its G code, feed, plane and mode", () => {
	const heads = ["G1 X10. F100.", "G0 X10.", "G1 X10. F#504", "G91 G1 X10. F100.", "G1 X10. F100.\nG18"];
	for (const head of heads) for (const shape of ["circle", "helix", "spiral"]) for (const change of [[], ["arcIn"], ["incremental"], ["xz"]]) {
		const source = `G90 G17 G94\n#504=100.\nG0 X0. Y0. Z5. S500 M3\n${head}\nX20.\nY5.\nG1 X30.\nG0 Z50.\nM30`;
		const line = 3 + head.split("\n").length;
		const p = open(source);
		p.at(line);
		p.send("shape", { value: shape });
		p.type("bottom", "-4");
		if (change[0] === "arcIn") p.send("option", { name: "arcIn", value: false });
		else if (change[0] === "incremental") p.send("incremental", { value: !head.startsWith("G91") });
		else if (change[0]) p.send("plane", { value: change[0] });
		const where = `${head} ${shape} ${change}\n${p.code().join("\n")}`;
		const written = p.written();
		const after = line + 1 + p.code().length;
		const codes = text => text.map(move => move.split(" ")[0]);
		assert.deepEqual(codes(getMovesAfter(written, after)), codes(getMovesAfter(source, line + 1)), where);
		assert.deepEqual(getRates(written, after).slice(1), getRates(source, line + 1).slice(1), where);
		assert.equal(p.view().canApply, true, where);
	}
});

test("an arc puts G1 back only where the next line goes without it", () => {
	const at = (next, line = 3) => {
		const p = open(`G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X10. F100.\n${next}\nM30`);
		p.at(line);
		p.send("shape", { value: "arc" });
		return p;
	};
	assert.deepEqual(at("X20.\nY30.").code(), ["G3 X20. Y10. I0. J10.", "G1"]);
	assert.deepEqual(at("G1 X20.").code(), ["G3 X20. Y10. I0. J10."]);
	assert.deepEqual(at("(A)\nN10 M8\nG0 X20.").code(), ["G3 X20. Y10. I0. J10."]);
	assert.deepEqual(at("GOTO 10\nN10 X20.").code(), ["G3 X20. Y10. I0. J10.", "G1"], "where it can't be told");
	assert.deepEqual(at("").code(), ["G3 X20. Y10. I0. J10."]);
	const p = open("G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X10. F100.\nG0 Y5.\nX50.\nM30");
	p.at(4);
	p.send("shape", { value: "arc" });
	p.send("line", { value: true });
	assert.equal(p.code().at(-1), "G0", "a rapid stays a rapid after the line out");
	// Arcs going on without a G code can't be put back.
	const q = open("G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X10. F100.\nG2 X20. Y10. R10.\nX30. Y0. R10.\nM30");
	q.at(4);
	const model = q.send("shape", { value: "helix" });
	q.at(4);
	q.send("turn", { value: 1 });
	assert.ok(model);
	assert.match(getNotes(q.view()), /Line 5 has no G code of its own, so it would become a G3/);
	assert.equal(q.view().canApply, false);
});

test("an arc that no longer fits, or a program that shifts, is mentioned", () => {
	const p = open("G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG1 X10. F100.\nG3 X20. Y10. I0. J10.\nG2 X30. Y20. I10. J0.\nG1 X50.\nM30");
	assert.doesNotMatch(getNotes(p.at(4)), /fits/);
	p.type("radius", "8");
	assert.match(getNotes(p.view()), /The arc on line 5 starts where this ends, and no longer fits\./);
	assert.equal(p.view().canApply, true, "the next arc is put right by going to it");
	p.send("reset");
	assert.doesNotMatch(getNotes(p.view()), /fits/);
	const q = open("G90 G17 G94\nG0 X0. Y0. Z0. S500 M3\nG91\nG1 X10. F100.\nG3 X10. Y10. J10.\nG0 Z5.\nG1 X5.\nM30");
	q.at(5);
	q.type("endU", "8");
	assert.match(getNotes(q.view()), /From line 7 on, the program would be somewhere else/);
});

test("a line after an arc that changes to G90 or G91 and holds an axis says that it would cut elsewhere", () => {
	const p = open("G90 G17 G94\nG0 X53.8 Y19.5 Z0. S500 M3\nG1 Y-0.5 F300.\nG91\nG2 X-5. Y-5. R5.\nG90 G1 Y-20.\nX53.6\nM30");
	assert.doesNotMatch(getNotes(p.at(5)), /would cut at/);
	p.type("endU", "-7.");
	assert.match(getNotes(p.view()), /Line 6 would cut at X46\.8 and not at X48\.8 as it does now\./);
	assert.equal(p.view().canApply, true);
	// In the arc's own mode it is the line out, and keeps its place.
	const q = open("G90 G17 G94\nG0 X53.8 Y19.5 Z0. S500 M3\nG1 Y-0.5 F300.\nG2 X48.8 Y-5.5 R5.\nG1 Y-20.\nX53.6\nM30");
	q.at(4);
	q.type("endU", "46.8");
	assert.doesNotMatch(getNotes(q.view()), /would cut at/);
	assert.match(q.code().join("\n"), /X48\.8 Y-20\./);
});

test("inside a drilling cycle nothing is written", () => {
	const source = "G90 G17 G94\nG0 X0. Y0. Z5. S500 M3\nG81 X10. Y0. Z-5. R2. F100.\nX20.\nX30.\nG80\nG0 Z50.\nM30";
	for (const shape of ["circle", "helix", "spiral", "arc"]) {
		const p = open(source);
		p.at(4);
		const model = p.send("shape", { value: shape });
		assert.match(getNotes(model), /G81 is on here, and this would end it/, shape);
		assert.equal(model.canApply, false, shape);
		p.at(6);
		assert.doesNotMatch(getNotes(p.view()), /G81/, shape);
	}
});

test("a rapid across at depth is mentioned, going in and coming out", () => {
	const at = (head, line, next = "G0 Z50.") => {
		const p = open(`G90 G17 G94\n${head}\n${next}\nM30`);
		p.at(line);
		p.send("shape", { value: "helix" });
		return p;
	};
	const deep = at("G0 X0. Y0. Z5. S500 M3\nG1 Z-6. F100.", 3);
	assert.doesNotMatch(getNotes(deep.view()), /rapid/, "already at the centre");
	deep.type("centreV", "10");
	assert.match(getNotes(deep.view()), /The rapid to the centre is at Z-6\., below the top\. Retract first\./);
	deep.send("incremental", { value: true });
	assert.match(getNotes(deep.view()), /below the top/);
	deep.send("incremental", { value: false });
	deep.type("top", "-6");
	assert.doesNotMatch(getNotes(deep.view()), /rapid/);
	deep.send("shape", { value: "circle" });
	assert.match(getNotes(deep.view()), /The rapid to the centre is at Z-6\., below Z0\./);
	const high = at("G0 X0. Y0. Z5. S500 M3", 2);
	high.type("centreV", "10");
	assert.doesNotMatch(getNotes(high.view()), /rapid/);
	assert.match(getNotes(at("G0 X0. Y0. Z5. S500 M3", 2, "G0 X50. Z50.").view()), /Line 3 rapids sideways from the bottom\. Retract in Z before it\./);
	assert.match(getNotes(at("G0 X0. Y0. Z5. S500 M3", 2, "X50.").view()), /Line 3 rapids sideways/);
	assert.match(getNotes(at("G0 X0. Y0. Z5. S500 M3\nG1 Z-1. F100.", 3, "X50.").view()), /Line 4 would cut at Z-10\. and not at Z-1\. as it does now/);
	assert.doesNotMatch(getNotes(at("G0 X0. Y0. Z5. S500 M3\nG1 Z-1. F100.", 3, "G1 X50. Z-1.").view()), /would cut/);
	const unknown = at("M8", 2);
	unknown.type("centreU", "10");
	assert.match(getNotes(unknown.view()), /Z isn't known here/);
});

test("the start is read in the active work frame, also after a retract or a new work offset", () => {
	const centre = (retract, change) => {
		const source = `G90 G17 G94\nG54 G0 X50. Y20.\nG1 Z-5. F300.\n${retract}\n\nG0 X0. Y0.\nM30`;
		const program = open(source, "mill.nc", change);
		const { fields } = program.at(source.split("\n").length - 2);
		return ["centreU", "centreV"].map(name => fields.find(field => field.name === name).text);
	};
	const offsets = { workOffsets: { G54: { x: -300, y: -200, z: -400 }, G55: { x: -100, y: -200, z: -400 } } };
	for (const retract of ["G0 Z5.", "G53 G0 Z0.", "G91 G28 Z0.\nG90"]) assert.deepEqual(centre(retract, offsets), ["50.", "20."], retract);
	assert.deepEqual(centre("G53 G0 Z0."), ["50.", "20."], "X and Y are still where G54 put them");
	assert.deepEqual(centre("G55", offsets), ["-150.", "20."]);
	// Not known in the new frame: as at the top of a program.
	for (const retract of ["G55", "G91 G28 X0. Y0.\nG90", "G54.1 P1"]) assert.deepEqual(centre(retract), ["0.", "0."], retract);
});

test("compensation and turned coordinates are mentioned", () => {
	const at = (head, shape) => {
		const p = open(`G90 G17 G94\nG0 X0. Y0. Z5. S500 M3\n${head}\nG1 X10. F100.\n\nG0 Z50.\nM30`);
		p.at(4 + head.split("\n").length);
		return p.send("shape", { value: shape });
	};
	for (const word of ["G41", "G42"]) for (const shape of ["circle", "helix", "spiral"]) {
		const model = at(`${word} D1`, shape);
		assert.match(getNotes(model), new RegExp(`${word} is on here\\. Coil writes the path of the tool's centre`));
		assert.equal(model.canApply, false);
	}
	assert.equal(at("G41 D1\nG40", "helix").canApply, true);
	assert.equal(at("G41 D1", "arc").canApply, true, "a contour is what compensation is for");
	assert.match(getNotes(at("G68 X0. Y0. R30.", "helix")), /G68 is on here/);
	assert.match(at("G16", "helix").unavailable, /G16/);
});

test("numbers that make no sense aren't written", () => {
	const refused = [["tool", "-5"], ["tool", "#502-20."], ["feed", "0"], ["feed", "-100"], ["feed", "#502-12."], ["hole", "-30"], ["hole", "0"], ["turns", "0"], ["turns", "-2"], ["turns", "2.5"], ["ramp", "0"], ["ramp", "-3"], ["ramp", "95"], ["radius", "0"], ["radius", "-4"], ["pitch", "0"], ["bottom", "0"],
		["loop", "#0"], ["loop", "#3000"], ["loop", "#5001"], ["loop", "#NOSUCH"], ["loop", "#100+1."]];
	for (const [name, text] of refused) {
		const p = open(MILL);
		p.at(17);
		p.send("shape", { value: "helix" });
		const model = p.type(name, text);
		assert.equal(model.canApply, false, `${name} ${text}`);
		assert.ok(model.notes.some(note => note.kind === "error"), `${name} ${text}`);
	}
	const p = open(MILL);
	p.at(17);
	p.send("shape", { value: "helix" });
	p.type("pitch", "#503");
	assert.match(getNotes(p.type("loop", "#503")), /Loop can't use #503: Per turn does\./);
	for (const [name, texts] of Object.entries({ radius: ["0", "-5", "abc", ""], sweep: ["0", "-90", "360", "400"], outLength: ["0", "-5"], endU: ["", "#999", "1e9"] })) for (const text of texts) {
		const q = open(MILL);
		q.at(12);
		q.send("focus", { name });
		const model = q.send("input", { name, text });
		assert.equal(model.canApply, false, `${name} ${text}`);
		q.send("blur", { name });
		assert.deepEqual(q.code(), ["N5 G2 X-20. Y20. I10. J0. F500. (CORNER)", "G1 X30. M9"], `${name} ${text} is let go of`);
	}
});

test("nothing is written after the end of the program", () => {
	const source = "O1\nG90 G17 G94\nG0 X0. Y0. Z5. S500 M3\nG1 Z0. F100.\nN90 M30\n\nO2\nG0 X0.\nM99\n%";
	for (const [line, isPast] of [[4, false], [5, true], [6, true], [7, false], [8, false], [9, true], [10, true]]) for (const shape of ["helix", "arc"]) {
		const p = open(source);
		p.at(line);
		const model = p.send("shape", { value: shape });
		assert.equal(/The program has ended here/.test(getNotes(model)), isPast, `${line} ${shape}`);
		if (isPast) assert.equal(model.canApply, false);
	}
});

test("blocks end in ; where the machine or the program wants it, and read back", () => {
	const lines = "G90 G17 G94;\nG0 X0. Y0. Z5. S500 M3;\nG1 Z0. F100.;\nG3 X10. Y10. J10.;\nX20.;\nM30;";
	const write = (source, shape, line = 3) => {
		const p = open(source);
		p.at(line);
		p.send("shape", { value: shape });
		return p;
	};
	const p = write(lines, "helix");
	assert.ok(p.code().slice(1, -1).every(line => line.endsWith(";") && !line.endsWith(";;")), p.code().join("\n"));
	assert.equal(p.code()[0].slice(0, 12), "(KAIJU HELIX");
	const arc = write(lines, "arc");
	arc.send("line", { value: true });
	assert.ok(arc.code().every(line => line.endsWith(";")));
	const there = open(lines);
	there.at(4);
	there.type("radius", "8");
	assert.match(there.code()[0], /^G3 X\S+ Y\S+ I\S+ J\S+;$/);
	const plain = write(lines.replaceAll(";", ""), "helix");
	assert.ok(plain.code().every(line => !line.includes(";")));
	configurationValues.set("kaijuNC.format.autoSemicolon", true);
	const required = write(lines.replaceAll(";", ""), "helix");
	assert.ok(required.code().every(line => line.includes(";")), required.code().join("\n"));
	const again = open(required.written());
	const model = again.at(8);
	assert.equal(again.session.program.kind, "block");
	assert.doesNotMatch(getNotes(model), /no longer matches/);
	configurationValues.delete("kaijuNC.format.autoSemicolon");
});

test("what is run stays in the program's plane, and other lines' problems aren't Coil's", () => {
	setMode("latheDiameter");
	const p = open("G17 G98 M3 S500\nG0 X0. Y0. Z5.\nG1 Z-1. F100.\nIF [#1 EQ 1] THEN\n#2=1\n\nELSE\n#2=2\nENDIF\nM30");
	p.at(3);
	assert.doesNotMatch(getNotes(p.send("shape", { value: "helix" })), /Illegal|ELSE/);
	assert.equal(p.view().canApply, true);
	p.at(6);
	assert.doesNotMatch(getNotes(p.view()), /Illegal|ELSE/);
});

test("feed per revolution is taken from the program, reduced at the wall and put back", () => {
	for (const [units, feed, wall] of [["G21", "0.15", "0.09"], ["G21", "0.1", "0.06"], ["G21", "0.08", "0.048"], ["G20", "0.004", "0.0024"], ["G20", "0.00015", "0.00009"]]) {
		const p = open(`G90 G17 ${units} G95\nG0 X0. Y0. Z5. S500 M3\nG1 Z1. F${feed}\nG1 X1.\n\nG1 X2.\nG0 Z5.\nM30`);
		p.at(5);
		p.send("shape", { value: "helix" });
		for (const [name, text] of [["hole", "1.25"], ["tool", ".5"], ["pitch", "0.1"], ["bottom", "-0.5"]]) p.type(name, text);
		assert.equal(getField(p.view(), "feed").text, feed);
		const feeds = p.code().slice(1).join(" ").match(/F[^ ]+/g);
		assert.deepEqual(feeds, [`F${feed}`, `F${wall}`, `F${feed}`], p.code().join("\n"));
		assert.equal(p.view().canApply, true, getNotes(p.view()));
		assert.doesNotMatch(getNotes(p.view()), /feed/i);
		assert.equal(getRates(p.written(), p.code().length + 5)[0], getRates(p.document.getText(), 5)[0]);
	}
});

test("a feed that would be written as 0 is refused", () => {
	for (const shape of ["circle", "helix", "spiral"]) {
		const p = open("G90 G17 G95\nG0 X0. Y0. Z5. S500 M3\nG1 Z1. F0.1\n\nG0 Z5.\nM30");
		p.at(4);
		p.send("shape", { value: shape });
		p.send("focus", { name: "feed" });
		p.send("input", { name: "feed", text: "0.0000004" });
		assert.match(getNotes(p.view()), /The feed is too small: it would be written as F0\./, shape);
		assert.equal(p.view().canApply, false);
		p.send("blur", { name: "feed" });
		assert.equal(p.view().canApply, false);
		for (const feed of ["0.08", "0.0005", "0.000015"]) {
			p.type("feed", feed);
			assert.ok(p.code().some(line => line.endsWith(` F${feed}`)), "written as typed");
			assert.equal(p.view().canApply, true, getNotes(p.view()));
		}
		if (shape === "spiral") continue;
		// Only the one worked out from it.
		p.type("feed", "0.000001");
		p.type("tool", "29.");
		assert.match(getNotes(p.view()), /would be written as F0\./, shape);
		assert.equal(p.view().canApply, false);
		p.send("option", { name: "feedAtWall", value: false });
		assert.equal(p.view().canApply, true, getNotes(p.view()));
	}
});

test("a feed per revolution isn't guessed", () => {
	setMode("latheDiameter");
	const p = open("G18 G97 S1000 M3\nG0 X20. Z2.\n\nM30");
	p.at(3);
	const model = p.send("shape", { value: "helix" });
	assert.equal(getField(model, "feed").text, "");
	assert.equal(model.canApply, false);
});

test("what Coil can't write is left alone, and says why", () => {
	const at = (source, line, change) => {
		const p = open(source.replaceAll("|", "\n"), undefined, change);
		return [p, p.at(line)];
	};
	const start = "G90 G17 G94|G0 X0. Y0. Z0. S500 M3|G1 X10. F100.|";
	assert.match(getNotes(at(`${start}G3 I-10. J0.|M30`, 4)[1]), /A full circle has no other end to change/);
	const { profile } = compileMachineCodes("fanucIso", { mill: { [G_CODE_OPERATIONS.ARC_CENTER_ABSOLUTE]: { code: 90.1 } } }, "Mine");
	assert.match(at(`${start}G90.1|G3 X0. Y10. I0. J0.|M30`, 5, { gCodeDialectId: profile.id })[1].unavailable, /absolute centres here/);
	const [p] = at(`${start}G93|G1 X20. F2.|M30`, 5);
	const model = p.send("shape", { value: "helix" });
	assert.match(getNotes(model), /F is inverse time here: every move needs its own/);
	assert.equal(model.canApply, false);
	assert.equal(p.send("shape", { value: "arc" }).canApply, false);
	const [q] = at(`${start}G93|G2 X20. Y-10. R10. F2.|M30`, 5);
	assert.match(getNotes(q.type("radius", "12")), /check it for the new length/);
	setMode("latheDiameter");
	assert.match(at("G98 S1000 M3|G0 X40. Z0. C0.|G18|G7.1 C20.|F100.|G1 C20.|M30", 6)[1].unavailable, /cylindrical/);
});

test("only the words of the shape are written again", () => {
	const write = (text, values) => replaceWords(text, parseWords(text.replace(/\(.*\)/, comment => " ".repeat(comment.length))), { letters: ["X", "Y", "I", "J", "R"], codes: [2, 3], newWords: ["X1.", "Y2.", "R3."], ...values });
	assert.equal(write("N10 G2 X5. Y5. Z-1. I5. J0. F100. M8 (X9.)"), "N10 G2 X1. Y2. R3. Z-1. F100. M8 (X9.)");
	assert.equal(write("N10 G2 X5. Y5. R5. F100.", { code: "G3" }), "N10 G3 X1. Y2. R3. F100.");
	assert.equal(write("X5. Y5. R5. G2 F100.", { code: "G3" }), "G3 X1. Y2. R3. F100.");
	assert.equal(write("N10 G2 X5. Y5. R5.", { modes: ["G91"] }), "N10 G91 G2 X1. Y2. R3.");
	assert.equal(write("N10G2X5.Y5.R5.F100.", { modes: ["G91"] }), "N10G91G2X1.Y2.R3.F100.");
	assert.equal(write("N10 G91 G2 X5. Y5. R5.", { modes: ["G90"], dropCodes: [90, 91] }), "N10 G90 G2 X1. Y2. R3.");
	assert.equal(write("N10 M8", { addCode: "G2" }), "N10 M8 G2 X1. Y2. R3.");
});

// ---- The view

function openView() {
	let provider;
	const { registerWebviewViewProvider } = vscode.window;
	vscode.window.registerWebviewViewProvider = (id, value) => { provider = value; return { dispose() {} }; };
	const { commands } = host.registered;
	commands.delete("kaijuNC.coil");
	const context = { subscriptions: [] };
	registerKaijuCoil(context);
	vscode.window.registerWebviewViewProvider = registerWebviewViewProvider;
	const posted = [];
	let receive;
	const view = {
		visible: true, description: "", onDidChangeVisibility() {}, onDidDispose() {},
		webview: { postMessage: message => posted.push(message), onDidReceiveMessage: handler => { receive = handler; } }
	};
	provider.resolveWebviewView(view);
	return { provider, posted, view, send: message => receive(message), last: () => posted.length ? posted[posted.length - 1].model : undefined };
}

test("the view follows the caret, holds a change on its line, and replaces it in one edit", async () => {
	const edits = [];
	vscode.EndOfLine = { LF: 1, CRLF: 2 };
	vscode.WorkspaceEdit = class { constructor() { this.items = []; } replace(uri, range, text) { this.items.push({ range, text }); } insert(uri, position, text) { this.items.push({ position, text }); } };
	vscode.workspace.applyEdit = async edit => { edits.push(edit.items); return true; };
	const panel = openView();
	const document = host.makeTextDocument(MILL, "panel.nc");
	document.isClosed = false;
	await host.showEditor(document, 11);
	await host.waitFor(() => panel.last() && panel.last().shape === "arc", "the arc is shown");
	assert.equal(panel.view.description, "lines 12 and 13");
	panel.send({ type: "focus", name: "radius" });
	panel.send({ type: "input", name: "radius", text: "14." });
	assert.equal(panel.last().touched, true);
	await host.showEditor(document, 3);
	panel.posted.length = 0;
	await host.waitFor(() => panel.posted.length, "a refresh");
	assert.deepEqual([panel.last().shape, panel.last().lines[0].text], ["arc", "N5 G2 X-25.798 Y20. I14. J0. F500. (CORNER)"], "the change waits on its line");
	assert.deepEqual([...host.decorations.values()].find(item => item.type.options.isWholeLine && item.type.options.borderWidth === "0 0 0 2px").ranges.map(range => range.start.line), [11, 12]);
	await panel.send({ type: "apply" });
	await host.waitFor(() => edits.length, "the edit");
	assert.deepEqual(edits[0].map(item => [item.range.start.line, item.text]), [[11, "N5 G2 X-25.798 Y20. I14. J0. F500. (CORNER)"], [12, "G1 X30. M9"]]);
	panel.send({ type: "reset" });
	assert.equal(panel.last().touched, false);
	await panel.send({ type: "apply" });
	assert.equal(edits.length, 1, "nothing to write, so nothing is written");
	panel.send({ type: "nonsense" });
	panel.send(undefined);
	panel.provider.dispose();
});

test("a new shape picked on an arc's line stays until the caret leaves it", async () => {
	const panel = openView();
	const document = host.makeTextDocument(MILL, "on-arc.nc");
	await host.showEditor(document, 11);
	await host.waitFor(() => panel.last() && panel.last().shape === "arc", "the arc");
	panel.send({ type: "shape", value: "helix" });
	panel.posted.length = 0;
	await host.showEditor(document, 11);
	await host.waitFor(() => panel.posted.length, "a refresh");
	assert.equal(panel.last().shape, "helix");
	await host.showEditor(document, 12);
	await host.showEditor(document, 11);
	panel.posted.length = 0;
	await host.waitFor(() => panel.posted.length, "a refresh");
	assert.equal(panel.last().shape, "helix", "the caret never stopped elsewhere");
	panel.provider.dispose();
});

test("another language shows what was there, and a program that closes is let go of", async () => {
	const panel = openView();
	const document = host.makeTextDocument(MILL, "closing.nc");
	await host.showEditor(document, 11);
	await host.waitFor(() => panel.last() && panel.last().shape === "arc", "the arc");
	document.isClosed = true;
	vscode.window.activeTextEditor = undefined;
	await host.fire("closeDocument", document);
	panel.posted.length = 0;
	await host.waitFor(() => panel.posted.length, "a message");
	assert.match(panel.last().unavailable, /Open a G-code program/);
	panel.provider.dispose();
});

test("the page's script compiles and carries its nonce", () => {
	const html = renderCoilHtml();
	const nonce = html.match(/script-src 'nonce-([A-Za-z0-9_-]+)'/)[1];
	const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
	assert.equal(scripts.length, 1);
	assert.ok(scripts[0][1].includes(`nonce="${nonce}"`));
	new vm.Script(scripts[0][2]);
	assert.doesNotMatch(html, /smooth/i);
});
