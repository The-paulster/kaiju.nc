// Role: link Vision's moves to program lines: which run of its line each move
// belongs to, and the lines the editor's caret or selection is on. webview.js
// draws the link. Which run of a line is chosen belongs to Sense, and N sections
// to ../MetaProgramSections.js.
const vscode = require("vscode");
const { getProgramSections } = require("../MetaProgramSections");
const { getSelectedLines } = require("../MetaReportSource");
const { getSelectedOccurrence } = require("../kaijuSense/occurrence");

// Adds to each row of a Trace report `lineRun` and `lineRuns`: which run of its
// line it belongs to (0-based, counted as Sense counts occurrences) and how many
// there were. A row of another file has `externalRun` and `externalRuns` for its
// own line; its `lineRun` is the calling line's. `callLines` are the lines of the
// calls a row was made in, outermost first.
function numberLineRuns(rows, entries) {
	const runs = new Map();
	const runOf = new Map();
	const count = key => runs.set(key, (runs.get(key) || 0) + 1);
	let callLines = [];
	for (const { executionIndex, lineNumber, external, call } of entries) {
		count(external ? getExternalKey(external) : lineNumber);
		runOf.set(executionIndex, {
			lineRun: (runs.get(lineNumber) || 1) - 1,
			externalRun: external && runs.get(getExternalKey(external)) - 1,
			callLines
		});
		if (call && call.kind === "call") callLines = [...callLines, lineNumber];
		else if (call && call.kind === "return") callLines = callLines.slice(0, -1);
	}
	for (const row of rows) {
		const run = runOf.get(row.executionIndex);
		if (!run || !Number.isFinite(row.lineNumber)) continue;
		if (run.callLines.length) row.callLines = run.callLines;
		row.lineRun = run.lineRun;
		row.lineRuns = runs.get(row.lineNumber - 1) || 1;
		if (!row.external) continue;
		row.externalRun = run.externalRun;
		row.externalRuns = runs.get(getExternalKey(row.external));
	}
}

function getExternalKey({ uri, lineNumber }) {
	return `${lineNumber} ${uri}`;
}

// { uri, start, end, occurrences }: the lines an editor's caret or selection is
// on, and the chosen occurrence of each where it isn't the first. `uri` is set for
// another program's file, whose runs are only numbered within the report.
function makeLinkTarget(editor, sourceDocument) {
	const { document, selection } = editor;
	const { start, end } = getSelectedLines(selection) || { start: selection.active.line, end: selection.active.line };
	if (document !== sourceDocument) return { uri: document.uri.toString(), start, end, occurrences: {} };
	const occurrences = {};
	for (let line = start; line <= end; line++) {
		const occurrence = getSelectedOccurrence(document, line);
		if (occurrence) occurrences[line] = occurrence;
	}
	return { start, end, occurrences };
}

// The { start, end } lines Isolate means in an editor: the selected ones,
// otherwise the caret's N section. undefined where there is neither.
function getChosenLines({ document, selection }) {
	const selected = getSelectedLines(selection);
	if (selected) return selected;
	const line = selection.active.line;
	const section = getProgramSections(document).sections.find(item => item.lineNumber <= line && line <= item.endLine);
	return section && { start: section.lineNumber, end: section.endLine };
}

// "N430" for exactly that section's lines, otherwise such as "lines 5–9".
function nameLines(document, { start, end }) {
	const section = getProgramSections(document).sections.find(item => item.lineNumber === start && item.endLine === end);
	if (section) return section.text;
	return start === end ? vscode.l10n.t("line {0}", start + 1) : vscode.l10n.t("lines {0}–{1}", start + 1, end + 1);
}

module.exports = { numberLineRuns, makeLinkTarget, getChosenLines, nameLines };
