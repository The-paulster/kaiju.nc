// The arc tolerance is in millimetres and follows G20/G21.
const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues } = require("./helpers");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { updateDiagnostics } = require("../src/kaijuAlert/diagnostics");

const MILL = { machineMode: "mill", gCodeDialectId: "fanucIso", xAxisMode: "radius" };
function check(source) {
	const document = makeDocument(source);
	let found;
	updateDiagnostics(document, { set(_uri, values) { found = values; }, delete() {} });
	const rows = analyzeVisionRange(document, undefined, { ...getVisionOptions(document), ...MILL }).rows.filter(row => row.type === "motion");
	return {
		alert: found.some(item => /Illegal arc/.test(item.message)),
		vision: rows.some(row => row.warnings.some(text => /Illegal arc|can't be drawn/.test(text))),
		points: rows.at(-1).points.length
	};
}
test.beforeEach(() => { configurationValues.clear(); configurationValues.set("kaijuNC.chronoblade.machineMode", "mill"); });

for (const [kind, arc] of [["centre", size => `G2 X${10 + size} Y0. I5. J0. F10.`], ["radius", size => `G2 X${10 + size} Y0. R5. F10.`]]) {
	test(`${kind} arcs use the millimetre tolerance in G21, and by default`, () => {
		for (const units of ["G21 ", ""]) {
			const result = check(`${units}G90 G17 G0 X0. Y0. Z0.\n${arc(0.01)}`);
			assert.deepEqual([result.alert, result.vision], [false, false]);
		}
	});
	test(`${kind} arcs use the converted tolerance in G20, also on the G20 line itself`, () => {
		for (const source of [`G20 G90 G17 G0 X0. Y0. Z0.\n${arc(0.01)}`, `G90 G17 G0 X0. Y0. Z0.\nG20 ${arc(0.01)}`]) {
			const bad = check(source);
			assert.deepEqual([bad.alert, bad.vision], [true, true], source);
		}
		const good = check(`G20 G90 G17 G0 X0. Y0. Z0.\n${arc(0.0005)}`);
		assert.deepEqual([good.alert, good.vision], [false, false]);
		assert.ok(good.points > 8, "drawn as an arc");
	});
}
