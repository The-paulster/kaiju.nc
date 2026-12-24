// Role: canned cycles that are two files with one name. NAME.kaiju-cycle.json is the
// card: what the cycle is called and which words it takes. NAME.nc is a macro program
// with its moves. Reads cards, keeps a cycle's words between holes and turns one block
// into steps. Running the macro is the installed runner's job (MetaCycleMacro).
const fs = require('fs');
const path = require('path');
const { metaText } = require('../MetaText');
const { last, getRepeats, createState, updateState, checkCycle, drillSites, makeApproach, getFinalZ, readDwellMilliseconds } = require('./mill/common');
const { readLatheCard, createLatheState, updateLatheState, expandLathe } = require('./lathe/cards');

const CYCLE_FILE_FORMAT = 'kaiju-cycle/1';
const CYCLE_FILE_EXTENSION = '.kaiju-cycle.json';
const CYCLE_MACRO_EXTENSION = '.nc';
const LIBRARY_DIRECTORY = path.join(__dirname, 'library');
// Always with an underscore, so an ID (cycle.NAME) is never one of KAIJU's functions.
const CYCLE_NAME = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const CARD_ID = /^cycle\.[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const MAX_LABEL_LENGTH = 80;

// The macro each word fills, as in a FANUC macro call (G65). G65 has no L or P; those are
// G66.1's.
const WORD_MACROS = Object.freeze({
	A: '#1', B: '#2', C: '#3', I: '#4', J: '#5', K: '#6', D: '#7', E: '#8', F: '#9', H: '#11', L: '#12', M: '#13',
	P: '#16', Q: '#17', R: '#18', S: '#19', T: '#20', U: '#21', V: '#22', W: '#23', X: '#24', Y: '#25', Z: '#26'
});
// What KAIJU gives every macro besides the block's words. No word fills these.
const EXTRA_MACROS = Object.freeze({ startZ: '#27', endZ: '#28', peckClearance: '#29', chipBreakRetract: '#30' });
// Letters that would change the cycle on some control, so an unlisted one is reported.
const CYCLE_LETTERS = 'EIJKLPQRUVWZ';
// In a drilling cycle X and Y are the hole.
const PLACE_LETTERS = 'XY';
// What another cycle leaves behind, as KAIJU's own cycles do.
const DEPTH_LETTERS = 'ZRP';
const RUNS = Object.freeze({
	// At every position until G80. KAIJU goes to the hole and to R before the macro, and
	// to the G98 or G99 height after it.
	hole: 'hole',
	// In its own block only, from where the tool is to wherever the macro ends. A drilling
	// cycle that is on stays on, so each position in the macro is a hole.
	once: 'once'
});
const SUPPORT = Object.freeze({ hole: 'Simulated (G17)', once: 'Simulated (G17, G90)', lathe: 'Simulated', missing: 'Not found' });

let runMacro;
// The runner: ({ entry, values, position }, options) => { blocks } or { problem }.
function setCycleMacroRunner(run) { runMacro = run; }

function isCardId(id) { return CARD_ID.test(String(id)); }

function readText(value, what, { optional = false, max = MAX_LABEL_LENGTH } = {}) {
	if (value === undefined && optional) return undefined;
	if (typeof value !== 'string' || !value.trim()) throw new Error(`The card needs ${what}.`);
	if (value.trim().length > max) throw new Error(`Use ${max} characters or fewer for ${what}.`);
	return value.trim();
}

function checkCardWords(words) {
	for (const [letter, meaning] of Object.entries(words)) {
		if (!Object.hasOwn(WORD_MACROS, letter)) throw new Error(`"${letter}" can't be a cycle's word. Use one capital letter other than G, N or O.`);
		readText(meaning, `what ${letter} means`);
	}
}

// Checks one card and its macro and gives the catalog entry they describe. `macro` is the
// file's text, or a function that reads it when a program first uses the cycle.
function makeCardEntry(name, card, macro) {
	if (!CYCLE_NAME.test(name)) throw new Error('Name the files with small letters, digits and at least one underscore, such as peck_cycle_haas.');
	if (!card || typeof card !== 'object' || Array.isArray(card)) throw new Error('The card must be a JSON object.');
	if (card.format !== CYCLE_FILE_FORMAT) throw new Error(`The card's "format" must be "${CYCLE_FILE_FORMAT}".`);
	const label = readText(card.label, 'a "label"');
	const code = /^G(\d{1,3}(?:\.\d{1,2})?)$/i.exec(readText(card.code, 'a "code" such as "G83"'));
	if (!code) throw new Error('The "code" must be a G code such as "G83".');
	if (card.mode !== undefined && card.mode !== 'mill' && card.mode !== 'lathe') throw new Error('"mode" must be "mill" or "lathe".');
	const isLathe = card.mode === 'lathe';
	if (!card.words || typeof card.words !== 'object' || Array.isArray(card.words)) throw new Error('The card needs "words": each letter the cycle reads, and what it means.');
	checkCardWords(card.words);
	const lathe = isLathe ? readLatheCard(card, checkCardWords) : undefined;
	const runs = isLathe ? lathe.runs : card.runs === undefined ? RUNS.hole : card.runs;
	if (!isLathe && !Object.hasOwn(RUNS, runs)) throw new Error('"runs" must be "hole" (at every position until G80) or "once" (in its own block only).');
	if (!isLathe && runs === RUNS.hole && !(card.words.Z && card.words.R)) throw new Error('A cycle that makes a hole needs Z (the depth) and R (where it starts) in "words".');
	if (typeof macro !== 'function' && (typeof macro !== 'string' || !macro.trim())) throw new Error(`${name}${CYCLE_MACRO_EXTENSION} is missing or empty.`);
	const counts = card.counts === undefined ? [] : card.counts;
	if (!Array.isArray(counts) || counts.some(letter => !Object.hasOwn(card.words, letter))) throw new Error('"counts" must list letters from "words" that are whole numbers, such as ["K"].');
	const letters = Object.keys(card.words).join('');
	const entry = {
		id: card.id || `cycle.${name}`, name, label, shortLabel: card.shortLabel, mode: isLathe ? 'lathe' : 'mill', commonCode: Number(code[1]),
		support: isLathe ? SUPPORT.lathe : SUPPORT[runs], shared: card.shared === true, card: true, runs, words: Object.freeze({ ...card.words }), letters, counts, macro,
		makers: card.makers, codexPage: card.codex, builtIn: card.builtIn === true, example: card.example, ...lathe
	};
	if (typeof macro === 'function') Object.defineProperty(entry, 'macro', { enumerable: true, get: macro });
	if (isLathe) {
		entry.createState = createLatheState;
		entry.updateState = (cycle, words, state) => updateLatheState(entry, cycle, words, state);
		entry.expand = (cycle, words, state, options, readShape) => expandLathe(entry, cycle, words, state, options, { run, makeValues, machineValues, readShape });
		return entry;
	}
	entry.createState = (self, match, words, state) => createCardState(self, match, words, state);
	entry.updateState = (cycle, words, state) => updateCardState(entry, cycle, words, state);
	entry.expand = (cycle, words, state, options) => runs === RUNS.hole ? expandHole(entry, cycle, words, state, options) : expandOnce(entry, cycle, words, state, options);
	return entry;
}

// The same from the two files' text. Undefined text is a file that isn't there.
function parseCycleFiles(name, cardText, macroText) {
	if (cardText === undefined) throw new Error('The card can\'t be read, or is too long.');
	let card;
	try {
		card = JSON.parse(cardText.replace(/^\uFEFF/, ''));
	} catch (error) {
		throw new Error(`The card isn't valid JSON: ${error.message}`, { cause: error });
	}
	return makeCardEntry(name, card, typeof macroText === 'string' ? macroText.replace(/^\uFEFF/, '') : macroText);
}

// The card of a copy someone starts their own cycle from.
function makeOwnCard({ label, commonCode, mode, runs, words, counts, along, cuts, firstLine, smallestStep, fromStart, ignoresSign, seconds, everyBlock, repeats, shape, ends, startsSpindle, keepsFeed }) {
	const lists = { counts, cuts, smallestStep, fromStart, ignoresSign, seconds, everyBlock };
	return {
		format: CYCLE_FILE_FORMAT, label: `${label} (mine)`, code: `G${commonCode}`, ...(mode === 'lathe' ? { mode } : {}), runs, ...(along === 'X' ? { along } : {}), ...(shape ? { shape } : {}),
		words: { ...words },
		...(firstLine ? { firstLine: { words: { ...firstLine.words }, ...(firstLine.smallestStep.length ? { smallestStep: firstLine.smallestStep } : {}), ...(firstLine.counts.length ? { counts: firstLine.counts } : {}) } } : {}),
		...Object.fromEntries(Object.entries(lists).filter(([, letters]) => letters && letters.length)),
		...(repeats ? { repeats: repeats.length > 1 ? [...repeats] : repeats } : {}), ...(ends ? { ends } : {}), ...(startsSpindle ? { startsSpindle } : {}), ...(keepsFeed ? { keepsFeed } : {})
	};
}

// A cycle whose files aren't there: its code is known, its moves aren't.
function makeMissingEntry(id, reason) {
	const name = String(id).slice('cycle.'.length);
	return {
		id, name, label: name, mode: undefined, commonCode: undefined, support: SUPPORT.missing, recognised: true, shared: false, missing: true,
		// Later positions may be its holes too, so they aren't drawn as moves.
		modal: 'face',
		reason: reason || metaText("{0} wasn't found, so this cycle isn't simulated.", name + CYCLE_FILE_EXTENSION)
	};
}

// ---- A cycle's words from block to block -------------------------------------------

function readOwnWords(entry, words, state) {
	const own = {};
	for (const letter of entry.letters) {
		const word = last(words, letter);
		if (!word || letter === 'F') continue;
		// Never silently reuse a previous value after a word that can't be worked out.
		own[letter] = !Number.isFinite(word.value) ? NaN : letter === 'P' && entry.runs === RUNS.hole ? readDwellMilliseconds(word)
			: entry.counts.includes(letter) ? getRepeats(word) : word.value;
	}
	return own;
}

function createCardState(entry, match, words, state) {
	const before = state.cannedCycle;
	const own = readOwnWords(entry, words, state);
	const cycle = createState(entry, match, words, state);
	if (entry.runs === RUNS.once) return { ...cycle, once: true, own, outer: before };
	// G83 Q5. after G83 I8. J2. K3. is a new choice, so I, J and K are left behind. A block
	// that only repeats the code keeps them.
	const chooses = Object.keys(own).some(letter => !DEPTH_LETTERS.includes(letter));
	const kept = !before ? {} : before.id === entry.id && !chooses ? before.own : { P: before.p, ...(chooses ? {} : { Q: before.q }) };
	return { ...cycle, own: { ...Object.fromEntries(Object.entries(kept).filter(([letter, value]) => entry.letters.includes(letter) && value !== undefined)), ...own } };
}

function updateCardState(entry, cycle, words, state) {
	return { ...updateState(cycle, words, state), own: { ...cycle.own, ...readOwnWords(entry, words, state) } };
}

// ---- One block of the cycle ---------------------------------------------------------

function checkWords(entry, words) {
	// A mill's drilling cycle repeats with K or L, whatever its card says.
	const checked = entry.runs === RUNS.once ? CYCLE_LETTERS + PLACE_LETTERS : entry.mode === 'lathe' ? CYCLE_LETTERS : CYCLE_LETTERS.replace(/[KL]/g, '');
	const unknown = [...new Set(words.map(word => word.letter))].filter(letter => checked.includes(letter) && !entry.letters.includes(letter));
	if (!unknown.length) return [];
	return [unknown.length > 1 ? metaText("{0} aren't words {1} reads.", unknown.join(', '), entry.name) : metaText("{0} isn't a word {1} reads.", unknown[0], entry.name)];
}

function checkValues(own) {
	const unknown = Object.keys(own).filter(letter => !Number.isFinite(own[letter]));
	return unknown.length ? [metaText("KAIJU can't work out the value of {0}.", unknown.join(', '))] : [];
}

function makeValues(own, extras) {
	const values = {};
	for (const [letter, value] of Object.entries(own)) if (Number.isFinite(value)) values[WORD_MACROS[letter]] = value;
	for (const [key, value] of Object.entries(extras)) if (Number.isFinite(value)) values[EXTRA_MACROS[key] || key] = value;
	return values;
}

function run(entry, values, position, options) {
	if (!runMacro) return { problem: metaText("KAIJU can't run this cycle's macro here.") };
	return runMacro({ entry, values, position }, options);
}

function machineValues(state, options = {}) {
	return {
		// An inverse time F gives no rate to split between a cycle's own moves.
		[WORD_MACROS.F]: state.feedMode === 'inverseTime' ? undefined : state.feed,
		peckClearance: Number.isFinite(options.peckClearance) ? options.peckClearance : 1,
		chipBreakRetract: Number.isFinite(options.chipBreakRetract) ? options.chipBreakRetract : 0.5
	};
}

function expandHole(entry, cycle, words, state, options) {
	const { warnings, sites } = checkCycle(cycle, words, state, 'Cycle', { ownLetters: entry.letters });
	warnings.push(...checkValues(cycle.own));
	warnings.push(...checkWords(entry, words));
	if (warnings.length) return { steps: [], warnings };
	const endZ = getFinalZ(cycle);
	// Z and R as positions, whatever the distance mode they were given in.
	const values = makeValues({ ...cycle.own, Z: cycle.z, R: cycle.r }, { ...machineValues(state, options), startZ: cycle.initialZ, endZ });
	const steps = drillSites(cycle, sites, state, (site, position) => {
		const result = run(entry, values, { x: site.x, y: site.y, z: cycle.r }, options);
		if (result.problem) {
			warnings.push(result.problem);
			return [];
		}
		return [...makeApproach(cycle, site, position), { blocks: result.blocks }, { motionCode: 0, end: { z: endZ }, unlessThere: true }];
	});
	return { steps: warnings.length ? [] : steps, warnings: [...new Set(warnings)] };
}

function expandOnce(entry, cycle, words, state, options) {
	const warnings = [...checkValues(cycle.own), ...checkWords(entry, words)];
	if (state.arcPlane !== 'xy' || state.distanceMode !== 'absolute') warnings.push(metaText('Cycle expansion currently requires G17 and G90.'));
	if (state.recognisedCycle) warnings.push(metaText("The cycle that is on isn't simulated, so its holes can't be drawn here."));
	if (![state.position.x, state.position.y, state.position.z].every(Number.isFinite)) warnings.push(metaText('Cycle needs a known X, Y and Z to start from.'));
	if (warnings.length) return { steps: [], warnings };
	const values = makeValues(cycle.own, { ...machineValues(state, options), startZ: state.position.z });
	const result = run(entry, values, { x: state.position.x, y: state.position.y, z: state.position.z }, options);
	if (result.problem) return { steps: [], warnings: [result.problem] };
	return { steps: [{ blocks: result.blocks }], warnings };
}

// ---- Files --------------------------------------------------------------------------

function readOnce(file) {
	let text;
	return () => text ??= fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

// The cards of one folder: { entries, problems: [{ file, message }] }. A card that can't
// be used never hides the others.
function readCycleFolder(folder, { isLibrary = false } = {}) {
	const entries = [], problems = [];
	let names;
	try {
		names = fs.readdirSync(folder).filter(name => name.endsWith(CYCLE_FILE_EXTENSION)).sort();
	} catch {
		return { entries, problems };
	}
	for (const file of names) {
		const name = file.slice(0, -CYCLE_FILE_EXTENSION.length);
		try {
			const macro = path.join(folder, name + CYCLE_MACRO_EXTENSION);
			entries.push(parseCycleFiles(name, fs.readFileSync(path.join(folder, file), 'utf8'), isLibrary ? readOnce(macro) : fs.existsSync(macro) ? fs.readFileSync(macro, 'utf8') : undefined));
		} catch (error) {
			problems.push({ file, name, message: error.message });
		}
	}
	return { entries, problems };
}

let library;
// KAIJU's own cards. One that can't be read is a packaging mistake, so it throws.
function getCycleLibrary() {
	if (!library) {
		const { entries, problems } = readCycleFolder(LIBRARY_DIRECTORY, { isLibrary: true });
		if (problems.length) throw new Error(`${problems[0].file}: ${problems[0].message}`);
		library = Object.freeze(entries.map(entry => Object.freeze(Object.assign(entry, { library: true }))));
	}
	return library;
}

module.exports = {
	CYCLE_FILE_FORMAT, CYCLE_FILE_EXTENSION, CYCLE_MACRO_EXTENSION, CYCLE_NAME, LIBRARY_DIRECTORY, WORD_MACROS, EXTRA_MACROS,
	isCardId, makeCardEntry, parseCycleFiles, makeOwnCard, makeMissingEntry, readCycleFolder, getCycleLibrary, setCycleMacroRunner
};
