// Role: what a canned cycle's card means on a lathe: the parts of the card only a lathe
// has, a cycle's words from block to block, and one block turned into steps. The moves
// come from its macro, as on a mill (../cards.js reads the files and runs the macro).
const { last, getRepeats, readDwellMilliseconds } = require('../mill/common');
const { metaText } = require('../../MetaText');

const RUNS = Object.freeze({
	// At every position until G80 or a motion code. KAIJU goes to the place and to R before
	// the macro, and back out after it.
	hole: 'hole',
	// Again at every position until a motion code, from where the tool is (G90 on a FANUC lathe).
	pass: 'pass',
	// In its own block only.
	once: 'once'
});
const SHAPES = Object.freeze({
	// The lines from P to Q are only the shape: the program goes on after them.
	rough: 'rough',
	finish: 'finish'
});
// First-line words are #100 and up in the macro, in the alphabet's order: U is #121.
const FIRST_LINE_MACRO = 100;
const WORD_F = '#9';
// What KAIJU gives a lathe macro besides ../cards.js's EXTRA_MACROS.
const LATHE_MACROS = Object.freeze({ xPerRadius: '#130', threadPullOut: '#131', threadPullOutAngle: '#132', threadSmallestCut: '#133',
	// 1 or -1: which side of its shape the cycle starts on, for a control that works out the stock's side itself.
	shapeSideX: '#134', shapeSideZ: '#135',
	// With "keepsFeed", F is only in the block's own part of the cycle.
	feedBefore: '#136' });
// Letters that would change the cycle on some control, so an unlisted one is reported.
const CYCLE_LETTERS = 'ABDEHIJKLPQRUVWXYZ';
// The word that gives the same place as a distance.
const DISTANCES = Object.freeze({ X: 'U', Z: 'W' });
// How deep a hole is and where it starts. Another word in a new block is a new choice.
const DEPTH_LETTERS = 'XZRP';
const SMALLEST_STEP = Object.freeze({ mm: 0.001, inch: 0.0001 });
const DEFAULT_THREAD_PULL_OUT = 1;
const DEFAULT_THREAD_PULL_OUT_ANGLE = 45;
const MAX_REPEATS = 9999;

function readLetters(value, name, allowed) {
	const letters = value === undefined ? [] : value;
	if (!Array.isArray(letters) || letters.some(letter => !allowed.includes(letter))) throw new Error(`"${name}" must list letters from "words", such as ["${allowed[0]}"].`);
	return letters;
}

// The lathe's own parts of a card, checked. `checkWords` checks a list of words.
function readLatheCard(card, checkWords) {
	const runs = card.runs === undefined ? RUNS.hole : card.runs;
	if (!Object.hasOwn(RUNS, runs)) throw new Error('"runs" must be "hole" (at every position until G80), "pass" (again at every position until a motion code) or "once" (in its own block only).');
	const letters = Object.keys(card.words);
	const along = card.along === undefined ? 'Z' : card.along;
	if (along !== 'Z' && along !== 'X') throw new Error('"along" must be "Z" (into the face) or "X" (into the side).');
	if (runs === RUNS.hole && !letters.includes(along)) throw new Error(`A cycle that makes a hole along ${along} needs ${along} (the depth) in "words".`);
	if (runs === RUNS.pass && !(letters.includes('X') && letters.includes('Z'))) throw new Error('A cycle that makes a pass needs X and Z in "words".');
	const shape = card.shape;
	if (shape !== undefined && !Object.hasOwn(SHAPES, shape)) throw new Error('"shape" must be "rough" (the lines from P to Q aren\'t run again after the cycle) or "finish".');
	if (shape && (runs !== RUNS.once || !letters.includes('P') || !letters.includes('Q'))) throw new Error('A cycle that cuts to a shape needs "runs": "once", and P and Q (the first and last line of the shape) in "words".');
	let firstLine;
	if (card.firstLine !== undefined) {
		const words = card.firstLine && card.firstLine.words;
		if (runs !== RUNS.once || !words || typeof words !== 'object' || !Object.keys(words).length) throw new Error('"firstLine" is for a cycle with "runs": "once", and needs its own "words".');
		checkWords(words);
		firstLine = Object.freeze({ words: Object.freeze({ ...words }), letters: Object.keys(words),
			smallestStep: readLetters(card.firstLine.smallestStep, 'smallestStep', Object.keys(words)), counts: readLetters(card.firstLine.counts, 'counts', Object.keys(words)) });
	}
	const repeats = card.repeats === undefined ? [] : [].concat(card.repeats);
	if (repeats.some(letter => runs !== RUNS.hole || !letters.includes(letter))) throw new Error('"repeats" must be a letter from "words", such as "K", of a cycle that makes holes.');
	const fromStart = readLetters(card.fromStart, 'fromStart', letters);
	const ignoresSign = readLetters(card.ignoresSign, 'ignoresSign', fromStart.length ? fromStart : ['R']);
	if (ignoresSign.length && (runs !== RUNS.hole || !fromStart.includes('R'))) throw new Error('"ignoresSign" is for the R of a hole that is also in "fromStart".');
	if (card.keepsFeed !== undefined && (card.keepsFeed !== true || runs !== RUNS.once)) throw new Error('"keepsFeed" can only be true, in a cycle with "runs": "once".');
	if (card.ends !== undefined && card.ends !== 'start') throw new Error('"ends" can only be "start": the tool goes back to where it was.');
	return {
		runs, along, shape, firstLine,
		// A block with none of these only sets the first line's values.
		cuts: readLetters(card.cuts, 'cuts', letters),
		smallestStep: readLetters(card.smallestStep, 'smallestStep', letters),
		fromStart, ignoresSign,
		seconds: readLetters(card.seconds, 'seconds', letters),
		everyBlock: readLetters(card.everyBlock, 'everyBlock', letters),
		repeats: repeats.length ? repeats.join('') : undefined,
		ends: card.ends,
		// F is only the cycle's: the feed from before it goes on after it.
		keepsFeed: card.keepsFeed === true,
		// The control turns the spindle for it, so Alert doesn't ask for M3.
		startsSpindle: card.startsSpindle === true
	};
}

// ---- A cycle's words from block to block -------------------------------------------

function isStep(state) { return state.distanceMode === 'incremental'; }

// Q5000 is 5 mm on a control that counts in its smallest step. With a decimal point it's
// a length, and a value from a macro counts in steps, as on the control.
function readLength(word, state) {
	return /^[-+]?\s*(?:\d+\.\d*|\.\d+)$/.test(String(word.raw).trim()) ? word.value : word.value * (SMALLEST_STEP[state.programUnits] ?? SMALLEST_STEP.mm);
}

function readValues({ letters, smallestStep, counts, seconds = [] }, words, state, isHole) {
	const values = {};
	for (const letter of letters) {
		const word = last(words, letter);
		if (!word || letter === 'F') continue;
		values[letter] = !Number.isFinite(word.value) ? NaN
			: smallestStep.includes(letter) ? readLength(word, state)
				: counts.includes(letter) ? getRepeats(word)
					: seconds.includes(letter) ? word.value * 1000
					: isHole && letter === 'P' ? readDwellMilliseconds(word) : word.value;
	}
	return values;
}

// X and Z as places: { value, isDistance }, the last one given in the block.
function readTargets(entry, words, state) {
	const targets = {};
	for (const [letter, distance] of Object.entries(DISTANCES)) {
		if (!entry.letters.includes(letter)) continue;
		const word = words.filter(({ letter: own }) => own === letter || own === distance && !entry.letters.includes(distance)).at(-1);
		if (word) targets[letter] = { value: word.value, isDistance: word.letter === distance || isStep(state) };
	}
	return targets;
}

function isFirstLine(entry, words) {
	if (!entry.firstLine) return false;
	const cuts = entry.cuts.length ? entry.cuts : entry.shape ? ['P', 'Q'] : ['X', 'Z', 'U', 'W'];
	return !words.some(({ letter }) => cuts.includes(letter));
}

function createLatheState(entry, match, words, state) {
	const before = state.cannedCycle;
	const cycle = { id: entry.id, code: match.code, lathe: true, retractMode: state.cannedCycleRetractMode,
		coordinateSystem: before?.coordinateSystem || state.extendedWorkOffset || state.coordinateSystem };
	if (entry.runs === RUNS.once) {
		if (isFirstLine(entry, words)) {
			const values = readValues({ ...entry.firstLine }, words, state);
			// They stay until the program gives others.
			state.cycleFirstLines = { ...state.cycleFirstLines, [entry.id]: { ...state.cycleFirstLines?.[entry.id], ...values } };
			return { ...cycle, once: true, outer: before, isFirstLine: true, own: values, targets: {} };
		}
		return { ...cycle, once: true, outer: before, own: readValues(entry, words, state), targets: readTargets(entry, words, state) };
	}
	// Cycles of one kind share what they were given, as on the control.
	const shared = before && before.lathe && before.runs === entry.runs && before.along === entry.along ? before : undefined;
	const axis = entry.along.toLowerCase();
	// G83 Q5. after G83 I8. J2. K3. leaves I, J and K behind, as on a mill.
	const isChoice = letter => entry.letters.includes(letter) && !(DEPTH_LETTERS + 'F' + (entry.repeats || '')).includes(letter);
	const chooses = entry.runs === RUNS.hole && words.some(({ letter }) => isChoice(letter));
	const kept = Object.entries(shared?.own || {}).filter(([letter]) => entry.letters.includes(letter) && !(chooses && isChoice(letter)));
	return updateLatheState(entry, { ...cycle, runs: entry.runs, along: entry.along, pass: entry.runs === RUNS.pass,
		startLevel: shared ? shared.startLevel : state.position[axis], rIs: shared?.rIs,
		own: Object.fromEntries(kept), targets: { ...shared?.targets } }, words, state);
}

function updateLatheState(entry, cycle, words, state) {
	const kept = Object.fromEntries(Object.entries(cycle.own).filter(([letter]) => !entry.everyBlock.includes(letter) && !entry.repeats?.includes(letter)));
	const own = { ...kept, ...readValues(entry, words, state, entry.runs === RUNS.hole) };
	const r = last(words, 'R');
	return { ...cycle, retractMode: state.cannedCycleRetractMode, own, targets: { ...cycle.targets, ...readTargets(entry, words, state) },
		// How R was given: a place, or a distance from the start (as a radius with `fromStart`).
		...(r ? { rIs: entry.fromStart.includes('R') ? 'radius' : isStep(state) ? 'distance' : 'place' } : {}) };
}

// ---- One block of the cycle ---------------------------------------------------------

// Where a hole is. A cycle that reads the other axis itself, as broaching does, isn't sent there.
function getSiteLetters(entry) {
	if (entry.runs !== RUNS.hole) return '';
	const other = entry.along === 'X' ? 'Z' : 'X';
	return (entry.letters.includes(other) ? '' : other + DISTANCES[other]) + 'YVCH';
}

function hasPosition(entry, words) {
	return words.some(({ letter }) => (getSiteLetters(entry) + 'XZUWR').includes(letter));
}

function checkBlock(entry, cycle, words, state) {
	const known = cycle.isFirstLine ? entry.firstLine.letters : entry.letters;
	const isKnown = letter => known.includes(letter) || getSiteLetters(entry).includes(letter)
		|| !cycle.isFirstLine && Object.entries(DISTANCES).some(([place, distance]) => letter === distance && known.includes(place));
	const unknown = [...new Set(words.map(({ letter }) => letter))].filter(letter => CYCLE_LETTERS.includes(letter) && !isKnown(letter));
	const warnings = [];
	if (unknown.length > 1) warnings.push(cycle.isFirstLine ? metaText("{0} aren't words {1} reads in its first line.", unknown.join(', '), entry.name) : metaText("{0} aren't words {1} reads.", unknown.join(', '), entry.name));
	else if (unknown.length) warnings.push(cycle.isFirstLine ? metaText("{0} isn't a word {1} reads in its first line.", unknown[0], entry.name) : metaText("{0} isn't a word {1} reads.", unknown[0], entry.name));
	const lost = [...Object.entries(cycle.own).filter(([, value]) => !Number.isFinite(value)), ...Object.entries(cycle.targets).filter(([, { value }]) => !Number.isFinite(value))].map(([letter]) => letter);
	if (lost.length) warnings.push(metaText("KAIJU can't work out the value of {0}.", lost.join(', ')));
	if (state.polarInterpolation || state.cylinder) warnings.push(metaText("KAIJU doesn't run a cycle in polar or cylindrical interpolation."));
	if (cycle.coordinateSystem !== (state.extendedWorkOffset || state.coordinateSystem)) warnings.push(metaText('Cancel and restart the cycle after changing work coordinates.'));
	return warnings;
}

function getXPerRadius(options) { return options.xAxisMode === 'diameter' ? 2 : 1; }

function makeExtras(state, options) {
	return {
		[LATHE_MACROS.xPerRadius]: getXPerRadius(options),
		[LATHE_MACROS.threadPullOut]: state.threadPullOutOff ? 0 : Number.isFinite(options.threadPullOut) ? options.threadPullOut : DEFAULT_THREAD_PULL_OUT,
		[LATHE_MACROS.threadPullOutAngle]: DEFAULT_THREAD_PULL_OUT_ANGLE,
		[LATHE_MACROS.threadSmallestCut]: Number.isFinite(options.threadSmallestCut) ? options.threadSmallestCut : 0
	};
}

// `run` and `makeValues` are ../cards.js's.
function expandLathe(entry, cycle, words, state, options, { run, makeValues, machineValues, readShape }) {
	const warnings = checkBlock(entry, cycle, words, state);
	if (cycle.isFirstLine || entry.runs !== RUNS.once && !hasPosition(entry, words)) return { steps: [], warnings };
	const { x, z } = state.position;
	if (!Number.isFinite(x) || !Number.isFinite(z)) warnings.push(metaText('Cycle needs a known X and Z to start from.'));
	if (warnings.length) return { steps: [], warnings };
	return entry.runs === RUNS.hole ? expandHole(entry, cycle, words, state, options, { run, makeValues, machineValues })
		: expandPass(entry, cycle, words, state, options, { run, makeValues, machineValues, readShape });
}

function expandHole(entry, cycle, words, state, options, { run, makeValues, machineValues }) {
	const fail = warning => ({ steps: [], warnings: [warning] });
	const isSide = entry.along === 'X';
	const axis = isSide ? 'x' : 'z';
	const start = cycle.startLevel;
	const { R } = cycle.own;
	const target = cycle.targets[entry.along];
	if (!target) return fail(metaText('The cycle needs {0}, the depth of the hole.', entry.along));
	// Toward the hole, whatever R's sign, on a control that ignores it.
	const distance = entry.ignoresSign.includes('R') ? Math.abs(R) * Math.sign(target.isDistance ? target.value : target.value - start) : R;
	const level = R === undefined ? start : cycle.rIs === 'place' ? R : start + distance * (isSide && cycle.rIs === 'radius' ? getXPerRadius(options) : 1);
	const depth = target.isDistance ? level + target.value : target.value;
	if (![start, level, depth].every(Number.isFinite)) return fail(metaText('The cycle needs a known {0} to start from.', entry.along));
	if (depth === level) return fail(metaText('The hole has no depth: {0} is where drilling starts.', entry.along));
	const repeats = [...entry.repeats || ''].find(letter => cycle.own[letter] !== undefined);
	const count = repeats ? cycle.own[repeats] : 1;
	if (!Number.isInteger(count) || count < 1 || count > MAX_REPEATS) return fail(metaText('{0} must be a whole number of holes.', repeats));
	const end = cycle.retractMode === 'r' ? level : start;
	const site = words.filter(({ letter }) => getSiteLetters(entry).includes(letter));
	const other = isSide ? 'Z' : 'X', place = cycle.targets[other];
	const across = place ? { [other]: place.isDistance ? state.position[other.toLowerCase()] + place.value : place.value } : {};
	const values = { ...makeValues({ ...cycle.own, ...across, R: level, [entry.along]: depth }, { ...machineValues(state, options), startZ: start, endZ: end }), ...makeExtras(state, options) };
	const steps = [];
	for (let hole = 0; hole < count; hole++) {
		// The macro makes the same hole wherever it is, so its place is only for #5001 and #5002.
		const result = run(entry, values, { x: isSide ? level : state.position.x, y: 0, z: isSide ? state.position.z : level }, options);
		if (result.problem) return fail(result.problem);
		if (site.length) steps.push({ motionCode: 0, words: site });
		steps.push({ motionCode: 0, end: { [axis]: level }, unlessThere: true }, { blocks: result.blocks }, { motionCode: 0, end: { [axis]: end }, unlessThere: true });
	}
	return { steps, warnings: [] };
}

function expandPass(entry, cycle, words, state, options, { run, makeValues, machineValues, readShape }) {
	const fail = warning => ({ steps: [], warnings: [warning] });
	const { x, z } = state.position;
	const places = {};
	for (const [letter, { value, isDistance }] of Object.entries(cycle.targets)) places[letter] = isDistance ? (letter === 'X' ? x : z) + value : value;
	if (entry.runs === RUNS.pass && !('X' in places && 'Z' in places)) return fail(metaText('The cycle needs both X and Z.'));
	const values = { ...makeValues({ ...cycle.own, ...places }, machineValues(state, options)), ...makeExtras(state, options) };
	const firstLine = state.cycleFirstLines?.[entry.id] || {};
	const lost = entry.firstLine && entry.firstLine.letters.find(letter => firstLine[letter] !== undefined && !Number.isFinite(firstLine[letter]));
	if (lost) return fail(metaText("KAIJU can't work out the value of {0} in the cycle's first line.", lost));
	// A first-line word that isn't given is empty, like any other.
	for (const letter of entry.firstLine ? entry.firstLine.letters : []) values[`#${FIRST_LINE_MACRO + letter.charCodeAt(0) - 64}`] = firstLine[letter] ?? null;
	const shape = entry.shape && readShape(cycle.own.P, cycle.own.Q);
	if (shape && shape.problem) return fail(shape.problem);
	if (shape) Object.assign(values, { [LATHE_MACROS.shapeSideX]: getShapeSide(shape, 'x'), [LATHE_MACROS.shapeSideZ]: getShapeSide(shape, 'z') });
	if (entry.keepsFeed) Object.assign(values, { [WORD_F]: last(words, 'F')?.value ?? null, [LATHE_MACROS.feedBefore]: state.feed ?? null });
	const result = run(entry, values, { x, y: 0, z }, options);
	if (result.problem) return fail(result.problem);
	return { steps: [{ blocks: result.blocks, shape }, ...(endsAtStart(entry) ? [{ motionCode: 0, end: { x, z }, unlessThere: true }] : [])], warnings: [] };
}

// Which way the start is from the part of the shape farthest from it.
function getShapeSide({ start, moves }, axis) {
	const farthest = moves.reduce((most, { to }) => Math.abs(to[axis] - start[axis]) > Math.abs(most - start[axis]) ? to[axis] : most, start[axis]);
	return Math.sign(start[axis] - farthest);
}

// Whether the tool is back where it was once the cycle is over.
function endsAtStart(entry) { return entry.runs === RUNS.pass || Boolean(entry.shape) || entry.ends === 'start'; }

module.exports = { RUNS, SHAPES, LATHE_MACROS, FIRST_LINE_MACRO, SMALLEST_STEP, DEFAULT_THREAD_PULL_OUT, readLatheCard, createLatheState, updateLatheState, expandLathe, endsAtStart, isFirstLine, getSiteLetters };
