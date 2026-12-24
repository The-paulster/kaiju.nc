// Role: render the left-side KAIJU Sense cursor-state status bar. Keep motion
// interpretation in ../MetaMotionEngine.js and keep hover content in hover.js.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { CUT_COLOR, RAPID_COLOR } = require("../MetaPalette");
const { G_CODE_OPERATIONS } = require("../MetaGCodeDialect");
const {
	advancePathWalk,
	getModalStateAtLine,
	formatModalStateStatus,
	noteDocumentEdit
} = require("../MetaMotionEngine");

const TEXT_CHANGE_UPDATE_DELAY_MS = 120;
const { onDidChangeMachineMode } = require("../MetaMachineMode");
const { onDidChangeExecutionTrace, getExecutionTrace } = require("../MetaExecutionTrace");
const { createHoverCard, escapeHtml, getHoverStyle } = require("./hoverCard");
const { getCodeName, getSenseOptions } = require("./options");
const { getOccurrencePlace, getSenseExecution, onDidChangeSelectedOccurrence } = require("./occurrence");

const WALK_SLICE_MS = 12;
const TOOLTIP = vscode.l10n.t("KAIJU Sense modal state at cursor");

function registerKaijuSenseStatusBar(context) {
	const statusBar = {
		plainItem: vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90),
		coloredItems: []
	};
	statusBar.plainItem.tooltip = TOOLTIP;
	context.subscriptions.push(statusBar.plainItem);

	const update = () => {
		clearTimeout(statusBar.pendingWalk);
		updateKaijuSenseStatusBar(statusBar, context, update);
	};
	const updateFor = document => {
		const editor = vscode.window.activeTextEditor;
		if (editor && editor.document === document) update();
	};
	let pendingTextUpdate;
	context.subscriptions.push({ dispose: () => {
		clearTimeout(pendingTextUpdate);
		clearTimeout(statusBar.pendingWalk);
	} });

	update();
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(update),
		vscode.window.onDidChangeTextEditorSelection(update),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (event.document.languageId !== "gcode" || !event.contentChanges.length) return;
			// Keep the motion engine's walk snapshots above the edit.
			noteDocumentEdit(event.document, Math.min(...event.contentChanges.map(change => change.range.start.line)));
			const editor = vscode.window.activeTextEditor;

			if (editor && event.document === editor.document) {
				clearTimeout(pendingTextUpdate);
				pendingTextUpdate = setTimeout(update, TEXT_CHANGE_UPDATE_DELAY_MS);
			}
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.sense") || event.affectsConfiguration("kaijuNC.chronoblade.machineMode") || event.affectsConfiguration("kaijuNC.chronoblade.gCodeDialect")) {
				update();
			}
		}),
		// Also a new language mode.
		vscode.workspace.onDidOpenTextDocument(updateFor),
		onDidChangeMachineMode(updateFor),
		onDidChangeSelectedOccurrence(updateFor),
		onDidChangeExecutionTrace(document => {
			// "Running" is announced on every keystroke; the text update covers it.
			const trace = getExecutionTrace(document);
			if (trace && trace.status !== "running") updateFor(document);
		})
	);
}

function updateKaijuSenseStatusBar(statusBar, context, retry) {
	const editor = vscode.window.activeTextEditor;

	if (!editor || !editor.document || editor.document.languageId !== "gcode") {
		hideKaijuSenseStatusBar(statusBar);
		return;
	}

	const options = getSenseOptions(editor.document);

	if (!options.enabled) {
		hideKaijuSenseStatusBar(statusBar);
		return;
	}

	const line = editor.selection.active.line;
	const { execution, occurrence, count, note } = getSenseExecution(editor.document, line);
	// A line reached only after a long loop: keep the last text until it's ready,
	// unless it is another program's.
	if (!advancePathWalk(editor.document, options, "status", execution, WALK_SLICE_MS)) {
		if (statusBar.shownDocument !== editor.document) hideKaijuSenseStatusBar(statusBar);
		statusBar.pendingWalk = setTimeout(retry, 0);
		return;
	}
	const state = getModalStateAtLine(editor.document, line, options, execution);
	const namedState = applyModalNames(state, options);
	const text = formatModalStateStatus(namedState, options.statusVerbose);

	if (!text) {
		hideKaijuSenseStatusBar(statusBar);
		return;
	}

	statusBar.tooltip = makeModalTooltip(namedState, options, line, note, {
		place: getOccurrencePlace(editor.document, line),
		occurrence,
		count
	});
	statusBar.plainItem.tooltip = statusBar.tooltip;
	statusBar.shownDocument = editor.document;

	// Left-side cursor indicator: this follows program modal state at the caret,
	// not the configured KAIJU machine profile shown on the right.
	if (options.statusSyntaxColors) {
		renderColoredKaijuSenseStatusBar(statusBar, context, namedState, options.statusVerbose);
	} else {
		hideColoredKaijuSenseStatusBar(statusBar);
		statusBar.plainItem.text = text;
		statusBar.plainItem.show();
	}
}

// Every active code with its meaning, also when the bar shows codes only.
function makeModalTooltip(state, options, line, note, stepper) {
	const card = createHoverCard(getHoverStyle(options.syntaxColoredHoverValues));
	card.header(`<b>${vscode.l10n.t("Modal state")}</b>`, {
		subtitle: vscode.l10n.t("at the cursor, line {0}", line + 1),
		stepper,
		note
	});
	card.rule();
	const cells = state.modalGroups.map(entry => [
		card.chip(entry.code, getModalStatusColor(entry)),
		`&nbsp;${escapeHtml(entry.label || "")}&nbsp;&nbsp;&nbsp;&nbsp;`
	]);
	// Down the first column, then the second, in the order of the bar.
	const half = Math.ceil(cells.length / 2);
	card.table(cells.slice(0, half).map((left, index) => [...left, ...(cells[half + index] || [])]));
	return card.markdown();
}

function applyModalNames(state, options) {
	if (!state || !Array.isArray(state.modalGroups)) {
		return state;
	}

	const localize = text => localizeMetaText(text, vscode.l10n.bundle);
	return {
		...state,
		// A name given on this machine replaces both the full and the short name.
		// The machine's own commands already carry the names given on its page.
		modalGroups: state.modalGroups.map(entry => {
			const name = entry.command ? "" : getCodeName(entry, options);
			if (name) return { ...entry, label: name, shortLabel: name };
			return vscode.l10n.bundle ? { ...entry, sourceCode: entry.code, code: localize(entry.code), label: localize(entry.label), shortLabel: localize(entry.shortLabel) } : entry;
		})
	};
}

function hideKaijuSenseStatusBar(statusBar) {
	statusBar.shownDocument = undefined;
	statusBar.plainItem.hide();
	hideColoredKaijuSenseStatusBar(statusBar);
}

function renderColoredKaijuSenseStatusBar(statusBar, context, state, verbose) {
	const entries = state && Array.isArray(state.modalGroups) ? state.modalGroups : [];

	statusBar.plainItem.hide();
	ensureColoredStatusBarItems(statusBar, context, entries.length);

	for (let index = 0; index < statusBar.coloredItems.length; index++) {
		const item = statusBar.coloredItems[index];
		const entry = entries[index];

		if (!entry) {
			item.hide();
			continue;
		}

		item.text = verbose ? `${entry.code} (${entry.shortLabel || entry.label})` : entry.code;
		item.tooltip = statusBar.tooltip;
		item.color = getModalStatusColor(entry);
		item.show();
	}
}

function ensureColoredStatusBarItems(statusBar, context, count) {
	while (statusBar.coloredItems.length < count) {
		const priority = 90 - statusBar.coloredItems.length;
		const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, priority);
		statusBar.coloredItems.push(item);
		context.subscriptions.push(item);
	}
}

function hideColoredKaijuSenseStatusBar(statusBar) {
	for (const item of statusBar.coloredItems) {
		item.hide();
	}
}

function getModalStatusColor(entry) {
	if (entry.key === "motion" && entry.operation === G_CODE_OPERATIONS.MOTION_RAPID) {
		return RAPID_COLOR;
	}

	if (entry.key === "motion") {
		return CUT_COLOR;
	}

	// Set only with a translation: the color goes by the English code.
	const code = entry.sourceCode || entry.code;
	if (code && code.startsWith("M")) {
		return "#9CDCFE";
	}

	return "#29c718";
}

module.exports = {
	registerKaijuSenseStatusBar,
	applyModalNames
};
