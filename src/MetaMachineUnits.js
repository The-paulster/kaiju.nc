// Role: a machine's own numbers in the units of the program that runs on it. They are
// in the program's units, unless the machine page says otherwise for the rapid rates. A
// program in inches (G20) on a machine that was set up in millimetres gets them
// converted without being asked, where the numbers themselves show that. A program in
// millimetres, or one that doesn't say, always gets them as they are.

const MM_PER_INCH = 25.4;
// No machine moves this fast or this far in inches (127 m/min, 3.8 m): beyond it a number
// is in millimetres.
const MAX_INCH_RATE = 5000;
const MAX_INCH_LENGTH = 150;
// KAIJU's own canned-cycle distances are in millimetres.
const DEFAULT_PECK_CLEARANCE = 1;
const DEFAULT_CHIP_BREAK_RETRACT = 0.5;

// No control's smallest thread cut is this many inches: it's 0.001 in, or 0.025 mm.
const MAX_INCH_THREAD_CUT = 0.01;

const LINEAR_AXES = ["x", "y", "z"];
const AFTER_NUMBERS = ["afterX", "afterY", "afterZ", "afterU", "afterV", "afterW"];

const isMetricRate = rate => Number.isFinite(rate) && rate > MAX_INCH_RATE;

// Rapid rates entered in mm/min or in/min are converted to the program's units (G20 inch,
// G21 mm). "program" (the default) means they're already in the program's units per
// minute, unless that can't be. The axis rates are typed together, so one tells for all.
// Feeds need no conversion: F is always in the program's units. C rates are degrees.
function withProgramUnitRapidRates(options, state) {
	const { programUnits } = state;
	if (!programUnits) return options;
	const rates = options.rapidRates || {};
	const fixed = options.rapidRateUnits === "mm" || options.rapidRateUnits === "inch" ? options.rapidRateUnits : undefined;
	const getFactor = isMetric => {
		const units = fixed || (isMetric ? "mm" : programUnits);
		return units === programUnits ? 1 : units === "mm" ? 1 / MM_PER_INCH : MM_PER_INCH;
	};
	const baseFactor = getFactor(isMetricRate(options.rapidRate));
	const axisFactor = getFactor(LINEAR_AXES.some(axis => isMetricRate(rates[axis])));
	if (baseFactor === 1 && axisFactor === 1) return options;
	const scale = (rate, factor) => Number.isFinite(rate) ? rate * factor : rate;
	return {
		...options,
		rapidRate: scale(options.rapidRate, baseFactor),
		rapidRates: { ...rates, x: scale(rates.x, axisFactor), y: scale(rates.y, axisFactor), z: scale(rates.z, axisFactor) }
	};
}

// The machine with its lengths in the program's units: work offsets, shared shift,
// reference positions, rotary axis centres, the position after a code, tool change Z limits and the canned
// cycles' distances. The same machine unless something needed converting.
function withProgramUnitLengths(machine, programUnits) {
	if (programUnits !== "inch") return machine;
	const toInch = value => Number.isFinite(value) ? value / MM_PER_INCH : value;
	const isMetric = isMetricMachine(machine);
	const converted = {
		...machine,
		peckClearance: isMetric || (machine.peckClearance ?? DEFAULT_PECK_CLEARANCE) === DEFAULT_PECK_CLEARANCE ? toInch(machine.peckClearance ?? DEFAULT_PECK_CLEARANCE) : machine.peckClearance,
		chipBreakRetract: isMetric || (machine.chipBreakRetract ?? DEFAULT_CHIP_BREAK_RETRACT) === DEFAULT_CHIP_BREAK_RETRACT ? toInch(machine.chipBreakRetract ?? DEFAULT_CHIP_BREAK_RETRACT) : machine.chipBreakRetract,
		...(machine.threadSmallestCut >= MAX_INCH_THREAD_CUT ? { threadSmallestCut: toInch(machine.threadSmallestCut) } : {})
	};
	if (!isMetric) return converted;
	const convertPosition = position => position && { ...position, ...Object.fromEntries(LINEAR_AXES.filter(axis => Number.isFinite(position[axis])).map(axis => [axis, toInch(position[axis])])) };
	const convertPositions = positions => positions && Object.fromEntries(Object.entries(positions).map(([name, position]) => [name, convertPosition(position)]));
	for (const key of [...AFTER_NUMBERS, "toolChangeZ", "toolChangeMaxZ"]) if (Number.isFinite(machine[key])) converted[key] = toInch(machine[key]);
	return Object.assign(converted, {
		workOffsets: convertPositions(machine.workOffsets), referencePositions: convertPositions(machine.referencePositions),
		workReferenceShift: convertPosition(machine.workReferenceShift),
		...(machine.rotaryAxes ? { rotaryAxes: machine.rotaryAxes.map(axis => ({ ...axis, pivot: axis.pivot.map(toInch) })) } : {})
	});
}

// Rates and lengths both have to show it: a large machine can be 150 inches long.
function isMetricMachine(machine) {
	const rates = [machine.rapidRate, ...LINEAR_AXES.map(axis => machine.rapidRates?.[axis])];
	if (machine.rapidRateUnits === "inch" || machine.rapidRateUnits !== "mm" && !rates.some(isMetricRate)) return false;
	const positions = [...Object.values(machine.workOffsets || {}), ...Object.values(machine.referencePositions || {}), machine.workReferenceShift || {}];
	const lengths = [...(machine.rotaryAxes || []).flatMap(axis => axis.pivot), ...positions.flatMap(position => LINEAR_AXES.map(axis => position?.[axis])), ...[...AFTER_NUMBERS, "toolChangeZ", "toolChangeMaxZ"].map(key => machine[key])];
	return lengths.some(length => Number.isFinite(length) && Math.abs(length) > MAX_INCH_LENGTH);
}

module.exports = {
	MM_PER_INCH, MAX_INCH_RATE,
	withProgramUnitRapidRates, withProgramUnitLengths
};
