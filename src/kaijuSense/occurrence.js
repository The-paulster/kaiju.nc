// Role: choose which executed occurrence of a source line Sense presents: the
// first, unless Macro Hunter has another selected. Execution itself belongs to
// MetaExecutionTrace.
const { EventEmitter } = require("events");
const { getExecutionTrace, getLineOccurrence, getPathStep } = require("../MetaExecutionTrace");

const events = new EventEmitter();
// Per document: { version, lines: Map(lineNumber -> 0-based occurrence) }.
const selections = new WeakMap();

function selectOccurrence(document, lineNumber, occurrence) {
	if (!Number.isInteger(lineNumber) || !Number.isInteger(occurrence) || occurrence < 0) return;
	let selection = selections.get(document);
	if (!selection || selection.version !== document.version) {
		selections.set(document, selection = { version: document.version, lines: new Map() });
	}
	if (occurrence) selection.lines.set(lineNumber, occurrence);
	else selection.lines.delete(lineNumber);
	events.emit("change", document);
}

// An edit can renumber lines and passes, so it forgets the selection.
function getSelectedOccurrence(document, lineNumber) {
	const selection = selections.get(document);
	return selection && selection.version === document.version && selection.lines.get(lineNumber) || 0;
}

function onDidChangeSelectedOccurrence(listener) {
	events.on("change", listener);
	return { dispose: () => events.off("change", listener) };
}

// { execution, note }. Without execution the line is read top to bottom, and
// note says why. A line that runs once needs no note.
function getSenseExecution(document, lineNumber) {
	const trace = getExecutionTrace(document);
	if (!trace || !trace.executionPath) return { execution: undefined, note: "Trace not ready; read top to bottom" };
	const found = getLineOccurrence(trace, lineNumber, getSelectedOccurrence(document, lineNumber));
	if (!found) return { execution: undefined, note: "Not reached by Trace; read top to bottom" };
	return {
		execution: { path: trace.executionPath, step: found.step, readStep: getPathStep },
		note: found.count > 1
			? `Occurrence ${found.occurrence + 1} of ${found.count}${found.occurrence ? " (selected in Macro Hunter)" : ""}`
			: undefined
	};
}

module.exports = {
	selectOccurrence,
	getSelectedOccurrence,
	onDidChangeSelectedOccurrence,
	getSenseExecution
};
