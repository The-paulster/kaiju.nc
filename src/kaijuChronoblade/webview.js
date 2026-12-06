// Role: render and run KAIJU Chronoblade cycle-time reports. Keep shared
// motion interpretation in MetaMotionEngine.js and machine defaults in
// MetaMachineMode.js.
const { makeWebviewNonce, escapeScriptJson } = require("../MetaWebviewSecurity");
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { localizeWebviewHtml } = require("../MetaWebviewLocalization");
const { AXIS_COLORS } = require("../MetaPalette");
const {
	analyzeChronobladeRange,
	formatNumber,
	formatTime
} = require("../MetaMotionEngine");
const {
	getDetailedExecutionTrace,
	getExecutionTrace,
	onDidChangeExecutionTrace,
	scheduleExecutionTrace,
	attachTraceOutputLines
} = require("../MetaExecutionTrace");
const { decomposeDocument } = require("../kaijuDecomposition");
const { onDidChangeMachineMode, onDidChangeWorkOffsets } = require("../MetaMachineMode");
const { getChronobladeOptions } = require("./options");

const { createReportSource } = require("../MetaReportSource");

const PROFILE_UNAVAILABLE_STRINGS = Object.freeze([
	"Machine unavailable",
	"Time analysis is unavailable until the machine is repaired or another machine is chosen.",
	"Open Machines"
]);

const CHRONOBLADE_STRINGS = Object.freeze([
	"Extra station",
	"Additional time for each turret station beyond an adjacent tool swap, in seconds.",
	"G0 rate",
	"Base rapid rate in program units per minute. Machine axis rates take precedence; this rate supplies unspecified X/Y/Z rates.",
	"Tool swap",
	"Base time added for each tool change, in seconds.",
	"Motion",
	"As written",
	"Line",
	"Source",
	"⚠ TRACE WARNING",
	"Machine",
	"Edit",
	"Edit machine profile timings.",
	"Live",
	"Trim zeros",
	"Hide zero labels",
	"Group labels",
	"Show values without insignificant trailing fractional zeros while retaining a decimal point.",
	"Hide N-label sections whose total estimated time is zero. Sections with untimed operations stay visible.",
	"Combine consecutive repeated N-label sections or label sequences. Expand a group to inspect every execution occurrence.",
	"Collapse this label section",
	"Tool change",
	"unknown",
	"No motion or tool-change rows found.",
	"Code",
	"Start",
	"End",
	"G1 rotary C moves use controller feed length: 1 C degree = 1 linear unit. This is not physical cutter travel.",
	"Feed",
	"Spindle",
	"RPM Used",
	"Time",
	"Total",
	"Distance"
]);

const chronobladeSource = createReportSource();
let chronobladePanel;
let chronobladeState;
let chronobladeContext;

function registerChronobladeWebview(context) {
	chronobladeContext = context;
	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(event => chronobladeSource.noteEdit(event)),
		vscode.commands.registerCommand("kaijuNC.chronoblade", async () => {
			await runChronoblade();
		}),
		onDidChangeExecutionTrace(document => {
			void refreshLiveChronoblade(document);
		}),
		onDidChangeMachineMode(document => {
			void refreshMachineModeChronoblade(document);
		}),
		onDidChangeWorkOffsets(document => {
			void refreshMachineModeChronoblade(document);
		})
	);
}

async function runChronoblade() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before running Chronoblade."));
		return;
	}

	const mode = editor.selection && !editor.selection.isEmpty ? "selection" : "whole";
	const options = makeChronobladeOptions(editor.document);

	await showChronobladePanel(editor, mode, options);
}

async function showChronobladePanel(editor, mode, options) {
	chronobladeSource.capture(editor);
	chronobladeState = { documentUriText: editor.document.uri.toString(), mode, options };
	if (!chronobladePanel) {
		chronobladePanel = vscode.window.createWebviewPanel(
			"kaijuChronoblade",
			"KAIJU Chronoblade",
			vscode.ViewColumn.Beside,
			{
				enableScripts: true,
				retainContextWhenHidden: true
			}
		);

		chronobladePanel.onDidDispose(() => {
			chronobladePanel = undefined;
			chronobladeState = undefined;
			chronobladeSource.clear();
		});

		chronobladePanel.webview.onDidReceiveMessage(async message => {
			if (!message) return;
			if (message.type === "editMachineTiming" || message.type === "openProfiles") {
				const document = getChronobladeSourceEditor()?.document;
				if (document) await vscode.commands.executeCommand("kaijuNC.machineProfiles.manage", { document, tab: "timing" });
				return;
			}
			if (!["setChronobladeAnalysis", "setChronobladeLive", "setChronobladeGroupLabels"].includes(message.type)) return;
			const sourceEditor = getChronobladeSourceEditor();
			if (!sourceEditor) {
				vscode.window.showWarningMessage(vscode.l10n.t("The program this Chronoblade report shows is closed. Open it and run Chronoblade again."));
				return;
			}
			await saveDocumentChronobladeSettings(sourceEditor.document, message.options || {});
			const nextOptions = makeChronobladeOptions(sourceEditor.document, message.options || {});
			chronobladeState = { documentUriText: sourceEditor.document.uri.toString(), mode: chronobladeState.mode, options: nextOptions };
			if (nextOptions.live) scheduleExecutionTrace(sourceEditor.document);
			if (message.type !== "setChronobladeLive" && message.type !== "setChronobladeGroupLabels") await renderChronobladePanel(sourceEditor, chronobladeState.mode, nextOptions);
		});

	} else {
		chronobladePanel.reveal(vscode.ViewColumn.Beside);
	}

	await renderChronobladePanel(editor, mode, options);
}

// Shown instead of the report while the machine or its codes can't be loaded.
function renderProfileUnavailableHtml(profileError) {
	const nonce = makeWebviewNonce();
	const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><style>body{font:13px var(--vscode-font-family);color:var(--vscode-foreground);padding:8px 16px;max-width:60em;}h2{font-weight:600;}button{font:inherit;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:1px solid var(--vscode-button-border,transparent);border-radius:2px;padding:4px 12px;cursor:pointer;}button:hover{background:var(--vscode-button-hoverBackground);}button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px;}</style></head><body><h2>Machine unavailable</h2><p>${escapeHtml(profileError)}</p><p>Time analysis is unavailable until the machine is repaired or another machine is chosen.</p><button id="openProfiles">Open Machines</button><script nonce="${nonce}">const api=acquireVsCodeApi();document.getElementById('openProfiles').addEventListener('click',()=>api.postMessage({type:'openProfiles'}));</script></body></html>`;
	return localizeWebviewHtml(html, PROFILE_UNAVAILABLE_STRINGS, vscode.l10n.bundle);
}

async function renderChronobladePanel(editor, mode, options) {
	if (options.profileError) {
		chronobladePanel.webview.html = renderProfileUnavailableHtml(options.profileError);
		return;
	}
	const range = mode === "selection" ? chronobladeSource.getSelectedRange(editor.document) : undefined;

	if (mode === "selection" && !range) {
		vscode.window.showWarningMessage(vscode.l10n.t("Select a G-code section before sending the selection to Chronoblade."));
		return;
	}

	const traceResult = options.analysisMode === "trace" ? await getChronobladeTrace(editor.document) : undefined;
	const analysisOptions = traceResult && isUsableChronobladeTrace(traceResult.trace)
		? Object.assign({}, options, { executionTrace: traceResult.trace })
		: options;
	const result = analyzeChronobladeRange(editor.document, range, analysisOptions);
	result.traceWarning = traceResult && traceResult.warning;

	chronobladePanel.title = "KAIJU Chronoblade";
	chronobladePanel.webview.html = renderChronobladeHtml(options, result);
	await compactChronobladePanelEditorGroup(options);
}

async function refreshLiveChronoblade(document) {
	if (!chronobladePanel || !chronobladeState || !document || document.uri.toString() !== chronobladeState.documentUriText || !chronobladeState.options.live) return;
	const trace = getExecutionTrace(document);
	if (!trace || trace.status === "running") return;
	if (!isUsableChronobladeTrace(trace)) {
		if (chronobladeState.options.analysisMode === "trace") showChronobladeLiveWarning(trace);
		return;
	}
	const editor = getChronobladeSourceEditor();
	if (!editor || editor.document.uri.toString() !== chronobladeState.documentUriText) return;
	const options = makeChronobladeOptions(editor.document, chronobladeState.options);
	chronobladeState = { documentUriText: editor.document.uri.toString(), mode: chronobladeState.mode, options };
	await renderChronobladePanel(editor, chronobladeState.mode, options);
}

async function refreshMachineModeChronoblade(document) {
	if (!chronobladePanel || !chronobladeState || !document || document.uri.toString() !== chronobladeState.documentUriText) return;
	const editor = getChronobladeSourceEditor();
	if (!editor || editor.document.uri.toString() !== document.uri.toString()) return;
	const options = makeChronobladeOptions(document);
	chronobladeState = { documentUriText: document.uri.toString(), mode: chronobladeState.mode, options };
	await renderChronobladePanel(editor, chronobladeState.mode, options);
}

function showChronobladeLiveWarning(trace) {
	if (!chronobladePanel || !trace) return;
	const details = [vscode.l10n.t("The newest Trace is {0}.", trace.status)];
	for (const problem of trace.problems || []) details.push(vscode.l10n.t("Line {0}: {1}", Number(problem.lineNumber) + 1, localizeMetaText(problem.message, vscode.l10n.bundle)));
	void chronobladePanel.webview.postMessage({ type: "liveTraceWarning", warning: details.join("\n") });
}

async function getChronobladeTrace(document) {
	const trace = getDetailedExecutionTrace(document, { includeDecompositionData: true });
	const decomposition = isUsableChronobladeTrace(trace)
		? await decomposeDocument(document, { promptForUnknownMacros: false, executionTrace: trace })
		: undefined;
	if (decomposition) attachTraceOutputLines(trace, decomposition.decompositionLines);
	const assumedWarning = trace?.status === "assumed"
		? trace.assumedEmpty.size
			? vscode.l10n.t("Trace used assumed macro values.")
			: vscode.l10n.t("Trace used assumed-zero macro values.")
		: "";
	return {
		trace,
		warning: !isUsableChronobladeTrace(trace)
			? vscode.l10n.t("Trace is {0}; showing as-written timing.", trace.status)
			: assumedWarning
	};
}

function isUsableChronobladeTrace(trace) {
	return trace && (trace.status === "ready" || trace.status === "assumed");
}

function getChronobladeSourceEditor() {
	return chronobladeSource.get();
}

function getChronobladeDocumentKey(document) {
	return document && document.uri ? document.uri.toString() : "";
}

function getDocumentChronobladeSettings(document) {
	const all = chronobladeContext && chronobladeContext.workspaceState ? chronobladeContext.workspaceState.get("kaijuChronoblade.settingsByDocument", {}) : {};
	return Object.assign({}, all[getChronobladeDocumentKey(document)] || {});
}

async function saveDocumentChronobladeSettings(document, rawSettings) {
	if (!chronobladeContext || !chronobladeContext.workspaceState) return;
	const all = Object.assign({}, chronobladeContext.workspaceState.get("kaijuChronoblade.settingsByDocument", {}));
	// Save only report controls; obsolete timing overrides are dropped on the next save.
	all[getChronobladeDocumentKey(document)] = {
		analysisMode: rawSettings.analysisMode === "trace" ? "trace" : "asWritten",
		showTraceLine: rawSettings.showTraceLine === true,
		live: rawSettings.live === true,
		groupLabels: rawSettings.groupLabels === true
	};
	await chronobladeContext.workspaceState.update("kaijuChronoblade.settingsByDocument", all);
}

function makeChronobladeOptions(document, rawOptions = {}) {
	return getChronobladeOptions(document, Object.assign({}, getDocumentChronobladeSettings(document), rawOptions));
}

async function compactChronobladePanelEditorGroup(options) {
	const compactPanelWidth = options.compactPanelWidth;

	try {
		const layout = await vscode.commands.executeCommand("vscode.getEditorLayout");

		if (!isSimpleSideBySideLayout(layout)) {
			return;
		}

		await vscode.commands.executeCommand("vscode.setEditorLayout", {
			orientation: 0,
			groups: [
				{ size: 1 - compactPanelWidth },
				{ size: compactPanelWidth }
			]
		});
	} catch {
		// Editor layout commands are best-effort; the report still works without resizing.
	}
}

function isSimpleSideBySideLayout(layout) {
	return layout
		&& layout.orientation === 0
		&& Array.isArray(layout.groups)
		&& layout.groups.length === 2
		&& layout.groups.every(group => !Array.isArray(group.groups));
}

function renderChronobladeHtml(options, result) {
	const nonce = makeWebviewNonce();
	const summary = result.summary;

	const html = `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
	<style>
		html,
		body {
			height: 100%;
		}

		body {
			font-family: var(--vscode-font-family);
			color: var(--vscode-foreground);
			background: var(--vscode-editor-background);
			margin: 0;
			padding: 2px 16px 16px;
			box-sizing: border-box;
			display: flex;
			flex-direction: column;
		}

		.empty,
		.note {
			color: var(--vscode-descriptionForeground);
			font-size: 12px;
		}

		.controls {
			display: flex;
			align-items: flex-start;
			gap: 10px;
			margin: 8px 0 10px;
		}

		.timing-controls {
			display: grid;
			gap: 6px;
			flex: 0 0 188px;
		}

		label.timing-control {
			display: grid;
			grid-template-columns: 84px 96px;
			align-items: center;
			gap: 8px;
		}

		.machine-name {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.timing-control output {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.profile-picker {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 3px;
		}

		.profile-picker button {
			padding: 2px 4px;
			font-size: 11px;
		}

		label {
			display: grid;
			gap: 4px;
			font-size: 12px;
			color: var(--vscode-descriptionForeground);
		}

		input,
		select {
			box-sizing: border-box;
			width: 100%;
			color: var(--vscode-input-foreground);
			background: var(--vscode-input-background);
			border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
			padding: 5px 6px;
		}

		button {
			color: var(--vscode-button-foreground);
			background: var(--vscode-button-background);
			border: 0;
			border-radius: 4px;
			padding: 6px 10px;
			cursor: pointer;
		}

		button:hover {
			background: var(--vscode-button-hoverBackground);
		}

		.summary {
			display: grid;
			grid-template-columns: repeat(4, minmax(88px, 1fr));
			gap: 8px;
			min-width: 0;
			flex: 1 1 360px;
		}

		.settings-controls {
			display: flex;
			align-items: flex-start;
			gap: 10px;
			flex: 0 0 auto;
		}

		.settings-primary {
			display: grid;
			grid-template-columns: 188px 142px;
			gap: 6px 10px;
		}

		.profile-control {
			display: grid;
			grid-template-columns: 84px minmax(0, 1fr);
			align-items: center;
			gap: 8px;
			grid-column: 1 / -1;
			font-size: 12px;
			color: var(--vscode-descriptionForeground);
		}

		.metric {
			border: 1px solid var(--vscode-panel-border);
			border-radius: 6px;
			padding: 8px;
		}

		.metric-value {
			font-size: 14px;
			font-weight: 600;
			white-space: nowrap;
		}

		.metric-label {
			color: var(--vscode-descriptionForeground);
			font-size: 11px;
			margin-top: 2px;
			white-space: nowrap;
		}

		.report-toggles {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
			flex: 0 0 132px;
			margin: 0;
		}

		.analysis-controls {
			display: grid;
			align-content: start;
			gap: 6px;
			flex: 0 0 142px;
		}

		label.analysis-control {
			display: grid;
			grid-template-columns: 40px 96px;
			align-items: center;
			gap: 6px;
		}

		.checkbox {
			display: flex;
			align-items: center;
			gap: 6px;
			min-height: 28px;
			white-space: nowrap;
		}

		.trace-warning {
			color: var(--vscode-editorWarning-foreground);
			font-size: 11px;
			white-space: nowrap;
		}

		.table-wrap {
			overflow: auto;
			flex: 1 1 auto;
			min-height: 0;
			border-top: 1px solid var(--vscode-panel-border);
		}

		.chronoblade-spacer td {
			border: 0;
			padding: 0;
			height: var(--chronoblade-spacer-height, 0px);
		}

		#chronobladeTableBody tr.chronoblade-spacer {
			height: 0;
		}

		table {
			width: max-content;
			min-width: 100%;
			border-collapse: collapse;
			table-layout: auto;
			font-size: 12px;
		}

		th {
			position: sticky;
			top: 0;
			background: var(--vscode-editor-background);
			color: var(--vscode-descriptionForeground);
			text-align: left;
			font-size: 11px;
			text-transform: uppercase;
			z-index: 1;
		}

		th,
		td {
			border-bottom: 1px solid var(--vscode-panel-border);
			padding: 7px 10px 7px 0;
			vertical-align: top;
			white-space: nowrap;
		}

		#chronobladeTableBody tr {
			height: 35px;
		}

		th.tool-marker-header,
		td.tool-marker-cell {
			width: 4px;
			min-width: 4px;
			max-width: 4px;
			padding: 0;
		}

		th.tool-marker-gap,
		td.tool-marker-gap {
			width: 6px;
			min-width: 6px;
			max-width: 6px;
			padding: 0;
		}

		tr.label-row td,
		tr.group-row td {
			background: var(--vscode-editor-inactiveSelectionBackground);
			color: var(--vscode-descriptionForeground);
			font-weight: 600;
		}

		tr.group-row td {
			background: var(--vscode-list-hoverBackground);
		}

		tr.label-row,
		tr.group-row {
			cursor: pointer;
		}

		.section-group.is-collapsed .section-content {
			display: none;
		}

		body.hide-zero-time-labels .section-group[data-zero-time="true"] {
			display: none;
		}

		.section-toggle {
			display: block;
			width: 100%;
			padding: 0;
			color: inherit;
			background: transparent;
			border: 0;
			border-radius: 0;
			font: inherit;
			text-align: left;
		}

		.section-toggle:hover {
			background: transparent;
			text-decoration: underline;
		}

		.group-toggle {
			display: flex;
			align-items: center;
			min-width: 0;
		}

		.group-label-names {
			display: block;
			min-width: 0;
			max-width: min(55vw, 80ch);
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;
		}

		.group-repeat-count {
			flex: none;
			margin-left: 0.5em;
		}

		.section-chevron {
			display: inline-block;
			width: 1.25em;
			text-decoration: none;
		}

		.line-column,
		.line-cell,
		.code-column,
		.instruction-cell {
			text-align: center;
		}

		.position-cell {
		}
		.position-cell .coord {
			margin-right: 0.45ch;
		}

		.position-cell .axis-x {
			color: ${AXIS_COLORS.x};
		}

		.position-cell .axis-y {
			color: ${AXIS_COLORS.y};
		}

		.position-cell .axis-z {
			color: ${AXIS_COLORS.z};
		}

		.position-cell .axis-c {
			color: #C678DD;
		}

		.position-cell .axis-letter {
			font-weight: 700;
		}

		code {
			font-family: var(--vscode-editor-font-family);
			background: var(--vscode-textCodeBlock-background);
			padding: 1px 4px;
			border-radius: 3px;
		}

		@media (max-width: 720px) {
			.controls {
				align-items: stretch;
				flex-direction: column;
			}

			.summary {
				flex: 0 0 auto;
			}

		}
	</style>
</head>
<body>
	<section class="controls">
		<section class="summary">
			${renderTotalMetric(summary)}
			${renderMetric(vscode.l10n.t("Cutting"), formatChronobladeMetricTime(summary.cuttingTimeSeconds))}
			${renderMetric("G0", formatChronobladeMetricTime(summary.rapidTimeSeconds), vscode.l10n.t("Total estimated G0 rapid-traverse time."))}
			${renderMetric(vscode.l10n.t("Dwell"), formatChronobladeMetricTime(summary.dwellTimeSeconds))}
			${renderMetric(vscode.l10n.t("Tool"), formatChronobladeMetricTime(summary.toolTimeSeconds))}
			${renderMetric(vscode.l10n.t("Distance"), formatNumber(summary.totalDistance, options.humanFormat), vscode.l10n.t("Total reported path distance. G1 rotary C moves use controller feed length: 1 C degree = 1 linear unit."))}
			${renderMetric(vscode.l10n.t("Cut distance"), formatNumber(summary.cuttingDistance, options.humanFormat), vscode.l10n.t("Total non-G0 path distance. G1 rotary C moves use controller feed length: 1 C degree = 1 linear unit."))}
			${renderMetric(vscode.l10n.t("Other"), formatChronobladeMetricTime(summary.otherTimeSeconds), vscode.l10n.t("Time from custom M-code entries in the active machine profile."))}
		</section>
		<div class="settings-controls">
			<div class="settings-primary">
			<div class="timing-controls">
				<label class="timing-control">Extra station
					<output title="Additional time for each turret station beyond an adjacent tool swap, in seconds.">${escapeHtml(options.extraStationSeconds)}</output>
				</label>
				<label class="timing-control">G0 rate
					<output title="Base rapid rate in program units per minute. Machine axis rates take precedence; this rate supplies unspecified X/Y/Z rates.">${escapeHtml(options.rapidRate)}</output>
				</label>
				<label class="timing-control">Tool swap
					<output title="Base time added for each tool change, in seconds.">${escapeHtml(options.toolChangeSeconds)}</output>
				</label>
			</div>
			<div class="analysis-controls">
				<label class="analysis-control">Motion
				<select id="analysisMode">
					<option value="trace"${options.analysisMode === "trace" ? " selected" : ""}>Trace</option>
					<option value="asWritten"${options.analysisMode === "asWritten" ? " selected" : ""}>As written</option>
				</select>
			</label>
				<label class="analysis-control">Line
				<select id="lineData"${options.analysisMode === "asWritten" ? " disabled" : ""}>
					<option value="source"${!options.showTraceLine ? " selected" : ""}>Source</option>
					<option value="trace"${options.showTraceLine ? " selected" : ""}>Trace</option>
				</select>
			</label>
				${result.traceWarning ? `<span class="trace-warning" title="${escapeAttribute(result.traceWarning)}">⚠ TRACE WARNING</span>` : ""}
				<span id="liveWarning" class="trace-warning" hidden></span>
			</div>
			<div class="profile-control"><span>Machine</span>
				<div class="profile-picker"><span class="machine-name" title="${escapeAttribute(localizeMetaText(options.machineProfileLabel, vscode.l10n.bundle))}">${escapeHtml(localizeMetaText(options.machineProfileLabel, vscode.l10n.bundle))}</span><button id="editMachineTiming" type="button" title="Edit machine profile timings.">Edit</button></div>
			</div>
			</div>
			<div class="report-toggles">
			<label class="checkbox"><input id="live" type="checkbox"${options.live ? " checked" : ""}> Live</label>
			<label class="checkbox" title="Show values without insignificant trailing fractional zeros while retaining a decimal point."><input id="significantFigures" type="checkbox"${options.significantFiguresOnly ? " checked" : ""}> Trim zeros</label>
			<label class="checkbox" title="Hide N-label sections whose total estimated time is zero. Sections with untimed operations stay visible."><input id="hideZeroTimeLabels" type="checkbox"${options.hideZeroTimeLabels ? " checked" : ""}> Hide zero labels</label>
			<label class="checkbox" title="Combine consecutive repeated N-label sections or label sequences. Expand a group to inspect every execution occurrence."><input id="groupLabels" type="checkbox"${options.groupLabels ? " checked" : ""}> Group labels</label>
			</div>
		</div>
	</section>

	${renderRows(result.rows, options.humanFormat)}
	<script nonce="${nonce}" type="application/json" id="chronoblade-data">${escapeScriptJson({ rows: result.rows, humanFormat: options.humanFormat, lineData: options.showTraceLine ? "trace" : "source" })}</script>

	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		const chronobladeData = JSON.parse(document.getElementById("chronoblade-data").textContent);
		const significantFiguresInput = document.getElementById("significantFigures");
		const hideZeroTimeLabelsInput = document.getElementById("hideZeroTimeLabels");
		const groupLabelsInput = document.getElementById("groupLabels");
		const analysisModeSelect = document.getElementById("analysisMode");
		const lineDataSelect = document.getElementById("lineData");
		const liveInput = document.getElementById("live");
		const editMachineTimingButton = document.getElementById("editMachineTiming");
		const tableWrap = document.getElementById("chronobladeTableWrap");
		const tableBody = document.getElementById("chronobladeTableBody");
		const ROW_HEIGHT = 35;
		const ROW_OVERSCAN = 14;
		const collapsedSections = new Set();
		const expandedGroups = new Set();
		let visibleRows = [];
		const formatSignificantFigures = value => value.replace(/(-?\\d+)\\.(\\d+)/g, (_match, whole, fraction) => whole + "." + fraction.replace(/0+$/, ""));
		const updateSignificantFigures = () => {
			document.querySelectorAll("[data-significant-figures]").forEach(element => {
				const fullValue = element.dataset.fullValue || element.textContent;
				element.dataset.fullValue = fullValue;
				element.textContent = significantFiguresInput.checked ? formatSignificantFigures(fullValue) : fullValue;
			});
			renderVirtualRows();
		};
		const updateZeroTimeLabels = () => {
			rebuildVisibleRows();
		};

		significantFiguresInput.addEventListener("change", updateSignificantFigures);
		hideZeroTimeLabelsInput.addEventListener("change", updateZeroTimeLabels);
		groupLabelsInput.addEventListener("change", () => {
			rebuildVisibleRows();
			vscode.postMessage({ type: "setChronobladeGroupLabels", options: collectAnalysisOptions() });
		});
		const collectAnalysisOptions = () => ({ analysisMode: analysisModeSelect.value, showTraceLine: lineDataSelect.value === "trace", live: liveInput.checked, groupLabels: groupLabelsInput.checked });
		analysisModeSelect.addEventListener("change", () => {
			if (analysisModeSelect.value === "asWritten") lineDataSelect.value = "source";
			vscode.postMessage({ type: "setChronobladeAnalysis", options: collectAnalysisOptions() });
		});
		lineDataSelect.addEventListener("change", () => vscode.postMessage({ type: "setChronobladeAnalysis", options: collectAnalysisOptions() }));
		liveInput.addEventListener("change", () => vscode.postMessage({ type: "setChronobladeLive", options: collectAnalysisOptions() }));
		editMachineTimingButton.addEventListener("click", () => vscode.postMessage({ type: "editMachineTiming" }));
		window.addEventListener("message", event => {
			const message = event.data;
			if (!message || message.type !== "liveTraceWarning") return;
			const warning = String(message.warning || "");
			const element = document.getElementById("liveWarning");
			if (!warning || !element) return;
			element.textContent = "⚠ TRACE WARNING";
			element.title = warning;
			element.hidden = false;
		});
		updateSignificantFigures();
		updateZeroTimeLabels();

		tableBody?.addEventListener("click", event => {
			const groupRow = event.target.closest(".group-row");
			if (groupRow) {
				const groupId = groupRow.dataset.groupId;
				if (expandedGroups.has(groupId)) expandedGroups.delete(groupId);
				else expandedGroups.add(groupId);
				rebuildVisibleRows();
				return;
			}
			const labelRow = event.target.closest(".label-row");
			if (!labelRow) {
				return;
			}

			const sectionId = Number(labelRow.dataset.sectionId);
			if (!Number.isFinite(sectionId)) return;
			if (collapsedSections.has(sectionId)) collapsedSections.delete(sectionId);
			else collapsedSections.add(sectionId);
			rebuildVisibleRows();
		});

		tableWrap?.addEventListener("scroll", renderVirtualRows);
		window.addEventListener("resize", renderVirtualRows);

		function rebuildVisibleRows() {
			const sections = [];
			const prefixRows = [];
			let activeSectionId = -1;
			let activeSection;
			let accumulatedTimeSeconds = 0;
			let accumulatedLabelTimeSeconds = 0;

			for (const row of chronobladeData.rows || []) {
				if (row.type === "label") {
					activeSectionId++;
					if (Number.isFinite(row.labelTotalTimeSeconds)) accumulatedLabelTimeSeconds += row.labelTotalTimeSeconds;
					activeSection = {
						label: { kind: "label", row, sectionId: activeSectionId, accumulatedLabelTimeSeconds },
						rows: [],
						hidden: hideZeroTimeLabelsInput.checked && !row.labelUnknownTimeRows && Math.abs(Number(row.labelTotalTimeSeconds) || 0) < 0.000000001
					};
					sections.push(activeSection);
					continue;
				}

				if (Number.isFinite(row.timeSeconds)) accumulatedTimeSeconds += row.timeSeconds;
				const entry = { kind: "row", row, accumulatedTimeSeconds };
				if (activeSection) activeSection.rows.push(entry);
				else prefixRows.push(entry);
			}

			const nextRows = prefixRows;
			const appendSection = section => {
				nextRows.push(section.label);
				if (!collapsedSections.has(section.label.sectionId)) {
					for (const row of section.rows) nextRows.push(row);
				}
			};
			const visibleSections = sections.filter(section => !section.hidden);
			const groups = groupLabelsInput.checked ? groupRepeatedLabelSections(visibleSections) : visibleSections;
			for (const item of groups) {
				if (item.kind !== "group") {
					appendSection(item);
					continue;
				}
				nextRows.push(item);
				if (expandedGroups.has(item.id)) for (const section of item.sections) appendSection(section);
			}
			visibleRows = nextRows;
			if (tableWrap) tableWrap.scrollTop = Math.min(tableWrap.scrollTop, Math.max(0, visibleRows.length * ROW_HEIGHT - tableWrap.clientHeight));
			renderVirtualRows();
		}

		function groupRepeatedLabelSections(sections) {
			const keys = sections.map(section => {
				const row = section.label.row;
				return String(row.sourceLineNumber || row.lineNumber) + ":" + row.instruction;
			});
			const groups = [];
			for (let index = 0; index < sections.length;) {
				let bestLength = 0, bestRepeats = 0, bestCoverage = 0;
				const maxLength = Math.min(32, Math.floor((sections.length - index) / 2));
				for (let length = 1; length <= maxLength; length++) {
					let matching = true;
					for (let offset = 0; offset < length; offset++) {
						if (keys[index + offset] !== keys[index + length + offset]) { matching = false; break; }
					}
					if (!matching) continue;
					let repeats = 2;
					while (index + (repeats + 1) * length <= sections.length) {
						for (let offset = 0; offset < length; offset++) {
							if (keys[index + offset] !== keys[index + repeats * length + offset]) { matching = false; break; }
						}
						if (!matching) break;
						repeats++;
					}
					const coverage = length * repeats;
					if (coverage > bestCoverage || (coverage === bestCoverage && length < bestLength)) {
						bestLength = length; bestRepeats = repeats; bestCoverage = coverage;
					}
				}
				if (!bestCoverage) {
					groups.push(sections[index++]);
					continue;
				}
				const repeated = sections.slice(index, index + bestCoverage);
				groups.push({ kind: "group", id: String(repeated[0].label.sectionId) + ":" + String(repeated.at(-1).label.sectionId),
					sections: repeated, patternLength: bestLength, repeatCount: bestRepeats,
					timeSeconds: repeated.reduce((total, section) => total + (Number(section.label.row.labelTotalTimeSeconds) || 0), 0),
					unknownTimeRows: repeated.reduce((total, section) => total + (section.label.row.labelUnknownTimeRows || 0), 0),
					accumulatedLabelTimeSeconds: repeated.at(-1).label.accumulatedLabelTimeSeconds });
				index += bestCoverage;
			}
			return groups;
		}

		function renderVirtualRows() {
			if (!tableWrap || !tableBody) return;
			const first = Math.max(0, Math.floor(tableWrap.scrollTop / ROW_HEIGHT) - ROW_OVERSCAN);
			const count = Math.ceil(tableWrap.clientHeight / ROW_HEIGHT) + ROW_OVERSCAN * 2;
			const last = Math.min(visibleRows.length, first + Math.max(1, count));
			const rows = visibleRows.slice(first, last).map(renderVirtualRow).join("");
			tableBody.innerHTML = renderSpacerRow(first * ROW_HEIGHT) + rows + renderSpacerRow((visibleRows.length - last) * ROW_HEIGHT);
		}

		function renderVirtualRow(entry) {
			return entry.kind === "group" ? renderVirtualGroupRow(entry)
				: entry.kind === "label" ? renderVirtualLabelRow(entry) : renderVirtualReportRow(entry);
		}

		function renderVirtualGroupRow(entry) {
			const labels = entry.sections.slice(0, entry.patternLength).map(section => {
				const row = section.label.row;
				return row.instruction + (row.comment ? ' ' + row.comment : '');
			});
			const expanded = expandedGroups.has(entry.id);
			return '<tr class="group-row" data-group-id="' + entry.id + '"><td class="tool-marker-cell"></td><td class="tool-marker-gap"></td><td class="line-cell">—</td>' +
				'<td colspan="7"><button class="section-toggle group-toggle" type="button" aria-expanded="' + String(expanded) + '" title="' + escapeAttribute((expanded ? 'Collapse' : 'Expand') + ' repeated labels: ' + labels.join(' → ')) + '"><span class="section-chevron" aria-hidden="true">' + (expanded ? '&#9660;' : '&#9654;') + '</span><code class="group-label-names">' + escapeHtml(labels.join(' → ')) + '</code><code class="group-repeat-count">×' + entry.repeatCount + '</code></button></td>' +
				renderVirtualSectionTime(entry.timeSeconds, entry.unknownTimeRows) + '<td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(formatVirtualAccumulatedTime(entry.accumulatedLabelTimeSeconds))) + '</span></td></tr>';
		}

		function renderVirtualReportRow(entry) {
			const row = entry.row;
			return '<tr class="section-content">' + renderVirtualToolMarkerCell(row) + '<td class="tool-marker-gap"></td>' +
				'<td class="line-cell">' + escapeHtml(formatVirtualLine(row)) + '</td><td class="instruction-cell" title="' + escapeAttribute(row.instruction) + '"><code>' + escapeHtml(row.instruction) + '</code></td>' +
				'<td class="position-cell"><span class="cell-value">' + renderVirtualPositionCell(row.start) + '</span></td><td class="position-cell"><span class="cell-value">' + renderVirtualPositionCell(row.end) + '</span></td>' +
				'<td><span class="cell-value">' + escapeHtml(formatVirtualDistance(row)) + '</span></td><td><span class="cell-value">' + escapeHtml(formatVirtualFeed(row)) + '</span></td>' +
				'<td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(row.spindle || '-')) + '</span></td><td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(row.rpmUsed || '-')) + '</span></td>' +
				'<td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(formatVirtualTime(row.timeSeconds))) + '</span></td><td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(formatVirtualAccumulatedTime(entry.accumulatedTimeSeconds))) + '</span></td></tr>';
		}

		function renderVirtualLabelRow(entry) {
			const row = entry.row;
			const collapsed = collapsedSections.has(entry.sectionId);
			return '<tr class="label-row" data-section-id="' + entry.sectionId + '">' + renderVirtualToolMarkerCell(row) + '<td class="tool-marker-gap"></td><td class="line-cell">' + escapeHtml(formatVirtualLine(row)) + '</td>' +
				'<td colspan="7"><button class="section-toggle" type="button" aria-expanded="' + String(!collapsed) + '" title="Collapse this label section"><span class="section-chevron" aria-hidden="true">' + (collapsed ? '&#9654;' : '&#9660;') + '</span><code>' + escapeHtml(row.instruction) + '</code>' + escapeHtml(row.comment ? ' ' + row.comment : '') + '</button></td>' +
				renderVirtualSectionTime(row.labelTotalTimeSeconds, row.labelUnknownTimeRows) + '<td><span class="cell-value">' + escapeHtml(formatVirtualSignificant(formatVirtualAccumulatedTime(entry.accumulatedLabelTimeSeconds))) + '</span></td></tr>';
		}

		// "+ ?" marks a section whose time leaves out operations KAIJU can't time.
		function renderVirtualSectionTime(seconds, unknownTimeRows) {
			const time = formatVirtualSignificant(formatVirtualTime(seconds));
			return unknownTimeRows
				? '<td title="' + unknownTimeRows + ' untimed operation' + (unknownTimeRows === 1 ? '' : 's') + ' not included"><span class="cell-value">' + escapeHtml(time + ' + ?') + '</span></td>'
				: '<td><span class="cell-value">' + escapeHtml(time) + '</span></td>';
		}

		function renderSpacerRow(height) {
			return height > 0 ? '<tr class="chronoblade-spacer" style="--chronoblade-spacer-height:' + Math.round(height) + 'px"><td colspan="12"></td></tr>' : '';
		}

		function renderVirtualToolMarkerCell(row) {
			return '<td class="tool-marker-cell"' + (row.toolColor ? ' style="background:' + escapeAttribute(row.toolColor) + '"' : '') + '></td>';
		}

		function renderVirtualPositionCell(positionText) {
			if (!positionText) return '-';
			return escapeHtml(formatVirtualSignificant(String(positionText))).replace(/([XYZC])([^XYZC\\s]+)/gi, (_match, axis, value) => '<span class="coord axis-' + axis.toLowerCase() + '"><span class="axis-letter">' + axis.toUpperCase() + '</span>' + value + '</span>');
		}

		function formatVirtualDistance(row) {
			if (row.type === 'tool') return 'Tool change';
			if (Number.isFinite(row.distance) && Math.abs(row.distance) < 0.000000001) return '0.00';
			return Number.isFinite(row.distance) ? formatVirtualNumber(row.distance) : 'unknown';
		}

		function formatVirtualLine(row) {
			const trace = chronobladeData.lineData === "trace" && Number.isFinite(row.executionIndex);
			const value = trace ? row.executionIndex + 1 : (row.sourceLineNumber || row.lineNumber);
			return (trace ? "T" : "S") + String(value).padStart(3, "0");
		}

		function formatVirtualFeed(row) {
			return Number.isFinite(row.feed) ? (row.feedModeWord || (row.feedMode === 'perRev' ? 'Feed/rev' : 'Feed/min')) + ' F' + formatVirtualNumber(row.feed) : '-';
		}

		function formatVirtualAccumulatedTime(seconds) {
			return Number.isFinite(seconds) && seconds > 0 ? formatVirtualTime(seconds) : '-';
		}

		function formatVirtualTime(seconds) {
			if (!Number.isFinite(seconds)) return '-';
			if (seconds < 60) return seconds.toFixed(2) + ' s';
			const minutes = Math.floor(seconds / 60);
			return minutes + ' min ' + (seconds - minutes * 60).toFixed(1) + ' s';
		}

		function formatVirtualNumber(value) {
			const minimum = Math.max(0, Math.min(9, Math.trunc(Number(chronobladeData.humanFormat.minimumDecimalPlaces) || 0)));
			const maximum = Math.max(minimum, Math.min(9, Math.trunc(Number(chronobladeData.humanFormat.maximumDecimalPlaces) || minimum)));
			const rounded = Number(value).toFixed(maximum);
			if (maximum === minimum) return minimum === 0 ? rounded + '.' : rounded;
			const parts = rounded.split('.');
			const fraction = parts[1].replace(/0+$/, '').padEnd(minimum, '0');
			return fraction ? parts[0] + '.' + fraction : (minimum === 0 ? parts[0] + '.' : parts[0]);
		}

		function formatVirtualSignificant(value) {
			return significantFiguresInput.checked ? formatSignificantFigures(String(value)) : String(value);
		}

		function escapeHtml(text) {
			return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
		}

		function escapeAttribute(text) { return escapeHtml(text); }

		rebuildVisibleRows();
	</script>
</body>
</html>`;
	return localizeWebviewHtml(html, CHRONOBLADE_STRINGS, vscode.l10n.bundle);
}

function renderTotalMetric(summary) {
	const time = formatChronobladeMetricTime(summary.totalTimeSeconds);
	const count = summary.unknownTimeRows;
	if (!count) return renderMetric(vscode.l10n.t("Total"), time);
	const tooltip = count === 1
		? vscode.l10n.t("{0} operation KAIJU can't time is not included in this total.", count)
		: vscode.l10n.t("{0} operations KAIJU can't time are not included in this total.", count);
	return renderMetric(vscode.l10n.t("Known time · {0} untimed", count), time, tooltip);
}

function renderMetric(label, value, tooltip = "") {
	return `<div class="metric"${tooltip ? ` title="${escapeAttribute(tooltip)}"` : ""}>
		<div class="metric-value" data-significant-figures>${escapeHtml(value)}</div>
		<div class="metric-label">${escapeHtml(label)}</div>
	</div>`;
}

function renderRows(rows, humanFormat) {
	if (!rows.length) {
		return "<p class=\"empty\">No motion or tool-change rows found.</p>";
	}

	return `<div id="chronobladeTableWrap" class="table-wrap">
		<table class="chronoblade-table">
			<colgroup>
				<col class="tool-marker-header">
				<col class="tool-marker-gap">
				<col style="width:5ch; min-width:5ch">
				<col style="width:7ch; min-width:7ch">
				<col style="width:18ch; min-width:18ch">
				<col style="width:18ch; min-width:18ch">
				<col style="width:9ch; min-width:9ch">
				<col style="width:10ch; min-width:10ch">
				<col style="width:12ch; min-width:12ch">
				<col>
				<col>
				<col>
			</colgroup>
			<thead>
				<tr>
					<th class="tool-marker-header"></th>
					<th class="tool-marker-gap"></th>
					<th class="line-column">Line</th>
					<th class="code-column">Code</th>
					<th style="width:18ch">Start</th>
					<th style="width:18ch">End</th>
					<th style="width:9ch" title="G1 rotary C moves use controller feed length: 1 C degree = 1 linear unit. This is not physical cutter travel.">Distance</th>
					<th style="width:10ch">Feed</th>
					<th style="width:12ch">Spindle</th>
					<th>RPM Used</th>
					<th>Time</th>
					<th>Total</th>
				</tr>
			</thead>
			<tbody id="chronobladeTableBody"></tbody>
		</table>
	</div>`;
}

function renderSectionGroups(sections) {
	let accumulatedLabelTimeSeconds = 0;

	return sections.map((section, index) => {
		if (Number.isFinite(section.label.labelTotalTimeSeconds)) {
			accumulatedLabelTimeSeconds += section.label.labelTotalTimeSeconds;
		}

		return `<tbody class="section-group" data-section-id="${index}" data-zero-time="${isZeroTimeSection(section.label)}">
			${renderLabelRow(section.label, index, accumulatedLabelTimeSeconds)}
			${section.rows.join("")}
		</tbody>`;
	});
}

function renderLabelRow(row, sectionId, accumulatedLabelTimeSeconds) {
	const comment = row.comment ? ` ${row.comment}` : "";
	const sectionTime = Number.isFinite(row.labelTotalTimeSeconds) ? formatTime(row.labelTotalTimeSeconds) : "-";
	const total = Number.isFinite(accumulatedLabelTimeSeconds) ? formatTime(accumulatedLabelTimeSeconds) : "-";

	return `<tr class="label-row" data-section-id="${sectionId}">
		${renderToolMarkerCell(row)}
		<td class="tool-marker-gap"></td>
		<td class="line-cell">${escapeHtml(row.lineNumber)}</td>
		<td colspan="7"><button class="section-toggle" type="button" aria-expanded="true" title="Collapse this label section"><span class="section-chevron" aria-hidden="true">&#9660;</span><code>${escapeHtml(row.instruction)}</code>${escapeHtml(comment)}</button></td>
		<td><span class="cell-value">${escapeHtml(sectionTime)}</span></td>
		<td><span class="cell-value">${escapeHtml(total)}</span></td>
	</tr>`;
}

function isZeroTimeSection(row) {
	return Number.isFinite(row.labelTotalTimeSeconds) && Math.abs(row.labelTotalTimeSeconds) < 0.000000001;
}

function renderToolMarkerCell(row) {
	const style = row.toolColor ? ` style="background:${escapeAttribute(row.toolColor)}"` : "";

	return `<td class="tool-marker-cell"${style}></td>`;
}

function renderPositionCell(positionText) {
	if (!positionText) {
		return "-";
	}

	const text = String(positionText);
	const parts = [];
	const coordinateRegex = /([XYZC])([^XYZC\s]+)/gi;
	let lastIndex = 0;
	let match;

	while ((match = coordinateRegex.exec(text)) !== null) {
		parts.push(escapeHtml(text.slice(lastIndex, match.index)));
		parts.push(renderCoordinateWord(match[1], match[2]));
		lastIndex = coordinateRegex.lastIndex;
	}

	parts.push(escapeHtml(text.slice(lastIndex)));

	return parts.join("") || "-";
}

function renderCoordinateWord(axis, valueText) {
	const normalizedAxis = String(axis).toLowerCase();

	return `<span class="coord axis-${escapeAttribute(normalizedAxis)}"><span class="axis-letter">${escapeHtml(axis.toUpperCase())}</span><span data-significant-figures>${escapeHtml(valueText)}</span></span>`;
}

function formatFeed(row, humanFormat) {
	if (!Number.isFinite(row.feed)) {
		return "-";
	}

	return `${row.feedModeWord || (row.feedMode === "perRev" ? "Feed/rev" : "Feed/min")} F${formatNumber(row.feed, humanFormat)}`;
}

function formatAccumulatedTime(seconds) {
	return Number.isFinite(seconds) && seconds > 0 ? formatChronobladeTime(seconds) : "-";
}

function formatChronobladeTime(seconds) {
	return Number.isFinite(seconds) ? formatTime(seconds) : "-";
}

function formatChronobladeMetricTime(seconds) {
	if (!Number.isFinite(seconds)) {
		return "-";
	}
	if (seconds < 60) {
		return `${seconds.toFixed(2)} s`;
	}
	const minutes = Math.floor(seconds / 60);
	return `${minutes} m ${(seconds - minutes * 60).toFixed(1)} s`;
}

function formatDistance(row, humanFormat) {
	if (row.type === "tool") {
		return "Tool change";
	}

	if (isZeroDistance(row)) {
		return "0.00";
	}

	return formatNumber(row.distance, humanFormat);
}

function isZeroDistance(row) {
	return Number.isFinite(row.distance) && Math.abs(row.distance) < 0.000000001;
}

function escapeHtml(text) {
	return String(text)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function escapeAttribute(text) {
	return escapeHtml(text);
}

module.exports = {
	registerChronobladeWebview,
	getChronobladeSettingsSnapshot: document => ({ saved: getDocumentChronobladeSettings(document), effective: makeChronobladeOptions(document) })
};
