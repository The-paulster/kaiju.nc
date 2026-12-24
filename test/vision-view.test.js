// Vision's page: sizes, zoom, the wheel and pinned lists.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { makeDocument } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const { analyzeVisionRange } = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { loadRenderer, runVision } = require("./example-webview-harness");

const renderVision = loadRenderer("src/kaijuVision/webview.js", "renderVisionHtml");

function openPage(source, { options: changes, saved } = {}) {
	machine.initializeMachineMode({ workspaceState: { get: (key, fallback) => fallback, async update() {} } });
	const document = makeDocument(source);
	const options = { ...getVisionOptions(document, { plane: "xy" }), ...changes };
	const page = runVision(renderVision(document, "whole", options, analyzeVisionRange(document, undefined, options)), { dualView: true, sharedAxis: "x", ...saved });
	page.run = code => vm.runInContext(code, page.context);
	page.read = code => JSON.parse(page.run(`JSON.stringify(${code})`));
	return page;
}

test("a small part fills the view as a large one does, and one place gets a view of its own", () => {
	const page = openPage("G0 X0 Y0\nM30");
	const fit = points => page.read(`makeBounds([{ projectedPoints: ${JSON.stringify(points)} }], [], [], [])`);
	const large = fit([{ x: 0, y: 0 }, { x: 120, y: 80 }]), small = fit([{ x: 0, y: 0 }, { x: 0.12, y: 0.08 }]);
	assert.ok(Math.abs(large.width / 1000 - small.width) < 1e-9, `${large.width} and ${small.width}`);
	assert.deepEqual(fit([{ x: 5, y: 5 }, { x: 5, y: 5 }]), { minX: 4.5, minY: 4.5, width: 1, height: 1 });
});

test("zoom stops before the drawing breaks, also for a saved zoom", () => {
	const page = openPage("G0 X0 Y0\nG1 X100. Y60. F100.\nM30");
	page.run("for (let step = 0; step < 200; step++) setZoom(zoom * 1.36)");
	page.flush();
	const { zoom, height } = page.read("({ zoom, height: viewStateByKey.get('primary').bounds.height })");
	assert.ok(height >= 0.001 && height < 1, String(height));
	page.run("zoom = 1e12; render()");
	page.flush();
	assert.equal(page.read("zoom"), zoom);
	page.run("setZoom(0.01)");
	assert.equal(page.read("zoom"), 1);
});

test("a sideways swipe doesn't zoom, and Shift with the wheel goes both ways", () => {
	const page = openPage("G0 X0 Y0\nG1 X100. F100.\nM30");
	const direction = event => page.read(`getWheelDirection(${JSON.stringify({ deltaX: 0, deltaY: 0, shiftKey: false, ...event })})`);
	assert.deepEqual([{ deltaY: -100 }, { deltaY: 3 }, { deltaX: 40 }, { deltaX: -40 }, { deltaX: -100, shiftKey: true }, { deltaX: 100, shiftKey: true }].map(direction), [-1, 1, 0, 0, -1, 1]);
	page.run("setZoom(4)");
	const wheel = event => page.get("viewer").listeners.wheel({ preventDefault() {}, clientX: 200, clientY: 150, deltaX: 0, deltaY: 0, ...event });
	wheel({ deltaX: 40 });
	assert.equal(page.read("zoom"), 4);
	wheel({ deltaY: -100 });
	assert.ok(page.read("zoom") > 4);
});

test("each pane fills whole screen pixels at any scaling", () => {
	const page = openPage("G0 X0 Y0\nG1 X100. F100.\nM30");
	const whole = value => assert.ok(Math.abs(value - Math.round(value)) < 1e-6, String(value));
	for (const ratio of [1, 1.25, 1.5, 2]) for (const width of [1138, 1139.5]) for (const dual of [false, true]) {
		page.run(`window.devicePixelRatio = ${ratio}; dualView = ${dual}; viewerSlot.getBoundingClientRect = () => ({ width: ${width}, height: 625.25 }); sizeViewer()`);
		const style = page.get("viewerGrid").style;
		const [grid, height, pane, gap] = [style.width, style.height, /([\d.]+)px\)/.exec(style.gridTemplateColumns)?.[1], style.gap].map(value => Number.parseFloat(value) * ratio);
		whole(grid);
		whole(height);
		assert.ok(grid <= width * ratio + 0.1 && grid > width * ratio - 3);
		if (dual) {
			whole(pane);
			assert.ok(Math.abs(pane * 2 + gap - grid) < 1e-6);
		}
	}
	// Browsers report sizes in 1/64 pixels.
	assert.deepEqual(page.read("(window.devicePixelRatio = 1.25, getCanvasPixels({ width: 455.1875, height: 500 }))"), { ratio: 1.25, width: 569, height: 625 });
});

test("a node pinned in one pane doesn't stand for the other pane's node of that number", () => {
	const page = openPage("G0 X0 Y0\nG1 X100. F100.\nM30");
	page.run(`
		getClickedNode = () => ({ merged: true, hoverId: "7" });
		getCachedTooltipItems = entry => entry.hoverItemsById.get("7").map(item => item.row);
		updateMarkerLegend = positionTooltip = () => {};
		pane = key => ({ getAttribute: () => key });
		panes = { primary: pane("primary"), secondary: pane("secondary") };
		for (const key of ["primary", "secondary"]) currentLabelEntryByViewer.set(panes[key], { hoverItemsById: new Map([["7", [{ row: key + 1 }, { row: key + 2 }]]]) });
		click = key => { linkPress = undefined; togglePinnedTooltip({ clientX: 0, clientY: 0, currentTarget: panes[key] }); return pinnedTooltip ? pinnedTooltip.rows[0] : null; };
	`);
	assert.deepEqual(["primary", "secondary", "secondary", "secondary"].map(key => page.read(`click("${key}")`)), ["primary1", "secondary1", null, "secondary1"]);
});
