// Role: bind a report panel to the program (and selected lines) it was opened
// on. Report actions must never reach whichever editor happens to be active.
const vscode = require("vscode");

function createReportSource() {
	let source;

	return {
		capture(editor) {
			source = {
				uriText: editor.document.uri.toString(),
				viewColumn: editor.viewColumn,
				lines: getSelectedLines(editor.selection)
			};
		},
		clear() {
			source = undefined;
		},
		// The captured program as { document, viewColumn }, also when its tab is in
		// the background; undefined once its document is closed.
		get() {
			if (!source) return undefined;
			const isSource = document => document.uri.toString() === source.uriText;
			const editor = (vscode.window.visibleTextEditors || []).find(candidate => isSource(candidate.document));
			if (editor) return { document: editor.document, viewColumn: editor.viewColumn };
			const document = (vscode.workspace.textDocuments || []).find(isSource);
			return document ? { document, viewColumn: source.viewColumn } : undefined;
		},
		// The lines selected when the report opened, as a whole-line range.
		getSelectedRange(document) {
			if (!source || !source.lines) return undefined;
			const last = document.lineCount - 1;
			return new vscode.Range(Math.min(source.lines.start, last), 0, Math.min(source.lines.end, last), Number.MAX_SAFE_INTEGER);
		},
		// Keep the selected lines on the same code while the program is edited.
		noteEdit(event) {
			if (!source || !source.lines || event.document.uri.toString() !== source.uriText) return;
			// Bottom to top, so each change's line numbers are still valid.
			const changes = [...(event.contentChanges || [])].sort((left, right) => right.range.start.line - left.range.start.line);
			for (const { range, text } of changes) {
				const added = text.split("\n").length - 1;
				const delta = added - (range.end.line - range.start.line);
				// Rewriting lines in place (Alias, formatting) moves nothing.
				if (delta === 0) continue;
				const lines = source.lines;
				// A line break inserted at the start of the first selected line pushes it down.
				const isBefore = range.end.line < lines.start
					|| (range.end.line === lines.start && range.end.character === 0);
				if (isBefore) {
					lines.start += delta;
					lines.end += delta;
				} else if (range.start.line <= lines.end) {
					lines.start = Math.min(lines.start, range.start.line);
					lines.end = Math.max(lines.start, Math.max(lines.end, range.end.line) + delta);
				}
			}
		}
	};
}

function getSelectedLines(selection) {
	if (!selection || selection.isEmpty) return undefined;
	const { start, end } = selection;
	return { start: start.line, end: end.character === 0 && end.line > start.line ? end.line - 1 : end.line };
}

module.exports = { createReportSource, getSelectedLines };
