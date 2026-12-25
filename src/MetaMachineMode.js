// Role: own configured KAIJU machine profiles, per-document persistence, the
// machines packaged examples bring, and change notifications. Commands and
// status-bar presentation belong to the kaijuMachineMode feature.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const { getSettingDefault } = require("./MetaSettingDefaults");
const { isDeepStrictEqual } = require("util");
const {
	getGCodeDialectProfile,
	getGCodeDialectProfiles,
	compileMachineCodes,
	normalizeCodeNames,
	G_CODE_OPERATIONS,
	getCustomCyclesVersion
} = require("./MetaGCodeDialect");
const { withProgramUnitLengths } = require("./MetaMachineUnits");
const { normalizeRotaryAxes } = require("./MetaKinematics");
const { SCALING_UNITS } = require("./MetaMotionTransforms");
const { MACHINE_FILE_FORMAT, MACHINE_FILE_EXTENSION, getMachinePreset } = require("./MetaMachinePresets");
const { AFTER_DEFAULTS, normalizeAfterCode, getAfterCodeOptions, parseMachineCommandCodes, checkMachineCommandCodes, normalizeCommandLabels } = require("./MetaMachineCommands");
const { parseMacroRanges, formatMacroRanges, setSemicolonCommentReader, getWordRounding } = require("./MetaMacroEngine");
const { maskProtectedRanges } = require("./MetaTextRanges");
const { metaText } = require("./MetaText");

const MACHINE_MODE_PROFILES = {
	mill: {
		id: "mill",
		label: metaText("Mill"),
		statusLabel: metaText("Mill"),
		xAxisMode: "radius",
		defaultFeedMode: "perMinute",
		defaultGCodeDialectId: "fanucIso"
	},
	latheRadius: {
		id: "latheRadius",
		label: metaText("Lathe (Radius)"),
		statusLabel: "Lathe - Radius",
		xAxisMode: "radius",
		defaultFeedMode: "perRev",
		defaultGCodeDialectId: "dmgMori"
	},
	latheDiameter: {
		id: "latheDiameter",
		label: metaText("Lathe (Diameter)"),
		statusLabel: "Lathe - Diameter",
		xAxisMode: "diameter",
		defaultFeedMode: "perRev",
		defaultGCodeDialectId: "dmgMori"
	}
};

const MACHINE_MODE_STORAGE_KEY = "kaijuMachineMode.profilesByDocument";
const DEFAULT_G_CODE_DIALECT_ID = getSettingDefault("kaijuNC.gCodeDialect.defaultProfile");
const GENERIC_MACHINE_PROFILE = Object.freeze({
	id: "generic", label: metaText("Generic Machine"), description: metaText("General-purpose machine with automatic Mill/Lathe detection."),
	machineMode: "auto", gCodeDialectId: "fanucIso", rapidRate: 10000,
	toolChangeSeconds: 4, extraStationSeconds: 0.5,
	cAxisCoordinates: "wrapped", cAxisResetOnDisable: true,
	requiresSemicolons: false, requiresPercentDelimiters: false, customTimes: Object.freeze({}),
	turretStationCount: 0, turretIndexing: "shortest",
	rapidRates: Object.freeze({ x: null, y: null, z: null, c: null }),
	workOffsets: Object.freeze({}),
	workReferenceShift: Object.freeze({ x: 0, y: 0, z: 0 }),
	// Where G30 P2, P3 and P4 end, in machine coordinates. A missing axis isn't set.
	referencePositions: Object.freeze({}),
	cAxisTravel: "direct", rotaryFeedRule: "degrees", rotaryFeedScale: 1,
	maxSpindleRpm: 0, cssSurfaceSpeedUnit: "program",
	// Canned-cycle machine parameters (FANUC-style defaults, program units):
	// G83 clearance above the previous peck, G73 chip-break retract, how far a thread pulls
	// out at its end, in leads (FANUC parameter 5130, Haas Setting 95), and the least a
	// threading pass cuts when the program doesn't say (FANUC 5140, Haas Setting 99).
	peckClearance: 1, chipBreakRetract: 0.5, threadPullOut: 1, threadSmallestCut: 0,
	toolChangeZ: null, toolChangeMaxZ: null, toolChangeZFrame: "work",
	maxCuttingFeed: null, cuttingFeedUnits: "mm", spindleWarningRpm: null,
	requireCssLimit: false, warnMillSpindleStopped: false, warnLatheSpindleStopped: false, warnLiveToolStopped: false,
	// The macros a program can use, such as "1-33, 100-199, 1001-"; empty is not checked.
	usableMacros: "",
	// M98 P31000 without an L: program O31000, or (FANUC, B-64484EN/03 p. 274) O1000 three times. And
	// whether M97 P calls an N number in the same program (Haas).
	subprogramNumbers: "program", m97LocalCall: false,
	// Searched for a called program that isn't in the program's own folder.
	subprogramFolder: "",
	// What Sense calls the machine's codes, by operation.
	codeNames: Object.freeze({}),
	// Listed G- and M-codes that aren't moves, such as "G325, M25", and where
	// the turret is after one of them (see MetaMachineCommands).
	// Each listed code's optional name and group, such as { M80: { name: "Open door", group: "Door" } }.
	nonMotionCodes: "", nonMotionCodeLabels: Object.freeze({}), ...AFTER_DEFAULTS,
	// What ";" means mid-line: the end of a block (FANUC, Haas) or the start
	// of a comment (LinuxCNC, Mach).
	semicolonMode: "endOfBlock", emptyMacros: "empty",
	// FANUC NAT (parameter 6004 bit 0): ASIN gives -90..90 and two-argument ATAN
	// -180..180, not the default 270..90 and 0..360.
	signedAngles: false,
	// ROUND in a word, such as X[ROUND[#1]]: to the smallest input step (FANUC, Haas) or
	// a "wholeNumber" (Mitsubishi, LinuxCNC). A G53 without its own G0 or G1: a rapid
	// (FANUC), or "modal", at the one that is on (Mitsubishi, LinuxCNC).
	roundInWords: "inputStep", g53Motion: "rapid",
	// The unit of the rapid rates: the program's own units per minute (as
	// before), or fixed mm/min or in/min converted for G20/G21 programs.
	rapidRateUnits: "program",
	// How a multi-axis G00 travels: "straight" (axes arrive together) or
	// "independent" (each axis at its own rapid rate, bending as axes arrive).
	rapidPath: "straight",
	// What a whole-number P, I, J or K of G51 counts: steps of 0.00001 or 0.001 (FANUC
	// parameters), or the factor itself (Haas). "unset" reads 0.00001 and says so.
	scalingSteps: "unset",
	// A mill's A, B and C (see MetaKinematics.normalizeRotaryAxes); empty isn't known.
	rotaryAxes: Object.freeze([]),
	startupFeedMode: "machine", startupPlane: "xy", startupDistanceMode: "absolute", startupSpindleMode: "fixed"
});
// Generic with a fixed type, for programs automatic detection reads wrongly.
const GENERIC_MILL_PROFILE = Object.freeze({ ...GENERIC_MACHINE_PROFILE, id: "genericMill", label: metaText("Generic Mill"),
	description: metaText("General-purpose machine that reads every program as a mill."), machineMode: "mill" });
const GENERIC_LATHE_PROFILE = Object.freeze({ ...GENERIC_MACHINE_PROFILE, id: "genericLathe", label: metaText("Generic Lathe"),
	description: metaText("General-purpose machine that reads every program as a diameter-mode lathe."), machineMode: "latheDiameter" });
const BUILT_IN_MACHINE_PROFILES = Object.freeze([GENERIC_MACHINE_PROFILE, GENERIC_MILL_PROFILE, GENERIC_LATHE_PROFILE]);
const BUILT_IN_MACHINE_IDS = Object.freeze(BUILT_IN_MACHINE_PROFILES.map(profile => profile.id));
// Built-in machines are read-only, can't be deleted, exported or replaced.
function isBuiltInMachineId(id) { return BUILT_IN_MACHINE_IDS.includes(id); }
const machineModeChangeEmitter = new vscode.EventEmitter();
const workOffsetChangeEmitter = new vscode.EventEmitter();
const inferredMachineModes = new WeakMap();
const programUnits = new WeakMap();
let machineModeContext;

function initializeMachineMode(context) {
	machineModeContext = context;
}

function normalizeMachineProfiles(value, { validateGCodeProfiles = true } = {}) {
	if (!Array.isArray(value)) throw new Error(metaText("Machine profiles must be a list."));
	const ids = new Set(BUILT_IN_MACHINE_IDS);
	const dialectIds = new Set(getGCodeDialectProfiles().map(profile => profile.id));
	return value.map(raw => nameMachineInErrors(raw, () => {
		if (!raw || typeof raw !== "object") throw new Error(metaText("Invalid machine profile."));
		const id = typeof raw.id === "string" ? raw.id.trim() : "";
		const label = typeof raw.label === "string" ? raw.label.trim() : "";
		if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || ids.has(id)) throw new Error(metaText("Machine profile IDs must be unique; {0} are reserved.", BUILT_IN_MACHINE_IDS.join(", ")));
		if (!label || label.length > 80) throw new Error(metaText("Enter a machine profile name of up to 80 characters."));
		ids.add(id);
		if (!["auto", ...Object.keys(MACHINE_MODE_PROFILES)].includes(raw.machineMode)) throw new Error("Select a valid machine type.");
		if (typeof raw.gCodeDialectId !== "string" || !raw.gCodeDialectId.trim() || (validateGCodeProfiles && !dialectIds.has(raw.gCodeDialectId))) throw new Error(metaText("The codes {0} uses are unavailable. Choose its built-in codes on the machine page.", label));
		if (!["wrapped", "continuous"].includes(raw.cAxisCoordinates)) throw new Error("Select a valid C-axis coordinate behavior.");
		if (typeof raw.cAxisResetOnDisable !== "boolean") throw new Error("C-axis reset must be enabled or disabled.");
		if (raw.requiresSemicolons !== undefined && typeof raw.requiresSemicolons !== "boolean") throw new Error("Requires semicolons must be enabled or disabled.");
		if (raw.requiresPercentDelimiters !== undefined && typeof raw.requiresPercentDelimiters !== "boolean") throw new Error("Requires % delimiters must be enabled or disabled.");
		if (raw.m97LocalCall !== undefined && typeof raw.m97LocalCall !== "boolean") throw new Error("M97 calls must be enabled or disabled.");
		if (raw.signedAngles !== undefined && typeof raw.signedAngles !== "boolean") throw new Error("Signed angles must be enabled or disabled.");
		const customTimes = {};
		if (raw.customTimes !== undefined && (!raw.customTimes || typeof raw.customTimes !== "object" || Array.isArray(raw.customTimes))) throw new Error("Custom timings must map M codes to seconds.");
		for (const [code, seconds] of Object.entries(raw.customTimes || {})) {
			const match = /^M0*(\d+)$/i.exec(code.trim());
			if (!match || !Number.isSafeInteger(Number(match[1])) || typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) throw new Error(metaText("Each custom timing needs an M code and non-negative seconds."));
			const normalizedCode = `M${Number(match[1])}`;
			if (Object.prototype.hasOwnProperty.call(customTimes, normalizedCode)) throw new Error(metaText("Duplicate custom timing for {0}.", normalizedCode));
			customTimes[normalizedCode] = seconds;
		}
		const profile = { id, label, description: String(raw.description || "").slice(0, 240),
			machineMode: raw.machineMode, gCodeDialectId: raw.gCodeDialectId,
			cAxisCoordinates: raw.cAxisCoordinates, cAxisResetOnDisable: raw.cAxisResetOnDisable,
			requiresSemicolons: raw.requiresSemicolons === true, requiresPercentDelimiters: raw.requiresPercentDelimiters === true, m97LocalCall: raw.m97LocalCall === true, signedAngles: raw.signedAngles === true, customTimes };
		// A missing built-in set is reported above on save, and as "machine
		// unavailable" when read: its codes are never guessed.
		if (raw.bindings !== undefined && raw.bindings !== null) {
			if (dialectIds.has(raw.gCodeDialectId)) {
				const codes = compileMachineCodes(raw.gCodeDialectId, raw.bindings, label);
				if (codes) profile.bindings = codes.overrides;
			} else profile.bindings = raw.bindings;
		}
		profile.codeNames = normalizeCodeNames(raw.codeNames);
		for (const key of ["rapidRate", "toolChangeSeconds", "extraStationSeconds"]) {
			if (typeof raw[key] !== "number" || !Number.isFinite(raw[key]) || raw[key] < 0) throw new Error(`${key} must be a non-negative number.`);
			profile[key] = raw[key];
		}
		const choices = {
			turretIndexing: ["shortest", "increasing", "decreasing"], cAxisTravel: ["direct", "shortest", "positive", "negative"],
			rotaryFeedRule: ["degrees", "scaledDegrees", "physical", "linearOnly"], cssSurfaceSpeedUnit: ["program", "mPerMin", "sfm"],
			startupFeedMode: ["machine", "perMinute", "perRev"], startupPlane: ["xy", "xz", "yz"],
			startupDistanceMode: ["absolute", "incremental"], startupSpindleMode: ["fixed", "css"],
			toolChangeZFrame: ["work", "G54", "G55", "G56", "G57", "G58", "G59", "machine"], cuttingFeedUnits: ["mm", "inch"],
			semicolonMode: ["endOfBlock", "comment"], emptyMacros: ["empty", "zero"], roundInWords: ["inputStep", "wholeNumber"], g53Motion: ["rapid", "modal"], subprogramNumbers: ["program", "repeatsFirst"], rapidRateUnits: ["program", "mm", "inch"], rapidPath: ["straight", "independent"], scalingSteps: ["unset", ...SCALING_UNITS]
		};
		for (const [key, values] of Object.entries(choices)) {
			profile[key] = raw[key] === undefined ? GENERIC_MACHINE_PROFILE[key] : raw[key];
			if (!values.includes(profile[key])) throw new Error(`Select a valid ${key}.`);
		}
		for (const key of ["turretStationCount", "maxSpindleRpm", "rotaryFeedScale", "peckClearance", "chipBreakRetract", "threadPullOut", "threadSmallestCut"]) {
			profile[key] = raw[key] === undefined ? GENERIC_MACHINE_PROFILE[key] : raw[key];
			if (typeof profile[key] !== "number" || !Number.isFinite(profile[key]) || profile[key] < 0) throw new Error(`${key} must be a non-negative number.`);
		}
		for (const key of ["toolChangeZ", "toolChangeMaxZ"]) {
			profile[key] = raw[key] ?? null;
			if (profile[key] !== null && !Number.isFinite(profile[key])) throw new Error(metaText("Tool change Z must be a number or blank."));
		}
		if (profile.toolChangeZ !== null && profile.toolChangeMaxZ !== null && profile.toolChangeZ > profile.toolChangeMaxZ) {
			throw new Error(metaText("Minimum tool change Z must be at or below maximum tool change Z."));
		}
		for (const [key, label] of [["maxCuttingFeed", metaText("Maximum cutting feed")], ["spindleWarningRpm", metaText("Spindle warning RPM")]]) {
			profile[key] = raw[key] ?? null;
			if (profile[key] !== null && (!Number.isFinite(profile[key]) || profile[key] <= 0)) throw new Error(metaText("{0} must be positive or blank.", label));
		}
		for (const key of ["requireCssLimit", "warnMillSpindleStopped", "warnLatheSpindleStopped", "warnLiveToolStopped"]) {
			if (raw[key] !== undefined && typeof raw[key] !== "boolean") throw new Error("Safety switches must be on or off.");
			profile[key] = raw[key] ?? false;
		}
		if (typeof raw.usableMacros === "string" && raw.usableMacros.length > 1000) throw new Error(metaText("Usable macros can be at most 1000 characters."));
		profile.usableMacros = formatMacroRanges(parseMacroRanges(raw.usableMacros, { strict: true }));
		if (!Number.isSafeInteger(profile.turretStationCount)) throw new Error(metaText("Turret station count must be a whole number."));
		if (profile.rotaryFeedRule === "scaledDegrees" && profile.rotaryFeedScale <= 0) throw new Error(metaText("Angular feed scale must be greater than zero."));
		if (raw.rapidRates !== undefined && (!raw.rapidRates || typeof raw.rapidRates !== "object" || Array.isArray(raw.rapidRates))) throw new Error("Rapid rates must contain axis rates.");
		profile.rapidRates = {};
		profile.rotaryAxes = normalizeRotaryAxes(raw.rotaryAxes);
		if (raw.scaling && typeof raw.scaling === "object" && !Array.isArray(raw.scaling)) profile.scaling = raw.scaling;
		if (raw.tiltedPlane && typeof raw.tiltedPlane === "object" && !Array.isArray(raw.tiltedPlane)) profile.tiltedPlane = raw.tiltedPlane;
		profile.workOffsets = normalizeMachineWorkOffsets(raw.workOffsets);
		profile.workReferenceShift = normalizeWorkReferenceShift(raw.workReferenceShift);
		profile.referencePositions = normalizeReferencePositions(raw.referencePositions);
		for (const axis of ["x", "y", "z", "c"]) {
			const rate = raw.rapidRates && raw.rapidRates[axis];
			profile.rapidRates[axis] = rate === undefined || rate === null ? null : rate;
			if (rate !== undefined && rate !== null && (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0)) throw new Error(metaText("{0} rapid rate must be a non-negative number or blank.", axis.toUpperCase()));
		}
		Object.assign(profile, normalizeMachineIdentity(raw, label));
		if (raw.subprogramFolder !== undefined && typeof raw.subprogramFolder !== "string") throw new Error("The subprogram folder must be a folder path or blank.");
		profile.subprogramFolder = (raw.subprogramFolder || "").trim().slice(0, 500);
		// Read as stored when it's invalid, so the machine can be opened and
		// repaired; it is reported as unavailable (see getNonMotionCodesError).
		profile.nonMotionCodes = raw.nonMotionCodes ?? GENERIC_MACHINE_PROFILE.nonMotionCodes;
		for (const key of Object.keys(AFTER_DEFAULTS)) profile[key] = raw[key] ?? AFTER_DEFAULTS[key];
		const codesError = getNonMotionCodesError(profile);
		if (!codesError) Object.assign(profile, normalizeAfterCode(profile));
		if (!codesError) profile.nonMotionCodes = parseMachineCommandCodes(profile.nonMotionCodes).join(", ");
		else if (validateGCodeProfiles) throw new Error(codesError);
		try {
			profile.nonMotionCodeLabels = normalizeCommandLabels(raw.nonMotionCodeLabels,
				codesError ? safeMachineCommandCodes(profile.nonMotionCodes) : profile.nonMotionCodes.split(", ").filter(Boolean));
		} catch (error) { throw new Error(`${label}: ${error.message}`); }
		return profile;
	}));
}

// Several machines are read and saved together, so an error says whose it is.
function nameMachineInErrors(raw, read) {
	try {
		return read();
	} catch (error) {
		const label = typeof raw?.label === "string" ? raw.label.trim().slice(0, 80) : "";
		if (!label || error.message.startsWith(`${label}: `) || error.message.startsWith(`The codes ${label} `)) throw error;
		throw new Error(`${label}: ${error.message}`);
	}
}

// The codes that can be read from a list that is invalid as a whole, so a
// stored name isn't lost while the list is being repaired.
function safeMachineCommandCodes(list) {
	if (typeof list !== "string") return [];
	return list.split(/[\s,;]+/).flatMap(text => { try { return parseMachineCommandCodes(text); } catch { return []; } });
}

// Why a machine's nonMotionCodes list or after-code position can't be used, naming the machine.
function getNonMotionCodesError(machine, gCodeProfile = getMachineCodes(machine), machineMode = machine.machineMode) {
	try {
		checkMachineCommandCodes(machine.nonMotionCodes, { gCodeProfile: gCodeProfile.unavailable ? undefined : gCodeProfile, machineMode });
		normalizeAfterCode(machine);
		return undefined;
	} catch (error) {
		return `${machine.label}: ${error.message}`;
	}
}

// Optional identity shown in the bottom bar, picker and shared files.
const MACHINE_IDENTITY_TEXT = Object.freeze({ shortName: 24, control: 80, source: 300 });

function normalizeMachineIdentity(raw, label) {
	const identity = {};
	for (const [key, limit] of Object.entries(MACHINE_IDENTITY_TEXT)) {
		if (raw[key] === undefined || raw[key] === null) continue;
		if (typeof raw[key] !== "string") throw new Error(`${label}: ${key} must be text.`);
		const text = raw[key].trim();
		if (text.length > limit) throw new Error(`${label}: ${key} must be at most ${limit} characters.`);
		if (text) identity[key] = text;
	}
	if (raw.checked !== undefined && raw.checked !== null) {
		if (typeof raw.checked !== "object" || typeof raw.checked.onMachine !== "boolean") throw new Error(`${label}: "checked" needs onMachine true or false.`);
		identity.checked = { onMachine: raw.checked.onMachine };
		if (typeof raw.checked.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.checked.date)) identity.checked.date = raw.checked.date;
	}
	if (raw.basedOn !== undefined && raw.basedOn !== null) {
		if (typeof raw.basedOn !== "object" || typeof raw.basedOn.preset !== "string" || !Number.isSafeInteger(raw.basedOn.version)) throw new Error(`${label}: "basedOn" needs a preset ID and version.`);
		identity.basedOn = { preset: raw.basedOn.preset, version: raw.basedOn.version };
	}
	if (raw.revision !== undefined && raw.revision !== null) {
		if (!Number.isSafeInteger(raw.revision) || raw.revision < 1) throw new Error(`${label}: revision must be a whole number from 1.`);
		identity.revision = raw.revision;
	}
	return identity;
}

// Generic Machine takes its type and its codes from the Settings made for it.
function getBuiltInMachineProfiles(document) {
	const configured = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document && document.uri).get("machineMode", "auto");
	const machineMode = Object.hasOwn(MACHINE_MODE_PROFILES, configured) ? configured : "auto";
	return BUILT_IN_MACHINE_PROFILES.map(profile => profile.id === "generic"
		? { ...profile, machineMode, gCodeDialectId: getConfiguredGCodeDialectId(document, getMachineModeProfile(machineMode)) }
		: { ...profile });
}

function getMachineProfiles(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	// Keep machines editable if their controller profile has since been removed.
	return [...getBuiltInMachineProfiles(document), ...normalizeMachineProfiles(config.get("customProfiles", getSettingDefault("kaijuNC.machineProfiles.customProfiles")), { validateGCodeProfiles: false })];
}

// Resolve independently so a malformed, unrelated entry cannot replace a valid
// selected machine. Saving validates every new or changed machine.
function getMachineProfileState(document) {
	const raw = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri).get("customProfiles", []);
	const profiles = getBuiltInMachineProfiles(document), errors = new Map();
	if (!Array.isArray(raw)) return { profiles, errors, error: metaText("Machine profiles must be a list.") };
	const counts = new Map();
	for (const item of raw) counts.set(item?.id, (counts.get(item?.id) || 0) + 1);
	for (const item of raw) {
		try {
			if (counts.get(item?.id) > 1) throw new Error(metaText("Machine profile ID is duplicated."));
			profiles.push(...normalizeMachineProfiles([item], { validateGCodeProfiles: false }));
		} catch (error) { errors.set(item?.id, error.message); }
	}
	return { profiles, errors };
}

function normalizeMachineWorkOffsets(value = {}) {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Work offsets must contain coordinate frames.");
	const offsets = {};
	for (const [code, raw] of Object.entries(value)) {
		if (!/^G5[3-9]$/.test(code) || !raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Work offsets support G53 through G59.");
		const offset = {};
		for (const axis of ["x", "y", "z", "c"]) {
			const number = raw[axis] === undefined ? 0 : raw[axis];
			if (typeof number !== "number" || !Number.isFinite(number)) throw new Error(metaText("{0} {1} offset must be a finite number.", code, axis.toUpperCase()));
			offset[axis] = number;
		}
		// Preserve existing Vision origin visibility and notes in program overrides.
		if (typeof raw.showZeroLines === "boolean") offset.showZeroLines = raw.showZeroLines;
		if (typeof raw.note === "string") offset.note = raw.note;
		offsets[code] = offset;
	}
	return offsets;
}

function normalizeWorkReferenceShift(value = {}) {
	if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(axis => !["x", "y", "z"].includes(axis))) {
		throw new Error("Shared work reference shift accepts only X, Y, and Z.");
	}
	return Object.fromEntries(["x", "y", "z"].map(axis => {
		const shift = value[axis] === undefined ? 0 : value[axis];
		if (!Number.isFinite(shift)) throw new Error(metaText("Shared work reference shift {0} must be a finite number.", axis.toUpperCase()));
		return [axis, shift];
	}));
}

// The machine's 2nd to 4th reference positions: { 2: { z: -10 } }. Blank axes are dropped.
function normalizeReferencePositions(value) {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(number => !["2", "3", "4"].includes(number))) {
		throw new Error("Reference positions are 2, 3 and 4.");
	}
	const positions = {};
	for (const [number, raw] of Object.entries(value)) {
		if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).some(axis => !["x", "y", "z"].includes(axis))) {
			throw new Error(`Reference position ${number} accepts only X, Y, and Z.`);
		}
		const position = {};
		for (const [axis, coordinate] of Object.entries(raw)) {
			if (coordinate === null || coordinate === undefined) continue;
			if (!Number.isFinite(coordinate)) throw new Error(metaText("Reference position {0} {1} must be a number or blank.", number, axis.toUpperCase()));
			position[axis] = coordinate;
		}
		if (Object.keys(position).length) positions[number] = position;
	}
	return positions;
}

function getDocumentWorkOffsets(document) {
	if (!document || !machineModeContext) return undefined;
	const key = getMachineModeDocumentKey(document);
	const shared = machineModeContext.workspaceState.get("kaijuMachineMode.workOffsetsByDocument", {});
	const legacy = machineModeContext.workspaceState.get("kaijuVision.workOffsetsByDocument", {});
	return Object.prototype.hasOwnProperty.call(shared, key) ? shared[key] : legacy[key];
}

async function saveDocumentWorkOffsets(document, offsets) {
	if (!document || !machineModeContext) return;
	const key = getMachineModeDocumentKey(document);
	const shared = { ...machineModeContext.workspaceState.get("kaijuMachineMode.workOffsetsByDocument", {}) };
	if (offsets === undefined) delete shared[key];
	else shared[key] = normalizeMachineWorkOffsets(offsets);
	await machineModeContext.workspaceState.update("kaijuMachineMode.workOffsetsByDocument", shared);
	const legacy = { ...machineModeContext.workspaceState.get("kaijuVision.workOffsetsByDocument", {}) };
	if (Object.prototype.hasOwnProperty.call(legacy, key)) {
		delete legacy[key];
		await machineModeContext.workspaceState.update("kaijuVision.workOffsetsByDocument", legacy);
	}
	workOffsetChangeEmitter.fire(document);
}

// VS Code gives the next untitled program the same name, so nothing saved for one outlives it.
async function forgetUntitledDocument(document) {
	if (document.uri.scheme !== "untitled" || !machineModeContext) return;
	if (getDocumentWorkOffsets(document) !== undefined) await saveDocumentWorkOffsets(document, undefined);
	const allProfiles = getStoredMachineModes();
	const documentKey = getMachineModeDocumentKey(document);
	if (!Object.prototype.hasOwnProperty.call(allProfiles, documentKey)) return;
	delete allProfiles[documentKey];
	await machineModeContext.workspaceState.update(MACHINE_MODE_STORAGE_KEY, allProfiles);
}

function getDefaultMachineProfileId(document) {
	return vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri).get("defaultProfile", "generic");
}

function machineProfileConfigurationTarget(config, key) {
	const inspected = typeof config.inspect === "function" && config.inspect(key);
	if (inspected && inspected.workspaceFolderValue !== undefined) return vscode.ConfigurationTarget.WorkspaceFolder;
	if (inspected && inspected.workspaceValue !== undefined) return vscode.ConfigurationTarget.Workspace;
	return vscode.ConfigurationTarget.Global;
}

// Machines are saved as one list. One whose codes are unavailable or invalid must not stop
// the others being saved: untouched, it's kept exactly as stored. New or changed
// machines must be valid.
function keepUntouchedUnavailableMachines(profiles, stored) {
	const dialectIds = new Set(getGCodeDialectProfiles().map(profile => profile.id));
	return normalizeMachineProfiles(profiles, { validateGCodeProfiles: false }).map(profile => {
		if (dialectIds.has(profile.gCodeDialectId) && !getNonMotionCodesError(profile)) return profile;
		const before = (Array.isArray(stored) ? stored : []).find(item => item && typeof item.id === "string" && item.id.trim() === profile.id);
		if (before) {
			const [unchanged] = normalizeMachineProfiles([before], { validateGCodeProfiles: false });
			if (isDeepStrictEqual(unchanged, profile)) return before;
		}
		return normalizeMachineProfiles([profile])[0];
	});
}

async function saveMachineProfiles(document, profiles) {
	const config = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	const next = keepUntouchedUnavailableMachines(profiles, config.get("customProfiles", getSettingDefault("kaijuNC.machineProfiles.customProfiles")));
	await config.update("customProfiles", next, machineProfileConfigurationTarget(config, "customProfiles"));
	const effectiveConfig = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	const readBack = value => JSON.stringify(normalizeMachineProfiles(value, { validateGCodeProfiles: false }));
	if (readBack(effectiveConfig.get("customProfiles", getSettingDefault("kaijuNC.machineProfiles.customProfiles"))) !== readBack(next)) throw new Error(metaText("Saved machine profiles are overridden by another Settings layer. Review Workspace and language-specific Settings."));
	notifyMachineProfilesChanged();
}

async function setDefaultMachineProfile(document, profileId) {
	const state = getMachineProfileState(document);
	if (!state.profiles.some(profile => profile.id === profileId)) throw new Error(state.errors.get(profileId) || metaText("Machine profile is unavailable."));
	const config = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	// A machine saved in a workspace doesn't exist in other folders, so it's current only
	// there. ConfigurationTarget rises from User to Workspace to Workspace Folder.
	const target = Math.max(machineProfileConfigurationTarget(config, "defaultProfile"),
		isBuiltInMachineId(profileId) ? vscode.ConfigurationTarget.Global : machineProfileConfigurationTarget(config, "customProfiles"));
	await config.update("defaultProfile", profileId, target);
	notifyMachineProfilesChanged();
}

async function setMachineProfile(document, profileId) {
	if (!document || !machineModeContext) throw new Error(metaText("Open a G-code document before selecting a machine profile."));
	const selected = getMachineProfiles(document).find(profile => profile.id === profileId);
	if (!selected) throw new Error(metaText("Machine profile is unavailable."));
	const allProfiles = getStoredMachineModes();
	// Selecting a machine also selects its G-code profile; old mode overrides are cleared.
	allProfiles[getMachineModeDocumentKey(document)] = { machineProfileId: selected.id };
	await machineModeContext.workspaceState.update(MACHINE_MODE_STORAGE_KEY, allProfiles);
	machineModeChangeEmitter.fire(document);
	return selected;
}

// One current machine for every program. Choosing it also clears per-file
// machine choices (kept once as a backup), so it really applies everywhere.
const PER_FILE_BACKUP_KEY = "kaijuMachineMode.profilesByDocument.backup";
const CURRENT_MACHINE_MIGRATION_KEY = "kaijuMachineMode.currentMachineMigration";

function getCurrentMachineId(document) {
	return getDefaultMachineProfileId(document);
}

async function setCurrentMachine(document, profileId) {
	await setDefaultMachineProfile(document, profileId);
	await clearPerFileMachineSelections();
	notifyMachineProfilesChanged();
	return getMachineProfileState(document).profiles.find(profile => profile.id === profileId);
}

async function clearPerFileMachineSelections() {
	if (!machineModeContext || !machineModeContext.workspaceState) return 0;
	const stored = machineModeContext.workspaceState.get(MACHINE_MODE_STORAGE_KEY, {}) || {};
	const count = Object.keys(stored).length;
	if (!count) return 0;
	if (!machineModeContext.workspaceState.get(PER_FILE_BACKUP_KEY)) {
		await machineModeContext.workspaceState.update(PER_FILE_BACKUP_KEY, stored);
	}
	await machineModeContext.workspaceState.update(MACHINE_MODE_STORAGE_KEY, {});
	return count;
}

// First start of the current-machine version: if no machine was chosen but
// programs had per-file machines, the most used one becomes current. Per-file
// choices are then cleared. Returns what happened, for a one-time notice.
async function migrateToCurrentMachine(document) {
	if (!machineModeContext || !machineModeContext.workspaceState) return undefined;
	if (machineModeContext.workspaceState.get(CURRENT_MACHINE_MIGRATION_KEY)) return undefined;
	await machineModeContext.workspaceState.update(CURRENT_MACHINE_MIGRATION_KEY, 1);
	const entries = Object.values(getStoredMachineModes());
	if (!entries.length) return undefined;
	let chosen;
	const config = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	if (getConfiguredValue(config, "defaultProfile", undefined) === undefined) {
		const counts = new Map();
		for (const entry of entries) {
			if (entry && entry.machineProfileId && !isBuiltInMachineId(entry.machineProfileId)) counts.set(entry.machineProfileId, (counts.get(entry.machineProfileId) || 0) + 1);
		}
		const [mostUsed] = [...counts].sort((left, right) => right[1] - left[1])[0] || [];
		chosen = mostUsed && getMachineProfileState(document).profiles.find(profile => profile.id === mostUsed);
		if (chosen) await setDefaultMachineProfile(document, mostUsed);
	}
	const cleared = await clearPerFileMachineSelections();
	notifyMachineProfilesChanged();
	return { cleared, chosen };
}

// ---- Machine files: presets, export, import ----------------------------------
// One self-contained format (kaiju-machine/1) for presets, exports, shop files
// and pasted text: { format, machine, preset? }. A machine carries its own
// codes, as differences from a built-in set, in machine.bindings.

function makeMachineId(label, existingIds) {
	const base = String(label || "machine").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "machine";
	let id = base;
	for (let index = 2; existingIds.has(id) || isBuiltInMachineId(id); index++) id = `${base}-${index}`;
	return id;
}

function makeMachineFromPreset(presetId, { label, existingIds = new Set() } = {}) {
	const preset = getMachinePreset(presetId);
	if (!preset) throw new Error(`Machine preset "${presetId}" isn't available.`);
	const name = String(label || preset.machine.label).trim();
	const id = makeMachineId(name, existingIds);
	const machine = {
		...GENERIC_MACHINE_PROFILE,
		...preset.machine,
		id,
		label: name,
		basedOn: { preset: preset.preset.id, version: preset.preset.version },
		revision: 1
	};
	delete machine.checked;
	// A name the user typed is the name they expect in the bottom bar, so the
	// preset's own short name only stays when the preset's name is kept.
	if (name !== preset.machine.label) delete machine.shortName;
	return { machine, preset };
}

// Plain data for a file or the clipboard. Never adds personal details.
function makeMachineFile(machineProfile, { includeOffsets = true } = {}) {
	const machine = { ...machineProfile };
	// Machine files hold no file paths; see parseMachineFile.
	delete machine.subprogramFolder;
	if (!includeOffsets) {
		delete machine.workOffsets;
		delete machine.workReferenceShift;
	}
	return { format: MACHINE_FILE_FORMAT, machine };
}

const MACHINE_FILE_MAX_BYTES = 1024 * 1024;
const OFFSET_FIELDS = ["workOffsets", "workReferenceShift"];

// Validates a machine file (text or object). Returns { machine, preset, warnings,
// missingOffsets } or throws an Error with a plain-language reason. missingOffsets
// names the offset fields left out of the file, which read as zero.
function parseMachineFile(input) {
	let data = input;
	if (typeof input === "string") {
		if (input.length > MACHINE_FILE_MAX_BYTES) throw new Error(metaText("This file is too large to be a KAIJU machine."));
		// Some editors and PowerShell start a UTF-8 file with a byte order mark.
		try { data = JSON.parse(input.replace(/^\uFEFF/, "")); } catch { throw new Error(metaText("This isn't a KAIJU machine file: it isn't valid JSON.")); }
	}
	if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(metaText("This isn't a KAIJU machine file."));
	const version = /^kaiju-machine\/(\d+)$/.exec(String(data.format || ""));
	if (!version) throw new Error(metaText("This isn't a KAIJU machine file: it has no kaiju-machine format line."));
	if (Number(version[1]) > 1) throw new Error(metaText("This machine was saved by a newer KAIJU. Update KAIJU to import it."));
	if (!data.machine || typeof data.machine !== "object") throw new Error(metaText("This machine file has no machine in it."));
	if (data.gCodeProfile) throw new Error(metaText("This machine file keeps its codes outside the machine, from a KAIJU preview. Export the machine again."));
	const warnings = [];
	const known = new Set(["format", "machine", "preset"]);
	const unknown = Object.keys(data).filter(key => !known.has(key));
	if (unknown.length) warnings.push(metaText("Ignored unknown fields: {0}.", unknown.join(", ")));
	// A folder belongs to one computer, so one in a file isn't used.
	const raw = { ...GENERIC_MACHINE_PROFILE, ...data.machine, subprogramFolder: "" };
	raw.id = typeof raw.id === "string" && raw.id.trim() && !isBuiltInMachineId(raw.id.trim()) ? raw.id.trim() : makeMachineId(raw.label, new Set());
	if (!getGCodeDialectProfiles().some(profile => profile.id === raw.gCodeDialectId)) {
		warnings.push(metaText("It uses G-code profile \"{0}\", which isn't installed here, so it will use FANUC / ISO.", raw.gCodeDialectId));
		raw.gCodeDialectId = "fanucIso";
		delete raw.bindings;
	}
	const [machine] = normalizeMachineProfiles([raw], { validateGCodeProfiles: false });
	const codesError = getNonMotionCodesError(machine);
	if (codesError) throw new Error(codesError);
	return { machine, preset: data.preset, warnings, missingOffsets: OFFSET_FIELDS.filter(key => data.machine[key] === undefined) };
}

// Adds a machine, with its own codes, to the user's machines.
// replaceId updates that machine in place instead (same identity, newer file),
// keeping its subprogram folder and any offsets the file leaves out.
async function saveMachineFromFile(document, parsed, { replaceId } = {}) {
	const scope = document && document.uri;
	const machineConfig = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", scope);
	const existingMachines = machineConfig.get("customProfiles", getSettingDefault("kaijuNC.machineProfiles.customProfiles")) || [];
	const keptMachines = existingMachines.filter(profile => profile && profile.id !== replaceId);
	const machine = { ...parsed.machine };
	machine.id = replaceId || makeMachineId(machine.id, new Set(keptMachines.map(profile => profile.id)));
	if (replaceId) {
		const replaced = existingMachines.find(profile => profile && profile.id === replaceId);
		machine.subprogramFolder = replaced?.subprogramFolder || "";
		for (const key of parsed.missingOffsets || []) machine[key] = replaced?.[key];
	}
	const nextMachines = replaceId
		? existingMachines.map(profile => profile && profile.id === replaceId ? machine : profile)
		: [...existingMachines, machine];
	await saveMachineProfiles(document, nextMachines);
	return getMachineProfiles(document).find(profile => profile.id === machine.id);
}

// The operator's block delete switch. It applies to every program and machine,
// so it is not part of a machine profile or a shared machine file.
function getBlockDeleteEnabled(document) {
	return vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri).get("blockDelete", false) === true;
}

// "comment" when ";" starts a comment on the current machine, else "endOfBlock".
function getSemicolonMode(document) {
	return getMachineModeForDocument(document).motionOptions.semicolonMode === "comment" ? "comment" : "endOfBlock";
}
setSemicolonCommentReader(document => getSemicolonMode(document) === "comment");

// "zero" when an empty macro counts as 0 on the current machine, else "empty".
function getEmptyMacros(document) {
	return getMachineModeForDocument(document).motionOptions.emptyMacros === "zero" ? "zero" : "empty";
}

// The current machine's options for MetaMotionEngine.
function getMotionOptions(document) {
	const { profile, machineSettings, gCodeDialectId, xAxisMode, motionOptions } = getMachineModeForDocument(document);
	return {
		machineMode: profile.id,
		gCodeDialectId,
		defaultFeedMode: profile.defaultFeedMode,
		xAxisMode,
		cAxisCoordinates: machineSettings && machineSettings.cAxisCoordinates,
		cAxisResetOnDisable: machineSettings && machineSettings.cAxisResetOnDisable,
		// Results made with an older version of the user's cycle files aren't reused.
		cycleFilesVersion: getCustomCyclesVersion() || undefined,
		...motionOptions
	};
}

function notifyMachineProfilesChanged() {
	for (const document of vscode.workspace.textDocuments || []) {
		if (document.languageId === "gcode") machineModeChangeEmitter.fire(document);
	}
}

async function setMachineMode(document, profileId) {
	const profile = getMachineModeProfile(profileId);

	if (document) {
		const allProfiles = getStoredMachineModes();
		const documentKey = getMachineModeDocumentKey(document);
		const current = allProfiles[documentKey] || {};
		allProfiles[documentKey] = {
			profileId: profile.id,
			xAxisMode: profile.xAxisMode,
			gCodeDialectId: current.gCodeDialectId || getConfiguredGCodeDialectId(document, profile)
		};
		await machineModeContext.workspaceState.update(MACHINE_MODE_STORAGE_KEY, allProfiles);
		machineModeChangeEmitter.fire(document);
		return profile;
	}

	const target = vscode.ConfigurationTarget && vscode.ConfigurationTarget.Global
		? vscode.ConfigurationTarget.Global
		: true;

	await vscode.workspace.getConfiguration("kaijuNC.chronoblade", null).update("machineMode", profile.id, target);
	await vscode.workspace.getConfiguration("kaijuNC.chronoblade", null).update("xAxisMode", profile.xAxisMode, target);
	await vscode.workspace.getConfiguration("kaijuNC.sense", null).update("xAxisMode", profile.xAxisMode, target);
	await vscode.workspace.getConfiguration("kaijuNC.vision", null).update("xAxisMode", profile.xAxisMode, target);

	return profile;
}

async function setGCodeDialect(document, dialectId) {
	const dialect = getGCodeDialectProfile(dialectId);
	if (dialect.unavailable) throw new Error(`G-code profile "${dialectId}" is unavailable.`);

	if (document) {
		const allProfiles = getStoredMachineModes();
		const documentKey = getMachineModeDocumentKey(document);
		const currentMode = getMachineModeForDocument(document);
		allProfiles[documentKey] = {
			...(getStoredMachineModes()[documentKey] || {}),
			...(currentMode.machineSettings
				? { machineProfileId: currentMode.machineProfile.id }
				: { profileId: currentMode.profile.id, xAxisMode: currentMode.xAxisMode }),
			gCodeDialectId: dialect.id
		};
		await machineModeContext.workspaceState.update(MACHINE_MODE_STORAGE_KEY, allProfiles);
		machineModeChangeEmitter.fire(document);
		return dialect;
	}

	const target = vscode.ConfigurationTarget && vscode.ConfigurationTarget.Global
		? vscode.ConfigurationTarget.Global
		: true;
	await vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", null).update("defaultProfile", dialect.id, target);
	return dialect;
}

// The codes a machine uses: its own, or the built-in set it names.
function getMachineCodes(machine) {
	const base = getGCodeDialectProfile(machine.gCodeDialectId);
	if (base.unavailable) return base;
	const own = compileMachineCodes(machine.gCodeDialectId, machine.bindings, machine.label);
	return own ? own.profile : base;
}

// ---- Packaged examples --------------------------------------------------------
// A program in KAIJU's own examples folder with a machine file of the same name
// beside it (08-safety-alerts.nc and 08-safety-alerts.kaiju-machine.json) is
// analysed as that machine, whatever the current machine or the file's own
// choices are. A copy saved anywhere else uses the current machine.
const EXAMPLES_DIRECTORY = path.resolve(__dirname, "..", "examples");
const exampleMachines = new Map();

// { machine } or { error } for a packaged example with its own machine, else undefined.
function getExampleMachine(document) {
	const file = document && document.uri && document.uri.scheme === "file" ? document.uri.fsPath : undefined;
	if (!file || path.relative(EXAMPLES_DIRECTORY, file) !== path.basename(file)) return undefined;
	const machineFile = path.join(EXAMPLES_DIRECTORY, path.basename(file, path.extname(file)) + MACHINE_FILE_EXTENSION);
	if (!exampleMachines.has(machineFile)) {
		let entry;
		try {
			entry = { machine: parseMachineFile(fs.readFileSync(machineFile, "utf8")).machine };
		} catch (failure) {
			entry = failure.code === "ENOENT" ? undefined : { error: metaText("This example's machine can't be used. {0}", failure.message) };
		}
		exampleMachines.set(machineFile, entry);
	}
	return exampleMachines.get(machineFile);
}

function getMachineModeForDocument(document) {
	const example = getExampleMachine(document);
	const stored = example ? undefined : getStoredMachineModes()[getMachineModeDocumentKey(document)];
	const { profiles, errors, error } = getMachineProfileState(document);
	const defaultId = getDefaultMachineProfileId(document);
	const selectedId = example ? example.machine?.id || "example" : stored ? stored.machineProfileId || "generic" : defaultId;
	const selected = example ? example.machine : profiles.find(candidate => candidate.id === selectedId);
	let profileError = example?.error || (!selected ? metaText("Machine \"{0}\" is unavailable. {1}", selectedId, errors.get(selectedId) || error || metaText("Choose another machine.")) : undefined);
	const machineProfile = selected || { ...GENERIC_MACHINE_PROFILE, id: selectedId, label: `Unavailable: ${selectedId}`, rapidRate: 0, toolChangeSeconds: 0, extraStationSeconds: 0 };
	// Preserve legacy Settings and saved mode records until a machine profile is selected.
	const machineConfig = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document && document.uri);
	const explicitDefault = getConfiguredValue(machineConfig, "defaultProfile", undefined) !== undefined;
	const useMachineSettings = Boolean(example) || Boolean(stored && stored.machineProfileId) || (!stored && (defaultId !== "generic" || explicitDefault));
	const config = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document && document.uri);
	const configuredProfileId = useMachineSettings ? machineProfile.machineMode : config.get("machineMode", getSettingDefault("kaijuNC.chronoblade.machineMode"));
	const inferred = !(stored && stored.profileId) && configuredProfileId === "auto" ? inferMachineModeForDocument(document) : undefined;
	const profile = getMachineModeProfile(stored && stored.profileId || inferred && inferred.profileId || configuredProfileId);
	const gCodeDialect = stored && stored.gCodeDialectId ? getGCodeDialectProfile(stored.gCodeDialectId)
		: useMachineSettings ? getMachineCodes(machineProfile)
			: getGCodeDialectProfile(getConfiguredGCodeDialectId(document, profile));
	if (gCodeDialect.unavailable) profileError = [profileError, metaText("The G-code bindings \"{0}\" this machine uses are unavailable. Choose another machine, or choose its built-in codes on the machine page's Machine tab.", gCodeDialect.id)].filter(Boolean).join(" ");
	const nonMotionCodesError = useMachineSettings ? getNonMotionCodesError(machineProfile, gCodeDialect, profile.id) : undefined;
	if (nonMotionCodesError) profileError = [profileError, nonMotionCodesError].filter(Boolean).join(" ");
	const documentUnits = getProgramUnits(document, gCodeDialect, profile, useMachineSettings && machineProfile.semicolonMode);
	const lengths = withProgramUnitLengths(useMachineSettings ? machineProfile : GENERIC_MACHINE_PROFILE, documentUnits);
	const { roundInWords, g53Motion } = useMachineSettings ? machineProfile : GENERIC_MACHINE_PROFILE;

	return {
		profileError,
		workOffsetsSource: getDocumentWorkOffsets(document) !== undefined ? "program" : "machine",
		profile,
		machineProfile,
		machineSettings: useMachineSettings ? machineProfile : undefined,
		motionOptions: {
			profileError,
			blockDelete: getBlockDeleteEnabled(document),
			g53Motion, wordRounding: getWordRounding(roundInWords, documentUnits, profile.id !== "mill"),
			...(useMachineSettings ? {
			rapidRates: machineProfile.rapidRates, rapidPath: machineProfile.rapidPath, turretStationCount: machineProfile.turretStationCount, turretIndexing: machineProfile.turretIndexing,
			...(lengths.rotaryAxes?.length ? { rotaryAxes: lengths.rotaryAxes } : {}),
			...(machineProfile.scaling || machineProfile.scalingSteps !== "unset" ? { scaling: { ...machineProfile.scaling, ...(machineProfile.scalingSteps === "unset" ? {} : { unit: machineProfile.scalingSteps }) } } : {}),
			...(machineProfile.tiltedPlane ? { tiltedPlane: machineProfile.tiltedPlane } : {}),
			cAxisTravel: machineProfile.cAxisTravel, rotaryFeedRule: machineProfile.rotaryFeedRule, rotaryFeedScale: machineProfile.rotaryFeedScale,
			maxSpindleRpm: machineProfile.maxSpindleRpm, cssSurfaceSpeedUnit: machineProfile.cssSurfaceSpeedUnit,
			referencePositions: lengths.referencePositions, toolChangeZ: lengths.toolChangeZ, toolChangeMaxZ: lengths.toolChangeMaxZ,
			nonMotionCodes: machineProfile.nonMotionCodes, nonMotionCodeLabels: machineProfile.nonMotionCodeLabels,
			...(getAfterCodeOptions(lengths) && { positionAfterCode: getAfterCodeOptions(lengths) }),
			semicolonMode: machineProfile.semicolonMode, emptyMacros: machineProfile.emptyMacros, signedAngles: machineProfile.signedAngles === true, rapidRateUnits: machineProfile.rapidRateUnits,
			startupPlane: machineProfile.startupPlane, startupDistanceMode: machineProfile.startupDistanceMode, startupSpindleMode: machineProfile.startupSpindleMode,
			defaultFeedMode: machineProfile.startupFeedMode === "machine" ? profile.defaultFeedMode : machineProfile.startupFeedMode
			} : {}),
			peckClearance: lengths.peckClearance, chipBreakRetract: lengths.chipBreakRetract, threadPullOut: lengths.threadPullOut, threadSmallestCut: lengths.threadSmallestCut,
			workOffsets: getDocumentWorkOffsets(document) || lengths.workOffsets,
			workReferenceShift: lengths.workReferenceShift
		},
		// X convention is part of the selected machine profile. The legacy
		// chronoblade.xAxisMode setting can otherwise leave an inferred Mill
		// program reporting Mill while Alert still halves X as Diameter.
		xAxisMode: stored && stored.xAxisMode || profile.xAxisMode,
		gCodeDialect,
		gCodeDialectId: gCodeDialect.id,
		machineModeSource: stored ? "document" : inferred && inferred.isConfident ? "inferred" : "fallback",
		// The machine is the packaged example's own, not the current machine.
		exampleMachine: Boolean(example)
	};
}

// "inch" or "mm" as the program's first G20 or G21 says, near its top, or undefined.
function getProgramUnits(document, gCodeDialect, profile, semicolonMode) {
	if (!document || !Number.isInteger(document.lineCount)) return undefined;
	const bindings = gCodeDialect.bindings[profile.id === "mill" ? "mill" : "lathe"];
	const words = [G_CODE_OPERATIONS.UNITS_INCH, G_CODE_OPERATIONS.UNITS_METRIC].map(operation => bindings[operation] ? `${bindings[operation].letter || "G"}${bindings[operation].code}` : "");
	const key = `${words.join()} ${semicolonMode}`;
	const cached = programUnits.get(document);
	if (cached && cached.version === document.version && cached.key === key) return cached.units;
	let units;
	const lineCount = Math.min(document.lineCount, 500);
	for (let lineNumber = 0; !units && lineNumber < lineCount; lineNumber++) {
		const text = document.lineAt(lineNumber).text;
		if (!/\d/.test(text)) continue;
		const code = maskProtectedRanges(text).toUpperCase();
		for (const match of (semicolonMode === "comment" ? code.split(";")[0] : code).matchAll(/(?<![A-Z_#])([GM])\s*0*(\d+(?:\.\d+)?)/g)) {
			const index = words.indexOf(match[1] + Number(match[2]));
			if (index !== -1) units = ["inch", "mm"][index];
		}
	}
	programUnits.set(document, { version: document.version, key, units });
	return units;
}

// Keep this deliberately conservative: ambiguous X/Z programs retain the
// legacy Lathe (Diameter) fallback, and a saved program profile always wins.
function inferMachineModeForDocument(document) {
	if (!document || !Number.isInteger(document.lineCount)) return { profileId: "latheDiameter", isConfident: false };
	const cached = inferredMachineModes.get(document);
	if (cached && cached.version === document.version) return cached.result;

	// Words are often packed (T1M6, G0X0.Y0.), so a word starts after any
	// non-letter and ends before the next digit, not at a \b boundary.
	// G7.1 / G8.1 are other codes, not diameter/radius programming, and FANUC's
	// G08 P1 / G08 P0 switch look-ahead control, on mills too.
	const evidence = new Set();
	let latheRadius = false;
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = maskProtectedRanges(document.lineAt(lineNumber).text).toUpperCase();
		if (/(?<![A-Z])G\s*0*(?:96|97)(?!\d|\.\d)|(?<![A-Z])G\s*0*50(?!\d|\.\d)[^\r\n]*(?<![A-Z])S\s*[+-]?(?:\d|\.)/.test(line)) evidence.add("lathe-spindle");
		if (/(?<![A-Z])G\s*0*(?:71|72|75|76)(?!\d|\.\d)/.test(line)) evidence.add("lathe-cycle");
		if (/(?<![A-Z])G\s*0*7(?!\d|\.\d)/.test(line)) evidence.add("lathe-diameter");
		if (/(?<![A-Z])G\s*0*8(?!\d|\.\d)/.test(line) && !/(?<![A-Z])P/.test(line)) { evidence.add("lathe-radius"); latheRadius = true; }
		if (/(?<![A-Z])[UW]\s*[+-]?(?:\d|\.)/.test(line)) evidence.add("lathe-incremental-axis");
		if (/(?<![A-Z])T\s*\d{4,}(?!\d)/.test(line)) evidence.add("lathe-tool-call");

		if (/(?<![A-Z])G\s*0*(?:43|49)(?!\d|\.\d)/.test(line)) evidence.add("mill-tool-length");
		if (/(?<![A-Z])G\s*0*(?:81|82|83|84|85|86|87|88|89)(?!\d|\.\d)/.test(line)) evidence.add("mill-cycle");
		if (/(?<![A-Z])M\s*0*6(?!\d|\.\d)/.test(line)) evidence.add("mill-tool-change");
		if (/(?<![A-Z])Y\s*[+-]?(?:\d|\.)/.test(line)) evidence.add("mill-y-axis");
	}
	const latheScore = scoreEvidence(evidence, ["lathe-spindle", "lathe-cycle", "lathe-diameter", "lathe-radius", "lathe-incremental-axis", "lathe-tool-call"]);
	const millScore = scoreEvidence(evidence, ["mill-tool-length", "mill-cycle", "mill-tool-change", "mill-y-axis"]);

	const result = latheScore > millScore && latheScore >= 2
		? { profileId: latheRadius ? "latheRadius" : "latheDiameter", isConfident: true }
		: millScore > latheScore && millScore >= 2
			? { profileId: "mill", isConfident: true }
			// Such as a main program that leaves the cutting to the files it calls.
			: { profileId: evidence.has("mill-tool-change") && !latheScore ? "mill" : "latheDiameter", isConfident: false };
	inferredMachineModes.set(document, { version: document.version, result });
	return result;
}

function scoreEvidence(evidence, names) {
	return names.reduce((score, name) => score + (evidence.has(name)
		? name === "lathe-spindle" || name === "lathe-diameter" || name === "lathe-radius" || name === "mill-tool-length" || name === "lathe-tool-call" ? 3 : name === "lathe-cycle" ? 2 : 1
		: 0), 0);
}

function getConfiguredGCodeDialectId(document, profile) {
	const config = vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", document && document.uri);
	if (hasConfiguredValue(config, "defaultProfile")) {
		return getGCodeDialectProfile(config.get("defaultProfile", DEFAULT_G_CODE_DIALECT_ID)).id;
	}

	// Preserve an explicit value written by 0.5.1 while the setting moves to
	// the G-code Profiles section. New installs use the FANUC / ISO default.
	const legacyConfig = vscode.workspace.getConfiguration("kaijuNC.chronoblade", document && document.uri);
	const legacyDialectId = legacyConfig.get("gCodeDialect", undefined);
	if (legacyDialectId && hasConfiguredValue(legacyConfig, "gCodeDialect")) {
		return legacyDialectId === "auto"
			? profile.defaultGCodeDialectId
			: getGCodeDialectProfile(legacyDialectId).id;
	}

	return DEFAULT_G_CODE_DIALECT_ID;
}

function getStoredMachineModes() {
	return machineModeContext && machineModeContext.workspaceState
		? Object.assign({}, machineModeContext.workspaceState.get(MACHINE_MODE_STORAGE_KEY, {}))
		: {};
}

function getMachineModeDocumentKey(document) {
	return document && document.uri ? document.uri.toString() : "";
}

function getMachineModeProfile(profileId) {
	return MACHINE_MODE_PROFILES[profileId] || MACHINE_MODE_PROFILES.latheDiameter;
}

function getConfiguredValue(config, key, fallback) {
	if (!hasConfiguredValue(config, key)) {
		return fallback;
	}

	return config.get(key, fallback);
}

function hasConfiguredValue(config, key) {
	if (!config || typeof config.inspect !== "function") {
		return true;
	}

	const inspected = config.inspect(key);

	if (!inspected) {
		return false;
	}

	return [
		"globalValue",
		"workspaceValue",
		"workspaceFolderValue",
		"globalLanguageValue",
		"workspaceLanguageValue",
		"workspaceFolderLanguageValue"
	].some(name => inspected[name] !== undefined);
}

module.exports = {
	makeMachineFromPreset,
	makeMachineFile,
	parseMachineFile,
	saveMachineFromFile,
	getCurrentMachineId,
	setCurrentMachine,
	migrateToCurrentMachine,
	clearPerFileMachineSelections,
	normalizeMachineIdentity,
	getMachineProfileState,
	getMachineCodes,
	normalizeMachineWorkOffsets,
	getDocumentWorkOffsets,
	saveDocumentWorkOffsets,
	forgetUntitledDocument,
	GENERIC_MACHINE_PROFILE,
	BUILT_IN_MACHINE_IDS,
	isBuiltInMachineId,
	normalizeMachineProfiles,
	getMachineProfiles,
	getDefaultMachineProfileId,
	saveMachineProfiles,
	setDefaultMachineProfile,
	setMachineProfile,
	notifyMachineProfilesChanged,
	getBlockDeleteEnabled,
	getSemicolonMode,
	getEmptyMacros,
	getMotionOptions,
	MACHINE_MODE_PROFILES,
	initializeMachineMode,
	getMachineModeProfile,
	getMachineModeForDocument,
	getDocumentMachineSettings: document => ({
		selection: { ...(getStoredMachineModes()[getMachineModeDocumentKey(document)] || {}) },
		workOffsets: getDocumentWorkOffsets(document)
	}),
	inferMachineModeForDocument,
	setMachineMode,
	setGCodeDialect,
	onDidChangeMachineMode: machineModeChangeEmitter.event,
	onDidChangeWorkOffsets: workOffsetChangeEmitter.event,
	getConfiguredValue
};
