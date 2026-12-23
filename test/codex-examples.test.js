// Every canned-cycle Codex page has an example, and the example behaves the way
// the page's support label says, so the documentation can't drift away from
// what Vision and Chronoblade actually do.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeDocument } = require("./helpers");
const motion = require("../src/MetaMotionEngine");
const { CANNED_CYCLES } = require("../src/MetaCannedCycles");
const { getCycleCodexPage } = require("../src/kaijuCodex");
const { compileMachineCodes } = require("../src/MetaGCodeDialect");
const { getMachinePresets } = require("../src/MetaMachinePresets");
require("../src/MetaCycleMacro");

const OPTIONS = {
	mill: { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", gCodeDialectId: "fanucIso", samples: 24, rapidRate: 10000 },
	lathe: { machineMode: "latheDiameter", xAxisMode: "diameter", defaultFeedMode: "perRev", gCodeDialectId: "fanucIso", samples: 24, rapidRate: 10000, rapidRates: { c: 36000 } }
};

// A cycle the built-in tables leave unbound: a preset that binds it.
function optionsFor(entry) {
	if (entry.shared !== false) return OPTIONS[entry.mode];
	const presets = getMachinePresets().filter(({ machine: { bindings } }) => bindings?.[entry.mode]?.[entry.id]);
	const preset = presets.find(({ machine: { bindings } }) => bindings[entry.mode][entry.id].code === entry.commonCode) || presets[0];
	// A cycle no preset has yet: a machine whose owner typed the page's code.
	const machine = preset?.machine || { gCodeDialectId: "fanucIso", bindings: { [entry.mode]: { [entry.id]: { code: entry.commonCode } } }, label: entry.label };
	return { ...OPTIONS[entry.mode], gCodeDialectId: compileMachineCodes(machine.gCodeDialectId, machine.bindings, machine.label).profile.id };
}

function pageOf(entry) {
	const text = fs.readFileSync(path.join(__dirname, "..", "codex", getCycleCodexPage(entry.id)), "utf8").replace(/\r\n/g, "\n");
	const support = text.match(/\*\*KAIJU support:\*\* (.+)$/m)[1].trim();
	const example = (text.match(/```gcode\n([\s\S]*?)```/) || [])[1];
	return { support, example };
}

// Lines (1-based, as rows report them) that run the cycle: the cycle block and
// each later block with a hole position, until G80.
function cycleLines(example, code) {
	const lines = example.trimEnd().split("\n");
	const start = lines.findIndex(line => new RegExp(`\\bG${code}\\b`).test(line));
	const result = [];
	for (let index = start; index >= 0 && index < lines.length; index++) {
		if (index > start && /\bG80\b/.test(lines[index])) break;
		if (index === start || /\b[XY]-?[\d.]/.test(lines[index])) result.push(index + 1);
	}
	return result;
}

test("every cycle's page shows its picture, from the page's own folder", () => {
	for (const entry of CANNED_CYCLES) {
		const file = path.join(__dirname, "..", "codex", getCycleCodexPage(entry.id));
		const [, image] = fs.readFileSync(file, "utf8").match(/^!\[[^\]]+\]\(([^/)]+\.svg)\)\r?$/m) || [];
		assert.ok(image, `${entry.label} has a picture`);
		assert.match(fs.readFileSync(path.join(path.dirname(file), image), "utf8"), /^<svg /, image);
	}
});

for (const entry of CANNED_CYCLES) {
	test(`${entry.label}: the Codex example behaves as "${pageOf(entry).support}"`, () => {
		const { support, example } = pageOf(entry);
		assert.equal(support, entry.support, "the page and the catalog agree on support");
		assert.ok(example, "the page has a gcode example");
		const document = makeDocument(example);
		const options = optionsFor(entry);
		const vision = motion.analyzeVisionRange(document, undefined, options).rows;
		const chronoblade = motion.analyzeChronobladeRange(document, undefined, options).summary;
		const lines = cycleLines(example, entry.commonCode);
		assert.ok(lines.length > 0, `the example uses G${entry.commonCode}`);

		if (entry.support === "Simulated (G17, G90)") {
			for (const line of lines) {
				const moves = vision.filter(row => row.type === "motion" && row.lineNumber === line && row.cycleId === entry.id);
				assert.ok(moves.some(row => row.instruction === "G1"), `line ${line} feeds into the hole`);
				assert.ok(moves.length >= 2, `line ${line} draws the cycle's moves`);
			}
			assert.equal(chronoblade.unknownTimeRows, 0, "every move of a simulated cycle is timed");
			assert.ok(chronoblade.cuttingTimeSeconds > 0);
			assert.ok(!vision.some(row => row.notSimulated || /Depth marker only/.test((row.warnings || []).join(" "))), "nothing is marked as not simulated");
		} else if (entry.support === "Simulated") {
			// Lathe: every block of the cycle moves, except a first line that only sets values.
			const source = example.trimEnd().split("\n");
			const drawn = new Set(vision.filter(row => row.type === "motion" && row.cycleId === entry.id).map(row => row.lineNumber));
			const own = source.flatMap((text, index) => new RegExp(`\\bG${String(entry.commonCode).replace(".", "\\.")}(?![.\\d])`).test(text) ? [index + 1] : []);
			assert.deepEqual(own.slice(entry.firstLine && own.length > 1 ? 1 : 0).filter(line => !drawn.has(line)), [], "every cycle block draws its moves");
			assert.ok(vision.some(row => row.cycleId === entry.id && row.instruction !== "G0"), "the cycle cuts");
			assert.equal(chronoblade.unknownTimeRows, 0, "every move of a simulated cycle is timed");
			assert.ok(!vision.some(row => row.notSimulated), "nothing is marked as not simulated");
			assert.deepEqual(vision.flatMap(row => row.warnings || []), [], "and nothing is warned about");
		} else if (entry.support === "Depth marker only") {
			assert.ok(vision.some(row => row.type === "cycle" && row.instruction === `G${entry.commonCode}` && /Depth marker only/.test(row.warnings.join(" "))), "a depth marker with its reason");
			assert.ok(chronoblade.unknownTimeRows >= 1, "the cycle's time is unknown, never guessed");
		} else if (entry.support === "Recognised") {
			// Only the blocks carrying the code run it, or for a cycle that stays on also
			// the positions after it.
			const source = example.trimEnd().split("\n");
			const own = text => new RegExp(`\\bG${entry.commonCode}\\b`).test(text);
			const blocks = source.map((text, index) => index + 1).filter(line => own(source[line - 1])
				|| (entry.modal && /^[XZC]/.test(source[line - 1]) && source.slice(0, line).some(own)));
			for (const line of blocks) {
				assert.ok(vision.some(row => row.lineNumber === line && row.notSimulated && row.instruction.startsWith(`G${entry.commonCode}`)), `line ${line} has the not-simulated marker`);
				assert.ok(!vision.some(row => row.type === "motion" && row.lineNumber === line), `line ${line} isn't drawn as a move`);
			}
			assert.ok(chronoblade.unknownTimeRows >= 1, "the cycle's time is unknown, never guessed");
		} else {
			assert.fail(`no example check for support "${entry.support}"`);
		}
	});
}
