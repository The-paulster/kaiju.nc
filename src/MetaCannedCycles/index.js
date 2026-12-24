// Shared cycle catalog. Controller words belong to MetaGCodeDialect;
// these entries own cycle parameter/state behavior, never motion math or UI.
// A cycle is a script here, or a card and a macro file (cards.js): KAIJU's own in library/
// and the user's, which setShopCycles gives.
const { getCycleLibrary, isCardId, makeMissingEntry } = require('./cards');
const { metaText } = require('../MetaText');
const scripts = [
	require('./mill/drilling'), require('./mill/spotDrilling'),
	require('./mill/peckDrilling'), require('./mill/highSpeedPeck'),
	require('./mill/leftTapping'), require('./mill/tapping'),
	require('./mill/fineBoring'), require('./mill/feedBoring'),
	require('./mill/stopBoring'), require('./mill/backBoring'),
	require('./mill/manualBoring'), require('./mill/dwellBoring'),
	...require('./mill/recognised')
];
// By maker (the last part of a name), FANUC's first, then by code.
function compareCards(left, right) {
	const [a, b] = [left, right].map(({ name }) => name.split('_').at(-1));
	return (b === 'fanuc') - (a === 'fanuc') || a.localeCompare(b) || left.commonCode - right.commonCode;
}
const library = new Map(getCycleLibrary().map(entry => [entry.id, entry]));
// A card with a script's ID takes its place. A `builtIn` one only names the script: its
// macro makes the same moves and is there to start your own from.
const CANNED_CYCLES = Object.freeze([
	...scripts.map(entry => {
		const card = library.get(entry.id);
		if (!card) return Object.freeze(entry);
		library.delete(entry.id);
		return card.builtIn ? Object.freeze({ ...entry, name: card.name }) : card;
	}),
	...[...library.values()].sort(compareCards)
]);
const byId = new Map(CANNED_CYCLES.map(entry => [entry.id, entry]));
const libraryNames = new Set(getCycleLibrary().map(entry => entry.name));
let shopCycles = new Map();
// Cycles a machine binds whose files aren't loaded, and why.
const missingCycles = new Map();
let shopVersion = 0;

function getCannedCycle(id) { return byId.get(id) || shopCycles.get(id) || missingCycles.get(id); }
// The names of KAIJU's own cycles, for translation: "Face boring - Haas" is a name and a
// maker, so each name is translated once. The entries themselves keep their English.
for (const { label, shortLabel } of CANNED_CYCLES) {
	const cut = label.lastIndexOf(' - ');
	if (cut === -1) metaText(label);
	else metaText(`{0} - ${label.slice(cut + 3)}`, metaText(label.slice(0, cut)));
	if (shortLabel) metaText(shortLabel);
}
function getCannedCycles(mode) { return [...CANNED_CYCLES, ...shopCycles.values(), ...missingCycles.values()].filter(entry => !mode || entry.mode === mode || !entry.mode); }

// The user's own cards, and the problems of those that can't be used.
function setShopCycles(entries = [], problems = []) {
	// A machine's compiled codes can still name a cycle that is gone, so it stays known.
	const known = [...missingCycles.keys(), ...shopCycles.keys()];
	shopCycles = new Map(entries.filter(entry => !libraryNames.has(entry.name)).map(entry => [entry.id, Object.freeze(entry)]));
	for (const id of known) {
		if (shopCycles.has(id)) missingCycles.delete(id);
		else missingCycles.set(id, Object.freeze(makeMissingEntry(id)));
	}
	for (const { name, message } of problems) {
		const id = `cycle.${name}`;
		if (isCardId(id) && !shopCycles.has(id)) missingCycles.set(id, Object.freeze(makeMissingEntry(id, metaText("{0} can't be used. {1}", name, message))));
	}
	shopVersion++;
}
// Changes whenever the user's cycles do, so results made with older ones aren't reused.
function getShopCyclesVersion() { return shopVersion; }
// Keeps a machine's binding to a cycle whose files aren't here. False when `id` isn't one.
function keepMissingCycle(id) {
	if (!isCardId(id) || getCannedCycle(id)) return false;
	missingCycles.set(id, Object.freeze(makeMissingEntry(id)));
	return true;
}
// Bindable entries: runtime cycles (createState) and recognised-only entries.
// A recognised-only entry has no behaviour script yet: its block never moves
// the tool, and reports say the cycle isn't simulated.
function isBindableCycle(entry) { return Boolean(entry.createState || entry.recognised); }
function getCycleOperationDefinitions() {
	return Object.fromEntries(getCannedCycles().filter(isBindableCycle).map(entry => [entry.id, Object.freeze({
		label: entry.label, shortLabel: entry.shortLabel, statusGroup: getStatusGroup(entry), cycleId: entry.id,
		mode: entry.mode, commonCode: entry.commonCode, support: entry.support, codexTopic: byId.has(entry.id) ? entry.id : 'cannedCycles',
		...(entry.file ? { ownFile: true } : {}),
		// A turning pass, which stays on like a motion code.
		...(entry.runs === 'pass' ? { isPass: true } : {}),
		...(entry.createState ? {} : { nonMotion: true, notSimulated: 'cycle', modalCycle: entry.modal, leaves: entry.leaves }),
		...(entry.missing ? { missingReason: entry.reason } : {})
	})]));
}
// A single turning pass (G90) shares the motion codes' group, a drilling cycle has its own.
function getStatusGroup(entry) {
	if (entry.runs === 'pass') return 'motion';
	// Over at the end of its block.
	if (entry.runs === 'once') return undefined;
	return entry.createState || entry.modal ? 'cycle' : undefined;
}
function getDefaultCycleBindings(mode) {
	return Object.fromEntries(getCannedCycles(mode).filter(entry => isBindableCycle(entry) && entry.shared !== false).map(entry => [entry.id, { code: entry.commonCode }]));
}
module.exports = { CANNED_CYCLES, getCannedCycle, getCannedCycles, getCycleOperationDefinitions, getDefaultCycleBindings, setShopCycles, getShopCyclesVersion, keepMissingCycle };
