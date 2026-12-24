const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument } = require("./helpers");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const modalDefinitions = require("../src/MetaModalDefs.json");

test("Vision separates retained C from the turning plane and restores it on engagement", () => {
	const document = makeDocument("G18\nG0 X40 Z20\nM45\nG0 C90\nM46\nG1 Z10 F100\nM0\nM45\nG1 Z0");
	for (const trace of [false, true]) {
		const options = { machineMode: "lathe", xAxisMode: "diameter", cAxisResetOnDisable: false,
			workOffsets: { G54: { c: 30 } },
			executionTrace: trace ? buildExecutionTrace(document, { includeExecutionEntries: true }) : undefined };
		const result = motion.analyzeVisionRange(document, undefined, options);
		const turning = result.rows.find(row => row.lineNumber === 6 && row.type === "motion");
		assert.equal(turning.end.c, 90);
		assert.equal(turning.cAxisMode, false);
		assert.equal(turning.cAxisRetained, true);
		for (const point of turning.points) {
			assert.equal(point.x, 20);
			assert.equal(point.y, 0);
		}
		const stop = result.rows.find(row => row.lineNumber === 7 && row.type === "event");
		assert.equal(stop.point.x, 20);
		assert.equal(stop.position.c, 90);
		assert.equal(result.positionEvents.length, 2);
		assert.equal(result.positionEvents[0].point.x, 20);
		assert.equal(result.positionEvents[0].position.c, 90);
		assert.equal(result.positionEvents[1].cAxisMode, true);
		const resumed = result.rows.find(row => row.lineNumber === 9 && row.type === "motion");
		assert.ok(Math.abs(resumed.points[0].x + 10) < 1e-6);
		assert.ok(Math.abs(resumed.points[0].y - 20 * Math.sin(2 * Math.PI / 3)) < 1e-6);
		assert.equal(options.visionLathePlane, undefined);
	}
});

test("both mode tables pre-bind work coordinate systems 1-6 to G54-G59", () => {
	for (const profile of dialect.getBuiltInGCodeDialectProfiles()) {
		for (const mode of ["mill", "lathe"]) {
			for (let n = 1; n <= 6; n++) {
				const operation = dialect.G_CODE_OPERATIONS[`WORK_COORDINATE_${n}`];
				assert.equal(profile.bindings[mode][operation].code, 53 + n);
				assert.equal(dialect.G_CODE_OPERATION_DEFINITIONS[operation].label, `Work coordinate system ${n}`);
			}
		}
	}
});

test("G10 L2 keeps the physical position and the plot reference when rewriting the active frame", () => {
	const document = makeDocument("G90 G54 G0 X5 Y7 Z10\nG0 Z20\nG10 L2 P1 X0.00 Z-191.400\nG0 Z0");
	const workOffsets = Object.freeze({ G54: Object.freeze({ x: 100, y: 30, z: 50 }) });
	for (const gCodeDialectId of ["fanucIso", "dmgMori"]) {
		const options = { machineMode: "mill", gCodeDialectId, rapidRate: 600, workOffsets, referenceFrame: "G54" };
		const { rows } = motion.analyzeVisionRange(document, undefined, options);
		assert.deepEqual(rows.map(row => row.type), ["motion", "event", "motion"]);
		const [before, write, after] = rows;
		assert.equal(write.instruction, "G10 L2 P1 writes G54");
		assert.equal(write.markerKind, "workOffset");
		for (const axis of ["x", "y", "z"]) assert.ok(Math.abs(write.point[axis] - before.points.at(-1)[axis]) < 1e-9);
		assert.deepEqual(after.points[0], write.point);
		assert.deepEqual(after.points.at(-1), { x: 5, y: 7, z: -241.4 });
		assert.equal(after.end.y, 7);
		const minutes = motion.analyzeChronobladeRange(document, undefined, options).rows.at(-1).timeSeconds / 60;
		assert.ok(Math.abs(minutes - 261.4 / 600) < 1e-9);
		const hover = motion.estimateMotionAtLine(document, 3, { code: 0 }, options);
		assert.equal(hover.distance, after.distance);
		assert.equal(options.workOffsets, workOffsets);
		assert.equal(options.referenceWorkOffset, undefined);
	}
});

test("executed incremental offset writes accumulate by occurrence and skip untaken writes", () => {
	const document = makeDocument([
		"G90 G54 G0 X0 Y0 Z0",
		"#100=0",
		"WHILE [#100 LT 2] DO1",
		"#100=#100+1",
		"G10 L2 P[1+1] Z[-#100*10] G91",
		"G90 G55 G0 Z0",
		"END1",
		"IF [#100 EQ 1] THEN",
		"G10 L2 P2 Z100",
		"ENDIF",
		"G0 Z5"
	].join("\n"));
	const options = {
		machineMode: "mill", gCodeDialectId: "dmgMori", rapidRate: 600,
		workOffsets: { G55: { z: 40 } },
		executionTrace: buildExecutionTrace(document, { includeExecutionEntries: true })
	};
	const visibleRange = { start: { line: 5 }, end: { line: 10 } };
	const full = motion.analyzeVisionRange(document, undefined, options).rows;
	const events = full.filter(row => row.type === "event");
	assert.deepEqual(events.map(row => row.lineNumber), [5, 5]);
	assert.ok(events[0].executionIndex < events[1].executionIndex);
	const selected = motion.analyzeVisionRange(document, visibleRange, options).rows;
	assert.deepEqual(selected.filter(row => row.type === "motion").map(row => row.points.at(-1).z), [30, 10, 15]);
	assert.equal(selected[0].coordinateSystem, "G55");
});

test("DMG MORI lathe writes use X/Z replacement and U/W increments", () => {
	const document = makeDocument("G55 G0 X40 Z0\nG10 L2 P2 X50 Z-20\nG10 L2 P2 U4 W-5\nG0 X0 Z0");
	const options = { machineMode: "lathe", gCodeDialectId: "dmgMori", xAxisMode: "diameter", rapidRate: 600,
		workOffsets: { G55: { x: 100, z: 40 } } };
	const { rows } = motion.analyzeVisionRange(document, undefined, options);
	assert.deepEqual(rows.map(row => row.type), ["event", "event", "motion"]);
	assert.deepEqual(rows[0].point, rows[1].point);
	assert.deepEqual(rows[1].point, rows[2].points[0]);
	assert.equal(rows[2].points.at(-1).x, 27);
	assert.equal(rows[2].points.at(-1).z, -25);
});

test("unsupported G10 work-offset inputs do not move the tool or partially change offsets", () => {
	const document = makeDocument([
		"G0 X0 Y0 Z0", "G10 L10 P1 X900", "G10 L2 P0 X900", "G10 L20 P1 X900",
		"G10 L2 X900", "G10 L2 P1 X900 Y#100", "G0 Z5"
	].join("\n"));
	const { rows } = motion.analyzeVisionRange(document, undefined, { machineMode: "mill", rapidRate: 600 });
	assert.deepEqual(rows.filter(row => row.warnings.length).map(row => row.lineNumber), [3, 4, 5, 6]);
	assert.equal(rows.filter(row => row.type === "motion").length, 1);
	assert.deepEqual(rows.at(-1).points.at(-1), { x: 0, y: 0, z: 5 });
});

test("a custom coordinate setting binding can change the command, L value, P map and write rule", () => {
	const custom = { id: "offset-dialect", label: "Offset dialect", bindings: { mill: {
		[dialect.G_CODE_OPERATIONS.COORDINATE_SETTING]: { code: 110, workOffsetWrite: { l: 8, rule: "absolute", targets: { 10: "G55" } } },
		[dialect.G_CODE_OPERATIONS.WORK_COORDINATE_2]: { code: 155 }
	} } };
	const options = { machineMode: "mill", gCodeDialectId: custom.id, rapidRate: 600, workOffsets: { G55: { z: 40 } } };
	try {
		dialect.setCustomGCodeDialectProfiles([custom]);
		const doc = makeDocument("G54 G0 X0 Y0 Z0\nG91 G110 L8 P10 Z-10\nG90 G155 G0 Z0");
		const { rows } = motion.analyzeVisionRange(doc, undefined, options);
		assert.equal(rows[0].instruction, "G110 L8 P10 writes G55");
		assert.equal(rows.at(-1).points.at(-1).z, -10);
		delete custom.bindings.mill[dialect.G_CODE_OPERATIONS.COORDINATE_SETTING].workOffsetWrite;
		dialect.setCustomGCodeDialectProfiles([custom]);
		const legacy = motion.analyzeVisionRange(doc, undefined, options).rows;
		assert.equal(legacy.length, 1);
		assert.equal(legacy[0].points.at(-1).z, 40);
	} finally { dialect.setCustomGCodeDialectProfiles([]); }
});

test("a G10 tool offset write is read and reported where the profile describes it, and never moves the tool", () => {
	const dmg = dialect.getBuiltInGCodeDialectProfiles().find(profile => profile.id === "dmgMori");
	assert.deepEqual({ ...dmg.bindings.lathe[dialect.G_CODE_OPERATIONS.COORDINATE_SETTING].toolOffsetWrite }, { l: 10, wearL: 11, radius: "R", direction: "Q" });
	const fanuc = dialect.getBuiltInGCodeDialectProfiles().find(profile => profile.id === "fanucIso");
	assert.equal(fanuc.bindings.lathe[dialect.G_CODE_OPERATIONS.COORDINATE_SETTING].toolOffsetWrite, undefined, "off where the format isn't known");
	const doc = makeDocument("G0 X40 Z5\nG10 L10 P05 X-120.5 Z40.2 R0.8 Q3\nG10 L10 P6 R#900\nG10 L10 R0.4\nG10 L11 P5 U0.02 W-0.01 R-0.02\nG10 L12 P5 R1\nG10 L11 P7 Z#901\nG0 X20");
	const options = { machineMode: "lathe", xAxisMode: "diameter", rapidRate: 600, gCodeDialectId: "dmgMori" };
	const { rows } = motion.analyzeVisionRange(doc, undefined, options);
	const byLine = line => rows.find(row => row.lineNumber === line);
	assert.equal(byLine(2).instruction, "G10 L10 P05 writes tool offset 5: X -120.5, Z 40.2, nose radius 0.8, tip direction 3");
	assert.deepEqual(byLine(2).warnings, []);
	assert.match(byLine(3).warnings.join(), /nose radius \(R#900\) is unresolved/);
	assert.match(byLine(4).warnings.join(), /P must give the offset number/);
	assert.equal(byLine(5).instruction, "G10 L11 P5 writes tool wear offset 5: U 0.02 (adds to X), W -0.01 (adds to Z), nose radius -0.02");
	assert.equal(byLine(6), undefined, "an L the profile doesn't describe is passed over");
	assert.equal(byLine(7).instruction, "G10 L11 P7 writes tool wear offset 7");
	assert.match(byLine(7).warnings.join(), /The value \(Z#901\) is unresolved/);
	assert.deepEqual(rows.at(-1).points.at(-1), motion.analyzeVisionRange(makeDocument("G0 X40 Z5\nG0 X20"), undefined, options).rows.at(-1).points.at(-1));
	const plain = motion.analyzeVisionRange(doc, undefined, { ...options, gCodeDialectId: "fanucIso" }).rows;
	assert.equal(plain.find(row => row.lineNumber === 2), undefined, "without the description the line is passed over as before");
});

test("tool offset writes are validated with the binding", () => {
	const make = toolOffsetWrite => dialect.setCustomGCodeDialectProfiles([{ id: "tool-writes", label: "Tool writes", bindings: { lathe: {
		[dialect.G_CODE_OPERATIONS.COORDINATE_SETTING]: { code: 10, workOffsetWrite: { l: 2, rule: "latheAddresses" }, toolOffsetWrite }
	} } }]);
	try {
		assert.doesNotThrow(() => make({ l: 11, radius: "r", direction: "T" }));
		assert.doesNotThrow(() => make({ l: 10, wearL: 11, radius: "R", direction: "Q" }));
		for (const bad of [{ l: 10, wearL: 10, radius: "R", direction: "Q" }, { l: 10, wearL: 2, radius: "R", direction: "Q" }, { l: 10, wearL: 1.5, radius: "R", direction: "Q" }, { l: 2, radius: "R", direction: "Q" }, { l: 10, radius: "R", direction: "R" }, { l: 10, radius: "P", direction: "Q" }, { l: -1, radius: "R", direction: "Q" }]) {
			assert.throws(() => make(bad), /tool-offset/i, JSON.stringify(bad));
		}
	} finally { dialect.setCustomGCodeDialectProfiles([]); }
});

test("rebinding a work coordinate system preserves Vision geometry, timing and Sense meaning", () => {
	const operation = dialect.G_CODE_OPERATIONS.WORK_COORDINATE_2;
	const source = "G54 G0 X10 Y5 Z20\nG55\nG0 X0\nG1 X10 F100";
	const options = { machineMode: "mill", xAxisMode: "radius", defaultFeedMode: "perMinute", rapidRate: 600,
		workOffsets: { G54: { x: 100 }, G55: { x: 200, y: 50, z: 30 } } };
	const original = makeDocument(source);
	const expectedVision = motion.analyzeVisionRange(original, undefined, options);
	const expectedTime = motion.analyzeChronobladeRange(original, undefined, options);
	try {
		dialect.setCustomGCodeDialectProfiles([{ id: "work-frames", label: "Work frames", bindings: {
			mill: { [operation]: { code: 155 } }, lathe: {}
		} }]);
		const customOptions = { ...options, gCodeDialectId: "work-frames" };
		const doc = makeDocument(source.replace("G55", "G155"));
		const actual = motion.analyzeVisionRange(doc, undefined, customOptions);
		assert.deepEqual(actual.rows.map(row => [row.start, row.end, row.points]), expectedVision.rows.map(row => [row.start, row.end, row.points]));
		assert.equal(motion.analyzeChronobladeRange(doc, undefined, customOptions).summary.totalTimeSeconds, expectedTime.summary.totalTimeSeconds);
		const entry = motion.getModalStateAtLine(doc, 1, customOptions).modalGroups.find(group => group.key === "coordinateSystem");
		assert.equal(entry.code, "G155");
		assert.equal(entry.label, "Work coordinate system 2");
		assert.equal(actual.rows[0].coordinateSystem, "G55");
		assert.equal(dialect.resolveGCodeOperations([{ letter: "G", value: 55 }], customOptions).length, 0);
	} finally { dialect.setCustomGCodeDialectProfiles([]); }
});

test("unbinding and collisions never fall back to literal G55 frame selection", () => {
	const operation = dialect.G_CODE_OPERATIONS.WORK_COORDINATE_2;
	try {
		for (const overrides of [{ [operation]: null }, { [dialect.G_CODE_OPERATIONS.MOTION_LINEAR]: { code: 55 } }]) {
			dialect.setCustomGCodeDialectProfiles([{ id: "work-frames", label: "Work frames", bindings: { mill: overrides, lathe: {} } }]);
			const options = { machineMode: "mill", gCodeDialectId: "work-frames", xAxisMode: "radius", defaultFeedMode: "perMinute", rapidRate: 600,
				workOffsets: { G54: { x: 100 }, G55: { x: 200 } } };
			const result = motion.analyzeVisionRange(makeDocument("G54 G0 X0 Y0 Z0\nG55\nG0 X10"), undefined, options);
			assert.equal(result.rows.at(-1).coordinateSystem, "G54");
			assert.equal(result.rows.at(-1).points.at(-1).x, 110);
			assert.equal(dialect.getGCodeDialectProfile("work-frames").bindings.mill[operation], null);
		}
	} finally { dialect.setCustomGCodeDialectProfiles([]); }
});

test("keybinding collisions unbind the previous operation", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	const g98 = dialect.createGCodeBinding(98);
	const table = dialect.createGCodeBindingTable(
		{ [operations.CYCLE_RETURN_INITIAL]: g98 },
		{ [operations.FEED_PER_MINUTE]: g98 }
	);
	assert.equal(table[operations.CYCLE_RETURN_INITIAL], null);
	assert.equal(table[operations.FEED_PER_MINUTE].code, 98);
});

test("companion-word bindings cannot coexist with another meaning for the same G word", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	const table = dialect.createGCodeBindingTable(
		{ [operations.COORDINATE_SETTING]: dialect.createGCodeBinding(50) },
		{ [operations.SPINDLE_RPM_LIMIT]: dialect.createGCodeBinding(50, { requiredWords: ["S"], argumentWord: "S" }) }
	);
	assert.equal(table[operations.COORDINATE_SETTING], null);
	assert.deepEqual(table[operations.SPINDLE_RPM_LIMIT].requiredWords, ["S"]);
});

test("custom profiles normalize into independent mill and lathe binding tables", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	try {
		dialect.setCustomGCodeDialectProfiles([{
			id: "shop-turning",
			label: "Shop Turning",
			bindings: {
				lathe: {
					[operations.FEED_PER_MINUTE]: { code: 98 },
					[operations.FEED_PER_REVOLUTION]: { code: 99 }
				},
				mill: {
					[operations.FEED_PER_MINUTE]: { code: 94 },
					[operations.FEED_PER_REVOLUTION]: { code: 95 }
				}
			}
		}]);
		assert.equal(dialect.getGCodeDialectProfile("shop-turning").bindings.lathe[operations.FEED_PER_MINUTE].code, 98);
		assert.equal(dialect.getGCodeDialectProfile("shop-turning").bindings.mill[operations.FEED_PER_MINUTE].code, 94);
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
	}
});

test("motion analysis consumes a custom profile binding", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	try {
		dialect.setCustomGCodeDialectProfiles([{
			id: "custom-feed-word",
			label: "Custom Feed Word",
			bindings: { lathe: { [operations.FEED_PER_MINUTE]: { code: 77 } }, mill: {} }
		}]);
		const result = motion.analyzeChronobladeRange(makeDocument("G77\nG97 S1000\nG0 Z0\nG1 Z100 F100"), undefined, {
			machineMode: "lathe", gCodeDialectId: "custom-feed-word", defaultFeedMode: "perRev", xAxisMode: "radius"
		});
		const row = result.rows.find(candidate => candidate.type === "motion");
		assert.equal(row.feedMode, "perMinute");
		assert.equal(row.feedModeWord, "G77");
		assert.equal(row.timeSeconds, 60);
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
	}
});

test("DMG turning timing and presentation both use G98 feed per minute", () => {
	const document = makeDocument("G98\nG97 S1000\nG0 Z0\nG1 Z100 F100");
	const result = motion.analyzeChronobladeRange(document, undefined, {
		machineMode: "lathe",
		gCodeDialectId: "dmgMori",
		defaultFeedMode: "perRev",
		xAxisMode: "radius"
	});
	const row = result.rows.find(candidate => candidate.type === "motion");
	assert.equal(row.feedMode, "perMinute");
	assert.equal(row.feedModeWord, "G98");
	assert.equal(row.timeSeconds, 60);
});

test("FANUC / ISO lathe status and motion use G99 for feed per revolution", () => {
	const options = {
		machineMode: "lathe", gCodeDialectId: "fanucIso", defaultFeedMode: "perRev", xAxisMode: "radius"
	};
	const defaultState = motion.getModalStateAtLine(makeDocument("G0"), 0, options);
	const explicitState = motion.getModalStateAtLine(makeDocument("G99"), 0, options);
	const result = motion.analyzeChronobladeRange(makeDocument("G99\nG97 S1000\nG0 Z0\nG1 Z100 F0.1"), undefined, options);
	const row = result.rows.find(candidate => candidate.type === "motion");

	assert.equal(defaultState.modalGroups.find(entry => entry.key === "feedMode").code, "G99");
	assert.equal(explicitState.modalGroups.find(entry => entry.key === "feedMode").code, "G99");
	assert.equal(row.feedMode, "perRev");
	assert.equal(row.feedModeWord, "G99");
});

test("both built-in lathe profiles bind C-axis M45/M46 and Sense clears the active mode", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	for (const gCodeDialectId of ["fanucIso", "dmgMori"]) {
		const options = { machineMode: "latheDiameter", gCodeDialectId, xAxisMode: "diameter" };
		const profile = dialect.getGCodeDialectProfile(gCodeDialectId);
		assert.equal(profile.bindings.lathe[operations.C_AXIS_ENABLE].letter, "M");
		assert.equal(profile.bindings.lathe[operations.C_AXIS_ENABLE].code, 45);
		assert.equal(profile.bindings.lathe[operations.C_AXIS_DISABLE].code, 46);
		assert.equal(profile.bindings.mill[operations.C_AXIS_ENABLE], null);
		const document = makeDocument("M45\nG12.1\nG13.1\nM46");
		const active = motion.getModalStateAtLine(document, 2, options);
		const canceled = motion.getModalStateAtLine(document, 3, options);
		assert.equal(active.cAxisMode, true);
		assert.equal(active.polarInterpolation, false);
		assert.equal(active.modalGroups.find(entry => entry.key === "cAxisMode").code, "M45");
		assert.equal(canceled.cAxisMode, false);
		assert.equal(canceled.modalGroups.some(entry => entry.key === "cAxisMode"), false);
	}
});

test("custom profiles can rebind the C-axis M commands", () => {
	const operations = dialect.G_CODE_OPERATIONS;
	try {
		dialect.setCustomGCodeDialectProfiles([{
			id: "custom-c-axis",
			label: "Custom C axis",
			bindings: {
				lathe: {
					[operations.C_AXIS_ENABLE]: { letter: "M", code: 145 },
					[operations.C_AXIS_DISABLE]: { letter: "M", code: 146 }
				},
				mill: {}
			}
		}]);
		const options = { machineMode: "latheDiameter", gCodeDialectId: "custom-c-axis" };
		const document = makeDocument("M45\nM145\nM146");
		assert.equal(motion.getModalStateAtLine(document, 0, options).cAxisMode, undefined);
		assert.equal(motion.getModalStateAtLine(document, 1, options).cAxisMode, true);
		assert.equal(motion.getModalStateAtLine(document, 2, options).cAxisMode, false);
	} finally {
		dialect.setCustomGCodeDialectProfiles([]);
	}
});

test("Vision resets C to zero on M46 before subsequent turning moves", () => {
	const document = makeDocument("G18\nG0 X400 Z20\nM45\nG0 C120\nM46\nG0 Z10\nG1 X390 F0.3");
	const executionTrace = buildExecutionTrace(document, { includeExecutionEntries: true });
	const result = motion.analyzeVisionRange(document, undefined, {
		machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "dmgMori", rapidRate: 10000, executionTrace
	});
	const indexed = result.rows.find(row => row.type === "motion" && row.lineNumber === 4);
	const firstTurning = result.rows.find(row => row.type === "motion" && row.lineNumber === 6);
	const turning = result.rows.find(row => row.type === "motion" && row.lineNumber === 7);
	assert.ok(indexed.points.at(-1).y > 0);
	assert.equal(firstTurning.start.c, 0);
	assert.equal(firstTurning.end.c, 0);
	assert.equal(turning.end.c, 0);
	assert.equal(result.positionEvents.length, 1);
	assert.equal(result.positionEvents[0].executionIndex, executionTrace.executionEntries.find(entry => entry.lineNumber === 4).executionIndex);
	assert.equal(result.positionEvents[0].position.c, 0);
	assert.ok(Math.abs(result.positionEvents[0].startPoint.x + 100) < 0.000001);
	assert.ok(result.positionEvents[0].startPoint.y > 0);
	assert.equal(result.positionEvents[0].point.x, 200);
	assert.equal(result.positionEvents[0].point.y, 0);
	assert.equal(turning.points.at(-1).x, 195);
	assert.equal(turning.points.at(-1).y, 0);
	assert.equal(result.rows.some(row => row.type === "motion" && row.lineNumber === 5), false);
	const sourceResult = motion.analyzeVisionRange(document, undefined, {
		machineMode: "latheDiameter", xAxisMode: "diameter", gCodeDialectId: "dmgMori", rapidRate: 10000
	});
	assert.equal(sourceResult.positionEvents.length, 1);
	assert.ok(sourceResult.positionEvents[0].startPoint.x < 0);
	assert.equal(sourceResult.positionEvents[0].point.x, 200);
});

test("status groups only have an order: every code's meaning is the dialect's", () => {
	for (const group of modalDefinitions) assert.deepEqual(Object.keys(group), ["key", "order"]);
	const groups = new Set(modalDefinitions.map(group => group.key));
	for (const [operation, { statusGroup, label }] of Object.entries(dialect.G_CODE_OPERATION_DEFINITIONS)) {
		assert.ok(label, operation);
		if (statusGroup) assert.ok(groups.has(statusGroup), operation);
	}
});

test("status presentation resolves profile-owned collisions through the dialect", () => {
	const dmgState = motion.getModalStateAtLine(makeDocument("G98"), 0, {
		machineMode: "lathe", gCodeDialectId: "dmgMori", defaultFeedMode: "perRev"
	});
	const isoState = motion.getModalStateAtLine(makeDocument("G98"), 0, {
		machineMode: "mill", gCodeDialectId: "fanucIso", defaultFeedMode: "perMinute"
	});
	assert.equal(dmgState.modalGroups.find(entry => entry.key === "feedMode").code, "G98");
	assert.equal(isoState.modalGroups.find(entry => entry.key === "cannedCycleReturn").code, "G98");
});

test("Vision applies coordinate-frame offsets relative to the selected reference", () => {
	const document = makeDocument("G54 G0 X0\nG0 X10\nG55 G0 X0\nG0 X10");
	const result = motion.analyzeVisionRange(document, undefined, {
		workOffsets: {
			G54: { x: -100, y: 0, z: 0 },
			G55: { x: 100, y: 0, z: 0 }
		},
		referenceFrame: "G54"
	});
	const rows = result.rows.filter(row => row.type === "motion");

	assert.equal(rows[0].coordinateSystem, "G54");
	assert.equal(rows[0].end.x, 10);
	assert.equal(rows[2].coordinateSystem, "G55");
	assert.equal(rows[2].end.x, 10);
	assert.equal(rows[2].points.at(-1).x, 210);
});

test("Vision applies the G53 frame offset", () => {
	const document = makeDocument("G54 G0 X0\nG0 X10\nG53 G0 X500");
	const result = motion.analyzeVisionRange(document, undefined, {
		workOffsets: {
			G53: { x: -200, y: 0, z: 0 },
			G54: { x: 100, y: 0, z: 0 }
		},
		referenceFrame: "G54"
	});
	const g53Row = result.rows.find(row => row.type === "motion" && row.coordinateSystem === "G53");

	assert.equal(g53Row.end.x, 500);
	assert.equal(g53Row.points.at(-1).x, 200);
});

test("Vision draws its assumed start in the selected coordinate frame", () => {
	const document = makeDocument("G54 G0 X10");
	const result = motion.analyzeVisionRange(document, undefined, {
		initialPosition: { coordinateSystem: "G53", x: 0, y: 0, z: 0 },
		workOffsets: {
			G53: { x: 0, y: 0, z: 0 },
			G54: { x: 100, y: 0, z: 0 }
		},
		referenceFrame: "G53"
	});
	const row = result.rows.find(candidate => candidate.type === "motion");
	assert.equal(row.start.x, 0);
	assert.equal(row.startCoordinateSystem, "G53");
	assert.equal(row.end.x, 10);
	assert.equal(row.endCoordinateSystem, "G54");
	assert.equal(row.points[0].x, 0);
	assert.equal(row.points.at(-1).x, 110);
});

test("Vision preserves physical axes when the next move resumes the active work frame after G53", () => {
	const document = makeDocument("G53 G0 Z-250\nG0 X100");
	const result = motion.analyzeVisionRange(document, undefined, {
		workOffsets: {
			G53: { x: 0, y: 0, z: 0 },
			G54: { x: 50, y: 0, z: 100 }
		},
		referenceFrame: "G53"
	});
	const row = result.rows.find(candidate => candidate.type === "motion" && candidate.coordinateSystem === "G54");
	assert.equal(row.start.z, -250);
	assert.equal(row.startCoordinateSystem, "G53");
	assert.equal(row.end.z, -350);
	assert.equal(row.endCoordinateSystem, "G54");
	assert.equal(row.points[0].z, -250);
	assert.equal(row.points.at(-1).z, -250);
	assert.equal(row.points.at(-1).x, 150);
});

test("Vision preserves the prior work frame at the start of a G53 move", () => {
	const document = makeDocument("G54 G0 X0\nG0 X10\nG53 G0 X0");
	const result = motion.analyzeVisionRange(document, undefined, {
		workOffsets: {
			G53: { x: 0, y: 0, z: 0 },
			G54: { x: 100, y: 0, z: 0 }
		},
		referenceFrame: "G53"
	});
	const g53Row = result.rows.find(row => row.type === "motion" && row.coordinateSystem === "G53");

	assert.equal(g53Row.start.x, 10);
	assert.equal(g53Row.end.x, 0);
	assert.equal(g53Row.startCoordinateSystem, "G54");
	assert.equal(g53Row.endCoordinateSystem, "G53");
	assert.equal(g53Row.points[0].x, 110);
	assert.equal(g53Row.points.at(-1).x, 0);
});

test("Vision keeps the commanded Z0 at a stop after G53 even with a shared work shift", () => {
	const document = makeDocument("G90 G54 G0 X0 Y0 Z0\nG53 G0 X0 Y0 Z0\nG54\n\nM30");
	const options = {
		machineMode: "mill", workReferenceShift: { z: 450 },
		initialPosition: { coordinateSystem: "G53", x: 0, y: 0, z: 0 }
	};
	for (const referenceFrame of ["G53", "G54"]) {
		const { rows: [workMove, machineMove, stop] } = motion.analyzeVisionRange(document, undefined, { ...options, referenceFrame });
		assert.deepEqual([workMove.start.z, workMove.end.z, machineMove.end.z, stop.position.z], [0, 0, 0, 0]);
		assert.equal(stop.coordinateSystem, "G53");
		assert.deepEqual(stop.point, machineMove.points.at(-1));
		assert.equal(workMove.points.at(-1).z - stop.point.z, 450);
	}
});

test("only the profile G50 S binding supplies a CSS RPM limit", () => {
	const document = makeDocument("G50 S800\nG96 S550\nG0 X100 Z0\nG1 Z-10 F0.1 D1");
	const result = motion.analyzeChronobladeRange(document, undefined, {
		machineMode: "lathe", gCodeDialectId: "dmgMori", defaultFeedMode: "perRev",
		xAxisMode: "diameter", cssUnit: "metersPerMinute"
	});
	const row = result.rows.find(candidate => candidate.type === "motion");
	assert.match(row.spindle, /^G96 S550 \[G50 S800\]$/);
	assert.doesNotMatch(row.spindle, /S1(?:\D|$)/);
});
