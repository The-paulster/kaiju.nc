// Role: what the Coil page shows: its fields, notes, code and drawing. The drawing
// and its warnings are the shared engine's run of the code itself.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { MOST_TURNS } = require("./block");
const { PLANES, getAxisScale } = require("./code");
const { getFollowingNotes, getLeavingNote, getPlaceNotes } = require("./place");
const { runLines } = require("./reader");
const { formatNumber } = require("./terms");
const { isMacroInRanges } = require("../MetaMacroEngine");

// Enough lines that a loop is worth typing.
const MANY_TURNS = 12;
// Engine notes that aren't about the shape: the feed and rapids are the program's.
const NOT_ABOUT_SHAPE = /zero\.|Rapid rate|RPM|unknown/i;
// A feed too small for its decimals, as Coil writes it.
const ZERO_FEED = /^[^(]*F0\.(?!\d)/;
// Enough points for the drawing, however many turns there are.
const MOST_POINTS = 6000;

const plain = value => formatNumber(value, 4).replace(/\.$/, "");
const tenths = value => formatNumber(value, 1).replace(/\.$/, "");

function makeView(session) {
	const { program, state: S } = session;
	const { startsElsewhere, useIncremental } = session;
	const unavailable = program.unavailable || S.shape === "arc" && !S.arc && vscode.l10n.t("The position isn't known here, so an arc has nowhere to start.") || undefined;
	if (unavailable && program.unavailable) return { model: { unavailable: localizeMetaText(unavailable, vscode.l10n.bundle) }, fixes: [] };
	const arc = S.shape === "arc";
	const axes = PLANES[S.plane];
	const written = unavailable ? undefined : session.written;
	const preview = written ? runPreview(session) : { moves: [], problems: [], notes: [] };
	const v = arc ? undefined : session.measure();
	const notes = unavailable ? [["warning", unavailable]] : arc ? getArcNotes(session) : getTurnNotes(session, v);
	if (!unavailable) notes.push(...getPlaceNotes(session, v));
	if (!unavailable && (S.touched || program.kind === "new") && startsElsewhere()) notes.push(["warning", vscode.l10n.t("The program comes here again from another place. Abs fits only the first."), vscode.l10n.t("Use Inc"), useIncremental]);
	for (const text of new Set([...preview.problems, ...preview.moves.flatMap(move => move.warnings)])) notes.push(["error", localizeMetaText(text, vscode.l10n.bundle)]);
	if (S.touched || program.kind !== "arc") notes.push(...preview.notes);
	// What stops it being written comes first.
	const isError = ([kind]) => kind === "error";
	const shown = [...notes.filter(isError), ...notes.filter(note => !isError(note))].slice(0, 6);
	const fixes = shown.map(note => note[3]);
	const labels = session.getLabels();
	const cutting = preview.moves.filter(move => move.code);
	const total = (moves, name) => moves.reduce((sum, move) => sum + (move[name] || 0), 0);
	const model = {
		shape: S.shape, plane: S.plane, planes: Object.entries(PLANES).filter(([name]) => program.codes[name] || name === program.state.arcPlane).map(([name, plane]) => [name, `${plane.u} ${plane.v}`]),
		planeFixed: arc && program.kind === "arc" || program.kind === "block",
		axes, turn: arc ? S.arc ? S.arc.shape.turn : 1 : S.turn, codes: { cw: program.codes.cw, ccw: program.codes.ccw },
		inch: program.state?.programUnits === "inch", incremental: S.incremental, canUseArc: program.kind !== "block",
		fields: unavailable ? [] : session.getFields().map(name => {
			const auto = session.isAuto(name);
			const text = session.getText(name) || "";
			const value = session.evaluate(text);
			return { name, label: labels[name], text, auto, bad: S.wrong === name || name !== "loop" && !auto && !Number.isFinite(value), value: !auto && name !== "loop" && session.isMacro(text) && Number.isFinite(value) ? plain(value) : "" };
		}),
		groups: arc && S.arc ? getGroups(session) : [],
		options: unavailable ? [] : arc ? [["useRadius", vscode.l10n.t("Write R"), S.arc.useRadius]]
			: [
				...(S.shape !== "spiral" ? [["arcIn", vscode.l10n.t("Arc in and out"), S.arcIn]] : []),
				...(S.shape === "helix" ? [["even", vscode.l10n.t("Even turns"), S.even], ["flat", vscode.l10n.t("Flat pass"), S.flat]] : []),
				...(S.shape !== "spiral" ? [["feedAtWall", vscode.l10n.t("Feed at the wall"), S.feedAtWall]] : [])
			],
		notes: shown.map(([kind, text, button], index) => ({ kind, text, button: button && shown[index][3] ? button : "" })),
		lines: written ? written.lines : [],
		facts: written ? [`${plain(Math.round(total(cutting, "distance") * 10) / 10)} ${program.state.programUnits === "inch" ? "in" : "mm"}`, getTime(total(cutting, "seconds"))].filter(Boolean).join(", ") : "",
		moves: preview.moves.map(({ warnings, ...move }) => move),
		canApply: Boolean(written) && !notes.some(([kind]) => kind === "error") && (program.kind === "new" || S.touched || S.shape !== "arc" && program.kind === "arc"),
		applyLabel: program.kind === "new" || program.kind === "arc" && !arc ? vscode.l10n.t("Insert") : vscode.l10n.t("Replace"),
		applyTitle: program.kind === "new" || program.kind === "arc" && !arc ? program.replaceBlank ? vscode.l10n.t("On line {0}", program.lineNumber + 1) : vscode.l10n.t("After line {0}", program.lineNumber + 1) : "",
		touched: S.touched,
		drawing: unavailable ? undefined : arc ? getArcDrawing(session) : { ...getSizes(v), centre: session.getCentre(), startAngle: session.evaluate(S.fields.startAngle), topShown: getTop(session, v) }
	};
	return { model, fixes };
}

function getTime(seconds) {
	if (!(seconds > 0)) return "";
	const whole = Math.round(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const getSizes = ({ tool, radius, hole, depth, pitch, turns, each, last }) => ({ tool, radius, hole, depth, pitch, turns, each, last });

// Where the helix starts, in the same coordinates as the moves.
function getTop({ program, state: S }, v) {
	const axis = PLANES[S.plane].w;
	const at = program.state.position[axis.toLowerCase()];
	return S.incremental ? (Number.isFinite(at) ? at : 0) + v.top : v.top;
}

// The written code, run from where it will stand with the lines after it. An axis not
// known yet counts as 0.
function runPreview({ program, state: S, written, getFollowing, setting }) {
	const position = { ...program.state.position };
	for (const axis of ["x", "y", "z"]) if (!Number.isFinite(position[axis])) position[axis] = 0;
	const parts = written.lines.map(line => line.part);
	const following = getFollowing();
	const after = following.lines.map(({ text }) => text);
	const run = lines => {
		const result = runLines(program, { ...program.state, position }, [...lines, ...after]);
		const isAfter = move => move.line >= lines.length;
		return { problems: result.problems.filter(({ line }) => line < lines.length).map(({ message }) => message), moves: result.moves.filter(move => !isAfter(move)), after: result.moves.filter(isAfter).map(move => ({ ...move, line: move.line - lines.length })) };
	};
	const { moves, problems, after: next } = run(written.lines.map(line => line.text));
	following.before = following.before || run(getReplacedLines(program, S)).after;
	const notes = getFollowingNotes(following, following.before, next, S.shape === "arc" && program.kind === "arc");
	if (S.shape !== "arc") notes.push(...getLeavingNote(following, S.plane, following.before, next));
	const { u, v, w } = PLANES[S.plane];
	// Across the plane X is a radius, but a depth along it is as programmed, like its fields.
	const axes = [[u, 1], [v, 1], [w, getAxisScale(setting, w)]].map(([axis, by]) => [axis.toLowerCase(), by]);
	const each = Math.max(8, Math.floor(MOST_POINTS / Math.max(1, moves.length)));
	return {
		problems, notes,
		moves: moves.map(move => ({
			code: move.motionCode, part: parts[move.line], line: move.line, distance: move.distance, seconds: move.timeSeconds,
			points: thin(move.points, each).map(point => axes.map(([axis, by]) => Math.round(point[axis] * by * 1e4) / 1e4)),
			warnings: parts[move.line] ? (move.warnings || []).filter(text => !NOT_ABOUT_SHAPE.test(text)) : []
		}))
	};
}

// The lines as they are now, where there are any.
function getReplacedLines({ kind, arc, block, document }, S) {
	if (kind === "block") return Array.from({ length: block.end - block.start + 1 }, (_, index) => document.lineAt(block.start + index).text);
	const isThere = kind === "arc" && S.shape === "arc";
	const lineOut = isThere ? arc.lineOut : S.arc && S.arc.hasLine && S.arc.lineOut;
	return [isThere && arc.text, lineOut && lineOut.text].filter(Boolean);
}

function thin(points, most) {
	if (points.length <= most) return points;
	const step = (points.length - 1) / (most - 1);
	return Array.from({ length: most }, (_, index) => points[Math.round(index * step)]);
}

function getGroups({ program, state: S, bend }) {
	const { arc } = S;
	const existing = program.kind === "arc" ? program.arc : undefined;
	const lineOut = existing ? existing.lineOut : arc.lineOut;
	const line = number => vscode.l10n.t("line {0}", number + 1);
	return [
		{
			id: "arc", label: existing ? vscode.l10n.t("Arc, {0}", line(existing.lineNumber)) : vscode.l10n.t("New arc"),
			join: arc.lineIn && { name: "tangentIn", label: vscode.l10n.t("Tangent with {0}", line(arc.lineIn.lineNumber)), on: "tangentIn" in arc.given, is: bend(arc.shape.startAngle, arc.lineIn.angle) < 0.02 }
		},
		{
			id: "out", label: arc.hasLine ? (lineOut ? vscode.l10n.t("Line out, {0}", line(lineOut.lineNumber)) : vscode.l10n.t("Line out")) : "", hasLine: arc.hasLine,
			// A line that is already there is always part of its arc.
			canRemove: arc.hasLine && !(existing && existing.lineOut), canAdd: !arc.hasLine && !(existing && existing.lineOut), addLabel: lineOut ? vscode.l10n.t("Use {0} as the line out", line(lineOut.lineNumber)) : vscode.l10n.t("Add a line out"),
			join: arc.hasLine && { name: "tangentOut", label: vscode.l10n.t("Tangent with the arc"), on: "tangentOut" in arc.given, is: bend(arc.shape.endAngle, arc.shape.outAngle) < 0.02 }
		}
	];
}

function getArcDrawing({ state: S, bend, degrees }) {
	const { shape, lineIn, hasLine, others } = S.arc;
	const show = ({ start, end, centre, out, radius, startAngle, sweep, turn, outAngle, outLength }) => ({ start, end, centre, out, radius, startAngle, sweep, turn, outAngle, outLength });
	return {
		...show(shape), hasLine, outDegrees: degrees(shape.outAngle), lineIn: lineIn && lineIn.angle, others: others.slice(0, 2).map(show),
		tangentIn: Boolean(lineIn) && bend(shape.startAngle, lineIn.angle) < 0.02, tangentOut: hasLine && bend(shape.endAngle, shape.outAngle) < 0.02
	};
}

// Notes are [kind, text, button, what the button does].
function getArcNotes({ program, state: S, written, bend, getFreedoms, useRadius }) {
	const notes = [];
	const { arc } = S;
	if (program.kind === "arc" && program.arc.fullCircle) return [["", vscode.l10n.t("A full circle has no other end to change. Circle and Helix write new ones.")]];
	if (S.message) notes.push([S.message.kind, S.message.text]);
	if (program.kind === "arc" && !S.touched) notes.push(...program.arc.problems.map(text => ["error", text]));
	if (written && written.fixed.length) {
		const many = written.fixed.length > 1;
		notes.push(["warning", many ? vscode.l10n.t("{0} can't follow the macro here, so they are fixed at today's value.", written.fixed.join(", ")) : vscode.l10n.t("{0} can't follow the macro here, so it is fixed at today's value.", written.fixed.join(", ")), !arc.useRadius && "radius" in arc.given ? vscode.l10n.t("Write R instead") : "", useRadius]);
	}
	const into = arc.lineIn ? bend(arc.shape.startAngle, arc.lineIn.angle) : undefined;
	const out = arc.hasLine ? bend(arc.shape.endAngle, arc.shape.outAngle) : undefined;
	// What is already programmed is rounded, so small corners are not mentioned.
	const isCorner = angle => angle !== undefined && angle >= (S.touched || program.kind === "new" ? 0.02 : 0.15);
	if (isCorner(into) && isCorner(out)) notes.push(["warning", vscode.l10n.t("{0}° corner going in, {1}° corner going out.", tenths(into), tenths(out))]);
	else if (isCorner(into)) notes.push(["warning", vscode.l10n.t("{0}° corner going in.", tenths(into))]);
	else if (isCorner(out)) notes.push(["warning", vscode.l10n.t("{0}° corner going out.", tenths(out))]);
	else if (into !== undefined || out !== undefined) notes.push(["good", into !== undefined && out !== undefined ? vscode.l10n.t("Tangent at both ends.") : into !== undefined ? vscode.l10n.t("Tangent going in.") : vscode.l10n.t("Tangent going out.")]);
	const missing = getFreedoms() - Object.keys(arc.given).length;
	if (missing > 0) notes.push(["", missing === 1 ? vscode.l10n.t("{0} more value would pin it down.", missing) : vscode.l10n.t("{0} more values would pin it down.", missing)]);
	return notes;
}

function getTurnNotes(session, v) {
	const { program, state: S, evaluate, isMacro, getLabels, setField, fmt, getFields, isAuto, change } = session;
	const notes = [];
	const labels = getLabels();
	const { fields } = S;
	const inch = program.state.programUnits === "inch";
	if (S.message) notes.push([S.message.kind, S.message.text]);
	const bad = getFields().filter(name => name !== "loop" && !isAuto(name) && !Number.isFinite(evaluate(fields[name])));
	for (const name of bad) notes.push(["error", isMacro(fields[name]) ? vscode.l10n.t("{0} has no value here.", fields[name]) : vscode.l10n.t("{0} needs a number, a macro or an expression.", labels[name])]);
	if (v.tool < 0) notes.push(["error", vscode.l10n.t("The tool can't be less than 0.")]);
	if (evaluate(fields.feed) <= 0) notes.push(["error", isMacro(fields.feed) ? vscode.l10n.t("{0} is {1} here. The feed has to be more than 0.", fields.feed, plain(evaluate(fields.feed))) : vscode.l10n.t("The feed has to be more than 0.")]);
	else if (session.written && session.written.lines.some(({ text }) => ZERO_FEED.test(text))) notes.push(["error", vscode.l10n.t("The feed is too small: it would be written as F0.")]);
	if (S.shape === "helix" && S.by === "turns" && !(Number.isInteger(evaluate(fields.turns)) && evaluate(fields.turns) > 0)) notes.push(["error", vscode.l10n.t("Turns has to be a whole number, 1 or more.")]);
	if (S.shape === "helix" && S.by === "ramp" && !(evaluate(fields.ramp) > 0 && evaluate(fields.ramp) < 90)) notes.push(["error", vscode.l10n.t("The ramp has to be between 0 and 90°.")]);
	if (v.radius <= 0) notes.push(["error", S.given === "radius" ? vscode.l10n.t("The path radius has to be more than 0.") : vscode.l10n.t("A ⌀{0} tool doesn't fit in a ⌀{1} hole.", plain(v.tool), plain(v.hole))]);
	const one = inch ? "0.05" : "1.";
	if (!bad.length && S.shape === "helix") {
		if (!(v.pitch > 0)) notes.push(["error", vscode.l10n.t("A depth per turn of 0 or less would never finish."), vscode.l10n.t("Use {0}", one), setField("pitch", one)]);
		else if (!(v.depth < 0)) notes.push(["error", S.incremental ? vscode.l10n.t("The depth has to be negative.") : vscode.l10n.t("Final {0} has to be below the top.", PLANES[S.plane].w), S.incremental ? "" : vscode.l10n.t("Swap them"), session.swapHeights]);
		else if (v.turns > MOST_TURNS) notes.push(["error", vscode.l10n.t("{0} turns is more than Coil writes ({1}).", v.turns, MOST_TURNS)]);
		else {
			addLoopNotes(session, notes, v.turns > MANY_TURNS && vscode.l10n.t("{0} turns is {1} lines. Type a macro of yours in Loop to shorten it.", v.turns, v.turns));
			if (!S.even && Math.abs(v.last - v.pitch) > 1e-6) notes.push(["", vscode.l10n.t("The last turn is {0}.", plain(v.last))]);
			if (!S.loop && (S.by === "turns" ? [fields.turns] : [S.by === "pitch" ? fields.pitch : "", fields.bottom, fields.top]).some(isMacro)) notes.push(["", vscode.l10n.t("{0} turns at today's values. With a Loop macro the control counts them.", v.turns)]);
		}
	}
	if (!bad.length && S.shape === "spiral") {
		const halves = Math.ceil(v.radius / v.step - 1e-9) * 2;
		if (!(v.step > 0)) notes.push(["error", vscode.l10n.t("A step of 0 or less would never finish."), vscode.l10n.t("Use {0}", one), setField("step", one)]);
		else {
			if (v.step > v.tool) notes.push(["warning", vscode.l10n.t("That step leaves rings with a ⌀{0} tool.", plain(v.tool)), vscode.l10n.t("Use {0}", fmt(v.tool * 0.6)), setField("step", fmt(v.tool * 0.6))]);
			addLoopNotes(session, notes, halves > 2 * MANY_TURNS && vscode.l10n.t("{0} half turns is {1} lines. Type a macro of yours in Loop to shorten it.", halves, halves));
			if ([fields.step, ...(S.given === "radius" ? [fields.radius] : [fields.hole, fields.tool])].some(isMacro)) notes.push(["warning", vscode.l10n.t("{0} half turns at today's values, in a loop too. Check the step if a macro changes.", halves)]);
		}
	}
	if (S.shape !== "spiral" && v.hole > 2 * v.tool + 1e-6 && !notes.some(([kind]) => kind === "error")) notes.push(["warning", vscode.l10n.t("Leaves a ⌀{0} core.", plain(v.hole - 2 * v.tool)), vscode.l10n.t("Use a spiral"), change({ shape: "spiral" })]);
	if (S.changed && !S.touched) notes.unshift(["warning", vscode.l10n.t("This block no longer matches its values: it was edited, or a macro changed. Replace would write it again."), vscode.l10n.t("Write it again"), () => {}]);
	return notes;
}

// The loop macro is the user's own choice; say when it would upset something.
function addLoopNotes(session, notes, tooMany) {
	const { program, state: S, getLoopMacro, getDoNumber, target } = session;
	if (!S.loop) {
		if (tooMany) notes.push(["warning", tooMany]);
		return;
	}
	const macro = getLoopMacro();
	if (!macro) {
		notes.push(["error", vscode.l10n.t("Loop takes one macro, such as #100.")]);
		return;
	}
	if (!getDoNumber()) notes.push(["error", vscode.l10n.t("Three loops already run here, the most a control allows.")]);
	const resolved = program.resolveMacro(macro);
	const number = Number(resolved.slice(1));
	if (!/^#\d+$/.test(resolved)) notes.push(["error", vscode.l10n.t("{0} has no macro number here.", macro)]);
	else if (!(number > 0) || number >= 1000 && number < 10000) notes.push(["error", vscode.l10n.t("Loop can't use {0}: the control has its own use for it.", macro)]);
	const uses = text => (String(text).match(/#(?:\d+|[A-Za-z_]\w*)/g) || []).some(item => program.resolveMacro(item) === resolved);
	const user = session.getFields().find(name => name !== "loop" && !session.isAuto(name) && uses(S.fields[name]));
	if (user) notes.push(["error", vscode.l10n.t("Loop can't use {0}: {1} does.", macro, session.getLabels()[user])]);
	const used = /^#\d+$/.test(resolved) ? program.findMacroUse(resolved, target) : undefined;
	if (used !== undefined) notes.push(["warning", vscode.l10n.t("{0} is also used on line {1}.", macro, used + 1)]);
	const { usableMacros } = program;
	if (usableMacros && usableMacros.ranges.length && isMacroInRanges(resolved, usableMacros.ranges) === false) notes.push(["warning", vscode.l10n.t("{0} isn't in the usable macros of {1}.", macro, usableMacros.machine)]);
}

module.exports = { makeView };
