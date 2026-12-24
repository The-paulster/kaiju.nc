// Role: divide a program into its N sections and tool groups, for Sense's
// Sticky Scroll symbols and the N map. Control flow belongs to
// MetaExecutionTrace and tool identity to MetaToolModel.
const { readProgramFlow } = require("./MetaExecutionTrace");
const { getMotionOptions } = require("./MetaMachineMode");
const { getToolRanges } = require("./MetaToolModel");
const { getCommentRanges } = require("./MetaTextRanges");

// A program numbering this share of its code lines numbers every line (or near
// enough), so only the N lines that mean something are sections.
const NUMBERED_PROGRAM_SHARE = 0.5;
const NUMBERED_PROGRAM_MINIMUM = 20;

// { sections, toolGroups, flow, hiddenLabels }.
// A section { lineNumber, endLine, text, comment } runs from its N line, or the O
// number of a subprogram, to the line before the next section. A tool group { tool, colorIndex, lineNumber,
// startLine, endLine, comment } starts at its tool change, or at an N line just
// before it. `flow` is MetaExecutionTrace.readProgramFlow's result, and
// `hiddenLabels` how many N lines a fully numbered program left out. `keepLines`
// are N lines never left out, such as where a computed GOTO went.
function getProgramSections(document, keepLines = []) {
	const flow = readProgramFlow(document);
	const lastLine = document.lineCount - 1;
	const toolGroups = getToolGroups(document, flow, lastLine);
	const labels = getSectionLabels(document, flow, toolGroups, keepLines);
	const sections = labels.map((label, index) => ({
		lineNumber: label.lineNumber,
		endLine: index + 1 < labels.length ? labels[index + 1].lineNumber - 1 : lastLine,
		text: label.text,
		comment: readComment(document, label.lineNumber)
	}));
	return { sections, toolGroups, flow, hiddenLabels: flow.labels.length - labels.filter(label => !label.isProgram).length };
}

function getSectionLabels(document, flow, toolGroups, keepLines) {
	const programs = flow.programs.slice(1).map(program => ({
		lineNumber: program.startLine,
		text: `O${flow.codeLines[program.startLine].match(/\d+/)[0]}`,
		isProgram: true
	}));
	return [...getShownLabels(document, flow, toolGroups, keepLines), ...programs].sort((left, right) => left.lineNumber - right.lineNumber);
}

function getShownLabels(document, flow, toolGroups, keepLines) {
	const codeLineCount = flow.codeLines.reduce((count, line) => count + (line.trim() ? 1 : 0), 0);
	if (flow.labels.length < NUMBERED_PROGRAM_MINIMUM || flow.labels.length < codeLineCount * NUMBERED_PROGRAM_SHARE) return flow.labels;
	const kept = new Set([
		...keepLines,
		...flow.gotos.map(goto => goto.targetLine),
		...flow.calls.map(call => call.targetLine),
		...toolGroups.flatMap(group => [group.startLine, group.lineNumber])
	]);
	return flow.labels.filter(({ lineNumber }) => kept.has(lineNumber)
		|| isLabelOnly(flow.codeLines[lineNumber])
		|| readComment(document, lineNumber) !== "");
}

// Consecutive calls of one tool are one group. A group ends with its program: a
// subprogram is run with whichever tool it is called with.
function getToolGroups(document, flow, lastLine) {
	const labelLines = new Set(flow.labels.map(label => label.lineNumber));
	const groups = [];
	for (const range of getToolRanges(document, getMotionOptions(document))) {
		const program = flow.programs.findLast(item => item.startLine <= range.startLine);
		const last = groups[groups.length - 1];
		const previous = last && last.lineNumber >= program.startLine ? last : undefined;
		if (previous && previous.tool === range.tool) continue;
		// T on the block before M6 is part of the tool change.
		const calledAt = range.calledAt ?? range.startLine;
		const callLine = flow.codeLines.slice(calledAt + 1, range.startLine).some(line => line.trim()) ? range.startLine : calledAt;
		const startLine = findLeadingLabel(flow.codeLines, labelLines, callLine, previous ? previous.lineNumber : program.startLine - 1);
		if (previous) previous.endLine = startLine - 1;
		groups.push({
			tool: range.tool,
			colorIndex: range.colorIndex,
			lineNumber: range.startLine,
			startLine,
			endLine: Math.min(lastLine, program.endLine),
			comment: readComment(document, calledAt) || readComment(document, range.startLine)
		});
	}
	return groups;
}

// The line of an N label alone on its line just above, past blank lines and
// comments; otherwise the line itself.
function findLeadingLabel(codeLines, labelLines, lineNumber, floor) {
	for (let line = lineNumber - 1; line > floor; line--) {
		if (!codeLines[line].replace(/[;%]/g, "").trim()) continue;
		return labelLines.has(line) && isLabelOnly(codeLines[line]) ? line : lineNumber;
	}
	return lineNumber;
}

function isLabelOnly(codeLine) {
	return /^\s*N\d+\s*;?\s*$/i.test(codeLine);
}

function readComment(document, lineNumber) {
	const text = document.lineAt(lineNumber).text;
	const range = getCommentRanges(text)[0];
	return range ? text.slice(range.start + 1, range.end).trim() : "";
}

module.exports = { getProgramSections };
