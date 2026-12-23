// Role: what the Coil page shows: its fields, notes, code and drawing. The drawing
// and its warnings are the shared engine's run of the code itself.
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
	const unavailable = program.unavailable || S.shape === "arc" && !S.arc && "The position isn't known here, so an arc has nowhere to start." || undefined;
	if (unavailable && program.unavailable) return { model: { unavailable }, fixes: [] };
	const arc = S.shape === "arc";
	const axes = PLANES[S.plane];
	const written = unavailable ? undefined : session.written;
	const preview = written ? runPreview(session) : { moves: [], problems: [], notes: [] };
	const v = arc ? undefined : session.measure();
	const notes = unavailable ? [["warning", unavailable]] : arc ? getArcNotes(session) : getTurnNotes(session, v);
	if (!unavailable) notes.push(...getPlaceNotes(session, v));
	if (!unavailable && (S.touched || program.kind === "new") && startsElsewhere()) notes.push(["warning", "The program comes here again from another place. Abs fits only the first.", "Use Inc", useIncremental]);
	for (const text of new Set([...preview.problems, ...preview.moves.flatMap(move => move.warnings)])) notes.push(["error", text]);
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
		options: unavailable ? [] : arc ? [["useRadius", "Write R", S.arc.useRadius]]
			: [
				...(S.shape !== "spiral" ? [["arcIn", "Arc in and out", S.arcIn]] : []),
				...(S.shape === "helix" ? [["even", "Even turns", S.even], ["flat", "Flat pass", S.flat]] : []),
				...(S.shape !== "spiral" ? [["feedAtWall", "Feed at the wall", S.feedAtWall]] : [])
			],
		notes: shown.map(([kind, text, button], index) => ({ kind, text, button: button && shown[index][3] ? button : "" })),
		lines: written ? written.lines : [],
		facts: written ? [`${plain(Math.round(total(cutting, "distance") * 10) / 10)} ${program.state.programUnits === "inch" ? "in" : "mm"}`, getTime(total(cutting, "seconds"))].filter(Boolean).join(", ") : "",
		moves: preview.moves.map(({ warnings, ...move }) => move),
		canApply: Boolean(written) && !notes.some(([kind]) => kind === "error") && (program.kind === "new" || S.touched || S.shape !== "arc" && program.kind === "arc"),
		applyLabel: program.kind === "new" || program.kind === "arc" && !arc ? "Insert" : "Replace",
		applyTitle: program.kind === "new" || program.kind === "arc" && !arc ? program.replaceBlank ? `On line ${program.lineNumber + 1}` : `After line ${program.lineNumber + 1}` : "",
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
	const line = number => `line ${number + 1}`;
	return [
		{
			id: "arc", label: existing ? `Arc, ${line(existing.lineNumber)}` : "New arc",
			join: arc.lineIn && { name: "tangentIn", label: `Tangent with ${line(arc.lineIn.lineNumber)}`, on: "tangentIn" in arc.given, is: bend(arc.shape.startAngle, arc.lineIn.angle) < 0.02 }
		},
		{
			id: "out", label: arc.hasLine ? `Line out${lineOut ? `, ${line(lineOut.lineNumber)}` : ""}` : "", hasLine: arc.hasLine,
			// A line that is already there is always part of its arc.
			canRemove: arc.hasLine && !(existing && existing.lineOut), canAdd: !arc.hasLine && !(existing && existing.lineOut), addLabel: lineOut ? `Use ${line(lineOut.lineNumber)} as the line out` : "Add a line out",
			join: arc.hasLine && { name: "tangentOut", label: "Tangent with the arc", on: "tangentOut" in arc.given, is: bend(arc.shape.endAngle, arc.shape.outAngle) < 0.02 }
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
	if (program.kind === "arc" && program.arc.fullCircle) return [["", "A full circle has no other end to change. Circle and Helix write new ones."]];
	if (S.message) notes.push([S.message.kind, S.message.text]);
	if (program.kind === "arc" && !S.touched) notes.push(...program.arc.problems.map(text => ["error", text]));
	if (written && written.fixed.length) {
		const many = written.fixed.length > 1;
		notes.push(["warning", `${written.fixed.join(", ")} can't follow the macro here, so ${many ? "they are" : "it is"} fixed at today's value.`, !arc.useRadius && "radius" in arc.given ? "Write R instead" : "", useRadius]);
	}
	const into = arc.lineIn ? bend(arc.shape.startAngle, arc.lineIn.angle) : undefined;
	const out = arc.hasLine ? bend(arc.shape.endAngle, arc.shape.outAngle) : undefined;
	// What is already programmed is rounded, so small corners are not mentioned.
	const isCorner = angle => angle !== undefined && angle >= (S.touched || program.kind === "new" ? 0.02 : 0.15);
	const corners = [isCorner(into) && `${tenths(into)}° corner going in`, isCorner(out) && `${tenths(out)}° corner going out`].filter(Boolean);
	if (corners.length) notes.push(["warning", `${corners.join(", ")}.`]);
	else if (into !== undefined || out !== undefined) notes.push(["good", into !== undefined && out !== undefined ? "Tangent at both ends." : into !== undefined ? "Tangent going in." : "Tangent going out."]);
	const missing = getFreedoms() - Object.keys(arc.given).length;
	if (missing > 0) notes.push(["", `${missing} more ${missing === 1 ? "value" : "values"} would pin it down.`]);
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
	for (const name of bad) notes.push(["error", isMacro(fields[name]) ? `${fields[name]} has no value here.` : `${labels[name]} needs a number, a macro or an expression.`]);
	if (v.tool < 0) notes.push(["error", "The tool can't be less than 0."]);
	if (evaluate(fields.feed) <= 0) notes.push(["error", isMacro(fields.feed) ? `${fields.feed} is ${plain(evaluate(fields.feed))} here. The feed has to be more than 0.` : "The feed has to be more than 0."]);
	else if (session.written && session.written.lines.some(({ text }) => ZERO_FEED.test(text))) notes.push(["error", "The feed is too small: it would be written as F0."]);
	if (S.shape === "helix" && S.by === "turns" && !(Number.isInteger(evaluate(fields.turns)) && evaluate(fields.turns) > 0)) notes.push(["error", "Turns has to be a whole number, 1 or more."]);
	if (S.shape === "helix" && S.by === "ramp" && !(evaluate(fields.ramp) > 0 && evaluate(fields.ramp) < 90)) notes.push(["error", "The ramp has to be between 0 and 90°."]);
	if (v.radius <= 0) notes.push(["error", S.given === "radius" ? "The path radius has to be more than 0." : `A ⌀${plain(v.tool)} tool doesn't fit in a ⌀${plain(v.hole)} hole.`]);
	const one = inch ? "0.05" : "1.";
	if (!bad.length && S.shape === "helix") {
		if (!(v.pitch > 0)) notes.push(["error", "A depth per turn of 0 or less would never finish.", `Use ${one}`, setField("pitch", one)]);
		else if (!(v.depth < 0)) notes.push(["error", S.incremental ? "The depth has to be negative." : `Final ${PLANES[S.plane].w} has to be below the top.`, S.incremental ? "" : "Swap them", session.swapHeights]);
		else if (v.turns > MOST_TURNS) notes.push(["error", `${v.turns} turns is more than Coil writes (${MOST_TURNS}).`]);
		else {
			addLoopNotes(session, notes, v.turns > MANY_TURNS && `${v.turns} turns is ${v.turns} lines.`);
			if (!S.even && Math.abs(v.last - v.pitch) > 1e-6) notes.push(["", `The last turn is ${plain(v.last)}.`]);
			if (!S.loop && (S.by === "turns" ? [fields.turns] : [S.by === "pitch" ? fields.pitch : "", fields.bottom, fields.top]).some(isMacro)) notes.push(["", `${v.turns} turns at today's values. With a Loop macro the control counts them.`]);
		}
	}
	if (!bad.length && S.shape === "spiral") {
		const halves = Math.ceil(v.radius / v.step - 1e-9) * 2;
		if (!(v.step > 0)) notes.push(["error", "A step of 0 or less would never finish.", `Use ${one}`, setField("step", one)]);
		else {
			if (v.step > v.tool) notes.push(["warning", `That step leaves rings with a ⌀${plain(v.tool)} tool.`, `Use ${fmt(v.tool * 0.6)}`, setField("step", fmt(v.tool * 0.6))]);
			addLoopNotes(session, notes, halves > 2 * MANY_TURNS && `${halves} half turns is ${halves} lines.`);
			if ([fields.step, ...(S.given === "radius" ? [fields.radius] : [fields.hole, fields.tool])].some(isMacro)) notes.push(["warning", `${halves} half turns at today's values, in a loop too. Check the step if a macro changes.`]);
		}
	}
	if (S.shape !== "spiral" && v.hole > 2 * v.tool + 1e-6 && !notes.some(([kind]) => kind === "error")) notes.push(["warning", `Leaves a ⌀${plain(v.hole - 2 * v.tool)} core.`, "Use a spiral", change({ shape: "spiral" })]);
	if (S.changed && !S.touched) notes.unshift(["warning", "This block no longer matches its values: it was edited, or a macro changed. Replace would write it again.", "Write it again", () => {}]);
	return notes;
}

// The loop macro is the user's own choice; say when it would upset something.
function addLoopNotes(session, notes, tooMany) {
	const { program, state: S, getLoopMacro, getDoNumber, target } = session;
	if (!S.loop) {
		if (tooMany) notes.push(["warning", `${tooMany} Type a macro of yours in Loop to shorten it.`]);
		return;
	}
	const macro = getLoopMacro();
	if (!macro) {
		notes.push(["error", "Loop takes one macro, such as #100."]);
		return;
	}
	if (!getDoNumber()) notes.push(["error", "Three loops already run here, the most a control allows."]);
	const resolved = program.resolveMacro(macro);
	const number = Number(resolved.slice(1));
	if (!/^#\d+$/.test(resolved)) notes.push(["error", `${macro} has no macro number here.`]);
	else if (!(number > 0) || number >= 1000 && number < 10000) notes.push(["error", `Loop can't use ${macro}: the control has its own use for it.`]);
	const uses = text => (String(text).match(/#(?:\d+|[A-Za-z_]\w*)/g) || []).some(item => program.resolveMacro(item) === resolved);
	const user = session.getFields().find(name => name !== "loop" && !session.isAuto(name) && uses(S.fields[name]));
	if (user) notes.push(["error", `Loop can't use ${macro}: ${session.getLabels()[user]} does.`]);
	const used = /^#\d+$/.test(resolved) ? program.findMacroUse(resolved, target) : undefined;
	if (used !== undefined) notes.push(["warning", `${macro} is also used on line ${used + 1}.`]);
	const { usableMacros } = program;
	if (usableMacros && usableMacros.ranges.length && isMacroInRanges(resolved, usableMacros.ranges) === false) notes.push(["warning", `${macro} isn't in the usable macros of ${usableMacros.machine}.`]);
}

module.exports = { makeView };
