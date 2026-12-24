// Role: present passive execution-trace health in the right-side status bar.
// Trace execution and storage remain in MetaExecutionTrace.js.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const {
	getExecutionTrace,
	onDidChangeExecutionTrace,
	scheduleExecutionTrace,
	getAssumedMacros,
	getAssumptionPlace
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

	if (trace.status === "ready" && !trace.problems.length) {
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
		const { problems } = trace;
		if (problems.every(problem => problem.kind === "skippedCall")) return vscode.l10n.t("KAIJU Trace: ready, calls skipped");
		return problems.length === 1 ? vscode.l10n.t("KAIJU Trace: ready, 1 problem") : vscode.l10n.t("KAIJU Trace: ready, {0} problems", problems.length);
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
	if (trace.status === "terminal") {
		return vscode.l10n.t("KAIJU Trace: alarm");
	}
	return vscode.l10n.t("KAIJU Trace: problem");
}

// makeTraceTooltipMarkdown finds these two in the text again.
const getTip = () => vscode.l10n.t("Tip: To set an assumed default for a macro variable, add a header comment such as (#100 [@3.000]) before the first executable G/M block.");
const getLoopTitle = () => vscode.l10n.t("Loop:");

function makeTraceTooltip(trace) {
	const stop = trace.stop;
	const lines = stop
		? [vscode.l10n.t("KAIJU Trace stopped at line {0} after {1} execution steps.", stop.line + 1, trace.steps), vscode.l10n.t("Why: {0}", localizeMetaText(stop.message, vscode.l10n.bundle)), ...(stop.loop ? describeLoop(stop.loop) : describeArrival(stop.arrival, stop.line))]
		: [vscode.l10n.t("KAIJU Trace completed {0} execution steps.", trace.steps)];
	if (trace.assumptions.size) {
		const { zero, empty } = getAssumedMacros(trace);
		for (const [title, macros] of [[vscode.l10n.t("Assumed-zero macros:"), zero], [vscode.l10n.t("System variables KAIJU doesn't know, read as empty:"), empty]]) {
			if (macros.length) lines.push("", title, ...macros.map(macro => `${macro}: ${[...trace.assumptions.get(macro)].map(line => formatPlace(getAssumptionPlace(trace, macro, line))).join(", ")}`));
		}
	}
	// The problem that stopped the run is already said above.
	const problems = trace.problems.filter(problem => !stop || problem !== stop.problem);
	if (problems.length) {
		lines.push("", stop ? vscode.l10n.t("Other trace problems:") : vscode.l10n.t("Trace problems:"));
		for (const problem of problems) {
			lines.push(vscode.l10n.t("Line {0}: {1}", problem.lineNumber + 1, localizeMetaText(problem.message, vscode.l10n.bundle)));
		}
	}
	// Last: makeTraceTooltipMarkdown sets all that follows it in italics.
	if (trace.assumptions.size) lines.push("", getTip());
	return lines.join("\n");
}

// The way in, as a path of at most PATH_LINES line numbers: → a jump,
// ↓ running on with no jump, ✕ the stop, and … first when earlier jumps
// are left out.
const PATH_LINES = 5;

function describeArrival(arrival, line) {
	if (!arrival) return [];
	const { jumps, olderJumps } = arrival;
	for (let count = jumps.length; count >= 0; count--) {
		const shown = jumps.slice(jumps.length - count);
		const fromStart = count === jumps.length && !olderJumps;
		const points = [];
		const path = [];
		const visit = (target, arrow) => {
			if (points.length && points.at(-1) === target && arrow === "↓") return;
			path.push(points.length ? `${arrow} L${target + 1}` : `L${target + 1}`);
			points.push(target);
		};
		if (fromStart) visit(0, "↓");
		for (const jump of shown) {
			visit(jump.from, "↓");
			visit(jump.to, "→");
		}
		visit(line, "↓");
		if (points.length <= PATH_LINES || count === 0) {
			return [vscode.l10n.t("Path: {0}", `${fromStart ? "" : "… "}${path.join(" ")} ✕`)];
		}
	}
	return [];
}

// The loop a run was caught in: down from its top, through its jumps,
// and ↻ back up to the top again.
function describeLoop({ top, back, jumps }) {
	const cycle = jumps && jumps.length ? jumps : [{ from: back, to: top }];
	if (cycle.length === 1 && top === back) return [`${getLoopTitle()} L${top + 1} ↻`];
	const points = [];
	const path = [];
	const visit = (target, arrow) => {
		if (points.length && points.at(-1) === target && arrow === "↓") return;
		path.push(points.length ? `${arrow} L${target + 1}` : `L${target + 1}`);
		points.push(target);
	};
	visit(top, "↓");
	if (cycle.length <= 4) {
		for (const jump of cycle) {
			visit(jump.from, "↓");
			visit(jump.to, "→");
		}
	} else {
		visit(cycle[0].from, "↓");
		visit(cycle[0].to, "→");
		path.push("…");
		const closing = cycle.at(-1);
		path.push(`L${closing.from + 1}`);
		path.push(`→ L${closing.to + 1}`);
	}
	return [`${getLoopTitle()} ${path.join(" ")} ↻`];
}

function makeTraceTooltipMarkdown(trace) {
	const plainText = makeTraceTooltip(trace);
	const tipIndex = plainText.indexOf(`\n\n${getTip()}`);
	const body = tipIndex === -1 ? plainText : plainText.slice(0, tipIndex);
	const loopMatch = new RegExp(`(?:^|\\n)${getLoopTitle().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} ([^\\n]+)`).exec(body);

	if (tipIndex === -1 && !loopMatch) {
		return plainText;
	}

	const tooltip = new vscode.MarkdownString();
	if (loopMatch) {
		const prefixEnd = loopMatch.index + (loopMatch[0].startsWith("\n") ? 1 : 0);
		if (prefixEnd > 0) tooltip.appendText(body.slice(0, prefixEnd));
		tooltip.appendMarkdown(`**${getLoopTitle()}** \`${loopMatch[1]}\``);
		const afterLoop = body.slice(loopMatch.index + loopMatch[0].length);
		if (afterLoop) tooltip.appendText(afterLoop);
	} else {
		tooltip.appendText(body);
	}
	if (tipIndex !== -1) {
		tooltip.appendMarkdown(`\n\n*${plainText.slice(tipIndex + 2)}*`);
	}
	return tooltip;
}

function formatPlace({ lineNumber, external }) {
	return `L${lineNumber + 1}${external ? ` (${external.name} L${external.lineNumber + 1})` : ""}`;
}

module.exports = {
	registerKaijuTraceStatusBar,
	makeTraceTooltip
};
