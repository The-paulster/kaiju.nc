// Compares what KAIJU draws for a generated program with what was worked out for it.
const assert = require("node:assert/strict");
const { makeProgram, makeRandom, MACHINES } = require("./generated-programs");

const NEAR = 2e-3; // The program's own rounding, through a scale of 3 and a turned table.
const size = v => Math.hypot(...v);
const less = (a, b) => a.map((value, i) => value - b[i]);
const dotOf = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const gap = (a, b) => size(less(a, b));
const toList = point => [point.x, point.y, point.z];
const show = v => Array.isArray(v) ? `(${v.map(value => Number(value).toFixed(3)).join(", ")})` : Number(v).toFixed(4);
const isNear = (a, b, limit) => Math.abs(a - b) <= limit;

// How far a point is from a line of points.
function awayFrom(path, point) {
	let best = Infinity;
	for (let i = 1; i < path.length; i++) {
		const along = less(path[i], path[i - 1]), length = dotOf(along, along);
		const t = length ? Math.max(0, Math.min(1, dotOf(less(point, path[i - 1]), along) / length)) : 0;
		best = Math.min(best, gap(point, path[i - 1].map((value, k) => value + along[k] * t)));
	}
	return best;
}

function getMachine(program) {
	return MACHINES.find(machine => machine.name === program.machine);
}

// Seconds and length a move takes, by the machine's own rates.
function getRapid(check, machine) {
	const slides = less(check.slidesTo, check.slidesFrom);
	const turning = Math.max(0, ...(machine.rotaryAxes || []).map(axis => Math.abs(check.turns[axis.letter]) / axis.rapidRate * 60));
	const straight = check.tcp ? gap(check.from, check.to) : size(slides);
	if (!machine.rapidPath) return { seconds: Math.max(straight / 6000 * 60, turning), length: straight };
	const times = slides.map((value, k) => Math.abs(value) / machine.rapidRates["xyz"[k]] * 60);
	const stops = [0, ...new Set([...times].sort((a, b) => a - b))].map(time => slides.map((value, k) => times[k] ? value * Math.min(1, time / times[k]) : 0));
	if (check.isTipStraight) return { seconds: Math.max(...times, turning), length: straight };
	return { seconds: Math.max(...times, turning), length: stops.slice(1).reduce((sum, stop, i) => sum + gap(stop, stops[i]), 0), stops };
}

function findMismatches(program, motion, makeDocument) {
	const document = makeDocument(program.text), problems = [], machine = getMachine(program);
	const vision = motion.analyzeVisionRange(document, undefined, program.options);
	const times = motion.analyzeChronobladeRange(document, undefined, program.options);
	const byLine = new Map(), timeByLine = new Map();
	for (const row of vision.rows) if (row.type === "motion" && row.points?.length) byLine.set(row.lineNumber, [...(byLine.get(row.lineNumber) || []), row]);
	// A dwell has a row of its own, which Vision has no path for.
	for (const row of times.rows) if (row.type !== "dwell") timeByLine.set(row.lineNumber, [...(timeByLine.get(row.lineNumber) || []), row]);
	const say = (check, text) => problems.push(`line ${check.line} (${check.kind}): ${text}`);
	const same = (check, name, actual, expected, limit = NEAR) => {
		if (Array.isArray(expected) ? !(Array.isArray(actual) && gap(actual, expected) <= limit) : !isNear(actual, expected, limit)) say(check, `${name} is ${show(actual)}, calculated ${show(expected)}`);
	};

	for (const check of program.checks) {
		// G53.1 that can't be reached, or has two answers as near, says so.
		if (check.kind === "unreachable") {
			if (!vision.rows.some(row => [check.line, check.line + 1].includes(row.lineNumber) && row.warnings?.some(warning => /isn't worked out|equally near/.test(warning)))) say(check, "says nothing");
			continue;
		}
		const rows = byLine.get(check.line) || [];
		const still = check.from && gap(check.from, check.to) < NEAR && !(check.length > NEAR) && !check.degrees && !check.holes;
		if (!rows.length) {
			// A move that goes nowhere, and a tip held still while the machine turns.
			if (!still && !(check.tcp && check.isAlone) && !check.keepsTip && !(check.kind === "orient" && gap(check.from, check.to) < NEAR)) say(check, "nothing is drawn");
			continue;
		}
		const path = rows.flatMap(row => row.points.map(toList));
		same(check, "start", path[0], check.from);
		same(check, "end", path.at(-1), check.to);
		const last = rows.at(-1);
		if (check.axis && last.toolAxis) same(check, "tool direction", last.toolAxis, check.axis, 1e-5);
		if (check.axis && !last.toolAxis) say(check, "has no tool direction");
		checkShape(check, path);
		checkTime(check, rows);
	}
	return problems;

	function checkShape(check, path) {
		if (check.through && awayFrom(path, check.through) > NEAR) say(check, `misses ${show(check.through)}, the point it goes through`);
		if (check.kind === "arc") {
			const up = less(check.above, check.centre), normal = up.map(value => value / size(up));
			for (const point of path) {
				const spoke = less(point, check.centre), rise = dotOf(spoke, normal);
				const radius = size(spoke.map((value, k) => value - normal[k] * rise));
				if (!isNear(radius, check.radius, NEAR * 2)) { same(check, "radius", radius, check.radius, NEAR * 2); break; }
			}
			// Between two of its points an arc is drawn straight.
			const flat = Math.max(...path.slice(1).map((point, i) => gap(point, path[i]))) ** 2 / 8 / check.radius;
			if (awayFrom(path, check.middle) > flat + NEAR * 2) say(check, `misses its middle ${show(check.middle)} by ${show(awayFrom(path, check.middle))}`);
		} else if (check.kind === "corner") {
			if (awayFrom(path, check.leave) > NEAR) say(check, `misses ${show(check.leave)}, where the corner starts`);
		} else if (check.kind === "holes") {
			let from = 0;
			for (const [bottom, r] of check.holes) {
				const at = path.findIndex((point, i) => i >= from && gap(point, bottom) <= NEAR);
				if (at < 0) { say(check, `has no hole down to ${show(bottom)}`); return; }
				if (awayFrom(path.slice(0, at + 1), r) > NEAR) say(check, `doesn't go through R at ${show(r)}`);
				from = at + 1;
			}
		} else if (check.degrees) {
			if (check.middle && !(check.kind === "rapid" && machine.rapidPath)) {
				// A point every two degrees, up to this far from what it turns about.
				const away = awayFrom(path, check.middle);
				if (away > 1e-3 * Math.max(size(check.middle), 250)) say(check, `misses its middle ${show(check.middle)} by ${show(away)}`);
			}
			if (check.tcp && check.kind !== "orient") checkStraight(check, path);
		} else if (check.kind === "rapid" && machine.rapidPath && !check.isTipStraight) {
			const { stops } = getRapid(check, machine);
			// Without a turn the slides' corners are the same shape on the part.
			const drawn = path.filter((point, i) => i === 0 || gap(point, path[i - 1]) > NEAR);
			const lengths = list => list.slice(1).map((point, i) => gap(point, list[i])).filter(length => length > NEAR);
			const [seen, wanted] = [lengths(drawn), lengths(stops)];
			if (seen.length !== wanted.length || seen.some((value, i) => !isNear(value, wanted[i], NEAR * 2))) say(check, `bends after ${seen.map(show)}, calculated ${wanted.map(show)}`);
		} else if (check.kind !== "home") checkStraight(check, path);
	}

	function checkStraight(check, path) {
		if (machine.rapidPath && check.kind === "rapid" && !check.isTipStraight) return;
		const off = Math.max(...path.map(point => awayFrom([check.from, check.to], point)));
		if (off > NEAR) say(check, `isn't straight: ${show(off)} away`);
	}

	function checkTime(check, rows) {
		const sum = (list, name) => list.reduce((total, row) => total + (Number.isFinite(row[name]) ? row[name] : 0), 0);
		const seconds = sum(rows, "timeSeconds"), length = sum(rows, "distance");
		if (["holes", "corner", "orient"].includes(check.kind) || check.kind === "home") return agree();
		if (check.kind === "rapid") {
			const wanted = getRapid(check, machine);
			same(check, "time", seconds, wanted.seconds, wanted.seconds * 1e-3 + 1e-4);
			if (!check.isAlone) same(check, "distance", length, wanted.length, NEAR * 3);
		} else {
			const straight = check.kind === "arc" ? check.length : check.tcp ? gap(check.from, check.to) : gap(check.slidesFrom, check.slidesTo);
			const wanted = check.inverse ? 60 / check.feed : Math.hypot(straight, check.tcp && straight > NEAR ? 0 : check.degrees) / check.feed * 60;
			same(check, "time", seconds, wanted, wanted * 1e-3 + 1e-3);
			if (!check.isAlone) same(check, "distance", length, straight, NEAR * 3 + straight * 1e-4);
		}
		agree();

		// Chronoblade's rows for the line add up to Vision's.
		function agree() {
			const own = timeByLine.get(check.line) || [];
			same(check, "Chronoblade's time against Vision's", sum(own, "timeSeconds"), seconds, Math.max(1e-6, seconds * 1e-6));
		}
	}
}

// What the hover on a move says, against what is drawn.
function findHoverMismatches(program, motion, makeDocument) {
	const document = makeDocument(program.text), problems = [];
	const rows = motion.analyzeVisionRange(document, undefined, program.options).rows.filter(row => row.type === "motion" && row.points?.length);
	for (const check of program.checks.filter(({ kind, isAlone }) => ["rapid", "feed", "arc"].includes(kind) && !isAlone)) {
		const row = rows.find(({ lineNumber }) => lineNumber === check.line);
		const code = Number(program.text.split("\n")[check.line - 1].match(/G0*([0-3])(?!\d)/)?.[1]);
		const hover = motion.estimateMotionAtLine(document, check.line - 1, { code }, program.options);
		if (!row !== !hover) { if (row && gap(check.from, check.to) > NEAR) problems.push(`line ${check.line}: drawn, but the hover has nothing`); continue; }
		if (!row) continue;
		for (const name of ["distance", "timeSeconds"]) if (!isNear(hover[name], row[name], 1e-6 * Math.max(1, Math.abs(row[name]))) && !(Number.isNaN(hover[name]) && Number.isNaN(row[name]))) problems.push(`line ${check.line}: the hover's ${name} is ${show(hover[name])}, drawn ${show(row[name])}`);
	}
	return problems;
}

// ---- The same program written another way -----------------------------------------

const VALUE = /([A-Z,]?)([XYZIJKRABCFQ])(-?\d+\.\d*|-?\d+)(?![\d.])/g;

// Each number becomes a variable or an expression, set in the line before.
function writeWithMacros(program) {
	const random = makeRandom(program.seed + 7), lines = [], lineOf = new Map();
	for (const [index, line] of program.text.split("\n").entries()) {
		const setting = [];
		const written = line.replace(VALUE, (all, before, letter, value) => {
			// A whole number without a decimal point is in least steps.
			if (!value.includes(".") || random.chance(0.4)) return all;
			const amount = Number(value), number = 100 + setting.length;
			const form = random.int(0, 3), part = Number((amount / 4).toFixed(5));
			if (form === 0) { setting.push(`#${number}=${value}`); return `${before}${letter}#${number}`; }
			if (form === 1) { setting.push(`#${number}=${(-amount).toFixed(5)}`); return `${before}${letter}-#${number}`; }
			if (form === 2) return `${before}${letter}[${part.toFixed(5)}+${(amount - part).toFixed(5)}]`;
			setting.push(`#${number}=${(amount / 2).toFixed(6)}`);
			return `${before}${letter}[#${number}*2.]`;
		});
		lines.push(...setting, written);
		lineOf.set(lines.length, index + 1);
	}
	return { text: lines.join("\n"), lineOf };
}

// Numbered blocks, comments, no spaces, and words in another order.
function writeAnotherWay(program) {
	const random = makeRandom(program.seed + 11), lines = [], lineOf = new Map();
	for (const [index, line] of program.text.split("\n").entries()) {
		if (index && random.chance(0.2)) lines.push(random.pick(["", "(X99. G68 R45.)", `N${lines.length + 1}`]));
		const parts = line.split(" "), first = parts.filter(part => part.startsWith("G"));
		let words = [...first, ...parts.filter(part => !part.startsWith("G")).sort(() => random.next() - 0.5)];
		// A corner's ,R belongs behind its move, and L10 behind G10.
		if (/,|G10|G53|G28/.test(line)) words = parts;
		const joined = words.join(random.chance(0.5) ? "" : " ");
		lines.push(`${random.chance(0.5) ? `N${lines.length + 1} ` : ""}${joined}${random.chance(0.2) ? " (Y5. G69)" : ""}`);
		lineOf.set(lines.length, index + 1);
	}
	return { text: lines.join("\n"), lineOf };
}

// The program cut into pieces that run in loops, in subprograms and past a jump, and the
// same written out in full. A loop's second pass goes to other places than its first.
function writeAsFlow(program) {
	const random = makeRandom(program.seed + 13), source = program.text.split("\n"), head = source.findIndex(line => line.startsWith("G0 X5. Y-5. Z30.")) + 1;
	const lines = source.slice(0, head), written = source.slice(0, head), subprograms = [], lineOf = new Map(lines.map((_, index) => [index + 1, [index + 1]]));
	for (let at = head; at < source.length - 1;) {
		const piece = source.slice(at, Math.min(source.length - 1, at + random.int(2, 7)));
		at += piece.length;
		const form = random.pick(["plain", "loop", "call", "jump"]);
		if (form === "loop") {
			const passes = [[], []];
			const body = piece.map(line => {
				if (!/^G[01] /.test(line) || line.includes(",")) { passes.forEach(pass => pass.push(line)); return line; }
				const moved = new Map();
				const other = line.replace(/([XYZ])(-?\d+\.\d*)/g, (all, letter, value) => {
					if (random.chance(0.4)) return all;
					const step = Number(random.between(-9, 9).toFixed(3));
					moved.set(letter, step);
					return `${letter}[${value}+#500*${step.toFixed(3)}]`;
				});
				passes[0].push(line);
				passes[1].push(line.replace(/([XYZ])(-?\d+\.\d*)/g, (all, letter, value) => moved.has(letter) ? letter + (Number(value) + moved.get(letter)).toFixed(5) : all));
				return other;
			});
			lines.push("#500=0", "WHILE[#500LT2]DO1");
			const first = lines.length;
			lines.push(...body, "#500=#500+1", "END1");
			passes.forEach((pass, index) => pass.forEach((line, i) => { written.push(line); lineOf.set(first + i + 1, [...(index ? lineOf.get(first + i + 1) : []), written.length]); }));
			continue;
		}
		const start = written.length;
		written.push(...piece);
		if (form === "call") {
			subprograms.push({ piece, start });
			lines.push(`M98 P${9000 + subprograms.length}`);
			continue;
		}
		if (form === "jump") lines.push(`IF[1EQ1]GOTO${500 + at}`, "G1 X999. Y999. F1.", `N${500 + at}`);
		piece.forEach((line, index) => { lines.push(line); lineOf.set(lines.length, [start + index + 1]); });
	}
	written.push("M30");
	lines.push("M30");
	for (const [index, { piece, start }] of subprograms.entries()) {
		lines.push(`O${9001 + index}`);
		piece.forEach((line, i) => { lines.push(line); lineOf.set(lines.length, [start + i + 1]); });
		lines.push("M99");
	}
	return { text: lines.join("\n"), written: written.join("\n"), lineOf };
}

// What Alert says about a program's moves, run in order.
function readAlert(text, options, motion, makeDocument, trace) {
	const document = makeDocument(text), check = motion.createMotionCheck(document, options, { arcs: true, feed: true, corners: true });
	trace(document, { visitLine: check.visitLine });
	const { arcs, missingFeeds, corners, transforms } = check.finish();
	return {
		arcs: [...arcs].filter(([, { valid }]) => valid === false).map(([line, { message }]) => `line ${Number(line) + 1 || line}: ${message}`),
		others: [...missingFeeds.map(item => `no feed: ${JSON.stringify(item)}`), ...corners.map(item => `corner: ${JSON.stringify(item)}`)],
		transforms: transforms.flatMap(({ lineNumber, messages }) => messages.map(message => ({ line: lineNumber + 1, message })))
	};
}

function readPath(text, options, motion, makeDocument) {
	const rows = motion.analyzeVisionRange(makeDocument(text), undefined, options).rows.filter(row => row.type === "motion" && row.points?.length);
	return {
		rows,
		differences(other, lineOf) {
			const problems = [];
			if (other.rows.length !== rows.length) problems.push(`${other.rows.length} moves are drawn, not ${rows.length}`);
			for (const [index, row] of rows.entries()) {
				const twin = other.rows[index];
				if (!twin) break;
				const lines = lineOf && [lineOf.get(twin.lineNumber)].flat(), line = lines?.includes(row.lineNumber) ? row.lineNumber : lines?.[0];
				if (lineOf && line !== row.lineNumber) { problems.push(`move ${index + 1} is from line ${line}, not ${row.lineNumber}`); break; }
				const [end, own] = [twin, row].map(({ points }) => toList(points.at(-1)));
				if (gap(end, own) > NEAR) { problems.push(`line ${line ?? row.lineNumber} ends at ${show(end)}, not ${show(own)}`); break; }
				if (Number.isFinite(row.timeSeconds) !== Number.isFinite(twin.timeSeconds) || Math.abs(twin.timeSeconds - row.timeSeconds) > 1e-3 * Math.max(1, row.timeSeconds)) { problems.push(`line ${line ?? row.lineNumber} takes ${show(twin.timeSeconds)}, not ${show(row.timeSeconds)}`); break; }
			}
			return problems;
		}
	};
}

// Runs a check on each seed's program, and fails with the programs that differ.
function checkPrograms(seeds, problemsOf, make = makeProgram) {
	const found = [];
	for (const seed of seeds) {
		const program = make(seed), problems = problemsOf(program);
		if (problems.length) found.push({ program, problems });
	}
	const shown = found.slice(0, 5).map(({ program, problems }) => `Seed ${program.seed} (${program.machine}):\n  ${problems.slice(0, 4).join("\n  ")}\n${program.text.split("\n").map((line, index) => `    ${index + 1} ${line}`).join("\n")}`);
	assert.equal(found.length, 0, `${found.length} programs differ from the calculation.\n${shown.join("\n\n")}`);
}

// KAIJU_GENERATED sets how many programs run, and KAIJU_SEED runs one.
const ONLY = process.env.KAIJU_SEED ? [Number(process.env.KAIJU_SEED)] : undefined;
const COUNT = Number(process.env.KAIJU_GENERATED) || 2000;
const makeSeeds = (share = 1, first = 0) => ONLY || Array.from({ length: Math.ceil(COUNT * share) }, (_, index) => first + index);

module.exports = { checkPrograms, makeSeeds, ONLY, findMismatches, findHoverMismatches, writeWithMacros, writeAnotherWay, writeAsFlow, readAlert, readPath };
