// Thousands of generated mill programs, each compared with a separate calculation. Set
// KAIJU_GENERATED to run more of them, and KAIJU_SEED to run one.
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { makeProgram } = require("./generated-programs");
const { checkPrograms, makeSeeds, ONLY, findMismatches, findHoverMismatches } = require("./generated-checks");
const motion = require("../src/MetaMotionEngine");

test("generated programs use every added function", () => {
	if (ONLY) return;
	const used = new Set(Array.from({ length: 600 }, (_, seed) => makeProgram(seed).used).flat());
	const expected = [
		"G68", "G69", "G68 replaced", "G68 added in G91", "G68 in G18", "G68 in G19", "G51 P", "G51 I J K", "G51 with a decimal point", "G51 in hundredThousandth", "G51 in thousandth", "G51 in factor", "G50", "G51.1", "G50.1",
		"G16 in G90", "G16 in G91", "G16 repeated holes", "G15", "G68.2 P0", "G68.2 P1", "G68.2 P2", "G68.2 P3", "G68.2 P4", "G68.4", "G69 after G68.2", "G53.1", "G53.6",
		"G43.4", "G49", "G43", "G10 L10", "turn", "turn in G43.4", "A on a table", "B on a table", "C on a table", "A on a head", "B on a head", "C on a head", "dogleg",
		"arc by R", "arc by I J K", "full circle", "helix", "G17", "G18", "G19", ",R", ",C", "G52", "G53", "G28", "G55", "G56", "repeated holes", "cycle in G91", "negative G51", "rapid in G16", "G93", "G94", "G28 through a point", "G28 of a rotary axis", "G53 with a turn", "turn in G91", "turn in G68.2", "work offset in G43.4", "G98", "G99",
		"G81", "G82", "G83", "G73", "G84", "G85", "G89", "G41", "G42", "G40"
	];
	assert.deepEqual(expected.filter(name => !used.has(name)), []);
});

test("generated programs draw and time every move as calculated", () => {
	checkPrograms(makeSeeds(), program => findMismatches(program, motion, makeDocument));
});

test("generated programs hover the moves they draw", () => {
	checkPrograms(makeSeeds(0.1, 100000), program => findHoverMismatches(program, motion, makeDocument));
});
