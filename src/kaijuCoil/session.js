// Role: Coil's panel state: what it shows for a place in the program, what each
// change there does, and the lines it would write. It never touches the editor or the
// page; reader.js reads the program and the shared engine draws the result.
const vscode = require("vscode");
const { getFreedoms, makeShape, solveArc, give } = require("./arc");
const { PLANES, INCREMENTAL_LETTERS, getAxisScale, getTurnCount, writeTurns, writeArc } = require("./code");
const { followMacros } = require("./formulas");
const { MOST_TURNS, MOST_HALVES, readMark, writeMark, matches } = require("./block");
const { num, isNum, typed, formatNumber, formatFeed, formatTypedFeed, scale, add, subtract, word } = require("./terms");
const { TANGENT_WITHIN, getMotionWord, readProgram, readNewArc } = require("./reader");
const { readFollowing, needsMotion } = require("./place");
const { makeView } = require("./view");
const { replaceWords } = require("./lines");

const DEGREES = Math.PI / 180;
const JOINS = ["tangentIn", "tangentOut"];
const ARC_FIELDS = ["startAngle", "endAngle", "radius", "sweep", "endU", "endV", "centreU", "centreV"];
const LINE_FIELDS = ["outAngle", "outLength", "outU", "outV"];
const ANGLE_FIELDS = ["startAngle", "endAngle", "sweep", "outAngle"];
const TURN_FIELDS = {
	circle: ["centreU", "centreV", "hole", "tool", "radius", "startAngle", "bottom", "feed"],
	helix: ["centreU", "centreV", "hole", "tool", "radius", "startAngle", "top", "bottom", "pitch", "turns", "ramp", "feed", "loop"],
	spiral: ["centreU", "centreV", "hole", "tool", "radius", "step", "bottom", "startAngle", "feed", "loop"]
};
const NEEDED = { circle: ["centreU", "centreV", "tool", "startAngle", "bottom", "feed"], helix: ["centreU", "centreV", "tool", "startAngle", "top", "bottom", "feed"], spiral: ["centreU", "centreV", "tool", "startAngle", "bottom", "step", "feed"] };
const MACROS = /#(?:\d+|[A-Za-z_]\w*)/g;

const isMacro = text => /[#[]/.test(text);
const degrees = angle => {
	const value = Math.atan2(Math.sin(angle), Math.cos(angle)) / DEGREES;
	return Math.abs(value) < 1e-9 ? 0 : value < -180 + 1e-9 ? 180 : value;
};
const bend = (a, b) => Math.abs(degrees(a - b));

// The circle through three points; 0 when they are in line.
function getRadiusThrough([ax, ay], [bx, by], [cx, cy]) {
	const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
	if (Math.abs(d) < 1e-9) return 0;
	const [p, q, r] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
	return Math.hypot(ax - (p * (by - cy) + q * (cy - ay) + r * (ay - by)) / d, ay - (p * (cx - bx) + q * (ax - cx) + r * (bx - ax)) / d);
}

// What stays from one place to the next: the shape last used and its sizes.
const makeDefaults = inch => ({
	shape: "helix", turn: 1, arcTurn: 1, given: "hole", by: "pitch", arcIn: true, flat: true, even: true, feedAtWall: true, loop: "",
	fields: inch
		? { hole: "1.", tool: "0.5", radius: "0.25", startAngle: "0.", top: "0.", bottom: "-0.5", pitch: "0.1", turns: "4.", ramp: "2.", step: "0.2", feed: "20." }
		: { hole: "30.", tool: "12.", radius: "9.", startAngle: "0.", top: "0.", bottom: "-10.", pitch: "2.", turns: "4.", ramp: "2.", step: "6.", feed: "500." }
});

function createSession() {
	const remembered = { mm: makeDefaults(false), inch: makeDefaults(true) };
	let program;
	let S;
	let typing;
	let written;
	let following;

	const isInch = () => program.state?.programUnits === "inch";
	const places = () => isInch() ? 4 : 3;
	const fmt = value => formatNumber(value, places());
	const getProgramFeed = () => program.getSources().f || formatFeed(program.state.feed, places());
	const evaluate = (text, values) => program.evaluate(text, values);
	const axes = () => PLANES[S.plane];
	const settings = () => remembered[isInch() ? "inch" : "mm"];
	const getTarget = () => program.kind === "block" ? { start: program.block.start, end: program.block.end }
		: program.kind === "arc" ? { start: program.lineNumber, end: program.lineNumber } : undefined;

	const setting = () => ({
		plane: S.plane, programPlane: program.state.arcPlane,
		incremental: S.incremental, programIncremental: program.state.distanceMode === "incremental",
		codes: program.codes, places: places(), uvw: program.uvw, diameter: program.diameter
	});

	// The program's own text for an axis where the tool is, or the number.
	const here = axis => {
		const at = program.state.position[axis.toLowerCase()];
		return program.getSources()[axis.toLowerCase()] || (Number.isFinite(at) ? fmt(at) : "0.");
	};
	const hereTerm = axis => {
		const text = program.getSources()[axis.toLowerCase()];
		return text ? typed(text, evaluate) : num(program.state.position[axis.toLowerCase()]);
	};

	// Shows what is at a place. With `shape`, a new one there instead.
	function load(next, shape) {
		program = next;
		typing = undefined;
		const base = settings();
		S = { shape: shape || base.shape, plane: program.state ? program.state.arcPlane : "xy", incremental: Boolean(program.state) && program.state.distanceMode === "incremental", touched: false, message: undefined, alternatives: {}, userFields: new Set() };
		if (program.unavailable) return;
		if (program.kind === "arc" && !shape) loadArc(program.arc);
		else if (program.kind === "block" && !shape) loadBlock(program.block);
		else if (S.shape === "arc") loadNewArc(S.plane);
		else loadTurns(base);
	}

	function loadTurns(base) {
		Object.assign(S, { turn: base.turn, given: base.given, by: base.by, arcIn: base.arcIn, flat: base.flat, even: base.even, feedAtWall: base.feedAtWall, loop: base.loop });
		S.fields = { ...base.fields, centreU: S.incremental ? "0." : here(axes().u), centreV: S.incremental ? "0." : here(axes().v) };
		if (S.incremental) S.fields.top = "0.";
		if (Number.isFinite(program.state.feed) && program.state.feed > 0) S.fields.feed = getProgramFeed();
		// The usual feed would be far too fast.
		else if (program.state.feedMode === "perRev") S.fields.feed = "";
	}

	function loadBlock(block) {
		const base = settings();
		const read = readMark(block, base);
		Object.assign(S, read, { shape: block.shape, turn: block.turn });
		S.changed = !read.complete || !isWritable() || !matches(writeBlock().map(line => line.text), block.lines, program.options);
	}

	function loadArc(arc) {
		S.shape = "arc";
		S.plane = arc.plane;
		S.incremental = arc.incremental;
		S.arc = { start: arc.start, shape: arc.shape, lineIn: arc.lineIn, sources: readArcSources(arc.lineIn), hasLine: Boolean(arc.lineOut), given: {}, others: [], useRadius: false };
		if (arc.fullCircle) return;
		const find = (words, letter) => words.filter(word => word.letter === letter).pop();
		const { given } = S.arc;
		// As programmed: the end of an arc that doesn't fit isn't on its circle.
		const showEnd = (index, to, from) => fmt((to[index] - (S.incremental ? from[index] : 0)) * getAxisScale(setting(), index ? axes().v : axes().u));
		for (const [index, name] of ["endU", "endV"].entries()) {
			given[name] = readEnd(arc.words, index, axisSources(S.arc.sources.start)[index] || showEnd(index, arc.start, [0, 0]), showEnd(index, arc.end, arc.start));
		}
		const radius = find(arc.words, "R");
		const centre = [["centreU", axes().i], ["centreV", axes().j]].map(([name, letter]) => [name, find(arc.words, letter)]);
		// I and J are measured from the start; the field shows the centre when absolute.
		// With macros about, the value that was written is the one to keep.
		const isLive = [given.endU, given.endV].some(isMacro) || !S.incremental && axisSources(S.arc.sources.start).some(Boolean);
		const [chordU, chordV] = [0, 1].map(index => Math.abs(arc.shape.end[index] - arc.start[index]));
		const byCentre = centre.filter(([name, item]) => item && (S.incremental || scaleOf(name) === 1));
		const typedCentre = byCentre.find(([, item]) => isMacro(item.raw)) || isLive && byCentre.find(([name]) => name === (chordV >= chordU ? "centreU" : "centreV"));
		S.arc.useRadius = Boolean(radius) && !centre.some(([, word]) => word);
		const tangent = arc.lineIn && bend(arc.shape.startAngle, arc.lineIn.angle) < TANGENT_WITHIN;
		if (typedCentre) {
			const [name, { raw }] = typedCentre;
			given[name] = S.incremental ? raw : word("", add(typed(raw, evaluate), startTerm(name === "centreU" ? 0 : 1)), places());
			S.arc.rawCentre = { name, text: given[name], raw };
		} else if (radius && (isMacro(radius.raw) || isLive || !tangent)) given.radius = radius.raw.replace(/^-/, "");
		else if (tangent) given.tangentIn = "";
		else given.radius = fmt(arc.shape.radius);
		if (arc.lineOut) {
			for (const [index, name] of ["outU", "outV"].entries()) given[name] = readEnd(arc.lineOut.words, index, given[index ? "endV" : "endU"], showEnd(index, arc.lineOut.end, arc.end));
		}
	}

	// Where a line's words put an axis of the plane, in the mode that is shown: as written,
	// or, with macros, from where the axis was (`from`) when the word is a travel or there
	// is none. `number` is the place itself.
	function readEnd(words, index, from, number) {
		const axis = index ? axes().v : axes().u;
		const find = letter => words.filter(word => word.letter === letter).pop();
		const own = find(axis);
		const travel = program.lathe && find(INCREMENTAL_LETTERS[axis]) || program.state.distanceMode === "incremental" && own;
		const item = S.incremental ? travel : own !== travel && own;
		if (item) return item.raw;
		if (S.incremental || !isMacro(from) && !(travel && isMacro(travel.raw))) return number;
		return travel ? word("", add(typed(from, evaluate), typed(travel.raw, evaluate)), places()) : from;
	}

	function loadNewArc(plane) {
		const base = settings();
		S.shape = "arc";
		S.plane = plane;
		const found = readNewArc(program, plane);
		if (!found) {
			S.arc = undefined;
			return;
		}
		const size = isInch() ? 0.4 : 10;
		const angle = found.lineIn ? found.lineIn.angle : 0;
		const shape = makeShape([angle, Math.PI / 2, size, angle + base.arcTurn * Math.PI / 2, size * 2], base.arcTurn, found.start);
		S.arc = { start: found.start, shape, lineIn: found.lineIn, sources: readArcSources(found.lineIn), hasLine: false, given: {}, others: [], useRadius: false, lineOut: found.lineOut };
		const join = found.lineIn ? { tangentIn: "" } : { startAngle: fmt(degrees(angle)) };
		S.arc.given = { ...join, radius: fmt(size), sweep: "90." };
		resolve();
	}

	// A line after the arc: one already there keeps its end, and the arc is fitted to it.
	function addLine(lineOut) {
		const { arc } = S;
		arc.hasLine = true;
		if (!lineOut) {
			arc.given = { ...arc.given, tangentOut: "", outLength: fmt(arc.shape.radius * 2) };
			return;
		}
		const size = arc.shape.radius;
		arc.given = { ...("tangentIn" in arc.given ? { tangentIn: "" } : { startAngle: arc.given.startAngle }), tangentOut: "" };
		const along = [lineOut.end[0] - arc.start[0], lineOut.end[1] - arc.start[1]];
		// Side the line's end lies on.
		const start = arc.shape.startAngle;
		const side = Math.sign(Math.cos(start) * along[1] - Math.sin(start) * along[0]) || 1;
		arc.shape = makeShape([start, Math.PI / 3, Math.min(size, Math.hypot(...along) / 4 || size), start + side * Math.PI / 3, Math.hypot(...along) / 2 || size], side, arc.start);
		if (!S.incremental) for (const [index, name] of ["outU", "outV"].entries()) {
			const axis = index ? axes().v : axes().u;
			arc.given[name] = readEnd(lineOut.words, index, here(axis), fmt(lineOut.end[index] * getAxisScale(setting(), axis)));
		}
		arc.given.radius = fmt(arc.shape.radius);
	}

	// The program's own text for where the arc, and the line in, start.
	const readArcSources = lineIn => ({ start: program.getSources(), lineIn: lineIn && lineIn.from ? lineIn.getSources({ evaluate }) : undefined });
	const axisSources = sources => [axes().u, axes().v].map(axis => sources[axis.toLowerCase()]);

	function startTerm(index) {
		const text = axisSources(S.arc.sources.start)[index];
		return text ? scale(typed(text, evaluate), 1 / getAxisScale(setting(), index ? axes().v : axes().u)) : num(S.arc.start[index]);
	}

	// A point for other macro values.
	const pointAt = (sources, point, values) => axisSources(sources).map((text, index) => text ? evaluate(text, values) / getAxisScale(setting(), index ? axes().v : axes().u) : point[index]);

	function lineInAngle(values) {
		const { lineIn, sources, start } = S.arc;
		if (!lineIn || !values) return lineIn && lineIn.angle;
		if (!lineIn.from) return lineIn.varies ? NaN : lineIn.angle;
		const from = pointAt(sources.lineIn, lineIn.from, values);
		const to = pointAt(sources.start, start, values);
		return Math.atan2(to[1] - from[1], to[0] - from[0]);
	}

	// The end of the arc, following what its fields follow.
	function endTerm(index) {
		const name = index ? "endV" : "endU";
		const { given, shape } = S.arc;
		if (name in given) {
			const own = scale(typed(given[name], evaluate), 1 / scaleOf(name));
			return S.incremental ? add(startTerm(index), own) : own;
		}
		const following = readGivens().follow(index ? "dV" : "dU", 1, index);
		return following && following.term || num(shape.end[index]);
	}


	// ---- Arc values, as shown: X as programmed, ends absolute or from the start.

	const scaleOf = name => {
		const axis = name.endsWith("U") ? axes().u : name.endsWith("V") ? axes().v : "";
		// I, J and K are always radii.
		return name.startsWith("centre") && S.incremental ? 1 : getAxisScale(setting(), axis);
	};
	const originOf = (name, start = S.arc.start) => {
		if (!S.incremental) return 0;
		return { endU: start[0], endV: start[1], centreU: start[0], centreV: start[1] }[name] || 0;
	};
	const solverName = name => S.incremental && name === "outU" ? "outAlongU" : S.incremental && name === "outV" ? "outAlongV" : name;
	const fieldName = name => name === "outAlongU" ? "outU" : name === "outAlongV" ? "outV" : name;
	const toSolver = (name, value, start) => value / scaleOf(name) + originOf(name, start);

	function arcValue(name, shape = S.arc.shape) {
		const by = scaleOf(name);
		const origin = originOf(name);
		switch (name) {
			case "startAngle": return degrees(shape.startAngle);
			case "endAngle": return degrees(shape.endAngle);
			case "outAngle": return degrees(shape.outAngle);
			case "sweep": return shape.sweep / DEGREES;
			case "radius": return shape.radius;
			case "outLength": return shape.outLength;
			case "endU": return (shape.end[0] - origin) * by;
			case "endV": return (shape.end[1] - origin) * by;
			case "centreU": return (shape.centre[0] - origin) * by;
			case "centreV": return (shape.centre[1] - origin) * by;
			case "outU": return (shape.out[0] - (S.incremental ? shape.end[0] : 0)) * by;
			case "outV": return (shape.out[1] - (S.incremental ? shape.end[1] : 0)) * by;
		}
		return NaN;
	}

	function makeProblem(given = S.arc.given, values) {
		const { arc } = S;
		const start = values ? pointAt(arc.sources.start, arc.start, values) : arc.start;
		const givens = {};
		for (const name of Object.keys(given)) givens[solverName(name)] = JOINS.includes(name) ? true : toSolver(name, evaluate(given[name], values), start);
		return { start, lineInAngle: lineInAngle(values), turn: arc.shape.turn, hasLine: arc.hasLine, givens, shortest: isInch() ? 0.0002 : 0.005 };
	}

	function resolve() {
		const { arc } = S;
		const result = solveArc(makeProblem(), arc.shape);
		if (result.failed) {
			arc.others = [];
			return false;
		}
		arc.shape = result.shape;
		arc.others = result.others;
		return true;
	}

	// Gives a value. Typing gives it again at each key, from where typing began.
	function giveValue(name, text) {
		const { arc } = S;
		const from = typing && typing.name === name ? typing : { given: arc.given, shape: arc.shape, others: arc.others };
		const putBack = () => Object.assign(arc, { given: from.given, shape: from.shape, others: from.others });
		const value = JOINS.includes(name) ? true : toSolver(name, evaluate(text));
		if (Number.isNaN(value)) {
			putBack();
			S.message = { kind: "error", text: isMacro(text) ? vscode.l10n.t("{0} has no value here.", text) : vscode.l10n.t("{0} needs a number, a macro or an expression.", getLabels()[name]) };
			return false;
		}
		const result = give({ ...makeProblem(from.given), turn: from.shape.turn }, from.shape, solverName(name), value);
		if (result.result.failed) {
			putBack();
			S.message = { kind: "error", text: vscode.l10n.t("No arc fits that with the other values.") };
			return false;
		}
		arc.given = {};
		for (const item of Object.keys(result.givens)) arc.given[fieldName(item)] = fieldName(item) === name ? text : from.given[fieldName(item)];
		arc.shape = result.result.shape;
		arc.others = result.result.others;
		const released = result.released.map(fieldName).filter(item => !(item in arc.given) && !(name === "tangentIn" && item === "startAngle"));
		S.message = released.length ? { kind: "", text: vscode.l10n.t("Let go of {0} to fit it.", released.map(item => getLabels()[item]).join(" and ")) } : undefined;
		return true;
	}

	function release(name) {
		delete S.arc.given[name];
		S.message = undefined;
		resolve();
	}

	// The typed values as they are written, and what follows from them.
	function readGivens() {
		const { arc } = S;
		const { given, shape, sources } = arc;
		const isTangent = "tangentIn" in given && Boolean(arc.lineIn);
		const texts = {};
		const known = {};
		if ("tangentOut" in given) known.tangentOut = num(0);
		for (const name of Object.keys(given)) {
			if (JOINS.includes(name)) continue;
			const term = typed(given[name], evaluate);
			const own = scale(term, 1 / scaleOf(name));
			const index = name.endsWith("V") ? 1 : 0;
			const fromStart = S.incremental ? own : subtract(own, startTerm(index));
			const quantity = { endU: "dU", endV: "dV", centreU: "iU", centreV: "iV", outU: S.incremental ? "pU" : "oU", outV: S.incremental ? "pV" : "oV" }[name];
			known[quantity || name] = quantity ? fromStart : term;
			if (isNum(term)) continue;
			// Still at the end of the arc, so not a word of the line.
			if (!S.incremental && name.startsWith("out") && given[name] === given[name.replace("out", "end")]) continue;
			if (name === "radius") texts.radius = scale(term, shape.sweep > Math.PI + 1e-9 ? -1 : 1);
			else if (arc.rawCentre && arc.rawCentre.name === name && arc.rawCentre.text === given[name]) texts[name] = typed(arc.rawCentre.raw, evaluate);
			else texts[name] = name.startsWith("centre") ? fromStart : term;
		}
		for (const axis of ["U", "V"]) if (known[`o${axis}`] && known[`d${axis}`]) known[`p${axis}`] = subtract(known[`o${axis}`], known[`d${axis}`]);
		const used = new Map();
		const starts = [...(!S.incremental || isTangent ? axisSources(sources.start) : []), ...(isTangent && sources.lineIn ? axisSources(sources.lineIn) : [])];
		for (const text of [...Object.values(given), ...starts]) for (const name of text && text.match(MACROS) || []) {
			const key = program.resolveMacro(name);
			if (!used.has(key)) used.set(key, { name, value: evaluate(name) });
		}
		const turned = new Set(ANGLE_FIELDS.flatMap(name => (given[name] || "").match(MACROS) || []).map(program.resolveMacro));
		const macros = [...used].map(([key, { name, value }]) => [name, value, turned.has(key)]);
		const withValues = changed => new Map([...program.state.macroValues, ...[...changed].map(([name, value]) => [program.resolveMacro(name), value])]);
		const isSteady = macros.every(([name, value]) => bend(lineInAngle(withValues(new Map([[name, value + 0.37]]))), arc.lineIn && arc.lineIn.angle) < 1e-6);
		if (isTangent && isSteady) known.startAngle = num(degrees(arc.lineIn.angle));
		const follow = followMacros({
			shape, known, macros, startTerms: [startTerm(0), startTerm(1)],
			unsure: [...Object.values(given), ...starts].some(text => text === undefined || text.includes("#[")),
			solveWith: changed => {
				const result = solveArc(makeProblem(given, withValues(changed)), shape, true);
				return result.failed ? undefined : result.shape;
			},
			evaluate: (text, changed) => evaluate(text, withValues(changed))
		});
		return { texts, follow };
	}

	function writeArcCode() {
		const { arc } = S;
		const { texts, follow } = readGivens();
		return writeArc({ shape: arc.shape, texts, useRadius: arc.useRadius, withLine: arc.hasLine }, setting(), follow);
	}

	// ---- Circles, helixes and spirals

	function measure() {
		const { fields } = S;
		const tool = evaluate(fields.tool);
		const radius = S.given === "radius" ? evaluate(fields.radius) : (evaluate(fields.hole) - tool) / 2;
		const hole = S.given === "radius" ? 2 * radius + tool : evaluate(fields.hole);
		const top = evaluate(fields.top);
		const bottom = evaluate(fields.bottom);
		const depth = S.incremental ? bottom : bottom - top;
		const size = Math.abs(depth);
		// Depths are as programmed, and an X that is a diameter goes in by half of it.
		const by = getAxisScale(setting(), axes().w);
		let pitch;
		if (S.by === "turns") pitch = size / Math.max(1, Math.round(evaluate(fields.turns)));
		else if (S.by === "ramp") pitch = Math.tan(evaluate(fields.ramp) * DEGREES) * 2 * Math.PI * radius * by;
		else pitch = evaluate(fields.pitch);
		const turns = pitch > 0 ? getTurnCount(size, pitch) : NaN;
		const each = S.even ? size / turns : Math.min(pitch, size);
		return { tool, radius, hole, top, bottom, depth, pitch, turns, each, last: S.even ? each : size - pitch * (turns - 1), ramp: Math.atan(each / by / (2 * Math.PI * radius)) / DEGREES, step: evaluate(fields.step) };
	}

	function isWritable() {
		if (S.shape === "arc") return Boolean(S.arc) && Object.entries(S.arc.given).every(([name, text]) => JOINS.includes(name) || Number.isFinite(evaluate(text)));
		const { fields } = S;
		const v = measure();
		if (!NEEDED[S.shape].every(name => Number.isFinite(evaluate(fields[name]))) || !(v.radius > 0)) return false;
		if (S.shape === "helix") return v.pitch > 0 && v.depth < 0 && v.turns <= MOST_TURNS && !(S.loop && !getLoopMacro());
		if (S.shape === "spiral") return v.step > 0 && 2 * v.radius / v.step <= MOST_HALVES && !(S.loop && !getLoopMacro());
		return true;
	}

	const getLoopMacro = () => /^#(?:\d+|[A-Za-z_]\w*)$/.test(S.loop.trim()) ? S.loop.trim() : "";
	const getDoNumber = () => program.getDoNumber(getTarget());

	function writeBlock() {
		const fields = { ...S.fields };
		if (S.by !== "pitch") fields.pitch = fmt(measure().pitch);
		const block = { shape: S.shape, turn: S.turn, fields, given: S.given, by: S.by, arcIn: S.arcIn, flat: S.flat, even: S.even, feedAtWall: S.feedAtWall, loop: S.shape === "circle" ? "" : getLoopMacro(), loopDo: getDoNumber() || 1 };
		const { feed, motionCode } = program.state;
		const returns = {
			motion: motionCode < 2 ? getMotionWord(program, motionCode) : undefined,
			feed: feed > 0 ? typed(getProgramFeed(), evaluate) : undefined
		};
		return writeTurns({ ...block, mark: writeMark(S, axes()) }, { ...setting(), ...returns }, evaluate)
			.map(({ text, part }) => ({ text: program.endLine(text), part }));
	}

	// ---- What would be written: { lines: [{ text, part }], edits: [{ line, count, lines }] }

	function write() {
		if (program.unavailable || !isWritable()) return written = undefined;
		if (S.shape !== "arc") {
			const lines = writeBlock();
			const target = program.kind === "block" ? { line: program.block.start, count: program.block.end - program.block.start + 1 } : { line: getInsertLine(), count: program.replaceBlank ? 1 : 0 };
			return written = { lines, fixed: [], edits: [{ ...target, texts: lines.map(line => line.text) }] };
		}
		const code = writeArcCode();
		const { arc } = program;
		const join = (...words) => words.flat().filter(Boolean).join(" ");
		const existing = program.kind === "arc" ? arc : undefined;
		const lineOut = S.arc.hasLine && (existing ? existing.lineOut : S.arc.lineOut);
		const lines = [];
		const edits = [];
		const letters = [axes().u, axes().v, ...(program.lathe ? ["U", "V", "W"].filter((letter, index) => [axes().u, axes().v].includes("XYZ"[index])) : [])];
		const arcText = existing
			? replaceWords(existing.text, existing.words, {
				letters: [...letters, axes().i, axes().j, "R"],
				codes: [2, 3], code: existing.turn === S.arc.shape.turn ? undefined : code.code,
				newWords: code.words, modes: code.modes, dropCodes: code.modes.map(mode => Number(mode.slice(1))).flatMap(value => value === 90 || value === 91 ? [90, 91] : [17, 18, 19])
			})
			: program.endLine(join(code.modes, code.code, code.words));
		lines.push({ text: arcText, part: "arc" });
		edits.push(existing ? { line: existing.lineNumber, count: 1, texts: [arcText] } : { line: getInsertLine(), count: program.replaceBlank ? 1 : 0, texts: [arcText] });
		if (S.arc.hasLine) {
			const lineText = lineOut
				? replaceWords(lineOut.text, lineOut.words, {
					letters, codes: [1], addCode: program.codes.linear, newWords: code.line,
					// Its own G90 or G91 said what the arc's line says now.
					dropCodes: code.modes.some(mode => /^G9[01]$/.test(mode)) ? [90, 91] : []
				})
				: program.endLine(join(program.codes.linear, code.line));
			lines.push({ text: lineText, part: "line" });
			if (lineOut) edits.push({ line: lineOut.lineNumber, count: 1, texts: [lineText] });
			else edits[0].texts.push(lineText);
		}
		const back = [...code.back, getMotionBack()].filter(Boolean);
		if (back.length) {
			const text = program.endLine(join(back));
			lines.push({ text, part: "" });
			edits[edits.length - 1].texts.push(text);
		}
		return written = { lines, fixed: code.fixed, edits };
	}

	// The last line that is written again, or stays before what is new.
	function getLastLine() {
		if (S.shape !== "arc") return program.kind === "block" ? program.block.end : program.replaceBlank ? program.lineNumber : getInsertLine() - 1;
		const lineOut = S.arc.hasLine && (program.kind === "arc" ? program.arc.lineOut : S.arc.lineOut);
		return lineOut ? lineOut.lineNumber : program.kind === "arc" || program.replaceBlank ? program.lineNumber : getInsertLine() - 1;
	}

	// The lines after, and the code they are written after now.
	function getFollowing() {
		const line = getLastLine();
		if (!following || following.line !== line || following.program !== program) following = { line, program, needs: new Map(), ...readFollowing(program, line) };
		return following;
	}

	// G0 or G1 after an arc, for lines after it that go without one.
	function getMotionBack() {
		const { arc } = program;
		const existing = program.kind === "arc" ? arc : undefined;
		const turnCode = turn => turn > 0 ? 3 : 2;
		const lineOut = existing ? existing.lineOut : S.arc.hasLine ? S.arc.lineOut : undefined;
		const own = lineOut ? parseOwn(lineOut) : undefined;
		const before = own !== undefined ? own : existing ? turnCode(existing.turn) : program.state.motionCode;
		const after = S.arc.hasLine ? 1 : turnCode(S.arc.shape.turn);
		if (!(before < 2) || before === after) return "";
		const lines = getFollowing();
		const key = `${before} ${after}`;
		if (!lines.needs.has(key)) lines.needs.set(key, needsMotion(program, lines, before, after));
		return lines.needs.get(key) ? getMotionWord(program, before) : "";
	}

	// The motion code a line after the arc leaves on.
	const parseOwn = lineOut => lineOut.words.some(({ letter, value }) => letter === "G" && value === 1) ? 1 : undefined;

	const getInsertLine = () => program.kind === "new" ? program.insertLine : program.kind === "block" ? program.block.end + 1 : program.lineNumber + 1;

	// ---- Changes

	const touch = () => { S.touched = true; };
	const isPinned = () => Boolean(S && S.touched && (S.shape === "arc" || program.kind === "block"));

	// The caret went somewhere else. A changed arc or block stays until it is written or
	// let go; a new block comes along with the caret, its values kept. In a program in the
	// other units it waits for the caret to come back.
	function follow(next) {
		if (S && S.touched && S.shape !== "arc" && program.kind === "new") settings().draft = S;
		load(next);
		const kept = program.kind === "new" && !program.unavailable && S.shape !== "arc" && settings().draft;
		if (kept) {
			const { feed } = S.fields;
			// What Abs or Inc would give back was worked out from the last place.
			S = { ...kept, message: undefined, alternatives: {} };
			centreHere();
			if (!kept.userFields.has("feed")) S.fields = { ...S.fields, feed };
		}
	}

	// The program changed around a pinned place: keep the changes only if it starts from
	// the same point and modes, and the lines to be written over still say the same.
	function rebase(next) {
		const isNewArc = S.shape === "arc" && S.arc && !program.arc;
		const found = isNewArc && next.kind === "new" && !next.unavailable ? readNewArc(next, S.plane) : next.arc;
		// A line out that isn't used yet may change.
		const usesLine = !isNewArc || S.arc.hasLine && S.arc.lineOut;
		const describe = ({ kind, unavailable, state, block }, arc) => JSON.stringify([
			kind, unavailable, state && [state.position, state.arcPlane, state.distanceMode], block && block.lines,
			arc && [arc.start, arc.lineIn && arc.lineIn.angle, arc.text, usesLine && arc.lineOut && arc.lineOut.text]
		]);
		if (describe(next, found) !== describe(program, isNewArc ? S.arc : program.arc)) {
			load(next);
			S.message = { kind: "", text: vscode.l10n.t("The program changed here, so this starts again.") };
			return;
		}
		program = next;
		if (found) {
			Object.assign(S.arc, { lineIn: found.lineIn, sources: readArcSources(found.lineIn) });
			// One added by hand since is not taken for the one asked for.
			if (isNewArc && (usesLine || !S.arc.hasLine)) S.arc.lineOut = found.lineOut;
		}
		if (S.shape === "arc" && S.arc && !resolve()) S.message = { kind: "error", text: vscode.l10n.t("No arc fits with the macros' values now.") };
	}

	function setField(name, text) {
		S.message = undefined;
		if (S.shape === "arc") return giveValue(name, text);
		if (name === "loop") S.loop = text.trim().toUpperCase();
		else {
			if (name === "radius" || name === "hole") S.given = name;
			if (["pitch", "turns", "ramp"].includes(name)) S.by = name;
			S.fields = { ...S.fields, [name]: text };
			if (S.userFields) S.userFields.add(name);
		}
		return true;
	}

	const isAuto = name => {
		if (S.shape === "arc") return !(name in S.arc.given);
		if (name === "radius" || name === "hole") return S.given !== name;
		return ["pitch", "turns", "ramp"].includes(name) && S.by !== name;
	};

	function setShape(shape) {
		if (shape === S.shape || program.kind === "block" && shape === "arc") return;
		if (program.kind === "block") {
			S.shape = shape;
			S.message = undefined;
			touch();
			return;
		}
		const base = settings();
		// Back to the arc that is there.
		if (program.asNew && shape === "arc") return load(readProgram(program.document, program.lineNumber, program.options, { usableMacros: program.usableMacros }));
		if (program.kind === "arc" && shape === "arc") return load(program);
		const wasNew = program.kind === "new";
		const kept = wasNew && S.shape !== "arc" && shape !== "arc" ? S : undefined;
		if (shape !== "arc" || wasNew) base.shape = shape;
		if (kept) {
			S = { ...kept, shape, message: undefined };
			return;
		}
		load(wasNew ? program : readProgram(program.document, program.lineNumber, program.options, { asNew: true, usableMacros: program.usableMacros }), shape);
	}

	function setTurn(turn) {
		S.message = undefined;
		touch();
		if (S.shape !== "arc") {
			S.turn = turn;
			return;
		}
		const { arc } = S;
		const attempt = given => {
			const result = solveArc({ ...makeProblem(given), turn }, { ...arc.shape, turn });
			return result.failed || result.shape.turn !== turn ? undefined : result;
		};
		const held = { ...arc.given };
		let result = attempt(held);
		for (const name of ["tangentIn", "sweep", "radius"]) {
			if (result || !(name in arc.given)) continue;
			delete held[name];
			result = attempt(held);
			if (result) S.message = { kind: "", text: vscode.l10n.t("Let go of {0} to turn that way.", getLabels()[name]) };
		}
		if (!result) {
			S.message = { kind: "error", text: vscode.l10n.t("No {0} arc fits these values.", turn > 0 ? program.codes.ccw : program.codes.cw) };
			return;
		}
		Object.assign(arc, { given: held, shape: result.shape, others: result.others });
	}

	function setPlane(plane) {
		if (program.kind === "arc" && S.shape === "arc" || !PLANES[plane]) return;
		S.alternatives = {};
		if (S.shape === "arc") return loadNewArc(plane);
		S.plane = plane;
		S.message = undefined;
		centreHere();
		if (program.kind === "block") touch();
	}

	// A centre that wasn't typed is where the tool is.
	function centreHere() {
		for (const [name, axis] of [["centreU", axes().u], ["centreV", axes().v]]) {
			if (!S.userFields || !S.userFields.has(name)) S.fields = { ...S.fields, [name]: S.incremental ? "0." : here(axis) };
		}
	}

	// Absolute to incremental or back. Numbers are worked out again; a macro keeps its
	// text inside a sum, and gets it back when switched back.
	function setIncremental(incremental) {
		if (incremental === S.incremental) return;
		S.message = undefined;
		touch();
		const convert = (name, text, from, origin, to) => {
			const term = scale(add(scale(typed(text, evaluate), 1 / from), scale(origin, incremental ? -1 : 1)), to);
			const kept = S.alternatives[name];
			// Only while it still says the same place: a line out moves with the arc's end.
			if (kept && kept.now === text && Math.abs(evaluate(kept.was) - term.value) < 2 * 10 ** -places()) {
				S.alternatives[name] = { now: kept.was, was: text };
				return kept.was;
			}
			const now = word("", term, places());
			S.alternatives[name] = { now, was: text };
			return now;
		};
		if (S.shape === "arc") {
			const { arc } = S;
			const origins = { endU: startTerm(0), endV: startTerm(1), centreU: startTerm(0), centreV: startTerm(1), outU: endTerm(0), outV: endTerm(1) };
			const given = {};
			for (const name of Object.keys(arc.given)) {
				if (origins[name] === undefined) given[name] = arc.given[name];
				else {
					const from = scaleOf(name);
					S.incremental = incremental;
					const to = scaleOf(name);
					S.incremental = !incremental;
					given[name] = convert(name, arc.given[name], from, origins[name], to);
				}
			}
			S.incremental = incremental;
			arc.given = given;
			if (!resolve()) S.message = { kind: "error", text: vscode.l10n.t("No arc fits these values.") };
			return;
		}
		const fields = { ...S.fields };
		const top = typed(fields.top, evaluate);
		const at = hereTerm(axes().w);
		const height = S.shape !== "helix" ? at : incremental ? top : add(at, top);
		const unknown = [];
		for (const [name, origin, axis] of [["centreU", hereTerm(axes().u), axes().u], ["centreV", hereTerm(axes().v), axes().v], ["bottom", height, axes().w], ["top", at, axes().w]]) {
			if (Number.isFinite(origin.value)) fields[name] = convert(name, fields[name], 1, origin, 1);
			else {
				unknown.push(axis);
				// Where the tool already is, rather than an absolute number taken as a travel.
				if (incremental && name !== "bottom") fields[name] = "0.";
			}
		}
		if (unknown.length) S.message = { kind: "warning", text: vscode.l10n.t("The position isn't known here in {0}: check these numbers.", [...new Set(unknown)].join(" and ")) };
		S.fields = fields;
		S.incremental = incremental;
	}

	function setJoin(name) {
		touch();
		if (name in S.arc.given) release(name);
		else giveValue(name, "");
	}

	function setLine(on) {
		const { arc } = S;
		touch();
		S.message = undefined;
		if (on) addLine(arc.lineOut);
		else {
			arc.hasLine = false;
			arc.given = Object.fromEntries(Object.entries(arc.given).filter(([name]) => !LINE_FIELDS.includes(name) && name !== "tangentOut"));
		}
		if (!resolve()) S.message = { kind: "error", text: vscode.l10n.t("No arc fits these values.") };
	}

	// A handle dragged in the drawing: u and v are in the plane, w is down from the top.
	function drag({ handle, u, v, w, fine }) {
		const step = (isInch() ? 0.05 : 1) * (fine ? 0.1 : 1);
		const snap = (value, by = step) => Math.round(value / by) * by;
		touch();
		typing = undefined;
		if (S.shape !== "arc") {
			if (handle === "hole") {
				const centre = getCentre();
				const hole = snap(2 * Math.hypot(u - centre[0], v - centre[1]));
				if (hole > measure().tool) setField("hole", fmt(hole));
			} else if (handle === "bottom" && w > 0) setField("bottom", fmt(S.incremental ? -snap(w, step / 2) : evaluate(S.fields.top) - snap(w, step / 2)));
			else if (handle === "pitch" && snap(w, step / 10) > 0) setField("pitch", fmt(snap(w, step / 10)));
			return;
		}
		const { arc } = S;
		S.message = undefined;
		if (handle === "mid") {
			const radius = snap(getRadiusThrough(arc.shape.start, [u, v], arc.shape.end), step / 2);
			if (radius > 0) giveValue("radius", fmt(radius));
			return;
		}
		const pair = handle === "end" ? ["endU", "endV"] : ["outU", "outV"];
		const held = pair.filter(name => name in arc.given);
		const from = S.incremental ? handle === "end" ? arc.start : arc.shape.end : [0, 0];
		const wanted = [[u, v][0] - from[0], [u, v][1] - from[1]].map((value, index) => fmt(snap(value) * scaleOf(pair[index])));
		// Only what is already given moves with the mouse.
		if (!held.length) giveValue(pair[0], wanted[0]);
		else {
			const { given } = arc;
			arc.given = { ...given };
			for (const name of held) arc.given[name] = wanted[pair.indexOf(name)];
			if (!resolve()) arc.given = given;
		}
	}

	// Where the tool is on an axis of the plane, X as a radius.
	const getAxisValue = axis => program.state.position[axis.toLowerCase()] / getAxisScale(setting(), axis);
	const getCentre = () => [["centreU", axes().u], ["centreV", axes().v]].map(([name, axis]) => {
		const at = program.state.position[axis.toLowerCase()];
		return (evaluate(S.fields[name]) + (S.incremental && Number.isFinite(at) ? at : 0)) / getAxisScale(setting(), axis);
	});

	function handle(event) {
		if (!S || program.unavailable) return;
		// A full circle has no other end to solve for: only a new shape can go there.
		if (S.shape === "arc" && program.kind === "arc" && program.arc.fullCircle && !["shape", "reset"].includes(event.type)) return;
		const { name } = event;
		switch (event.type) {
			case "shape": return setShape(event.value);
			case "turn": return setTurn(event.value === 1 ? 1 : -1);
			case "plane": return setPlane(event.value);
			case "incremental": return setIncremental(event.value === true);
			case "join": return S.arc && JOINS.includes(name) ? setJoin(name) : undefined;
			case "line": return S.arc && setLine(event.value === true);
			case "option":
				if (name === "useRadius" && S.arc) S.arc.useRadius = event.value === true;
				else if (["arcIn", "flat", "even", "feedAtWall"].includes(name)) S[name] = event.value === true;
				return touch();
			case "focus":
				typing = S.shape === "arc" && S.arc ? { name, given: { ...S.arc.given }, shape: S.arc.shape, others: S.arc.others } : undefined;
				return;
			case "input":
				if (!getFields().includes(name) || typeof event.text !== "string") return;
				touch();
				S.wrong = setField(name, event.text.trim()) ? undefined : name;
				return;
			case "blur": {
				typing = undefined;
				if (S.wrong) S.message = undefined;
				S.wrong = undefined;
				// A number gets its decimal point.
				const held = S.shape === "arc" ? S.arc && S.arc.given : S.fields;
				if (held && name in held && name !== "turns" && !isMacro(held[name]) && Number.isFinite(evaluate(held[name]))) held[name] = name === "feed" ? formatTypedFeed(evaluate(held[name])) : fmt(evaluate(held[name]));
				return;
			}
			case "name":
				if (S.shape !== "arc" || !S.arc || !getFields().includes(name)) return;
				touch();
				return name in S.arc.given ? release(name) : giveValue(name, fmt(arcValue(name)));
			case "drag": return drag(event);
			case "alternative": {
				const other = S.arc && S.arc.others[event.index];
				if (!other) return;
				touch();
				S.arc.shape = other;
				S.message = undefined;
				return resolve();
			}
			case "fix": {
				const fix = fixes[event.index];
				if (!fix) return;
				touch();
				S.message = undefined;
				return fix();
			}
			case "reset":
				settings().draft = undefined;
				return load(readProgram(program.document, program.lineNumber, program.options, { usableMacros: program.usableMacros }));
		}
	}

	// The values last written are the start of the next new block.
	function remember() {
		if (S.shape === "arc") {
			settings().arcTurn = S.arc.shape.turn;
			return;
		}
		const base = settings();
		const { centreU, centreV, ...fields } = S.fields;
		Object.assign(base, { shape: S.shape, turn: S.turn, given: S.given, by: S.by, arcIn: S.arcIn, flat: S.flat, even: S.even, feedAtWall: S.feedAtWall, loop: S.loop, fields, draft: undefined });
	}

	function getFields() {
		const names = S.shape !== "arc" ? TURN_FIELDS[S.shape] : S.arc ? [...ARC_FIELDS, ...(S.arc.hasLine ? LINE_FIELDS : [])] : [];
		// X before Z, whichever way the plane's axes go.
		return axes().u < axes().v ? names : names.map(name => name.endsWith("U") ? `${name.slice(0, -1)}V` : name.endsWith("V") ? `${name.slice(0, -1)}U` : name);
	}

	function getLabels() {
		const { u, v, w, i, j } = axes();
		const d = S.incremental ? "Δ" : "";
		return S.shape === "arc"
			? { startAngle: vscode.l10n.t("Start angle"), endAngle: vscode.l10n.t("End angle"), radius: vscode.l10n.t("Radius"), sweep: vscode.l10n.t("Sweep"), endU: vscode.l10n.t("End {0}{1}", d, u), endV: vscode.l10n.t("End {0}{1}", d, v), centreU: S.incremental ? i : vscode.l10n.t("Centre {0}", u), centreV: S.incremental ? j : vscode.l10n.t("Centre {0}", v), outAngle: vscode.l10n.t("Line angle"), outLength: vscode.l10n.t("Length"), outU: vscode.l10n.t("Line {0}{1}", d, u), outV: vscode.l10n.t("Line {0}{1}", d, v), tangentIn: vscode.l10n.t("Tangent in"), tangentOut: vscode.l10n.t("Tangent out") }
			: { centreU: vscode.l10n.t("Centre {0}{1}", d, u), centreV: vscode.l10n.t("Centre {0}{1}", d, v), hole: S.shape === "spiral" ? vscode.l10n.t("Pocket ⌀") : vscode.l10n.t("Hole ⌀"), tool: vscode.l10n.t("Tool ⌀"), radius: vscode.l10n.t("Path radius"), startAngle: vscode.l10n.t("Start at °"), top: vscode.l10n.t("Top {0}{1}", d, w), bottom: S.incremental && S.shape === "helix" ? vscode.l10n.t("Depth Δ{0}", w) : (S.shape === "helix" ? vscode.l10n.t("Final {0}{1}", d, w) : vscode.l10n.t("At {0}{1}", d, w)), pitch: vscode.l10n.t("Per turn"), turns: vscode.l10n.t("Turns"), ramp: vscode.l10n.t("Ramp °"), step: vscode.l10n.t("Step"), feed: vscode.l10n.t("Feed"), loop: vscode.l10n.t("Loop") };
	}

	function getText(name) {
		if (S.shape === "arc") return name in S.arc.given ? S.arc.given[name] : fmt(arcValue(name));
		if (name === "loop") return S.loop;
		if (!isAuto(name)) return S.fields[name];
		const v = measure();
		return { radius: fmt(v.radius), hole: fmt(v.hole), pitch: fmt(v.pitch), turns: formatNumber(v.turns, 0).replace(/\.$/, ""), ramp: formatNumber(v.ramp, 2) }[name];
	}

	// The program comes here again from a place that the fixed numbers don't fit.
	function startsElsewhere() {
		const { again } = program;
		if (!again || S.incremental || S.shape !== "arc" && ["centreU", "centreV"].every(name => S.userFields.has(name))) return false;
		return [axes().u, axes().v].some(axis => {
			const name = axis.toLowerCase();
			const text = program.getSources()[name];
			return text !== undefined && Math.abs((text ? evaluate(text, again.macroValues) : program.state.position[name]) - again.position[name]) > 1e-4;
		});
	}

	let fixes = [];
	function view() {
		const result = makeView({
			program, state: S, written: write(), setting: setting(), places: places(), target: getTarget(),
			evaluate, fmt, isMacro, bend, degrees, measure, arcValue, getFields, getLabels, getText, isAuto, getCentre, getFreedoms: () => getFreedoms(makeProblem()),
			setField: (name, text) => () => setField(name, text), getLoopMacro, getDoNumber, isPinned,
			getFollowing, getAxisValue, startsElsewhere, useIncremental: () => setIncremental(true), change: values => () => Object.assign(S, values), useRadius: () => { S.arc.useRadius = true; }, swapHeights: () => { S.fields = { ...S.fields, top: S.fields.bottom, bottom: S.fields.top }; }
		});
		fixes = result.fixes;
		return result.model;
	}

	return {
		load, follow, rebase, handle, view, remember, isPinned, getTarget,
		get program() { return program; },
		get state() { return S; },
		get written() { return written; }
	};
}

module.exports = { createSession };
