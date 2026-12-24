const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const { configurationValues } = require("./helpers");
const machineMode = require("../src/MetaMachineMode");

test("machine and dialect state persist per document behind the Meta read contract", async () => {
	let stored = {};
	machineMode.initializeMachineMode({
		workspaceState: {
			get(key, fallback) { return Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : fallback; },
			async update(key, value) { stored[key] = value; }
		}
	});
	const document = makeDocument("G1 X1", { uri: "machine-test.nc" });
	await machineMode.setMachineMode(document, "latheRadius");
	await machineMode.setGCodeDialect(document, "fanucIso");
	const result = machineMode.getMachineModeForDocument(document);
	assert.equal(result.profile.id, "latheRadius");
	assert.equal(result.xAxisMode, "radius");
	assert.equal(result.gCodeDialectId, "fanucIso");
});

test("Settings default G-code profile applies before a program selects one", () => {
	configurationValues.set("kaijuNC.gCodeDialect.defaultProfile", "dmgMori");
	try {
		const result = machineMode.getMachineModeForDocument(makeDocument("G1 X1"));
		assert.equal(result.gCodeDialectId, "dmgMori");
	} finally {
		configurationValues.delete("kaijuNC.gCodeDialect.defaultProfile");
	}
});

test("Generic Machine follows its own Settings, also when it is chosen", () => {
	configurationValues.set("kaijuNC.machineProfiles.defaultProfile", "generic");
	configurationValues.set("kaijuNC.gCodeDialect.defaultProfile", "dmgMori");
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const document = makeDocument("G1 X1");
		const result = machineMode.getMachineModeForDocument(document);
		assert.equal(result.gCodeDialectId, "dmgMori");
		assert.equal(result.profile.id, "mill");
		// The machine page shows what is used.
		const [generic, genericMill] = machineMode.getMachineProfiles(document);
		assert.deepEqual([generic.gCodeDialectId, generic.machineMode], ["dmgMori", "mill"]);
		assert.equal(genericMill.gCodeDialectId, "fanucIso", "only Generic Machine follows them");
	} finally {
		for (const key of ["machineProfiles.defaultProfile", "gCodeDialect.defaultProfile", "chronoblade.machineMode"]) configurationValues.delete("kaijuNC." + key);
	}
});

test("automatic machine mode detects strong mill and lathe evidence but ignores comments", () => {
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G43 H01\nG81 Z-10 R2 F100")).profile.id, "mill");
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G50 S3000\nG96 S180\nG1 X50 Z-20 F0.2")).profile.id, "latheDiameter");
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("(G96 G50 S3000 T0101)\nG1 X1 Z1")).machineModeSource, "fallback");
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G1 Y1\nG1 Y2\nG1 Y3")).machineModeSource, "fallback");
});

test("automatic machine mode reads packed words with no spaces between them", () => {
	// CAMotics bear.nc opens like this: M6 and Y sit right after digits.
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("T1M6\nG21\nG17\nG0Z20.000\nG0X0.000Y0.000S15000M3\nG1Z-17.368F6000.0\nG1X0.161")).profile.id, "mill");
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G0T0101\nG96S180M3\nG1X50.Z-20.F0.2")).profile.id, "latheDiameter");
	// G7.1 / G8.1 are not diameter / radius programming.
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G7.1C50.\nG1X1Z1")).machineModeSource, "fallback");
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G8.1\nG1X1Z1")).machineModeSource, "fallback");
});

test("M6 makes a program a mill when nothing points to a lathe, without a warning on a lathe", () => {
	const mode = source => machineMode.getMachineModeForDocument(makeDocument(source));
	const pallet = "O0001 (PALLET)\nG21 G90 G54 G0 Z50.\nT1 M6\nS1000 M3\nM98 P2000\nG0 Z50.\nM30";
	assert.equal(mode(pallet).profile.id, "mill");
	assert.equal(mode(pallet).machineModeSource, "fallback", "not sure enough to doubt the chosen machine");
	assert.equal(mode("T1 M6\nG0 X50. Z5.\nU-1.").profile.id, "latheDiameter", "U points to a lathe");
	assert.equal(mode("M98 P2000\nG0 Z50.\nM30").profile.id, "latheDiameter");
});

test("G08 with a P word is look-ahead control, not radius programming", () => {
	const mode = source => machineMode.getMachineModeForDocument(makeDocument(source));
	assert.equal(mode("T1 M6\nS8000 M3\nG08 P1\nG0 X0 Y0\nG1 X10. Y5. F500.\nG08P0\nM30").profile.id, "mill");
	assert.equal(mode("N10G8P1\nG0 X0 Y0\nM99").machineModeSource, "fallback");
	assert.equal(mode("G08 (PART P1)\nG1 X20 Z-5").profile.id, "latheRadius", "a comment isn't a P word");
});

test("Generic Mill and Generic Lathe are built-in machines with a fixed type", () => {
	assert.deepEqual(machineMode.getMachineProfiles(makeDocument("G1 X1")).slice(0, 3).map(item => item.id), ["generic", "genericMill", "genericLathe"]);
	for (const [id, programText, expected] of [["genericMill", "G96 S180\nT0101\nG1 X50 Z-20", "mill"], ["genericLathe", "M6 T1\nG43 H1\nG1 X1 Y1", "latheDiameter"]]) {
		configurationValues.set("kaijuNC.machineProfiles.defaultProfile", id);
		try {
			const result = machineMode.getMachineModeForDocument(makeDocument(programText));
			assert.equal(result.machineProfile.id, id);
			assert.equal(result.profile.id, expected, "the type is fixed, whatever the program looks like");
		} finally {
			configurationValues.delete("kaijuNC.machineProfiles.defaultProfile");
		}
	}
	assert.throws(() => machineMode.normalizeMachineProfiles([{ id: "genericMill", label: "Mine" }]), /reserved/);
	assert.equal(machineMode.isBuiltInMachineId("genericLathe"), true);
	assert.equal(machineMode.isBuiltInMachineId("generic-lathe"), false);
});

test("automatic machine mode recognizes radius programming and explicit Settings override it", () => {
	assert.equal(machineMode.getMachineModeForDocument(makeDocument("G08\nG1 X20 Z-5")).profile.id, "latheRadius");
	configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
	try {
		const result = machineMode.getMachineModeForDocument(makeDocument("G96 S180\nG1 X50 Z-20"));
		assert.equal(result.profile.id, "mill");
		assert.equal(result.machineModeSource, "fallback");
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.machineMode");
	}
});

test("automatic Mill mode ignores a stale legacy Diameter X-axis setting", () => {
	configurationValues.set("kaijuNC.chronoblade.xAxisMode", "diameter");
	try {
		const result = machineMode.getMachineModeForDocument(makeDocument("M06\nG43 H01\nG1 X10 Y10"));
		assert.equal(result.profile.id, "mill");
		assert.equal(result.xAxisMode, "radius");
	} finally {
		configurationValues.delete("kaijuNC.chronoblade.xAxisMode");
	}
});

