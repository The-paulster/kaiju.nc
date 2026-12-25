// Random programs from every code of every built-in machine (generated-codes.js), and what has
// to be true of all of them: every part of KAIJU can read them, and they agree about the path.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { G_CODE_OPERATION_DEFINITIONS } = require("../src/MetaGCodeDialect");
const { getMachines, getTable, makeCodeProgram, dealCards, findProblems } = require("./generated-codes");
const { checkPrograms, ONLY } = require("./generated-checks");

const machines = getMachines();
// Each machine's programs, and the codes they dealt. KAIJU_GENERATED runs more.
const PER_MACHINE = Math.ceil(15 * (Number(process.env.KAIJU_GENERATED) || 2000) / 2000);

test.before(() => {
	const stored = new Map();
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => stored.get(key) ?? fallback, update: async (key, value) => stored.set(key, value) } });
});
test.after(() => {
	configurationValues.delete("kaijuNC.machineProfiles.customProfiles");
	configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
});

const used = new Set();
for (const [index, profile] of machines.entries()) {
	test(`random programs of every code of ${profile.label}`, () => {
		configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile]);
		configurationValues.set("kaijuNC.machineProfiles.defaultProfile", profile.id);
		const table = getTable(profile), cards = dealCards(table, index + 1), dealt = new Set();
		const seeds = ONLY || Array.from({ length: PER_MACHINE }, (_, number) => index * 100000 + number);
		checkPrograms(seeds, program => findProblems(program.text, program.seed), seed => {
			const program = makeCodeProgram(profile, seed, ONLY ? dealCards(table, seed) : cards);
			for (const operation of program.used) { dealt.add(operation); used.add(operation); }
			return program;
		});
		if (!ONLY) assert.deepEqual(table.map(([operation]) => operation).filter(operation => !dealt.has(operation)), [], "every code was in a program");
	});
}

test("every code KAIJU knows was in one of them", () => {
	if (!ONLY) assert.deepEqual(Object.keys(G_CODE_OPERATION_DEFINITIONS).filter(operation => !used.has(operation)), []);
});
