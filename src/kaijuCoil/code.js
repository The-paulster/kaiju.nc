// Role: write Coil's G-code. Numbers go out as numbers and whatever macro or
// expression was typed goes out as typed; it never brings in a macro of its own.
// Works in any plane, absolute or incremental. Drawing and checking the result
// belong to the shared engine.
const { num, isNum, symbol, typed, precise, show, scale, add, subtract, multiply, divide, call, word, feedWord } = require("./terms");

const PLANES = {
	xy: { u: "X", v: "Y", w: "Z", i: "I", j: "J" },
	xz: { u: "Z", v: "X", w: "Y", i: "K", j: "I" },
	yz: { u: "Y", v: "Z", w: "X", i: "J", j: "K" }
};
const INCREMENTAL_LETTERS = { X: "U", Y: "V", Z: "W" };
// What `setting` holds, everywhere in this file:
// plane and programPlane, incremental and programIncremental; codes: the machine's words
// { rapid, linear, cw, ccw, xy, xz, yz, absolute, incremental }; places: decimals;
// uvw: U, V and W are the incremental words, so no G91 is needed; diameter: X is one.
// motion and feed: the program's own, to put back after a block.

const getLetter = (setting, axis) => setting.incremental && setting.uvw ? INCREMENTAL_LETTERS[axis] : axis;
// How much an X word is more than the radius it stands for.
const getAxisScale = (setting, axis) => setting.diameter && axis === "X" ? 2 : 1;
// X before Z and I before K, whichever way the plane's axes go.
const inOrder = (axes, words) => axes.u > axes.v ? [...words].reverse() : words;
const usesG91 = setting => !setting.uvw && setting.incremental !== setting.programIncremental;

function getModeWords(setting) {
	return [
		setting.plane !== setting.programPlane && setting.codes[setting.plane],
		usesG91(setting) && setting.codes[setting.incremental ? "incremental" : "absolute"]
	].filter(Boolean);
}

function getReturnWords(setting) {
	return [
		setting.plane !== setting.programPlane && setting.codes[setting.programPlane],
		usesG91(setting) && setting.codes[setting.programIncremental ? "incremental" : "absolute"]
	].filter(Boolean);
}

// A circle, helix or spiral: { shape, turn, fields, given, by, arcIn, flat, even, feedAtWall,
// loop, loopDo, mark }. `given` is "radius" when the path's radius is given instead of the
// hole, and `by` is "turns" when their number is instead of the depth of each; `mark` is
// the opening comment. Returns [{ text, part }].
function writeTurns(block, setting, evaluate) {
	const { shape, turn, fields, arcIn, flat, feedAtWall, loop, loopDo = 1 } = block;
	const { codes, places, incremental } = setting;
	const axes = PLANES[setting.plane];
	const arcCode = turn > 0 ? codes.ccw : codes.cw;
	const lines = [];
	const field = name => typed(fields[name], evaluate);
	const write = (letter, term) => word(letter, term, places);
	let lastFeed = "";
	const put = (part, ...words) => {
		lines.push({ text: words.filter(Boolean).join(" "), part });
		lastFeed = words.filter(item => /^F/.test(item)).pop() || lastFeed;
	};
	const minus = term => scale(term, -1);

	const radius = block.given === "radius" ? field("radius") : scale(subtract(field("hole"), field("tool")), 1 / 2);
	const hole = block.given === "radius" ? add(scale(radius, 2), field("tool")) : field("hole");
	const angle = field("startAngle");
	const c = call("COS", angle);
	const s = call("SIN", angle);
	const rc = multiply(radius, c);
	const rs = multiply(radius, s);
	const centre = { [axes.u]: field("centreU"), [axes.v]: field("centreV") };
	const top = field("top");
	const bottom = field("bottom");
	const depth = incremental ? bottom : subtract(bottom, top);
	const feed = field("feed");
	// F642.9 reads better than F642.857: a worked-out feed needs no more than tenths.
	const cutFeed = feedAtWall && shape !== "spiral" ? feedWord(divide(multiply(feed, scale(radius, 2)), hole), 1) : feedWord(feed);

	// A move in the plane: `offset` from the centre when absolute, `travel` when incremental.
	const moveWord = (axis, offset, travel) => {
		if (!incremental) return write(axis, add(centre[axis], scale(offset, getAxisScale(setting, axis))));
		return isNum(travel) && Math.abs(travel.value) < 5e-7 ? "" : write(getLetter(setting, axis), scale(travel, getAxisScale(setting, axis)));
	};
	const move = (offsets, travels) => inOrder(axes, [moveWord(axes.u, offsets[0], travels[0]), moveWord(axes.v, offsets[1], travels[1])]);
	const centreWords = (a, b) => inOrder(axes, [write(axes.i, a), write(axes.j, b)]).join(" ");
	const heightWord = term => write(getLetter(setting, axes.w), term);
	const fullTurn = (part, ...extra) => put(part, arcCode, ...extra, centreWords(minus(rc), minus(rs)));

	put("", block.mark);
	if (getModeWords(setting).length) put("", ...getModeWords(setting));
	// A move with nowhere to go isn't written.
	const toCentre = incremental
		? [axes.u, axes.v].map(axis => isNum(centre[axis]) && centre[axis].value === 0 ? "" : write(getLetter(setting, axis), centre[axis]))
		: [axes.u, axes.v].map(axis => write(axis, centre[axis]));
	if (toCentre.some(Boolean)) put("plunge", codes.rapid, ...inOrder(axes, toCentre));
	put("plunge", codes.linear, heightWord(shape === "helix" ? top : bottom), feedWord(feed));

	if (shape === "spiral") writeSpiral();
	else {
		const out = [rc, rs];
		const back = [minus(rc), minus(rs)];
		const zero = [num(0), num(0)];
		const half = [scale(rc, 1 / 2), scale(rs, 1 / 2)];
		if (arcIn) put("entry", arcCode, ...move(out, out), centreWords(...half), cutFeed);
		else put("entry", codes.linear, ...move(out, out), cutFeed);
		if (shape === "helix") writeHelixTurns();
		if (flat || shape === "circle") fullTurn("flat");
		if (arcIn) put("exit", arcCode, ...move(zero, back), centreWords(minus(half[0]), minus(half[1])));
		else put("exit", codes.linear, ...move(zero, back));
	}
	// What comes next finds the program as it was.
	const lastCode = shape !== "spiral" && !arcIn ? codes.linear : arcCode;
	const programFeed = setting.feed ? feedWord(setting.feed) : "";
	const returns = [...getReturnWords(setting), setting.motion !== lastCode && setting.motion, programFeed !== lastFeed && programFeed].filter(Boolean);
	if (returns.length) put("", ...returns);
	put("", "(KAIJU END)");
	return lines;

	// Half circles whose centres alternate, then one full turn at size.
	function writeSpiral() {
		const halves = getSpiralHalves(radius.value, field("step").value);
		const at = distance => [multiply(distance, c), multiply(distance, s)];
		const half = (to, toOldCentre, travel, extra) => put("turns", arcCode, ...move(at(to), at(travel)), centreWords(...at(toOldCentre)), extra);
		if (loop) {
			const n = symbol(loop, 1);
			const two = scale(n, 2);
			const four = scale(n, 4);
			const ratio = (top, bottom) => divide(multiply(radius, top), num(bottom));
			put("turns", `${loop}=0.`);
			put("turns", `WHILE[${loop}LT${precise(halves / 2)}]DO${loopDo}`);
			put("turns", `${loop}=${loop}+1.`);
			half(ratio(subtract(two, num(1)), halves), ratio(subtract(four, num(3)), 2 * halves), ratio(subtract(four, num(3)), halves), cutFeed);
			half(minus(ratio(two, halves)), minus(ratio(subtract(four, num(1)), 2 * halves)), minus(ratio(subtract(four, num(1)), halves)));
			put("turns", `END${loopDo}`);
		} else for (let k = 1; k <= halves; k++) {
			const side = k % 2 ? 1 : -1;
			half(scale(radius, side * k / halves), scale(radius, side * (2 * k - 1) / (2 * halves)), scale(radius, side * (2 * k - 1) / halves), k === 1 && cutFeed);
		}
		put("flat", arcCode, centreWords(rc, rs));
	}

	function writeHelixTurns() {
		const pitch = field("pitch");
		// Turns that were counted by the user are not counted again, and are all the same.
		const typedTurns = block.by === "turns" ? field("turns") : undefined;
		const even = block.even || Boolean(typedTurns);
		const turns = typedTurns ? Math.max(1, Math.round(typedTurns.value)) : getTurnCount(depth.value, pitch.value);
		const down = Math.sign(depth.value) || -1;
		const height = (k, count) => even ? scale(depth, k / count) : k === count ? depth : scale(pitch, down * k);
		const step = k => even ? scale(depth, 1 / turns) : k === turns ? subtract(depth, height(k - 1, turns)) : scale(pitch, down);
		if (!loop) {
			for (let k = 1; k <= turns; k++) fullTurn("turns", heightWord(incremental ? step(k) : add(top, height(k, turns))));
			return;
		}
		const n = symbol(loop, 1);
		// With macros in the depth, the control counts the turns. FUP of sizes, so a bad
		// macro value can't make a loop that never ends.
		const live = typedTurns ? !isNum(typedTurns) : !(isNum(depth) && isNum(pitch));
		const size = term => isNum(term) ? num(Math.abs(term.value)) : symbol(`ABS[${show(term)}]`, Math.abs(term.value));
		const count = live ? symbol(`FUP[${show(typedTurns || divide(size(depth), size(pitch)))}]`, turns) : num(turns);
		const whole = subtract(count, num(1));
		const limit = show(even ? count : whole);
		put("turns", `${loop}=0.`);
		put("turns", `WHILE[${loop}LT${live ? `[${limit}]` : limit}]DO${loopDo}`);
		put("turns", `${loop}=${loop}+1.`);
		const each = scale(pitch, down);
		if (even) fullTurn("turns", heightWord(incremental ? divide(depth, count) : add(top, divide(multiply(depth, n), count))));
		else fullTurn("turns", heightWord(incremental ? each : add(top, multiply(each, n))));
		put("turns", `END${loopDo}`);
		if (!even) fullTurn("turns", heightWord(incremental ? subtract(depth, multiply(each, whole)) : add(top, depth)));
	}
}

const getTurnCount = (depth, pitch) => Math.max(1, Math.ceil(Math.abs(depth) / Math.abs(pitch) - 1e-9));
// Half circles in a spiral out to the radius.
const getSpiralHalves = (radius, step) => Math.max(1, Math.ceil(radius / Math.abs(step) - 1e-9)) * 2;

// The arc block and the line after it. `shape` is arc.js's answer; `texts` the typed
// values as terms; `follow` is formulas.js's. Returns { code, words, line, modes, back,
// fixed }: `line` the words of the line after it, `fixed` the words that can't follow
// the macros.
function writeArc({ shape, texts, useRadius, withLine }, setting, follow) {
	const { codes, places, incremental } = setting;
	const axes = PLANES[setting.plane];
	const fixed = [];
	const value = (name, letter, quantity, number, by = 1, from = undefined) => {
		if (texts[name] !== undefined) return word(letter, texts[name], places);
		const following = follow(quantity, by, from);
		if (following && following.fixed) fixed.push(letter);
		return word(letter, following && following.term || num(number), places);
	};
	const { start, end, centre, out } = shape;
	const position = (name, index, quantity, point, from) => {
		const axis = index ? axes.v : axes.u;
		const by = getAxisScale(setting, axis);
		return value(name, getLetter(setting, axis), quantity, (point[index] - (incremental ? from[index] : 0)) * by, by, incremental ? undefined : index);
	};
	const words = inOrder(axes, [position("endU", 0, "dU", end, start), position("endV", 1, "dV", end, start)]);
	if (useRadius) {
		const sign = shape.sweep > Math.PI + 1e-9 ? -1 : 1;
		words.push(value("radius", "R", "radius", sign * shape.radius, sign));
	} else words.push(...inOrder(axes, [value("centreU", axes.i, "iU", centre[0] - start[0]), value("centreV", axes.j, "iV", centre[1] - start[1])]));
	const line = [];
	if (withLine) {
		for (const [name, index] of [["outU", 0], ["outV", 1]]) {
			const letter = index ? "V" : "U";
			// An axis that doesn't move isn't written, unless a macro can make it move.
			if (Math.abs(out[index] - end[index]) < 5e-4 && texts[name] === undefined && !follow(`p${letter}`)) continue;
			line.push(position(name, index, incremental ? `p${letter}` : `o${letter}`, out, end));
		}
	}
	return { code: shape.turn > 0 ? codes.ccw : codes.cw, words, line: inOrder(axes, line), modes: getModeWords(setting), back: getReturnWords(setting), fixed };
}

module.exports = { PLANES, INCREMENTAL_LETTERS, getAxisScale, getTurnCount, writeTurns, writeArc };
