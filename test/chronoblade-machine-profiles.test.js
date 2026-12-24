const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const vm = require('node:vm');
const { makeDocument, configurationValues, vscode } = require('./helpers');
const machine = require('../src/MetaMachineMode');
const trace = require('../src/MetaExecutionTrace');
const { getChronobladeOptions } = require('../src/kaijuChronoblade/options');
const { scriptsIn } = require('./example-webview-harness');

function setup() {
	configurationValues.clear();
	const stored = new Map();
	const context = { subscriptions: [], workspaceState: {
		get: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
		update: async (key, value) => stored.set(key, value)
	} };
	machine.initializeMachineMode(context);
	const filename = path.resolve(__dirname, '../src/kaijuChronoblade/webview.js');
	const loaded = new Module(filename, module);
	loaded.filename = filename;
	loaded.paths = Module._nodeModulePaths(path.dirname(filename));
	loaded._compile(fs.readFileSync(filename, 'utf8') + `
module.exports = {
 initialize(context) { chronobladeContext = context; },
 options: makeChronobladeOptions, save: saveDocumentChronobladeSettings,
 show: showChronobladePanel, refresh: refreshMachineModeChronoblade, live: refreshLiveChronoblade,
 state: () => chronobladeState
};`, filename);
	loaded.exports.initialize(context);
	return { context, report: loaded.exports };
}

function profile(id, settings = {}) {
	return { ...machine.GENERIC_MACHINE_PROFILE, id, label: id, machineMode: 'mill', ...settings };
}

test('reopened reports ignore old timing settings and discard overrides when controls are saved', async () => {
	const { context, report } = setup();
	const document = makeDocument('G0 X0\nG0 X100\nM5', { uri: 'reopened-timing.nc' });
	const old = { timingProfile: 'Measured', rapidRate: 1, toolChangeSeconds: 99, extraStationSeconds: 99,
		analysisMode: 'asWritten', showTraceLine: true, live: false, groupLabels: true };
	await context.workspaceState.update('kaijuChronoblade.settingsByDocument', { 'reopened-timing.nc': old, 'other.nc': { live: true } });
	for (const key of ['rapidRate', 'toolChangeSeconds', 'extraStationSeconds']) configurationValues.set(`kaijuNC.chronoblade.${key}`, 999);
	configurationValues.set('kaijuNC.chronoblade.timingProfiles', [{ name: 'Measured', rapidRate: 1, customTimes: { M5: 99 } }]);
	// Unassigned programs use Generic Machine's timing too.
	assert.equal(report.options(document).rapidRate, machine.GENERIC_MACHINE_PROFILE.rapidRate);
	assert.deepEqual(report.options(document).customEventTimes, {});
	await machine.saveMachineProfiles(document, [profile('shop', { rapidRate: 3000, toolChangeSeconds: 0, extraStationSeconds: 0, customTimes: { M5: 2 } })]);
	await machine.setDefaultMachineProfile(document, 'shop');
	const reopened = makeDocument(document.lineAt(0).text, { uri: document.uri.toString() });
	const options = report.options(reopened, old);
	assert.equal(options.rapidRate, 3000);
	assert.equal(options.toolChangeSeconds, 0);
	assert.equal(options.extraStationSeconds, 0);
	assert.deepEqual(options.customEventTimes, { M5: 2 });
	assert.equal(options.analysisMode, 'asWritten');
	assert.equal(options.groupLabels, true);
	await report.save(reopened, old);
	const saved = context.workspaceState.get('kaijuChronoblade.settingsByDocument');
	assert.deepEqual(saved['reopened-timing.nc'], { analysisMode: 'asWritten', showTraceLine: true, live: false, groupLabels: true });
	assert.deepEqual(saved['other.nc'], { live: true });
	const manifest = require('../package.json');
	for (const key of ['rapidRate', 'toolChangeSeconds', 'extraStationSeconds', 'timingProfiles']) {
		assert.ok(!manifest.contributes.configuration.some(section => Object.hasOwn(section.properties, `kaijuNC.chronoblade.${key}`)));
	}
});

// Runs the report's page, with just enough of a DOM, on the state a page before it saved.
function openPage(html, state) {
	const scripts = scriptsIn(html);
	const elements = new Map();
	const get = id => {
		if (!elements.has(id)) elements.set(id, { value: '', dataset: {}, scrollTop: 0, scrollLeft: 0, clientHeight: 350, innerHTML: '', listeners: {},
			checked: new RegExp(`id="${id}" type="checkbox" checked`).test(html), addEventListener(type, listener) { this.listeners[type] = listener; } });
		return elements.get(id);
	};
	get('chronoblade-data').textContent = scripts.find(({ tag }) => tag.includes('chronoblade-data')).body;
	vm.runInNewContext(scripts.find(({ body }) => body.includes('acquireVsCodeApi()')).body, {
		document: { getElementById: get, querySelectorAll: () => [] }, window: { addEventListener() {} },
		setTimeout: run => run(), clearTimeout() {},
		acquireVsCodeApi: () => ({ getState: () => state, setState: value => { state = JSON.parse(JSON.stringify(value)); }, postMessage() {} })
	});
	return {
		get, state: () => state,
		check: (id, checked) => { get(id).checked = checked; get(id).listeners.change(); },
		scroll: top => { get('chronobladeTableWrap').scrollTop = top; get('chronobladeTableWrap').listeners.scroll(); },
		clickLabel: name => {
			const [, sectionId] = new RegExp(`data-section-id="([^"]*)">(?:(?!</tr>).)*<code>${name}</code>`).exec(get('chronobladeTableBody').innerHTML);
			get('chronobladeTableBody').listeners.click({ target: { closest: selector => selector === '.label-row' ? { dataset: { sectionId } } : null } });
		},
		collapsed: () => [...get('chronobladeTableBody').innerHTML.matchAll(/aria-expanded="false"(?:(?!<\/tr>).)*<code>(.*?)<\/code>/g)].map(match => match[1])
	};
}

test('a Live refresh leaves the editor split alone, and redraws an As written report whatever Trace says', async () => {
	const { report } = setup();
	const layouts = [];
	const posted = [];
	const panel = { webview: { onDidReceiveMessage() {}, html: '', postMessage: async message => posted.push(message) }, onDidDispose() {}, reveal() {} };
	vscode.ViewColumn = { Beside: 2 };
	vscode.window.createWebviewPanel = () => panel;
	vscode.commands = { async executeCommand(id, layout) {
		if (id === 'vscode.setEditorLayout') layouts.push(layout);
		return id === 'vscode.getEditorLayout' ? { orientation: 0, groups: [{ size: 0.5 }, { size: 0.5 }] } : undefined;
	} };
	const shownTotal = () => /data-significant-figures>([^<]*)<\/div>/.exec(panel.webview.html)[1];
	let version = 0;
	const edit = async source => {
		const document = makeDocument(source, { uri: 'live-report.nc', version: ++version });
		vscode.window.visibleTextEditors = [{ document, selection: { isEmpty: true } }];
		trace.scheduleExecutionTrace(document);
		while (trace.getExecutionTrace(document).status === 'running') await new Promise(resolve => setTimeout(resolve, 10));
		return document;
	};
	const program = (x, extra = '') => `G21 G17 G90 G94\nG1 X0. Y0. Z0. F100.\nG1 X${x}.\n${extra}M30`;
	let document = await edit(program(100));
	await machine.setMachineMode(document, 'mill');
	const show = analysisMode => report.show(vscode.window.visibleTextEditors[0], 'whole', getChronobladeOptions(document, { analysisMode, live: true }));
	await show('asWritten');
	assert.deepEqual([shownTotal(), layouts.length], ['1 m 0.0 s', 1]);
	document = await edit(program(200, 'M98 P7777\n'));
	await report.live(document);
	assert.deepEqual([shownTotal(), layouts.length, posted.length], ['2 m 0.0 s', 1, 0]);
	await show('trace');
	document = await edit(program(300, 'M98 P7777\n'));
	await report.live(document);
	assert.deepEqual([shownTotal(), layouts.length, posted.map(message => message.type)], ['2 m 0.0 s', 1, ['liveTraceWarning']]);
	assert.ok(!Object.keys(require.cache).some(file => file.includes('kaijuDecomposition')), 'the report needs no Decomposition');
});

test('a refreshed report keeps its toggles, collapsed labels and place for the same program', async () => {
	const { report } = setup();
	const panel = { webview: { onDidReceiveMessage() {}, html: '' }, onDidDispose() {}, reveal() {} };
	vscode.ViewColumn = { Beside: 2 };
	vscode.window.createWebviewPanel = () => panel;
	vscode.commands = { async executeCommand() {} };
	const render = async (uri, lines) => {
		const document = makeDocument(['G21 G94', ...lines, 'M30'].join('\n'), { uri });
		await report.show({ document, selection: { isEmpty: true } }, 'whole', getChronobladeOptions(document, { analysisMode: 'asWritten' }));
		return panel.webview.html;
	};
	const lines = ['N10', 'G1 X1. F100.', 'N20', 'G1 X2.', 'N30', 'G1 X3.'];
	const page = openPage(await render('kept.nc', lines));
	assert.deepEqual([page.get('hideZeroTimeLabels').checked, page.get('significantFigures').checked], [true, false]);
	page.check('hideZeroTimeLabels', false);
	page.check('significantFigures', true);
	page.clickLabel('N20');
	page.scroll(35);
	const read = ({ get, collapsed }) => [get('hideZeroTimeLabels').checked, get('significantFigures').checked, get('chronobladeTableWrap').scrollTop, collapsed()];
	assert.deepEqual(read(openPage(await render('kept.nc', ['N5', 'G1 X0.5 F100.', ...lines]), page.state())), [false, true, 35, ['N20']]);
	assert.deepEqual(read(openPage(await render('another.nc', lines), page.state())), [true, false, 0, []]);
});

test('machine edits and switches refresh report timing; Edit opens the source machine when another file is active', async () => {
	const { report } = setup();
	const source = makeDocument('G0 X0\nG0 X100\nM5', { uri: 'source-timing.nc' });
	const other = makeDocument('G0 X1', { uri: 'other-timing.nc' });
	await machine.saveMachineProfiles(source, [profile('first', { rapidRate: 1000 }), profile('second', { rapidRate: 2000 })]);
	await machine.setMachineProfile(source, 'first');
	let receive;
	const commands = [];
	const panel = { webview: { onDidReceiveMessage(handler) { receive = handler; }, html: '' }, onDidDispose() {}, reveal() {} };
	vscode.ViewColumn = { Beside: 2 };
	vscode.window.createWebviewPanel = () => panel;
	vscode.commands = { async executeCommand(...args) { commands.push(args); } };
	const editor = { document: source, selection: { isEmpty: true } };
	vscode.window.activeTextEditor = editor;
	vscode.window.visibleTextEditors = [editor];
	vscode.workspace.textDocuments = [source, other];
	await report.show(editor, 'whole', getChronobladeOptions(source, { analysisMode: 'asWritten' }));
	await report.save(source, { analysisMode: 'asWritten', groupLabels: true });
	await machine.saveMachineProfiles(source, [profile('first', { rapidRate: 4000, customTimes: { M5: 3 } }), profile('second', { rapidRate: 2000 })]);
	await report.refresh(source);
	assert.equal(report.state().options.rapidRate, 4000);
	assert.deepEqual(report.state().options.customEventTimes, { M5: 3 });
	assert.equal(report.state().options.groupLabels, true);
	assert.match(panel.webview.html, /<output[^>]*>4000<\/output>/);
	await machine.setMachineProfile(source, 'second');
	await report.refresh(source);
	assert.equal(report.state().options.rapidRate, 2000);
	assert.deepEqual(report.state().options.customEventTimes, {});
	vscode.window.activeTextEditor = { document: other };
	vscode.window.visibleTextEditors = [];
	await receive({ type: 'editMachineTiming' });
	assert.deepEqual(commands.at(-1), ['kaijuNC.machineProfiles.manage', { document: source, tab: 'timing' }]);
});
