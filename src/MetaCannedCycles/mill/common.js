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
function depthMarker(entry) {
	return { ...entry, mode: 'mill', support: 'Depth marker only', createState, updateState };
}

// ---- Simulated drilling family (G17/G90, holes along Z) ----------------------
// One engine for G81-style cycles. A behaviour says how the tool goes down
// (straight, full-retract pecks like G83, chip-break pecks like G73), whether it
// dwells at the bottom (P, milliseconds), and how it leaves (rapid, or feed
// back to R as in boring and tapping). G98/G99 choose the final plane.
const SIMULATED_SUPPORT = 'Simulated (G17, G90)';
const MAX_PECKS = 1000;
// Less than any control's smallest step: what is left over is only rounding.
const PECK_TOLERANCE = 1e-6;

// The Z each peck ends at, the last one exactly at the depth.
function getPeckBottoms({ r, z, q }) {
	const bottoms = [];
	for (let bottom = r - q; bottom - z > PECK_TOLERANCE; bottom = r - (bottoms.length + 1) * q) bottoms.push(bottom);
	return [...bottoms, z];
}

// `ownLetters` are letters the cycle reads itself, such as Haas's K for the smallest peck.
function checkCycle(cycle, words, state, noun, ownLetters = '') {
	const warnings = [];
	if (words.some(word => ['X', 'Y', 'Z', 'R', 'F', 'Q', 'P'].includes(word.letter) && !Number.isFinite(word.value))) warnings.push('Cycle contains an unresolved axis, depth, retract, peck, dwell or feed word.');
	if (cycle.coordinateSystem !== (state.extendedWorkOffset || state.coordinateSystem)) warnings.push('Cancel and restart the cycle after changing work coordinates.');
	if (state.arcPlane !== 'xy' || state.distanceMode !== 'absolute') warnings.push(`${noun} expansion currently requires G17 and G90.`);
	if (words.some(word => ['L', 'K', 'U', 'V', 'W', 'H'].includes(word.letter) && !ownLetters.includes(word.letter))) warnings.push('Cycle repetition and parallel axes are not supported.');
	const site = makeSite(state.position, words);
	if (![site.x, site.y, state.position.z, cycle.initialZ, cycle.r, cycle.z].every(Number.isFinite)) warnings.push(`${noun} needs known X/Y/Z, an initial plane, R and Z depth.`);
	if (cycle.z >= cycle.r) warnings.push(`${noun} expansion requires Z depth below R.`);
	return { warnings, site };
}

// Position above the hole: retract to R first if below it.
function makeApproach(cycle, site, state) {
	const steps = [];
	if (state.position.z < cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	if (site.x !== state.position.x || site.y !== state.position.y) steps.push({ motionCode: 0, end: { x: site.x, y: site.y } });
	if (Math.max(state.position.z, cycle.r) !== cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	return steps;
}

// Where G98 or G99 leaves the tool.
function getFinalZ(cycle) {
	return cycle.retractMode === 'r' ? cycle.r : Math.max(cycle.initialZ, cycle.r);
}

function expandDrillFamily(cycle, words, state, behaviour, options = {}) {
	const { warnings, site } = checkCycle(cycle, words, state, behaviour.noun);
	if (behaviour.peck && !(cycle.q > 0)) warnings.push('Peck drilling needs a positive Q (the depth of each peck).');
	if (behaviour.peck && cycle.q > 0 && (cycle.r - cycle.z) / cycle.q > MAX_PECKS) warnings.push(`This cycle would need more than ${MAX_PECKS} pecks; check Q.`);
	if (warnings.length) return { steps: [], warnings };
	const steps = makeApproach(cycle, site, state);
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
	if (behaviour.dwell && cycle.p > 0) steps.push({ dwellSeconds: cycle.p / 1000 });
	const finalZ = getFinalZ(cycle);
	if (behaviour.exit === 'feed') {
		steps.push({ motionCode: 1, end: { z: cycle.r } });
		if (finalZ !== cycle.r) steps.push({ motionCode: 0, end: { z: finalZ } });
	} else {
		steps.push({ motionCode: 0, end: { z: finalZ } });
	}
	return { steps, warnings };
}

// A catalog entry that simulates its cycle with the shared engine.
function simulatedCycle(entry, behaviour) {
	return {
		...entry, mode: 'mill', support: SIMULATED_SUPPORT, createState, updateState,
		expand: (cycle, words, state, options) => expandDrillFamily(cycle, words, state, { noun: 'Cycle', ...behaviour }, options)
	};
}
function makeSite(position, words) {
	const site = { ...position };
	for (const axis of ['x', 'y']) {
		const word = last(words, axis.toUpperCase());
		if (word) site[axis] = word.value;
	}
	return site;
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

module.exports = { last, getRepeats, createState, updateState, readDwellMilliseconds, depthMarker, simulatedCycle, expandDrillFamily, checkCycle, makeApproach, getFinalZ, SIMULATED_SUPPORT, makeSite, makeCycleSitePosition, applyCannedCyclePositionUpdate, getCannedCycleTopZ };
