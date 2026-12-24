// Role: the moves of the lathe cycles that cut to a shape written in the program (G70 to
// G73). Geometry only: MetaMotionEngine reads the shape's blocks and turns these moves
// into motion. Points are { x, z } with x a radius.
//
// A shape is { start, moves }: `start` is where the tool is when the cycle begins (A in
// the manuals), and the first move goes from there to the shape itself (A'). A move is
// { motionCode, from, to, center, turn, sweep, modes }; the last three only for an arc.
const { metaText } = require('../../MetaText');

const SAME = 1e-6;
// More layers than any real depth of cut makes.
const MAX_LAYERS = 2000;
const QUARTER = Math.PI / 2;

function getMovePoint(move, fraction) {
	if (!move.center) return { x: move.from.x + (move.to.x - move.from.x) * fraction, z: move.from.z + (move.to.z - move.from.z) * fraction };
	const angle = getStartAngle(move) + move.turn * move.sweep * fraction;
	const radius = Math.hypot(move.from.x - move.center.x, move.from.z - move.center.z);
	return { x: move.center.x + radius * Math.cos(angle), z: move.center.z + radius * Math.sin(angle) };
}

function getStartAngle(move) { return Math.atan2(move.from.z - move.center.z, move.from.x - move.center.x); }

function shiftPoint(point, dx, dz) { return { x: point.x + dx, z: point.z + dz }; }

function shiftShape({ start, moves }, dx, dz) {
	return {
		movedZ: dz,
		start: shiftPoint(start, dx, dz),
		moves: moves.map(move => ({ ...move, from: shiftPoint(move.from, dx, dz), to: shiftPoint(move.to, dx, dz),
			...(move.center ? { center: shiftPoint(move.center, dx, dz) } : {}) }))
	};
}

// The shape begun above its first point, level with its last one, not where the tool is.
function startAtShape({ start, moves, ...rest }, along) {
	const across = along === "z" ? "x" : "z";
	const [first, ...others] = moves;
	const base = { [across]: moves.at(-1).to[across], [along]: first.to[along] };
	return { ...rest, tool: start, start: base, moves: [{ ...first, from: base }, ...others] };
}

// The shape after its first move, in pieces that only rise or only fall along each axis.
function splitMoves(moves) {
	const pieces = [];
	for (const move of moves) {
		const cuts = [0, 1];
		if (move.center) {
			const from = getStartAngle(move);
			const to = from + move.turn * move.sweep;
			for (let quarter = Math.ceil(Math.min(from, to) / QUARTER); quarter * QUARTER < Math.max(from, to); quarter++) {
				cuts.push((quarter * QUARTER - from) / (to - from));
			}
		}
		cuts.sort((a, b) => a - b);
		for (let index = 1; index < cuts.length; index++) {
			if (cuts[index] - cuts[index - 1] < 1e-9) continue;
			// The ends as written, so a wall at Z-20. is never Z-19.9999999.
			const from = cuts[index - 1] === 0 ? move.from : getMovePoint(move, cuts[index - 1]);
			const to = cuts[index] === 1 ? move.to : getMovePoint(move, cuts[index]);
			pieces.push({ move, t0: cuts[index - 1], t1: cuts[index], from, to });
		}
	}
	return pieces;
}

// Roughing along `along` ("z" for G71, "x" for G72), layer by layer away from the start.
// Depths count from there towards the part. Returns { moves } or { problem }.
//   depth         depth of cut
//   escape        how far the tool pulls away after a layer
//   follows       true: up the shape after a layer (FANUC type II, which can have hollows);
//                 false: away at 45 degrees (type I)
//   skipsHollows  with 45 degrees, hollows are left for the last pass, not refused
//   escapesAlong  after following the shape, away along the cut, not across it
function roughShape(shape, { along, depth, escape, follows, skipsHollows, escapesAlong }) {
	const across = along === "z" ? "x" : "z";
	const [first, ...rest] = shape.moves;
	if (!first || !rest.length) return { problem: metaText("The shape needs at least two moves.") };
	const down = Math.sign(first.to[across] - shape.start[across]) || Math.sign(first.to[across] - (shape.tool || shape.start)[across]);
	if (!down) return { problem: metaText("The first line of the shape must move {0}.", across.toUpperCase()) };
	if (!(depth > 0)) return { problem: metaText("The depth of cut must be more than zero.") };
	const pieces = splitMoves(rest);
	// As the program has it, without the stock.
	const showPlace = ({ z }) => `Z${Number((z - (shape.movedZ || 0)).toFixed(3)) + 0}`;
	const forward = Math.sign(pieces.at(-1).to[along] - first.to[along]);
	if (!forward) return { problem: metaText("The shape must end somewhere else along {0}.", along.toUpperCase()) };
	const wrongWay = pieces.find(({ from, to }) => (to[along] - from[along]) * forward < -SAME);
	if (wrongWay) return { problem: metaText("The shape goes back along {0}, at {1}. The control would alarm.", along.toUpperCase(), showPlace(wrongWay.from)) };
	const depthOf = point => (point[across] - shape.start[across]) * down;
	if (!follows && !skipsHollows) {
		const hollow = pieces.find(({ from, to }) => depthOf(to) - depthOf(from) > SAME);
		if (hollow) return { problem: metaText("The shape has a hollow, at {0}. Give both X and Z in its first line (W0 will do) to rough hollows.", showPlace(hollow.from)) };
	}
	const levelOf = value => shape.start[across] + down * value;
	const begin = shape.start[along];
	const moves = [];
	let at = { ...shape.start };
	const go = (motionCode, target) => {
		const to = { ...at, ...target };
		if (Math.abs(to.x - at.x) < SAME && Math.abs(to.z - at.z) < SAME) return;
		moves.push({ motionCode, from: at, to });
		at = to;
	};
	const follow = (from, to) => {
		for (const part of cutPath(pieces, from, to)) {
			moves.push(part);
			at = part.to;
		}
	};
	const depthAt = place => depthOf(getPlacePoint(pieces, place));
	const end = pieces.length;
	const leavesHollows = !follows && skipsHollows;
	// Only at the ends of a piece can it be deepest.
	const deepest = (from, to) => {
		if (leavesHollows) return depthAt(0);
		let most = Math.max(depthAt(from), depthAt(to));
		for (let place = Math.ceil(from); place <= to; place++) most = Math.max(most, depthAt(place));
		return most;
	};
	if (deepest(0, end) / depth > MAX_LAYERS) return { problem: metaText("The depth of cut would take more than {0} layers.", MAX_LAYERS) };

	// One layer: in, along, and out again.
	const cutLayer = ([from, to], level, above) => {
		const isOpen = from === 0;
		if (isOpen) go(first.motionCode === 0 ? 0 : 1, { [across]: levelOf(level) });
		else {
			const top = climb(pieces, depthOf, from, above, -1);
			go(0, { [across]: levelOf(Math.max(0, Math.min(above, depthOf(at)) - escape)) });
			go(0, { [along]: getPlacePoint(pieces, top)[along] });
			go(0, { [across]: levelOf(Math.max(0, above - escape)) });
			go(1, { [across]: getPlacePoint(pieces, top)[across] });
			follow(top, from);
		}
		go(1, { [along]: getPlacePoint(pieces, to)[along] });
		if (follows) {
			follow(to, climb(pieces, depthOf, to, above, 1));
			go(1, escapesAlong ? { [along]: at[along] - forward * escape } : { [across]: levelOf(Math.max(0, depthOf(at) - escape)) });
			go(0, { [across]: levelOf(Math.max(0, Math.min(above - escape, depthOf(at)))) });
		} else go(1, { [across]: levelOf(level - escape), [along]: at[along] - forward * escape });
		if (isOpen) go(0, { [along]: begin });
	};
	// A hollow is cleared to its bottom before the next one is begun.
	const clear = (from, to, layer) => {
		const bottom = deepest(from, to);
		const isLast = layer * depth >= bottom - SAME;
		const level = isLast ? bottom : layer * depth;
		for (const run of findRuns(pieces, depthOf, from, to, level)) {
			if (leavesHollows && run[0] > 0) break;
			cutLayer(run, level, (layer - 1) * depth);
			if (deepest(...run) > level + SAME) clear(...run, layer + 1);
		}
	};
	if (deepest(0, end) > SAME) clear(0, end, 1);
	if (follows) {
		go(0, { [across]: levelOf(0) });
		if (!shape.tool) go(0, { [along]: begin });
	}
	return { moves };
}

// Along the shape once, from its start.
function followShape(shape, at) {
	const moves = [];
	const [first, ...rest] = shape.moves;
	const movesX = Math.abs(first.to.x - first.from.x) > SAME, movesZ = Math.abs(first.to.z - first.from.z) > SAME;
	// In line with the start first, so the first move goes the way it's written.
	let from = at;
	const line = { x: movesX && !movesZ ? at.x : shape.start.x, z: movesZ && !movesX ? at.z : shape.start.z };
	if (Math.hypot(line.x - at.x, line.z - at.z) > SAME) {
		moves.push({ motionCode: 0, from, to: line, modes: first.modes });
		from = line;
	}
	if (Math.hypot(first.to.x - from.x, first.to.z - from.z) > SAME) moves.push({ ...first, from });
	return [...moves, ...rest];
}

// ---- Places along the shape: 2.25 is a quarter of the way along the third piece ------

function getPlacePoint(pieces, place) {
	const index = Math.min(Math.floor(place), pieces.length - 1);
	const piece = pieces[index];
	const fraction = place - index;
	return fraction <= 0 ? piece.from : fraction >= 1 ? piece.to : getMovePoint(piece.move, piece.t0 + (piece.t1 - piece.t0) * fraction);
}

// Where a piece that rises or falls gets to `value`, as a part of it.
function findOnPiece(pieces, index, read, value) {
	const rises = read(pieces[index].to) > read(pieces[index].from);
	let low = 0, high = 1;
	for (let step = 0; step < 60; step++) {
		const middle = (low + high) / 2;
		if (read(getPlacePoint(pieces, index + middle)) < value === rises) low = middle;
		else high = middle;
	}
	return index + high;
}

// The parts from..to where the shape is as deep as `level` or deeper, so a layer goes on along
// a flat it lands on.
function findRuns(pieces, depthOf, from, to, level) {
	const runs = [];
	let open;
	const close = place => {
		if (open !== undefined && place - open > 1e-9) runs.push([open, place]);
		open = undefined;
	};
	for (let index = Math.floor(from); index < Math.ceil(to); index++) {
		const begin = Math.max(from, index), end = Math.min(to, index + 1);
		const depthIn = depthOf(getPlacePoint(pieces, begin)), depthOut = depthOf(getPlacePoint(pieces, end));
		const isIn = depthIn >= level - SAME, isOut = depthOut >= level - SAME;
		if (isIn && open === undefined) open = begin;
		if (isIn && !isOut) close(depthIn > level + SAME ? findOnPiece(pieces, index, depthOf, level) : begin);
		if (!isIn && isOut) open = depthOut > level + SAME ? findOnPiece(pieces, index, depthOf, level) : end;
	}
	close(to);
	return runs;
}

// Along the shape from `place` for as long as it rises, up to `level`. `way` is 1 forwards.
function climb(pieces, depthOf, place, level, way) {
	let at = place;
	for (;;) {
		const index = way > 0 ? Math.floor(at + 1e-9) : Math.ceil(at - 1e-9) - 1;
		if (index < 0 || index >= pieces.length) return at;
		const next = way > 0 ? index + 1 : index;
		const depthHere = depthOf(getPlacePoint(pieces, at)), depthNext = depthOf(getPlacePoint(pieces, next));
		if (depthHere <= level + SAME || depthNext >= depthHere - SAME) return at;
		if (depthNext <= level + SAME) return depthNext > level - SAME ? next : findOnPiece(pieces, index, depthOf, level);
		at = next;
	}
}

// The shape from one place to a later one, as moves that feed.
function cutPath(pieces, from, to) {
	const moves = [];
	for (let index = Math.floor(from + 1e-9); index < Math.ceil(to - 1e-9); index++) {
		const begin = Math.max(from, index), end = Math.min(to, index + 1);
		const start = getPlacePoint(pieces, begin), stop = getPlacePoint(pieces, end);
		if (Math.hypot(stop.x - start.x, stop.z - start.z) < SAME) continue;
		const { move, t0, t1 } = pieces[index];
		const before = moves.at(-1);
		if (before && before.source === move) {
			before.to = stop;
			if (move.center) before.sweep += move.sweep * (t1 - t0) * (end - begin);
			continue;
		}
		moves.push({ source: move, motionCode: move.center ? move.motionCode : 1, from: start, to: stop,
			...(move.center ? { center: move.center, turn: move.turn, sweep: move.sweep * (t1 - t0) * (end - begin) } : {}) });
	}
	return moves;
}

module.exports = { shiftShape, startAtShape, roughShape, followShape };
