// Features that read the same program must tell the same story: Alert's arc
// errors and Vision's arc warnings, the Sense bottom bar and Vision's rows, and
// Vision's "not simulated" markers and Chronoblade's unknown time. Each pair
// is compared on the examples plus programs written to hit the edge cases.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const motion = require("../src/MetaMotionEngine");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");

const stored = new Map();
machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback, update: async (key, value) => stored.set(key, value) } });

const examples = fs.readdirSync(path.join(__dirname, "..", "examples")).filter(name => name.endsWith(".nc"))
	.map(name => ({ name, text: fs.readFileSync(path.join(__dirname, "..", "examples", name), "utf8"), mode: /^0[125]/.test(name) ? "latheDiameter" : "mill" }));

const ARCS = ["R5.", "R5.0004", "R4.9996", "R4.99", "R4.", "I5. J0", "I5.0005 J0", "I5.01 J0", "I4. J0", "", "R5. I5.", "I6. J1.", "R-5."];
const arcPrograms = [
	...ARCS.map(arc => ({ name: `G17 arc ${arc || "(no centre)"}`, text: `G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 ${arc} F100.\nM30`, mode: "mill" })),
	...ARCS.map(arc => ({ name: `G18 arc ${arc || "(no centre)"}`, text: `G18 G90 G94\nG0 X0 Y0 Z0\nG3 X10. Z0 ${arc.replace("J", "K")} F100.\nM30`, mode: "mill" })),
	{ name: "incremental arcs", text: "G17 G91 G94\nG0 X0 Y0\nG2 X10. Y0 R5. F100.\nG2 X10. Y0 R4.\nG3 X-10. Y0 I-5. J0\nM30", mode: "mill" },
	{ name: "lathe arcs", text: "G18 G99\nG0 X0 Z0\nG3 X20. Z-10. R10. F0.2\nG2 X40. Z-20. R2.\nM30", mode: "latheDiameter" },
	{ name: "arc after G28", text: "G17 G90 G94\nG0 X5. Y5. Z0\nG91 G28 X0. Y0.\nG90 G2 X10. Y0 R4. F100.\nM30", mode: "mill" }
];

async function documentFor({ name, text, mode }) {
	const document = makeDocument(text, { uri: `consistency-${name}.nc` });
	await machine.setMachineMode(document, mode);
	await machine.setGCodeDialect(document, "fanucIso");
	return document;
}

function alertLines(document, pattern) {
	let warnings = [];
	updateDiagnostics(document, { set(uri, value) { warnings = value; }, delete() {} });
	return [...new Set(warnings.filter(warning => pattern.test(warning.message)).map(warning => warning.range.start.line))].sort((a, b) => a - b);
}

// Known gap, awaiting a decision: Alert validates only blocks with their own
// G2/G3 word, so a modal arc continuation (X20. R4. after a G2 block) is
// flagged by Vision but not by Alert. Checking those in Alert would add an
// error to examples/03 line 33, whose reviewed contract expects no alerts.
// Until that's decided, the two must agree everywhere else.
const hasOwnArcWord = line => /(^|[^A-Z])G0*[23](?![\d.])/i.test(line.replace(/\([^)]*\)/g, ""));

test("Alert's illegal-arc errors and Vision's arc warnings name the same lines", async () => {
	const modalOnly = [];
	for (const program of [...examples, ...arcPrograms, { name: "modal arc continuation", text: "G17 G90 G94\nG0 X0 Y0 Z0\nG2 X10. Y0 R5. F100.\nX20. Y0 R4.\nM30", mode: "mill" }]) {
		const document = await documentFor(program);
		const fromAlert = alertLines(document, /^Illegal arc:/);
		const rows = motion.analyzeVisionRange(document, undefined, getVisionOptions(document)).rows;
		const fromVision = [...new Set(rows.filter(row => row.type === "motion" && (row.warnings || []).some(text => /^Illegal arc:|can't be drawn as programmed/.test(text)))
			.map(row => row.lineNumber - 1))].sort((a, b) => a - b);
		const sourceLines = program.text.split(/\r?\n/);
		const visionOnly = fromVision.filter(line => !fromAlert.includes(line));
		assert.deepEqual(fromAlert.filter(line => !fromVision.includes(line)), [], `${program.name}: every Alert arc error is also flagged in Vision`);
		assert.deepEqual(visionOnly.filter(line => hasOwnArcWord(sourceLines[line])), [], `${program.name}: blocks with their own G2/G3 agree`);
		modalOnly.push(...visionOnly.map(line => `${program.name}:${line + 1}`));
	}
	assert.deepEqual(modalOnly, ["03-syntax-gallery.nc:33", "modal arc continuation:4"], "the known modal-continuation gap, and nothing else");
});

test("the Sense bottom bar and Vision agree on the motion code and work frame of every move", async () => {
	const snippets = [
		{ name: "frames and planes", text: "G17 G90 G94 G54\nG0 X0 Y0 Z0\nG55 G1 X10. F100.\nG91 G2 X10. Y0 R5.\nG90 G18 G0 X0\nG56 X1. Z1.\nM30", mode: "mill" },
		{ name: "modal motion", text: "G90 G0 X0 Y0 Z0\nG1 X1. F100.\nX2.\nG0 Y1.\nY2.\nG3 X0 Y0 R1.\nM30", mode: "mill" }
	];
	for (const program of [...examples, ...snippets]) {
		const document = await documentFor(program);
		const options = getVisionOptions(document);
		const rows = motion.analyzeVisionRange(document, undefined, options).rows
			.filter(row => row.type === "motion" && !row.cycleId && !/^G28/.test(row.instruction));
		assert.ok(rows.length > 0, program.name);
		for (const row of rows) {
			const status = motion.getModalStateAtLine(document, row.lineNumber - 1, options);
			// The bottom bar lists only programmed groups; an unprogrammed frame is G54.
			const frame = status.modalGroups.find(group => group.key === "coordinateSystem");
			assert.equal(status.motionCode, row.motionCode, `${program.name}, line ${row.lineNumber}: motion code`);
			assert.equal(frame ? frame.code : "G54", row.coordinateSystem, `${program.name}, line ${row.lineNumber}: work frame`);
		}
	}
});

test("every cycle or call Vision marks as not simulated is unknown time in Chronoblade", async () => {
	const programs = [
		...examples,
		{ name: "lathe cycles and calls", text: "G18 G99\nG0 X50. Z2.\nM98 P1000\nG65 P9000 A1.\nG71 U2. R0.5\nG71 P10 Q20 U0.4 W0.1 F0.25\nN10 G1 X20. F0.1\nN20 X50.\nG70 P10 Q20\nG76 P010060 Q100 R0.05\nG76 X18.16 Z-20. P920 Q300 F1.5\nM30", mode: "latheDiameter" },
		{ name: "mill depth markers and calls", text: "G17 G90 G94\nG0 X0 Y0 Z10.\nG98 G87 X20. Y0 Z-5. R-25. Q2. P1000 F80.\nG80\nM98 P2000\nG65 P9010 A1. B2.\nM30", mode: "mill" }
	];
	for (const program of programs) {
		const document = await documentFor(program);
		const vision = motion.analyzeVisionRange(document, undefined, getVisionOptions(document)).rows;
		const chronoblade = motion.analyzeChronobladeRange(document, undefined, getChronobladeOptions(document)).rows;
		const unknownLines = new Set(chronoblade.filter(row => !Number.isFinite(row.timeSeconds)).map(row => row.lineNumber));
		const notSimulated = vision.filter(row => row.notSimulated && /cycle|call/.test((row.warnings || []).join(" ")))
			.concat(vision.filter(row => row.type === "cycle" && /Depth marker only/.test((row.warnings || []).join(" "))));
		for (const row of notSimulated) assert.ok(unknownLines.has(row.lineNumber), `${program.name}, line ${row.lineNumber} (${row.instruction}) has unknown time`);
		if (program.name !== "lathe cycles and calls" && program.name !== "mill depth markers and calls") continue;
		assert.ok(notSimulated.length >= 3, `${program.name} exercises the check`);
	}
});
