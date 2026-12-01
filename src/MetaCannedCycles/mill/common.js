function last(words, letter) { return words.filter(word => word.letter === letter).at(-1); }
function updateState(cycle, words, state) {
	const next = { ...cycle, retractMode: state.cannedCycleRetractMode };
	for (const key of ['z', 'r', 'q', 'p']) {
		const word = last(words, key.toUpperCase());
		if (!word) continue;
		// Never silently reuse a previous value after an unresolved authored word.
		next[key] = Number.isFinite(word.value) ? word.value : undefined;
	}
	return next;
}
function createState(entry, match, words, state) {
	return updateState({ ...(state.cannedCycle || {}), id: entry.id, code: match.code,
		coordinateSystem: state.cannedCycle?.coordinateSystem || state.coordinateSystem,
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

function checkCycle(cycle, words, state, noun) {
	const warnings = [];
	if (words.some(word => ['X', 'Y', 'Z', 'R', 'F', 'Q', 'P'].includes(word.letter) && !Number.isFinite(word.value))) warnings.push('Cycle contains an unresolved axis, depth, retract, peck, dwell or feed word.');
	if (cycle.coordinateSystem !== state.coordinateSystem) warnings.push('Cancel and restart the cycle after changing work coordinates.');
	if (state.arcPlane !== 'xy' || state.distanceMode !== 'absolute') warnings.push(`${noun} expansion currently requires G17 and G90.`);
	if (words.some(word => ['L', 'K', 'U', 'V', 'W', 'C', 'H'].includes(word.letter))) warnings.push('Cycle repetition, parallel axes and rotary words are not supported.');
	const site = makeSite(state.position, words);
	if (![site.x, site.y, state.position.z, cycle.initialZ, cycle.r, cycle.z].every(Number.isFinite)) warnings.push(`${noun} needs known X/Y/Z, an initial plane, R and Z depth.`);
	if (cycle.z >= cycle.r) warnings.push(`${noun} expansion requires Z depth below R.`);
	return { warnings, site };
}

function expandDrillFamily(cycle, words, state, behaviour, options = {}) {
	const { warnings, site } = checkCycle(cycle, words, state, behaviour.noun);
	if (behaviour.peck && !(cycle.q > 0)) warnings.push('Peck drilling needs a positive Q (the depth of each peck).');
	if (behaviour.peck && cycle.q > 0 && (cycle.r - cycle.z) / cycle.q > MAX_PECKS) warnings.push(`This cycle would need more than ${MAX_PECKS} pecks; check Q.`);
	if (warnings.length) return { steps: [], warnings };
	const steps = [];
	// Position above the hole: retract to R first if below it.
	if (state.position.z < cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	if (site.x !== state.position.x || site.y !== state.position.y) steps.push({ motionCode: 0, end: { x: site.x, y: site.y } });
	if (Math.max(state.position.z, cycle.r) !== cycle.r) steps.push({ motionCode: 0, end: { z: cycle.r } });
	if (behaviour.peck === 'full') {
		// G83: each peck returns to R, then rapids back to just above the last bottom.
		const clearance = Number.isFinite(options.peckClearance) ? options.peckClearance : 1;
		for (let bottom = cycle.r; bottom > cycle.z;) {
			if (bottom !== cycle.r) steps.push({ motionCode: 0, end: { z: Math.min(cycle.r, bottom + clearance) } });
			bottom = Math.max(cycle.z, bottom - cycle.q);
			steps.push({ motionCode: 1, end: { z: bottom } });
			if (bottom > cycle.z) steps.push({ motionCode: 0, end: { z: cycle.r } });
		}
	} else if (behaviour.peck === 'chip') {
		// G73: each peck backs off a little to break the chip.
		const retract = Number.isFinite(options.chipBreakRetract) ? options.chipBreakRetract : 0.5;
		for (let bottom = cycle.r; bottom > cycle.z;) {
			bottom = Math.max(cycle.z, bottom - cycle.q);
			steps.push({ motionCode: 1, end: { z: bottom } });
			if (bottom > cycle.z) steps.push({ motionCode: 0, end: { z: Math.min(cycle.r, bottom + retract) } });
		}
	} else {
		steps.push({ motionCode: 1, end: { z: cycle.z } });
	}
	if (behaviour.dwell && cycle.p > 0) steps.push({ dwellSeconds: cycle.p / 1000 });
	const finalZ = cycle.retractMode === 'r' ? cycle.r : Math.max(cycle.initialZ, cycle.r);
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
			if (distanceMode === "incremental" && Number.isFinite(site[axis.key])) {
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
	const retractZ = cycle.retractMode === "r" && Number.isFinite(cycle.r)
		? cycle.r
		: Number.isFinite(cycle.initialZ) && Number.isFinite(cycle.r) ? Math.max(cycle.initialZ, cycle.r) : cycle.initialZ;

	state.position = Object.assign(site, {
		z: Number.isFinite(retractZ) ? retractZ : site.z
	});
}

function getCannedCycleTopZ(cycle, position) {
	if (Number.isFinite(cycle.r)) {
		return cycle.r;
	}

	return position.z;
}

module.exports = { last, createState, updateState, depthMarker, simulatedCycle, expandDrillFamily, SIMULATED_SUPPORT, makeSite, makeCycleSitePosition, applyCannedCyclePositionUpdate, getCannedCycleTopZ };
