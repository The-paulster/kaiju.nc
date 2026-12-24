// Role: turn a program's sections and its Trace into the N map's blocks, rows
// and arrows. Sections belong to ../MetaProgramSections.js and every run and
// jump count to ../MetaExecutionTrace.js; nothing is executed here.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { getLineOccurrence, getAssumedMacros } = require("../MetaExecutionTrace");
const { getProgramSections } = require("../MetaProgramSections");
const { TOOL_COLORS } = require("../MetaToolModel");

// Runs that ended before the program did, so later code wasn't reached and
// counts in the loop it stopped in are only a minimum.
const CUT_SHORT = new Set(["capped", "repeating", "error"]);

// `trace` is a finished passive trace of this version, or undefined: then the
// map shows the program as written, without counts.
function buildNMap(document, trace) {
	const jumps = trace ? trace.jumps : new Map();
	const calls = trace ? trace.calls : new Map();
	const returns = trace ? trace.returns : new Map();
	const callsFromFiles = trace ? trace.callsFromFiles : new Map();
	const { sections, toolGroups, flow, hiddenLabels } = getProgramSections(document, [...jumps.values(), ...calls.values(), callsFromFiles].flatMap(targets => [...targets.keys()]));
	const blocks = makeBlocks(sections, toolGroups, flow);
	const blockAt = makeBlockFinder(blocks);
	const runsOf = line => (trace && getLineOccurrence(trace, line)?.count) || 0;
	const cutShort = Boolean(trace) && CUT_SHORT.has(trace.stopReason);

	for (const goto of flow.gotos) addGotoRow(goto, blockAt, jumps);
	const loopEnds = new Map();
	for (const loop of flow.loops) {
		addLoopRow(loop, blockAt, jumps, runsOf);
		if (loop.endLine !== undefined) loopEnds.set(loop.endLine, loop);
	}
	const skipped = new Set((trace ? trace.problems : []).filter(problem => problem.kind === "skippedCall").map(problem => problem.lineNumber));
	for (const call of flow.calls) addCallRow(call, blockAt, calls, skipped);
	addOtherJumpRows(document, flow, loopEnds, blockAt, jumps);

	blocks.forEach((block, index) => {
		block.rows.sort((left, right) => left.line - right.line);
		if (trace) addCounts(block, blocks[index - 1], { blockAt, jumps, calls, callsFromFiles, returns, runsOf, cutShort, loopEnds, arrivedAt: trace.stoppedOnArrival ? trace.stopLine : undefined });
	});
	if (cutShort) markOpenCounts(blocks, jumps, [trace.stopLine, ...trace.stopCallLines]);
	const stopLoop = cutShort && trace.stop && trace.stop.loop ? markStopLoop(blocks, blockAt, trace.stop.loop) : undefined;
	return {
		blocks,
		hiddenLabels,
		traced: Boolean(trace),
		cutShort: cutShort ? { line: trace.stopLine, message: getStopMessage(trace), ...(stopLoop ? { loop: stopLoop } : {}) } : undefined,
		assumed: trace ? getAssumedMacros(trace).zero : [],
		assumedEmpty: trace ? getAssumedMacros(trace).empty : []
	};
}

function makeBlocks(sections, toolGroups, flow) {
	const blocks = sections.map(section => ({ id: section.lineNumber, line: section.lineNumber, endLine: section.endLine, name: section.text, comment: section.comment, rows: [] }));
	const first = sections.length ? sections[0].lineNumber : 0;
	const hasCodeBefore = flow.codeLines.slice(0, first).some(line => line.replace(/^\s*(?:%|O\d+)\s*;?\s*$/i, "").trim());
	if (hasCodeBefore) blocks.unshift({ id: 0, line: 0, endLine: first - 1, name: vscode.l10n.t("Start"), comment: "", rows: [] });
	for (const block of blocks) {
		const calls = toolGroups.filter(group => group.lineNumber >= block.line && group.lineNumber <= block.endLine);
		const active = calls[0] || toolGroups.findLast(group => group.startLine <= block.line && group.endLine >= block.line);
		block.tools = calls.map(group => [group.tool, group.comment].filter(Boolean).join(" "));
		block.color = active ? TOOL_COLORS[active.colorIndex] : undefined;
		block.ends = [...new Set(flow.ends.filter(end => end.lineNumber >= block.line && end.lineNumber <= block.endLine).map(end => end.kind))];
	}
	return blocks;
}

function makeBlockFinder(blocks) {
	return line => {
		let low = 0;
		let high = blocks.length - 1;
		while (low <= high) {
			const middle = (low + high) >> 1;
			if (blocks[middle].line > line) high = middle - 1;
			else if (blocks[middle].endLine < line) low = middle + 1;
			else return blocks[middle];
		}
		return undefined;
	};
}

function addGotoRow(goto, blockAt, jumps) {
	const block = blockAt(goto.lineNumber);
	if (!block) return;
	const all = jumps.get(goto.lineNumber) || new Map();
	// A line can have two, after THEN and after ELSE.
	const taken = goto.computed ? all : new Map([...all].filter(([line]) => line === goto.targetLine));
	const lines = goto.computed ? [...taken.keys()] : goto.targetLine === undefined ? [] : [goto.targetLine];
	const edges = lines.filter(line => blockAt(line)).map(line => ({ to: blockAt(line).id, count: taken.get(line) || 0 }));
	block.rows.push({
		kind: "goto",
		line: goto.lineNumber,
		target: goto.computed ? "" : `N${goto.target}`,
		computed: goto.computed ? goto.target : undefined,
		names: goto.computed ? lines.map(line => blockAt(line)?.name).filter(Boolean) : undefined,
		missing: !goto.computed && goto.targetLine === undefined,
		condition: formatCondition(goto.condition),
		count: sum(taken.values()),
		edges
	});
}

// A subprogram call; the way back isn't drawn. One in another file has no arrow.
function addCallRow(call, blockAt, calls, skipped) {
	const block = blockAt(call.lineNumber);
	if (!block) return;
	const taken = calls.get(call.lineNumber) || new Map();
	const lines = new Set([...taken.keys(), call.targetLine].filter(Number.isInteger));
	block.rows.push({
		kind: "call",
		line: call.lineNumber,
		target: call.text,
		names: [...taken.keys()].map(target => Number.isInteger(target) ? blockAt(target)?.name : target).filter(Boolean),
		count: sum(taken.values()),
		skipped: skipped.has(call.lineNumber),
		edges: [...lines].filter(line => blockAt(line)).map(line => ({ to: blockAt(line).id, count: taken.get(line) || 0 }))
	});
}

// A pass is each time the loop's body was entered.
function addLoopRow(loop, blockAt, jumps, runsOf) {
	const block = blockAt(loop.lineNumber);
	if (!block) return;
	const exits = jumps.get(loop.lineNumber) || new Map();
	block.rows.push({
		kind: "while",
		line: loop.lineNumber,
		condition: formatCondition(loop.condition),
		count: Math.max(0, runsOf(loop.lineNumber) - sum(exits.values())),
		edges: makeFlowEdges(exits, block, blockAt)
	});
}

// END going back to a WHILE in another block, or a skipped IF branch that
// crosses blocks.
function addOtherJumpRows(document, flow, loopEnds, blockAt, jumps) {
	const known = new Set([...flow.gotos, ...flow.loops, ...flow.calls].map(item => item.lineNumber));
	for (const [line, targets] of jumps) {
		const block = known.has(line) ? undefined : blockAt(line);
		const edges = block ? makeFlowEdges(targets, block, blockAt) : [];
		if (edges.length) block.rows.push({ kind: loopEnds.has(line) ? "end" : "skip", line, text: flow.codeLines[line].trim(), count: sum(edges.map(edge => edge.count)), edges });
	}
}

// Arrows for jumps other than GOTO: those inside the block, or on to the line
// right after it, are ordinary flow.
function makeFlowEdges(targets, block, blockAt) {
	return [...targets].filter(([line]) => {
		const target = blockAt(line);
		return target && target !== block && line !== block.endLine + 1;
	}).map(([line, count]) => ({ to: blockAt(line).id, count }));
}

function addCounts(block, previous, { blockAt, jumps, calls, callsFromFiles, returns, runsOf, cutShort, loopEnds, arrivedAt }) {
	let back = 0;
	let arrivedByArrow = 0;
	let loopPasses = 0;
	for (const [line, targets] of jumps) {
		const count = targets.get(block.line);
		if (!count) continue;
		const from = blockAt(line);
		const isGoto = from && from.rows.some(row => row.line === line && row.kind === "goto");
		// `N10 WHILE…` reading its condition again isn't another run of N10.
		if (from === block && loopEnds.has(line)) loopPasses += count;
		else if (isGoto || from !== previous) {
			arrivedByArrow += count;
			if (line >= block.line) back += count;
		}
	}
	// The way back from a call isn't drawn, but M99 P didn't run on from the block above.
	for (const targets of [...calls.values(), callsFromFiles, ...returns.values()]) arrivedByArrow += targets.get(block.line) || 0;
	// The last jump, when Trace stopped before running the line it went to.
	if (arrivedAt === block.line) arrivedByArrow--;
	block.runs = runsOf(block.line) - loopPasses;
	const entries = block.runs - back;
	if (!cutShort && back && entries > 1) block.perEntry = { entries, each: block.runs / entries };
	if (previous) previous.next = { to: block.id, count: Math.max(0, block.runs - arrivedByArrow) };
}

// The counts of every block in a loop the run stopped inside could still grow.
function markOpenCounts(blocks, jumps, stopLines) {
	const loops = [];
	for (const [line, targets] of jumps) for (const target of targets.keys()) if (stopLines.some(stopLine => target <= stopLine && stopLine <= line)) loops.push([target, line]);
	for (const block of blocks) {
		block.open = block.runs > 0 && loops.some(([start, end]) => block.line <= end && block.endLine >= start);
		for (const row of block.rows) row.open = row.count > 0 && loops.some(([start, end]) => row.line >= start && row.line <= end);
	}
}

// Highlights the exact blocks, rows, jump arrows and fallthrough arrows of the
// loop that stopped Trace (from `trace.stop.loop`).
function markStopLoop(blocks, blockAt, loop) {
	const cycle = loop.jumps && loop.jumps.length ? loop.jumps : [{ from: loop.back, to: loop.top }];
	const indexById = new Map(blocks.map((block, index) => [block.id, index]));
	const blockIds = [];
	const seenIds = new Set();
	const visitBlock = block => {
		if (!block) return;
		block.inStopLoop = true;
		if (!seenIds.has(block.id)) {
			seenIds.add(block.id);
			blockIds.push(block.id);
		}
	};
	let current = loop.top;
	for (const jump of cycle) {
		const startBlock = blockAt(current);
		const fromBlock = blockAt(jump.from);
		const toBlock = blockAt(jump.to);
		if (startBlock && fromBlock) {
			const startIndex = indexById.get(startBlock.id);
			const endIndex = indexById.get(fromBlock.id);
			if (startIndex !== undefined && endIndex !== undefined && startIndex <= endIndex) {
				for (let index = startIndex; index <= endIndex; index++) {
					visitBlock(blocks[index]);
					if (index < endIndex && blocks[index].next && blocks[index].next.to === blocks[index + 1].id) {
						blocks[index].next.inStopLoop = true;
					}
				}
			}
		} else {
			visitBlock(startBlock);
			visitBlock(fromBlock);
		}
		if (fromBlock && toBlock) {
			const row = fromBlock.rows.find(item => item.line === jump.from);
			if (row) {
				row.inStopLoop = true;
				for (const edge of row.edges) if (edge.to === toBlock.id) edge.inStopLoop = true;
			}
		}
		visitBlock(toBlock);
		current = jump.to;
	}
	return {
		top: loop.top,
		back: loop.back,
		blocks: blockIds.map(id => {
			const block = blocks[indexById.get(id)];
			return { id: block.id, name: block.name, line: block.line };
		})
	};
}

function getStopMessage(trace) {
	const problem = trace.problems.findLast(item => item.lineNumber === trace.stopLine) || trace.problems[trace.problems.length - 1];
	return problem ? localizeMetaText(problem.message, vscode.l10n.bundle) : vscode.l10n.t("Trace stopped here.");
}

function formatCondition(condition) {
	if (!condition) return "";
	return condition.trim().replace(/^\[([\s\S]*)\]$/, "$1").replace(/\s*\b(EQ|NE|GT|GE|LT|LE|AND|OR|XOR)\b\s*|(?<=[\d\].])(EQ|NE|GT|GE|LT|LE|AND|OR|XOR)(?=[-#\d[.]|[A-Z]{2,5}\s*\[)/gi, (match, spaced, compact) => ` ${(spaced || compact).toUpperCase()} `).trim();
}

function sum(values) {
	let total = 0;
	for (const value of values) total += value;
	return total;
}

module.exports = { buildNMap, formatCondition };
