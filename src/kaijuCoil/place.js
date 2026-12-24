// Role: what stands in the way where Coil's code would go, and what the lines after it
// would do differently. The shared engine runs them both ways; nothing is worked out here.
const vscode = require("vscode");
const { maskCodeLine, parseWords } = require("../MetaMotionEngine");
const { PLANES } = require("./code");
const { runLines } = require("./reader");
const { CONTROL_FLOW } = require("./sources");
const { formatNumber } = require("./terms");

const LINES_AFTER = 30;
const LINES_BEFORE = 60;

// The lines that run after a line, up to the next branch: { lines, isClear }. isClear:
// the program ends there, so nothing else follows.
function readFollowing(program, line) {
	const { document, options } = program;
	const lines = [];
	for (let next = line + 1; next < Math.min(document.lineCount, line + 1 + LINES_AFTER); next++) {
		const { text } = document.lineAt(next);
		const code = maskCodeLine(text, options);
		if (isProgramEnd(code)) return { lines, isClear: true };
		if (CONTROL_FLOW.test(code)) return { lines, isClear: false };
		lines.push({ lineNumber: next, text });
	}
	return { lines, isClear: line + 1 + LINES_AFTER >= document.lineCount };
}

const isProgramEnd = code => !/\bIF|GOTO/i.test(code) && parseWords(code).some(({ letter, value }) => letter === "M" && [2, 30, 99].includes(value));

// M30 and nothing after it that could be jumped to.
function isPastEnd({ document, options }, line) {
	for (let before = line - 1; before >= Math.max(0, line - LINES_BEFORE); before--) {
		const code = maskCodeLine(document.lineAt(before).text, options);
		if (isProgramEnd(code)) return true;
		if (/^\s*\/?\s*[ON]\d/i.test(code)) return false;
	}
	return false;
}

const known = position => Object.fromEntries(["x", "y", "z"].map(axis => [axis, Number.isFinite(position[axis]) ? position[axis] : 0]));
const groupByLine = moves => {
	const groups = new Map();
	for (const move of moves) groups.set(move.line, [...(groups.get(move.line) || []), move]);
	return groups;
};
const last = list => list[list.length - 1];

// Whether a line after needs a motion code (0 to 3) that the code before it ends without.
function needsMotion(program, following, from, to) {
	const run = motionCode => groupByLine(runLines(program, { ...program.state, position: known(program.state.position), motionCode }, following.lines.map(({ text }) => text)).moves);
	const [before, after] = [run(from), run(to)];
	for (const [line, moves] of before) if (after.has(line) && last(after.get(line)).motionCode !== last(moves).motionCode) return true;
	return !before.size && !following.isClear;
}

// Notes on the lines after. before and after: their moves with the program as it is and
// as it would be, each with `line` counted from the first line after. isArcLine: an arc
// that is already in the program is changed.
function getFollowingNotes(following, before, after, isArcLine = false) {
	const notes = [];
	const [was, now] = [groupByLine(before), groupByLine(after)];
	const once = new Set();
	const put = (kind, name, text) => {
		if (once.has(name)) return;
		once.add(name);
		notes.push([kind, text]);
	};
	for (const [index, { lineNumber }] of following.lines.entries()) {
		if (!was.has(index) || !now.has(index)) continue;
		const [old, next] = [last(was.get(index)), last(now.get(index))];
		const number = lineNumber + 1;
		if (old.motionCode !== next.motionCode) {
			put("error", "motion", vscode.l10n.t("Line {0} has no G code of its own, so it would become a G{1}. Give it one first.", number, next.motionCode));
			break;
		}
		const isNew = text => /arc/i.test(text) && !old.warnings.includes(text);
		if (next.motionCode > 1 && next.warnings.some(isNew)) {
			put("warning", "arc", vscode.l10n.t("The arc on line {0} starts where this ends, and no longer fits.", number));
			continue;
		}
		const axes = ["x", "y", "z"];
		if (axes.some(axis => Math.abs(old.end[axis] - old.start[axis]) > 1e-6 && Math.abs(old.end[axis] - next.end[axis]) > 1e-3)) put("warning", "shift", vscode.l10n.t("From line {0} on, the program would be somewhere else: it is incremental from here.", number));
		// The line right after an arc, when it can't be kept as its line out.
		const held = isArcLine && !once.size && old.motionCode > 0 && index === Math.min(...was.keys())
			&& axes.find(axis => Math.abs(old.end[axis] - old.start[axis]) <= 1e-6 && Math.abs(old.end[axis] - next.end[axis]) > 1e-3);
		if (held) put("warning", "held", vscode.l10n.t("Line {0} would cut at {1}{2} and not at {1}{3} as it does now.", number, held.toUpperCase(), formatNumber(next.end[held], 3), formatNumber(old.end[held], 3)));
		const sameStart = axes.every(axis => Math.abs(old.start[axis] - next.start[axis]) < 1e-4);
		const rate = move => move.distance / move.timeSeconds;
		if (old.motionCode > 0 && sameStart && Math.abs(rate(old) / rate(next) - 1) > 0.005) put("warning", "feed", vscode.l10n.t("Line {0} would cut at another feed.", number));
	}
	return notes;
}

// Going sideways from the bottom of a hole without going up first.
function getLeavingNote(following, plane, before, after) {
	const { u, v, w } = PLANES[plane];
	const [first] = after;
	const at = first && following.lines[first.line];
	if (!at) return [];
	const travel = axis => Math.abs(first.end[axis.toLowerCase()] - first.start[axis.toLowerCase()]);
	if (travel(u) < 1e-6 && travel(v) < 1e-6) return [];
	if (first.motionCode === 0) return [["warning", vscode.l10n.t("Line {0} rapids sideways from the bottom. Retract in {1} before it.", at.lineNumber + 1, w)]];
	const axis = w.toLowerCase();
	const old = before.find(move => move.line === first.line);
	if (!old || Math.abs(old.end[axis] - first.end[axis]) < 1e-4) return [];
	return [["warning", vscode.l10n.t("Line {0} would cut at {1}{2} and not at {3}{4} as it does now.", at.lineNumber + 1, w, formatNumber(first.end[axis], 3), w, formatNumber(old.end[axis], 3))]];
}

// Notes on the place itself: the modes that are on, and the height it starts at.
function getPlaceNotes(session, v) {
	const { program, state: S } = session;
	const { state } = program;
	const isArc = S.shape === "arc";
	const isThere = program.kind === "arc" && isArc;
	const notes = [];
	if (state.feedMode === "inverseTime") {
		if (!isThere) notes.push(["error", vscode.l10n.t("F is inverse time here: every move needs its own, which Coil doesn't write.")]);
		else if (S.touched) notes.push(["warning", vscode.l10n.t("F is inverse time here, so check it for the new length.")]);
	}
	if (!isThere && program.kind !== "block" && isPastEnd(program, program.kind === "new" ? program.insertLine : program.lineNumber + 1)) notes.push(["error", vscode.l10n.t("The program has ended here, so this would never run.")]);
	if (!isThere && state.cannedCycle) notes.push(["error", vscode.l10n.t("{0} is on here, and this would end it. Put it before the cycle or after it.", state.cannedCycle)]);
	if (!isArc && state.cutterCompensation) notes.push(["error", vscode.l10n.t("{0} is on here. Coil writes the path of the tool's centre, so cancel it first.", state.cutterCompensation)]);
	if (!isThere || S.touched) for (const word of Object.values(state.activeTransforms)) notes.push(["warning", vscode.l10n.t("{0} is on here, and the drawing doesn't show what it does.", word)]);
	if (isArc && program.kind === "new" && !Number.isFinite(state.feed) && state.feedMode !== "inverseTime") notes.push(["warning", vscode.l10n.t("No feed is set here.")]);
	if (!isArc) notes.push(...getHeightNotes(session, v));
	return notes;
}

// The rapid to the centre, at the height the tool is at.
function getHeightNotes({ program, state: S, getCentre, fmt, getAxisValue }, v) {
	const { u, v: second, w } = PLANES[S.plane];
	const centre = getCentre();
	const here = [u, second].map(getAxisValue);
	if (here.every((value, index) => Math.abs(value - centre[index]) < 1e-6)) return [];
	const at = program.state.position[w.toLowerCase()];
	if (!Number.isFinite(at)) return [["warning", vscode.l10n.t("{0} isn't known here, so check that the rapid to the centre is clear.", w)]];
	const top = S.shape === "helix" ? S.incremental ? at + v.top : v.top : Math.max(0, S.incremental ? at + v.bottom : v.bottom);
	return at < top - 1e-6 ? [["warning", S.shape === "helix"
		? vscode.l10n.t("The rapid to the centre is at {0}{1}, below the top. Retract first.", w, formatNumber(at, 3))
		: vscode.l10n.t("The rapid to the centre is at {0}{1}, below {2}{3}. Retract first.", w, formatNumber(at, 3), w, fmt(top))]] : [];
}

module.exports = { readFollowing, needsMotion, getFollowingNotes, getLeavingNote, getPlaceNotes };
