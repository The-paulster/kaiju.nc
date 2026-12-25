const { metaText } = require('../../MetaText');

function last(words, letter) { return words.filter(word => word.letter === letter).at(-1); }
// How often a K or L word repeats its cycle.
function getRepeats(word) { return word.count ?? word.value; }
function updateState(cycle, words, state) {
	const next = { ...cycle, retractMode: state.cannedCycleRetractMode };
	for (const key of ['z', 'r', 'q', 'p']) {
		const word = last(words, key.toUpperCase());
		if (!word) continue;
		// Never silently reuse a previous value after an unresolved authored word.
		next[key] = !Number.isFinite(word.value) ? undefined : key === 'p' ? readDwellMilliseconds(word) : word.value;
	}
	// In G91, R is measured from the initial plane and Z from R. Both are kept as
	// positions, so they hold when the mode changes between holes.
	const incremental = state.distanceMode === 'incremental';
	if (incremental && last(words, 'R')) next.r += next.initialZ;
	if (last(words, 'Z')) next.zFromR = incremental ? next.z : undefined;
	if (next.zFromR !== undefined) next.z = next.r + next.zFromR;
	return next;
}
// A dwell's P is in milliseconds, but Haas reads one written with a decimal point
// (P1.5) as seconds. FANUC's P takes no decimal point. The value of a macro doesn't
// show how it was written, so it stays in milliseconds.
function readDwellMilliseconds(word) {
	return /^[-+]?\s*(?:\d+\.\d*|\.\d+)$/.test(String(word.raw).trim()) ? word.value * 1000 : word.value;
}
function createState(entry, match, words, state) {
	return updateState({ ...(state.cannedCycle || {}), id: entry.id, code: match.code,
		coordinateSystem: state.cannedCycle?.coordinateSystem || state.extendedWorkOffset || state.coordinateSystem,
		initialZ: state.cannedCycle ? state.cannedCycle.initialZ : state.position.z }, words, state);
}

// ---- Simulated drilling family (G17, holes along Z) --------------------------
// One engine for G81-style cycles. A behaviour says how the tool goes down
// (straight, full-retract pecks like G83, chip-break pecks like G73, or past the
// part and back up like G87), whether it dwells at the end of the cut (P,
// milliseconds) and again at R, and how it leaves (rapid, or feed back to R as in
// boring and tapping). G98/G99 choose the final plane.
// The sequences are FANUC's: 0i-F mill manual, B-64604EN-2/01, p. 38-70.
const SIMULATED_SUPPORT = 'Simulated (G17)';
const MAX_PECKS = 1000;
const MAX_REPEATS = 1000;
// Less than any control's smallest step: what is left over is only rounding.
const PECK_TOLERANCE = 1e-6;

// The Z each peck ends at, the last one exactly at the depth.
function getPeckBottoms({ r, z, q }) {
	const bottoms = [];
	for (let bottom = r - q; bottom - z > PECK_TOLERANCE; bottom = r - (bottoms.length + 1) * q) bottoms.push(bottom);
	return [...bottoms, z];
}

// `ownLetters` are letters the cycle reads itself, such as Haas's K for the smallest peck.
// `sites` are the block's holes: one, or as many as its K or L says.
function checkCycle(cycle, words, state, noun, { ownLetters = '', isBackBoring = false } = {}) {
	const warnings = [];
	if (words.some(word => ['X', 'Y', 'Z', 'R', 'F', 'Q', 'P'].includes(word.letter) && !Number.isFinite(word.value))) warnings.push(metaText('Cycle contains an unresolved axis, depth, retract, peck, dwell or feed word.'));
	if (cycle.coordinateSystem !== (state.extendedWorkOffset || state.coordinateSystem)) warnings.push(metaText('Cancel and restart the cycle after changing work coordinates.'));
	if (state.arcPlane !== 'xy') warnings.push(metaText('{0} expansion currently requires G17.', noun));
	if (words.some(word => 'UVWH'.includes(word.letter) && !ownLetters.includes(word.letter))) warnings.push(metaText('Parallel axes are not supported in a cycle.'));
	const sites = getSites(words, state, checkRepeats(words, ownLetters, warnings));
	const site = sites[0];
	if (![site.x, site.y, state.position.z, cycle.initialZ, cycle.r, cycle.z].every(Number.isFinite)) warnings.push(metaText('{0} needs known X/Y/Z, an initial plane, R and Z depth.', noun));
	if (isBackBoring) {
		if (cycle.r >= cycle.z) warnings.push(metaText('Back boring cuts upward: R is below the part, and Z above R.'));
		else if (cycle.z > cycle.initialZ) warnings.push(metaText('Back boring needs a starting height above Z.'));
	} else if (cycle.z >= cycle.r) warnings.push(metaText('{0} expansion requires Z depth below R.', noun));
	return { warnings, sites };
}

// How many times the block makes its hole. K0 and L0 never get here.
function checkRepeats(words, ownLetters, warnings) {
	const word = ['L', 'K'].filter(letter => !ownLetters.includes(letter)).map(letter => last(words, letter)).find(Boolean);
	if (!word) return 1;
	const count = getRepeats(word);
	if (!Number.isInteger(count) || count < 1) warnings.push(metaText('{0} must be a whole number of holes.', word.letter + word.raw));
	else if (count > MAX_REPEATS) warnings.push(metaText('This cycle would make more than {0} holes; check {1}.', MAX_REPEATS, word.letter));
	else if (count > 1 && words.some(({ letter }) => letter.length === 1 && 'ABC'.includes(letter))) warnings.push(metaText("KAIJU can't repeat a hole with {0} while a rotary axis turns.", word.letter));
	else return count;
	return 1;
}

// Each repeat takes the X and Y step again in G91. In G90 it drills the same place again.
// `state.cycleSites` has the holes that aren't a step apart, as around a circle (G16).
function getSites(words, state, count) {
	if (state.cycleSites && count > 1) return state.cycleSites.map(site => ({ ...state.position, ...site }));
	const sites = [];
	for (let position = state.position; sites.length < count; sites.push(position)) position = makeCycleSitePosition(position, words, state.distanceMode);
	return sites;
}

// Position above the hole: retract to R first if below it.
function makeApproach(cycle, site, position) {
	const steps = [];
	if (position.z < cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	if (site.x !== position.x || site.y !== position.y) steps.push({ motionCode: 0, end: { x: site.x, y: site.y } });
	if (Math.max(position.z, cycle.r) !== cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	return steps;
}

// Where G98 or G99 leaves the tool.
function getFinalZ(cycle) {
	return cycle.retractMode === 'r' ? cycle.r : Math.max(cycle.initialZ, cycle.r);
}

function expandDrillFamily(cycle, words, state, behaviour, options = {}) {
	const { warnings, sites } = checkCycle(cycle, words, state, behaviour.noun, { isBackBoring: behaviour.isBackBoring });
	if (behaviour.peck && !(cycle.q > 0)) warnings.push(metaText('Peck drilling needs a positive Q (the depth of each peck).'));
	if (behaviour.peck && cycle.q > 0 && (cycle.r - cycle.z) / cycle.q > MAX_PECKS) warnings.push(metaText('This cycle would need more than {0} pecks; check Q.', MAX_PECKS));
	if (warnings.length) return { steps: [], warnings };
	return { steps: drillSites(cycle, sites, state, (site, position) => behaviour.isBackBoring ? makeBackBore(cycle, site, position) : makeHole(cycle, site, position, behaviour, options)), warnings };
}

// The steps of every hole of a block. Each starts where the last one left the tool.
function drillSites(cycle, sites, { position }, drill) {
	return sites.flatMap(site => {
		const steps = drill(site, position);
		position = { ...position, x: site.x, y: site.y, z: getFinalZ(cycle) };
		return steps;
	});
}

function makeDwell(cycle) {
	return cycle.p > 0 ? [{ dwellSeconds: cycle.p / 1000 }] : [];
}

// G87: down past the part to R, up to Z at the feed, and out. The small shifts by Q that
// take the tool through the hole aren't drawn: a machine setting chooses their direction.
function makeBackBore(cycle, site, position) {
	return [
		...(site.x !== position.x || site.y !== position.y ? [{ motionCode: 0, end: { x: site.x, y: site.y } }] : []),
		{ motionCode: 0, end: { z: cycle.r } },
		{ motionCode: 1, end: { z: cycle.z } },
		...makeDwell(cycle),
		{ motionCode: 0, end: { z: getFinalZ(cycle) }, unlessThere: true }
	];
}

function makeHole(cycle, site, position, behaviour, options) {
	const steps = makeApproach(cycle, site, position);
	if (behaviour.peck === 'full') {
		// G83: each peck returns to R, then rapids back to just above the last bottom.
		const clearance = Number.isFinite(options.peckClearance) ? options.peckClearance : 1;
		let previous = cycle.r;
		for (const bottom of getPeckBottoms(cycle)) {
			if (previous !== cycle.r && previous + clearance < cycle.r) steps.push({ motionCode: 0, end: { z: previous + clearance } });
			steps.push({ motionCode: 1, end: { z: bottom } });
			if (bottom > cycle.z) steps.push({ motionCode: 0, end: { z: cycle.r } });
			previous = bottom;
		}
	} else if (behaviour.peck === 'chip') {
		// G73: each peck backs off a little to break the chip.
		const retract = Number.isFinite(options.chipBreakRetract) ? options.chipBreakRetract : 0.5;
		for (const bottom of getPeckBottoms(cycle)) {
			steps.push({ motionCode: 1, end: { z: bottom } });
			if (bottom > cycle.z) steps.push({ motionCode: 0, end: { z: Math.min(cycle.r, bottom + retract) } });
		}
	} else {
		steps.push({ motionCode: 1, end: { z: cycle.z } });
	}
	if (behaviour.dwell) steps.push(...makeDwell(cycle));
	const finalZ = getFinalZ(cycle);
	if (behaviour.exit === 'feed') {
		steps.push({ motionCode: 1, end: { z: cycle.r } });
		if (behaviour.dwellAtR) steps.push(...makeDwell(cycle));
		if (finalZ !== cycle.r) steps.push({ motionCode: 0, end: { z: finalZ } });
	} else {
		steps.push({ motionCode: 0, end: { z: finalZ } });
	}
	return steps;
}

// A catalog entry that simulates its cycle with the shared engine.
function simulatedCycle(entry, behaviour) {
	// Back boring always returns to the initial level: G99 isn't used with it.
	const withReturn = make => behaviour.isBackBoring ? (...args) => ({ ...make(...args), retractMode: 'initial' }) : make;
	return {
		...entry, mode: 'mill', support: SIMULATED_SUPPORT, createState: withReturn(createState), updateState: withReturn(updateState),
		expand: (cycle, words, state, options) => expandDrillFamily(cycle, words, state, { noun: metaText('Cycle'), ...behaviour }, options)
	};
}
function makeCycleSitePosition(position, words, distanceMode) {
	const site = { ...position };
	const axes = [
		{ position: "X", incremental: "U", key: "x" },
		{ position: "Y", incremental: "V", key: "y" }
	];

	for (const axis of axes) {
		const positionWord = last(words, axis.position);
		const incrementalWord = last(words, axis.incremental);

		if (positionWord && Number.isFinite(positionWord.value)) {
			// NaN is an axis whose position was lost: a step from it is unknown too.
			if (distanceMode === "incremental" && (Number.isFinite(site[axis.key]) || Number.isNaN(site[axis.key]))) {
				site[axis.key] += positionWord.value;
			} else {
				site[axis.key] = positionWord.value;
			}
		}

		if (incrementalWord && Number.isFinite(incrementalWord.value) && Number.isFinite(site[axis.key])) {
			site[axis.key] += incrementalWord.value;
		}
	}

	return site;
}

function applyCannedCyclePositionUpdate(words, state) {
	const site = makeCycleSitePosition(state.position, words, state.distanceMode);
	const cycle = state.cannedCycle || {};
	const repeatWord = last(words, "L") || last(words, "K");
	const count = repeatWord ? getRepeats(repeatWord) : 1;
	if (count !== 1 && state.distanceMode === "incremental") {
		// Each repeat takes the step again. K0 only stores the cycle, and whether the
		// tool goes to the first position isn't known.
		const repeats = Number.isInteger(count) && count > 0 ? count : NaN;
		for (const axis of ["x", "y"]) {
			if (site[axis] !== state.position[axis]) site[axis] = state.position[axis] + (site[axis] - state.position[axis]) * repeats;
		}
		if (state.cycleSites) Object.assign(site, state.cycleSites.at(-1));
		if (Number.isNaN(repeats)) state.positionLostAt = `G${cycle.code} ${repeatWord.letter}${repeatWord.raw}`;
	}
	if (count === 0) {
		state.position = site;
		return;
	}
	const retractZ = cycle.retractMode === "r" && Number.isFinite(cycle.r)
		? cycle.r
		: Number.isFinite(cycle.initialZ) && Number.isFinite(cycle.r) ? Math.max(cycle.initialZ, cycle.r) : cycle.initialZ;

	// Left at an R that isn't known.
	const isLost = cycle.retractMode === "r" && !Number.isFinite(cycle.r) && Number.isFinite(site.z);
	if (isLost) state.positionLostAt = `G${cycle.code}`;
	state.position = Object.assign(site, {
		z: isLost ? NaN : Number.isFinite(retractZ) ? retractZ : site.z
	});
}

function getCannedCycleTopZ(cycle, position) {
	if (Number.isFinite(cycle.r)) {
		return cycle.r;
	}

	return position.z;
}

module.exports = { last, getRepeats, createState, updateState, readDwellMilliseconds, simulatedCycle, expandDrillFamily, checkCycle, drillSites, makeApproach, getFinalZ, SIMULATED_SUPPORT, makeCycleSitePosition, applyCannedCyclePositionUpdate, getCannedCycleTopZ };
