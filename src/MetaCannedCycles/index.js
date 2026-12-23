// Shared cycle catalog. Controller words belong to MetaGCodeDialect;
// these entries own cycle parameter/state behavior, never motion math or UI.
const entries = [
	require('./mill/drilling'), require('./mill/spotDrilling'),
	require('./mill/peckDrilling'), require('./mill/highSpeedPeck'),
	require('./mill/leftTapping'), require('./mill/tapping'),
	require('./mill/fineBoring'), require('./mill/feedBoring'),
	require('./mill/stopBoring'), require('./mill/backBoring'),
	require('./mill/manualBoring'), require('./mill/dwellBoring'),
	...require('./mill/recognised'),
	...require('./lathe/catalog')
];
const CANNED_CYCLES = Object.freeze(entries.map(entry => Object.freeze(entry)));
const byId = new Map(CANNED_CYCLES.map(entry => [entry.id, entry]));
function getCannedCycle(id) { return byId.get(id); }
function getCannedCycles(mode) { return CANNED_CYCLES.filter(entry => !mode || entry.mode === mode); }
// Bindable entries: runtime cycles (createState) and recognised-only entries.
// A recognised-only entry has no behaviour script yet: its block never moves
// the tool, and reports say the cycle isn't simulated.
function isBindableCycle(entry) { return Boolean(entry.createState || entry.recognised); }
function getCycleOperationDefinitions() {
	return Object.fromEntries(CANNED_CYCLES.filter(isBindableCycle).map(entry => [entry.id, Object.freeze({
		label: entry.label, shortLabel: entry.shortLabel, statusGroup: getStatusGroup(entry), cycleId: entry.id,
		mode: entry.mode, commonCode: entry.commonCode, support: entry.support, codexTopic: entry.id,
		...(entry.createState ? {} : { nonMotion: true, notSimulated: 'cycle', modalCycle: entry.modal, leaves: entry.leaves })
	})]));
}
// A single turning pass (G90) shares the motion codes' group, a drilling cycle has its own.
function getStatusGroup(entry) {
	if (entry.modal === 'turning') return 'motion';
	return entry.createState || entry.modal ? 'cycle' : undefined;
}
function getDefaultCycleBindings(mode) {
	return Object.fromEntries(getCannedCycles(mode).filter(entry => isBindableCycle(entry) && entry.shared !== false).map(entry => [entry.id, { code: entry.commonCode }]));
}
module.exports = { CANNED_CYCLES, getCannedCycle, getCannedCycles, getCycleOperationDefinitions, getDefaultCycleBindings };
