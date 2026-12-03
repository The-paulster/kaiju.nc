// The tool stripes in the editor gutter, drawn by the activated extension.
const test = require("node:test");
const assert = require("node:assert/strict");
const { vscode, configurationValues } = require("./helpers");
const { installFakeHost } = require("./fake-vscode-host");
const { TOOL_COLORS } = require("../src/MetaToolModel");
const machine = require("../src/MetaMachineMode");
const packageJson = require("../package.json");

const host = installFakeHost();
const { decorations } = host;
const SETTING = "kaijuNC.syntax.toolDecorations.enabled";

// Each stripe on the last shown editor: its colour and the lines it is on.
function stripes() {
	return [...decorations.values()]
		.filter(entry => entry.type.options.gutterIconPath && entry.ranges.length)
		.map(entry => ({
			color: /#(?!ffffff)[0-9a-f]{6}/i.exec(iconOf(entry.type))[0],
			lines: entry.ranges.map(item => item.range.start.line)
		}));
}

function iconOf(type) {
	return decodeURIComponent(type.options.gutterIconPath.toString());
}

async function show(source, name) {
	const document = host.makeTextDocument(source, name);
	await machine.setMachineMode(document, "mill");
	decorations.clear();
	const editor = await host.showEditor(document, 0);
	await settle();
	return editor;
}

// Longer than the update delay.
const settle = () => new Promise(resolve => setTimeout(resolve, 200));

test.before(() => {
	configurationValues.clear();
	host.activate();
});

test("every line of a tool's range has that tool's stripe, and lines before the first have none", async () => {
	await show("(START)\nT1 M6\nG0 X0\nT2 M6\nG0 X1\nT1 M6\nM30", "ranges.nc");
	assert.deepEqual(stripes(), [
		{ color: TOOL_COLORS[0], lines: [1, 2, 5, 6] },
		{ color: TOOL_COLORS[1], lines: [3, 4] }
	]);
});

test("the stripe's icon doesn't change", async () => {
	await show("T1 M6", "icon.nc");
	const [entry] = [...decorations.values()].filter(item => item.type.options.gutterIconPath && item.ranges.length);
	assert.equal(iconOf(entry.type), "data:image/svg+xml;utf8,"
		+ "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"18\" viewBox=\"0 -1 10 18\" shape-rendering=\"crispEdges\">"
		+ "<rect x=\"0\" y=\"-1\" width=\"10\" height=\"18\" fill=\"#ffffff\" fill-opacity=\"0.001\"/>"
		+ "<rect x=\"0\" y=\"-1\" width=\"4\" height=\"18\" fill=\"#8f4f4f\" fill-opacity=\"0.92\"/>"
		+ "</svg>");
	assert.deepEqual({ ...entry.type.options, gutterIconPath: "" }, { gutterIconPath: "", gutterIconSize: "contain", rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed },
		"a gutter icon only: no overview ruler or background colour");
});

test("stripes follow the setting", async () => {
	const syntax = vscode.workspace.getConfiguration("kaijuNC.syntax");
	try {
		await show("T1 M6\nG0 X0", "setting.nc");
		assert.equal(stripes().length, 1);
		await syntax.update("toolDecorations.enabled", false);
		await settle();
		assert.deepEqual(stripes(), []);
		await syntax.update("toolDecorations.enabled", true);
		await settle();
		assert.equal(stripes().length, 1);
	} finally {
		configurationValues.delete(SETTING);
	}
});

test("stripes follow edits", async () => {
	const editor = await show("T1 M6\nG0 X0", "edit.nc");
	const edited = host.makeTextDocument("G0 X0\nG0 X1\nT1 M6", "edit.nc");
	editor.document = edited;
	await host.fire("changeDocument", { document: edited, contentChanges: [{ range: new vscode.Range(0, 0, 0, 0), text: "" }] });
	await settle();
	assert.deepEqual(stripes(), [{ color: TOOL_COLORS[0], lines: [2] }]);
});

test("colours repeat after the last one, in a large program", async () => {
	const toolCount = TOOL_COLORS.length * 3;
	await show(Array.from({ length: toolCount * 200 }, (_, line) => line % 200 ? `G1 X${line}.` : `T${line / 200 + 1} M6`).join("\n"), "large.nc");
	assert.deepEqual(stripes().map(stripe => stripe.color).sort(), [...TOOL_COLORS].sort());
	assert.ok(stripes().every(stripe => stripe.lines.length === 600), "three tools of 200 lines share each colour");
});

test("other languages have no stripes", async () => {
	const document = host.makeTextDocument("T1 M6\nG0 X0", "plain.txt");
	document.languageId = "plaintext";
	decorations.clear();
	await host.showEditor(document, 0);
	await settle();
	assert.deepEqual(stripes(), []);
});

test("saved sections, the panel and their settings are gone", () => {
	const { commands, keybindings, configuration } = packageJson.contributes;
	assert.deepEqual([...commands, ...keybindings].filter(entry => /warpaint/i.test(entry.command)), []);
	assert.deepEqual(configuration.flatMap(section => Object.keys(section.properties || {})).filter(key => /warpaint/i.test(key)), []);
	assert.deepEqual([...host.registered.commands.keys()].filter(id => /warpaint/i.test(id)), []);
});
