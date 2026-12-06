// Role: present passive execution-trace health in the right-side status bar.
// Trace execution and storage remain in MetaExecutionTrace.js.
const vscode = require("vscode");
const {
	getExecutionTrace,
	onDidChangeExecutionTrace,
	scheduleExecutionTrace,
	getAssumedMacros
} = require("../MetaExecutionTrace");

function registerKaijuTraceStatusBar(context) {
	const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 88);
	context.subscriptions.push(item);

	const update = () => updateKaijuTraceStatusBar(item);
	update();
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(update),
		onDidChangeExecutionTrace(update)
	);
}

function updateKaijuTraceStatusBar(item) {
	const editor = vscode.window.activeTextEditor;
	if (!editor || !editor.document || editor.document.languageId !== "gcode") {
		item.hide();
		return;
	}

	const document = editor.document;
	const trace = getExecutionTrace(document);
	if (!trace || trace.status === "running") {
		scheduleExecutionTrace(document);
		item.text = vscode.l10n.t("KAIJU Trace: running");
		item.color = "#DCDCAA";
		item.tooltip = vscode.l10n.t("KAIJU Trace is waiting for the document to settle.");
		item.show();
		return;
	}

	const skipped = trace.problems.filter(problem => problem.kind === "skippedCall").length;
	if (trace.status === "ready" && !skipped) {
		item.text = withBlockDelete(vscode.l10n.t("KAIJU Trace: ready"), trace);
		item.color = undefined;
		item.tooltip = trace.blockDelete
			? vscode.l10n.t("KAIJU Trace completed {0} execution steps. Block delete is on: / blocks are skipped.", trace.steps)
			: vscode.l10n.t("KAIJU Trace completed {0} execution steps.", trace.steps);
		item.show();
		return;
	}

	item.text = withBlockDelete(getTraceLabel(trace), trace);
	item.color = trace.status === "assumed" || trace.status === "ready" ? "#DCDCAA" : "#ff8800";
	item.tooltip = makeTraceTooltipMarkdown(trace);
	item.show();
}

function withBlockDelete(label, trace) {
	return trace.blockDelete ? vscode.l10n.t("{0} · block delete", label) : label;
}

function getTraceLabel(trace) {
	if (trace.status === "ready") {
		return vscode.l10n.t("KAIJU Trace: ready, calls skipped");
	}
	if (trace.status === "assumed") {
		return trace.assumedEmpty.size
			? vscode.l10n.t("KAIJU Trace: {0} assumed", trace.assumptions.size)
			: vscode.l10n.t("KAIJU Trace: {0} assumed zero", trace.assumptions.size);
	}
	if (trace.status === "capped") {
		return vscode.l10n.t("KAIJU Trace: step cap");
	}
	if (trace.status === "repeating") {
		return vscode.l10n.t("KAIJU Trace: repeating");
	}
	return vscode.l10n.t("KAIJU Trace: problem");
}

function getTraceTooltipLines(trace) {
	const lines = [vscode.l10n.t("KAIJU Trace completed {0} execution steps.", trace.steps)];
	let tipIndex = -1;
	if (trace.assumptions.size) {
		const { zero, empty } = getAssumedMacros(trace);
		for (const [title, macros] of [[vscode.l10n.t("Assumed-zero macros:"), zero], [vscode.l10n.t("System variables KAIJU doesn't know, read as empty:"), empty]]) {
			if (macros.length) lines.push("", title, ...macros.map(macro => `${macro}: ${formatLineNumbers(trace.assumptions.get(macro))}`));
		}
		tipIndex = lines.length + 1;
		lines.push("", vscode.l10n.t("Tip: To set an assumed default for a macro variable, add a header comment such as (#100 [@3.000]) before the first executable G/M block."));
	}
	if (trace.problems.length) {
		lines.push("", vscode.l10n.t("Trace problems:"));
		for (const problem of trace.problems) {
			lines.push(vscode.l10n.t("Line {0}: {1}", problem.lineNumber + 1, problem.message));
		}
	}
	return { lines, tipIndex };
}

function makeTraceTooltip(trace) {
	return getTraceTooltipLines(trace).lines.join("\n");
}

function makeTraceTooltipMarkdown(trace) {
	const { lines, tipIndex } = getTraceTooltipLines(trace);

	if (tipIndex === -1) {
		return lines.join("\n");
	}

	const tooltip = new vscode.MarkdownString();
	tooltip.appendText(lines.slice(0, tipIndex - 1).join("\n"));
	tooltip.appendMarkdown(`\n\n*${lines.slice(tipIndex).join("\n")}*`);
	return tooltip;
}

function formatLineNumbers(occurrences) {
	return [...occurrences].map(lineNumber => `L${lineNumber + 1}`).join(", ");
}

module.exports = {
	registerKaijuTraceStatusBar,
	makeTraceTooltip
};
