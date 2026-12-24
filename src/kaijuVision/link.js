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
// calls a row was made in, outermost first: a line number of the program, or
// { uri, line } of another file.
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
		if (call && call.kind === "call") callLines = [...callLines, external ? { uri: external.uri, line: external.lineNumber } : lineNumber];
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

// One { start, end } for all ranges of lines. When there are gaps, it also has
// `ranges`: the parts, sorted and apart.
function joinLines(ranges) {
	const parts = [];
	for (const { start, end } of [...ranges].sort((left, right) => left.start - right.start)) {
		const last = parts[parts.length - 1];
		if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
		else parts.push({ start, end });
	}
	const lines = { start: parts[0].start, end: parts[parts.length - 1].end };
	return parts.length > 1 ? { ...lines, ranges: parts } : lines;
}

// The lines of an editor's cursors and selections.
function getEditorLines({ selection, selections = [selection] }) {
	return joinLines(selections.map(getCursorLines));
}

function getCursorLines(selection) {
	return getSelectedLines(selection) || { start: selection.active.line, end: selection.active.line };
}

// { uri, start, end, ranges, occurrences }: the lines an editor's cursors and
// selections are on, and the chosen occurrence of each where it isn't the first.
// `uri` is set for another program's file, whose runs are only numbered within the
// report. It is the file's address in the report, where that differs from the document's.
function makeLinkTarget(editor, sourceDocument, uri = editor.document.uri.toString()) {
	const { document } = editor;
	const lines = getEditorLines(editor);
	const occurrences = {};
	if (document !== sourceDocument) return { uri, ...lines, occurrences };
	for (const { start, end } of lines.ranges || [lines]) {
		for (let line = start; line <= end; line++) {
			const occurrence = getSelectedOccurrence(document, line);
			if (occurrence) occurrences[line] = occurrence;
		}
	}
	return { ...lines, occurrences };
}

// The lines Isolate means in an editor: the selected ones and those of several
// cursors, otherwise the caret's N section. undefined where there is neither.
function getChosenLines(editor) {
	const { document, selection, selections = [selection] } = editor;
	const lines = getEditorLines(editor);
	if (lines.start !== lines.end || selections.some(item => getSelectedLines(item))) return lines;
	const section = getProgramSections(document).sections.find(item => item.lineNumber <= lines.start && lines.start <= item.endLine);
	return section && { start: section.lineNumber, end: section.endLine };
}

// "N430" for exactly that section's lines, otherwise such as "lines 5–9". Up to
// four parts, such as "N430, lines 5–9, 12".
function nameLines(document, lines) {
	const { sections } = getProgramSections(document);
	const parts = lines.ranges || [lines];
	const names = [], numbers = [];
	for (const { start, end } of parts.slice(0, 4)) {
		const section = sections.find(item => item.lineNumber === start && item.endLine === end);
		if (section) names.push(section.text);
		else numbers.push(start === end ? `${start + 1}` : `${start + 1}–${end + 1}`);
	}
	if (numbers.length) names.push(/[,–]/.test(numbers.join()) ? vscode.l10n.t("lines {0}", numbers.join(", ")) : vscode.l10n.t("line {0}", numbers.join(", ")));
	return parts.length > 4 ? vscode.l10n.t("{0} and {1} more", names.join(", "), parts.length - 4) : names.join(", ");
}

// An editor's selections with a cursor on line `add`, first as the main one, and
// none on line `remove`.
function changeCursorLines(selections, { add, remove }) {
	const kept = selections.flatMap(selection => {
		const { start, end } = getCursorLines(selection);
		if (!(remove >= start && remove <= end)) return [selection];
		return [
			...(start < remove ? [new vscode.Selection(selection.start, new vscode.Position(remove, 0))] : []),
			...(remove < end ? [new vscode.Selection(new vscode.Position(remove + 1, 0), selection.end)] : [])
		];
	});
	const isOn = selection => getCursorLines(selection).start <= add && add <= getCursorLines(selection).end;
	if (!Number.isInteger(add) || kept.some(isOn)) return kept;
	const place = new vscode.Position(add, 0);
	return [new vscode.Selection(place, place), ...kept];
}

module.exports = { numberLineRuns, joinLines, makeLinkTarget, getChosenLines, nameLines, changeCursorLines };
