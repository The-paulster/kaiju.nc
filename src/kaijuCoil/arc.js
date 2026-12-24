// Role: work out an arc and the line after it from whichever values were given.
// Pure geometry in the arc's plane: u is the plane's first axis, v its second, and
// a positive turn is G3. It knows nothing of G-code, macros or the page.

// The arc has three freedoms and the line after it two. With fewer values given, the
// answer is the one nearest to what is already there.
const getFreedoms = problem => problem.hasLine === false ? 3 : 5;
const DEGREES = Math.PI / 180;
// Angles are weighed against lengths as if on this radius.
const ANGLE_WEIGHT = 10;
const SOLVED = 1e-7;

// What can be given. tangentIn and tangentOut have no value of their own.
const GIVENS = {
	tangentIn: (shape, value, problem) => angleGap(shape.startAngle, problem.lineInAngle),
	tangentOut: shape => angleGap(shape.endAngle, shape.outAngle),
	startAngle: (shape, value) => angleGap(shape.startAngle, value * DEGREES),
	endAngle: (shape, value) => angleGap(shape.endAngle, value * DEGREES),
	outAngle: (shape, value) => angleGap(shape.outAngle, value * DEGREES),
	sweep: (shape, value) => (shape.sweep - value * DEGREES) * ANGLE_WEIGHT,
	radius: (shape, value) => shape.radius - value,
	endU: (shape, value) => shape.end[0] - value,
	endV: (shape, value) => shape.end[1] - value,
	centreU: (shape, value) => shape.centre[0] - value,
	centreV: (shape, value) => shape.centre[1] - value,
	outLength: (shape, value) => shape.outLength - value,
	outU: (shape, value) => shape.out[0] - value,
	outV: (shape, value) => shape.out[1] - value,
	// The line after it, measured from where the arc ends.
	outAlongU: (shape, value) => shape.out[0] - shape.end[0] - value,
	outAlongV: (shape, value) => shape.out[1] - shape.end[1] - value
};

function angleGap(a, b) {
	return Math.atan2(Math.sin(a - b), Math.cos(a - b)) * ANGLE_WEIGHT;
}

// x: [start angle, sweep, radius, angle of the line after, its length]
function makeShape([startAngle, sweep, radius, outAngle, outLength], turn, start) {
	const centre = [start[0] - Math.sin(startAngle) * radius * turn, start[1] + Math.cos(startAngle) * radius * turn];
	const endAngle = startAngle + turn * sweep;
	const end = [centre[0] + Math.sin(endAngle) * radius * turn, centre[1] - Math.cos(endAngle) * radius * turn];
	const out = [end[0] + Math.cos(outAngle) * outLength, end[1] + Math.sin(outAngle) * outLength];
	return { turn, start, startAngle, sweep, radius, outAngle, outLength, centre, endAngle, end, out };
}

const toVector = shape => [shape.startAngle, shape.sweep, shape.radius, shape.outAngle, shape.outLength];

// The shape through a known arc and the point the line after it goes to.
function readShape({ start, end, centre, turn, out }) {
	const from = Math.atan2(start[1] - centre[1], start[0] - centre[0]);
	const to = Math.atan2(end[1] - centre[1], end[0] - centre[0]);
	const fullTurn = 2 * Math.PI;
	let sweep = (((to - from) * turn) % fullTurn + fullTurn) % fullTurn;
	if (sweep < 1e-9) sweep = fullTurn;
	const line = out ? [out[0] - end[0], out[1] - end[1]] : [1, 0];
	return makeShape([from + turn * Math.PI / 2, sweep, Math.hypot(start[0] - centre[0], start[1] - centre[1]), Math.atan2(line[1], line[0]), Math.hypot(line[0], line[1])], turn, start);
}

// Damped least squares: exact where the givens fix the shape, otherwise the
// nearest shape that fits them.
function settle(problem, from, turn) {
	const { start, givens } = problem;
	const names = Object.keys(givens);
	const measure = x => {
		const shape = makeShape(x, turn, start);
		return names.map(name => GIVENS[name](shape, givens[name], problem));
	};
	const total = residuals => residuals.reduce((sum, value) => sum + value * value, 0);
	let x = limit(from);
	let residuals = measure(x);
	let error = total(residuals);
	let damping = 1e-3;
	for (let pass = 0; pass < 60 && error > 1e-20; pass++) {
		const columns = x.map((value, index) => {
			const step = 1e-6 * Math.max(1, Math.abs(value));
			const moved = [...x];
			moved[index] += step;
			return measure(moved).map((item, row) => (item - residuals[row]) / step);
		});
		const matrix = columns.map((a, row) => columns.map((b, column) => a.reduce((sum, item, index) => sum + item * b[index], 0) + (row === column ? damping * Math.max(1e-3, a.reduce((sum, item) => sum + item * item, 0)) : 0)));
		const change = solveLinear(matrix, columns.map(a => -a.reduce((sum, item, index) => sum + item * residuals[index], 0)));
		if (!change) break;
		const next = limit(x.map((value, index) => value + change[index]));
		const nextResiduals = measure(next);
		const nextError = total(nextResiduals);
		if (nextError < error) {
			x = next;
			residuals = nextResiduals;
			error = nextError;
			damping = Math.max(1e-12, damping / 8);
		} else {
			damping *= 6;
			if (damping > 1e9) break;
		}
	}
	return { shape: makeShape(x, turn, start), solved: Math.sqrt(error) < SOLVED };
}

// A sweep stays inside one turn and lengths stay positive.
function limit([startAngle, sweep, radius, outAngle, outLength]) {
	return [startAngle, Math.min(2 * Math.PI - 1e-4, Math.max(1e-4, sweep)), Math.max(1e-4, radius), outAngle, Math.max(1e-4, outLength)];
}

function solveLinear(matrix, right) {
	const size = right.length;
	const rows = matrix.map((row, index) => [...row, right[index]]);
	for (let column = 0; column < size; column++) {
		let best = column;
		for (let row = column + 1; row < size; row++) if (Math.abs(rows[row][column]) > Math.abs(rows[best][column])) best = row;
		if (Math.abs(rows[best][column]) < 1e-18) return undefined;
		[rows[column], rows[best]] = [rows[best], rows[column]];
		for (let row = 0; row < size; row++) {
			if (row === column) continue;
			const factor = rows[row][column] / rows[column][column];
			for (let index = column; index <= size; index++) rows[row][index] -= factor * rows[column][index];
		}
	}
	return rows.map((row, index) => row[size] / row[index]);
}

function isUsable({ shape, solved }, { shortest = 0.005 }) {
	return solved && shape.radius > shortest && shape.radius < 1e4 && shape.outLength > shortest && shape.sweep > 1e-3 && shape.sweep < 2 * Math.PI - 1e-3;
}

// problem: { start, lineInAngle, turn, givens, hasLine, shortest }; `from` is the shape on
// show. `shortest` is the least radius and line length, in the program's units.
// Without a line after it (hasLine false) only the arc's own three freedoms are left.
// Returns { shape, others } or { failed: true }. `others` are the different shapes
// the same values also allow, only looked for when the values fix the shape, and not with
// `onlyNearest`.
function solveArc(problem, from, onlyNearest = false) {
	const turn = problem.turn;
	const near = settle(problem, toVector(from), turn);
	const found = isUsable(near, problem) ? [near.shape] : [];
	const fixed = Object.keys(problem.givens).length >= getFreedoms(problem);
	if (fixed && !onlyNearest || !found.length) {
		const size = Math.max(1, from.radius);
		for (const side of [turn, -turn]) {
			for (let angle = 0; angle < 6; angle++) for (const sweep of [0.6, 1.8, 3.2, 4.8]) for (const scale of [0.3, 1, 3]) {
				const attempt = settle(problem, [problem.lineInAngle === undefined ? angle * 60 * DEGREES : problem.lineInAngle + angle * 60 * DEGREES, sweep, size * scale, from.outAngle, Math.max(1, from.outLength)], side);
				if (isUsable(attempt, problem) && !found.some(shape => isSame(shape, attempt.shape))) found.push(attempt.shape);
			}
		}
		if (!isUsable(near, problem)) found.sort((a, b) => distance(a, from) - distance(b, from));
	}
	if (!found.length) return { failed: true };
	const [shape, ...others] = found.map(tidy);
	return { shape, others: fixed ? others.filter(other => other.turn === shape.turn) : [] };
}

// The same shape with its angles within half a turn.
function tidy(shape) {
	const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
	return makeShape([wrap(shape.startAngle), shape.sweep, shape.radius, wrap(shape.outAngle), shape.outLength], shape.turn, shape.start);
}

function isSame(a, b) {
	return a.turn === b.turn && Math.abs(a.sweep - b.sweep) < 1e-4 && Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1], a.out[0] - b.out[0], a.out[1] - b.out[1]) < 1e-3;
}

function distance(a, b) {
	return (a.turn === b.turn ? 0 : 1e3) + Math.hypot(a.end[0] - b.end[0], a.end[1] - b.end[1]) + Math.abs(a.radius - b.radius) + Math.abs(a.sweep - b.sweep) * 5;
}

// Adds a given. Values that can't hold together with it are let go, oldest first,
// trying its own line or arc before the rest and joins last. `givens` is ordered
// oldest first. Returns { givens, released, result }.
const SECTION = { outAngle: "out", outLength: "out", outU: "out", outV: "out", outAlongU: "out", outAlongV: "out", sweep: "arc", radius: "arc", endU: "arc", endV: "arc", centreU: "arc", centreV: "arc" };
function give(problem, from, name, value, keep = []) {
	const rest = { ...problem.givens };
	delete rest[name];
	if (name === "tangentIn") delete rest.startAngle;
	if (name === "startAngle") delete rest.tangentIn;
	const attempt = givens => solveArc({ ...problem, givens }, from);
	const all = { ...rest, [name]: value };
	const freedoms = getFreedoms(problem);
	if (Object.keys(all).length <= freedoms) {
		const result = attempt(all);
		if (!result.failed) return { givens: all, released: Object.keys(problem.givens).filter(item => !(item in all)), result };
	}
	const isJoin = item => item === "tangentIn" || item === "tangentOut";
	const order = Object.keys(rest).filter(item => !keep.includes(item)).sort((a, b) => rank(a) - rank(b));
	function rank(item) { return isJoin(item) ? 2 : SECTION[name] && SECTION[item] === SECTION[name] ? 0 : 1; }
	for (const count of [1, 2]) {
		for (const drop of combinations(order, count)) {
			const givens = { ...all };
			for (const item of drop) delete givens[item];
			if (Object.keys(givens).length > freedoms) continue;
			const result = attempt(givens);
			if (!result.failed) return { givens, released: drop, result };
		}
	}
	return { givens: all, released: [], result: { failed: true } };
}

function combinations(items, count) {
	if (count === 1) return items.map(item => [item]);
	return items.flatMap((item, index) => items.slice(index + 1).map(other => [item, other]));
}

module.exports = { getFreedoms, readShape, makeShape, solveArc, give };
