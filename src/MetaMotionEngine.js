// Role: interpret G-code motion/modal state and provide shared motion analysis
// primitives. UI modules may read snapshots from here, but editor rendering and
// product UI belong in the KAIJU feature modules. Status-bar modal definitions
// are MetaGCodeDialect's, shown in MetaModalDefs' order.
const { getSettingDefault } = require("./MetaSettingDefaults");
const { createTransformState, cloneTransformState, transformBlockWords, passesUnchanged, toProgramPosition } = require("./MetaMotionTransforms");
const {
	createKinematics, buildTiltedP0, buildTiltedP1, buildTiltedP2, buildTiltedP3, buildTiltedP4,
	tiltedDirection, tiltedToFrame, tiltedFromFrame, composeTilted
} = require("./MetaKinematics");
const { metaText } = require("./MetaText");
const {
	getCommentRanges,
	maskDeletedBlock,
	maskProtectedRanges,
	maskSemicolonComment,
	findBlockSemicolon,
	findCommentValue
} = require("./MetaTextRanges");
const {
	buildMacroAliasMap,
	buildInitialMacroDefaults,
	evaluateNumericExpression,
	evaluateWordValue,
	normalizeMacro,
	readMacroToken,
	readNumericValueToken,
	resolveMacroAlias,
	resolveMacroReference,
	findMacroAssignments,
	getOffsetMacro,
	getMacroSources,
	forEachMacroRead,
	isSystemMacro,
	mayReadSystemMacros,
	getExpressionMacroReferences,
	setMacroValue,
	isVacantMacro,
	applyMachineMacroRules,
	isMachineMacroRule,
	evaluateAssignedValue,
	getLocalMacros,
	replaceLocalMacros
} = require("./MetaMacroEngine");
const {
	TOOL_COLORS,
	changesToolOnM6,
	createToolReader,
	getToolKey,
	getToolRanges,
	hasToolChangeCode
} = require("./MetaToolModel");
const {
	formatHumanNumber,
	formatHumanPosition,
	formatHumanTime
} = require("./MetaHumanFormat");
const {
	getGCodeDialectProfile,
	G_CODE_OPERATIONS,
	G_CODE_OPERATION_DEFINITIONS,
	copyResolvedOperations,
	resolveGCodeOperations,
	hasGCodeOperation,
	isGCodeBound,
	getPreferredGCodeBinding,
	getGCodeWordForOperation,
	getOperationLabel,
	getOperationShortLabel
} = require("./MetaGCodeDialect");
const { getMachineCommandWords, withoutMachineCommandBlock, describeMachineCommands, getCommandLabel, getCommandGroupEntries } = require("./MetaMachineCommands");
const { MM_PER_INCH, withProgramUnitRapidRates } = require("./MetaMachineUnits");
const STATUS_MODAL_GROUPS = require("./MetaModalDefs.json");

const HOVER_MOTION_CODES = new Set([0, 1, 2, 3]);
const REPORT_MOTION_CODES = new Set([0, 1, 2, 3]);
const MOTION_OPERATIONS_BY_CODE = new Map([
	[0, G_CODE_OPERATIONS.MOTION_RAPID],
	[1, G_CODE_OPERATIONS.MOTION_LINEAR],
	[2, G_CODE_OPERATIONS.MOTION_ARC_CW],
	[3, G_CODE_OPERATIONS.MOTION_ARC_CCW]
]);
const { getCannedCycle } = require("./MetaCannedCycles");
const { endsAtStart, isFirstLine, getSiteLetters } = require("./MetaCannedCycles/lathe/cards");
const { shiftShape, startAtShape, roughShape, followShape } = require("./MetaCannedCycles/lathe/shape");
const { makeCycleSitePosition, applyCannedCyclePositionUpdate, getCannedCycleTopZ, getRepeats, readDwellMilliseconds } = require("./MetaCannedCycles/mill/common");

// `execution` ({ path, step, readStep }, optional) reads one executed occurrence of
// the line instead of walking source order. See advancePathWalk for long paths.
function estimateMotionAtLine(document, targetLineNumber, hoveredMotion, options, execution) {
	if (getMotionProfileError(options)) return undefined;
	if (targetLineNumber < 0 || targetLineNumber >= document.lineCount) return undefined;
	const walk = getWalkBefore(document, targetLineNumber, options, "motion", execution);
	const readText = index => execution ? readPathText(document, execution, index) : document.lineAt(index).text;
	const blockIndex = execution ? execution.step : targetLineNumber;
	const blockCount = execution ? execution.path.steps.length : document.lineCount;
	const enterStep = (index, macroValues) => execution && applyStepMacros(execution.path, index, macroValues, walk.macroAliases);
	const codeLine = maskCodeLine(readText(blockIndex), walk.options);
	enterStep(blockIndex, walk.macroValues);
	if (execution) trackMacroAssignments(codeLine, walk.macroValues, walk.macroAliases);
	else trackMacros(codeLine, walk.macroValues, walk.macroAliases, walk.state, walk.options);
	applyOffsetMacros(codeLine, walk.macroValues, walk.macroAliases, walk.state, walk.options);
	const words = readMotionWords(codeLine, walk.macroValues, walk.macroAliases, walk.options);
	const motionCode = getMotionCode(words, walk.options);
	resolvePendingCorner(words, walk.state, walk.options);
	applyModalState(words, motionCode, walk.state, walk.options);
	if (motionCode !== hoveredMotion.code || !HOVER_MOTION_CODES.has(motionCode) || isCoordinateSettingLine(words, walk.options)
		|| isDwellLine(words, walk.options) || isNonMotionBlock(words, walk.options)) {
		return undefined;
	}
	const { notes } = describeBlock(codeLine, words, motionCode, walk.state, walk.options);
	const withNotes = estimate => estimate && notes.length ? { ...estimate, warnings: [...estimate.warnings || [], ...notes] } : estimate;
	const referenceSteps = expandReferenceReturn(words, walk.state, walk.options);
	if (referenceSteps) return withNotes(joinReferenceSteps(referenceSteps));
	if (words.some(isCornerWord)) {
		const macroValues = new Map(walk.macroValues);
		planCornerAhead(words, motionCode, walk.state, walk.options, blockIndex + 1, blockCount, index => {
			const nextLine = maskCodeLine(readText(index), walk.options);
			enterStep(index, macroValues);
			trackMacroAssignments(nextLine, macroValues, walk.macroAliases);
			return readMotionWords(nextLine, macroValues, walk.macroAliases, walk.options);
		});
	}
	const estimate = estimateMotion(words, getActiveMotionCode(words, motionCode, walk.state, walk.options), walk.state, walk.options);
	return withNotes(estimate);
}

// Status-bar read model only. This intentionally reuses the same G-code modal
// parsing as motion analysis, but it does not estimate geometry, time, or update
// position. Codes, groups and labels come from MetaGCodeDialect, and the groups'
// order from MetaModalDefs.json.
function getModalStateAtLine(document, targetLineNumber, options = {}, execution) {
	if (getMotionProfileError(options)) return { modalGroups: [], profileError: getMotionProfileError(options) };
	const lastLineNumber = Math.min(Math.max(targetLineNumber, 0), document.lineCount - 1);
	const { state, statusState } = getWalkBefore(document, lastLineNumber + 1, options, "status", execution && { ...execution, step: execution.step + 1 });

	return {
		motionCode: state.motionCode,
		feedMode: state.feedMode,
		spindleMode: state.spindleMode,
		polarInterpolation: state.polarInterpolation,
		cAxisMode: state.cAxisMode,
		machiningMode: getMachiningMode(state, options),
		modalGroups: getStatusModalEntries(statusState, getMachiningMode(state, options))
	};
}

// A macro's value after the line, from the same walk as the modal state: null
// when it is empty.
function getMacroValueAtLine(document, lineNumber, macro, options = {}, execution) {
	if (getMotionProfileError(options)) return NaN;
	const { macroValues, macroAliases } = getWalkBefore(document, lineNumber + 1, options, "status", execution && { ...execution, step: execution.step + 1 });
	const value = macroValues.get(resolveMacroAlias(normalizeMacro(macro), macroAliases));
	return value === null || Number.isFinite(value) ? value : NaN;
}

// Position, modal state and macro values before a line, or after it, from the same
// walk as the hover. For code to be written there: `position` is in the work frame in
// effect, and undefined on an axis whose place in it isn't known.
function getProgramStateAtLine(document, lineNumber, options = {}, execution, { after = false } = {}) {
	if (getMotionProfileError(options)) return { profileError: getMotionProfileError(options) };
	const line = lineNumber + (after ? 1 : 0);
	const { state, options: walkOptions, macroValues, macroAliases } = getWalkBefore(document, line, options, "motion", execution && after ? { ...execution, step: execution.step + 1 } : execution);
	const position = {};
	for (const axis of ["x", "y", "z"]) {
		const value = readWorkPosition(axis, state, walkOptions);
		position[axis] = Number.isFinite(value) ? value : undefined;
	}
	rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, walkOptions);
	const { motionCode, arcPlane, distanceMode, coordinateSystem, feed, feedMode, rpm, programUnits, arcCenterMode, polarInterpolation } = state;
	return {
		position: { ...clonePosition(state.position), ...position },
		motionCode, arcPlane, distanceMode, coordinateSystem, feed, feedMode, rpm, programUnits, arcCenterMode, polarInterpolation,
		cylindricalInterpolation: Boolean(state.cylinder),
		cutterCompensation: state.cutterCompensation, activeTransforms: { ...state.activeTransforms },
		cannedCycle: state.cannedCycle ? `G${state.cannedCycle.code}` : state.recognisedCycle && formatMatchedWord(state.recognisedCycle),
		macroValues, macroAliases
	};
}

// Cursor-following reads (status bar, hover) walk the program from the top.
// Each document keeps a snapshot every few hundred lines plus the live walk,
// so moving the cursor costs only the lines in between. noteDocumentEdit keeps
// the snapshots that come before an edit, so typing doesn't restart the walk.
const LINE_WALK_CHECKPOINT_INTERVAL = 500;
const lineWalkCaches = new WeakMap();

function getLineWalkBefore(document, targetLineNumber, options, kind) {
	const optionsKey = JSON.stringify(options);
	let caches = lineWalkCaches.get(document);
	if (!caches) {
		caches = {};
		lineWalkCaches.set(document, caches);
	}
	let cache = caches[kind];
	if (!cache || cache.version !== document.version || cache.optionsKey !== optionsKey || cache.lineCount !== document.lineCount) {
		cache = caches[kind] = {
			version: document.version,
			optionsKey,
			lineCount: document.lineCount,
			macroAliases: buildMacroAliasMap(document),
			checkpoints: new Map(),
			live: undefined
		};
	}
	// Start from whichever is closest below the target: the live walk or a snapshot.
	let best = 0;
	for (const line of cache.checkpoints.keys()) {
		if (line <= targetLineNumber && line > best) best = line;
	}
	let walk = cache.live && cache.live.line <= targetLineNumber && cache.live.line >= best ? cache.live : undefined;
	if (!walk) {
		walk = best ? { line: best, ...cloneLineWalk(cache.checkpoints.get(best)) } : makeLineWalk(options, kind);
	}
	while (walk.line < targetLineNumber && walk.line < document.lineCount) {
		stepLineWalk(document, walk, cache.macroAliases, kind);
		walk.line++;
		if (walk.line % LINE_WALK_CHECKPOINT_INTERVAL === 0 && !cache.checkpoints.has(walk.line)) {
			cache.checkpoints.set(walk.line, cloneLineWalk(walk));
		}
	}
	cache.live = walk;
	return { ...cloneLineWalk(walk), macroAliases: cache.macroAliases };
}

function getWalkBefore(document, targetLineNumber, options, kind, execution) {
	if (!execution) return getLineWalkBefore(document, targetLineNumber, options, kind);
	if (usesSourceWalk(execution)) return getLineWalkBefore(document, execution.step, options, kind);
	const cache = getPathWalkCache(document, execution, options, kind);
	return { ...cloneLineWalk(runPathWalk(document, cache, execution, kind)), macroAliases: cache.macroAliases };
}

// Until the first jump the executed steps are the source lines, so the source
// walk (whose snapshots survive edits) gives the same state. Not when macros
// start with values, which the source walk doesn't know.
function usesSourceWalk({ path, step }) {
	return step <= path.straightSteps && !path.systemMacros.size && [...path.initialMacroValues.keys()].every(macro => macro === "#0" || isMachineMacroRule(macro));
}

// A path never changes, so its walk snapshots live as long as it does.
const pathWalkCaches = new WeakMap();

function getPathWalkCache(document, { path }, options, kind) {
	const optionsKey = JSON.stringify(options);
	let caches = pathWalkCaches.get(path);
	if (!caches) pathWalkCaches.set(path, caches = {});
	let cache = caches[kind];
	if (!cache || cache.optionsKey !== optionsKey) {
		cache = caches[kind] = {
			optionsKey,
			options,
			macroAliases: buildMacroAliasMap(document),
			interval: Math.max(LINE_WALK_CHECKPOINT_INTERVAL, Math.ceil(path.steps.length / 400)),
			checkpoints: new Map(),
			live: undefined
		};
	}
	return cache;
}

// Walks towards execution.step; stops early once the budget is used, keeping
// its progress in cache.live. `walk.line` counts path steps here.
function runPathWalk(document, cache, execution, kind, budgetMs = Infinity) {
	const { path, step: target } = execution;
	let best = 0;
	for (const step of cache.checkpoints.keys()) {
		if (step <= target && step > best) best = step;
	}
	let walk = cache.live && cache.live.line <= target && cache.live.line >= best ? cache.live : undefined;
	if (!walk) {
		walk = { line: best, ...(best ? cloneLineWalk(cache.checkpoints.get(best)) : makeLineWalk(cache.options, kind)) };
		if (!best) walk.macroValues = new Map(path.initialMacroValues);
	}
	const deadline = performance.now() + budgetMs;
	while (walk.line < target) {
		if (walk.line % 64 === 63 && performance.now() >= deadline) {
			// Step past the check so the next slice always makes progress.
			applyStepMacros(path, walk.line, walk.macroValues, cache.macroAliases);
			stepWalk(readPathText(document, execution, walk.line++), walk, cache.macroAliases, kind, true);
			break;
		}
		applyStepMacros(path, walk.line, walk.macroValues, cache.macroAliases);
		stepWalk(readPathText(document, execution, walk.line), walk, cache.macroAliases, kind, true);
		walk.line++;
		if (walk.line % cache.interval === 0 && !cache.checkpoints.has(walk.line)) {
			cache.checkpoints.set(walk.line, cloneLineWalk(walk));
		}
	}
	cache.live = walk;
	return walk;
}

// Macros that change before this step other than by an assignment: the local
// macros as a macro call begins or ends, the system variables the step reads, and
// the macros it assumes are zero.
function applyStepMacros(path, step, macroValues, macroAliases) {
	applyLocalChange(path, step, macroValues, macroAliases);
	for (const [macro, value] of path.systemMacros.get(step) || []) setMacroValue(macroValues, macro, value, macroAliases);
}

function applyLocalChange(path, step, macroValues, macroAliases) {
	const change = path.localChanges.get(step);
	if (!change) return;
	replaceLocalMacros(macroValues, change.values, change.kind !== "leave", macroAliases);
}

function readPathText(document, execution, step) {
	const { lineNumber, text } = execution.readStep(execution.path, step);
	return text === undefined ? document.lineAt(lineNumber).text : text;
}

// Prepares the read for `execution` ("status" or "motion") for up to budgetMs.
// True when the read is ready; otherwise call again. Keeps a long loop from
// blocking the editor.
function advancePathWalk(document, options, kind, execution, budgetMs) {
	if (!execution || getMotionProfileError(options) || usesSourceWalk(execution)) return true;
	const target = { ...execution, step: execution.step + (kind === "status" ? 1 : 0) };
	if (usesSourceWalk(target)) return true;
	return runPathWalk(document, getPathWalkCache(document, target, options, kind), target, kind, budgetMs).line >= target.step;
}

function makeLineWalk(options, kind) {
	const walkOptions = { ...options };
	return {
		line: 0,
		options: walkOptions,
		state: makeInitialState(walkOptions),
		statusState: kind === "status" ? makeInitialStatusModalState(walkOptions) : undefined,
		macroValues: applyMachineMacroRules(new Map(), options)
	};
}

function stepLineWalk(document, walk, macroAliases, kind) {
	stepWalk(document.lineAt(walk.line).text, walk, macroAliases, kind);
}

// An executed path has the values its system variables had.
function stepWalk(text, walk, macroAliases, kind, executed = false) {
	const codeLine = maskCodeLine(text, walk.options);
	if (executed) trackMacroAssignments(codeLine, walk.macroValues, macroAliases);
	else trackMacros(codeLine, walk.macroValues, macroAliases, walk.state, walk.options);
	applyOffsetMacros(codeLine, walk.macroValues, macroAliases, walk.state, walk.options);
	const words = readMotionWords(codeLine, walk.macroValues, macroAliases, walk.options);
	const motionCode = getMotionCode(words, walk.options);
	if (kind === "motion") resolvePendingCorner(words, walk.state, walk.options);
	const wasInShape = Boolean(walk.state.shape);
	applyModalState(words, motionCode, walk.state, walk.options);
	// The bar's modes come back after the shape too.
	if (kind === "status" && !wasInShape && walk.state.shape) walk.state.shape.statusBefore = new Map(walk.statusState);
	if (kind === "motion") notePendingCorner(words, motionCode, walk.state);
	if (kind === "status") {
		applyStatusModalState(words, walk.statusState, walk.options);
		if (hasGCodeOperation(words, G_CODE_OPERATIONS.CYLINDRICAL_INTERPOLATION, walk.options)) showRestoredModes(walk.statusState, walk.state, walk.options);
		applyCommandGroupState(codeLine, walk.statusState, walk.macroValues, macroAliases, walk.options);
	} else applyPositionUpdate(words, walk.state, walk.options);
	const left = leaveShape(walk.state);
	if (left && left.statusBefore) walk.statusState = left.statusBefore;
}

function cloneLineWalk(walk) {
	return {
		options: cloneWalkValue(walk.options),
		state: cloneWalkValue(walk.state),
		statusState: cloneWalkValue(walk.statusState),
		macroValues: new Map(walk.macroValues)
	};
}

function cloneWalkValue(value) {
	if (value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
	if (value instanceof Map) return new Map([...value].map(([key, entry]) => [key, cloneWalkValue(entry)]));
	if (value instanceof Set) return new Set(value);
	if (Array.isArray(value)) return value.map(cloneWalkValue);
	const copy = {};
	for (const key of Object.keys(value)) copy[key] = cloneWalkValue(value[key]);
	return copy;
}

// Called by editor features when text changes. Lines before firstChangedLine
// are unchanged, so walk snapshots up to that line stay valid. Alias
// definitions can change anywhere; if they did, start again.
function noteDocumentEdit(document, firstChangedLine) {
	const caches = lineWalkCaches.get(document);
	if (!caches) return;
	const aliases = buildMacroAliasMap(document);
	const aliasKey = JSON.stringify([...aliases]);
	for (const kind of Object.keys(caches)) {
		const cache = caches[kind];
		if (JSON.stringify([...cache.macroAliases]) !== aliasKey || !Number.isInteger(firstChangedLine) || firstChangedLine < 0) {
			delete caches[kind];
			continue;
		}
		for (const line of [...cache.checkpoints.keys()]) {
			if (line > firstChangedLine) cache.checkpoints.delete(line);
		}
		if (cache.live && cache.live.line > firstChangedLine) cache.live = undefined;
		cache.version = document.version;
		cache.lineCount = document.lineCount;
		cache.macroAliases = aliases;
	}
}

// What the program has told each spindle. `running` is undefined where that isn't known, and
// `isCommanded` is whether the program has said so itself. `changes` counts its commands.
// `isStopping` is a stop on this very block, which a control may apply after the move, and
// `mayRun` a code KAIJU doesn't know beside an S since it stopped, such as M203 S1000.
// `isUnsure` is for a program read as written, past a jump: only the reports' times use it.
// `selected` is the spindle that was started last. These are replaced, never changed.
const IDLE_SPINDLE = Object.freeze({ running: false, isCommanded: false, changes: 0, isStopping: false, mayRun: false, isUnsure: false });
const UNKNOWN_SPINDLE = Object.freeze({ ...IDLE_SPINDLE, running: undefined });
const UNKNOWN_SPINDLES = Object.freeze({ main: UNKNOWN_SPINDLE, live: UNKNOWN_SPINDLE, selected: undefined, isBackToTurning: false, rigidTapping: false });

function makeInitialState(options = {}) {
	const initialPosition = options.initialPosition && typeof options.initialPosition === "object"
		? options.initialPosition
		: undefined;
	const position = {};
	for (const axis of ["x", "y", "z"]) {
		if (initialPosition && Number.isFinite(Number(initialPosition[axis]))) {
			position[axis] = Number(initialPosition[axis]);
		}
	}
	const positionCoordinateSystem = initialPosition && typeof initialPosition.coordinateSystem === "string"
		? initialPosition.coordinateSystem
		: undefined;

	return {
		position,
		positionCoordinateSystem,
		motionCode: undefined,
		// Whether the motion mode is threading (motion code 1).
		threading: false,
		arcPlane: getStartupPlane(options),
		polarInterpolation: false,
		cAxisMode: undefined,
		// Whether the program has turned C as an axis.
		usesCAxis: false,
		// Cylindrical interpolation: its radius, and what its end restores.
		cylinder: undefined,
		// The code that started the live tool, while it is the one cutting.
		liveTool: undefined,
		liveToolRpm: undefined,
		// Whether the program has used any of those: a lathe that hasn't is just turning.
		usesMillTurn: false,
		spindles: { ...UNKNOWN_SPINDLES, main: IDLE_SPINDLE, live: hasLiveToolCodes(options) ? IDLE_SPINDLE : UNKNOWN_SPINDLE, selected: "main" },
		polarPreviousArcPlane: undefined,
		polarPreviousY: undefined,
		distanceMode: options.startupDistanceMode === "incremental" ? "incremental" : "absolute",
		coordinateSystem: "G54",
		cannedCycle: undefined,
		cannedCycleRetractMode: "initial",
		// The lathe cycle left on that KAIJU recognises but doesn't simulate.
		recognisedCycle: undefined,
		feed: undefined,
		feedMode: getStartupFeedMode(options),
		// Whether the program has chosen it, or it's what the machine starts in.
		isFeedModeProgrammed: false,
		spindleMode: options.startupSpindleMode === "css" ? "css" : "fixed",
		rpm: undefined,
		cssSurfaceSpeed: undefined,
		rpmLimit: undefined,
		// Active modal transforms (rotation, scaling, mirror, polarCoordinates, tiltedPlane).
		activeTransforms: {},
		transformState: createTransformState(),
		transformMotionCode: undefined,
		// What the transform blocks since the last move had to say; the next move shows it.
		lastTransformWarnings: [],
		// The word of each transform the program turned on but KAIJU couldn't apply.
		refusedTransforms: {},
		// Tool centre point control (G43.4): X, Y and Z are the tip's place on the part.
		tcp: false,
		// The H that is on, and the lengths the program itself has set (G10 L10).
		toolLengthOffset: undefined,
		toolLengths: {},
		tiltedPlane: null,
		tiltingPlane: null,
		// G52 local coordinate shift currently applied to every work frame.
		localShift: {},
		// The G41/G42 word while cutter (or nose radius) compensation is on.
		cutterCompensation: undefined,
		// I/J/K as offsets from the start point (G91.1, the usual) or as the
		// centre in work coordinates (G90.1, where the profile binds it).
		arcCenterMode: "incremental",
		// "inch" after G20, "mm" after G21, undefined until the program says.
		programUnits: undefined,
		// The units its first position was in.
		positionUnits: undefined,
		axisFrames: {},
		// Work offsets the program has set, as "G54x": true, or false once one was
		// set to something KAIJU can't work out.
		setOffsets: {}
	};
}

// The machine profile always supplies defaultFeedMode; a caller that leaves it
// out gets the usual default for the machine type instead of a lathe's.
function getStartupFeedMode(options = {}) {
	if (options.defaultFeedMode === "perMinute" || options.defaultFeedMode === "perRev") return options.defaultFeedMode;
	return options.machineMode === "mill" ? "perMinute" : "perRev";
}

// A lathe powers up in X-Z and a mill in X-Y. "xy" is also what every saved
// machine holds that never chose a plane, so it means the machine type's own.
function getStartupPlane(options = {}) {
	if (options.startupPlane === "xz" || options.startupPlane === "yz") return options.startupPlane;
	return /^lathe/.test(options.machineMode) ? "xz" : "xy";
}

function makeInitialStatusModalState(options = {}) {
	const statusState = new Map();
	setDefaultDialectStatusEntry(
		statusState,
		getStartupFeedMode(options) === "perMinute" ? G_CODE_OPERATIONS.FEED_PER_MINUTE : G_CODE_OPERATIONS.FEED_PER_REVOLUTION,
		options
	);
	setDefaultDialectStatusEntry(statusState, options.startupSpindleMode === "css" ? G_CODE_OPERATIONS.SPINDLE_CSS : G_CODE_OPERATIONS.SPINDLE_FIXED_RPM, options);
	if (options.startupPlane) setDefaultDialectStatusEntry(statusState, PLANE_OPERATIONS[getStartupPlane(options)], options);
	if (options.startupDistanceMode) setDefaultDialectStatusEntry(statusState, options.startupDistanceMode === "incremental" ? G_CODE_OPERATIONS.DISTANCE_INCREMENTAL : G_CODE_OPERATIONS.DISTANCE_ABSOLUTE, options);

	return statusState;
}

function setDefaultDialectStatusEntry(statusState, operation, options) {
	const candidate = getPreferredGCodeBinding(operation, options);
	if (!candidate) return;
	setStatusModalEntry(statusState, { operation, word: { letter: candidate.letter, value: candidate.code } }, [], options);
}

function trackMacroAssignments(codeLine, macroValues, macroAliases) {
	for (const assignment of findMacroAssignments(codeLine)) {
		setMacroValue(macroValues, assignment.macro, evaluateAssignedValue(assignment.value, macroValues, macroAliases), macroAliases);
	}
}

// A block's macros before it is read: the system variables it reads, then its
// own assignments. `state` is the one before the block. Only for lines read as written.
function trackMacros(codeLine, macroValues, macroAliases, state, options) {
	noteWrittenFlow(codeLine, state, options);
	refreshSystemMacros(codeLine, macroValues, macroAliases, macro => readSystemMacro(macro, state, options));
	trackMacroAssignments(codeLine, macroValues, macroAliases);
}

// Applies the work offsets a block sets as macros (#5221=10.), once its macros
// have their values and before its words. Returns the event, like G10.
function applyOffsetMacros(codeLine, macroValues, macroAliases, state, options) {
	const instructions = [];
	const warnings = [];
	for (const { macro: target } of findMacroAssignments(codeLine)) {
		const macro = target.startsWith("#[") ? resolveMacroReference(target, macroValues, macroAliases) : resolveMacroAlias(target, macroAliases);
		const offset = macro && getOffsetMacro(macro);
		if (!offset) continue;
		const frame = offset.frame === 0 ? EXTERNAL_OFFSET : WORK_FRAMES[offset.frame - 1];
		const name = offset.frame === 0 ? "the external offset" : frame;
		const axis = getOffsetAxes(options)[offset.axis - 1];
		const value = macroValues.get(macro);
		instructions.push(`${macro} writes ${name}`);
		if (!axis) {
			state.otherOffsets = { ...state.otherOffsets, [macro]: value };
			warnings.push(metaText("{0} was not applied: KAIJU only follows the offsets of {1}.", macro, getOffsetAxes(options).join(", ").toUpperCase()));
		} else if (!Number.isFinite(value)) {
			noteSetOffset(frame, axis, false, state);
			warnings.push(value === null ? metaText("{0} was not applied: its value is empty.", macro) : metaText("{0} was not applied: its value couldn't be resolved.", macro));
		} else {
			const previousFrame = state.positionCoordinateSystem || state.coordinateSystem;
			if (offset.frame === 0) setExternalOffset(axis, value, previousFrame, state, options);
			else setWorkOffset(frame, { [axis]: value }, previousFrame, state, options);
			noteSetOffset(frame, axis, true, state);
			instructions[instructions.length - 1] += ` ${axis.toUpperCase()}${formatNumber(value, options.humanFormat)}`;
		}
	}
	return instructions.length ? { instruction: instructions.join(", "), warnings } : undefined;
}

const EXTERNAL_OFFSET = "external";

// The axes of the control's first, second, ... axis, as in #5221, #5222, ...
function getOffsetAxes(options) {
	return options.machineMode === "mill" ? ["x", "y", "z"] : ["x", "z"];
}

function noteSetOffset(frame, axis, known, state) {
	state.setOffsets = { ...state.setOffsets, [frame + axis]: known };
}

// A work offset as a macro. One nobody has entered or set is unknown, and zero
// is what an offset that wasn't entered has.
function readOffsetMacro(macro, { frame, axis: axisNumber }, state, options) {
	const axis = getOffsetAxes(options)[axisNumber - 1];
	if (!axis) return state.otherOffsets?.[macro] ?? undefined;
	if (frame === 0) return state.setOffsets[EXTERNAL_OFFSET + axis] === false ? NaN : options.externalOffset?.[axis];
	const name = WORK_FRAMES[frame - 1];
	if (state.setOffsets[name + axis] === false) return NaN;
	return isOffsetKnown(name, axis, state, options) ? options.workOffsets[name][axis] : undefined;
}

// Set by the program, or entered for the machine or program.
function isOffsetKnown(frame, axis, state, options) {
	return state.setOffsets[frame + axis] ?? Boolean(options.workOffsets?.[frame]?.[axis]);
}

// Sets each system variable the block reads, and lists them as [macro, value].
// `readValue` gives undefined to keep what the macro has, or NaN for no value.
function refreshSystemMacros(codeLine, macroValues, macroAliases, readValue) {
	const changes = [];
	if (!mayReadSystemMacros(codeLine, macroAliases)) return changes;
	forEachMacroRead(getMacroSources(codeLine), macroValues, macroAliases, macro => {
		const resolved = resolveMacroAlias(macro, macroAliases);
		const value = isSystemMacro(resolved) ? readValue(resolved) : undefined;
		if (value === undefined) return;
		setMacroValue(macroValues, macro, value, macroAliases);
		changes.push([resolved, value]);
	});
	return changes;
}

// Letters whose last value #4107-#4120 hold.
const MODAL_WORD_NUMBERS = Object.freeze({ 4107: "D", 4111: "H", 4113: "M", 4114: "N", 4119: "S", 4120: "T" });
const MODAL_WORD_KEYS = Object.freeze(Object.fromEntries(Object.values(MODAL_WORD_NUMBERS).map(letter => [letter, `lastWord${letter}`])));

// A system variable from the modal state and position before a block. Undefined
// when KAIJU has never known it; NaN when it no longer does.
function readSystemMacro(macro, state, options) {
	const number = Number(macro.slice(1));
	if (number === 4109) return state.feed;
	if (MODAL_WORD_NUMBERS[number]) return state[MODAL_WORD_KEYS[MODAL_WORD_NUMBERS[number]]];
	if (number < 5000) return readModalCode(number - 4000, state, options);
	const offset = getOffsetMacro(macro);
	if (offset) return readOffsetMacro(macro, offset, state, options);
	// #5041 is the current position, with tool compensation; KAIJU applies none.
	const axes = getOffsetAxes(options);
	if (axes[number - 5061]) return state.skipPosition?.[axes[number - 5061]];
	const axis = axes[number - 5001] || axes[number - 5041];
	return axis && readWorkPosition(axis, state, options);
}

const WORK_COORDINATE_OPERATIONS = Object.freeze(Object.fromEntries(Object.entries(G_CODE_OPERATION_DEFINITIONS)
	.filter(([, definition]) => definition.coordinateSystem).map(([operation, definition]) => [definition.coordinateSystem, operation])));

// The G code in effect in a modal group, as this machine writes it. Groups are
// FANUC's. Work offsets are group 14 there and 12 on Haas and Mitsubishi; what
// else those two hold (G66/G67) is hardly ever read, so both give the offset.
function readModalCode(group, state, options) {
	const codeOf = operation => getPreferredGCodeBinding(operation, options)?.code;
	const mill = options.machineMode === "mill";
	switch (group) {
		case 1: return state.cannedCycle?.pass ? state.cannedCycle.code : codeOf(state.threading ? G_CODE_OPERATIONS.MOTION_THREADING : MOTION_OPERATIONS_BY_CODE.get(state.motionCode));
		case 2:
			if (!mill) return codeOf(state.spindleMode === "css" ? G_CODE_OPERATIONS.SPINDLE_CSS : G_CODE_OPERATIONS.SPINDLE_FIXED_RPM);
			return codeOf({ xy: G_CODE_OPERATIONS.PLANE_XY, xz: G_CODE_OPERATIONS.PLANE_XZ, yz: G_CODE_OPERATIONS.PLANE_YZ }[state.arcPlane]);
		case 3: return codeOf(state.distanceMode === "incremental" ? G_CODE_OPERATIONS.DISTANCE_INCREMENTAL : G_CODE_OPERATIONS.DISTANCE_ABSOLUTE);
		case 5: return codeOf(FEED_MODE_OPERATIONS[state.feedMode]);
		case 6: return codeOf({ inch: G_CODE_OPERATIONS.UNITS_INCH, mm: G_CODE_OPERATIONS.UNITS_METRIC }[state.programUnits]);
		case 7: return state.cutterCompensation ? Number(state.cutterCompensation.slice(1)) : codeOf(G_CODE_OPERATIONS.COMPENSATION_OFF);
		case 8: return mill ? state.toolLengthCode ?? codeOf(G_CODE_OPERATIONS.TOOL_LENGTH_OFF) : undefined;
		case 9: return mill ? state.cannedCycle ? state.cannedCycle.code : codeOf(G_CODE_OPERATIONS.CYCLE_CANCEL) : undefined;
		case 10: return mill ? codeOf(state.cannedCycleRetractMode === "r" ? G_CODE_OPERATIONS.CYCLE_RETURN_R : G_CODE_OPERATIONS.CYCLE_RETURN_INITIAL) : undefined;
		case 12:
		case 14: return state.extendedWorkOffset ? NaN : codeOf(WORK_COORDINATE_OPERATIONS[state.coordinateSystem]);
		default: return undefined;
	}
}

// The programmed position in the work frame in effect.
function readWorkPosition(axis, state, options) {
	if (state.extendedWorkOffset) return NaN;
	const held = state.axisFrames?.[axis] || state.positionCoordinateSystem || state.coordinateSystem;
	const isPlaced = frame => isFramePlaced(frame, axis, state, options);
	const value = state.position[axis];
	if (!Number.isFinite(value)) return Number.isNaN(value) ? NaN : undefined;
	// Between frames it depends on offsets KAIJU may not have.
	if (held !== state.coordinateSystem && (!isPlaced(held) || !isPlaced(state.coordinateSystem))) return NaN;
	const placed = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(placed, state.coordinateSystem, options);
	return placed.position[axis];
}

// Whether a position in a frame can be placed on the machine along an axis: G53
// itself, or G54-G59 with an offset entered or set by the program, or the shared
// work reference shift. One the program set to a value KAIJU couldn't work out isn't.
function isFramePlaced(frame, axis, state, options) {
	if (frame === "G53") return true;
	if (!WORK_FRAMES.includes(frame) || state.setOffsets[frame + axis] === false) return false;
	return isOffsetKnown(frame, axis, state, options) || Boolean(options.workReferenceShift?.[axis]);
}

// What the system variables need beyond the motion itself.
function noteModalWords(words, state) {
	for (const word of words) {
		if (!Number.isFinite(word.value)) continue;
		const key = MODAL_WORD_KEYS[word.letter];
		if (key) state[key] = word.value;
	}
}

// The frame each axis was last sent to a position in: X can still be where a G54
// move left it after a G28 of Z. UNKNOWN_FRAME for a position KAIJU couldn't read.
function noteAxisFrames(words, matches, state, options) {
	if (findRecognisedCycle(words, state, options)) return;
	let frame = state.extendedWorkOffset ? UNKNOWN_FRAME : state.coordinateSystem;
	let sets = state.distanceMode !== "incremental";
	let axes = AXIS_BY_LETTER;
	for (const { operation } of matches) {
		if (REFERENCE_RETURNS.has(operation) && options.machineMode !== "mill") axes = { ...AXIS_BY_LETTER, ...LATHE_INCREMENTAL_AXES };
		if (REFERENCE_RETURNS.has(operation) || operation === G_CODE_OPERATIONS.RETURN_FROM_REFERENCE) sets = true;
		if (REFERENCE_RETURNS.has(operation) || operation === G_CODE_OPERATIONS.MACHINE_COORDINATE) frame = "G53";
		else if (operation === G_CODE_OPERATIONS.DWELL || operation === G_CODE_OPERATIONS.COORDINATE_SETTING
			|| (operation !== G_CODE_OPERATIONS.POSITION_SET && G_CODE_OPERATION_DEFINITIONS[operation].nonMotion)) return;
	}
	for (const word of words) {
		if (word.setPosition) for (const axis of Object.keys(word.setPosition.machine)) setAxisFrame(state, axis, "G53");
		const axis = axes[word.letter];
		if (axis && sets) setAxisFrame(state, axis, Number.isFinite(word.value) ? frame : UNKNOWN_FRAME);
		// A step from a position that was never given.
		else if (axis && state.position[axis] === undefined) setAxisFrame(state, axis, UNKNOWN_FRAME);
	}
}

const AXIS_BY_LETTER = Object.freeze({ X: "x", Y: "y", Z: "z" });
const UNKNOWN_FRAME = "unknown";

function setAxisFrame(state, axis, frame) {
	if (state.axisFrames[axis] !== frame) state.axisFrames = { ...state.axisFrames, [axis]: frame };
}

// Follows the modal state and position of executed blocks, for the system
// variables MetaExecutionTrace's conditions and assignments read.
function createSystemMacroReader(options) {
	if (getMotionProfileError(options)) return { read: () => undefined, advance() {} };
	options = { ...options };
	const state = makeInitialState(options);
	return {
		read: macro => readSystemMacro(macro, state, options),
		advance(codeLine, macroValues, macroAliases) {
			applyOffsetMacros(codeLine, macroValues, macroAliases, state, options);
			const words = readMotionWords(codeLine, macroValues, macroAliases, options);
			if (!words.length) return;
			applyModalState(words, getMotionCode(words, options), state, options);
			applyPositionUpdate(words, state, options);
			leaveShape(state);
		}
	};
}

function isAsciiLetter(code) {
	return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function parseWords(codeLine, macroValues, macroAliases) {
	const words = parseAllWords(codeLine, macroValues, macroAliases);
	return words.some(word => word.empty) ? words.filter(word => !word.empty) : words;
}

// An address with an empty macro (X#1) is ignored by the control; here it's kept,
// marked `empty`.
function parseAllWords(codeLine, macroValues = new Map(), macroAliases = new Map()) {
	const words = [];
	let index = 0;

	while (index < codeLine.length) {
		if (codeLine[index] === "#") {
			const macro = readMacroToken(codeLine, index);
			if (macro) {
				index = macro.end;
				continue;
			}
		}

		if (codeLine[index] === "[") {
			const expression = readBracketToken(codeLine, index);
			if (expression) {
				if (expression.text[1] === "@") words.push(makeTouchWord(expression, macroValues, macroAliases));
				index = expression.end;
				continue;
			}
		}

		const letter = codeLine[index];

		if (!isAsciiLetter(codeLine.charCodeAt(index))) {
			index++;
			continue;
		}
		let identifierEnd = index + 1;
		while (isAsciiLetter(codeLine.charCodeAt(identifierEnd))) identifierEnd++;
		if (identifierEnd - index > 1) {
			index = identifierEnd;
			continue;
		}

		const valueStart = skipWhitespace(codeLine, index + 1);
		const valueToken = readNumericValueToken(codeLine, valueStart);

		if (!valueToken) {
			index++;
			continue;
		}

		// ",R" (corner rounding) and ",C" (chamfer) are their own addresses,
		// not the arc radius R or the C axis: they keep the comma in `letter`.
		const commaIndex = previousNonSpaceIndex(codeLine, index - 1);
		const commaAddress = commaIndex >= 0 && codeLine[commaIndex] === ",";
		const word = {
			letter: (commaAddress ? "," : "") + letter.toUpperCase(),
			raw: valueToken.text,
			value: NaN,
			start: commaAddress ? commaIndex : index,
			end: valueToken.end
		};
		setWordValue(word, macroValues, macroAliases);
		if (isEmptyValue(valueToken.text, macroValues, macroAliases)) word.empty = true;
		words.push(word);

		index = valueToken.end;
	}

	return words;
}

// K is a length in an arc and a count in a drilling cycle, so ROUND gives it both.
function setWordValue(word, macroValues, macroAliases) {
	word.value = evaluateWordValue(word.letter, word.raw, macroValues, macroAliases);
	if (word.letter === "K" && word.raw.includes("[")) word.count = evaluateNumericExpression(word.raw, macroValues, macroAliases);
	return word;
}

function isEmptyValue(text, macroValues, macroAliases) {
	if (!text.includes("#")) return false;
	const macro = text.replace(/^[-+]\s*/, "");
	return macro[0] === "#" && isVacantMacro(macro, macroValues, macroAliases);
}

// A block's words for motion and modal state: none on a block that is one of the
// machine's own commands (see MetaMachineCommands), or after a macro call.
function readMotionWords(codeLine, macroValues, macroAliases, options) {
	return withoutMachineCommandBlock(withoutCallArguments(parseWords(codeLine, macroValues, macroAliases), options), options);
}

// A block's G and M words, for saying what each means on this machine: the word, the
// operations it has in this block, and whether it's one of the machine's own commands.
// Words that are a call's or a command's arguments aren't codes.
function readCodeWords(codeLine, options) {
	if (getMotionProfileError(options)) return [];
	const isCode = word => (word.letter === "G" || word.letter === "M") && Number.isFinite(word.value);
	const words = parseWords(codeLine);
	const commands = new Set(getMachineCommandWords(words, options));
	const read = readMotionWords(codeLine, undefined, undefined, options).filter(isCode);
	const at = new Map(read.map(word => [word.start, word]));
	return words.filter(word => isCode(word) && (commands.has(word) || at.has(word.start)))
		.map(word => ({
			word,
			machineCommand: commands.has(word),
			...(commands.has(word) && getCommandLabel(`${word.letter}${word.value}`, options).name && { commandName: getCommandLabel(`${word.letter}${word.value}`, options).name }),
			operations: resolveGCodeOperations(words, options).filter(match => match.word === word).map(match => match.operation)
		}));
}

const MACRO_CALL_OPERATIONS = new Set([G_CODE_OPERATIONS.MACRO_CALL, G_CODE_OPERATIONS.MODAL_MACRO_CALL, G_CODE_OPERATIONS.BLOCK_MACRO_CALL]);

// Words after G65 or G66 are arguments: an F there sets no feed, a T no tool.
function withoutCallArguments(words, options) {
	if (words.length < 2) return words;
	const call = resolveGCodeOperations(words, options).find(match => MACRO_CALL_OPERATIONS.has(match.operation));
	return call ? words.slice(0, words.indexOf(call.word) + 1) : words;
}

// The machine's own commands in this executed block. Trace assumes an unknown
// macro is zero; such a value stays unresolved here.
function readMachineCommands(allWords, options, macroValues, macroAliases) {
	const assumptions = options.executionTrace && options.executionTrace.assumptions;
	return describeMachineCommands(allWords, options, raw => Boolean(assumptions && assumptions.size)
		&& getExpressionMacroReferences(raw, macroValues, macroAliases).some(macro => {
			const resolved = resolveMacroAlias(macro, macroAliases);
			return assumptions.has(resolved) && macroValues.get(resolved) === 0;
		}));
}

// Comments and angle-bracket text are masked everywhere; on machines where ";"
// starts a comment, so is everything after it.
function maskCodeLine(line, options = {}) {
	const protectedMasked = keepTouch(maskProtectedRanges(line), line, options);
	const masked = options && options.blockDelete === true ? maskDeletedBlock(protectedMasked) : protectedMasked;
	return options && options.semicolonMode === "comment" ? maskSemicolonComment(masked) : masked;
}

// A skip move's comment can say where the probe touches, (TOUCH {-3.2}) or
// (TOUCH [@-3.2]). It stays in the masked block, as [@-3.2] where the comment was.
function keepTouch(masked, line, options) {
	const found = findTouch(masked, line, options);
	if (!found) return masked;
	const kept = `[@${found.text}]`;
	return masked.slice(0, found.commentEnd + 1 - kept.length) + kept + masked.slice(found.commentEnd + 1);
}

function findTouch(masked, line, options) {
	const found = findCommentValue(line);
	return found && TOUCH_VALUE.test(found.text) && getSkipCodeTest(options).test(masked) ? found : undefined;
}

// Where a line's touch value is written, { start, end }, for a reader of its macros.
function getTouchRange(line, options = {}) {
	return line.includes("(") ? findTouch(maskProtectedRanges(line), line, options) : undefined;
}

// Not a note in braces: a number, macro or expression, after an optional axis.
const TOUCH_VALUE = /^\s*(?:[XYZ]\s*)?[-+]?\s*(?:[\d.#[]|[A-Z]+\[)/i;
const skipCodeTests = new Map();

function getSkipCodeTest(options) {
	const code = getMotionProfileError(options) ? undefined : getPreferredGCodeBinding(G_CODE_OPERATIONS.MOTION_SKIP, options)?.code;
	if (!skipCodeTests.has(code)) {
		skipCodeTests.set(code, code === undefined ? /(?!)/ : new RegExp(`G\\s*0*${String(code).replace(".", "\\.")}(?!\\d|\\.\\d*[1-9])`, "i"));
	}
	return skipCodeTests.get(code);
}

function makeTouchWord(token, macroValues, macroAliases) {
	const [, axis, text] = /^\[@\s*([XYZ])?([^]*)\]$/i.exec(token.text);
	const macro = /^\s*([-+]?#\w+)\s*$/.exec(text);
	const raw = macro ? macro[1] : `[${text}]`;
	return {
		letter: "@", raw, start: token.start, end: token.end,
		value: evaluateNumericExpression(raw, macroValues, macroAliases),
		...(axis ? { axis: axis.toLowerCase() } : {}),
		...(isEmptyValue(raw, macroValues, macroAliases) ? { empty: true } : {})
	};
}

function previousNonSpaceIndex(text, index) {
	while (index >= 0 && /\s/.test(text[index])) index--;
	return index;
}

function skipWhitespace(text, index) {
	while (index < text.length && /\s/.test(text[index])) {
		index++;
	}

	return index;
}

function readBracketToken(text, start) {
	let depth = 0;

	for (let index = start; index < text.length; index++) {
		if (text[index] === "[") {
			depth++;
			continue;
		}

		if (text[index] === "]") {
			depth--;

			if (depth === 0) {
				return {
					text: text.slice(start, index + 1),
					end: index + 1
				};
			}
		}
	}

	return undefined;
}

function getMotionCode(words, options = {}) {
	let motionCode;

	for (const match of resolveGCodeOperations(words, options)) {
		const definition = G_CODE_OPERATION_DEFINITIONS[match.operation];
		if (!definition || !Number.isFinite(definition.motionCode)) continue;
		// A skip move (G31) takes its block, whatever else is in it.
		if (definition.oneBlock) return definition.motionCode;
		motionCode = definition.motionCode;
	}

	return motionCode;
}

// The motion code a block moves at: its own, or the one still on. FANUC makes a G53
// without its own a rapid, and the one still on is back in the next block. With
// `g53Motion` at "modal" (Mitsubishi) it moves at the rapid or cutting feed that is on,
// and never on an arc.
function getActiveMotionCode(words, motionCode, state, options) {
	// A mirror image turns an arc the other way.
	if (Number.isFinite(state && state.transformMotionCode)) return state.transformMotionCode;
	if (Number.isFinite(motionCode)) return motionCode;
	if (!hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options)) return state.motionCode;
	return options.g53Motion !== "modal" ? 0 : state.motionCode === 2 || state.motionCode === 3 ? 1 : state.motionCode;
}

function getMotionCodeForGCode(gCode, options = {}) {
	if (getMotionProfileError(options)) return undefined;
	const value = Number(gCode);
	return Number.isFinite(value) ? getMotionCode([{ letter: "G", value }], options) : undefined;
}

function getMotionDisplayWords(options = {}) {
	return {
		rapid: getGCodeWordForOperation(G_CODE_OPERATIONS.MOTION_RAPID, options) || "Rapid",
		cutting: [
			G_CODE_OPERATIONS.MOTION_LINEAR,
			G_CODE_OPERATIONS.MOTION_ARC_CW,
			G_CODE_OPERATIONS.MOTION_ARC_CCW
		].map(operation => getGCodeWordForOperation(operation, options)).filter(Boolean)
	};
}

function isSkipMove(words, options) {
	return hasGCodeOperation(words, G_CODE_OPERATIONS.MOTION_SKIP, options);
}

function getMotionWord(motionCode, options, words = [], threading = false) {
	const operation = isSkipMove(words, options) ? G_CODE_OPERATIONS.MOTION_SKIP
		: threading ? G_CODE_OPERATIONS.MOTION_THREADING : MOTION_OPERATIONS_BY_CODE.get(motionCode);
	return operation ? getGCodeWordForOperation(operation, options) : undefined;
}

const FEED_MODE_OPERATIONS = Object.freeze({
	perMinute: G_CODE_OPERATIONS.FEED_PER_MINUTE,
	perRev: G_CODE_OPERATIONS.FEED_PER_REVOLUTION,
	inverseTime: G_CODE_OPERATIONS.FEED_INVERSE_TIME
});

const PLANE_OPERATIONS = Object.freeze({ xy: G_CODE_OPERATIONS.PLANE_XY, xz: G_CODE_OPERATIONS.PLANE_XZ, yz: G_CODE_OPERATIONS.PLANE_YZ });

function getFeedModeWord(feedMode, options) {
	return getGCodeWordForOperation(FEED_MODE_OPERATIONS[feedMode], options);
}

function applyModalState(words, motionCode, state, options = {}) {
	enterShape(words, state);
	state.transformMotionCode = undefined;
	state.cycleSites = undefined;
	const orientation = options.machineMode === "mill" ? applyMillTransforms(words, motionCode, state, options) : undefined;
	const workOffsetEvent = applyModalWords(words, motionCode, state, options);
	if (options.machineMode === "mill") noteRotaryMove(words, motionCode, state, options, orientation);
	else readPlainCorner(words, state, options);
	return workOffsetEvent;
}

// Rotation, scaling, mirror image, polar coordinates and the tilted plane: the block's words
// become where the tool goes. What can't be applied is kept in `state.refusedTransforms`, so
// that every move after it says so. Returns the turn a G53.1 makes, if any.
function applyMillTransforms(words, motionCode, state, options) {
	const held = state.lastTransformWarnings;
	state.lastTransformWarnings = [];
	state.refusedHere = undefined;
	const matches = resolveGCodeOperations(words, options);
	if (!held.length && !state.tiltedPlane && !state.tiltingPlane && !matches.some(isTransformMatch) && passesUnchanged(motionCode, state)) {
		state.blockTransformWarnings = state.lastTransformWarnings;
		return undefined;
	}
	const tilted = applyTiltedPlaneBlock(words, matches, state, options);
	const tx = transformBlockWords(words, motionCode, matches, state, options, {
		isRuntimeCycle: operation => Boolean(getRuntimeCycle(operation)),
		isOnceCycle: operation => getRuntimeCycle(operation)?.runs === "once",
		isFullCircle: () => hasMotionAxisWords(words, options, state) && !words.some(word => "XYZUVW".includes(word.letter)),
		getPosition: blockMatches => getPositionInFrame(blockMatches, state, options),
		getCycleRepeats: (blockWords, blockMatches) => getCycleRepeats(blockWords, blockMatches, state)
	});
	state.transformMotionCode = tx.transformMotionCode;
	state.cycleSites = tx.sites;
	if (tx.lost) {
		state.position = { ...state.position, ...Object.fromEntries(tx.lost.map(axis => [axis, NaN])) };
		state.positionLostAt = Object.values(state.activeTransforms)[0] || metaText("a coordinate transform");
	}
	state.lastTransformWarnings.push(...tx.warnings);
	noteRefusedTransforms(matches, [...(tilted?.refused || []), ...tx.refused], state);
	// The block's own, for the marker and Alert.
	state.blockTransformWarnings = state.lastTransformWarnings;
	state.lastTransformWarnings = [...new Set([...held, ...state.lastTransformWarnings])];
	return tilted?.orientation;
}

const isTransformMatch = ({ operation }) => Boolean(G_CODE_OPERATION_DEFINITIONS[operation].transform)
	|| operation === G_CODE_OPERATIONS.TOOL_AXIS_TO_PLANE || operation === G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP;

function noteRefusedTransforms(matches, refused, state) {
	const kinds = { ...state.refusedTransforms };
	for (const match of matches) {
		const { transform, transformOn } = G_CODE_OPERATION_DEFINITIONS[match.operation];
		if (!transform) continue;
		delete kinds[transform];
		if (transform === "rotation" && !transformOn) delete kinds.tiltedPlane;
		if (!refused.includes(transform) || !transformOn) continue;
		kinds[transform] = formatMatchedWord(match);
		state.refusedHere = match;
	}
	state.refusedTransforms = kinds;
}

// The tool's position in the frame a block with these codes is in.
function getPositionInFrame(matches, state, options) {
	const frame = matches.map(({ operation }) => G_CODE_OPERATION_DEFINITIONS[operation].coordinateSystem).findLast(Boolean) || state.coordinateSystem;
	const placed = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(placed, frame, options);
	return placed.position;
}

// How many holes a cycle block makes: its K or L, unless the cycle reads that letter itself.
function getCycleRepeats(words, matches, state) {
	const entry = matches.map(({ operation }) => getRuntimeCycle(operation)).findLast(Boolean) || (state.cannedCycle && getCannedCycle(state.cannedCycle.id));
	const word = ["L", "K"].filter(letter => !(entry?.letters || "").includes(letter)).map(letter => lastWord(words, letter)).find(Boolean);
	const count = word ? getRepeats(word) : 1;
	return Number.isInteger(count) ? count : 1;
}

// ---- Where the tool is on the part (mill) --------------------------------------
// `state.position` is what the program's X, Y and Z say. Usually that is where the machine's
// slides have the tool. Under G43.4 it is the tip's place on the part, and in a tilted plane
// (G68.2) its place in that plane. G53 is always the slides. The part is drawn as it lies
// with every rotary axis at 0, so when the table turns, the tool is drawn going around it.

const ROTARY_LETTERS = Object.freeze(["A", "B", "C"]);
const kinematicsByAxes = new WeakMap();

// The machine page's rotary axes, or null.
function getKinematics(options) {
	const axes = options && options.machineMode === "mill" ? options.rotaryAxes : undefined;
	if (!Array.isArray(axes) || !axes.length) return null;
	if (!kinematicsByAxes.has(axes)) kinematicsByAxes.set(axes, createKinematics(axes));
	return kinematicsByAxes.get(axes);
}

// [A, B, C]. One the program never gave is at 0, as everywhere, and NaN is one that isn't known.
function getRotaryAngleArray(angles, kinematics) {
	return ROTARY_LETTERS.map((letter, index) => !kinematics.hasIndex(index) || !angles || !Object.hasOwn(angles, letter) ? 0
		: Number.isFinite(angles[letter]) ? angles[letter] : NaN);
}

const knownAngles = angles => angles.map(angle => Number.isFinite(angle) ? angle : 0);

function getFrameOriginOffset(frame, options) {
	const offset = getWorkFrameDisplayOffset(frame, options);
	const machine = getWorkFrameDisplayOffset("G53", options);
	return ["x", "y", "z"].map(axis => (offset[axis] || 0) - (machine[axis] || 0));
}

// How the program's coordinates are placed now.
function getPlacementMode(state, options) {
	const kinematics = getKinematics(options);
	return {
		tiltedPlane: state.tiltedPlane, tcp: Boolean(state.tcp), kinematics,
		angles: kinematics ? knownAngles(getRotaryAngleArray(state.rotaryAngles, kinematics)) : undefined,
		toolLength: state.toolLengths?.[state.toolLengthOffset]
	};
}

const isPlainMode = ({ tiltedPlane, tcp, kinematics, angles }) => !tiltedPlane && !(tcp && kinematics && kinematics.isTurned(angles));

// A position in a frame as the machine's slides have it, and back. Null where a turned head
// needs a tool length KAIJU doesn't know.
function toSlides(point, frame, mode, options) {
	if (frame === "G53") return point;
	const origin = getFrameOriginOffset(frame, options);
	const placed = (mode.tiltedPlane ? tiltedToFrame(mode.tiltedPlane, point) : point).map((value, index) => value + origin[index]);
	return mode.kinematics && (mode.tiltedPlane || mode.tcp) ? mode.kinematics.slidesFromPart(placed, mode.angles, mode.toolLength) : placed;
}

function fromSlides(slides, frame, mode, options) {
	if (!slides || frame === "G53") return slides;
	const origin = getFrameOriginOffset(frame, options);
	const placed = mode.kinematics && (mode.tiltedPlane || mode.tcp) ? mode.kinematics.partFromSlides(slides, mode.angles, mode.toolLength) : slides;
	if (!placed) return null;
	const point = placed.map((value, index) => value - origin[index]);
	return mode.tiltedPlane ? tiltedFromFrame(mode.tiltedPlane, point) : point;
}

const toPointArray = position => ["x", "y", "z"].map(axis => position[axis]);

// A point of a move as the slides have it, or the point itself where that isn't known.
function toSlidesPoint(point, frame, state, options) {
	const slides = toSlides(["x", "y", "z"].map(axis => point[axis] || 0), frame, getPlacementMode(state, options), options);
	return slides ? { ...point, x: slides[0], y: slides[1], z: slides[2] } : point;
}

// Sets a position worked out from the slides. One that needs an axis nobody knows is lost.
function setPlacedPosition(state, point, lostAt) {
	const isKnown = point && point.every(Number.isFinite);
	const values = isKnown ? point : ["x", "y", "z"].map(axis => state.position[axis] === undefined ? undefined : NaN);
	state.position = { ...state.position, x: values[0], y: values[1], z: values[2] };
	if (!isKnown && values.some(Number.isNaN)) state.positionLostAt = lostAt;
}

// Runs `change`, which places the program's coordinates another way, and reads the tool's
// position again: the slides stay where they are.
function keepSlides(state, options, lostAt, change) {
	const frame = state.positionCoordinateSystem || state.coordinateSystem;
	const before = getPlacementMode(state, options);
	const slides = frame === "G53" ? undefined : toSlides(toPointArray(state.position), frame, before, options);
	change();
	const after = getPlacementMode(state, options);
	if (frame === "G53" || isPlainMode(before) && isPlainMode(after)) return;
	setPlacedPosition(state, fromSlides(slides, frame, after, options), lostAt);
}

// How a move in a frame is placed on the part, for `estimate.placement`: undefined when its
// coordinates are already the part's. `from` and `to` are the angles at its ends.
function getPlacement(state, options, frame, from = state.rotaryAngles) {
	if (options.machineMode !== "mill") return undefined;
	const mode = getPlacementMode(state, options);
	const { kinematics } = mode;
	const tiltedPlane = frame === "G53" ? null : mode.tiltedPlane;
	if (!kinematics && !tiltedPlane) return undefined;
	const start = kinematics && getRotaryAngleArray(from, kinematics);
	const end = kinematics && getRotaryAngleArray(state.rotaryAngles, kinematics);
	return {
		tiltedPlane, kinematics, tcp: mode.tcp, toolLength: mode.toolLength,
		onSlides: Boolean(kinematics) && !tiltedPlane && (frame === "G53" || !mode.tcp),
		origin: getFrameOriginOffset(frame, options),
		...(kinematics ? {
			from: knownAngles(start), to: knownAngles(end),
			unknown: ROTARY_LETTERS.filter((_, index) => Number.isNaN(start[index]) || Number.isNaN(end[index]))
		} : {})
	};
}

const isTurning = placement => Boolean(placement?.kinematics) && placement.from.some((angle, index) => Math.abs(angle - placement.to[index]) > 1e-9);

function getAnglesAt(placement, fraction = 1) {
	return placement.to.map((angle, index) => fraction >= 1 ? angle : placement.from[index] + (angle - placement.from[index]) * fraction);
}

// A point of a move on the part, in the move's frame. `point.at` is how far along the move
// it is, where the rotary axes turn during it.
function placePoint(point, placement) {
	if (!placement) return point;
	const values = [point.x || 0, point.y || 0, point.z || 0];
	let placed;
	if (placement.tiltedPlane) placed = tiltedToFrame(placement.tiltedPlane, values);
	else if (placement.onSlides) {
		const angles = getAnglesAt(placement, point.at);
		const part = placement.kinematics.isTurned(angles)
			? placement.kinematics.partFromSlides(values.map((value, index) => value + placement.origin[index]), angles, placement.toolLength) : null;
		placed = part && part.map((value, index) => value - placement.origin[index]);
	}
	return placed ? { ...point, x: placed[0], y: placed[1], z: placed[2] } : point;
}

// While a rotary axis turns, a straight move is a curve on the part: a point every 2 degrees
// or closer.
function samplePlacedPath(points, placement) {
	if (!placement?.onSlides || !isTurning(placement) || points.length < 2) return points;
	const degrees = Math.max(...placement.from.map((angle, index) => Math.abs(angle - placement.to[index])));
	// A long move with a small turn bends too: this keeps it within a 5000th of its length.
	const steps = Math.min(512, Math.max(2, Math.ceil(degrees / 2), Math.ceil(Math.sqrt(degrees * 21.8))));
	const isArc = points.length > 4;
	const lengths = points.slice(1).map((point, index) => Math.hypot(...["x", "y", "z"].map(axis => (point[axis] || 0) - (points[index][axis] || 0))));
	const total = lengths.reduce((sum, length) => sum + length, 0);
	const ends = [0];
	for (const [index, length] of lengths.entries()) ends.push(total > 0 ? ends[index] + length / total : (index + 1) / lengths.length);
	ends[ends.length - 1] = 1;
	if (isArc && points.length > steps) return points.map((point, index) => ({ ...point, at: ends[index] }));
	const fractions = [...new Set([...ends, ...Array.from({ length: steps + 1 }, (_, index) => index / steps)])].sort((a, b) => a - b);
	let segment = 0;
	return fractions.map(at => {
		while (segment < lengths.length - 1 && at > ends[segment + 1]) segment++;
		const span = ends[segment + 1] - ends[segment];
		const t = span > 0 ? (at - ends[segment]) / span : 1;
		const mixed = { ...points[segment + 1] };
		for (const axis of ["x", "y", "z"]) mixed[axis] = interpolateAxis(points[segment][axis], points[segment + 1][axis], t);
		return { ...mixed, at };
	});
}

// Which way the tool points along a move that turns it, at least every 10 degrees.
function sampleToolAxis(placement) {
	const degrees = Math.max(...placement.from.map((angle, index) => Math.abs(angle - placement.to[index])));
	const steps = Math.min(72, Math.max(1, Math.ceil(degrees / 10)));
	return Array.from({ length: steps + 1 }, (_, index) => placement.kinematics.toolAxis(getAnglesAt(placement, index / steps)));
}

// Which way the tool points on the part, where that is known.
function getToolAxes(placement, state) {
	if (state.toolAxisLost) return {};
	if (placement?.kinematics && !placement.unknown.length) {
		const { kinematics, from, to, tcp } = placement;
		return { toolAxis: kinematics.toolAxis(to), ...(isTurning(placement) ? { toolAxisPath: sampleToolAxis(placement) } : {}), rotary: { from, to, tcp } };
	}
	// Without the machine's axes, G53.1 still says so.
	return state.tiltedPlane && state.isOriented && !placement?.kinematics ? { toolAxis: [...state.tiltedPlane.turn[2]] } : {};
}

function describePlacement(placement, state, machineCoordinate) {
	const warnings = [];
	if (state.tiltedPlane && machineCoordinate && !placement?.kinematics) warnings.push(metaText("KAIJU doesn't know this machine's rotary axes, so it draws this machine position as if none had turned. Set Rotary axes on the machine page."));
	if (!placement?.kinematics) return warnings;
	if (placement.unknown.length) warnings.push(metaText("The angle of {0} isn't known here, so this move is drawn as if it were at 0.", placement.unknown.join(" and ")));
	const needsLength = placement.onSlides && !Number.isFinite(placement.toolLength)
		&& placement.kinematics.head.some(joint => placement.to[joint.letter] !== 0 || placement.from[joint.letter] !== 0);
	if (needsLength) warnings.push(metaText("With the head turned, where the tip is depends on the tool's length, which KAIJU doesn't know. This move is drawn at its programmed X, Y and Z. G10 L10 in the program gives the length."));
	return warnings;
}

function switchToolLength(tcp, offset, word, state, options) {
	if (Boolean(state.tcp) === tcp && state.toolLengthOffset === offset) return;
	const change = () => { Object.assign(state, { tcp, toolLengthOffset: offset }); };
	// Until its first H the length isn't known, so there is nothing to keep.
	if (Boolean(state.tcp) === tcp && !Number.isFinite(state.toolLengths?.[state.toolLengthOffset])) change();
	else keepSlides(state, options, word, change);
}

// G68.2, G68.4, G53.1, G53.6 and the G69 that ends them. Returns { refused } for a plane that
// isn't applied, or { orientation } for the turn of a G53.1.
function applyTiltedPlaneBlock(words, matches, state, options) {
	const find = operation => matches.find(match => match.operation === operation);
	const tilt = find(G_CODE_OPERATIONS.TILTED_PLANE_ON) || find(G_CODE_OPERATIONS.TILTED_PLANE_COMPOSE);
	if (tilt) return applyTiltedPlane(words, tilt, state, options);
	const orient = find(G_CODE_OPERATIONS.TOOL_AXIS_TO_PLANE) || find(G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP);
	if (orient) return orientToPlane(orient, state, options);
	if (find(G_CODE_OPERATIONS.ROTATION_OFF)) {
		state.tiltingPlane = null;
		state.isOriented = false;
		state.toolAxisLost = false;
		if (state.tiltedPlane) keepSlides(state, options, formatMatchedWord(find(G_CODE_OPERATIONS.ROTATION_OFF)), () => { state.tiltedPlane = null; });
	}
	return undefined;
}

function applyTiltedPlane(words, match, state, options) {
	const word = formatMatchedWord(match);
	const refuse = message => {
		state.tiltingPlane = null;
		state.lastTransformWarnings.push(message);
		return { refused: ["tiltedPlane"] };
	};
	const readVal = letter => lastWord(words, letter)?.value;
	const unresolved = words.find(({ letter, value }) => "PQRXYZIJK".includes(letter) && !Number.isFinite(value));
	if (unresolved) return refuse(metaText("{0}: its {1} couldn't be worked out.", word, unresolved.letter));
	const compose = match.operation === G_CODE_OPERATIONS.TILTED_PLANE_COMPOSE;
	const cfg = { multiple: true, untilted: true, ...(options.tiltedPlane || {}) };
	const form = readVal("P") ?? 0;
	const q = readVal("Q");
	const r = readVal("R");
	const xyz = ["X", "Y", "Z"].map(letter => readVal(letter) ?? 0);
	const ijk = ["I", "J", "K"].map(letter => readVal(letter) ?? 0);
	const pending = state.tiltingPlane;
	if (!pending && compose && !state.tiltedPlane) return refuse(metaText("G68.4 requires an active tilted working plane (G68.2)."));
	if (!pending && !compose && state.tiltedPlane && !cfg.multiple) return refuse(metaText("New tilted working plane while one is active requires FANUC MTW."));
	// P2 and P3 take several blocks. Until the last one, nothing is tilted.
	const waitFor = next => {
		state.tiltingPlane = next;
		return { refused: ["tiltedPlane"] };
	};

	let result;
	let origin = xyz;
	if (form === 0) {
		if (!cfg.untilted && ijk.every(value => value === 0)) return refuse(metaText("G68.2 with I0 J0 K0 requires FANUC ATW."));
		result = { turn: buildTiltedP0(ijk) };
	} else if (form === 1) {
		result = buildTiltedP1(q, ijk);
	} else if (form === 2) {
		if (![0, 1, 2, 3].includes(q)) return refuse(metaText("G68.2 P2 expects Q0 to Q3."));
		const plane = pending?.form === 2 ? { ...pending, points: [...pending.points] } : { compose, form: 2, shift: [0, 0, 0], r: undefined, points: [] };
		if (r !== undefined) plane.r = r;
		if (q === 0) plane.shift = xyz;
		else plane.points[q - 1] = xyz;
		if (q < 3) return waitFor(plane);
		if (!plane.points[0] || !plane.points[1]) return refuse(metaText("G68.2 P2 Q3 needs the points of Q1 and Q2 before it."));
		result = buildTiltedP2(plane.points, plane.r);
		if (!result.warning) origin = tiltedToFrame({ origin: plane.points[0], turn: result.turn }, plane.shift);
	} else if (form === 3) {
		if (q === 1) return waitFor({ compose, form: 3, origin: xyz, xDir: ijk });
		if (q !== 2 || pending?.form !== 3) return refuse(metaText("G68.2 P3 expects Q1 followed by Q2."));
		result = buildTiltedP3(pending.xDir, ijk);
		origin = pending.origin;
	} else if (form === 4) {
		result = buildTiltedP4(ijk);
	} else {
		return refuse(metaText("G68.2 P{0} is not a supported form (P0 to P4).", form));
	}
	if (result.warning) return refuse(result.warning);

	const plane = { origin, turn: result.turn, frame: state.coordinateSystem };
	keepSlides(state, options, word, () => {
		state.tiltingPlane = null;
		state.isOriented = false;
		state.toolAxisLost = false;
		state.tiltedPlane = compose && state.tiltedPlane ? composeTilted(state.tiltedPlane, plane) : plane;
	});
	return undefined;
}

// G53.1 turns the rotary axes until the tool is square to the plane, with the slides still.
// G53.6 does it with the tip still.
function orientToPlane(match, state, options) {
	const word = formatMatchedWord(match);
	const warn = message => { state.lastTransformWarnings.push(message); };
	if (!state.tiltedPlane) {
		warn(metaText("{0} requires an active tilted working plane (G68.2).", word));
		return undefined;
	}
	const kinematics = getKinematics(options);
	state.isOriented = true;
	state.toolAxisLost = false;
	if (!kinematics) {
		warn(metaText("KAIJU doesn't know this machine's rotary axes. The moves in the tilted plane are drawn where they are on the part, but not how {0} turns the machine, so the first move after G69 can start in the wrong place. Set Rotary axes on the machine page.", word));
		return undefined;
	}
	const current = knownAngles(getRotaryAngleArray(state.rotaryAngles, kinematics));
	const solved = kinematics.orient(state.tiltedPlane.turn[2], current);
	const describe = angles => ROTARY_LETTERS.filter((_, index) => kinematics.hasIndex(index)).map(letter => `${letter}${Number(angles[ROTARY_LETTERS.indexOf(letter)].toFixed(3))}`).join(" ");
	if (solved.error) {
		state.toolAxisLost = true;
		warn(solved.error === "notTwoAxes" ? metaText("{0} isn't worked out: it needs a machine with two rotary axes, set on the machine page.", word)
			: solved.error === "beyondTravel" ? metaText("{0} isn't worked out: this machine only reaches the tilted plane beyond the travel of a rotary axis.", word)
				: metaText("{0} isn't worked out: this machine's rotary axes can't point the tool square to the tilted plane.", word));
		return undefined;
	}
	if (solved.other) warn(metaText("{0} can turn to {1} or {2}, which are equally near. KAIJU uses {1}, but the control may take the other. On the part the tool points the same way.", word, describe(solved.angles), describe(solved.other)));
	const from = { ...state.rotaryAngles };
	const turn = () => {
		state.rotaryAngles = { ...state.rotaryAngles, ...Object.fromEntries(ROTARY_LETTERS.filter((_, index) => kinematics.hasIndex(index)).map(letter => [letter, solved.angles[ROTARY_LETTERS.indexOf(letter)]])) };
	};
	const keepsTip = match.operation === G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP;
	// Straight after a G53 the position is the slides', and the tip is what stays here.
	rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, options);
	if (keepsTip) turn();
	else keepSlides(state, options, word, turn);
	return { orientation: { from, word, keepsTip } };
}

function applyModalWords(words, motionCode, state, options) {
	settleUnsureAxes(state, options);
	state.lastWords = words;
	noteModalWords(words, state);
	const sWord = lastWord(words, "S");
	const fWord = lastWord(words, "F");
	const feedBefore = state.feed;
	let hasRpmLimit = false;
	let cycleMatch;
	let coordinateSetting;
	const previousFrame = state.positionCoordinateSystem || state.coordinateSystem;
	const previousFeedMode = state.feedMode;
	let cancelCycle = Number.isFinite(motionCode);
	let modalMotionCode = motionCode;

	const matches = resolveGCodeOperations(words, options);
	// Another tool, whose length its own H gives.
	if (options.machineMode === "mill" && hasMCode(words, 6)) state.toolLengthOffset = undefined;
	for (const match of matches) {
		const definition = G_CODE_OPERATION_DEFINITIONS[match.operation];
		if (state.isWritten && definition.notSimulated === "call") state.leavesFlow = true;
		if (definition.coordinateSystem) {
			state.coordinateSystem = definition.coordinateSystem;
			state.extendedWorkOffset = false;
		}
		// As written: G54.1 P2.
		if (definition.extendedWorkOffset) state.extendedWorkOffset = [formatMatchedWord(match), ...words.filter(word => word.letter === "P").map(word => `P${Number.isFinite(word.value) ? word.value : word.raw}`)].join(" ");
		if (definition.programUnits) changeProgramUnits(definition.programUnits, state);
		if (definition.compensation) state.cutterCompensation = definition.compensation === "on" ? formatMatchedWord(match) : undefined;
		if (definition.toolLength) {
			state.toolLengthCode = match.code;
			if (options.machineMode === "mill") {
				const isTcp = match.operation === G_CODE_OPERATIONS.TOOL_CENTRE_POINT_1 || match.operation === G_CODE_OPERATIONS.TOOL_CENTRE_POINT_2;
				// G49 leaves the H as it was: the tool in the spindle is still as long.
				const offset = definition.toolLength === "on" ? lastWord(words, "H")?.value ?? state.toolLengthOffset : state.toolLengthOffset;
				switchToolLength(isTcp, offset, formatMatchedWord(match), state, options);
			}
		}
		if (getRuntimeCycle(match.operation)) cycleMatch = match;
		if (definition.oneBlock) modalMotionCode = getMotionCode(words.filter(word => word !== match.word), options);
		else if (Number.isFinite(definition.motionCode)) state.threading = match.operation === G_CODE_OPERATIONS.MOTION_THREADING;
		// Modal transforms, by the word that turned each on.
		if (definition.transform) {
			const active = { ...(state.activeTransforms || {}) };
			if (definition.transformOn) active[definition.transform] = formatMatchedWord(match);
			else {
				delete active[definition.transform];
				if (definition.transform === "rotation") delete active.tiltedPlane;
			}
			state.activeTransforms = active;
		}
		switch (match.operation) {
			case G_CODE_OPERATIONS.COORDINATE_SETTING: coordinateSetting = match; break;
			case G_CODE_OPERATIONS.DISTANCE_ABSOLUTE: state.distanceMode = "absolute"; break;
			case G_CODE_OPERATIONS.DISTANCE_INCREMENTAL: state.distanceMode = "incremental"; break;
			case G_CODE_OPERATIONS.ARC_CENTER_ABSOLUTE: state.arcCenterMode = "absolute"; break;
			case G_CODE_OPERATIONS.ARC_CENTER_INCREMENTAL: state.arcCenterMode = "incremental"; break;
			case G_CODE_OPERATIONS.FEED_PER_MINUTE: state.feedMode = "perMinute"; state.isFeedModeProgrammed = true; break;
			case G_CODE_OPERATIONS.FEED_PER_REVOLUTION: state.feedMode = "perRev"; state.isFeedModeProgrammed = true; break;
			case G_CODE_OPERATIONS.FEED_INVERSE_TIME: state.feedMode = "inverseTime"; break;
			case G_CODE_OPERATIONS.CYCLE_RETURN_INITIAL: state.cannedCycleRetractMode = "initial"; break;
			case G_CODE_OPERATIONS.CYCLE_RETURN_R: state.cannedCycleRetractMode = "r"; break;
			case G_CODE_OPERATIONS.PLANE_XY: state.arcPlane = "xy"; break;
			case G_CODE_OPERATIONS.PLANE_XZ: state.arcPlane = "xz"; break;
			case G_CODE_OPERATIONS.PLANE_YZ: state.arcPlane = "yz"; break;
			case G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE: enablePolarInterpolation(state, options); break;
			case G_CODE_OPERATIONS.POLAR_INTERPOLATION_DISABLE: disablePolarInterpolation(state, options); break;
			case G_CODE_OPERATIONS.CYLINDRICAL_INTERPOLATION: setCylindricalInterpolation(words, match, state, options); break;
			case G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE:
			case G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE:
				if (!state.liveTool) state.liveToolRpm = state.spindleMode === "fixed" ? state.rpm : undefined;
				state.liveTool = formatDialectWord(match.word.value, match.word.letter);
				break;
			case G_CODE_OPERATIONS.SPINDLE_STOP:
				if (stopsLiveTool(options)) state.liveTool = undefined;
				break;
			// S and feed per rev are for whichever was started last.
			case G_CODE_OPERATIONS.LIVE_TOOL_STOP:
			case G_CODE_OPERATIONS.SPINDLE_CLOCKWISE:
			case G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE: state.liveTool = undefined; break;
			case G_CODE_OPERATIONS.C_AXIS_ENABLE:
				state.cAxisMode = true;
				break;
			case G_CODE_OPERATIONS.C_AXIS_DISABLE:
				state.cAxisMode = false;
				if (options.cAxisResetOnDisable !== false) state.position.c = 0;
				if (state.polarInterpolation && options.cAxisResetOnDisable !== false) state.polarPreviousC = 0;
				break;
			case G_CODE_OPERATIONS.CYCLE_CANCEL: cancelCycle = true; break;
			case G_CODE_OPERATIONS.SPINDLE_CSS: state.spindleMode = "css"; break;
			case G_CODE_OPERATIONS.SPINDLE_FIXED_RPM:
				if (state.spindleMode === "css" && !sWord) state.rpm = getSpindleRpmHere(state, options);
				state.spindleMode = "fixed";
				break;
			case G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT:
				hasRpmLimit = Number.isFinite(match.argument);
				if (hasRpmLimit) state.rpmLimit = match.argument;
				break;
		}
	}

	noteSpindleCommands(words, motionCode, matches, state, options);
	if (state.liveTool || state.polarInterpolation || state.cylinder || state.cAxisMode) state.usesMillTurn = true;
	updateRecognisedCycle(matches, motionCode, state);
	noteAxisFrames(words, matches, state, options);
	// Zero is the same place in either.
	if (state.programUnits && !state.positionUnits && words.some(word => "XYZUVW".includes(word.letter) && word.value !== 0) && !isDwellLine(words, options)) state.positionUnits = state.programUnits;

	if (sWord && Number.isFinite(sWord.value) && !hasRpmLimit) {
		if (state.liveTool) {
			state.liveToolRpm = sWord.value;
		} else if (state.spindleMode === "css") {
			state.cssSurfaceSpeed = sWord.value;
		} else {
			state.rpm = sWord.value;
		}
	}

	// An inverse time F is for its own block only, and isn't a feed rate.
	if (state.feedMode === "inverseTime" || previousFeedMode === "inverseTime") state.feed = undefined;
	if (fWord && Number.isFinite(fWord.value)) {
		state.feed = fWord.value;
	}

	if (REPORT_MOTION_CODES.has(modalMotionCode)) {
		state.motionCode = modalMotionCode;
	}

	// Haas: M24 ends G76 and G92 threads without a pull-out, until M23.
	if ((hasMCode(words, 23) || hasMCode(words, 24)) && isHaasLathe(options)) state.threadPullOutOff = hasMCode(words, 24);

	if (coordinateSetting) return applyWorkOffsetWrite(words, coordinateSetting, previousFrame, state, options);
	const frameShift = matches.find(match => FRAME_SHIFTS.has(match.operation));
	if (frameShift) return applyFrameShift(words, frameShift, previousFrame, state, options);

	// A cycle of one block is over; the drilling cycle it was used under is still on.
	if (state.cannedCycle && state.cannedCycle.once) state.cannedCycle = state.cannedCycle.outer;
	// G80 ends drilling, not a turning pass. A code for one block, such as G28, makes the
	// pass forget its X, Z and R.
	let isForgotten = false;
	if (state.cannedCycle?.pass) {
		cancelCycle = Number.isFinite(motionCode);
		isForgotten = matches.some(({ operation, word }) => word?.letter === "G" && operation !== G_CODE_OPERATIONS.DWELL && operation !== G_CODE_OPERATIONS.CYCLE_CANCEL && !G_CODE_OPERATION_DEFINITIONS[operation].statusGroup);
		if (isForgotten) state.cannedCycle = { ...state.cannedCycle, own: {}, targets: {} };
	}
	if (cancelCycle) {
		state.cannedCycle = undefined;
	} else if (cycleMatch) {
		const entry = getCannedCycle(cycleMatch.operation);
		rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, options);
		state.threading = false;
		state.cannedCycle = entry.createState(entry, cycleMatch, words, state);
		if (entry.keepsFeed) state.feed = feedBefore;
		if (entry.shape === "rough" && !state.cannedCycle.isFirstLine) state.shapeAhead = { first: state.cannedCycle.own.P, last: state.cannedCycle.own.Q };
		if (!state.cannedCycle.once) state.recognisedCycle = undefined;
	} else if (state.cannedCycle && !isForgotten) {
		// P and Q without a hole aren't the cycle's, nor is the P of a call beside one.
		const cycleWords = hasGCodeOperation(words, G_CODE_OPERATIONS.SUBPROGRAM_CALL, options) ? words.filter(word => word.letter !== "P") : words;
		state.cannedCycle = hasActiveCannedCycleOperation(words, state, undefined, options)
			? getCannedCycle(state.cannedCycle.id).updateState(state.cannedCycle, cycleWords, state)
			: { ...state.cannedCycle, retractMode: state.cannedCycleRetractMode };
	}
}

function applyWorkOffsetWrite(words, match, previousFrame, state, options) {
	const binding = getPreferredGCodeBinding(G_CODE_OPERATIONS.COORDINATE_SETTING, options);
	const write = binding.workOffsetWrite;
	const lWord = lastWord(words, "L");
	if (!lWord) return;
	const toolWrite = binding.toolOffsetWrite;
	if (toolWrite && (lWord.value === toolWrite.l || lWord.value === toolWrite.wearL)) return describeToolOffsetWrite(words, match, lWord, toolWrite);
	if (!write) return;

	const pWord = lastWord(words, "P");
	const instruction = `${match.word.letter}${match.code} L${lWord.raw}${pWord ? ` P${pWord.raw}` : ""}`;
	// A tool's length, which places its tip on a turned head.
	const length = lastWord(words, "R");
	if (options.machineMode === "mill" && lWord.value === 10 && pWord && length) {
		const before = state.distanceMode === "incremental" ? state.toolLengths?.[pWord.value] : 0;
		state.toolLengths = { ...state.toolLengths, [pWord.value]: before + length.value };
	}
	if (!Number.isFinite(lWord.value) || (lWord.value === 20 && write.l !== 20)) {
		return { instruction, warnings: [metaText("Work offset was not applied. The L value is unresolved or unsupported.")] };
	}
	if (lWord.value !== write.l) return;

	const frame = write.targets[pWord?.value];
	if (pWord?.value === 0) return { instruction, warnings: [metaText("Work offset was not applied. The P0 common shift is unsupported.")] };
	if (!frame) return { instruction, warnings: [metaText("Work offset was not applied. P must identify a supported work frame.")] };

	const latheAddresses = write.rule === "latheAddresses";
	const axes = latheAddresses ? { X: "x", Z: "z", U: "x", W: "z" } : { X: "x", Y: "y", Z: "z" };
	const axisWords = words.filter(word => "XYZABCUVWHR".includes(word.letter));
	const previousOffset = options.workOffsets?.[frame] || {};
	const nextOffset = {};
	const writtenAxes = new Set();
	for (const word of axisWords) {
		const axis = axes[word.letter];
		if (!axis || !Number.isFinite(word.value) || writtenAxes.has(axis)) {
			if (axis) noteSetOffset(frame, axis, false, state);
			return { instruction, warnings: [metaText("Work offset was not applied. Invalid or unsupported axis word {0}.", word.letter + word.raw)] };
		}
		const incremental = latheAddresses ? word.letter === "U" || word.letter === "W"
			: write.rule === "modal" && state.distanceMode === "incremental";
		nextOffset[axis] = word.value + (incremental ? previousOffset[axis] ?? 0 : 0);
		if (!Number.isFinite(nextOffset[axis])) {
			return { instruction, warnings: [metaText("Work offset was not applied. The resulting {0} offset is out of range.", axis.toUpperCase())] };
		}
		writtenAxes.add(axis);
	}
	if (!writtenAxes.size) return { instruction, warnings: [metaText("Work offset was not applied. No supported axis values were specified.")] };

	setWorkOffset(frame, nextOffset, previousFrame, state, options);
	for (const axis of writtenAxes) noteSetOffset(frame, axis, true, state);
	return { instruction: `${instruction} writes ${frame}`, warnings: [] };
}

// A G10 tool-offset write, such as G10 L10 P5 R0.8 Q3, or its wear form. KAIJU
// reports the offset number, its X/Y/Z values (U/W add to X/Z), nose radius and
// tip direction; it never offsets the path with them.
function describeToolOffsetWrite(words, match, lWord, write) {
	const pWord = lastWord(words, "P");
	const instruction = `${match.word.letter}${match.code} L${lWord.raw}${pWord ? ` P${pWord.raw}` : ""}`;
	const kind = lWord.value === write.wearL ? "tool wear offset" : "tool offset";
	if (!pWord || !Number.isSafeInteger(pWord.value) || pWord.value < 0) {
		return { instruction, warnings: [lWord.value === write.wearL ? metaText("Tool wear offset write was not read. P must give the offset number.") : metaText("Tool offset write was not read. P must give the offset number.")] };
	}
	const parts = [];
	const warnings = [];
	const axes = [["X", "X"], ["Y", "Y"], ["Z", "Z"], ["U", "U", " (adds to X)"], ["W", "W", " (adds to Z)"]]
		.filter(([letter]) => letter !== write.radius && letter !== write.direction);
	for (const [letter, name, suffix = ""] of [...axes, [write.radius, metaText("nose radius")], [write.direction, metaText("tip direction")]]) {
		const word = lastWord(words, letter);
		if (!word) continue;
		if (Number.isFinite(word.value)) parts.push(`${name} ${word.value}${suffix}`);
		else warnings.push(name.length === 1 ? metaText("The value ({0}) is unresolved.", letter + word.raw) : metaText("The {0} ({1}) is unresolved.", name, letter + word.raw));
	}
	return { instruction: `${instruction} writes ${kind} ${pWord.value}${parts.length ? `: ${parts.join(", ")}` : ""}`, warnings };
}

// Rewrites axes of one work offset. The tool stays where it is.
function setWorkOffset(frame, axes, previousFrame, state, options) {
	const previousOffset = options.workOffsets?.[frame] || {};
	// Pin the display reference to its starting origin so every row uses the
	// same reference, even when the selected work frame is rewritten.
	options.referenceWorkOffset ??= options.workOffsets?.[options.referenceFrame || "G53"] || {};
	options.workOffsets = { ...options.workOffsets, [frame]: { ...previousOffset, ...axes } };
	state.positionCoordinateSystem = previousFrame;
	if (previousFrame !== frame) return;
	for (const axis of Object.keys(axes)) moveHeldPosition(axis, (previousOffset[axis] ?? 0) - axes[axis], state);
}

// The external offset is added to every work frame.
function setExternalOffset(axis, value, previousFrame, state, options) {
	const previous = options.externalOffset?.[axis] ?? 0;
	options.externalOffset = { ...options.externalOffset, [axis]: value };
	state.positionCoordinateSystem = previousFrame;
	if (previousFrame !== "G53") moveHeldPosition(axis, previous - value, state);
}

// The position reads differently when its frame moves under it.
function moveHeldPosition(axis, delta, state) {
	if (axis === "y" && state.polarInterpolation) {
		if (Number.isFinite(state.polarPreviousY)) state.polarPreviousY += delta;
	} else if (Number.isFinite(state.position[axis])) {
		state.position[axis] += delta;
	}
}

// G52 (local coordinate system) and G92 (position set) both shift every work
// frame (G54-G59) by the same amount, keeping the tool's physical position, like
// a G10 rewrite of the active frame, but leave the offsets themselves. G52 sets the local origin (absolute in G90,
// added in G91; G52 X0 cancels on X). G92 (G50 on lathes) makes the current
// position read as the programmed value; lathe U, V, W and H add to it. The shift is
// the difference, so an axis KAIJU doesn't have a position for is only given one.
const WORK_FRAMES = Object.freeze(["G54", "G55", "G56", "G57", "G58", "G59"]);

function applyFrameShift(words, match, previousFrame, state, options) {
	const localShift = match.operation === G_CODE_OPERATIONS.LOCAL_COORDINATE_SHIFT;
	const instruction = formatMatchedWord(match);
	const axes = { X: "x", Y: "y", Z: "z" };
	if (options.machineMode !== "mill") {
		if (!localShift) Object.assign(axes, LATHE_INCREMENTAL_AXES);
		if (!state.polarInterpolation) Object.assign(axes, localShift ? { C: "c" } : LATHE_ROTARY_AXES);
	}
	// Left in machine coordinates by a G28, say, it's read in the work frame first.
	if (!localShift) {
		state.positionCoordinateSystem = previousFrame;
		rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, options);
		previousFrame = state.coordinateSystem;
	}
	const deltas = {};
	const placed = {};
	for (const word of words) {
		const axis = axes[word.letter];
		if (!axis) continue;
		if (!Number.isFinite(word.value)) {
			return { instruction, warnings: [metaText("{0} was not applied: {1} couldn't be resolved.", instruction, word.letter + word.raw)] };
		}
		if (axis === "c" && !Number.isFinite(state.position.c)) {
			// As everywhere, a C that was never given is at 0.
			state.position = { ...state.position, c: 0 };
			if (word.value === 0) continue;
		}
		if (localShift) {
			const current = state.localShift?.[axis] ?? 0;
			const next = state.distanceMode === "incremental" ? current + word.value : word.value;
			deltas[axis] = next - current;
		} else if ("UVWH".includes(word.letter)) {
			deltas[axis] = -word.value;
		} else {
			const position = state.position[axis];
			if (Number.isFinite(position)) deltas[axis] = position - word.value;
			else placed[axis] = word.value;
		}
	}
	const named = Object.keys(placed).map(axis => axis.toUpperCase()).join(" and ");
	const warnings = named ? [metaText("{0} sets {1} but can't shift the work frames: the current {1} position isn't known yet.", instruction, named)] : [];
	state.position = { ...state.position, ...placed };
	if (!Object.keys(deltas).length) {
		// FANUC G52 with no axes leaves the local system as it is.
		return { instruction: named ? `${instruction} sets ${named}` : instruction, warnings };
	}
	options.frameShift = { ...options.frameShift };
	for (const [axis, delta] of Object.entries(deltas)) options.frameShift[axis] = (options.frameShift[axis] ?? 0) + delta;
	if (localShift) {
		state.localShift = { ...(state.localShift || {}) };
		for (const [axis, delta] of Object.entries(deltas)) state.localShift[axis] = (state.localShift[axis] ?? 0) + delta;
	}
	state.positionCoordinateSystem = previousFrame;
	if (previousFrame !== "G53") {
		for (const [axis, delta] of Object.entries(deltas)) moveHeldPosition(axis, -delta, state);
	}
	const described = Object.entries(deltas).map(([axis, delta]) => `${axis.toUpperCase()}${delta >= 0 ? "+" : ""}${formatNumber(delta, options.humanFormat)}`).join(" ");
	return { instruction: `${instruction} shifts work frames ${described}`, warnings };
}

// Haas's G112 isn't FANUC's: the second axis is Y instead of C, and X is a radius.
const HAAS_POLAR = "haas";

// The C angle here is the shape's zero: its X lies through the tool. FANUC, Mitsubishi and
// Mazak all say so. `polarPreviousC` keeps it, for the drawing and for the end of the mode.
function enablePolarInterpolation(state, options) {
	if (state.polarInterpolation) return;
	// As the work frame that is on has it, where that has its own C zero.
	const cOffset = frame => getWorkFrameDisplayOffset(frame, options).c;
	if (cOffset(state.positionCoordinateSystem || state.coordinateSystem) !== cOffset(state.coordinateSystem)) rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, options);
	state.polarPreviousArcPlane = state.arcPlane;
	state.polarPreviousY = state.position.y;
	state.polarPreviousC = state.position.c;
	delete state.position.c;
	state.polarInterpolation = isHaasLathe(options) ? HAAS_POLAR : true;
	state.arcPlane = "xy";
	state.position.y = 0;
}

function disablePolarInterpolation(state, options = {}) {
	if (!state.polarInterpolation) return;
	state.polarInterpolation = false;
	state.arcPlane = state.polarPreviousArcPlane || "xy";
	const scale = options.xAxisMode === "diameter" ? 2 : 1;
	const physX = Number.isFinite(state.position.x) ? state.position.x / scale : NaN;
	const physY = Number.isFinite(state.position.y) ? state.position.y : 0;
	if (Number.isFinite(state.polarPreviousY)) state.position.y = state.polarPreviousY;
	else delete state.position.y;
	state.polarPreviousArcPlane = undefined;
	state.polarPreviousY = undefined;
	if (Number.isFinite(state.polarPreviousC)) state.position.c = state.polarPreviousC;
	state.polarPreviousC = undefined;
	if (Number.isFinite(physX) && (physY !== 0 || physX < 0)) {
		state.position.x = Math.hypot(physX, physY) * scale;
		const baseC = Number.isFinite(state.position.c) ? state.position.c : 0;
		state.position.c = baseC + radiansToDegrees(Math.atan2(physY, physX));
		state.position = normalizeRotaryPosition(state.position, options, false);
	}
}

// Haas's G107 has the cylinder in R (radius) or Q (diameter), and Y is the distance
// around it. On its own it's the end.
function endsHaasCylinder(words) { return !words.some(word => ["R", "Q", "Y", "C"].includes(word.letter)); }
function getHaasCylinderSize(words) { return lastWord(words, "R") || lastWord(words, "Q"); }

function setHaasCylinder(words, match, state, options) {
	if (endsHaasCylinder(words)) {
		state.cylinder = undefined;
		state.position = normalizeRotaryPosition(state.position, options, state.polarInterpolation);
		return;
	}
	const size = getHaasCylinderSize(words);
	const radius = size && size.value > 0 ? size.value / (size.letter === "Q" ? 2 : 1) : NaN;
	state.cylinder = { radius, word: formatMatchedWord(match), isHaas: true };
}

// Feed per minute is forced while it's on. Its end brings back the plane, and the
// feed if that was per revolution.
function setCylindricalInterpolation(words, match, state, options) {
	if (isHaasLathe(options)) return setHaasCylinder(words, match, state, options);
	const radius = lastWord(words, "C");
	if (radius && radius.value === 0) {
		if (!state.cylinder) return;
		const { arcPlane, feedMode, feed } = state.cylinder;
		state.cylinder = undefined;
		state.arcPlane = arcPlane;
		if (feedMode !== "perMinute") Object.assign(state, { feedMode, feed });
		state.position = normalizeRotaryPosition(state.position, options, state.polarInterpolation);
		return;
	}
	const { arcPlane, feedMode, feed } = state.cylinder || state;
	state.cylinder = { radius: radius && radius.value > 0 ? radius.value : NaN, word: formatMatchedWord(match), arcPlane, feedMode, feed };
	if (state.feedMode !== "perMinute") Object.assign(state, { feedMode: "perMinute", feed: undefined });
}

function stopsLiveTool(options) {
	return !getGCodeWordForOperation(G_CODE_OPERATIONS.LIVE_TOOL_STOP, options);
}

function hasLiveToolCodes(options) {
	return options.machineMode !== "mill" && Boolean(getPreferredGCodeBinding(G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE, options)
		|| getPreferredGCodeBinding(G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE, options));
}

// M codes that start no spindle on any control: stops, the program's end, the tool change,
// rigid tapping and the return from a subprogram.
const PROGRAM_M_CODES = new Set([0, 1, 2, 6, 29, 30, 99]);

const SPINDLE_COMMANDS = new Set([G_CODE_OPERATIONS.SPINDLE_CLOCKWISE, G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE, G_CODE_OPERATIONS.SPINDLE_STOP,
	G_CODE_OPERATIONS.SPINDLE_ORIENT, G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE, G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE, G_CODE_OPERATIONS.LIVE_TOOL_STOP,
	G_CODE_OPERATIONS.C_AXIS_ENABLE, G_CODE_OPERATIONS.C_AXIS_DISABLE, G_CODE_OPERATIONS.SUBPROGRAM_CALL, ...MACRO_CALL_OPERATIONS]);

// Keeps state.spindles, for Alert's checks and for the time of a feed per revolution.
function noteSpindleCommands(words, motionCode, matches, state, options) {
	const before = state.spindles;
	// Nearly every block: it says nothing to a spindle, and nothing waits for its end.
	if (!before.main.isStopping && !before.live.isStopping && !before.rigidTapping
		&& !words.some(word => word.letter === "M") && !matches.some(({ operation }) => SPINDLE_COMMANDS.has(operation))) return;
	const mWords = words.filter(word => word.letter === "M");
	// What a call that isn't followed does with the spindles isn't known.
	if (matches.some(({ operation }) => operation === G_CODE_OPERATIONS.SUBPROGRAM_CALL || MACRO_CALL_OPERATIONS.has(operation))) {
		const forget = ({ changes }) => ({ ...UNKNOWN_SPINDLE, changes: changes + 1 });
		state.spindles = { ...before, main: forget(before.main), live: forget(before.live), selected: undefined };
		return;
	}
	const next = { ...before };
	for (const key of ["main", "live"]) {
		if (next[key].isStopping) next[key] = { ...next[key], isStopping: false };
	}
	const setRunning = (key, running) => {
		next[key] = { running, isCommanded: running !== undefined, changes: next[key].changes + 1, isStopping: running === false, mayRun: false, isUnsure: false };
	};
	if (mWords.some(word => !Number.isFinite(word.value))) {
		setRunning("main", undefined);
		setRunning("live", undefined);
		next.selected = undefined;
	}
	// A mill's spindle can't turn while its tool is changed. An M3 beside M6 comes after it.
	if (options.machineMode === "mill" && hasMCode(words, 6)) setRunning("main", false);
	for (const { operation } of matches) {
		switch (operation) {
			case G_CODE_OPERATIONS.SPINDLE_CLOCKWISE:
			case G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE:
				setRunning("main", true);
				next.selected = "main";
				break;
			case G_CODE_OPERATIONS.SPINDLE_STOP:
			case G_CODE_OPERATIONS.SPINDLE_ORIENT:
				setRunning("main", false);
				if (operation === G_CODE_OPERATIONS.SPINDLE_STOP && stopsLiveTool(options) && hasLiveToolCodes(options)) setRunning("live", false);
				break;
			case G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE:
			case G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE:
				setRunning("live", true);
				next.selected = "live";
				break;
			case G_CODE_OPERATIONS.LIVE_TOOL_STOP:
				setRunning("live", false);
				// Turning resumes on a main spindle that is still running.
				next.selected = next.main.running === true ? "main" : "live";
				break;
			case G_CODE_OPERATIONS.C_AXIS_ENABLE: next.isBackToTurning = false; break;
			case G_CODE_OPERATIONS.C_AXIS_DISABLE: next.isBackToTurning = true; break;
		}
	}
	// With the live tool stopped and the C axis off, the next cut turns.
	if (next.isBackToTurning && next.selected === "live" && next.live.running === false) next.selected = "main";
	// M203 S1000 can start another spindle, such as a sub-spindle.
	if (lastWord(words, "S") && mWords.some(word => !PROGRAM_M_CODES.has(word.value) && !matches.some(match => match.word === word))) {
		for (const key of ["main", "live"]) {
			if (next[key].running === false) next[key] = { ...next[key], mayRun: true };
		}
	}
	// M29 until G80 or a motion code: the tapping cycle starts and stops the spindle itself.
	if (Number.isFinite(motionCode) || matches.some(({ operation }) => operation === G_CODE_OPERATIONS.CYCLE_CANCEL)) next.rigidTapping = false;
	if (hasMCode(words, 29)) next.rigidTapping = true;
	state.spindles = next;
}

// The spindle a cut is made with, or undefined where that isn't known.
function getCuttingSpindle(state, options) {
	// C-axis cutting can need the live tool even before it has started.
	return options.machineMode !== "mill" && (state.polarInterpolation || state.cylinder || state.cAxisMode) ? "live" : state.spindles.selected;
}

const TAPPING_CYCLES = new Set(["cycle.mill.fanuc.tapping", "cycle.mill.fanuc.leftTapping", "cycle.lathe.fanuc.faceTapping", "cycle.lathe.fanuc.sideTapping"]);

// Whether the cycle that is on starts the spindle itself.
function cycleDrivesSpindle(state, options) {
	const { id } = state.cannedCycle;
	if (getCannedCycle(id).startsSpindle) return true;
	// Haas's manual says of G84 what M29 does elsewhere.
	return state.spindles.rigidTapping ? TAPPING_CYCLES.has(id) : isHaasMill(options) && id === "cycle.mill.fanuc.tapping";
}

// Whether a move goes by the spindle's revolutions for certain: a thread, or a feed per
// revolution the program chose. What the machine starts in is only the profile's word: a
// G94 it doesn't know may have changed it.
function isRevolutionFeed({ feedMode, threading }, state) {
	return Boolean(threading) || feedMode === "perRev" && state.isFeedModeProgrammed;
}

// Whether the program itself has stopped the spindle such a move goes by. One it never
// started isn't enough: the lines read may be only part of a program.
function isRevolutionFeedStopped(move, state, options) {
	const spindle = isRevolutionFeed(move, state) && state.spindles[getCuttingSpindle(state, options)];
	return Boolean(spindle) && spindle.running === false && spindle.isCommanded && !spindle.isStopping && !spindle.mayRun && !spindle.isUnsure;
}

const REVOLUTION_FEED_STOPPED = metaText("The spindle is stopped, so a feed per revolution doesn't move the axis. Its time isn't known.");

// How a lathe is cutting, for display. Undefined on a mill, and until the program
// first uses anything but turning.
function getMachiningMode(state, options = {}) {
	if (options.machineMode === "mill" || !state.usesMillTurn) return undefined;
	if (state.cylinder) return Number.isFinite(state.cylinder.radius) ? metaText("Cylinder R{0}", formatCodeNumber(state.cylinder.radius)) : metaText("Cylinder");
	if (state.polarInterpolation) return metaText("Polar");
	if (state.cAxisMode) return metaText("C-axis");
	return state.liveTool ? metaText("Live tool") : metaText("Turning");
}

// In cylindrical interpolation C is an angle along the programmed path: never the
// shorter way round, and not wrapped between moves.
function withCylinderAxes(options, state) {
	if (!state.cylinder) return options;
	const { isHaas, radius } = state.cylinder;
	return { ...options, cAxisTravel: "direct", cAxisCoordinates: "continuous", ...(isHaas && Number.isFinite(radius) ? { haasCylinderRadius: radius } : {}) };
}

// Haas's words as FANUC has them, which is how the engine keeps a position: X as this
// lathe has it, and the second axis as C.
function readHaasAxes(words, options, polarInterpolation) {
	const { haasCylinderRadius } = options;
	if (polarInterpolation !== HAAS_POLAR && !haasCylinderRadius) return words;
	const toC = haasCylinderRadius ? value => value / haasCylinderRadius * 180 / Math.PI : value => value;
	const toX = value => !haasCylinderRadius && options.xAxisMode === "diameter" ? value * 2 : value;
	return words.filter(word => haasCylinderRadius || word.letter !== "C" && word.letter !== "H").map(word => {
		if (word.letter === "Y") return { ...word, letter: "C", value: toC(word.value) };
		if (word.letter === "V") return { ...word, letter: "H", value: toC(word.value) };
		return word.letter === "X" || word.letter === "U" ? { ...word, value: toX(word.value) } : word;
	});
}

// Haas's arcs on the cylinder are in Y-Z, whatever the plane.
function getCylinderPlane(state) {
	return state.cylinder.isHaas ? "yz" : state.arcPlane;
}

// The move on the unrolled surface: C's distance around it takes the place of the
// plane's own axis (X in X-Z, Y in Y-Z). Undefined in X-Y, which has no Z.
function unrollMove(start, end, state) {
	const axis = { xz: "x", yz: "y" }[getCylinderPlane(state)];
	if (!axis || !Number.isFinite(state.cylinder.radius)) return undefined;
	const unroll = position => ({ [axis]: getDistanceAround(position.c ?? 0, state.cylinder.radius), z: position.z });
	return { axis, start: unroll(start), end: unroll(end) };
}

function getDistanceAround(degrees, radius) {
	return degrees * Math.PI / 180 * radius;
}

function buildCylinderPath(motionCode, start, end, words, state, options) {
	if (motionCode !== 2 && motionCode !== 3) return buildPathPoints(motionCode, start, end, words, state.arcPlane, options);
	const move = unrollMove(start, end, state);
	const arcWords = state.cylinder.isHaas ? words : words.filter(word => !"IJK".includes(word.letter));
	const arc = move && buildArcPathPoints(motionCode, move.start, move.end, arcWords, getCylinderPlane(state), { ...options, xAxisMode: "radius" });
	if (!arc || arc.usedArcFallback) return { ...buildPathPoints(1, start, end, words, state.arcPlane, options), usedArcFallback: true };
	const count = arc.points.length - 1;
	const points = arc.points.map((point, index) => ({
		x: interpolateAxis(start.x, end.x, index / count),
		y: interpolateAxis(start.y, end.y, index / count),
		z: point.z,
		c: point[move.axis] / state.cylinder.radius * 180 / Math.PI
	}));
	return { ...arc, points, plane: "CZ", center: undefined, kind: "rotary", rotaryMotion: true };
}

// How far the move is on the surface, which is what F is along.
function getCylinderFeedDistance(start, end, path, state, options) {
	const around = getDistanceAround((end.c || 0) - (start.c || 0), state.cylinder.radius);
	const surface = path.plane === "CZ" ? path.arcLength : Math.hypot(around, (end.z || 0) - (start.z || 0));
	return Math.hypot(surface, toPhysicalAxisDistance("x", (end.x || 0) - (start.x || 0), options), (end.y || 0) - (start.y || 0));
}

function validateCylinderArc(words, start, end, state, options) {
	if (!state.cylinder.isHaas && words.some(word => "IJK".includes(word.letter))) return makeInvalidArc("cylinderCentre", metaText("In cylindrical interpolation an arc needs R: I, J and K can't be used."));
	const move = unrollMove(start, end, state);
	if (!move && Number.isFinite(state.cylinder.radius)) return makeInvalidArc("cylinderPlane", metaText("In cylindrical interpolation an arc needs the Z-C plane: G18 or G19 before it."));
	return move ? validateArcGeometry(words, move.start, move.end, getCylinderPlane(state), { ...options, xAxisMode: "radius" }) : { valid: undefined };
}

// Shared, non-UI arc geometry read model. Consumers decide whether and how to
// present a failure; this reports only conditions established from the
// program's resolved modal state.
function analyzeArcAtLine(document, targetLineNumber, options = {}) {
	if (getMotionProfileError(options)) return undefined;
	options = { ...options };
	const state = makeInitialState(options);
	const macroValues = applyMachineMacroRules(new Map(), options);
	const macroAliases = buildMacroAliasMap(document);

	for (let lineNumber = 0; lineNumber <= targetLineNumber; lineNumber++) {
		const codeLine = maskCodeLine(document.lineAt(lineNumber).text, options);
		trackMacros(codeLine, macroValues, macroAliases, state, options);
		applyOffsetMacros(codeLine, macroValues, macroAliases, state, options);

		const words = readMotionWords(codeLine, macroValues, macroAliases, options);
		const motionCode = getMotionCode(words, options);
		applyModalState(words, motionCode, state, options);

		if (lineNumber === targetLineNumber) {
			return analyzeArcWords(words, motionCode, state, options);
		}

		applyPositionUpdate(words, state, options);
	}

	return undefined;
}

// Arc validation in source order, for callers with no execution trace.
function analyzeArcsInDocument(document, options = {}) {
	const check = createMotionCheck(document, options, { arcs: true });
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		check.visitLine(lineNumber, document.lineAt(lineNumber).text);
	}
	return check.finish().arcs;
}

// Alert's arc and feed checks over executed lines. MetaExecutionTrace supplies
// the lines (see addTraceObserver); this owns the modal, position and macro
// state. Macros are tracked here rather than taken from the trace, which
// assumes unknown inputs are zero: an unknown must stay unresolved so it can't
// cause a definite finding.
// Findings are kept by line. For a line of a called file that is its `place`, as the trace
// gives it: the finding then has the place, the call's line, and no word.
// `corners` lists `,R`/`,C` corners that aren't applied, and why.
// `arcs` is by line or place (an invalid run of a looped line wins). `missingFeeds` has
// the first feed move of each stretch with no feed, or F0, once per line, and
// `inverseTime` when the feed is missing because of G93.
// `lowToolChanges` reports changes outside either of the tool change Z bounds.
// A program that ends in M99 without M30/M02 is a subprogram or an endless
// loop, which inherits its feed from the caller, so it gets no feed findings.
function createMotionCheck(document, options = {}, checks = { arcs: true, feed: true, corners: true }) {
	const arcs = new Map();
	const corners = new Map();
	const unitSwitches = new Map();
	const transforms = new Map();
	const findings = new Map();
	const lowToolChanges = new Map();
	const safetyFindings = new Map();
	const lines = new Map();
	const visited = new Uint8Array(document.lineCount);
	const visitedPlaces = new Set();
	if (getMotionProfileError(options)) return { visitLine() {}, finish: () => ({ arcs, missingFeeds: [], corners: [], transforms: [], unitSwitches: [], lowToolChanges: [], safetyFindings: [] }) };
	options = { ...options };
	const state = makeInitialState(options);
	const toolChanges = checks.toolChanges && (Number.isFinite(options.toolChangeZ) || Number.isFinite(options.toolChangeMaxZ))
		? createToolChangeZCheck(state, options) : undefined;
	const safety = checks.safety || checks.stoppedFeed ? createMotionSafetyCheck(state, options, checks) : undefined;
	const macroAliases = buildMacroAliasMap(document);
	const macroValues = applyMachineMacroRules(new Map(buildInitialMacroDefaults(document, macroAliases)), options);
	// Per open macro call: the caller's local macros and the call's arguments.
	const localStack = [];
	// Per modal call (G66): the local macros its program starts with next.
	const modalLocals = new Map();
	// Axes last sent to a value KAIJU can't work out: an arc from or to one isn't judged.
	const unknownAxes = new Set();
	let feedWordSeen = false;
	let feedResolved = false;
	let reported = false;
	// Whether the feed was last dropped by the end of inverse time.
	let feedEndedWithInverse = false;

	function visitLine(lineNumber, effectiveCodeLine, localChange, place) {
		if (localChange) changeLocalMacros(localChange);
		const key = place || lineNumber;
		const lineWords = readWords(lineNumber, effectiveCodeLine, place);
		if (!lineWords.length) return;
		// A looped line's words are kept, and transforms rewrite them.
		const words = options.machineMode === "mill" ? copyWords(lineWords) : lineWords;
		const motionCode = getMotionCode(words, options);
		const previousLiveTool = state.liveTool;
		const previousFeedMode = state.feedMode;
		const previousUnits = state.programUnits;
		if (checks.corners) noteCorner(resolvePendingCorner(words, state, options));
		applyModalState(words, motionCode, state, options);
		if (checks.corners) notePendingCorner(words, motionCode, state, lineNumber, effectiveCodeLine, place);
		if (checks.corners && options.machineMode === "mill" && state.blockTransformWarnings.length && !transforms.has(key)) {
			const word = resolveGCodeOperations(words, options).find(({ operation }) => TRANSFORM_OPERATIONS.has(operation))?.word || words[0];
			transforms.set(key, { lineNumber, place, messages: [...state.blockTransformWarnings], word: toSourceRange(lineNumber, effectiveCodeLine, { start: word.start, end: word.end }, place) });
		}
		if (previousUnits && previousUnits !== state.programUnits && state.positionUnits) {
			for (const axis of POSITION_AXES) unknownAxes.add(axis);
			const message = checks.corners && describeUnitSwitch(state, options);
			const { word } = resolveGCodeOperations(words, options).findLast(match => G_CODE_OPERATION_DEFINITIONS[match.operation].programUnits);
			if (message && !unitSwitches.has(key)) unitSwitches.set(key, { lineNumber, place, message, word: toSourceRange(lineNumber, effectiveCodeLine, { start: word.start, end: word.end }, place) });
		}

		if (checks.arcs) {
			const arc = analyzeArcWords(words, getArcCheckMotionCode(words, motionCode, state, options), state, options, unknownAxes);
			const previous = arcs.get(key);
			if (arc && (!previous || previous.validation.valid !== false)) {
				arc.motionRange = toSourceRange(lineNumber, effectiveCodeLine, arc.motionRange, place);
				Object.assign(arc, { lineNumber, place });
				arcs.set(key, arc);
			}
		}

		if (checks.feed) {
			const feedWord = lastWord(words, "F");
			const isInverse = state.feedMode === "inverseTime";
			const wasInverse = previousFeedMode === "inverseTime";
			// As applyModalState drops it: an inverse time F is for its own block only.
			if (isInverse || wasInverse) {
				feedWordSeen = feedResolved = false;
				feedEndedWithInverse = !isInverse;
				if (isInverse !== wasInverse) reported = false;
			}
			// An F the engine can't resolve (such as F#1 from a caller) still sets a feed.
			if (feedWord) {
				feedWordSeen = true;
				feedEndedWithInverse = false;
				feedResolved = Number.isFinite(feedWord.value);
				reported = false;
			}
			const zeroFeed = feedResolved && Number.isFinite(state.feed) && state.feed <= 0;
			if ((!feedWordSeen || zeroFeed) && !reported && isFeedMoveBlock(words, motionCode, state, options)) {
				reported = true;
				if (!findings.has(key)) {
					const word = findFeedMoveWord(words, motionCode, state, options);
					findings.set(key, {
						lineNumber, place, zeroFeed, word: toSourceRange(lineNumber, effectiveCodeLine, word, place),
						...(!zeroFeed && (isInverse || feedEndedWithInverse) ? { inverseTime: isInverse ? "during" : "after", inverseTimeWord: getFeedModeWord("inverseTime", options) } : {})
					});
				}
			}
		}

		const beforeToolChange = toolChanges?.beforeMotion(words);
		const safetyResult = safety?.visitBlock(words, motionCode, previousLiveTool);
		safetyResult?.findings.forEach(finding => {
			const findingKey = `${place ? `${place.uri} ` : ""}${(place || { lineNumber }).lineNumber}:${finding.kind}:${finding.spindle || ""}`;
			const previous = safetyFindings.get(findingKey);
			if (!previous || finding.value > previous.value || (previous.dependsOnEntry && !finding.dependsOnEntry)) {
				safetyFindings.set(findingKey, { ...finding, lineNumber, place, word: toSourceRange(lineNumber, effectiveCodeLine, finding.word, place) });
			}
		});
		if (!safetyResult?.advancedPosition) applyPositionUpdate(words, state, options);
		if (checks.arcs) noteUnknownAxes(words, state, options, unknownAxes);
		const toolChange = toolChanges?.afterMotion(words) || beforeToolChange;
		if (toolChange && !lowToolChanges.has(key)) {
			lowToolChanges.set(key, { ...toolChange, lineNumber, place, word: toSourceRange(lineNumber, effectiveCodeLine, toolChange.word, place) });
		}
		leaveShape(state);
	}

	function noteCorner(resolved) {
		if (!resolved || !resolved.plan.reason) return;
		const { pending, plan } = resolved;
		const { place } = pending;
		if (corners.has(place || pending.lineNumber)) return;
		const { start, end } = pending.words.find(isCornerWord);
		corners.set(place || pending.lineNumber, {
			lineNumber: pending.lineNumber, place,
			message: plan.reason,
			word: toSourceRange(pending.lineNumber, pending.effectiveCodeLine, { start, end }, place)
		});
	}

	function changeLocalMacros({ kind, args, modal }) {
		const evaluateArguments = () => new Map(args.map(([macro, text]) => [macro, evaluateAssignedValue(text, macroValues, macroAliases)]));
		if (kind === "modal") {
			modalLocals.set(modal, evaluateArguments());
			return;
		}
		if (kind === "leave") {
			const frame = localStack.pop();
			if (modal) modalLocals.set(modal, getLocalMacros(macroValues));
			if (frame) replaceLocalMacros(macroValues, frame.callerLocals, false, macroAliases);
			return;
		}
		if (kind === "enter") {
			localStack.push({ callerLocals: getLocalMacros(macroValues), values: modal ? modalLocals.get(modal) : evaluateArguments() });
		}
		replaceLocalMacros(macroValues, localStack.at(-1).values, true, macroAliases);
	}

	// A looped line is masked once, and parsed once unless it reads macros.
	function readWords(lineNumber, effectiveCodeLine, place) {
		let line = lines.get(place || lineNumber);
		if (!line || line.text !== effectiveCodeLine) {
			const codeLine = maskCodeLine(effectiveCodeLine, options);
			line = { text: effectiveCodeLine, codeLine, usesMacros: codeLine.includes("#"), words: undefined };
			// Most lines run once; keep only those a loop comes back to.
			if (place ? visitedPlaces.has(place) : visited[lineNumber]) lines.set(place || lineNumber, line);
			if (place) visitedPlaces.add(place);
			else visited[lineNumber] = 1;
		}
		if (line.usesMacros) {
			trackMacros(line.codeLine, macroValues, macroAliases, state, options);
			applyOffsetMacros(line.codeLine, macroValues, macroAliases, state, options);
		}
		// Only an empty macro, or a G-code from a macro (it can be one of the machine's
		// own commands), changes which words a line has; others, their values.
		if (!line.words || (line.usesMacros && (line.words.length || line.hasEmpty || line.isCommand))) {
			const updated = line.words && !line.hasEmpty && !line.isCommand && updateMacroWords(line.words);
			if (updated) {
				line.words = updated;
			} else {
				const words = parseAllWords(line.codeLine, macroValues, macroAliases);
				const present = words.filter(word => !word.empty);
				const block = withoutCallArguments(present, options);
				line.words = withoutMachineCommandBlock(block, options);
				line.hasEmpty = present.length !== words.length;
				line.isCommand = line.words !== block;
			}
		}
		return line.words;
	}

	// A looped line such as G1 X#1: re-evaluate X and keep the G1 lookup.
	// Undefined when the lookup itself could change.
	function updateMacroWords(words) {
		const matches = resolveGCodeOperations(words, options);
		if (matches.some(match => match.argumentWord)) return undefined;
		const updated = [];
		for (const word of words) {
			if (!word.raw.includes("#")) {
				updated.push(word);
				continue;
			}
			if (word.letter === "G" || word.letter === "M" || isEmptyValue(word.raw, macroValues, macroAliases)) return undefined;
			const changed = setWordValue({ ...word }, macroValues, macroAliases);
			if (Number.isFinite(changed.value) !== Number.isFinite(word.value)) return undefined;
			updated.push(changed);
		}
		copyResolvedOperations(words, updated);
		return updated;
	}

	// The executed text can be one branch of an inline IF: find it in the source.
	function toSourceRange(lineNumber, effectiveCodeLine, range, place) {
		if (!range || place) return undefined;
		const source = document.lineAt(lineNumber).text;
		const text = effectiveCodeLine.slice(range.start, range.end);
		if (source.slice(range.start, range.end) === text) return range;
		const branchStart = source.indexOf(effectiveCodeLine);
		const start = branchStart >= 0 ? branchStart + range.start : source.indexOf(text);
		return start >= 0 ? { ...range, start, end: start + text.length } : undefined;
	}

	function finish() {
		// A corner with nothing after it.
		if (checks.corners) noteCorner(resolvePendingCorner(undefined, state, options));
		const inheritsEntryState = (findings.size || safetyFindings.size) && inheritsFeedFromCaller();
		return {
			arcs, corners: [...corners.values()], transforms: [...transforms.values()], unitSwitches: [...unitSwitches.values()], lowToolChanges: [...lowToolChanges.values()],
			missingFeeds: inheritsEntryState ? [] : [...findings.values()],
			safetyFindings: [...safetyFindings.values()].filter(finding => !inheritsEntryState || !finding.dependsOnEntry)
		};
	}

	function inheritsFeedFromCaller() {
		let returnsToCaller = false;
		for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
			const text = document.lineAt(lineNumber).text;
			if (!/M/i.test(text)) continue;
			const words = parseWords(maskCodeLine(text, options));
			if (hasMCode(words, 30) || hasMCode(words, 2)) return false;
			if (hasMCode(words, 99)) returnsToCaller = true;
		}
		return returnsToCaller;
	}

	return { visitLine, finish };
}

// The codes whose blocks a transform note belongs to.
const TRANSFORM_OPERATIONS = new Set([...Object.entries(G_CODE_OPERATION_DEFINITIONS).filter(([, definition]) => definition.transform).map(([operation]) => operation),
	G_CODE_OPERATIONS.TOOL_AXIS_TO_PLANE, G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP]);

// Z at each tool change, in the frame toolChangeZFrame names: "work" for the work
// frame active at the change, G54-G59 for that frame whichever is active, or
// "machine" for machine coordinates. A mill changes on M6, after the block's own
// move; a lathe indexes on a T word that selects another station, before it. Z
// that can't be relied on is never reported: not set yet, unresolved, or left by
// a call or a G30. Z reached in one frame is read in another only when the first
// placed it on the machine at the time (G53, or a Z offset KAIJU knows) and the
// second is placed now. An extended work offset (G54.1 P1) is never placed.
function createToolChangeZCheck(state, options) {
	const setting = options.toolChangeZFrame;
	const fixedFrame = setting === "machine" ? "G53" : WORK_FRAMES.includes(setting) ? setting : undefined;
	// Each selection of an extended work offset is a frame of its own.
	let extendedSelections = 0;
	const activeFrame = () => state.extendedWorkOffset ? `extended${extendedSelections}` : state.coordinateSystem;
	// Where Z was last reached: the frame, whether that placed it on the machine,
	// and the frame's Z offset then. Undefined while Z isn't known.
	let reached = Number.isFinite(state.position.z) ? noteReached(state.positionCoordinateSystem || state.coordinateSystem) : undefined;
	let station;

	function noteReached(frame) {
		return { frame, onMachine: isFramePlaced(frame, "z", state, options), offset: readZOffset(frame) };
	}

	// What a G10 or #5223 after the move changes.
	function readZOffset(frame) {
		return `${options.workOffsets?.[frame]?.z}:${state.setOffsets[frame + "z"]}`;
	}

	function outsideBoundsAt(word) {
		const frame = fixedFrame || activeFrame();
		const known = reached && ((reached.onMachine && isFramePlaced(frame, "z", state, options))
			|| (frame === reached.frame && readZOffset(frame) === reached.offset));
		if (!known) return undefined;
		const placed = { ...state, position: clonePosition(state.position) };
		rebaseVisionPositionForCoordinateSystem(placed, fixedFrame || state.coordinateSystem, options);
		const z = placed.position.z;
		if (!Number.isFinite(z)) return undefined;
		const range = { start: word.start, end: word.end };
		if (Number.isFinite(options.toolChangeZ) && z < options.toolChangeZ - 0.000001) return { z, word: range };
		if (Number.isFinite(options.toolChangeMaxZ) && z > options.toolChangeMaxZ + 0.000001) return { z, word: range, above: true };
		return undefined;
	}

	// T in a macro call is an argument, not a tool.
	const isCall = words => isSkippedMotionCheckCall(words, options);

	function beforeMotion(words) {
		if (resolveGCodeOperations(words, options).some(({ operation }) => G_CODE_OPERATION_DEFINITIONS[operation].extendedWorkOffset)) {
			extendedSelections++;
		}
		const word = options.machineMode !== "mill" && lastWord(words, "T");
		if (!word || isCall(words)) return undefined;
		const value = Number.isFinite(word.value) ? Math.abs(Math.trunc(word.value)) : undefined;
		const next = value >= 100 ? Math.trunc(value / 100) : value;
		// T0 selects no station; T0100 and T0111 only change the offset.
		if (next === 0 || (next !== undefined && next === station)) return undefined;
		station = next;
		return outsideBoundsAt(word);
	}

	function afterMotion(words) {
		trackZ(words);
		const word = options.machineMode === "mill" && words.find(item => item.letter === "M" && item.value === 6);
		return word ? outsideBoundsAt(word) : undefined;
	}

	function trackZ(words) {
		const command = words.find(word => word.setPosition);
		if (command) {
			if (Number.isFinite(command.setPosition.machine.z)) reached = noteReached("G53");
			if (command.setPosition.unresolved.some(axis => axis === "Z" || axis === "W")) reached = undefined;
			return;
		}
		// The called program, or the second reference point, isn't known here.
		if (isCall(words)) {
			reached = undefined;
			return;
		}
		if (isCoordinateSettingLine(words, options) || isDwellLine(words, options)) return;
		const z = lastWord(words, "Z");
		const w = lastWord(words, "W");
		if (!z && !w && !homesAllAxes(words, options)) return;
		if ((z && !Number.isFinite(z.value)) || (w && !Number.isFinite(w.value))) {
			reached = undefined;
			return;
		}
		const reference = findReferenceMove(words, options);
		if (reference && REFERENCE_RETURNS.has(reference.operation)) {
			reached = Number.isFinite(state.position.z) ? noteReached("G53") : undefined;
			return;
		}
		// A G30 this machine doesn't have bound: anywhere.
		if (words.some(word => word.letter === "G" && word.value === 30)) {
			reached = undefined;
			return;
		}
		if (hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)
			|| !hasMotionAxisWords(words, options, state)) return;
		if (!z || state.distanceMode === "incremental") return;
		const known = Number.isFinite(state.position.z) && (!isSkipMove(words, options) || Number.isFinite(state.skipPosition?.z));
		const machine = hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options);
		reached = known ? noteReached(machine ? "G53" : activeFrame()) : undefined;
	}

	return { beforeMotion, afterMotion };
}

// Trace removes calls it follows. A call still in the executed block can leave
// position, feed and spindle state unknown to the observer.
function isSkippedMotionCheckCall(words, options) {
	return resolveGCodeOperations(words, options).some(({ operation }) =>
		operation === G_CODE_OPERATIONS.SUBPROGRAM_CALL || MACRO_CALL_OPERATIONS.has(operation));
}

const SPINDLE_SPEED_OPERATIONS = new Set([G_CODE_OPERATIONS.SPINDLE_CLOCKWISE, G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE,
	G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE, G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE, G_CODE_OPERATIONS.SPINDLE_CSS, G_CODE_OPERATIONS.SPINDLE_FIXED_RPM]);

// The machine's Safety limits (`checks.safety`), and a feed per revolution on a stopped
// spindle (`checks.stoppedFeed`), which is wrong on any machine.
function createMotionSafetyCheck(state, options, checks) {
	const settings = checks.safety ? options.safety : {};
	const mill = options.machineMode === "mill";
	const spindleSwitch = mill ? settings.warnMillSpindleStopped : settings.warnLatheSpindleStopped;
	const liveSwitch = settings.warnLiveToolStopped && hasLiveToolCodes(options);
	const rpmThreshold = settings.spindleWarningRpm;
	const feedThreshold = settings.maxCuttingFeed;
	const hasLimits = Number.isFinite(rpmThreshold) || Number.isFinite(feedThreshold);
	const rpmLimitBinding = getPreferredGCodeBinding(G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT, options);
	const speeds = { main: { speedKnown: false, cssKnown: false }, live: { speedKnown: false } };
	// The stop each finding was last given for, by spindle: one for each stop.
	const reported = { spindleStopped: {}, stoppedFeed: {} };
	let feedKnown = false;
	let limitKnown = true;
	let reportedMissingLimit = false;
	let lastSpindleMode = state.spindleMode;
	// A CSS speed above the warning RPM over several moves is reported once,
	// until it drops back or the speed is commanded again.
	let reportedCssRpm = false;

	function visitBlock(words, motionCode, previousLiveTool) {
		if (isSkippedMotionCheckCall(words, options)) {
			speeds.main.speedKnown = speeds.live.speedKnown = speeds.main.cssKnown = false;
			feedKnown = limitKnown = reportedMissingLimit = reportedCssRpm = false;
			return undefined;
		}

		const findings = [];
		const matches = resolveGCodeOperations(words, options);
		const s = lastWord(words, "S");
		const f = lastWord(words, "F");
		const spindleWord = matches.findLast(match => SPINDLE_SPEED_OPERATIONS.has(match.operation))?.word;
		const limitWord = s && rpmLimitBinding && words.find(word =>
			word.letter === rpmLimitBinding.letter && word.value === rpmLimitBinding.code);
		if (limitWord) limitKnown = matches.some(match => match.operation === G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT);
		if (f) feedKnown = Number.isFinite(f.value);
		// G97 without S keeps the speed the surface speed had reached.
		if (lastSpindleMode === "css" && state.spindleMode === "fixed" && !s) speeds.main.speedKnown = speeds.main.cssKnown && limitKnown && Number.isFinite(state.rpm);
		lastSpindleMode = state.spindleMode;
		if (state.liveTool && !previousLiveTool) {
			speeds.live.speedKnown = speeds.main.speedKnown && Number.isFinite(state.liveToolRpm);
		}
		if (s && !limitWord) {
			const target = state.liveTool ? "live" : "main";
			const speedField = target === "main" && state.spindleMode === "css" ? "cssKnown" : "speedKnown";
			speeds[target][speedField] = Number.isFinite(s.value);
			if (s.value > 0 && state.spindles[target].running) reported.spindleStopped[target] = reported.stoppedFeed[target] = undefined;
		}

		const cssRunning = !mill && state.spindles.main.running === true && state.spindleMode === "css";
		const noLimit = cssRunning && limitKnown && !(state.rpmLimit > 0) && rpmLimitBinding;
		if (settings.requireCssLimit && noLimit && !reportedMissingLimit) {
			findings.push({ kind: "missingCssLimit", word: spindleWord || limitWord || words[0],
				limitWord: getGCodeWordForOperation(G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT, options) });
		}
		reportedMissingLimit = Boolean(noLimit);

		const cutter = getCuttingSpindle(state, options);
		const spindle = cutter && state.spindles[cutter];
		const css = cutter === "main" && state.spindleMode === "css";
		const speedKnown = css ? speeds.main.cssKnown : speeds[cutter]?.speedKnown;
		const speed = cutter === "live" ? state.liveToolRpm : state.rpm;
		const stopped = spindle && (spindle.running === false || (spindle.running && speedKnown
			&& (css ? state.cssSurfaceSpeed : speed) === 0));
		// What the block does takes far longer to work out, and only matters to a limit or a stop.
		if (!stopped && !hasLimits) return { findings, advancedPosition: false };

		const cycle = hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options);
		const cutting = !words.some(word => word.letter === "G" && !Number.isFinite(word.value))
			&& isFeedMoveBlock(words, motionCode, state, options);
		const activeMotion = getActiveMotionCode(words, motionCode, state, options);
		const threading = state.threading && activeMotion === 1;
		const feedMode = threading ? "perRev" : state.feedMode;
		const move = { feedMode, threading };
		// The controller may apply a stop after the move on the same block.
		const cutsStopped = cutting && stopped && !spindle.isStopping && !(cycle && cycleDrivesSpindle(state, options));
		const stopCheck = cutsStopped && reported.spindleStopped[cutter] !== spindle.changes && (cutter === "live" ? liveSwitch : spindleSwitch);
		// A cycle can thread in feed per minute too: its own moves say.
		const stoppedFeedCheck = checks.stoppedFeed && cutsStopped && !spindle.mayRun && reported.stoppedFeed[cutter] !== spindle.changes && (cycle || isRevolutionFeed(move, state));
		const estimateCss = cssRunning && speeds.main.cssKnown && limitKnown && Number.isFinite(rpmThreshold);
		const estimateFeed = cutting && feedKnown && Number.isFinite(feedThreshold);
		const needPath = stopCheck || stoppedFeedCheck || estimateCss || (estimateFeed && (feedMode === "inverseTime" || (feedMode === "perRev" && css)));
		let moves;
		let advancedPosition = false;
		const atSpindle = estimateCss ? { ...state, position: clonePosition(state.position) } : undefined;
		if (atSpindle) rebaseVisionPositionForCoordinateSystem(atSpindle, state.coordinateSystem, options);
		const startX = atSpindle?.position.x;
		if (needPath && cycle) {
			moves = expandActiveCycle(words, state, options)?.map(step => step.estimate).filter(Boolean);
			advancedPosition = Boolean(moves);
		} else if (needPath && REPORT_MOTION_CODES.has(activeMotion) && !findReferenceMove(words, options)
			&& !isDwellLine(words, options) && hasMotionAxisWords(words, options, state)) {
			moves = [estimateMotion(words, activeMotion, state, options, estimateCss)];
			advancedPosition = true;
		}
		const hasTravel = !moves || moves.some(move => !Number.isFinite(move.distance) || move.distance > 0 || move.start?.c !== move.end?.c);
		const moveWord = () => findFeedMoveWord(words, motionCode, state, options);
		// One finding for a move: the machine's own check comes first.
		const feedsStopped = stoppedFeedCheck && (cycle && moves ? moves.filter(({ motionCode }) => motionCode !== 0) : [move]).some(item => isRevolutionFeed(item, state));
		if ((stopCheck || feedsStopped) && hasTravel) {
			findings.push({ kind: stopCheck ? "spindleStopped" : "stoppedFeed", spindle: cutter === "live" ? metaText("live tool") : mill ? metaText("mill spindle") : metaText("lathe main spindle"),
				word: moveWord(), dependsOnEntry: spindle.running === false && !spindle.isCommanded });
			if (stopCheck) reported.spindleStopped[cutter] = spindle.changes;
			if (feedsStopped) reported.stoppedFeed[cutter] = spindle.changes;
		}

		if (Number.isFinite(rpmThreshold)) {
			const startRpm = Number.isFinite(startX) ? getEffectiveRpm({ x: startX }, state, options) || 0 : 0;
			const rpm = estimateCss
				? Math.max(startRpm, ...readCssRpms(moves, move => move.safetyMaxRpm ?? move.maxRpm))
				: !css && speeds[cutter]?.speedKnown && (s && !limitWord || spindleWord) ? speed : NaN;
			const measured = Boolean(s || spindleWord || advancedPosition);
			const repeated = estimateCss && reportedCssRpm && !s && !spindleWord;
			if (rpm > rpmThreshold && measured && !repeated) {
				findings.push({ kind: "excessiveSpindleRpm", value: rpm, limit: rpmThreshold, css: estimateCss,
					word: estimateCss ? spindleWord || (s && !limitWord ? s : moveWord()) : s || spindleWord });
			}
			if (!estimateCss) reportedCssRpm = false;
			else if (measured) reportedCssRpm = rpm > rpmThreshold;
		}
		if (estimateFeed && hasTravel) {
			let rate = NaN;
			if (feedMode === "inverseTime") {
				const move = moves?.[0];
				if (!cycle && !move?.usedArcFallback) rate = (move?.feedDistance || move?.distance) * state.feed;
			} else if (feedMode === "perRev") {
				if (spindle?.running && speedKnown) {
					const cssRpms = css ? readCssRpms(moves, move => move.maxRpm) : [];
					// No move gives a CSS RPM (an arc fallback, say): no rate to check.
					const rpm = css
						? (cssRpms.length ? Math.max(...cssRpms) : NaN)
						: cutter === "live" ? speed : getEffectiveRpm(state.position, state, options);
					if (limitKnown || cutter === "live") rate = getFeedRatePerMinute(state.feed, rpm, feedMode);
				}
			} else {
				rate = getFeedRatePerMinute(state.feed, NaN, feedMode);
			}
			const units = settings.cuttingFeedUnits || "mm";
			// A program without G20 or G21 is read in the limit's unit.
			const programUnits = state.programUnits || units;
			if (units !== programUnits) rate *= units === "inch" ? 1 / MM_PER_INCH : MM_PER_INCH;
			if (rate > feedThreshold) findings.push({ kind: "excessiveFeed", value: rate, limit: feedThreshold, units, word: f || moveWord() });
		}
		return { findings, advancedPosition };
	}

	// The CSS RPMs the moves reach, leaving out arcs estimated by a fallback.
	function readCssRpms(moves, read) {
		return (moves || []).filter(move => !move.usedArcFallback).map(read).filter(Number.isFinite);
	}

	return { visitBlock };
}

// The block's own G2/G3, or the modal one when a block with axis words
// continues an arc: on FANUC, G02 X10. R5. then X20. R10. cuts two arcs. A G2 on
// its own moves nothing: the arc is the next block's.
function getArcCheckMotionCode(words, motionCode, state, options) {
	if (Number.isFinite(motionCode)) return hasMotionAxisWords(words, options, state) ? motionCode : undefined;
	const activeMotionCode = getActiveMotionCode(words, motionCode, state, options);
	if (activeMotionCode !== 2 && activeMotionCode !== 3) return undefined;
	if (isDwellLine(words, options) || findReferenceMove(words, options)) return undefined;
	if (hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)) return undefined;
	return hasMotionAxisWords(words, options, state) ? activeMotionCode : undefined;
}

// A block that cuts at the modal feed: G1/G2/G3 motion, or a canned cycle hole.
function isFeedMoveBlock(words, motionCode, state, options) {
	// Only asks; expandReferenceReturn would move the tool as a side effect.
	if (isDwellLine(words, options) || findReferenceMove(words, options)) return false;
	// The first line of a two-line cycle only sets values.
	if (hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)) return !state.cannedCycle?.isFirstLine;
	// Some controls take a skip move's feed from a parameter.
	if (isSkipMove(words, options)) return false;
	const activeMotionCode = getActiveMotionCode(words, motionCode, state, options);
	return activeMotionCode !== 0 && REPORT_MOTION_CODES.has(activeMotionCode) && hasMotionAxisWords(words, options, state);
}

// The word to underline: the block's motion or cycle code, else its first axis word.
function findFeedMoveWord(words, motionCode, state, options) {
	const cycleCode = getCannedCycleCode(words, options);
	const code = Number.isFinite(cycleCode) ? cycleCode : motionCode;
	const codeWord = Number.isFinite(code) && [...words].reverse().find(word => word.letter === "G" && Number.isFinite(word.value)
		&& Math.abs(word.value - code) < 0.000001);
	const word = codeWord || words.find(word => /^[XYZUVWABCIJKRH]$/.test(word.letter)) || words[0];
	return word ? { start: word.start, end: word.end, text: `${word.letter}${word.raw}` } : undefined;
}

// Which position axis a word sends somewhere: C takes the place of Y in polar
// interpolation, and isn't followed on a mill.
function getPositionAxis(word, state, options) {
	const axis = LATHE_CYCLE_AXES[word.letter];
	if (state.polarInterpolation === HAAS_POLAR) return axis === "c" ? undefined : axis;
	if (state.cylinder?.isHaas && axis === "y") return "c";
	if (state.polarInterpolation) return axis === "c" ? "y" : axis === "y" ? undefined : axis;
	return axis === "c" && options.machineMode === "mill" ? undefined : axis;
}

// ---- Axes whose place isn't certain -------------------------------------------
// The reports draw an axis they can't place where it last was, and say so. Its letter is
// then in `state.unsureAxes`, so that an arc from there isn't called illegal.

const POSITION_AXES = "xyzc";

// After the block before this one.
function settleUnsureAxes(state, options) {
	const { lastWords, unsureAxes } = state;
	if (!lastWords) return;
	state.lastWords = undefined;
	if (state.leavesFlow) loseFlow(state);
	else if (unsureAxes || lastWords.some(word => !Number.isFinite(word.value))) {
		const axes = new Set(unsureAxes);
		noteUnknownAxes(lastWords, state, options, axes);
		state.unsureAxes = [...axes].join("");
		if (!axes.size) state.lostFlow = false;
	}
	state.leavesFlow = false;
}

// Positions, offsets and cycle heights from before a change of units aren't converted.
function changeProgramUnits(units, state) {
	if (state.positionUnits && state.programUnits !== units) state.unsureAxes = POSITION_AXES;
	state.programUnits = units;
}

function loseFlow(state) {
	state.unsureAxes = POSITION_AXES;
	state.lostFlow = true;
	const { main, live } = state.spindles;
	state.spindles = { ...state.spindles, main: { ...main, isUnsure: true }, live: { ...live, isUnsure: true } };
}

// Read as written, a line after a jump, a loop's end or another program's start isn't
// reached from the one above it.
function noteWrittenFlow(codeLine, state, options) {
	settleUnsureAxes(state, options);
	state.isWritten = true;
	if (!/[O:]\s*\d|GOTO|END|ELSE/i.test(codeLine) && !state.jumpTargets) return;
	const label = state.jumpTargets && /^\s*\/?\s*N0*(\d+)/i.exec(codeLine);
	const isProgramStart = /^\s*[O:]\s*\d/i.test(codeLine);
	if (isProgramStart) state.positionUnits = undefined;
	if (isProgramStart || label && (state.jumpTargets.includes(` ${label[1]} `) || state.jumpTargets.includes("?"))) loseFlow(state);
	const jumps = [...codeLine.matchAll(/(?<![#A-Z_])GOTO\s*(?:0*(\d+))?/gi)];
	if (jumps.length) state.jumpTargets = (state.jumpTargets || "") + jumps.map(match => ` ${match[1] || "?"} `).join("");
	state.leavesFlow = jumps.length > 0 || /(?<![#A-Z_])(?:END\s*\d|ENDIF|ELSE)/i.test(codeLine);
}

// Keeps the axes that aren't known, after a block. A position the program or the machine
// gives makes an axis known again; a step doesn't.
function noteUnknownAxes(words, state, options, unknownAxes) {
	if (!unknownAxes.size && words.every(word => Number.isFinite(word.value))) return;
	const command = words.find(word => word.setPosition);
	if (command) {
		for (const axis of Object.keys(command.setPosition.machine)) unknownAxes.delete(axis);
		for (const letter of command.setPosition.unresolved) unknownAxes.add(LATHE_CYCLE_AXES[letter]);
		return;
	}
	const reference = findReferenceMove(words, options);
	const isCycle = hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options);
	if (isDwellLine(words, options) || !(reference || isCycle || hasMotionAxisWords(words, options, state))) return;
	const goesHome = reference && REFERENCE_RETURNS.has(reference.operation);
	for (const word of words) {
		const axis = getPositionAxis(word, state, options);
		// A cycle's Z is its depth.
		if (!axis || isCycle && axis === "z") continue;
		if (goesHome) unknownAxes.delete(axis);
		else if (!Number.isFinite(word.value)) unknownAxes.add(axis);
		else if (state.distanceMode !== "incremental" && !"UVWH".includes(word.letter)) unknownAxes.delete(axis);
	}
}

function analyzeArcWords(words, motionCode, state, options, unknownAxes = []) {
	if ((motionCode !== 2 && motionCode !== 3) || isCoordinateSettingLine(words, options)) {
		return undefined;
	}

	const motionWord = [...words].reverse().find(word => word.letter === "G"
		&& Number.isFinite(word.value)
		&& Math.trunc(word.value) === motionCode);
	options = withCylinderAxes(options, state);
	const calculationState = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(calculationState, state.coordinateSystem, options);
	const start = calculationState.position;
	for (const axis of unknownAxes) start[axis] = NaN;
	const end = makeEndPosition(start, words, state.distanceMode, options, state.polarInterpolation);
	const arcOptions = withProgramUnitArcTolerance(options, state);

	return {
		motionCode,
		arcPlane: state.arcPlane,
		// A modal continuation has no G2/G3 word: underline the whole block.
		motionRange: motionWord ? { start: motionWord.start, end: motionWord.end }
			: words.length ? { start: words[0].start, end: words[words.length - 1].end } : undefined,
		validation: validateArc(toArcOffsetWords(words, start, state, options), start, end, state, arcOptions)
	};
}

// The check behind Alert's illegal arc and the reports' warning.
function validateArc(words, start, end, state, options) {
	end = clonePosition(end);
	for (const word of words) {
		const axis = !Number.isFinite(word.value) && getPositionAxis(word, state, options);
		if (axis) end[axis] = NaN;
	}
	if (state.cylinder) return validateCylinderArc(words, start, end, state, options);
	return validateArcGeometry(words, start, end, state.arcPlane, options, state.polarInterpolation);
}

// The bottom bar's entries, by status group. A code that turns its group off has
// no entry: what's left is what's on.
function applyStatusModalState(words, statusState, options = {}) {
	for (const match of resolveGCodeOperations(words, options)) {
		const definition = G_CODE_OPERATION_DEFINITIONS[match.operation];
		// A motion code also cancels a cycle; G80 alone leaves the motion mode as it was.
		if (Number.isFinite(definition.motionCode) && !definition.oneBlock || definition.isPass) statusState.delete("cycle");
		if (match.operation === G_CODE_OPERATIONS.SPINDLE_STOP && stopsLiveTool(options)) statusState.delete("liveTool");
		const offWord = definition.statusOffAtZero && lastWord(words, definition.statusWord);
		const isOff = isHaasCylinder(match, options) ? endsHaasCylinder(words) : offWord && offWord.value === 0;
		if (definition.statusOff || isOff) statusState.delete(definition.statusGroup);
		else setStatusModalEntry(statusState, match, words, options);
	}
}

function isHaasCylinder(match, options) {
	return match.operation === G_CODE_OPERATIONS.CYLINDRICAL_INTERPOLATION && isHaasLathe(options);
}

function setStatusModalEntry(statusState, match, words, options) {
	const definition = G_CODE_OPERATION_DEFINITIONS[match.operation];
	const group = STATUS_MODAL_GROUPS.find(candidate => candidate.key === definition.statusGroup);
	if (!group) return;

	const argument = match.argumentWord ? { letter: match.argumentWord, value: match.argument }
		: isHaasCylinder(match, options) ? getHaasCylinderSize(words) : definition.statusWord ? lastWord(words, definition.statusWord) : undefined;
	statusState.set(group.key, {
		key: group.key,
		order: group.order,
		operation: match.operation,
		code: `${formatDialectWord(match.word.value, match.word.letter)}${argument && Number.isFinite(argument.value) ? ` ${argument.letter}${formatCodeNumber(argument.value)}` : ""}`,
		label: getOperationLabel(match.operation, options),
		shortLabel: getOperationShortLabel(match.operation, options)
	});
}

// The machine's own grouped commands (M80 Open door, M81 Close door): the last
// one run in each group is shown after the dialect's groups, in the order the
// groups were first used. A group has no entry until one of its codes runs.
const COMMAND_GROUP_ORDER = 200;
function applyCommandGroupState(codeLine, statusState, macroValues, macroAliases, options) {
	const entries = getCommandGroupEntries(parseWords(codeLine, macroValues, macroAliases), options);
	for (const { word, code, name, group } of entries) {
		const key = `command:${group.toLowerCase()}`;
		const existing = statusState.get(key);
		statusState.set(key, {
			key,
			order: existing ? existing.order : COMMAND_GROUP_ORDER + [...statusState.keys()].filter(item => item.startsWith("command:")).length / 1000,
			command: code,
			group,
			code: formatDialectWord(word.value, word.letter),
			label: name ? `${name} (${group})` : group,
			shortLabel: name || group
		});
	}
}

// Cylindrical interpolation changes the feed mode, and its end the plane, with no code of their own.
function showRestoredModes(statusState, state, options) {
	for (const [group, operation] of [["feedMode", FEED_MODE_OPERATIONS[state.feedMode]], ["plane", PLANE_OPERATIONS[state.arcPlane]]]) {
		const shown = statusState.get(group);
		if (shown && shown.operation !== operation) setDefaultDialectStatusEntry(statusState, operation, options);
	}
}

function formatDialectWord(value, letter = "G") {
	const code = formatCodeNumber(value);
	return `${letter}${Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) < 10 ? code.padStart(2, "0") : code}`;
}

function formatCodeNumber(value) {
	return Number(value).toString();
}

// An active cycle is shown in place of the motion mode under it.
function getStatusModalEntries(statusState, machiningMode) {
	const cycle = statusState.get("cycle");
	const entries = [...statusState.values()]
		.filter(entry => entry !== cycle && !(cycle && entry.key === "motion"))
		.concat(cycle ? { ...cycle, key: "motion" } : [])
		.sort((a, b) => a.order - b.order);
	return machiningMode ? [{ key: "machiningMode", code: machiningMode, label: metaText("Cutting mode") }, ...entries] : entries;
}

function formatModalStateStatus(modalState, verbose) {
	const entries = modalState && Array.isArray(modalState.modalGroups)
		? modalState.modalGroups
		: [];

	return entries
		.map(entry => verbose ? `${entry.code} (${entry.shortLabel || entry.label})` : entry.code)
		.join(" ");
}

function lastWord(words, letter) {
	for (let index = words.length - 1; index >= 0; index--) {
		if (words[index].letter === letter) {
			return words[index];
		}
	}

	return undefined;
}

function estimateMotion(words, motionCode, state, passOptions, measureCssRpm = false) {
	const options = withCylinderAxes(passOptions, state);
	const { cylinder } = state;
	const displayStart = normalizeRotaryPosition(clonePosition(state.position), options, state.polarInterpolation);
	const startCoordinateSystem = state.positionCoordinateSystem || state.coordinateSystem;
	const machineCoordinate = hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options);
	const endCoordinateSystem = machineCoordinate ? "G53" : state.coordinateSystem;
	const frames = { machineCoordinate, coordinateSystem: state.coordinateSystem, startCoordinateSystem, endCoordinateSystem };
	const calculationState = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(calculationState, endCoordinateSystem, options);
	if (machineCoordinate && turnsC(words)) calculationState.position = normalizeRotaryPosition(calculationState.position, options, state.polarInterpolation);
	const start = calculationState.position;
	const end = makeEndPosition(start, words, state.distanceMode, options, state.polarInterpolation);
	const crossedAxes = findCrossedAxes(words, state, machineCoordinate);
	// `,R`/`,C` corners shorten this move; the programmed end stays the position.
	const { cornerStart, cornerPlan } = state;
	state.cornerStart = undefined;
	state.cornerPlan = undefined;

	if (!hasKnownPosition(start) || !hasKnownPosition(end)) {
		const lost = describeLostAxes(start, state);
		applyPositionUpdate(words, state, options);
		const unavailable = makeUnavailableEstimate(motionCode, displayStart, normalizeRotaryPosition(end, options, state.polarInterpolation), lost || metaText("Start or end position is incomplete."));
		if (lost) unavailable.lost = true;
		if (cornerPlan && cornerPlan.reason) unavailable.warnings.push(cornerPlan.reason);
		return { ...unavailable, ...frames };
	}

	const arcWords = motionCode === 2 || motionCode === 3 ? toArcOffsetWords(words, start, state, options) : words;
	const arcOptions = withProgramUnitArcTolerance(options, state, DEFAULT_ARC_RADIUS_TOLERANCE);
	const placement = getPlacement(state, options, endCoordinateSystem, state.previousRotaryAngles);
	const pathOptions = motionCode === 0 && placement ? { ...arcOptions, axisMap: makeAxisMap(placement) } : arcOptions;
	const slidesPath = placement?.tiltedPlane && !placement.tcp && isTurning(placement) ? getPlacement(state, options, "G53", state.previousRotaryAngles) : undefined;
	let path = cylinder ? buildCylinderPath(motionCode, start, end, arcWords, state, arcOptions)
		: buildPathPoints(motionCode, start, end, arcWords, state.arcPlane, pathOptions, state.polarInterpolation);
	const corner = cornerPlan && cornerPlan.corner;
	const trimmed = Boolean(corner || cornerStart);
	if (trimmed) {
		const element = corner ? cornerPlan.element : cornerStart.element;
		path = buildTrimmedPath(element, cornerStart ? cornerStart.distance : 0, corner ? cornerPlan.distance : element.length, path, start, options);
	}
	const pathStart = trimmed ? path.points[0] : start;
	const pathEnd = trimmed ? path.points[path.points.length - 1] : end;
	// The same validator and default tolerance as Alert's illegal-arc check, so an arc
	// the control would reject never looks fine in the report.
	const validation = motionCode === 2 || motionCode === 3 ? validateArc(arcWords, start, end, state, arcOptions) : undefined;
	// The straight line in place of an unknown arc says nothing about its length.
	const isUnknownArc = path.usedArcFallback && validation && validation.valid === undefined;
	const isUnknownLength = isUnknownArc || crossedAxes.length > 0;
	const distance = isUnknownLength ? NaN : sumPathDistance(path, options);
	const rotaryFeedDistance = isUnknownLength ? NaN : cylinder ? motionCode === 0 ? NaN : getCylinderFeedDistance(start, end, path, state, options)
		: path.rotaryMotion && motionCode === 1
		? options.rotaryFeedRule === "physical" ? integrateRotaryTravel(start, end, options) : getRotaryFeedDistance(start, end, options)
		: NaN;
	const geometry = makeMotionGeometry(motionCode, pathStart, pathEnd, path, state, options);
	if (crossedAxes.length) Object.assign(geometry, { delta: { ...geometry.delta, ...Object.fromEntries(crossedAxes.map(axis => [axis, NaN])) }, angles: undefined });
	const skip = isSkipMove(words, options);
	// A thread's F is its lead, whatever the feed mode.
	const threading = motionCode === 1 && state.threading && !skip;
	const feedMode = threading ? "perRev" : state.feedMode;
	// A live tool's S is always RPM, and the main spindle's limits aren't its own.
	const spindle = state.liveTool ? { spindleMode: "fixed", rpm: state.liveToolRpm, hasNoRpmLimit: true } : { spindleMode: state.spindleMode, rpm: state.rpm };
	const feedState = threading || state.liveTool ? { ...state, feedMode, ...spindle } : state;
	// Under tool centre point control F is the tip's speed along the part.
	const rotaryDegrees = motionCode === 1 && !threading && !(state.tcp && distance > 0) ? getMillRotaryFeed(state, options) : undefined;
	const rotarySeconds = motionCode === 0 ? getRotaryRapidSeconds(state, options) : undefined;
	let timing;
	if (motionCode === 0) {
		const [from, to] = getAxisTravel(start, end, endCoordinateSystem, placement, state, options);
		timing = estimateRapidTime(distance, withProgramUnitRapidRates(options, state), from, to, path.rotaryMotion);
		if (rotarySeconds > 0) timing = { ...timing, timeSeconds: distance > 0 ? Math.max(timing.timeSeconds, rotarySeconds) : rotarySeconds };
	} else if (feedMode === "inverseTime") {
		timing = { ...estimatePathRpmRange(path, feedState, options), timeSeconds: state.feed > 0 ? 60 / state.feed : NaN };
	} else if (!cylinder && path.rotaryMotion && motionCode === 1 && options.rotaryFeedRule === "physical") {
		timing = estimatePhysicalRotaryTime(start, end, feedState, options);
	} else if (Number.isFinite(rotaryFeedDistance)) {
		timing = estimateLinearPathTime({ points: [start, end] }, feedState, options, rotaryFeedDistance);
	} else if (Number.isFinite(rotaryDegrees) && Number.isFinite(distance)) {
		timing = estimateLinearPathTime({ points: [start, end] }, feedState, options, Math.hypot(distance, rotaryDegrees));
	} else if (path.rotaryMotion) {
		timing = { timeSeconds: NaN, minRpm: NaN, maxRpm: NaN };
	} else if (threading) {
		// The lead is along the axis that moves furthest.
		const travel = ["x", "y", "z"].map(axis => Math.abs(toPhysicalAxisDistance(axis, pathEnd[axis] - pathStart[axis], options)));
		timing = estimateLinearPathTime(path, feedState, options, Math.max(...travel.filter(Number.isFinite)));
	} else {
		timing = motionCode === 0 ? estimateRapidTime(distance, withProgramUnitRapidRates(options, state)) : estimatePathTime(path, feedState, options);
	}
	const isStopped = motionCode !== 0 && !skip && isRevolutionFeedStopped({ feedMode, threading }, state, options);
	if (isStopped) timing = { timeSeconds: NaN, minRpm: NaN, maxRpm: NaN };
	// A corner can use up the whole move.
	const usedUp = trimmed && distance < 1e-9;
	// Nor does a move to where the tool already is take time, when that's certain.
	const staysPut = distance === 0 && !path.rotaryMotion && !(rotaryDegrees > 0) && !(rotarySeconds > 0) && !path.usedArcFallback && (motionCode === 0 || feedMode !== "inverseTime")
		&& !words.some(word => "XYZCUVWH".includes(word.letter) && !Number.isFinite(word.value))
		&& ["x", "y", "z"].every(axis => Number.isFinite(start[axis]) === Number.isFinite(end[axis]));
	if (usedUp || staysPut) timing = { ...timing, timeSeconds: 0 };
	if (isUnknownLength && (motionCode === 0 || feedMode !== "inverseTime")) timing = { ...timing, timeSeconds: NaN };
	const warnings = collectUnresolvedWordWarnings(words, [...(state.polarInterpolation === true
		? ["X", "C", "Z", "U", "H", "W", "F"]
		: ["X", "Y", "Z", "C", "U", "V", "W", "H", "F"]), ...(validation ? ["I", "J", "K", "R"] : [])]);

	if (cylinder && !Number.isFinite(cylinder.radius)) warnings.push(cylinder.isHaas ? metaText("The cylinder's radius isn't known: {0} needs an R or Q KAIJU can work out.", cylinder.word)
		: metaText("The cylinder's radius isn't known: {0} needs a C KAIJU can work out.", cylinder.word));
	else if (path.rotaryMotion && !isUnknownLength && !isStopped && !Number.isFinite(timing.timeSeconds)) warnings.push(motionCode === 1 && options.rotaryFeedRule === "linearOnly" ? metaText("Linear-only rotary feed needs linear travel to estimate time.") : metaText("Rotary C timing requires a known rate and supported interpolation rule."));
	const unknownCode = describeUnknownCode(words, options);
	if (unknownCode) warnings.push(unknownCode);
	const transformWarning = describeActiveTransforms(state, options);
	if (transformWarning) warnings.push(transformWarning);
	warnings.push(...state.lastTransformWarnings, ...describePlacement(placement, state, machineCoordinate));
	const unitSwitch = describeUnitSwitch(state, options);
	if (unitSwitch) warnings.push(unitSwitch);
	const cycleLeftOn = machineCoordinate && (state.cannedCycle ? `G${state.cannedCycle.code}` : getModalCycleKind(state.recognisedCycle) && formatMatchedWord(state.recognisedCycle));
	if (cycleLeftOn) warnings.push(metaText("{0} is still on. KAIJU draws this as a move without a hole, but doesn't know what the control does with it: put {1} before it.", cycleLeftOn, getGCodeWordForOperation(G_CODE_OPERATIONS.CYCLE_CANCEL, options) || metaText("a cancel")));
	if (state.extendedWorkOffset && !machineCoordinate) warnings.push(metaText("KAIJU doesn't know where {0} is: this move is drawn in {1}.", state.extendedWorkOffset, state.coordinateSystem));
	if (crossedAxes.length) {
		const from = state.extendedAxes?.[crossedAxes[0]] || (startCoordinateSystem === "G53" ? metaText("machine coordinates") : startCoordinateSystem);
		warnings.push(metaText("The distance from {0} to {1} isn't known.", from, machineCoordinate ? metaText("machine coordinates") : state.extendedWorkOffset || endCoordinateSystem));
	}
	if (cornerPlan && cornerPlan.reason) warnings.push(cornerPlan.reason);
	if (options.machineMode !== "mill" && motionCode === 1 && !threading && !skip) warnings.push(...describeLatheShapeWords(words, state));
	const polarNote = describeOtherPolarAxis(words, state);
	if (polarNote) warnings.push(polarNote);
	const compensationNote = describeCutterCompensation(state, options);
	if (compensationNote) warnings.push(compensationNote);
	// As programmed: a mirror image draws a G2 as a G3.
	const isMirrored = Number.isFinite(state.transformMotionCode) && motionCode === state.transformMotionCode;
	const motionWord = getMotionWord(isMirrored ? 5 - motionCode : motionCode, options, words, threading);
	if (skip) {
		const touch = readTouch(words, start, makeProgrammedEnd(start, words, state.distanceMode, options, state.polarInterpolation), options);
		warnings.push(touch ? touch.note : metaText("{0} stops where the probe touches. It's drawn and timed to its end.", motionWord));
	}
	const unsureStart = describeUnsureArcStart(validation, path, state);
	if (unsureStart) warnings.push(unsureStart);
	else if (isUnknownArc) {
		const isShapeUnknown = words.some(word => "IJKR".includes(word.letter) && !Number.isFinite(word.value));
		if (!cylinder || Number.isFinite(cylinder.radius)) warnings.push(isShapeUnknown ? metaText("This arc's radius or centre isn't known, so it's shown as a straight line.") : metaText("This arc's start or end isn't known, so it's shown as a straight line."));
	} else if (cylinder && path.usedArcFallback) {
		if (validation && validation.valid === false) warnings.push(metaText("Illegal arc: {0} It's shown as a straight line. The control would alarm.", validation.message));
	} else if (validation && path.usedArcFallback) {
		warnings.push(metaText("This arc can't be drawn as programmed (its radius or centre doesn't fit the end point), so it's shown as a straight line. The control would alarm."));
	} else if (validation && validation.valid === false) {
		warnings.push(validation.code === "conflictingDefinition"
			? metaText("Illegal arc: {0} KAIJU draws the I/J/K centre.", validation.message)
			: metaText("Illegal arc: {0} The control would alarm.", validation.message));
	}
	if ((Number.isFinite(rotaryFeedDistance) ? rotaryFeedDistance : rotaryDegrees > 0 ? rotaryDegrees : distance) <= 0 && !usedUp && !(motionCode === 0 && path.rotaryMotion) && !isTurning(placement)) {
		warnings.push(metaText("Move distance is zero."));
	}

	if (motionCode === 0 && !Number.isFinite(timing.timeSeconds) && (distance > 0 || path.rotaryMotion)) {
		warnings.push(metaText("Rapid rate is unknown or zero."));
	}

	if (motionCode !== 0 && (!Number.isFinite(state.feed) || state.feed <= 0)) {
		warnings.push(feedMode === "inverseTime" ? metaText("Feed is unknown or zero: {0} needs an F in each block.", getFeedModeWord(state.feedMode, options)) : metaText("Feed is unknown or zero."));
	}

	if (isStopped && !staysPut) warnings.push(REVOLUTION_FEED_STOPPED);
	else if (motionCode !== 0 && feedMode === "perRev" && spindle.spindleMode === "fixed" && (!Number.isFinite(spindle.rpm) || spindle.rpm <= 0)) {
		warnings.push(metaText("Fixed RPM is unknown or zero."));
	}

	if (motionCode !== 0 && feedMode === "perRev" && spindle.spindleMode === "css" && (!Number.isFinite(state.cssSurfaceSpeed) || state.cssSurfaceSpeed <= 0)) {
		warnings.push(metaText("CSS surface speed is unknown or zero."));
	}

	if (motionCode !== 0 && spindle.spindleMode === "css" && !Number.isFinite(getEffectiveRpmLimit(state, options))) {
		warnings.push(metaText("No RPM limit found; CSS estimate is unclamped."));
	}

	applyPositionUpdate(words, state, options);
	if (corner) state.cornerStart = cornerPlan.next;

	const estimate = {
		motionCode,
		motionWord,
		...(skip ? { skip } : {}),
		...(threading ? { threading } : {}),
		...frames,
		start: cornerStart ? clonePosition(pathStart) : displayStart,
		pathCoordinateSystem: slidesPath ? "G53" : endCoordinateSystem,
		end: normalizeRotaryPosition(corner ? clonePosition(pathEnd) : end, options, state.polarInterpolation),
		distance,
		feedDistance: rotaryFeedDistance,
		timeSeconds: timing.timeSeconds,
		minRpm: timing.minRpm,
		maxRpm: timing.maxRpm,
		...(measureCssRpm && state.spindleMode === "css" && !path.usedArcFallback
			? { safetyMaxRpm: estimatePathRpmRange(path, state, options).maxRpm } : {}),
		feed: state.feed,
		feedMode,
		feedModeWord: feedMode === state.feedMode ? getFeedModeWord(feedMode, options) : undefined,
		spindleMode: spindle.spindleMode,
		spindleModeWord: state.liveTool || getGCodeWordForOperation(
			state.spindleMode === "css" ? G_CODE_OPERATIONS.SPINDLE_CSS : G_CODE_OPERATIONS.SPINDLE_FIXED_RPM,
			options
		),
		rpmLimitWord: getGCodeWordForOperation(G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT, options),
		rpm: spindle.rpm,
		cssSurfaceSpeed: state.cssSurfaceSpeed,
		rpmLimit: state.rpmLimit,
		polarInterpolation: state.polarInterpolation,
		...(cylinder ? { cylinderRadius: cylinder.radius } : {}),
		machiningMode: getMachiningMode(state, options),
		geometry,
		// A tilted plane whose rotary axes turn in the move: the slides go straight, so the tool
		// doesn't follow the plane.
		pathPoints: slidesPath ? samplePlacedPath(path.points.map(point => toSlidesPoint(point, endCoordinateSystem, state, options)), slidesPath) : samplePlacedPath(path.points, placement),
		usedArcFallback: path.usedArcFallback,
		...(crossedAxes.length ? { crossesUnknownFrame: true } : {}),
		...(placement ? { placement: slidesPath || placement } : {}),
		...getToolAxes(placement, state),
		warnings
	};
	// The corner is cut at the end of this block, at this block's feed.
	if (corner) estimate.corner = makeCornerEstimate(estimate, cornerPlan, start, feedState, options);
	return estimate;
}

// An extended work offset (G54.1 P1) isn't placed on the machine: the axes that go
// between one and any other frame, however far that is.
function findCrossedAxes(words, state, machineCoordinate) {
	if ((!state.extendedWorkOffset && !state.extendedAxes) || state.distanceMode === "incremental") return [];
	const frame = machineCoordinate ? undefined : state.extendedWorkOffset || undefined;
	return Object.keys(state.position).filter(axis => Number.isFinite(state.position[axis]) && state.extendedAxes?.[axis] !== frame
		&& words.some(word => AXIS_BY_LETTER[word.letter] === axis));
}

// Which extended work offset each axis was last sent to a position in, if any.
function noteExtendedAxes(words, state, coordinateSystem) {
	if ((!state.extendedWorkOffset && !state.extendedAxes) || state.distanceMode === "incremental") return;
	const axes = { ...state.extendedAxes };
	for (const word of words) {
		const axis = AXIS_BY_LETTER[word.letter];
		if (!axis) continue;
		if (state.extendedWorkOffset && coordinateSystem !== "G53") axes[axis] = state.extendedWorkOffset;
		else delete axes[axis];
	}
	state.extendedAxes = Object.keys(axes).length ? axes : undefined;
}

function makeCornerEstimate(estimate, plan, start, state, options) {
	const { element, motionCode, label } = plan.corner;
	const shape = element.kind === "arc" ? { kind: "arc", direction: motionCode === 2 ? "CW" : "CCW", plane: `${element.u}${element.v}`.toUpperCase() } : { kind: "linear" };
	const path = buildTrimmedPath(element, 0, element.length, shape, start, options);
	const first = path.points[0];
	const last = path.points[path.points.length - 1];
	// The block's inverse time F doesn't say how long its corner takes.
	const timing = state.feedMode === "inverseTime" ? { timeSeconds: NaN }
		: isRevolutionFeedStopped(estimate, state, options) ? { timeSeconds: NaN, minRpm: NaN, maxRpm: NaN } : estimatePathTime(path, state, options);
	return {
		...estimate,
		...timing,
		motionCode,
		motionWord: getMotionWord(motionCode, options),
		cornerLabel: label,
		startCoordinateSystem: estimate.endCoordinateSystem,
		start: clonePosition(first),
		end: clonePosition(last),
		distance: sumPathDistance(path, options),
		feedDistance: NaN,
		geometry: makeMotionGeometry(motionCode, first, last, path, state, options),
		pathPoints: path.points,
		usedArcFallback: false,
		warnings: estimate.warnings.filter(warning => warning === REVOLUTION_FEED_STOPPED || /^(Feed|Fixed RPM|CSS surface|No RPM)/.test(warning))
	};
}

// A corner without its comma on a lathe (X40. C-1. or Z-20. R2.), which FANUC (parameter
// 3405 bit 4) and Mitsubishi (#1272 bit 6) allow: read as `,C` and `,R`. C is still the
// axis where C-axis mode is on, or where the program turned C before and nothing since says
// the spindle is turning the part (C-axis mode off, or surface speed). As on the control,
// it's a corner only on a straight feed move of one axis that is long enough for it.
function readPlainCorner(words, state, options) {
	const word = lastWord(words, "C") || lastWord(words, "R");
	const turnsAxis = word?.letter === "C" || words.some(({ letter }) => letter === "H");
	if (!word && !turnsAxis) return;
	if (word && isPlainCorner(word, words, state, options)) {
		word.letter = `,${word.letter}`;
		word.plain = true;
	} else if (turnsAxis && !state.polarInterpolation && (hasMotionAxisWords(words, options, state) || findReferenceMove(words, options))) state.usesCAxis = true;
}

function isPlainCorner(word, words, state, options) {
	if (state.motionCode !== 1 || state.threading || isSkipMove(words, options) || state.liveTool || state.cAxisMode) return false;
	if (word.letter === "C" && state.usesCAxis && state.cAxisMode !== false && state.spindleMode !== "css") return false;
	if (words.filter(({ letter }) => "XUZW".includes(letter)).length !== 1 || words.some(({ letter }) => "YVHIJKR".includes(letter) && letter !== word.letter)) return false;
	const { element } = makeCornerElement(words.map(other => other === word ? { ...word, letter: `,${word.letter}` } : other), 1, state, options);
	return Boolean(element) && Math.abs(word.value) <= element.length + 1e-9;
}

// The second axis of polar interpolation is C, or Y on a Haas. The other one isn't followed.
function describeOtherPolarAxis(words, state) {
	if (!state.polarInterpolation) return undefined;
	const isHaas = state.polarInterpolation === HAAS_POLAR;
	const word = words.find(({ letter }) => (isHaas ? ["C", "H"] : ["Y", "V"]).includes(letter));
	if (!word) return undefined;
	return isHaas ? metaText("{0} isn't followed: a Haas lathe uses X and Y here, not C.", word.letter + word.raw)
		: metaText("{0} isn't followed: in polar interpolation this machine uses C, not Y. If this program is for a Haas lathe, choose a Haas lathe as the machine.", word.letter + word.raw);
}

// The other ways a lathe's straight move can give its shape: A as the line's angle, and I
// or K as a chamfer (or, with nose radius compensation on, its direction).
function describeLatheShapeWords(words, state) {
	const notes = [];
	const angle = words.find(({ letter }) => letter === "A" || letter === ",A");
	if (angle) notes.push(metaText("{0} isn't followed: KAIJU doesn't work out a line from its angle, or turn an A axis on a lathe.", angle.letter + angle.raw));
	const chamfer = !state.cutterCompensation && words.find(({ letter }) => letter === "I" || letter === "K");
	if (chamfer) notes.push(metaText("{0} isn't followed: KAIJU reads a chamfer on a straight move only as C. The sharp corner is drawn and timed.", chamfer.letter + chamfer.raw));
	return notes;
}

// Corners: `,R` (rounding) and `,C` (chamfer) between two moves.
//
// The corner is cut at the end of the block that carries the word, between that
// move and the next one, so it's planned with the next block's words. The plan
// has `reason` (not applied, why), or `corner` with the shortened end of this
// move and `next`, the shortened start of the following move, or neither when
// there's nothing to cut. Blocks with only an N or O number are looked past; any
// other block that isn't a feed move in the same plane stops the corner, as on
// the control.
function isCornerSkippable(words) {
	return words.every(word => word.letter === "N" || word.letter === "O");
}

function planCornerAhead(words, motionCode, state, options, firstIndex, count, readWords) {
	if (!words.some(isCornerWord)) return;
	let nextWords;
	for (let index = firstIndex; index < count; index++) {
		const candidate = readWords(index);
		if (isCornerSkippable(candidate)) continue;
		nextWords = candidate;
		break;
	}
	state.cornerPlan = planCorner(words, motionCode, state, nextWords, options);
}

// The same words, for a second reading.
function copyWords(words) {
	const copy = [...words];
	copyResolvedOperations(words, copy);
	return copy;
}

// For walks that can't look ahead: the corner waits for the next block.
function notePendingCorner(words, motionCode, state, lineNumber, effectiveCodeLine, place) {
	if (!words.some(isCornerWord)) return;
	state.pendingCorner = {
		words, lineNumber, effectiveCodeLine, place,
		motionCode: Number.isFinite(state.transformMotionCode) ? state.transformMotionCode : Number.isFinite(motionCode) ? motionCode : state.motionCode,
		state: { ...state, position: clonePosition(state.position), transformState: cloneTransformState(state.transformState), pendingCorner: undefined }
	};
}

function resolvePendingCorner(nextWords, state, options) {
	if (nextWords && isCornerSkippable(nextWords)) return undefined;
	const pending = state.pendingCorner;
	state.pendingCorner = undefined;
	state.cornerStart = undefined;
	if (!pending) return undefined;
	const plan = planCorner(pending.words, pending.motionCode, pending.state, nextWords, options);
	state.cornerStart = plan.next;
	return { pending, plan };
}

function planCorner(words, motionCode, state, nextWords, options) {
	options = { ...options };
	const cornerWords = words.filter(isCornerWord);
	const label = cornerWords.map(word => `${word.plain ? word.letter.slice(1) : word.letter}${word.raw}`).join(" and ");
	const refuse = why => ({ reason: metaText("{0} isn't applied: {1}. The sharp corner is drawn and timed.", label, why) });
	if (cornerWords.length > 1) return refuse(metaText("a block can have only one corner"));
	const [word] = cornerWords;
	// Without the comma the sign only says which way the next move goes.
	const size = word.plain ? Math.abs(word.value) : word.value;
	if (!Number.isFinite(size)) return refuse(metaText("its value couldn't be resolved"));
	if (size < 0) return refuse(metaText("its value must be positive"));
	if (size === 0) return {};

	const first = makeCornerElement(words, motionCode, state, options);
	if (first.why) return refuse(metaText("this block {0}", first.why));
	if (!nextWords) return refuse(metaText("no move follows it"));
	const nextState = { ...state, position: clonePosition(state.position), transformState: cloneTransformState(state.transformState), cornerStart: undefined };
	applyPositionUpdate(words, nextState, options);
	// A copy: transforms rewrite the words, and the pass still has to read this block.
	nextWords = copyWords(nextWords);
	const nextMotionCode = getMotionCode(nextWords, options);
	const coordinateSystem = nextState.coordinateSystem;
	applyModalState(nextWords, nextMotionCode, nextState, options);
	if (nextState.coordinateSystem !== coordinateSystem) return refuse(metaText("the next block changes the work offset"));
	if (nextState.arcPlane !== state.arcPlane) return refuse(metaText("the next block changes the plane"));
	const second = makeCornerElement(nextWords, getActiveMotionCode(nextWords, nextMotionCode, nextState, options), nextState, options);
	if (second.why) return refuse(metaText("the next block {0}", second.why));

	const a = first.element;
	const b = second.element;
	const [ax, ay] = getElementTangent(a, a.length);
	const [bx, by] = getElementTangent(b, 0);
	const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
	// FANUC ignores a corner between moves within 1 degree of straight on.
	if (Math.abs(turn) < Math.PI / 180) return {};
	if (Math.abs(turn) > Math.PI * 179 / 180) return refuse(metaText("the next move doubles back along this one"));
	if (word.letter === ",C" && (a.kind === "arc" || b.kind === "arc")) return refuse(metaText("KAIJU chamfers only between two straight moves"));

	const from = state.cornerStart ? state.cornerStart.distance : 0;
	const fit = word.letter === ",C" ? fitChamfer(a, b, size) : fitRounding(a, b, size, turn > 0 ? 1 : -1, from);
	if (!fit || fit.distance < from - 1e-6 || fit.nextDistance > b.length + 1e-6) {
		return refuse(metaText("it doesn't fit between this move and the next. The control would alarm"));
	}
	const sweepMotionCode = turn > 0 ? 3 : 2;
	return {
		element: a,
		distance: Math.max(from, fit.distance),
		next: { element: b, distance: Math.min(b.length, fit.nextDistance) },
		corner: {
			label,
			element: fit.element,
			motionCode: word.letter === ",C" ? 1 : getPlaneSweepMotionCode(sweepMotionCode, a.u, a.v)
		}
	};
}

// One G1/G2/G3 move in its plane's physical coordinates, or `why` it can't
// meet a corner. Lengths are measured along it from its programmed start.
function makeCornerElement(words, motionCode, state, options) {
	if (motionCode !== 1 && motionCode !== 2 && motionCode !== 3) return { why: metaText("isn't a G1, G2 or G3 move") };
	if (isDwellLine(words, options) || findReferenceMove(words, options)
		|| hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)
		|| !hasMotionAxisWords(words, options, state)) return { why: metaText("isn't a G1, G2 or G3 move") };
	if (hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options)) return { why: metaText("moves in machine coordinates") };
	if (state.polarInterpolation) return { why: metaText("is in polar interpolation") };
	if (state.cylinder) return { why: metaText("is in cylindrical interpolation") };
	const calculationState = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(calculationState, state.coordinateSystem, options);
	const start = calculationState.position;
	const end = makeEndPosition(start, words, state.distanceMode, options);
	if (collectUnresolvedWordWarnings(words, ["X", "Y", "Z", "C", "U", "V", "W", "H", "I", "J", "K", "R"]).length) return { why: metaText("has a value that couldn't be resolved") };
	if ((end.c ?? 0) !== (start.c ?? 0)) return { why: metaText("turns the C axis") };
	const noY = options.machineMode !== "mill" && !Number.isFinite(end.y) || end.y === start.y;
	// A lathe's straight moves are in X-Z whether or not G18 was written.
	const plane = getArcPlaneAxes(options.machineMode !== "mill" && motionCode === 1 && state.arcPlane === "xy" && noY ? "xz" : state.arcPlane);
	const u = plane.primaryAxis;
	const v = plane.secondaryAxis;
	const startPoint = toPhysicalPoint({ ...start, c: undefined }, options);
	const endPoint = toPhysicalPoint({ ...end, c: undefined }, options);
	for (const axis of ["x", "y", "z"]) {
		if (axis !== u && axis !== v && Number.isFinite(end[axis]) && !(Math.abs(end[axis] - start[axis]) < 1e-9)) {
			return { why: metaText("moves {0}, outside the active plane", axis.toUpperCase()) };
		}
	}
	const p0 = [startPoint[u], startPoint[v]];
	const p1 = [endPoint[u], endPoint[v]];
	if (![...p0, ...p1].every(Number.isFinite)) return { why: metaText("starts from a position KAIJU doesn't know") };
	if (motionCode === 1) {
		const length = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
		return length > 1e-9 ? { element: makeLineElement(p0, p1, u, v) } : { why: metaText("doesn't move in the active plane") };
	}
	const arcWords = toArcOffsetWords(words, start, state, options);
	const arcOptions = withProgramUnitArcTolerance(options, state, DEFAULT_ARC_RADIUS_TOLERANCE);
	const validation = validateArcGeometry(arcWords, start, end, state.arcPlane, arcOptions);
	const path = buildArcPathPoints(motionCode, { ...start, c: undefined }, { ...end, c: undefined }, arcWords, state.arcPlane, arcOptions);
	if (path.usedArcFallback || validation.valid !== true) return { why: metaText("is an arc that can't be built as programmed") };
	const center = toPhysicalPoint(path.center, options);
	return { element: makeArcElement([center[u], center[v]], path.radius, path.startAngle, path.sweepRadians, path.sweepMotionCode === 3 ? 1 : -1, u, v) };
}

function makeLineElement(p0, p1, u, v) {
	const length = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
	const direction = length > 0 ? [(p1[0] - p0[0]) / length, (p1[1] - p0[1]) / length] : [1, 0];
	return { kind: "line", p0, direction, length, u, v };
}

// `turn` is +1 counter-clockwise, -1 clockwise, in (u, v).
function makeArcElement(center, radius, startAngle, sweep, turn, u, v) {
	return { kind: "arc", center, radius, startAngle, turn, length: radius * sweep, u, v };
}

function getElementPoint(element, distance) {
	if (element.kind === "line") return [element.p0[0] + element.direction[0] * distance, element.p0[1] + element.direction[1] * distance];
	const angle = element.startAngle + element.turn * distance / element.radius;
	return [element.center[0] + Math.cos(angle) * element.radius, element.center[1] + Math.sin(angle) * element.radius];
}

function getElementTangent(element, distance) {
	if (element.kind === "line") return element.direction;
	const angle = element.startAngle + element.turn * distance / element.radius;
	return [-Math.sin(angle) * element.turn, Math.cos(angle) * element.turn];
}

// Distance along the element to the point nearest `point`.
function getElementDistance(element, point) {
	if (element.kind === "line") {
		return (point[0] - element.p0[0]) * element.direction[0] + (point[1] - element.p0[1]) * element.direction[1];
	}
	const angle = Math.atan2(point[1] - element.center[1], point[0] - element.center[0]);
	const travel = normalizePositiveAngle((angle - element.startAngle) * element.turn);
	return (travel > Math.PI * 2 - 1e-9 ? 0 : travel) * element.radius;
}

function fitChamfer(a, b, size) {
	const distance = a.length - size;
	return {
		distance,
		nextDistance: size,
		element: makeLineElement(getElementPoint(a, distance), getElementPoint(b, size), a.u, a.v)
	};
}

// The rounding arc's centre is one radius from both moves, on the inside of the
// turn: where their offset curves meet. Of the fits, the one nearest the corner.
function fitRounding(a, b, radius, side, from) {
	let best;
	for (const center of intersectOffsets(offsetElement(a, side * radius), offsetElement(b, side * radius))) {
		const distance = getElementDistance(a, center);
		const nextDistance = getElementDistance(b, center);
		if (distance < from - 1e-6 || distance > a.length + 1e-6 || nextDistance < -1e-6 || nextDistance > b.length + 1e-6) continue;
		const removed = a.length - distance + nextDistance;
		if (best && best.removed <= removed) continue;
		const p0 = getElementPoint(a, distance);
		const p1 = getElementPoint(b, nextDistance);
		const startAngle = Math.atan2(p0[1] - center[1], p0[0] - center[0]);
		const endAngle = Math.atan2(p1[1] - center[1], p1[0] - center[0]);
		const sweep = normalizePositiveAngle((endAngle - startAngle) * side);
		if (sweep > Math.PI + 1e-6) continue;
		best = { removed, distance, nextDistance, element: makeArcElement(center, radius, startAngle, sweep, side, a.u, a.v) };
	}
	return best;
}

// Shifted `offset` to the left of travel.
function offsetElement(element, offset) {
	if (element.kind === "line") {
		const [dx, dy] = element.direction;
		return { ...element, p0: [element.p0[0] - dy * offset, element.p0[1] + dx * offset] };
	}
	const radius = element.radius - element.turn * offset;
	return radius > 1e-9 ? { ...element, radius } : undefined;
}

function intersectOffsets(a, b) {
	if (!a || !b) return [];
	if (a.kind === "line" && b.kind === "line") {
		const cross = a.direction[0] * b.direction[1] - a.direction[1] * b.direction[0];
		const t = ((b.p0[0] - a.p0[0]) * b.direction[1] - (b.p0[1] - a.p0[1]) * b.direction[0]) / cross;
		return [getElementPoint(a, t)];
	}
	if (a.kind === "line" || b.kind === "line") {
		const line = a.kind === "line" ? a : b;
		const circle = a.kind === "line" ? b : a;
		const middle = getElementDistance(line, circle.center);
		const foot = getElementPoint(line, middle);
		const half = Math.sqrt(circle.radius ** 2 - Math.hypot(foot[0] - circle.center[0], foot[1] - circle.center[1]) ** 2);
		return Number.isNaN(half) ? [] : [getElementPoint(line, middle - half), getElementPoint(line, middle + half)];
	}
	const dx = b.center[0] - a.center[0];
	const dy = b.center[1] - a.center[1];
	const gap = Math.hypot(dx, dy);
	if (gap < 1e-9) return [];
	const along = (a.radius ** 2 - b.radius ** 2 + gap ** 2) / (2 * gap);
	const half = Math.sqrt(a.radius ** 2 - along ** 2);
	if (Number.isNaN(half)) return [];
	return [half, -half].map(h => [a.center[0] + (along * dx - h * dy) / gap, a.center[1] + (along * dy + h * dx) / gap]);
}

// A path for part of an element, with `path`'s labels and `start`'s other axes.
function buildTrimmedPath(element, from, to, path, start, options) {
	const { u, v } = element;
	const base = toPhysicalPoint({ ...start, c: undefined }, options);
	const toPosition = ([pu, pv]) => {
		const position = fromPhysicalPoint({ ...base, [u]: pu, [v]: pv }, options);
		return Number.isFinite(start.c) ? { ...position, c: start.c } : position;
	};
	if (element.kind === "line") {
		return { ...path, points: [from, to].map(distance => toPosition(getElementPoint(element, distance))) };
	}
	const sweep = Math.max(0, to - from) / element.radius;
	const samples = Number.isFinite(options.samples) && options.samples > 0 ? options.samples : 96;
	const steps = Math.max(8, Math.ceil(samples * Math.min(1, sweep / (Math.PI * 2))));
	const points = [];
	for (let step = 0; step <= steps; step++) points.push(toPosition(getElementPoint(element, from + (to - from) * step / steps)));
	return {
		...path,
		points,
		center: fromPhysicalPoint({ ...base, [u]: element.center[0], [v]: element.center[1] }, options),
		radius: element.radius,
		startAngle: element.startAngle + element.turn * from / element.radius,
		sweepMotionCode: element.turn > 0 ? 3 : 2,
		sweepRadians: sweep,
		sweepDegrees: radiansToDegrees(sweep),
		arcLength: element.radius * sweep,
		usedArcFallback: false
	};
}

function makeUnavailableEstimate(motionCode, start, end, reason) {
	return {
		motionCode,
		start,
		end,
		distance: NaN,
		timeSeconds: NaN,
		warnings: [reason]
	};
}

function applyPositionUpdate(words, state, options) {
	const command = words.find(word => word.setPosition);
	if (command) {
		applySetPosition(command.setPosition, state, options);
		return;
	}
	if (isDwellLine(words, options) || isCoordinateSettingLine(words, options) || isPolarInterpolationControlLine(words, options)) {
		return;
	}
	options = withCylinderAxes(options, state);
	if (expandReferenceReturn(words, state, options)) {
		state.lastTransformWarnings = [];
		return;
	}
	if (applyUnknownEnd(words, state, options) || applyRecognisedCyclePosition(words, state, options)) return;
	if (hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)) {
		state.lastTransformWarnings = [];
		// Back where it was, however many passes it made.
		const entry = getCannedCycle(state.cannedCycle.id);
		if (entry.mode === "lathe" && endsAtStart(entry)) return;
		if (!expandActiveCycle(words, state, options)) applyUnsimulatedCycleEnd(words, state, options);
		state.positionCoordinateSystem = state.coordinateSystem;
		return;
	}

	if (!hasMotionAxisWords(words, options, state)) return;
	state.lastTransformWarnings = [];
	const coordinateSystem = hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options) ? "G53" : state.coordinateSystem;
	rebaseVisionPositionForCoordinateSystem(state, coordinateSystem, options);
	const programmedEnd = makeProgrammedEnd(state.position, words, state.distanceMode, options, state.polarInterpolation);
	const touch = readTouch(words, state.position, programmedEnd, options);
	const end = touch && touch.end || programmedEnd;
	// A C that only sits out a move in machine coordinates keeps its turns, or it would
	// come back to its work offset a turn away.
	state.position = coordinateSystem === "G53" && !turnsC(words) ? end : normalizeRotaryPosition(end, options, state.polarInterpolation);
	noteExtendedAxes(words, state, coordinateSystem);
	if (isSkipMove(words, options)) noteSkipPosition(words, touch && touch.known && coordinateSystem !== "G53", state);
}

// #5061 and up, for the axes a skip move commands: where it stopped, or no value
// when that depends on the probe. The others keep theirs.
function noteSkipPosition(words, known, state) {
	state.skipPosition = { ...state.skipPosition };
	for (const word of words) {
		const axis = SKIP_AXES[word.letter];
		if (axis) state.skipPosition[axis] = known && Number.isFinite(state.position[axis]) ? state.position[axis] : NaN;
	}
}

const SKIP_AXES = Object.freeze({ X: "x", Y: "y", Z: "z", U: "x", V: "y", W: "z" });

// What the touch in a skip move's comment does: { end, known, note }. `end` is where
// the move stops, undefined when it goes on to its programmed end; `known` is
// whether that is then where the control would be too.
function readTouch(words, start, programmedEnd, options) {
	const word = lastWord(words, "@");
	if (!word || !isSkipMove(words, options)) return undefined;
	const unused = why => ({ known: false, note: metaText("The touch in the comment isn't used: {0}. The move is drawn and timed to its end.", why) });
	if (!Number.isFinite(word.value)) return unused(metaText("its value couldn't be resolved"));
	const moving = ["x", "y", "z", "c"].filter(key => Number.isFinite(programmedEnd[key]) && !(Math.abs(programmedEnd[key] - start[key]) < 1e-9));
	const linear = moving.filter(key => key !== "c");
	const axis = word.axis || (linear.length === 1 ? linear[0] : undefined);
	if (!axis) return unused(linear.length ? metaText("this move has more than one axis, so it needs a letter, as in [@X5.]") : metaText("this move has no distance"));
	const label = `${axis.toUpperCase()}${Number(word.value.toFixed(4))}`;
	const part = Number.isFinite(start[axis]) ? (word.value - start[axis]) / (programmedEnd[axis] - start[axis]) : 1;
	if (!moving.includes(axis) || part < -1e-9 || part > 1 + 1e-9) {
		return { known: true, note: metaText("The touch in the comment, {0}, isn't on this move, so it goes to its end.", label) };
	}
	const end = { ...programmedEnd };
	for (const key of moving) if (Number.isFinite(start[key])) end[key] = start[key] + (programmedEnd[key] - start[key]) * part;
	end[axis] = word.value;
	return { end, known: true, note: metaText("Stops at {0}, the touch in the comment.", label) };
}

// One of the machine's own commands left the turret somewhere else: no move.
function applySetPosition(setPosition, state, options) {
	// In polar interpolation the position's y is the C axis.
	const axesOf = values => Object.entries(values).filter(([axis]) => axis !== "y" || !state.polarInterpolation);
	for (const [axis, shift] of axesOf(setPosition.shift)) {
		if (Number.isFinite(state.position[axis])) state.position[axis] += shift;
	}
	const machineAxes = axesOf(setPosition.machine);
	if (!machineAxes.length) return;
	const frame = state.positionCoordinateSystem || state.coordinateSystem;
	state.positionCoordinateSystem = frame;
	rebaseVisionPositionForCoordinateSystem(state, "G53", options);
	for (const [axis, value] of machineAxes) state.position[axis] = value;
	rebaseVisionPositionForCoordinateSystem(state, frame, options);
}

function turnsC(words) {
	return words.some(word => word.letter === "C" || word.letter === "H");
}

function normalizeRotaryPosition(position, options, polarInterpolation) {
	if (polarInterpolation || options.machineMode === "mill" || options.cAxisCoordinates === "continuous" || !Number.isFinite(position.c)) return position;
	const c = ((position.c % 360) + 360) % 360;
	return { ...position, c: c === 0 ? 0 : c };
}

function collectUnresolvedWordWarnings(words, letters) {
	const warnings = [];

	for (const letter of letters) {
		const word = lastWord(words, letter);

		if (word && !Number.isFinite(word.value)) {
			warnings.push(metaText("Could not resolve {0}.", `${letter}${word.raw}`));
		}
	}

	return warnings;
}

function makeEndPosition(start, words, distanceMode, options = {}, polarInterpolation = false) {
	const end = makeProgrammedEnd(start, words, distanceMode, options, polarInterpolation);
	const touch = readTouch(words, start, end, options);
	return touch && touch.end || end;
}

function makeProgrammedEnd(start, words, distanceMode = "absolute", options = {}, polarInterpolation = false) {
	const end = clonePosition(start);
	words = readHaasAxes(words, options, polarInterpolation);
	const axisWords = [
		{ position: "X", incremental: "U", key: "x" },
		polarInterpolation ? { position: "C", incremental: "H", key: "y" } : { position: "Y", incremental: "V", key: "y" },
		{ position: "Z", incremental: "W", key: "z" }
	];
	for (const axis of axisWords) {
		const positionWord = lastWord(words, axis.position);
		const incrementalWord = lastWord(words, axis.incremental);

		if (positionWord && Number.isFinite(positionWord.value)) {
			if (distanceMode === "incremental" && (Number.isFinite(end[axis.key]) || Number.isNaN(end[axis.key]))) {
				end[axis.key] += positionWord.value;
			} else {
				end[axis.key] = positionWord.value;
			}
		}

		if (incrementalWord && Number.isFinite(incrementalWord.value) && Number.isFinite(end[axis.key])) {
			end[axis.key] += incrementalWord.value;
		}
	}

	if (options.machineMode !== "mill" && !polarInterpolation) {
		const c = lastWord(words, "C");
		const h = lastWord(words, "H");
		if (c && Number.isFinite(c.value)) {
			end.c = (distanceMode === "incremental" ? (start.c || 0) : 0) + c.value;
			// A C never given is at 0, as everywhere. Where C keeps its turns that says
			// nothing about how many, so the first one is taken as written.
			const from = start.c ?? (options.cAxisCoordinates === "continuous" ? undefined : 0);
			if (distanceMode !== "incremental" && Number.isFinite(from) && options.cAxisTravel && options.cAxisTravel !== "direct") {
				const positive = ((c.value - from) % 360 + 360) % 360;
				const delta = options.cAxisTravel === "positive" ? positive : options.cAxisTravel === "negative" ? positive === 0 ? 0 : positive - 360 : positive > 180 ? positive - 360 : positive;
				end.c = from + delta;
			}
		}
		if (h && Number.isFinite(h.value)) end.c = (end.c || 0) + h.value;
	}
	return end;
}

function buildPathPoints(motionCode, start, end, words, arcPlane, options, polarInterpolation = false) {
	if (!polarInterpolation && options.machineMode !== "mill" && Number.isFinite(end.c)) {
		const sweep = end.c - (start.c || 0);
		const base = motionCode === 0 || motionCode === 1 ? undefined
			: buildArcPathPoints(motionCode, { ...start, c: undefined }, { ...end, c: undefined }, words, arcPlane, options, false);
		const count = Math.min(4096, Math.max(1, Math.ceil(Math.abs(sweep) / 2), base ? base.points.length - 1 : 1));
		const points = [];
		for (let index = 0; index <= count; index++) {
			const fraction = index / count;
			const baseIndex = base ? fraction * (base.points.length - 1) : 0;
			const left = base ? base.points[Math.floor(baseIndex)] : start;
			const right = base ? base.points[Math.min(Math.floor(baseIndex) + 1, base.points.length - 1)] : end;
			const t = base ? baseIndex - Math.floor(baseIndex) : fraction;
			points.push({ x: interpolateAxis(left.x, right.x, t), y: interpolateAxis(left.y, right.y, t),
				z: interpolateAxis(left.z, right.z, t), c: (start.c || 0) + sweep * fraction });
		}
		// With C held still it's the base arc or line, and keeps its shape.
		return { ...(sweep === 0 && base), points, kind: "rotary", rotaryMotion: sweep !== 0, usedArcFallback: Boolean(base && base.usedArcFallback) };
	}
	if (motionCode === 0 && options.rapidPath === "independent" && !polarInterpolation && options.axisMap !== null) {
		const { toMachine = point => point, fromMachine = point => point } = options.axisMap || {};
		const bends = computeRapidBends(toMachine(start), toMachine(end), options);
		if (bends && bends.length) {
			return {
				points: [clonePosition(start), ...bends.map(bend => fromMachine(bend.point)), clonePosition(end)],
				kind: "linear",
				rapidBends: bends,
				usedArcFallback: false
			};
		}
	}
	if (motionCode === 0 || motionCode === 1) {
		return buildLinearPathPoints(start, end, options);
	}

	return buildArcPathPoints(motionCode, start, end, words, arcPlane, options, polarInterpolation);
}

function buildLinearPathPoints(start, end, options) {
	return {
		points: [clonePosition(start), clonePosition(end)],
		kind: "linear",
		usedArcFallback: false
	};
}

function buildArcPathPoints(motionCode, start, end, words, arcPlane, options, polarInterpolation = false) {
	const rWord = lastWord(words, "R");
	const plane = getArcPlaneAxes(arcPlane);

	if (plane) {
		const primaryWord = getArcOffsetWord(words, plane.primaryAxis);
		const secondaryWord = getArcOffsetWord(words, plane.secondaryAxis);

		// The omitted in-plane centre offset is zero. This is especially common
		// for NLX polar full circles such as G3 I-6., where J is implicit.
		if (Number.isFinite(start[plane.primaryAxis])
			&& Number.isFinite(start[plane.secondaryAxis])
			&& Number.isFinite(end[plane.primaryAxis])
			&& Number.isFinite(end[plane.secondaryAxis])
			&& (primaryWord || secondaryWord)
			&& (!primaryWord || Number.isFinite(primaryWord.value))
			&& (!secondaryWord || Number.isFinite(secondaryWord.value))) {
			return buildPlanarArcPath(
				motionCode,
				start,
				end,
				plane.primaryAxis,
				plane.secondaryAxis,
				primaryWord ? primaryWord.value : 0,
				secondaryWord ? secondaryWord.value : 0,
				options,
				polarInterpolation
			);
		}

		if (Number.isFinite(start[plane.primaryAxis])
			&& Number.isFinite(start[plane.secondaryAxis])
			&& Number.isFinite(end[plane.primaryAxis])
			&& Number.isFinite(end[plane.secondaryAxis])
			&& rWord
			&& Number.isFinite(rWord.value)) {
			const path = buildRadiusArcPath(
				motionCode,
				start,
				end,
				plane.primaryAxis,
				plane.secondaryAxis,
				rWord.value,
				options,
				polarInterpolation
			);

			if (path) {
				return path;
			}
		}
	}

	return {
		points: [start, end],
		kind: "arc",
		usedArcFallback: true
	};
}

function getArcPlaneAxes(arcPlane) {
	if (arcPlane === "xz") {
		return { primaryAxis: "x", secondaryAxis: "z" };
	}

	if (arcPlane === "yz") {
		return { primaryAxis: "y", secondaryAxis: "z" };
	}

	return { primaryAxis: "x", secondaryAxis: "y" };
}

// The arc maths works from offsets to the start point. Under G90.1, I/J/K name
// the centre in work coordinates, so this block's values become offsets. Mills
// only: a diameter-programmed X has no single absolute convention here.
function toArcOffsetWords(words, start, state, options) {
	if (state.arcCenterMode !== "absolute" || state.polarInterpolation || options.machineMode !== "mill") return words;
	const axisOf = { I: "x", J: "y", K: "z" };
	return words.map(word => {
		const axis = axisOf[word.letter];
		if (!axis || !Number.isFinite(word.value) || !Number.isFinite(start[axis])) return word;
		return { ...word, value: word.value - start[axis] };
	});
}

function getArcOffsetWord(words, axis) {
	if (axis === "x") {
		return lastWord(words, "I");
	}

	if (axis === "y") {
		return lastWord(words, "J");
	}

	return lastWord(words, "K");
}

function buildPlanarArcPath(motionCode, start, end, primaryAxis, secondaryAxis, primaryOffset, secondaryOffset, options, polarInterpolation = false) {
	const startPoint = toPhysicalPoint(start, options);
	const centerPrimary = startPoint[primaryAxis] + toArcOffsetDistance(primaryAxis, primaryOffset, options, polarInterpolation);
	const centerSecondary = startPoint[secondaryAxis] + toArcOffsetDistance(secondaryAxis, secondaryOffset, options, polarInterpolation);
	const sweepMotionCode = getPlaneSweepMotionCode(motionCode, primaryAxis, secondaryAxis);
	// Incremental steps and macro maths leave a start a hair off the end it equals.
	const endPoint = toPhysicalPoint(end, options);
	const isFullCircle = Math.hypot(endPoint[primaryAxis] - startPoint[primaryAxis], endPoint[secondaryAxis] - startPoint[secondaryAxis]) < 1e-6;

	return buildPlanarArcPathFromCenter(
		motionCode,
		sweepMotionCode,
		start,
		end,
		primaryAxis,
		secondaryAxis,
		centerPrimary,
		centerSecondary,
		options,
		isFullCircle
	);
}

// Alert's setting default, so an arc Alert accepts by default is never drawn as
// a straight line.
const DEFAULT_ARC_RADIUS_TOLERANCE = getSettingDefault("kaijuNC.alerts.illegalArcs.tolerance");

function buildRadiusArcPath(motionCode, start, end, primaryAxis, secondaryAxis, radiusWordValue, options, polarInterpolation = false) {
	let radius = Math.abs(radiusWordValue);

	if (!Number.isFinite(radius) || radius <= 0) {
		return undefined;
	}

	const startPoint = toPhysicalPoint(start, options);
	const endPoint = toPhysicalPoint(end, options);
	const deltaPrimary = endPoint[primaryAxis] - startPoint[primaryAxis];
	const deltaSecondary = endPoint[secondaryAxis] - startPoint[secondaryAxis];
	const chordLength = Math.hypot(deltaPrimary, deltaSecondary);

	if (!Number.isFinite(chordLength) || chordLength < 1e-6) {
		return undefined;
	}
	// A rounded R a hair shorter than half the chord (common in CAM output) is
	// a semicircle, as on the control, within the same tolerance the arc check
	// accepts. Anything beyond that tolerance is an illegal arc.
	if (chordLength / 2 > radius) {
		const tolerance = getArcTolerance([radius, chordLength], { arcTolerance: options.arcTolerance ?? DEFAULT_ARC_RADIUS_TOLERANCE });
		if (chordLength / 2 > radius + tolerance) return undefined;
		radius = chordLength / 2;
	}

	const midpointPrimary = (startPoint[primaryAxis] + endPoint[primaryAxis]) / 2;
	const midpointSecondary = (startPoint[secondaryAxis] + endPoint[secondaryAxis]) / 2;
	const centerDistance = Math.sqrt(Math.max(0, radius * radius - (chordLength / 2) * (chordLength / 2)));
	const normalPrimary = -deltaSecondary / chordLength;
	const normalSecondary = deltaPrimary / chordLength;
	const sweepMotionCode = getPlaneSweepMotionCode(motionCode, primaryAxis, secondaryAxis);
	const directionSign = sweepMotionCode === 3 ? 1 : -1;
	const radiusSign = radiusWordValue < 0 ? -1 : 1;
	const centerSign = directionSign * radiusSign;
	const centerPrimary = midpointPrimary + normalPrimary * centerDistance * centerSign;
	const centerSecondary = midpointSecondary + normalSecondary * centerDistance * centerSign;

	return buildPlanarArcPathFromCenter(
		motionCode,
		sweepMotionCode,
		start,
		end,
		primaryAxis,
		secondaryAxis,
		centerPrimary,
		centerSecondary,
		options
	);
}

function getPlaneSweepMotionCode(motionCode, primaryAxis, secondaryAxis) {
	if (primaryAxis === "x" && secondaryAxis === "z") {
		return motionCode === 2 ? 3 : motionCode === 3 ? 2 : motionCode;
	}

	return motionCode;
}

function buildPlanarArcPathFromCenter(motionCode, sweepMotionCode, start, end, primaryAxis, secondaryAxis, centerPrimary, centerSecondary, options, isFullCircle = false) {
	const startPoint = toPhysicalPoint(start, options);
	const endPoint = toPhysicalPoint(end, options);
	const startAngle = Math.atan2(startPoint[secondaryAxis] - centerSecondary, startPoint[primaryAxis] - centerPrimary);
	const endAngle = Math.atan2(endPoint[secondaryAxis] - centerSecondary, endPoint[primaryAxis] - centerPrimary);
	const sweep = isFullCircle ? Math.PI * 2 : getArcSweep(sweepMotionCode, startAngle, endAngle);
	// Same default as Vision and Chronoblade; a missing option must never
	// collapse an arc to nothing.
	const samples = Number.isFinite(options.samples) && options.samples > 0 ? options.samples : 96;
	const steps = Math.max(8, Math.ceil(samples * Math.min(1, sweep / (Math.PI * 2))));
	const radius = Math.hypot(
		startPoint[primaryAxis] - centerPrimary,
		startPoint[secondaryAxis] - centerSecondary
	);
	const points = [];

	for (let step = 0; step <= steps; step++) {
		const fraction = step / steps;
		const angle = sweepMotionCode === 2
			? startAngle - sweep * fraction
			: startAngle + sweep * fraction;
		const physicalPoint = {
			x: interpolateAxis(startPoint.x, endPoint.x, fraction),
			y: interpolateAxis(startPoint.y, endPoint.y, fraction),
			z: interpolateAxis(startPoint.z, endPoint.z, fraction)
		};
		physicalPoint[primaryAxis] = centerPrimary + Math.cos(angle) * radius;
		physicalPoint[secondaryAxis] = centerSecondary + Math.sin(angle) * radius;
		points.push(fromPhysicalPoint(physicalPoint, options));
	}

	return {
		points,
		kind: "arc",
		plane: `${primaryAxis.toUpperCase()}${secondaryAxis.toUpperCase()}`,
		center: fromPhysicalPoint({
			x: primaryAxis === "x" ? centerPrimary : startPoint.x,
			y: primaryAxis === "y" ? centerPrimary : secondaryAxis === "y" ? centerSecondary : startPoint.y,
			z: secondaryAxis === "z" ? centerSecondary : startPoint.z
		}, options),
		radius,
		startAngle,
		sweepMotionCode,
		sweepRadians: sweep,
		sweepDegrees: radiansToDegrees(sweep),
		direction: motionCode === 2 ? "CW" : "CCW",
		arcLength: radius * sweep,
		usedArcFallback: false
	};
}

function makeMotionGeometry(motionCode, start, end, path, state, options) {
	const delta = getProgramDelta(start, end);
	if (path && path.rotaryMotion && path.plane !== "CZ") return { kind: "rotary", delta, sweepDegrees: (end.c || 0) - (start.c || 0) };

	const angles = path && path.rotaryMotion ? undefined : getMoveAngles(start, end, path, state, options);
	if (motionCode === 0 || motionCode === 1 || !path || path.usedArcFallback) {
		return {
			kind: motionCode === 0 || motionCode === 1 ? "linear" : "fallback",
			delta,
			angles
		};
	}

	return {
		kind: "arc",
		delta,
		angles,
		plane: path.plane,
		center: path.center,
		radius: path.radius,
		sweepDegrees: path.sweepDegrees,
		direction: path.direction,
		arcLength: path.arcLength
	};
}

function getProgramDelta(start, end) {
	return {
		x: axisDelta(start.x, end.x),
		y: axisDelta(start.y, end.y),
		z: axisDelta(start.z, end.z)
	};
}

// Travel as cut, so X is a radius. An axis that was never set doesn't move.
function getPhysicalDelta(start, end, options) {
	const startPoint = toPhysicalPoint({ ...start, c: undefined }, options);
	const endPoint = toPhysicalPoint({ ...end, c: undefined }, options);
	const travel = axis => Number.isFinite(startPoint[axis]) || Number.isFinite(endPoint[axis])
		? axisDelta(startPoint[axis], endPoint[axis])
		: 0;

	return { x: travel("x"), y: travel("y"), z: travel("z") };
}

function axisDelta(startValue, endValue) {
	if (!Number.isFinite(startValue) || !Number.isFinite(endValue)) {
		return NaN;
	}

	return endValue - startValue;
}

// How a move is angled as cut: `plane` is the angle from each axis of the working
// plane when both move (not for an arc), and `ramp` the angle out of that plane when
// the tool axis moves too. On a lathe the plane is Z-X (`turning`), unless the tool
// moves as on a mill: in polar interpolation, or along Y.
function getMoveAngles(start, end, path, state, options) {
	const travel = getPhysicalDelta(start, end, options);
	if (![travel.x, travel.y, travel.z].every(Number.isFinite)) return undefined;
	const moves = axis => Math.abs(travel[axis]) > 1e-9;
	const isArc = path && path.plane && !path.usedArcFallback;
	const turning = options.machineMode !== "mill" && !isArc && !state.polarInterpolation && !moves("y");
	const arcPlane = isArc ? path.plane.toLowerCase() : state.arcPlane;
	const { primaryAxis, secondaryAxis } = getArcPlaneAxes(arcPlane);
	const [u, v] = turning ? ["z", "x"] : [primaryAxis, secondaryAxis];
	const toolAxis = ["x", "y", "z"].find(axis => axis !== u && axis !== v);
	const angleOf = (axis, along, across) => ({ axis, travel: travel[axis], degrees: radiansToDegrees(Math.atan2(across, along)) });
	const planeTravel = isArc ? path.arcLength : Math.hypot(travel[u], travel[v]);

	return {
		turning,
		plane: !isArc && moves(u) && moves(v)
			? [angleOf(u, Math.abs(travel[u]), Math.abs(travel[v])), angleOf(v, Math.abs(travel[v]), Math.abs(travel[u]))]
			: undefined,
		ramp: moves(toolAxis) && planeTravel > 1e-9 ? angleOf(toolAxis, planeTravel, Math.abs(travel[toolAxis])) : undefined
	};
}

function radiansToDegrees(radians) {
	return radians * 180 / Math.PI;
}

function getArcSweep(motionCode, startAngle, endAngle) {
	let sweep = motionCode === 2
		? startAngle - endAngle
		: endAngle - startAngle;

	while (sweep <= 0) {
		sweep += Math.PI * 2;
	}

	return sweep;
}

function getExactArcLength(path, options) {
	if (!path || path.kind !== "arc" || path.usedArcFallback || !Number.isFinite(path.arcLength)) return NaN;
	if (path.plane === "CZ") return path.arcLength;
	const points = path.points;
	if (!Array.isArray(points) || points.length < 2) return path.arcLength;
	const start = toPhysicalPoint(points[0], options);
	const end = toPhysicalPoint(points[points.length - 1], options);
	const axialAxis = path.plane === "XY" ? "z" : path.plane === "XZ" ? "y" : path.plane === "YZ" ? "x" : undefined;
	const axial = axialAxis ? (end[axialAxis] || 0) - (start[axialAxis] || 0) : 0;
	return Math.hypot(path.arcLength, axial);
}

function estimateArcCssFeedPerRevTime(path, distance, state, options) {
	if (!Number.isFinite(state.feed) || state.feed <= 0 || !Number.isFinite(distance) || distance <= 0) return NaN;
	const cssRpmConstant = getCssRpmConstant(state, options);
	if (!Number.isFinite(cssRpmConstant) || cssRpmConstant <= 0) return NaN;
	const rpmLimit = getEffectiveRpmLimit(state, options);
	const hasLimit = Number.isFinite(rpmLimit) && rpmLimit > 0;
	const points = path.points;
	const start = points[0];
	const end = points[points.length - 1];
	const scale = options.xAxisMode === "diameter" ? 2 : 1;
	const centerPhys = path.center ? toPhysicalPoint(path.center, options) : undefined;
	const usesArcX = path.plane && path.plane[0] === "X" && centerPhys && Number.isFinite(centerPhys.x)
		&& Number.isFinite(path.radius) && Number.isFinite(path.startAngle) && Number.isFinite(path.sweepRadians);
	const sign = path.sweepMotionCode === 2 ? -1 : 1;
	const n = 256;
	let sum = 0;

	for (let index = 0; index <= n; index++) {
		const fraction = index / n;
		const programmedX = usesArcX
			? (centerPhys.x + path.radius * Math.cos(path.startAngle + sign * path.sweepRadians * fraction)) * scale
			: interpolateAxis(start.x, end.x, fraction);
		const absX = Math.abs(programmedX);
		if (!Number.isFinite(absX)) return NaN;
		const unclampedInverse = absX / cssRpmConstant;
		const inverse = hasLimit && unclampedInverse < 1 / rpmLimit ? 1 / rpmLimit : unclampedInverse;
		const weight = index === 0 || index === n ? 1 : index % 2 === 1 ? 4 : 2;
		sum += inverse * weight;
	}

	const meanInverse = sum / (3 * n);
	return meanInverse > 0 ? distance * 60 / state.feed * meanInverse : NaN;
}

function estimatePathTime(path, state, options) {
	if (path && path.kind === "linear") {
		return estimateLinearPathTime(path, state, options);
	}

	const rpmRange = estimatePathRpmRange(path, state, options);
	const exactArcLength = getExactArcLength(path, options);

	if (Number.isFinite(exactArcLength) && exactArcLength > 0 && path.plane !== "CZ") {
		let timeSeconds;
		if (state.feedMode === "perMinute") {
			const feedRate = getFeedRatePerMinute(state.feed, NaN, state.feedMode);
			timeSeconds = Number.isFinite(feedRate) && feedRate > 0 ? exactArcLength / feedRate * 60 : NaN;
		} else if (state.spindleMode === "css") {
			timeSeconds = estimateArcCssFeedPerRevTime(path, exactArcLength, state, options);
		} else {
			const rpm = getEffectiveRpm({}, state, options);
			const feedRate = getFeedRatePerMinute(state.feed, rpm, state.feedMode);
			timeSeconds = Number.isFinite(feedRate) && feedRate > 0 ? exactArcLength / feedRate * 60 : NaN;
		}
		return { timeSeconds, minRpm: rpmRange.minRpm, maxRpm: rpmRange.maxRpm };
	}

	let timeSeconds = 0;

	for (let index = 1; index < path.points.length; index++) {
		const start = path.points[index - 1];
		const end = path.points[index];
		const distance = getPhysicalDistance(start, end, options);
		const midpoint = midpointPosition(start, end);
		const rpm = getEffectiveRpm(midpoint, state, options);
		const feedRate = getFeedRatePerMinute(state.feed, rpm, state.feedMode);

		if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(feedRate) || feedRate <= 0) {
			continue;
		}

		timeSeconds += distance / feedRate * 60;
	}

	return {
		timeSeconds: timeSeconds > 0 ? timeSeconds : NaN,
		minRpm: rpmRange.minRpm,
		maxRpm: rpmRange.maxRpm
	};
}

function validateArcGeometry(words, start, end, arcPlane, options, polarInterpolation = false) {
	// Arc definitions use the programmed linear axes before rotary placement.
	start = { ...start, c: undefined };
	end = { ...end, c: undefined };
	const plane = getArcPlaneAxes(arcPlane);
	const primaryWord = getArcOffsetWord(words, plane.primaryAxis);
	const secondaryWord = getArcOffsetWord(words, plane.secondaryAxis);
	const rWord = lastWord(words, "R");
	const hasAnyOffset = Boolean(lastWord(words, "I") || lastWord(words, "J") || lastWord(words, "K"));
	const hasPlaneOffset = Boolean(primaryWord || secondaryWord);

	if (rWord && hasAnyOffset) {
		// Controls disagree on which wins (many use R, some refuse the block), so
		// mixing them is always flagged as a mistake to fix.
		return makeInvalidArc("conflictingDefinition", metaText("Arc gives both R and I/J/K centre offsets. Controls disagree on which one wins (many use R, some alarm), so use one or the other."));
	}

	if (!rWord && !hasPlaneOffset) {
		const planeName = arcPlane === "xz" ? "G18 (I/K)" : arcPlane === "yz" ? "G19 (J/K)" : "G17 (I/J)";
		return makeInvalidArc("missingDefinition", metaText("Arc has no R or centre-offset definition for {0}.", planeName));
	}

	if ((rWord && !Number.isFinite(rWord.value))
		|| (primaryWord && !Number.isFinite(primaryWord.value))
		|| (secondaryWord && !Number.isFinite(secondaryWord.value))) {
		return { valid: undefined };
	}

	if (!hasKnownPlanarPosition(start, end, plane)) {
		return { valid: undefined };
	}

	const startPoint = toPhysicalPoint(start, options);
	const endPoint = toPhysicalPoint(end, options);
	const deltaPrimary = endPoint[plane.primaryAxis] - startPoint[plane.primaryAxis];
	const deltaSecondary = endPoint[plane.secondaryAxis] - startPoint[plane.secondaryAxis];
	const chordLength = Math.hypot(deltaPrimary, deltaSecondary);

	if (rWord) {
		const radius = Math.abs(rWord.value);

		if (radius <= 0) {
			return makeInvalidArc("zeroRadius", metaText("Arc radius R must be greater than zero."));
		}

		if (isNearlyZero(chordLength, radius)) {
			return makeInvalidArc("ambiguousRadiusCircle", metaText("R cannot define a full circle; use centre offsets instead."));
		}

		if (chordLength / 2 > radius + getArcTolerance([radius, chordLength], options)) {
			return makeInvalidArc("radiusTooSmall", metaText("Arc chord {0} is longer than diameter {1} allowed by R{2}.", formatArcValue(chordLength), formatArcValue(radius * 2), formatArcValue(rWord.value)));
		}

		return { valid: true };
	}

	const primaryOffset = toArcOffsetDistance(plane.primaryAxis, primaryWord ? primaryWord.value : 0, options, polarInterpolation);
	const secondaryOffset = toArcOffsetDistance(plane.secondaryAxis, secondaryWord ? secondaryWord.value : 0, options, polarInterpolation);
	const startRadius = Math.hypot(primaryOffset, secondaryOffset);
	const endRadius = Math.hypot(
		endPoint[plane.primaryAxis] - (startPoint[plane.primaryAxis] + primaryOffset),
		endPoint[plane.secondaryAxis] - (startPoint[plane.secondaryAxis] + secondaryOffset)
	);

	if (isNearlyZero(startRadius, endRadius)) {
		return makeInvalidArc("zeroRadius", metaText("Arc centre is at its start point, giving a zero radius."));
	}

	const mismatch = Math.abs(startRadius - endRadius);

	if (mismatch > getArcTolerance([startRadius, endRadius], options)) {
		return makeInvalidArc("centerRadiusMismatch", metaText("Arc centre offsets give start radius {0} and end radius {1} (difference {2}).", formatArcValue(startRadius), formatArcValue(endRadius), formatArcValue(mismatch)));
	}

	return { valid: true };
}

function makeInvalidArc(code, message) {
	return { valid: false, code, message };
}

function hasKnownPlanarPosition(start, end, plane) {
	return Number.isFinite(start[plane.primaryAxis])
		&& Number.isFinite(start[plane.secondaryAxis])
		&& Number.isFinite(end[plane.primaryAxis])
		&& Number.isFinite(end[plane.secondaryAxis]);
}

function toPhysicalAxisDistance(axis, value, options) {
	return axis === "x" && options.xAxisMode === "diameter" ? value / 2 : value;
}

// Centre offsets are radius values on FANUC-family lathes, even when X is a
// diameter: G0 X20. then G2 X40. Z-10. I10. K0 is a 10 mm radius arc. The arc
// maths already works in radius units, so I/J/K are used as written.
function toArcOffsetDistance(axis, value, options, polarInterpolation) {
	return value;
}

function getArcTolerance(values, options = {}) {
	const numericValues = Array.isArray(values) ? values : [values];
	const configuredTolerance = Number(options && options.arcTolerance);
	const absoluteTolerance = Number.isFinite(configuredTolerance)
		? Math.max(0, configuredTolerance)
		: 0;

	return Math.max(0.000001, absoluteTolerance, ...numericValues.map(value => Math.abs(value) * 0.000001));
}

function isNearlyZero(value, scale) {
	return Math.abs(value) <= getArcTolerance([value, scale]);
}

function formatArcValue(value) {
	return Number(value.toFixed(6)).toString();
}

function estimateLinearPathTime(path, state, options, feedDistance) {
	const points = path && Array.isArray(path.points) ? path.points : [];
	const start = points[0];
	const end = points[points.length - 1];
	const distance = Number.isFinite(feedDistance) ? feedDistance
		: start && end ? getPhysicalDistance(start, end, options) : NaN;
	const rpmRange = estimatePathRpmRange(path, state, options);
	let timeSeconds = NaN;

	if (Number.isFinite(distance) && distance > 0) {
		if (state.feedMode === "perMinute") {
			const feedRate = getFeedRatePerMinute(state.feed, NaN, state.feedMode);
			timeSeconds = Number.isFinite(feedRate) && feedRate > 0
				? distance / feedRate * 60
				: NaN;
		} else if (state.spindleMode === "css") {
			timeSeconds = estimateLinearCssFeedPerRevTime(start, end, distance, state, options);
		} else {
			const rpm = getEffectiveRpm(midpointPosition(start, end), state, options);
			const feedRate = getFeedRatePerMinute(state.feed, rpm, state.feedMode);
			timeSeconds = Number.isFinite(feedRate) && feedRate > 0
				? distance / feedRate * 60
				: NaN;
		}
	}

	return {
		timeSeconds,
		minRpm: rpmRange.minRpm,
		maxRpm: rpmRange.maxRpm
	};
}

function estimateLinearCssFeedPerRevTime(start, end, distance, state, options) {
	if (!Number.isFinite(state.feed) || state.feed <= 0 || !Number.isFinite(distance) || distance <= 0) {
		return NaN;
	}

	const cssRpmConstant = getCssRpmConstant(state, options);

	if (!Number.isFinite(cssRpmConstant) || cssRpmConstant <= 0) {
		return NaN;
	}

	const inverseRpmIntegral = integrateLinearInverseCssRpm(start.x, end.x, cssRpmConstant, getEffectiveRpmLimit(state, options));

	if (!Number.isFinite(inverseRpmIntegral) || inverseRpmIntegral <= 0) {
		return NaN;
	}

	return distance * 60 / state.feed * inverseRpmIntegral;
}

// Rpm times X. The surface speed is in ft/min or m/min, as set, or by the
// program's G20 or G21 (m/min when it has neither). X is in the program's own
// units, taken as the speed's when the program doesn't say, and is the diameter
// or, on a radius machine, half of it.
function getCssRpmConstant(state, options) {
	if (!Number.isFinite(state.cssSurfaceSpeed) || state.cssSurfaceSpeed <= 0) {
		return NaN;
	}

	const speedUnits = options.cssSurfaceSpeedUnit === "sfm" ? "inch"
		: options.cssSurfaceSpeedUnit === "mPerMin" ? "mm" : state.programUnits || "mm";
	const programUnits = state.programUnits || speedUnits;
	const unitsPerMinute = speedUnits === "inch" ? state.cssSurfaceSpeed * 12 : state.cssSurfaceSpeed * 1000;
	const speedUnitsPerProgramUnit = programUnits === speedUnits ? 1 : speedUnits === "mm" ? MM_PER_INCH : 1 / MM_PER_INCH;
	return unitsPerMinute / speedUnitsPerProgramUnit / Math.PI / (options.xAxisMode === "diameter" ? 1 : 2);
}

function integrateLinearInverseCssRpm(startDiameter, endDiameter, cssRpmConstant, rpmLimit) {
	if (!Number.isFinite(startDiameter) || !Number.isFinite(endDiameter)) {
		return NaN;
	}

	const splitPoints = [0, 1];
	const delta = endDiameter - startDiameter;

	addLinearRootSplit(splitPoints, startDiameter, delta, 0);

	if (Number.isFinite(rpmLimit) && rpmLimit > 0) {
		const clampDiameter = cssRpmConstant / rpmLimit;
		addLinearRootSplit(splitPoints, startDiameter, delta, clampDiameter);
		addLinearRootSplit(splitPoints, startDiameter, delta, -clampDiameter);
	}

	splitPoints.sort((a, b) => a - b);

	let integral = 0;

	for (let index = 1; index < splitPoints.length; index++) {
		const t0 = splitPoints[index - 1];
		const t1 = splitPoints[index];

		if (t1 <= t0) {
			continue;
		}

		const midpoint = (t0 + t1) / 2;
		const midpointDiameter = startDiameter + delta * midpoint;
		const unclampedInverse = Math.abs(midpointDiameter) / cssRpmConstant;

		if (Number.isFinite(rpmLimit) && rpmLimit > 0 && unclampedInverse < 1 / rpmLimit) {
			integral += (t1 - t0) / rpmLimit;
			continue;
		}

		integral += integrateAbsoluteLinear(startDiameter, delta, t0, t1) / cssRpmConstant;
	}

	return integral;
}

function addLinearRootSplit(splitPoints, startValue, delta, targetValue) {
	if (!Number.isFinite(delta) || delta === 0) {
		return;
	}

	const t = (targetValue - startValue) / delta;

	if (t > 0 && t < 1) {
		splitPoints.push(t);
	}
}

function integrateAbsoluteLinear(startValue, delta, t0, t1) {
	const midpoint = (t0 + t1) / 2;
	const sign = startValue + delta * midpoint < 0 ? -1 : 1;
	const rawIntegral = startValue * (t1 - t0) + 0.5 * delta * (t1 * t1 - t0 * t0);

	return sign * rawIntegral;
}

function estimatePathRpmRange(path, state, options) {
	if (state.spindleMode === "fixed") {
		const rpm = getEffectiveRpm({}, state, options);
		return Number.isFinite(rpm)
			? { minRpm: rpm, maxRpm: rpm }
			: { minRpm: NaN, maxRpm: NaN };
	}

	const diameters = getPathCssDiameterCandidates(path, options);
	const rpms = diameters
		.map(diameter => getEffectiveRpm({ x: diameter }, state, options))
		.filter(Number.isFinite);

	if (!rpms.length) {
		return { minRpm: NaN, maxRpm: NaN };
	}

	return {
		minRpm: Math.min(...rpms),
		maxRpm: Math.max(...rpms)
	};
}

function getPathCssDiameterCandidates(path, options) {
	const candidates = [];
	const points = path && Array.isArray(path.points) ? path.points : [];

	for (const point of points) {
		addFiniteCandidate(candidates, point.x);
	}

	for (let index = 1; index < points.length; index++) {
		const previousX = points[index - 1].x;
		const nextX = points[index].x;

		if (Number.isFinite(previousX) && Number.isFinite(nextX) && previousX * nextX < 0) {
			candidates.push(0);
		}
	}

	addArcCssDiameterExtrema(candidates, path, options);

	return candidates;
}

function addArcCssDiameterExtrema(candidates, path, options) {
	if (!path || path.kind !== "arc" || path.usedArcFallback || !path.plane || !path.plane.includes("X")) {
		return;
	}

	const center = path.center && toPhysicalPoint(path.center, options);

	if (!center || !Number.isFinite(center.x) || !Number.isFinite(path.radius) || path.radius <= 0) {
		return;
	}

	for (const angle of [0, Math.PI]) {
		if (!isAngleOnArcSweep(angle, path.startAngle, path.sweepRadians, path.sweepMotionCode)) {
			continue;
		}

		const physicalX = center.x + Math.cos(angle) * path.radius;
		addFiniteCandidate(candidates, fromPhysicalPoint({ x: physicalX }, options).x);
	}
}

function isAngleOnArcSweep(angle, startAngle, sweepRadians, sweepMotionCode) {
	if (!Number.isFinite(angle) || !Number.isFinite(startAngle) || !Number.isFinite(sweepRadians)) {
		return false;
	}

	const travel = sweepMotionCode === 2
		? normalizePositiveAngle(startAngle - angle)
		: normalizePositiveAngle(angle - startAngle);

	return travel <= sweepRadians + 1e-9;
}

function normalizePositiveAngle(angle) {
	const fullCircle = Math.PI * 2;
	let normalized = angle % fullCircle;

	if (normalized < 0) {
		normalized += fullCircle;
	}

	return normalized;
}

function addFiniteCandidate(candidates, value) {
	if (Number.isFinite(value)) {
		candidates.push(value);
	}
}

// The arc tolerance is in millimetres; arc geometry is in the program's units.
// A program that never says G20 or G21 is taken as millimetres.
function withProgramUnitArcTolerance(options, state, fallback) {
	const tolerance = options.arcTolerance ?? fallback;
	if (tolerance === undefined || tolerance === null) return options;
	return { ...options, arcTolerance: state.programUnits === "inch" ? tolerance / MM_PER_INCH : tolerance };
}

// For independent rapids: a tilted plane's X, Y and Z along the machine's own axes, and back.
// Undefined where they are the same, and null where the tip is what goes straight (G43.4).
function makeAxisMap(placement) {
	const { tiltedPlane, kinematics, tcp, to } = placement;
	if (tcp && kinematics && !placement.onSlides && (kinematics.isTurned(to) || isTurning(placement))) return null;
	if (!tiltedPlane) return undefined;
	const along = vector => {
		const direction = tiltedDirection(tiltedPlane, vector);
		return kinematics ? kinematics.slidesDirection(direction, to) : direction;
	};
	const columns = [along([1, 0, 0]), along([0, 1, 0]), along([0, 0, 1])];
	return {
		toMachine: ({ x = 0, y = 0, z = 0 }) => Object.fromEntries(["x", "y", "z"].map((axis, row) => [axis, columns[0][row] * x + columns[1][row] * y + columns[2][row] * z])),
		fromMachine: ({ x, y, z }) => Object.fromEntries(["x", "y", "z"].map((axis, index) => [axis, columns[index][0] * x + columns[index][1] * y + columns[index][2] * z]))
	};
}

// The ends of a rapid on the machine's own axes, for its time.
function getAxisTravel(start, end, frame, placement, state, options) {
	const mode = placement && getPlacementMode(state, options);
	if (!mode || placement.onSlides || isPlainMode(mode) && !isTurning(placement)) return [start, end];
	// Without G43.4 the start was read again at the angles the move ends at.
	const ends = [[start, placement.tcp ? placement.from : placement.to], [end, placement.to]].map(([point, angles]) => toSlides(["x", "y", "z"].map(axis => point[axis] || 0), frame, { ...mode, angles }, options));
	return ends.every(Boolean) ? ends.map(([x, y, z]) => ({ x, y, z })) : [start, end];
}

function computeRapidBends(start, end, options = {}) {
	if (!start || !end) return undefined;
	const from = toPhysicalPoint(start, options);
	const to = toPhysicalPoint(end, options);
	const axes = ["x", "y", "z"];
	const travel = {};
	let movingCount = 0;
	for (const axis of axes) {
		const delta = Number.isFinite(from[axis]) && Number.isFinite(to[axis]) ? Math.abs(to[axis] - from[axis]) : 0;
		travel[axis] = delta;
		if (delta > 0) movingCount++;
	}
	if (movingCount < 2) return [];
	const rates = options.rapidRates || {};
	const minutes = { x: 0, y: 0, z: 0 };
	let whole = 0;
	for (const axis of axes) {
		if (travel[axis] <= 0) continue;
		const rate = Number.isFinite(rates[axis]) ? rates[axis] : options.rapidRate;
		if (!Number.isFinite(rate) || rate <= 0) return undefined;
		minutes[axis] = travel[axis] / rate;
		if (minutes[axis] > whole) whole = minutes[axis];
	}
	if (!(whole > 0)) return [];
	const TOGETHER = 1e-9;
	const rawTimes = axes
		.map(axis => minutes[axis] / whole)
		.filter(t => t > 0 && t < 1 - TOGETHER)
		.sort((a, b) => a - b);
	const times = [];
	for (const t of rawTimes) {
		if (!times.length || t - times[times.length - 1] >= TOGETHER) times.push(t);
	}
	return times.map(time => {
		const elapsed = time * whole;
		const physical = {};
		for (const axis of axes) {
			if (!Number.isFinite(from[axis]) || !Number.isFinite(to[axis])) {
				if (Number.isFinite(to[axis])) physical[axis] = to[axis];
				else if (Number.isFinite(from[axis])) physical[axis] = from[axis];
				continue;
			}
			physical[axis] = minutes[axis] <= elapsed
				? to[axis]
				: from[axis] + (to[axis] - from[axis]) * (elapsed / minutes[axis]);
		}
		const point = fromPhysicalPoint(physical, options);
		if (Number.isFinite(start.c)) point.c = start.c;
		return { point, time };
	});
}

function estimateRapidTime(distance, options, start, end, rotaryMotion = false) {
	const rates = options.rapidRates || {};
	if (rotaryMotion || options.rapidPath === "independent" || ["x", "y", "z"].some(axis => Number.isFinite(rates[axis]))) {
		const times = [];
		for (const axis of ["x", "y", "z", ...(rotaryMotion ? ["c"] : [])]) {
			const travel = Math.abs(toPhysicalAxisDistance(axis, (end[axis] || 0) - (start[axis] || 0), options));
			if (travel === 0) continue;
			const rate = Number.isFinite(rates[axis]) ? rates[axis] : axis === "c" ? NaN : options.rapidRate;
			if (!Number.isFinite(rate) || rate <= 0) return { timeSeconds: NaN, minRpm: NaN, maxRpm: NaN };
			times.push(travel / rate * 60);
		}
		return { timeSeconds: times.length ? Math.max(...times) : NaN, minRpm: NaN, maxRpm: NaN };
	}
	if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(options.rapidRate) || options.rapidRate <= 0) {
		return {
			timeSeconds: NaN,
			minRpm: NaN,
			maxRpm: NaN
		};
	}

	return {
		timeSeconds: distance / options.rapidRate * 60,
		minRpm: NaN,
		maxRpm: NaN
	};
}

function getEffectiveRpm(position, state, options) {
	const rpmLimit = getEffectiveRpmLimit(state, options);
	if (state.spindleMode === "fixed") {
		return Number.isFinite(rpmLimit) ? Math.min(state.rpm, rpmLimit) : state.rpm;
	}

	if (!Number.isFinite(state.cssSurfaceSpeed) || state.cssSurfaceSpeed <= 0) {
		return NaN;
	}

	const x = Math.abs(position.x);

	if (!Number.isFinite(x) || x <= 0) {
		if (Number.isFinite(rpmLimit)) {
			return rpmLimit;
		}

		return NaN;
	}

	const rawRpm = getCssRpmConstant(state, options) / x;

	if (Number.isFinite(rpmLimit)) {
		return Math.min(rawRpm, rpmLimit);
	}

	return rawRpm;
}

// The spindle's speed where the tool is now, or undefined where that isn't known.
function getSpindleRpmHere(state, options) {
	const here = { ...state, position: clonePosition(state.position) };
	rebaseVisionPositionForCoordinateSystem(here, state.coordinateSystem, options);
	const rpm = getEffectiveRpm(here.position, state, options);
	return Number.isFinite(rpm) ? rpm : undefined;
}

function getEffectiveRpmLimit(state, options) {
	if (state.hasNoRpmLimit) return NaN;
	const limits = [state.rpmLimit, options.maxSpindleRpm].filter(value => Number.isFinite(value) && value > 0);
	return limits.length ? Math.min(...limits) : NaN;
}

function getFeedRatePerMinute(feed, rpm, feedMode) {
	if (!Number.isFinite(feed) || feed <= 0) {
		return NaN;
	}

	if (feedMode === "perMinute") {
		return feed;
	}

	// An inverse time F is a block's time, not a rate.
	if (feedMode === "inverseTime") {
		return NaN;
	}

	if (!Number.isFinite(rpm) || rpm <= 0) {
		return NaN;
	}

	return feed * rpm;
}

function sumPathDistance(path, options) {
	const exactArcLength = getExactArcLength(path, options);
	if (Number.isFinite(exactArcLength) && path.plane !== "CZ") return exactArcLength;
	let distance = 0;

	for (let index = 1; index < path.points.length; index++) {
		distance += getPhysicalDistance(path.points[index - 1], path.points[index], options);
	}

	return distance;
}

function getPhysicalDistance(start, end, options) {
	const startPoint = toPhysicalPoint(start, options);
	const endPoint = toPhysicalPoint(end, options);

	return Math.hypot(
		(endPoint.x || 0) - (startPoint.x || 0),
		(endPoint.y || 0) - (startPoint.y || 0),
		(endPoint.z || 0) - (startPoint.z || 0)
	);
}

function toPhysicalPoint(position, options) {
	if (options.machineMode !== "mill" && Number.isFinite(position.c) && Number.isFinite(position.x)) {
		const radius = options.xAxisMode === "diameter" ? position.x / 2 : position.x;
		const angle = position.c * Math.PI / 180;
		const y = Number.isFinite(position.y) ? position.y : 0;
		return { x: radius * Math.cos(angle) - y * Math.sin(angle),
			y: radius * Math.sin(angle) + y * Math.cos(angle), z: position.z };
	}
	return {
		x: options.xAxisMode === "diameter" && Number.isFinite(position.x) ? position.x / 2 : position.x,
		y: position.y,
		z: position.z
	};
}

function fromPhysicalPoint(position, options) {
	return {
		x: options.xAxisMode === "diameter" && Number.isFinite(position.x) ? position.x * 2 : position.x,
		y: position.y,
		z: position.z
	};
}

function midpointPosition(start, end) {
	return {
		x: averageAxis(start.x, end.x),
		y: averageAxis(start.y, end.y),
		z: averageAxis(start.z, end.z)
	};
}

function averageAxis(startValue, endValue) {
	if (Number.isFinite(startValue) && Number.isFinite(endValue)) {
		return (startValue + endValue) / 2;
	}

	return Number.isFinite(startValue) ? startValue : endValue;
}

function interpolateAxis(startValue, endValue, fraction) {
	if (Number.isFinite(startValue) && Number.isFinite(endValue)) {
		return startValue + (endValue - startValue) * fraction;
	}

	return Number.isFinite(startValue) ? startValue : endValue;
}

function clonePosition(position) {
	return {
		...(Number.isFinite(position.c) ? { c: position.c } : {}),
		x: position.x,
		y: position.y,
		z: position.z
	};
}

// NaN is an axis whose position was lost, as after a return to a reference position
// this machine doesn't have set; an axis never given one is undefined.
function hasLostAxis(position) {
	return Number.isNaN(position.x) || Number.isNaN(position.y) || Number.isNaN(position.z);
}

// Why an arc that doesn't fit its start may be fine all the same.
function describeUnsureArcStart(validation, path, state) {
	const dependsOnStart = validation && (path.usedArcFallback && validation.valid !== undefined || ["radiusTooSmall", "centerRadiusMismatch", "ambiguousRadiusCircle"].includes(validation.code));
	if (!dependsOnStart || !state.unsureAxes) return undefined;
	const plane = getArcPlaneAxes(state.arcPlane);
	const axes = [...state.unsureAxes].filter(axis => axis === plane.primaryAxis || axis === plane.secondaryAxis || axis === "c" && (state.cylinder || state.polarInterpolation));
	if (!axes.length) return undefined;
	const names = axes.map(axis => axis.toUpperCase()).join(" and ");
	const reason = state.lostFlow ? metaText("as written, jumps, loops and calls aren't followed. Trace shows where it starts.") : metaText("a value before it couldn't be worked out.");
	const shown = path.usedArcFallback ? metaText("{0} It's shown as a straight line.", reason) : reason;
	return axes.length > 1 ? metaText("This arc doesn't fit the start it's drawn from, but {0} there aren't certain: {1}", names, shown)
		: metaText("This arc doesn't fit the start it's drawn from, but {0} there isn't certain: {1}", names, shown);
}

function describeLostAxes(position, state) {
	const axes = ["x", "y", "z"].filter(axis => Number.isNaN(position[axis])).map(axis => axis.toUpperCase());
	if (!axes.length) return undefined;
	const since = state.positionLostAt || metaText("a reference return");
	return axes.length > 1 ? metaText("{0} aren't known since {1}.", axes.join(" and "), since) : metaText("{0} isn't known since {1}.", axes[0], since);
}

// For rows: a lost axis has no value.
function readablePosition(position) {
	return hasLostAxis(position) ? Object.fromEntries(Object.entries(position).map(([axis, value]) => [axis, Number.isNaN(value) ? undefined : value])) : position;
}

// A C that sat out a machine move keeps its turns until the next one.
function makeRowPosition(position, coordinateSystem, options) {
	const copy = readablePosition(clonePosition(position));
	return coordinateSystem === "G53" ? normalizeRotaryPosition(copy, options, false) : copy;
}

function hasKnownPosition(position) {
	return !hasLostAxis(position) && (Number.isFinite(position.x) || Number.isFinite(position.y) || Number.isFinite(position.z));
}

function getMotionProfileError(options = {}) {
	return options.profileError || (getGCodeDialectProfile(options.gCodeDialectId).unavailable
		? `G-code profile "${options.gCodeDialectId}" is unavailable.` : undefined);
}

function analyzeChronobladeRange(document, range, options) {
	const profileError = getMotionProfileError(options);
	if (profileError) return { rows: [], range: normalizeLineRange(range, document.lineCount), profileError,
		summary: { ...summarizeChronobladeRows([]), totalTimeSeconds: NaN } };
	options = { ...options };
	const state = makeInitialState(options);
	const macroValues = applyMachineMacroRules(new Map(), options);
	const macroAliases = buildMacroAliasMap(document);
	const toolRanges = getToolRanges(document, options);
	const rows = [];
	const targetRange = normalizeLineRange(range, document.lineCount);
	const isBlockInRange = makeRangeReader(targetRange);
	const executionEntries = options.executionTrace && Array.isArray(options.executionTrace.executionEntries)
		? options.executionTrace.executionEntries
		: undefined;
	let previousTool;
	let selectedTool;
	let hasSeenProgramMotion = false;
	const toolOnM6 = changesToolOnM6(document, options, executionEntries);
	const readTool = makeToolReader(toolRanges, Boolean(executionEntries), toolOnM6, options);

	const blockCount = executionEntries ? executionEntries.length : document.lineCount;
	const readCornerWords = makeBlockWordReader(document, executionEntries, macroAliases, options);
	const readShapeBlocks = makeShapeBlockReader(document, executionEntries, macroAliases, options);

	for (let entryIndex = 0; entryIndex < blockCount; entryIndex++) {
		const executionEntry = executionEntries ? executionEntries[entryIndex] : undefined;
		const lineNumber = executionEntry ? executionEntry.lineNumber : entryIndex;
		const line = executionEntry ? executionEntry.sourceLine : document.lineAt(lineNumber).text;
		const codeLine = maskCodeLine(executionEntry && executionEntry.effectiveCodeLine !== undefined ? executionEntry.effectiveCodeLine : line, options);
		let inRange = isBlockInRange(lineNumber, executionEntry);
		let positionWasUpdated = false;

		if (executionEntry) {
			loadEntryMacros(macroValues, executionEntry, options);
		} else {
			trackMacros(codeLine, macroValues, macroAliases, state, options);
		}

		const allWords = parseAllWords(codeLine, macroValues, macroAliases);
		const blockWords = withoutCallArguments(allWords.filter(word => !word.empty), options);
		const words = withoutMachineCommandBlock(blockWords, options);
		const machineCommands = readMachineCommands(allWords, options, macroValues, macroAliases);
		const motionCode = getMotionCode(words, options);

		const { toolRange, startsHere } = readTool(lineNumber, codeLine, macroValues, macroAliases);
		selectedTool = getLastTool(words, options) || selectedTool;
		const nextTool = !toolOnM6 || hasToolChangeCode(codeLine) ? selectedTool : undefined;
		if (nextTool) selectedTool = undefined;

		applyOffsetMacros(codeLine, macroValues, macroAliases, state, options);
		applyModalState(words, motionCode, state, options);
		const firstRow = rows.length;
		const blockNotes = inRange ? describeBlock(codeLine, words, motionCode, state, options) : undefined;
		// The cycle has cut the shape: its own lines aren't moves.
		if (state.shape) inRange = false;

		if (inRange) {
			const labelRow = makeLabelReportRow(lineNumber, line, codeLine);

			if (labelRow) {
				attachChronobladeLineData(labelRow, lineNumber, executionEntry);
				labelRow.toolColor = getToolColor(toolRange);
				rows.push(labelRow);
			}

			for (const toolChange of makeToolChangeRows(nextTool, previousTool, options)) {
				rows.push(attachChronobladeLineData({
					type: "tool",
					lineNumber: lineNumber + 1,
					instruction: toolChange.instruction,
					toolColor: getToolColor(startsHere || toolRange),
					start: "",
					end: "",
					distance: NaN,
					timeSeconds: toolChange.timeSeconds,
					feed: NaN,
					feedMode: "",
					spindle: "",
					rpmUsed: "",
					warnings: toolChange.warnings
				}, lineNumber, executionEntry));
			}

			// A listed M-code with a custom time is timed below.
			for (const command of machineCommands.filter(item => !hasCustomEventTime(item.code, options))) {
				rows.push(attachChronobladeLineData({
					type: "other", lineNumber: lineNumber + 1, instruction: formatMachineCommand(command),
					start: "", end: "", distance: NaN, timeSeconds: NaN, feed: NaN, feedMode: "", spindle: "", rpmUsed: "",
					toolColor: getToolColor(toolRange), notSimulated: true,
					warnings: [describeMachineCommand(command.code, command.name)]
				}, lineNumber, executionEntry));
			}

			for (const customEvent of makeCustomEventTimeRows(blockWords, options)) {
				rows.push(attachChronobladeLineData({
					type: "other",
					lineNumber: lineNumber + 1,
					instruction: customEvent.instruction,
					toolColor: getToolColor(toolRange),
					start: "",
					end: "",
					distance: NaN,
					timeSeconds: customEvent.timeSeconds,
					feed: NaN,
					feedMode: "",
					spindle: "",
					rpmUsed: "",
					warnings: []
				}, lineNumber, executionEntry));
			}
		}

		if (inRange && executionEntry?.clockWait) {
			rows.push(attachChronobladeLineData({
				type: "other", lineNumber: lineNumber + 1, instruction: `Wait for ${executionEntry.clockWait}`,
				start: "", end: "", distance: NaN, timeSeconds: NaN, feed: NaN, feedMode: "", spindle: "", rpmUsed: "", toolColor: getToolColor(toolRange),
				warnings: [metaText("The loop repeats until the control's clock gets there. KAIJU runs it once, so the rest of its time isn't in the total.")]
			}, lineNumber, executionEntry));
		}

		// T0 leaves the station that is in.
		if (nextTool && (options.machineMode === "mill" || nextTool.station !== 0)) {
			previousTool = nextTool;
		}

		const activeMotionCode = getActiveMotionCode(words, motionCode, state, options);

		// Like any first move, one before the program has a position isn't timed.
		const rotaryRow = state.rotaryMove && inRange && hasSeenProgramMotion && makeRotaryRow(lineNumber, words, activeMotionCode, state, options, toolRange);
		if (rotaryRow) rows.push(attachChronobladeLineData(rotaryRow, lineNumber, executionEntry));

		const notSimulated = getNotSimulatedOperation(words, options, state);
		if (notSimulated && notSimulated.definition.notSimulated && notSimulated.definition.notSimulated !== "frame" && inRange) {
			rows.push(attachChronobladeLineData({
				type: "other", lineNumber: lineNumber + 1, instruction: formatMatchedWord(notSimulated.match),
				start: "", end: "", distance: NaN, timeSeconds: NaN, feed: NaN, feedMode: "", spindle: "", rpmUsed: "",
				toolColor: getToolColor(toolRange), notSimulated: true,
				warnings: [describeNotSimulated(notSimulated, executionEntry)]
			}, lineNumber, executionEntry));
		}

		const referenceSteps = expandReferenceReturn(words, state, options);
		if (referenceSteps) {
			const tool = toolRange;
			// Like any first move, a reference return from an unknown start isn't
			// timed; it still leaves the axes at a known home position.
			const fromKnownPosition = hasSeenProgramMotion;
			for (const step of referenceSteps.filter(isDrawableReferenceStep)) {
				if (!fromKnownPosition || !inRange) continue;
				const row = labelReferenceReturnRow(makeMotionReportRow(lineNumber, 0, step.estimate, options, tool), step, words, options);
				rows.push(attachChronobladeLineData(row, lineNumber, executionEntry));
			}
			hasSeenProgramMotion = hasSeenProgramMotion || hasKnownPosition(state.position);
			positionWasUpdated = true;
		} else if (hasActiveCannedCycleOperation(words, state, getCannedCycleCode(words, options), options)) {
			const estimates = expandActiveCycle(words, state, options, readShapeBlocks(entryIndex, macroValues));
			const tool = toolRange;
			if (inRange) {
				if (estimates) {
					for (const step of estimates) {
						// Timed in the row of the block's rotary words.
						if (step.isRotary) continue;
						if (step.dwellSeconds !== undefined) {
							rows.push(attachChronobladeLineData({
								type: "dwell", lineNumber: lineNumber + 1, instruction: `G${state.cannedCycle.code} dwell`,
								toolColor: getToolColor(tool), start: "", end: "", distance: NaN, timeSeconds: step.dwellSeconds,
								feed: NaN, feedMode: "", spindle: "", rpmUsed: "", warnings: [], cycleId: state.cannedCycle.id
							}, lineNumber, executionEntry));
							continue;
						}
						const row = makeMotionReportRow(lineNumber, step.motionCode, step.estimate, options, tool);
						row.cycleId = state.cannedCycle.id;
						row.cycleInstruction = `G${state.cannedCycle.code}`;
						rows.push(attachChronobladeLineData(row, lineNumber, executionEntry));
					}
				} else {
					rows.push(attachChronobladeLineData({
						type: "other", lineNumber: lineNumber + 1, instruction: `G${state.cannedCycle.code}`,
						start: "", end: "", distance: NaN, timeSeconds: NaN, feed: NaN,
						feedMode: "", spindle: "", rpmUsed: "", toolColor: getToolColor(tool), ...(state.cannedCycle.lathe ? { notSimulated: true } : {}),
						warnings: state.cannedCycle.warnings || [metaText("Cycle pass expansion and time are not implemented.")]
					}, lineNumber, executionEntry));
				}
			}
			if (!estimates) applyUnsimulatedCycleEnd(words, state, options);
			state.positionCoordinateSystem = state.coordinateSystem;
			hasSeenProgramMotion = true;
			positionWasUpdated = true;
		} else if (isDwellLine(words, options)) {
			positionWasUpdated = true;

			if (inRange) {
				rows.push(attachChronobladeLineData(makeDwellReportRow(lineNumber, words, toolRange), lineNumber, executionEntry));
			}
		} else if (REPORT_MOTION_CODES.has(activeMotionCode) && hasMotionAxisWords(words, options, state)) {
			planCornerAhead(words, activeMotionCode, state, options, entryIndex + 1, blockCount, readCornerWords(macroValues));
			const estimate = estimateMotion(words, activeMotionCode, state, options);
			positionWasUpdated = true;

			const isFirstProgramMotion = !hasSeenProgramMotion;
			hasSeenProgramMotion = true;
			if (!isFirstProgramMotion && inRange) {
				const motionRow = makeMotionReportRow(lineNumber, activeMotionCode, estimate, options, toolRange);
				if (state.rotaryMove && !rotaryRow && !isRotaryDrawn(state, options)) motionRow.warnings = [...motionRow.warnings, Number.isFinite(estimate.timeSeconds) ? metaText("{0} is timed, but KAIJU doesn't draw rotary axes (A, B, C) on a mill yet.", state.rotaryMove.text) : ROTARY_NOT_DRAWN];
				rows.push(attachChronobladeLineData(motionRow, lineNumber, executionEntry));
				if (estimate.corner) {
					const row = makeMotionReportRow(lineNumber, estimate.corner.motionCode, estimate.corner, options, toolRange);
					row.instruction = estimate.corner.cornerLabel;
					rows.push(attachChronobladeLineData(row, lineNumber, executionEntry));
				}
			}
		}

		if (!positionWasUpdated) {
			applyPositionUpdate(words, state, options);
		}
		if (blockNotes) {
			addBlockNotes(rows, firstRow, blockNotes, words, state, options, (warnings, name) => attachChronobladeLineData({
				type: "other", lineNumber: lineNumber + 1, instruction: name || codeLine.trim(),
				start: "", end: "", distance: NaN, timeSeconds: NaN, feed: NaN, feedMode: "", spindle: "", rpmUsed: "",
				toolColor: getToolColor(toolRange), notSimulated: true, warnings
			}, lineNumber, executionEntry));
		}
		leaveShape(state);
	}

	annotateLabelSectionTotals(rows);

	return {
		rows,
		range: targetRange,
		summary: summarizeChronobladeRows(rows)
	};
}

function getRotaryFeedDistance(start, end, options) {
	// Conventional mixed-axis feed treats one C degree as one programmed linear unit.
	// Keep X's existing radius/diameter conversion; this is controller feed length,
	// not the physical sweep drawn by Vision.
	return Math.hypot(
		toPhysicalAxisDistance("x", (end.x || 0) - (start.x || 0), options),
		(end.y || 0) - (start.y || 0),
		(end.z || 0) - (start.z || 0),
		((end.c || 0) - (start.c || 0)) * getRotaryUnitsPerDegree(options)
	);
}

// What one degree counts for in F: one unit, unless the machine says otherwise.
function getRotaryUnitsPerDegree(options) {
	return options.rotaryFeedRule === "linearOnly" ? 0 : options.rotaryFeedRule === "scaledDegrees" ? options.rotaryFeedScale : 1;
}

// Integrate the analytic derivative of a linear XYZ move rotated by linear C.
// This integration is independent of Vision's rendering sample count.
function integrateRotaryTravel(start, end, options, integrand = speed => speed) {
	const x = toPhysicalAxisDistance("x", start.x || 0, options);
	const y = start.y || 0;
	const dx = toPhysicalAxisDistance("x", (end.x || 0) - (start.x || 0), options);
	const dy = (end.y || 0) - y;
	const dz = (end.z || 0) - (start.z || 0);
	const angle = ((end.c || 0) - (start.c || 0)) * Math.PI / 180;
	const steps = 128;
	let sum = 0;
	for (let index = 0; index <= steps; index++) {
		const fraction = index / steps;
		const speed = Math.hypot(dx - angle * (y + dy * fraction), dy + angle * (x + dx * fraction), dz);
		const value = integrand(speed, fraction);
		if (!Number.isFinite(value)) return NaN;
		sum += value * (index === 0 || index === steps ? 1 : index % 2 ? 4 : 2);
	}
	return sum / (3 * steps);
}

function estimatePhysicalRotaryTime(start, end, state, options) {
	const rpmRange = estimatePathRpmRange({ points: [start, end] }, state, options);
	const timeSeconds = integrateRotaryTravel(start, end, options, (speed, fraction) => {
		const position = { x: interpolateAxis(start.x, end.x, fraction) };
		const feed = getFeedRatePerMinute(state.feed, getEffectiveRpm(position, state, options), state.feedMode);
		return Number.isFinite(feed) && feed > 0 ? speed / feed * 60 : NaN;
	});
	return { timeSeconds: timeSeconds > 0 ? timeSeconds : NaN, ...rpmRange };
}

// The macro values a traced block read, with the machine's rules, which a trace entry
// doesn't hold. An empty macro is already in it as the machine reads it.
function loadEntryMacros(macroValues, entry, { signedAngles, wordRounding }) {
	macroValues.clear();
	for (const macro in entry.macroValues) macroValues.set(macro, entry.macroValues[macro]);
	return applyMachineMacroRules(macroValues, { signedAngles, wordRounding });
}

// The words of a later block, for looking ahead from a corner. The macro values
// are a copy, so looking ahead never changes the pass.
function makeBlockWordReader(document, executionEntries, macroAliases, options) {
	return currentValues => {
		const ahead = new Map(currentValues);
		return index => {
			const entry = executionEntries ? executionEntries[index] : undefined;
			const codeLine = maskCodeLine(entry ? entry.effectiveCodeLine ?? entry.sourceLine : document.lineAt(index).text, options);
			if (entry) return readMotionWords(codeLine, loadEntryMacros(new Map(), entry, options), macroAliases, options);
			trackMacroAssignments(codeLine, ahead, macroAliases);
			return readMotionWords(codeLine, ahead, macroAliases, options);
		};
	};
}

function attachChronobladeLineData(row, lineNumber, executionEntry) {
	row.sourceLineNumber = lineNumber + 1;
	if (executionEntry) {
		row.executionIndex = executionEntry.executionIndex;
		row.traceLine = executionEntry.traceLine;
		row.decompositionLineNumber = executionEntry.decompositionLineNumber;
		if (executionEntry.external) row.external = executionEntry.external;
	}
	return row;
}

function analyzeVisionRange(document, range, options) {
	const profileError = getMotionProfileError(options);
	if (profileError) return { rows: [], positionEvents: [], range: normalizeLineRange(range, document.lineCount), profileError, motionDisplayWords: {} };
	// Projection state is local to this inspection pass; never alter caller options.
	options = { ...options };
	const state = makeInitialState(options);
	const macroValues = applyMachineMacroRules(new Map(), options);
	const macroAliases = buildMacroAliasMap(document);
	const toolRanges = getToolRanges(document, options);
	const rows = [];
	const positionEvents = [];
	// Display origin of each work frame when its first reported move runs, so
	// programmed offset writes and frame shifts are included.
	const workFrameOrigins = {};
	const targetRange = normalizeLineRange(range, document.lineCount);
	const isBlockInRange = makeRangeReader(targetRange);
	const executionEntries = options.executionTrace && Array.isArray(options.executionTrace.executionEntries)
		? options.executionTrace.executionEntries
		: undefined;
	let hasSeenProgramMotion = false;
	const readTool = makeToolReader(toolRanges, Boolean(executionEntries), changesToolOnM6(document, options, executionEntries), options);

	const blockCount = executionEntries ? executionEntries.length : document.lineCount;
	const readCornerWords = makeBlockWordReader(document, executionEntries, macroAliases, options);
	const readShapeBlocks = makeShapeBlockReader(document, executionEntries, macroAliases, options);

	for (let entryIndex = 0; entryIndex < blockCount; entryIndex++) {
		const executionEntry = executionEntries ? executionEntries[entryIndex] : undefined;
		const lineNumber = executionEntry ? executionEntry.lineNumber : entryIndex;
		const line = executionEntry ? executionEntry.sourceLine : document.lineAt(lineNumber).text;
		const codeLine = maskCodeLine(executionEntry && executionEntry.effectiveCodeLine !== undefined ? executionEntry.effectiveCodeLine : line, options);
		let inRange = isBlockInRange(lineNumber, executionEntry);
		let positionWasUpdated = false;

		if (executionEntry) {
			loadEntryMacros(macroValues, executionEntry, options);
		} else {
			trackMacros(codeLine, macroValues, macroAliases, state, options);
		}

		const allWords = parseAllWords(codeLine, macroValues, macroAliases);
		const blockWords = withoutCallArguments(allWords.filter(word => !word.empty), options);
		const words = withoutMachineCommandBlock(blockWords, options);
		const machineCommands = readMachineCommands(allWords, options, macroValues, macroAliases);
		const motionCode = getMotionCode(words, options);
		const { toolRange, startsHere, previous } = readTool(lineNumber, codeLine, macroValues, macroAliases);
		const cAxisTransition = hasGCodeOperation(words, G_CODE_OPERATIONS.C_AXIS_DISABLE, options)
			|| (state.cAxisMode === false && hasGCodeOperation(words, G_CODE_OPERATIONS.C_AXIS_ENABLE, options));
		const resetStart = cAxisTransition ? clonePosition(state.position) : undefined;
		const previousProjectionOptions = cAxisTransition ? { ...options } : undefined;
		const resetCoordinateSystem = state.positionCoordinateSystem || state.coordinateSystem;

		const offsetMacroEvent = applyOffsetMacros(codeLine, macroValues, macroAliases, state, options);
		const workOffsetEvent = applyModalState(words, motionCode, state, options) || offsetMacroEvent;
		const firstRow = rows.length;
		const blockNotes = inRange ? describeBlock(codeLine, words, motionCode, state, options) : undefined;
		// The cycle has cut the shape: its own lines aren't moves.
		if (state.shape) inRange = false;
		options.visionLathePlane = state.cAxisMode === false && !state.polarInterpolation && !state.cylinder;
		options.visionCAxisMode = state.cAxisMode;
		options.visionPolarAngle = state.polarInterpolation ? state.polarPreviousC : undefined;
		options.getPlacement = frame => getPlacement(state, options, frame);
		if (cAxisTransition) {
			positionEvents.push({
				lineNumber: lineNumber + 1,
				cAxisMode: state.cAxisMode,
				cAxisRetained: options.cAxisResetOnDisable === false,
				executionIndex: executionEntry && executionEntry.executionIndex,
				tool: toolRange?.tool || "",
				coordinateSystem: resetCoordinateSystem,
				startPoint: toVisionPoint(resetStart, previousProjectionOptions, resetCoordinateSystem),
				position: clonePosition(state.position),
				point: toVisionPoint(state.position, options, state.positionCoordinateSystem || state.coordinateSystem)
			});
		}
		const startCoordinateSystem = state.positionCoordinateSystem || state.coordinateSystem;

		if (inRange) {
			const labelRow = makeLabelReportRow(lineNumber, line, codeLine);

			if (labelRow) {
				attachVisionLineData(labelRow, line, executionEntry);
				labelRow.toolColor = getToolColor(toolRange);
				rows.push(labelRow);
			}
		}

		if (startsHere && inRange) {
			rows.push(attachVisionLineData(
				makeVisionToolChangeRow(lineNumber, startsHere, previous, state.position, state.positionCoordinateSystem || state.coordinateSystem, options),
				line,
				executionEntry
			));
		}

		if (machineCommands.length && inRange) {
			for (const machineCommand of machineCommands) {
				rows.push(attachVisionLineData({
					...makeVisionEventMarkerRow(lineNumber, [], state.position, startCoordinateSystem, options),
					instruction: `${formatMachineCommand(machineCommand)} not simulated`,
					markerKind: "machineCommand",
					markerClass: "endpoint endpoint-not-simulated",
					tool: toolRange?.tool || "",
					notSimulated: true,
					machineCommand,
					warnings: [describeMachineCommand(machineCommand.code, machineCommand.name), ...describeSetPosition(words, machineCommand, options)]
				}, line, executionEntry));
			}
		}

		// A command block's own words do nothing else, but M00 or M30 on it still stops.
		const stopWords = words === blockWords ? words : blockWords.filter(word => word.letter === "M");
		const notSimulated = getNotSimulatedOperation(words, options, state);
		// Marked where the tool was if its end isn't known, otherwise over its hole.
		const positionBefore = state.position;
		const isEndUnknown = applyUnknownEnd(words, state, options);
		if (isEndUnknown || applyRecognisedCyclePosition(words, state, options)) positionWasUpdated = true;
		const refused = options.machineMode === "mill" ? state.refusedHere : undefined;
		if ((workOffsetEvent || notSimulated || refused || isProgramStopLine(stopWords) || findCompensation(words, options) || isSpeedChangeLine(words)) && !hasMotionAxisWords(words, options, state) && inRange) {
			const event = makeVisionEventMarkerRow(lineNumber, stopWords, isEndUnknown ? positionBefore : state.position, startCoordinateSystem, options);
			if (workOffsetEvent) {
				Object.assign(event, workOffsetEvent, { markerKind: "workOffset", tool: toolRange?.tool || "" });
			} else if (notSimulated) {
				Object.assign(event, {
					instruction: `${formatMatchedWord(notSimulated.match)} not simulated`,
					markerKind: "notSimulated",
					markerClass: "endpoint endpoint-not-simulated",
					notSimulated: true,
					warnings: [describeNotSimulated(notSimulated, executionEntry)]
				});
			} else if (refused) {
				Object.assign(event, {
					instruction: `${formatMatchedWord(refused)} not applied`,
					markerKind: "notSimulated",
					markerClass: "endpoint endpoint-not-simulated",
					notSimulated: true,
					warnings: state.blockTransformWarnings
				});
			}
			rows.push(attachVisionLineData(
				event,
				line,
				executionEntry
			));
		}

		// Where the path enters a subprogram and where it comes back: after any move
		// in the same block, so the marker is placed once the move is done.
		const call = executionEntry && executionEntry.call;

		const activeMotionCode = getActiveMotionCode(words, motionCode, state, options);
		const activeCycleCode = getCannedCycleCode(words, options);
		const hasCycleOperation = hasActiveCannedCycleOperation(words, state, activeCycleCode, options);

		const drawRotary = () => {
			const estimate = hasSeenProgramMotion && inRange ? estimateRotaryMove(state, options, activeMotionCode) : undefined;
			if (estimate) rows.push(attachVisionLineData(makeVisionMotionRow(lineNumber, words, estimate.motionCode, estimate, options, toolRange), line, executionEntry));
		};
		const referenceSteps = expandReferenceReturn(words, state, options);
		if (referenceSteps) {
			if (!referenceSteps.length) drawRotary();
			const tool = toolRange;
			// Like any first move, a reference return from an unknown start isn't
			// drawn; it still leaves the axes at a known home position.
			const fromKnownPosition = hasSeenProgramMotion || hasKnownPosition(options.initialPosition || {});
			for (const step of referenceSteps.filter(isDrawableReferenceStep)) {
				if (!fromKnownPosition || !inRange) continue;
				const row = labelReferenceReturnRow(makeVisionMotionRow(lineNumber, step.words, 0, step.estimate, options, tool), step, words, options);
				rows.push(attachVisionLineData(row, line, executionEntry));
			}
			hasSeenProgramMotion = hasSeenProgramMotion || hasKnownPosition(state.position);
			positionWasUpdated = true;
		} else if (hasCycleOperation) {
			const estimates = expandActiveCycle(words, state, options, readShapeBlocks(entryIndex, macroValues));
			const tool = toolRange;
			if (estimates) {
				for (const step of estimates) {
					if (step.dwellSeconds !== undefined) continue;
					const row = makeVisionMotionRow(lineNumber, step.words, step.motionCode, step.estimate, options, tool);
					row.cycleId = state.cannedCycle.id;
					row.cycleInstruction = `G${state.cannedCycle.code}`;
					if (inRange) rows.push(attachVisionLineData(row, line, executionEntry));
				}
			} else {
				const isLathe = state.cannedCycle.lathe;
				const row = isLathe ? undefined : makeVisionCycleRow(lineNumber, state, words, options, tool);
				if (row && inRange) rows.push(attachVisionLineData(row, line, executionEntry));
				applyUnsimulatedCycleEnd(words, state, options);
				if (isLathe && inRange) rows.push(attachVisionLineData({
					...makeVisionEventMarkerRow(lineNumber, [], state.position, state.coordinateSystem, options),
					instruction: `G${state.cannedCycle.code} not simulated`,
					markerKind: "notSimulated",
					markerClass: "endpoint endpoint-not-simulated",
					notSimulated: true,
					warnings: state.cannedCycle.warnings || []
				}, line, executionEntry));
			}
			hasSeenProgramMotion = true;
			positionWasUpdated = true;
			state.positionCoordinateSystem = state.coordinateSystem;
		} else if (isDwellLine(words, options)) {
			positionWasUpdated = true;
		} else if (REPORT_MOTION_CODES.has(activeMotionCode) && hasMotionAxisWords(words, options, state)) {
			planCornerAhead(words, activeMotionCode, state, options, entryIndex + 1, blockCount, readCornerWords(macroValues));
			const estimate = estimateMotion(words, activeMotionCode, state, options);
			positionWasUpdated = true;

			const isFirstProgramMotion = !hasSeenProgramMotion;
			hasSeenProgramMotion = true;
			if ((!isFirstProgramMotion || hasKnownPosition(options.initialPosition || {})) && inRange) {
				const row = makeVisionMotionRow(lineNumber, words, activeMotionCode, estimate, options, toolRange);
				attachVisionLineData(row, line, executionEntry);
				rows.push(row);
				if (estimate.corner) {
					const cornerRow = makeVisionMotionRow(lineNumber, [], estimate.corner.motionCode, estimate.corner, options, toolRange);
					cornerRow.instruction = estimate.corner.cornerLabel;
					rows.push(attachVisionLineData(cornerRow, line, executionEntry));
				}
			}
		} else {
			drawRotary();
		}

		if (!positionWasUpdated) {
			applyPositionUpdate(words, state, options);
		}

		if (blockNotes) {
			addBlockNotes(rows, firstRow, blockNotes, words, state, options, (warnings, name) => attachVisionLineData({
				...makeVisionEventMarkerRow(lineNumber, [], state.position, state.positionCoordinateSystem || state.coordinateSystem, options),
				instruction: `${name || codeLine.trim()} not simulated`,
				markerKind: "notSimulated",
				markerClass: "endpoint endpoint-not-simulated",
				tool: toolRange?.tool || "",
				notSimulated: true,
				warnings
			}, line, executionEntry));
		}

		const lastRow = rows[rows.length - 1];
		if (lastRow && (lastRow.type === "motion" || lastRow.type === "cycle") && lastRow.coordinateSystem && !workFrameOrigins[lastRow.coordinateSystem]) {
			workFrameOrigins[lastRow.coordinateSystem] = getWorkFrameDisplayOffset(lastRow.coordinateSystem, options);
		}

		if (call && (call.kind === "call" || call.kind === "return") && inRange) {
			const entering = call.kind === "call";
			rows.push(attachVisionLineData({
				...makeVisionEventMarkerRow(lineNumber, [], state.position, state.positionCoordinateSystem || state.coordinateSystem, options),
				instruction: entering ? `Enter ${call.name}${call.repeats > 1 ? ` ×${call.repeats}` : ""}` : `Leave ${call.name}`,
				markerKind: entering ? "subprogramEnter" : "subprogramLeave",
				markerClass: entering ? "endpoint endpoint-subprogram-enter" : "endpoint endpoint-subprogram-leave",
				tool: toolRange?.tool || ""
			}, line, executionEntry));
		}
		leaveShape(state);
	}

	return {
		rows,
		positionEvents,
		workFrameOrigins,
		// Undefined unless the program or the machine says.
		programUnits: state.programUnits,
		range: targetRange,
		motionDisplayWords: getMotionDisplayWords(options)
	};
}

function attachVisionLineData(row, sourceLine, executionEntry) {
	row.sourceLine = sourceLine;
	if (executionEntry) {
		row.executionIndex = executionEntry.executionIndex;
		row.traceLine = executionEntry.traceLine;
		row.decompositionLineNumber = executionEntry.decompositionLineNumber;
		if (executionEntry.external) row.external = executionEntry.external;
	}
	return row;
}

function getToolRangeStartingAtLine(toolRanges, lineNumber) {
	return toolRanges.find(range => range.startLine === lineNumber);
}

function getPreviousToolRange(toolRanges, toolRange) {
	const index = toolRanges.indexOf(toolRange);

	return index > 0 ? toolRanges[index - 1] : undefined;
}

// The tool range at each block: by line as written, or the tool last changed to as
// executed, so a subprogram's moves belong to the tool it is called with.
// `startsHere` is set when the block changes the tool; `previous` is the one before.
function makeToolReader(toolRanges, executed, toolOnM6, options) {
	let active;
	const readToolChange = createToolReader(toolOnM6, options);
	const otherTools = new Map();
	return (lineNumber, codeLine, macroValues, macroAliases) => {
		if (!executed) {
			const found = getToolRangeStartingAtLine(toolRanges, lineNumber);
			return { toolRange: getToolRangeAtLine(toolRanges, lineNumber), startsHere: found, previous: found && getPreviousToolRange(toolRanges, found) };
		}
		const previous = active;
		const found = readExecutedTool(codeLine, macroValues, macroAliases);
		if (found) active = found;
		return { toolRange: active, startsHere: found, previous: found && previous };
	};

	// A tool number can come from a macro or another file: the program's own colour for
	// it, if it has one.
	function readExecutedTool(codeLine, macroValues, macroAliases) {
		const { tool } = readToolChange(codeLine, macroValues, macroAliases) || {};
		if (!tool) return undefined;
		const key = getToolKey(tool, options);
		const known = toolRanges.find(range => getToolKey(range.tool, options) === key) || otherTools.get(key);
		if (known) return known;
		const colors = new Set(toolRanges.map(range => range.tool)).size + otherTools.size;
		const range = { tool, colorIndex: colors % TOOL_COLORS.length };
		otherTools.set(key, range);
		return range;
	}
}

function getToolRangeAtLine(toolRanges, lineNumber) {
	return toolRanges.find(range => lineNumber >= range.startLine && lineNumber <= range.endLine);
}

function getToolColor(toolRange) {
	return toolRange ? TOOL_COLORS[toolRange.colorIndex % TOOL_COLORS.length] : "";
}

function normalizeLineRange(range, lineCount) {
	if (!range) {
		return {
			startLine: 0,
			endLine: Math.max(0, lineCount - 1)
		};
	}

	return {
		startLine: Math.max(0, Math.min(range.start.line, lineCount - 1)),
		endLine: Math.max(0, Math.min(range.end.line, lineCount - 1))
	};
}

function isLineInRange(lineNumber, range) {
	return lineNumber >= range.startLine && lineNumber <= range.endLine;
}

// Whether each block is on the reported lines, by its own line or by the line of a
// call it runs in. Blocks are asked for in order.
function makeRangeReader(range) {
	const calls = [];
	return (lineNumber, executionEntry) => {
		const inRange = isLineInRange(lineNumber, range) || calls.at(-1) === true;
		const call = executionEntry && executionEntry.call;
		if (call && call.kind === "call") calls.push(inRange);
		else if (call && call.kind === "return") calls.pop();
		return inRange;
	};
}

// K0 or L0 stores the cycle for the positions after it. Some cycles read K or L as a
// size of their own.
function findStoringRepeat(words, ownLetters = "") {
	const word = ["L", "K"].filter(letter => !ownLetters.includes(letter)).map(letter => lastWord(words, letter)).find(Boolean);
	return word && getRepeats(word) === 0 ? word : undefined;
}

// Where a cycle KAIJU couldn't work out leaves the tool. One of a single block could end
// anywhere.
function applyUnsimulatedCycleEnd(words, state, options) {
	const entry = state.cannedCycle && getCannedCycle(state.cannedCycle.id);
	if (entry?.mode === "lathe") {
		if (endsAtStart(entry) || state.cannedCycle.isFirstLine) return;
		if (entry.runs === "hole") {
			const drills = entry.along === "X" ? { axis: "x", letters: "XU" } : { axis: "z", letters: "ZW" };
			moveOverHole(words.filter(word => getSiteLetters(entry).includes(word.letter)), words, drills, `G${state.cannedCycle.code}`, state, options);
			return;
		}
	}
	if (!state.cannedCycle || !state.cannedCycle.once) {
		applyCannedCyclePositionUpdate(words, state);
		return;
	}
	state.position = { ...state.position, x: NaN, y: NaN, z: NaN };
	state.positionLostAt = `G${state.cannedCycle.code}`;
}

// The blocks of a cycle's macro, as steps. A drilling cycle that is on makes a hole at each
// position. The modes a macro sets end with it. Undefined, with the state as it was, when
// one of those holes can't be worked out.
function runCycleBlocks(blocks, state, options, shape) {
	const entry = getCannedCycle(state.cannedCycle.id);
	const isLathe = entry.mode === "lathe";
	const own = { ...state, cannedCycle: isLathe ? undefined : state.cannedCycle.outer, recognisedCycle: undefined, motionCode: 0,
		// A hole's place and depths have their transforms already. A cycle of one block is
		// written in the program's coordinates, and its macro's moves get them.
		transformState: entry.runs === "once" ? { ...cloneTransformState(state.transformState), motion: 0, polar: null } : createTransformState(),
		// A macro starts in G90, whatever the program is in.
		distanceMode: "absolute",
		...(isLathe ? { arcCenterMode: "incremental", arcPlane: "xz" } : {}),
		...(cycleDrivesSpindle(state, options) ? { spindles: UNKNOWN_SPINDLES } : {}),
		...(state.feedMode === "inverseTime" ? { feed: undefined } : {}) };
	// KAIJU's own lathe macros are in FANUC's codes, whatever the machine's are.
	if (isLathe && entry.library) options = { ...options, gCodeDialectId: "fanucIso" };
	const steps = [];
	for (const block of blocks) {
		// A macro is read once and run many times, and a rotation or a mirror changes the words.
		const words = copyWords(block.words);
		const shapeMoves = shape && planShapeMoves(words, shape, own, options);
		if (shapeMoves) {
			if (shapeMoves.problem) {
				state.cannedCycle.warnings = [shapeMoves.problem];
				return undefined;
			}
			for (const move of shapeMoves.moves) steps.push(runShapeMove(move, own, options));
			continue;
		}
		const motionCode = getMotionCode(words, options);
		applyModalState(words, motionCode, own, options);
		if (isDwellLine(words, options)) {
			steps.push({ dwellSeconds: getDwellSeconds(words) });
		} else if (hasActiveCannedCycleOperation(words, own, getCannedCycleCode(words, options), options)) {
			const hole = expandActiveCycle(words, own, options);
			if (!hole) {
				state.cannedCycle.warnings = own.cannedCycle.warnings;
				return undefined;
			}
			steps.push(...hole);
		} else {
			const activeMotionCode = getActiveMotionCode(words, motionCode, own, options);
			if (!REPORT_MOTION_CODES.has(activeMotionCode) || !hasMotionAxisWords(words, options, own)) continue;
			const estimate = estimateMotion(words, activeMotionCode, own, options);
			// A macro that sends the tool to where it already is makes no move.
			if (activeMotionCode <= 1 && estimate.distance === 0 && estimate.timeSeconds === 0) continue;
			steps.push({ words, motionCode: activeMotionCode, estimate });
		}
	}
	state.position = own.position;
	state.positionCoordinateSystem = own.positionCoordinateSystem;
	state.extendedAxes = own.extendedAxes;
	state.lastTransformWarnings = own.lastTransformWarnings;
	return steps;
}

// Before rotation, scaling and mirror image.
function getProgramPosition(state) {
	const [x, y, z] = toProgramPosition(state.transformState, toPointArray(state.position));
	return { ...state.position, x, y, z };
}

function expandActiveCycle(words, state, options, readShapeBlocks) {
	const { position, positionCoordinateSystem, extendedAxes } = state;
	const steps = runActiveCycle(words, state, options, readShapeBlocks);
	// Worked out only in part, it hasn't moved.
	if (!steps) Object.assign(state, { position, positionCoordinateSystem, extendedAxes });
	return steps;
}

function runActiveCycle(words, state, options, readShapeBlocks) {
	const cycle = state.cannedCycle;
	const entry = getCannedCycle(cycle.id);
	const isLathe = entry.mode === "lathe";
	rebaseVisionPositionForCoordinateSystem(state, state.coordinateSystem, options);
	const repeats = (!isLathe || entry.repeats) && findStoringRepeat(words, (entry.letters || "").split("").filter(letter => !entry.repeats?.includes(letter)).join(""));
	if (repeats) {
		if (!words.some(word => (isLathe ? getSiteLetters(entry) : "XYUV").includes(word.letter))) return [];
		cycle.warnings = [metaText("{0} drills no hole. KAIJU can't tell whether the tool goes to this position.", repeats.letter + repeats.raw)];
		return undefined;
	}
	if (!entry.expand) return undefined;
	// A cycle of one block starts from where the program says the tool is.
	const from = entry.runs === "once" && !isLathe ? { ...state, position: getProgramPosition(state) } : state;
	const result = entry.expand(cycle, words, from, options, (first, last) => readCycleShape(first, last, state, options, readShapeBlocks && ((from, to) => readShapeBlocks(from, to, entry.shape === "finish"))));
	cycle.warnings = result.warnings;
	if (result.warnings.length) return undefined;
	const steps = [];
	// Indexing a rotary axis comes before the hole.
	const indexing = !isLathe && estimateRotaryMove(state, options, 0);
	if (indexing) steps.push({ words: [], motionCode: 0, estimate: indexing, isRotary: true });
	state.previousRotaryAngles = state.rotaryAngles;
	for (const step of result.steps) {
		if (step.blocks) {
			const own = runCycleBlocks(step.blocks, state, options, step.shape);
			if (!own) return undefined;
			if (step.shape && own.length) own[0].estimate.warnings.push(...step.shape.warnings);
			steps.push(...own);
			continue;
		}
		if (step.unlessThere && Object.entries(step.end).every(([axis, value]) => Math.abs(state.position[axis] - value) < POSITION_TOLERANCE)) continue;
		// A dwell at the bottom of the hole: time, but no motion.
		if (Number.isFinite(step.dwellSeconds)) {
			steps.push({ dwellSeconds: step.dwellSeconds });
			continue;
		}
		// The block's own words, or a place the cycle goes to.
		const stepWords = step.words || Object.entries(step.end).map(([axis, value]) => ({ letter: axis.toUpperCase(), value, raw: String(value) }));
		// An inverse time F gives no rate to split between a cycle's own moves.
		const motionState = { ...state, cannedCycle: undefined, ...(cycleDrivesSpindle(state, options) ? { spindles: UNKNOWN_SPINDLES } : {}), ...(step.end ? { distanceMode: "absolute" } : {}), ...(state.feedMode === "inverseTime" ? { feed: undefined } : {}) };
		const estimate = estimateMotion(stepWords, step.motionCode, motionState, options);
		state.position = motionState.position;
		state.positionCoordinateSystem = motionState.positionCoordinateSystem;
		state.extendedAxes = motionState.extendedAxes;
		state.lastTransformWarnings = motionState.lastTransformWarnings;
		steps.push({ words: stepWords, motionCode: step.motionCode, estimate });
	}
	return steps;
}

// ---- Lathe cycles that cut to a shape (G70 to G73) ----------------------------
// P and Q name the first and last line of the shape. The cycle follows it, and a roughing
// cycle's own shape lines are then only a drawing: they run in a copy of the state, so a
// hover or an arc check on them still works, and the state is as it was after them.

function enterShape(words, state) {
	const ahead = state.shapeAhead;
	if (!words.length) return;
	const label = lastWord(words, "N")?.value;
	if (ahead && !state.shape) {
		if (label !== ahead.first) {
			// Only the lines right after the cycle: a later N10 is another one.
			if (!isCornerSkippable(words)) state.shapeAhead = undefined;
			return;
		}
		state.shapeAhead = undefined;
		state.shape = { last: ahead.last, before: cloneWalkValue(state) };
	}
	if (state.shape && label === state.shape.last) state.shape.isLast = true;
}

// Once the last line of a shape is done. Returns what was left.
function leaveShape(state) {
	const { shape } = state;
	if (!shape || !shape.isLast) return undefined;
	for (const key of Object.keys(state)) delete state[key];
	Object.assign(state, shape.before);
	return shape;
}

// The line numbers a block's cycle takes its shape from, or none.
function getShapeLabels(codeLine, macroValues, macroAliases, options) {
	const words = parseWords(codeLine, macroValues, macroAliases);
	if (!resolveGCodeOperations(words, options).some(({ operation }) => getCannedCycle(operation)?.shape)) return [];
	return ["P", "Q"].map(letter => lastWord(words, letter)?.value).filter(Number.isInteger);
}

// Far more lines than a shape has, so only a loop in one gets here.
const MAX_SHAPE_BLOCKS = 2000;
const LINE_LABEL = /^[\s/]*N\s*(\d+)/i;

// Finds a shape's lines for the cycle in a block: the nearest after it, or before it. Its
// own file only, and in Trace as they ran.
function makeShapeBlockReader(document, executionEntries, macroAliases, options) {
	const count = executionEntries ? executionEntries.length : document.lineCount;
	const codeAt = index => {
		const entry = executionEntries && executionEntries[index];
		return maskCodeLine(entry ? entry.effectiveCodeLine ?? entry.sourceLine : document.lineAt(index).text, options);
	};
	const fileAt = index => executionEntries && executionEntries[index].external?.uri;
	// Where each line number is, by file. Read once, for the first cycle with a shape.
	let labels;
	const placesOf = (number, file) => {
		if (!labels) {
			labels = new Map();
			for (let index = 0; index < count; index++) {
				const label = LINE_LABEL.exec(codeAt(index));
				if (!label) continue;
				const key = `${Number(label[1])} ${fileAt(index) || ""}`;
				if (!labels.has(key)) labels.set(key, []);
				labels.get(key).push(index);
			}
		}
		return labels.get(`${number} ${file || ""}`) || [];
	};
	// The nearest one after `from`, or before it.
	const findLabel = (number, from, isBefore, file) => {
		const places = placesOf(number, file);
		let low = 0, high = places.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (places[middle] > from) high = middle; else low = middle + 1;
		}
		if (!isBefore) return places[low] ?? -1;
		return places[places[low - 1] === from ? low - 2 : low - 1] ?? -1;
	};
	return (entryIndex, macroValues) => (first, last, isFinish) => {
		const file = fileAt(entryIndex);
		// Finishing uses the lines its roughing used, not a later shape with the same numbers.
		let start = findLabel(first, entryIndex, Boolean(isFinish), file);
		if (start < 0) start = findLabel(first, entryIndex, !isFinish, file);
		if (start < 0) return { problem: metaText("{0}, the first line of the shape, isn't in the program.", `N${first}`) };
		const end = first === last ? start : findLabel(last, start, false, file);
		if (end < 0 || end - start >= MAX_SHAPE_BLOCKS) return { problem: metaText("{0}, the last line of the shape, isn't after {1}.", `N${last}`, `N${first}`) };
		const values = new Map(macroValues);
		const blocks = [];
		for (let index = start; index <= end; index++) {
			const code = codeAt(index);
			if (executionEntries) blocks.push({ words: readMotionWords(code, loadEntryMacros(new Map(), executionEntries[index], options), macroAliases, options) });
			else {
				trackMacroAssignments(code, values, macroAliases);
				blocks.push({ words: readMotionWords(code, values, macroAliases, options) });
			}
		}
		return { blocks };
	};
}

const SPINDLE_AND_FEED = ["feed", "feedMode", "spindleMode", "rpm", "cssSurfaceSpeed", "rpmLimit"];

// The shape as moves in X-Z with X a radius, for MetaCannedCycles/lathe/shape.js, or why
// it can't be followed. `movesBoth` is whether its first line names both X and Z.
function readCycleShape(first, last, state, options, readShapeBlocks) {
	const fail = problem => {
		// Without its shape the cycle can't say which lines are only a drawing.
		state.shapeAhead = undefined;
		return { problem };
	};
	if (!readShapeBlocks) return { problem: metaText("The shape isn't read here.") };
	if (![first, last].every(Number.isInteger)) return fail(metaText("P and Q must name the first and last line of the shape."));
	const found = readShapeBlocks(first, last);
	if (found.problem) return fail(found.problem);
	if (state.arcPlane !== "xz") return { problem: metaText("The cycle needs G18, the X-Z plane.") };
	const ghost = cloneWalkValue({ ...state, cannedCycle: undefined, recognisedCycle: undefined, shapeAhead: undefined, shape: undefined, cornerStart: undefined, cornerPlan: undefined });
	const start = toShapePoint(ghost.position, options);
	const moves = [];
	const warnings = new Set();
	let movesBoth;
	for (const [index, { words }] of found.blocks.entries()) {
		const name = lastWord(words, "N") ? `N${lastWord(words, "N").value}` : metaText("line {0} of the shape", index + 1);
		const motionCode = getMotionCode(words, options);
		applyModalState(words, motionCode, ghost, options);
		if (isDwellLine(words, options) || isCoordinateSettingLine(words, options)) continue;
		if (findReferenceMove(words, options) || isNonMotionBlock(words, options) || getCannedCycleCode(words, options) !== undefined) return { problem: metaText("{0} can't be part of a shape.", name) };
		const activeMotionCode = getActiveMotionCode(words, motionCode, ghost, options);
		if (!REPORT_MOTION_CODES.has(activeMotionCode) || !hasMotionAxisWords(words, options, ghost)) continue;
		if (movesBoth === undefined) {
			if (activeMotionCode > 1) return { problem: metaText("The shape must begin with G0 or G1, in {0}.", name) };
			movesBoth = words.some(word => "XU".includes(word.letter)) && words.some(word => "ZW".includes(word.letter));
		}
		planCornerAhead(words, activeMotionCode, ghost, options, index + 1, found.blocks.length, next => found.blocks[next].words);
		const estimate = estimateMotion(words, activeMotionCode, ghost, options);
		for (const part of [estimate, estimate.corner]) {
			if (!part) continue;
			if (!Number.isFinite(part.distance) || part.usedArcFallback) return { problem: part.warnings[0] ? metaText("KAIJU can't work out {0} of the shape. {1}", name, part.warnings[0]) : metaText("KAIJU can't work out {0} of the shape.", name) };
			if (part.distance > 0) moves.push(toShapeMove(part, ghost, options));
		}
		for (const warning of estimate.warnings) if (!/^(Feed|Fixed RPM|CSS|No RPM|Move distance|Rapid rate)/.test(warning)) warnings.add(warning);
	}
	if (moves.length < 2) return { problem: metaText("There is no shape from {0} to {1}.", `N${first}`, `N${last}`) };
	return { start, moves, movesBoth, warnings: [...warnings] };
}

function toShapePoint(point, options) { return { x: options.xAxisMode === "diameter" ? point.x / 2 : point.x, z: point.z }; }

function toShapeMove(estimate, state, options) {
	const { geometry, pathPoints } = estimate;
	const from = toShapePoint(pathPoints[0], options), to = toShapePoint(pathPoints.at(-1), options);
	const move = { motionCode: estimate.motionCode, from, to, modes: Object.fromEntries(SPINDLE_AND_FEED.map(key => [key, state[key]])) };
	if (!geometry || geometry.kind !== "arc") return { ...move, motionCode: Math.min(1, estimate.motionCode) };
	const center = toShapePoint(geometry.center, options), next = toShapePoint(pathPoints[1], options);
	const turn = Math.sign((from.x - center.x) * (next.z - center.z) - (from.z - center.z) * (next.x - center.x));
	return { ...move, center, turn, sweep: Math.abs(geometry.sweepDegrees) * Math.PI / 180 };
}

// In the macro of a cycle with a shape: G70 follows it, G71 roughs it along Z and G72
// along X, all moved by U (as an X word) and W. With I1 (for G71) or I2 (for G72) the tool
// starts above the shape's first point, level with its last one. Undefined for any other block.
function planShapeMoves(words, shape, state, options) {
	const code = words.find(word => word.letter === "G" && (word.value === 70 || word.value === 71 || word.value === 72))?.value;
	if (code === undefined) return undefined;
	const read = letter => lastWord(words, letter)?.value;
	const along = code === 72 || read("I") === 2 ? "x" : "z";
	const shifted = shiftShape(shape, toShapePoint({ x: read("U") ?? 0, z: 0 }, options).x, read("W") ?? 0);
	const moved = read("I") ? startAtShape(shifted, along) : shifted;
	const at = toShapePoint(state.position, options);
	const feed = read("F");
	if (Number.isFinite(feed)) state.feed = feed;
	if (code === 70) {
		const moves = followShape(moved, at);
		return { moves: Number.isFinite(feed) ? moves.map(move => ({ ...move, modes: undefined })) : moves };
	}
	const rough = roughShape(moved, { along, depth: read("D"), escape: read("R") ?? 0,
		follows: read("K") === undefined ? shape.movesBoth : read("K") === 1, skipsHollows: read("K") === 2, escapesAlong: read("J") === 1 });
	if (rough.problem) return rough;
	return { moves: [{ motionCode: 0, from: at, to: moved.start }, ...rough.moves].filter(({ from, to }) => Math.hypot(to.x - from.x, to.z - from.z) > POSITION_TOLERANCE) };
}

function runShapeMove(move, state, options) {
	const scale = options.xAxisMode === "diameter" ? 2 : 1;
	const values = { X: move.to.x * scale, Z: move.to.z, ...(move.center ? { I: move.center.x - move.from.x, K: move.center.z - move.from.z } : {}) };
	const words = Object.entries(values).map(([letter, value]) => ({ letter, value, raw: String(value) }));
	if (move.modes) Object.assign(state, move.modes);
	state.motionCode = move.motionCode;
	state.threading = false;
	return { words, motionCode: move.motionCode, estimate: estimateMotion(words, move.motionCode, state, options) };
}

// Closer than any control's smallest step.
const POSITION_TOLERANCE = 1e-6;
const REFERENCE_RETURN_AXES = Object.freeze({ X: "x", Y: "y", Z: "z" });
const LATHE_INCREMENTAL_AXES = Object.freeze({ U: "x", V: "y", W: "z" });
const LATHE_ROTARY_AXES = Object.freeze({ C: "c", H: "c" });
const REFERENCE_RETURNS = new Set([G_CODE_OPERATIONS.REFERENCE_RETURN, G_CODE_OPERATIONS.REFERENCE_RETURN_OTHER]);
const REFERENCE_MOVES = new Set([...REFERENCE_RETURNS, G_CODE_OPERATIONS.RETURN_FROM_REFERENCE, G_CODE_OPERATIONS.REFERENCE_CHECK]);
const ROTARY_NOT_DRAWN = metaText("KAIJU doesn't draw rotary axes (A, B, C) on a mill yet.");
const REFERENCE_POSITION_NAMES = Object.freeze({ 2: metaText("2nd reference position"), 3: metaText("3rd reference position"), 4: metaText("4th reference position") });

// The block's G27, G28, G29 or G30, if any.
function findReferenceMove(words, options) {
	return resolveGCodeOperations(words, options).find(match => REFERENCE_MOVES.has(match.operation));
}

// Reference moves, all rapids on the block's own axes (FANUC, Mitsubishi):
//   G28  to the intermediate point the axis words give in the current distance
//        mode, then to machine zero (G53 zero).
//   G30  the same, then to the machine's 2nd, 3rd or 4th reference position. One that
//        isn't set leaves the axis lost (see hasLostAxis): no move is made up.
//   G29  to the latest G28/G30 intermediate point, then to the axis words.
//   G27  to the axis words. Whether that's the reference position isn't checked.
// Returns undefined when the block isn't one; otherwise the steps, with the state
// left at their end.
const HAAS_CYCLES = Object.keys(G_CODE_OPERATION_DEFINITIONS).filter(operation => operation.includes(".haas."));

// A mill whose codes include Haas's own cycles.
function isHaasMill(options) {
	return options.machineMode === "mill" && HAAS_CYCLES.some(operation => getPreferredGCodeBinding(operation, options));
}

function isHaasLathe(options) {
	return options.machineMode !== "mill" && HAAS_CYCLES.some(operation => getPreferredGCodeBinding(operation, options));
}

// G28 without an axis: on a Haas mill every axis goes straight home, elsewhere none does.
function homesAllAxes(words, options) {
	return findReferenceMove(words, options)?.operation === G_CODE_OPERATIONS.REFERENCE_RETURN
		&& !words.some(word => "XYZABCUVW".includes(word.letter)) && isHaasMill(options);
}

function expandReferenceReturn(words, state, options) {
	const match = findReferenceMove(words, options);
	if (!match) return undefined;
	const axisFor = options.machineMode === "mill" ? REFERENCE_RETURN_AXES
		: { ...REFERENCE_RETURN_AXES, ...LATHE_INCREMENTAL_AXES, ...(state.polarInterpolation ? {} : LATHE_ROTARY_AXES) };
	const axisWords = words.filter(word => axisFor[word.letter] && Number.isFinite(word.value));
	const homesAll = homesAllAxes(words, options);
	const axes = homesAll ? ["x", "y", "z"] : [...new Set(axisWords.map(word => axisFor[word.letter]))];
	if (!axes.length) return [];
	const steps = [];
	const runStep = (stepWords, phase, distanceMode) => {
		const motionState = { ...state, cannedCycle: undefined, ...(distanceMode ? { distanceMode } : {}) };
		// The rotary axes turn in the last part.
		if (phase === "intermediate" && state.rotaryMove) Object.assign(motionState, { rotaryAngles: state.previousRotaryAngles, rotaryMove: undefined });
		const estimate = estimateMotion(stepWords, 0, motionState, options);
		state.lastTransformWarnings = motionState.lastTransformWarnings;
		state.position = motionState.position;
		state.positionCoordinateSystem = motionState.positionCoordinateSystem;
		state.extendedAxes = motionState.extendedAxes;
		steps.push({ words: stepWords, motionCode: 0, estimate, phase });
	};
	const toWords = values => Object.entries(values).map(([axis, value]) => ({ letter: axis.toUpperCase(), value, raw: String(value) }));
	const code = formatMatchedWord(match);

	if (match.operation === G_CODE_OPERATIONS.REFERENCE_CHECK) {
		runStep(axisWords, "check");
		return steps;
	}
	if (match.operation === G_CODE_OPERATIONS.RETURN_FROM_REFERENCE) {
		const point = Object.fromEntries(axes.filter(axis => Number.isFinite(state.intermediatePoint?.[axis])).map(axis => [axis, state.intermediatePoint[axis]]));
		if (Object.keys(point).length) runStep(toWords(point), "intermediate", "absolute");
		runStep(axisWords, "target");
		if (!state.intermediatePoint) steps.at(-1).estimate.warnings.push(metaText("{0} has no reference return before it, so there is no intermediate point. The control may alarm.", code));
		return steps;
	}

	if (!homesAll) runStep(axisWords, "intermediate");
	// Kept in work coordinates, so a later work offset moves it too.
	state.intermediatePoint = { ...state.intermediatePoint, ...Object.fromEntries(axes.map(axis => [axis, state.position[axis]])) };
	const machineCoordinate = getPreferredGCodeBinding(G_CODE_OPERATIONS.MACHINE_COORDINATE, options);
	const home = readReferencePosition(match, words, options);
	const known = axes.filter(axis => Number.isFinite(home.position[axis]));
	if (machineCoordinate && known.length) {
		runStep([
			{ letter: machineCoordinate.letter || "G", value: machineCoordinate.code, raw: String(machineCoordinate.code) },
			...toWords(Object.fromEntries(known.map(axis => [axis, home.position[axis]])))
		], "home", "absolute");
		steps.at(-1).to = home.name;
	}
	// Without a G53 binding, G28 ends at its intermediate point.
	const lost = match.operation === G_CODE_OPERATIONS.REFERENCE_RETURN ? [] : axes.filter(axis => !machineCoordinate || !known.includes(axis));
	if (lost.length) {
		const start = clonePosition(state.position);
		const linear = lost.filter(axis => axis !== "c");
		const reasons = [];
		if (linear.length) {
			state.position = { ...state.position, ...Object.fromEntries(linear.map(axis => [axis, NaN])) };
			state.positionLostAt = code;
			const named = linear.map(axis => axis.toUpperCase()).join(" and ");
			const missing = home.missing || metaText("This machine's {0} isn't set for {1} (machine page, Offsets tab)", home.name, named);
			reasons.push(linear.length > 1 ? metaText("{0}, so {1} aren't known from here.", missing, named) : metaText("{0}, so {1} isn't known from here.", missing, named));
		}
		// The machine page has no reference position for C, and an unknown C isn't tracked.
		if (lost.includes("c")) reasons.push(metaText("KAIJU doesn't follow C to a reference position: the next C move is drawn from where C was."));
		const frame = state.positionCoordinateSystem;
		const estimate = { ...makeUnavailableEstimate(0, start, clonePosition(state.position)), warnings: reasons };
		steps.push({ words: [], motionCode: 0, estimate: { ...estimate, lost: true, coordinateSystem: frame, startCoordinateSystem: frame, endCoordinateSystem: frame }, phase: "lost", to: home.name });
	}
	return steps;
}

// Where a G28 or G30 ends, in machine coordinates. An axis the machine doesn't
// have set is missing.
function readReferencePosition(match, words, options) {
	if (match.operation === G_CODE_OPERATIONS.REFERENCE_RETURN) return { name: metaText("machine zero"), position: { x: 0, y: 0, z: 0, c: 0 } };
	const pWord = lastWord(words, "P");
	if (pWord && !Number.isFinite(pWord.value)) return { name: metaText("a reference position"), position: {}, missing: metaText("{0} couldn't be resolved", `P${pWord.raw}`) };
	// No P, or another number, is the 2nd.
	const number = pWord && REFERENCE_POSITION_NAMES[pWord.value] ? pWord.value : 2;
	const name = REFERENCE_POSITION_NAMES[number];
	return { name, position: options.referencePositions?.[number] || {} };
}

const REFERENCE_MOVE_TITLES = Object.freeze({ target: metaText("Return from reference"), check: metaText("Reference position check") });

// A reference move's steps as one estimate, or undefined when it names no axis.
function joinReferenceSteps(steps) {
	if (!steps.length) return undefined;
	const estimates = steps.map(step => step.estimate);
	const first = estimates[0], last = estimates.at(-1);
	const sum = read => estimates.reduce((total, estimate) => total + read(estimate), 0);
	// A step without travel is normal here, as in G91 G28 Z0.
	const moving = estimates.filter(estimate => !(estimate.distance <= 0) || estimate.geometry?.kind === "rotary");
	return {
		...last,
		motionWord: first.motionWord,
		start: first.start,
		startCoordinateSystem: first.startCoordinateSystem,
		distance: sum(estimate => estimate.distance),
		timeSeconds: moving.reduce((total, estimate) => total + estimate.timeSeconds, 0),
		geometry: {
			kind: "referenceMove",
			delta: Object.fromEntries(["x", "y", "z"].map(axis => [axis, sum(estimate => estimate.geometry?.delta?.[axis] ?? estimate.end[axis] - estimate.start[axis])]))
		},
		referenceMove: { title: REFERENCE_MOVE_TITLES[steps.at(-1).phase] || metaText("Reference return"), to: steps.at(-1).to },
		warnings: [...new Set(moving.flatMap(estimate => estimate.warnings))]
	};
}

function labelReferenceReturnRow(row, step, words, options) {
	const word = formatMatchedWord(findReferenceMove(words, options));
	row.referenceReturn = step.phase;
	row.instruction = step.phase === "home" || step.phase === "lost" ? `${word} to ${step.to}`
		: step.phase === "intermediate" ? `${word} to intermediate point`
			: step.phase === "check" ? `${word} to the position it checks` : `${word} to its end point`;
	return row;
}

// For filter. A run of steps with an unknown axis is one row, the last.
function isDrawableReferenceStep(step, index, steps) {
	if (step.estimate.lost) return !steps[index + 1]?.estimate.lost;
	if (step.estimate.crossesUnknownFrame) return true;
	// C turns without distance at X0, and a rotary axis can home alone.
	return Number.isFinite(step.estimate.distance) && step.estimate.distance > POSITION_TOLERANCE || step.estimate.geometry?.kind === "rotary" || isTurning(step.estimate.placement);
}

// Words of a cycle or scaling block that a decimal point would change: counts, and values
// some controls read in least increments. Returns their ranges (inclusive ends,
// like comment ranges) so formatting and decimal checks leave them alone.
// Machine-aware through the selected bindings: G73 and G76 are drilling and
// boring on a mill, where R is a plane.
// `activeCycle` is the drilling cycle an earlier line left on (createActiveCycleReader).
function getWholeNumberWordRanges(line, options = {}, activeCycle = undefined) {
	const code = maskCodeLine(line, options);
	if (!activeCycle && !/G/i.test(code) || !/[ADHIJKLPQRV]/i.test(code)) return [];
	const words = parseWords(code);
	const operations = resolveGCodeOperations(words, options).map(match => match.operation);
	if (activeCycle && !endsActiveCycle(words, options) && !operations.some(isHoleCycle) && !isNonMotionBlock(words, options)
		&& (getRuntimeCycle(activeCycle) ? hasActiveCannedCycleOperation(words, { cannedCycle: true }, undefined, options)
			: findRecognisedCycle(words, { recognisedCycle: { operation: activeCycle } }, options))) operations.push(activeCycle);
	// R in G5.1 Q1 R1 is a smoothing level.
	const smoothing = words.some(word => word.letter === "G" && word.value === 5.1);
	return words.filter(word => smoothing && word.letter === "R" || operations.some(operation => isWholeNumberCycleWord(word, operation, words)))
		.map(word => ({ start: word.start, end: word.end - 1 }));
}

// Reads a program's lines in the order they are written. Each call gives the drilling
// cycle that is on before that line, for a line that only gives the next hole.
function createActiveCycleReader(options = {}) {
	let active;
	return line => {
		const before = active;
		if (!/G/i.test(line)) return before;
		const words = parseWords(maskCodeLine(line, options));
		if (endsActiveCycle(words, options)) active = undefined;
		else active = resolveGCodeOperations(words, options).findLast(match => isHoleCycle(match.operation))?.operation ?? active;
		return before;
	};
}

function endsActiveCycle(words, options) {
	return Number.isFinite(getMotionCode(words, options)) || hasGCodeOperation(words, G_CODE_OPERATIONS.CYCLE_CANCEL, options);
}

function isWholeNumberCycleWord(word, operation, words) {
	// A magnification in steps: G51 I1500 is 1.5 times, and I1500. is 1500 times.
	if (operation === G_CODE_OPERATIONS.SCALING_ON) return "IJKP".includes(word.letter);
	const entry = getCannedCycle(operation) || {};
	const { counts, mode, repeats } = entry;
	if (counts && mode !== "lathe") return counts.includes(word.letter);
	if (counts) {
		// G73 U14. W14. R3 is a number of passes, and in G76 P011060 Q100 R200 the finishing
		// allowance is in steps, also written R0.2: the card of each line says which.
		const line = isFirstLine(entry, words) ? entry.firstLine : entry;
		if (line.counts.includes(word.letter) || word.letter !== "K" && repeats?.includes(word.letter)) return true;
		if (line.smallestStep.includes(word.letter)) return /^[-+]?\s*\d+$/.test(word.raw);
		if (repeats && !repeats.includes("K") && word.letter === "K") return false;
	}
	const has = letters => words.some(other => letters.includes(other.letter));
	switch (operation) {
		// In a one-line G76, A is the thread angle.
		case "cycle.lathe.fanuc.threadingTwoBlock":
			return word.letter === "A";
		// J is how many times faster Haas retracts a tap.
		case "cycle.mill.fanuc.tapping":
		case "cycle.mill.fanuc.leftTapping":
			return word.letter === "K" || word.letter === "J";
		default:
			// K repeats a drilling cycle. On a Haas lathe, K with I and J is the smallest peck.
			return word.letter === "K" && isHoleCycle(operation) && (mode !== "lathe" && Boolean(getRuntimeCycle(operation)) || !has("IJ"));
	}
}

// Whether a cycle makes a hole at each position.
function isHoleCycle(operation) {
	const entry = getRuntimeCycle(operation);
	return Boolean(entry) && entry.runs !== "once" && entry.runs !== "pass" || Boolean(getCannedCycle(operation)?.modal);
}

// Only catalog entries with a behaviour script run as cycles; recognised-only
// entries (lathe G70-G76, Haas G150) are bindable but never expanded.
function getRuntimeCycle(operation) {
	const entry = getCannedCycle(operation);
	return entry && entry.createState ? entry : undefined;
}

// Blocks whose words are never a move: frame shifts (G52/G92), transforms,
// subprogram/macro calls and recognised-only cycles.
function isNonMotionBlock(words, options) {
	return resolveGCodeOperations(words, options).some(match => G_CODE_OPERATION_DEFINITIONS[match.operation]?.nonMotion);
}

// A bound operation KAIJU recognises but doesn't simulate yet. Returns
// { match, definition } for the first one, if any. With the state, also the cycle an
// earlier block left on when this one only gives a position.
function getNotSimulatedOperation(words, options, state) {
	for (const match of resolveGCodeOperations(words, options)) {
		const definition = G_CODE_OPERATION_DEFINITIONS[match.operation];
		// A G90 without a position only turns the cycle on.
		if (definition.modalCycle && !hasCyclePosition(words)) continue;
		if (definition.transform && options.machineMode === "mill") continue;
		if (definition && (definition.notSimulated || definition.transform)) return { match, definition };
	}
	const match = findRecognisedCycle(words, state, options);
	return match && { match, definition: G_CODE_OPERATION_DEFINITIONS[match.operation] };
}

// A cycle that runs once and leaves the tool somewhere KAIJU can't tell (Haas G150).
function applyUnknownEnd(words, state, options) {
	const match = resolveGCodeOperations(words, options).find(({ operation }) => G_CODE_OPERATION_DEFINITIONS[operation].leaves);
	if (!match) return false;
	const axes = new Set([...G_CODE_OPERATION_DEFINITIONS[match.operation].leaves, ...words.map(word => AXIS_BY_LETTER[word.letter]).filter(Boolean)]);
	state.position = { ...state.position };
	for (const axis of axes) {
		state.position[axis] = NaN;
		setAxisFrame(state, axis, UNKNOWN_FRAME);
	}
	state.positionLostAt = formatMatchedWord(match);
	return true;
}

// ---- Drilling cycles that are only recognised --------------------------------
// They stay on. Their blocks aren't moves, and the tool ends where the control leaves it.

const CYCLE_POSITION_LETTERS = new Set(["X", "Y", "Z", "C", "U", "V", "W", "H"]);

function hasCyclePosition(words) {
	return words.some(word => CYCLE_POSITION_LETTERS.has(word.letter));
}

function getModalCycleKind(match) {
	return match && G_CODE_OPERATION_DEFINITIONS[match.operation].modalCycle;
}

// A motion code or G80 ends one.
function updateRecognisedCycle(matches, motionCode, state) {
	const match = matches.findLast(getModalCycleKind);
	if (!match && !state.recognisedCycle) return;
	if (Number.isFinite(motionCode)) state.recognisedCycle = undefined;
	else if (match) {
		state.recognisedCycle = match;
		state.cannedCycle = undefined;
	}
	else if (matches.some(({ operation }) => operation === G_CODE_OPERATIONS.CYCLE_CANCEL)) state.recognisedCycle = undefined;
}

// The cycle a block runs: its own, or the one still on when the block only gives a position.
function findRecognisedCycle(words, state, options) {
	const cycle = state && state.recognisedCycle;
	if (!cycle || !hasCyclePosition(words)) return undefined;
	if (hasGCodeOperation(words, cycle.operation, options)) return cycle;
	return isDwellLine(words, options) || isCoordinateSettingLine(words, options) || isPolarInterpolationControlLine(words, options)
		|| isNonMotionBlock(words, options) || findReferenceMove(words, options)
		|| hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options) ? undefined : cycle;
}

// Whether the block ran one: to its hole and back out along Z.
function applyRecognisedCyclePosition(words, state, options) {
	const cycle = findRecognisedCycle(words, state, options);
	if (!cycle) return false;
	options = withCylinderAxes(options, state);
	const drills = { axis: "z", letters: "ZW" };
	const site = words.filter(word => CYCLE_POSITION_LETTERS.has(word.letter) && !drills.letters.includes(word.letter));
	moveOverHole(site, words, drills, formatMatchedWord(cycle), state, options);
	return true;
}

// To the place of a lathe's hole and back out, for a cycle whose moves aren't known.
function moveOverHole(site, words, drills, name, state, options) {
	const { coordinateSystem } = state;
	rebaseVisionPositionForCoordinateSystem(state, coordinateSystem, options);
	const start = state.position;
	const end = makeProgrammedEnd(start, site, state.distanceMode, options, state.polarInterpolation);
	const lastSite = state.cycleSites?.at(-1);
	const repeats = lastSite ? undefined : lastWord(words, "K") || lastWord(words, "L");
	if (lastSite) Object.assign(end, lastSite);
	const steps = new Set(site.filter(word => "UVWH".includes(word.letter) || state.distanceMode === "incremental").map(word => LATHE_CYCLE_AXES[word.letter]));
	for (const axis of steps) {
		// Each repeat takes the step again.
		const count = repeats ? getRepeats(repeats) : 1;
		if (count !== 1) end[axis] = Number.isInteger(count) && count > 0 ? (start[axis] ?? 0) + (end[axis] - (start[axis] ?? 0)) * count : NaN;
	}
	for (const word of site) {
		if (!Number.isFinite(word.value)) end[LATHE_CYCLE_AXES[word.letter]] = NaN;
		if (AXIS_BY_LETTER[word.letter]) setAxisFrame(state, AXIS_BY_LETTER[word.letter], Number.isFinite(word.value) ? coordinateSystem : UNKNOWN_FRAME);
	}
	// Left at R instead, on a control that has that return.
	if (state.cannedCycleRetractMode === "r") end[drills.axis] = NaN;
	if (Object.keys(end).some(axis => Number.isNaN(end[axis]) && !Number.isNaN(start[axis]))) state.positionLostAt = name;
	state.position = normalizeRotaryPosition(end, options, state.polarInterpolation);
}

const LATHE_CYCLE_AXES = Object.freeze({ X: "x", U: "x", Y: "y", V: "y", Z: "z", W: "z", C: "c", H: "c" });

function formatMatchedWord(match) {
	const code = match.word && (match.word.raw ?? match.word.value);
	return `${(match.word && match.word.letter) || "G"}${code ?? match.code}`;
}

const TRANSFORM_LABELS = Object.freeze({
	rotation: word => metaText("Coordinate rotation ({0})", word),
	tiltedPlane: word => metaText("Tilted working plane ({0})", word),
	scaling: word => metaText("Scaling ({0})", word),
	mirror: word => metaText("Mirror image ({0})", word),
	polarCoordinates: word => metaText("Polar coordinates ({0})", word)
});

// KAIJU draws the programmed path; the control offsets the tool by its radius.
function describeCutterCompensation(state, options) {
	if (!state.cutterCompensation) return undefined;
	return options.machineMode === "mill"
		? metaText("{0} cutter compensation is on: the programmed path is drawn, not the tool centre.", state.cutterCompensation)
		: metaText("{0} nose radius compensation is on: the programmed path is drawn, not the tool nose centre.", state.cutterCompensation);
}

function findUnknownCodes(words, options) {
	return words.filter(word => word.letter === "G" && Number.isFinite(word.value) && !isGCodeBound(word.value, options)).map(word => `G${word.raw}`);
}

// A code the machine's tables don't have: its words are still read as the move that is on.
function describeUnknownCode(words, options) {
	const codes = findUnknownCodes(words, options);
	if (!codes.length) return undefined;
	return codes.length === 1 ? metaText("KAIJU doesn't know {0} on this machine, so what it does isn't drawn. The rest of the block is drawn as a plain move.", codes[0])
		: metaText("KAIJU doesn't know {0} on this machine, so what they do isn't drawn. The rest of the block is drawn as a plain move.", codes.join(" and "));
}

// ---- What a block says that KAIJU can't read or doesn't follow -----------------
// Every report of the block carries these notes: on its first move or marker, or on a
// row of their own where it has none.

const LETTER_O_VALUE = /(?<![A-Z_#])([XYZUVWABCIJKRFSGMHQ])\s*[-+]?\s*((?=[\d.]*O)[\dO.]+)/gi;

// Numbers typed with the letter O for a zero (Z-2O., GO1), as { text, start, end }.
// `codeLine` has its comments masked.
function findLetterOs(codeLine) {
	if (!/O/i.test(codeLine) || isTextBlock(codeLine)) return [];
	// Not in names and functions: #CO2, [#1XOR#2], SETVN[CO2].
	const text = maskBrackets(codeLine).replace(/#\s*[A-Z_]\w*/gi, blank);
	return [...text.matchAll(LETTER_O_VALUE)].filter(({ 0: word, 1: letter, 2: value, index }) => {
		if (/^[GM]$/i.test(letter)) return /^O\d+\.?\d*$|^\d+O$/i.test(value);
		// Without a digit only an axis counts (XO.), not XOR or the word "so".
		return /\d/.test(value) || /[XYZUVWABC]/i.test(letter) && !/[A-Z]/i.test(text[index + word.length] || "");
	}).map(match => ({ text: match[0], start: match.index, end: match.index + match[0].length }));
}

// Text a block prints or shows isn't code.
function isTextBlock(codeLine) {
	return /PRNT|"/i.test(codeLine);
}

function blank(text) {
	return " ".repeat(text.length);
}

// Closed brackets, from the inside out, so an unclosed one is what's left.
function maskBrackets(text) {
	for (let before; before !== text;) {
		before = text;
		text = text.replace(/\[[^[\]]*\]/g, blank);
	}
	return text;
}

function describeUnreadText(codeLine) {
	if (!/[\u0080-\uFFFF]|[[O]/i.test(codeLine) || isTextBlock(codeLine)) return [];
	const notes = findLetterOs(codeLine).map(({ text }) => metaText("\"{0}\" has the letter O where a zero belongs, so KAIJU doesn't read the number as you meant it. This line can be drawn and timed wrong.", text));
	const open = /(?<![A-Z_#])[A-Z]\s*[-+]?\s*#?\[/i.exec(maskBrackets(codeLine));
	if (open) notes.push(metaText("The bracket after \"{0}\" isn't closed, so KAIJU can't read that value. This line can be drawn and timed wrong.", open[0].slice(0, -1).trim()));
	const foreign = codeLine.match(/\S*(?!\s)[\u0080-\uFFFF]\S*/g);
	if (foreign) notes.push(metaText("KAIJU can't read \"{0}\": it has characters that aren't plain letters, numbers or signs. This line can be drawn and timed wrong.", foreign.join(" ")));
	return notes;
}

// A lathe's B axis, and A where the move itself doesn't say so (describeLatheShapeWords).
function describeLatheRotaryWords(words, motionCode, state, options) {
	if (options.machineMode === "mill" || state.cannedCycle || isDwellLine(words, options) || isCoordinateSettingLine(words, options) || isNonMotionBlock(words, options)) return [];
	// An argument of another code: M19 B90., or a G-code KAIJU doesn't know.
	const isMove = motionCode !== undefined || findReferenceMove(words, options);
	if (!isMove && (!REPORT_MOTION_CODES.has(state.motionCode) || words.some(({ letter }) => "GMST".includes(letter)))) return [];
	if (findUnknownCodes(words, options).length || getCannedCycleCode(words, options) !== undefined) return [];
	const isShapeAngle = getActiveMotionCode(words, motionCode, state, options) === 1 && hasMotionAxisWords(words, options, state);
	return words.filter(({ letter }) => letter === "B" || letter === "A" && !isShapeAngle)
		.map(({ letter, raw }) => ({ word: letter + raw, note: metaText("{0} isn't followed: KAIJU doesn't draw or time {1} axis moves on a lathe.", letter + raw, letter) }));
}

// { notes, names }: what to say, and the words a row of their own is named after, if not the block.
function describeBlock(codeLine, words, motionCode, state, options) {
	const unread = describeUnreadText(codeLine);
	const rotary = state.shape ? [] : describeLatheRotaryWords(words, motionCode, state, options);
	return { notes: [...unread, ...rotary.map(({ note }) => note)], names: rotary.map(({ word }) => word) };
}

// Puts a block's notes on its first row, from `firstRow` on. Where it has none,
// `makeRow(notes, name)` gives one, which also says when an unknown code may have cut something.
function addBlockNotes(rows, firstRow, { notes, names }, words, state, options, makeRow) {
	// From the block's own first row: looking from the top would take longer for every line.
	let index = firstRow;
	while (index < rows.length && !(rows[index].type === "motion" || rows[index].type === "cycle" || rows[index].notSimulated)) index++;
	if (index < rows.length) {
		if (notes.length) rows[index].warnings = [...rows[index].warnings, ...notes];
		return;
	}
	// A setting (G64, G43 H1) moves nothing. A size with it means it cuts something (G12 I10.).
	const codes = !state.shape && words.some(({ letter }) => "IJKRDQ".includes(letter)) ? findUnknownCodes(words, options) : [];
	const all = codes.length ? [...notes, metaText("KAIJU doesn't know {0} on this machine, so what it does isn't drawn or timed.", codes.join(", "))] : notes;
	if (all.length) rows.push(makeRow(all, [...codes, ...names].join(" ")));
}

function describeUnitSwitch(state, options) {
	const { positionUnits, programUnits } = state;
	if (!positionUnits || positionUnits === programUnits) return undefined;
	const name = units => units === "inch" ? metaText("inches ({0})", getGCodeWordForOperation(G_CODE_OPERATIONS.UNITS_INCH, options)) : `mm (${getGCodeWordForOperation(G_CODE_OPERATIONS.UNITS_METRIC, options)})`;
	return metaText("The program changes from {0} to {1}. KAIJU doesn't convert the positions and offsets from before, so moves from here on can be drawn and timed wrong.", name(positionUnits), name(programUnits));
}

function describeActiveTransforms(state, options = {}) {
	if (options.machineMode === "mill") {
		const refused = Object.values(state.refusedTransforms || {});
		if (!refused.length) return undefined;
		return refused.length === 1 ? metaText("{0} isn't applied: this move is drawn without it.", refused[0]) : metaText("{0} aren't applied: this move is drawn without them.", refused.join(" and "));
	}
	const active = Object.entries(state.activeTransforms || {});
	if (!active.length) return undefined;
	const names = active.map(([kind, word]) => TRANSFORM_LABELS[kind] ? TRANSFORM_LABELS[kind](word) : `${kind} (${word})`).join(", ");
	return active.length === 1 ? metaText("{0} is on, but KAIJU doesn't apply it yet: this move is drawn as programmed, without the transform.", names)
		: metaText("{0} are on, but KAIJU doesn't apply them yet: this move is drawn as programmed, without the transform.", names);
}

// For editor diagnostics: why this block isn't simulated, or undefined.
function describeNotSimulatedBlock(codeLine, options) {
	const secondBlock = describeSecondBlock(codeLine, options);
	if (!/[GgMm]/.test(codeLine)) return secondBlock;
	const words = parseWords(codeLine);
	const command = getMachineCommandWords(words, options)[0];
	if (command) return { message: describeMachineCommand(formatMatchedWord({ word: command }), getCommandLabel(`${command.letter}${command.value}`, options).name), word: command, kind: "machineCommand" };
	const found = getNotSimulatedOperation(words, options);
	if (found) return { message: describeNotSimulated(found), word: found.match.word, operation: found.match.operation, kind: found.definition.notSimulated || "transform" };
	return secondBlock;
}

// Where ";" ends a block (FANUC, the default), words after it on the same line
// are a second block. KAIJU reads one block per line, so it says so.
function describeSecondBlock(codeLine, options = {}) {
	if (options.semicolonMode === "comment") return undefined;
	const index = findBlockSemicolon(codeLine);
	if (index === -1) return undefined;
	const rest = maskProtectedRanges(codeLine).slice(index + 1);
	const firstCode = rest.search(/[A-Za-z#\/]/);
	if (firstCode === -1) return undefined;
	const start = index + 1 + firstCode;
	return {
		message: metaText("Text after \";\" is a second block on this machine. KAIJU reads one block per line, so it's treated as part of this block. Put it on its own line."),
		word: { start, end: codeLine.trimEnd().length },
		kind: "secondBlock"
	};
}

// FANUC/Haas-style ",R" corner rounding and ",C" chamfer between two moves.
function isCornerWord(word) {
	return word.letter === ",R" || word.letter === ",C";
}

// "M80 (Open door)", or "M80" for a code with no name.
function formatMachineCommand(command) {
	return command.name ? `${command.code} (${command.name})` : command.code;
}

function describeMachineCommand(code, name) {
	return metaText("{0} {1}: recognised, but not simulated. KAIJU draws no motion for it and does not estimate its time.", code, name || metaText("Machine command"));
}

// The turret position the machine's settings give after this command.
function describeSetPosition(words, command, options) {
	const word = words.find(item => item.setPosition);
	if (!word || command.code !== options.positionAfterCode.code) return [];
	const { machine, shift, unresolved } = word.setPosition;
	const list = (values, sign) => Object.entries(values).map(([axis, value]) => `${axis.toUpperCase()} ${sign && value > 0 ? "+" : ""}${value}`).join(", ");
	return [
		...(Object.keys(machine).length ? [metaText("The next move starts from machine {0}, as set on the machine page.", list(machine))] : []),
		...(Object.keys(shift).length ? [metaText("The next move starts shifted by {0}, as set on the machine page.", list(shift, true))] : []),
		...unresolved.map(axis => metaText("The {0} position after it couldn't be resolved, so that axis stays where it was.", axis))
	];
}

// A listed G-code takes the whole block, so a motion code on it does nothing.
// Returns the motion word and the command word, or undefined.
function findMachineCommandMotion(codeLine, options) {
	const words = parseWords(codeLine);
	const command = getMachineCommandWords(words, options).find(word => word.letter === "G");
	const word = command && words.find(item => Number.isFinite(getMotionCode([item], options)));
	return word ? { command: `G${command.raw}`, motion: `G${word.raw}`, word } : undefined;
}

function describeNotSimulated(found, executionEntry) {
	const { match, definition } = found;
	const word = formatMatchedWord(match);
	if (definition.notSimulated === "call" && executionEntry?.call?.kind === "skipped") return `${word} ${definition.label}: ${executionEntry.call.message}`;
	if (definition.missingReason) return `${word}: ${definition.missingReason}`;
	if (definition.notSimulated === "cycle") return metaText("{0} {1}: recognised, but KAIJU doesn't simulate this cycle yet. Its passes aren't drawn and its time is unknown.", word, definition.label);
	if (definition.notSimulated === "call") return metaText("{0} {1}: followed in Trace mode. As written, the called program's moves aren't drawn or timed here.", word, definition.label);
	if (definition.transform) return metaText("{0} {1}: recognised, but not applied yet. Moves while it's on are drawn as programmed.", word, definition.label);
	return metaText("{0} {1}: recognised, but KAIJU doesn't apply it yet. Later moves are drawn in the unshifted frame.", word, definition.label);
}

function getCannedCycleCode(words, options) {
	return resolveGCodeOperations(words, options).filter(match => getRuntimeCycle(match.operation)).at(-1)?.code;
}

const FRAME_SHIFTS = new Set([G_CODE_OPERATIONS.LOCAL_COORDINATE_SHIFT, G_CODE_OPERATIONS.POSITION_SET]);

// Whether the block drills: its own cycle code, or a position under an active cycle. A
// machine position isn't a hole's.
function hasActiveCannedCycleOperation(words, state, cycleCode, options) {
	if (!state.cannedCycle || isCoordinateSettingLine(words, options) || isDwellLine(words, options) || hasGCodeOperation(words, G_CODE_OPERATIONS.CYCLE_CANCEL, options)) {
		return false;
	}
	if (resolveGCodeOperations(words, options).some(({ operation }) => FRAME_SHIFTS.has(operation) || G_CODE_OPERATION_DEFINITIONS[operation].transform
		|| G_CODE_OPERATION_DEFINITIONS[operation].notSimulated === "cycle")) return false;

	return Number.isFinite(cycleCode) || hasCycleSiteAxisWords(words, options) && !hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options);
}

// Indexing a mill's rotary axis (A90.) drills another hole at the same X and Y.
function hasCycleSiteAxisWords(words, options) {
	const letters = options.machineMode === "mill" ? "XYZRUVWABC" : "XYZRUVWCH";
	return words.some(word => letters.includes(word.letter));
}

// ---- Rotary axes on a mill ---------------------------------------------------
// Drawn where the machine page has the axis; otherwise the block says it isn't. Most posts repeat A
// in every block: only a change counts, or an angle that isn't known. `state.rotaryMove`
// is the block's own: its words, and how far they turn (NaN where that isn't known).
// `orientation` is a G53.1's turn, already made.
function noteRotaryMove(words, motionCode, state, options, orientation) {
	state.rotaryMove = undefined;
	state.previousRotaryAngles = { ...(orientation ? orientation.from : state.rotaryAngles) };
	if (orientation) {
		const letters = Object.keys(state.rotaryAngles).filter(letter => (state.previousRotaryAngles[letter] ?? 0) !== state.rotaryAngles[letter]);
		const turned = Object.fromEntries(letters.map(letter => [letter, state.rotaryAngles[letter] - (state.previousRotaryAngles[letter] ?? 0)]));
		if (letters.length) state.rotaryMove = { text: orientation.word, turned, degrees: Math.hypot(...Object.values(turned)), isRapid: true, keepsTip: orientation.keepsTip, word: orientation.word };
		return;
	}
	if (state.rotaryAngles && homesAllAxes(words, options)) state.rotaryAngles = undefined;
	const rotary = words.filter(word => word.letter.length === 1 && "ABC".includes(word.letter));
	if (!rotary.length || isDwellLine(words, options) || isCoordinateSettingLine(words, options) || isNonMotionBlock(words, options)) return;
	const reference = findReferenceMove(words, options);
	if (!reference && !state.cannedCycle && !REPORT_MOTION_CODES.has(getActiveMotionCode(words, motionCode, state, options))) return;
	const inMachine = reference || hasGCodeOperation(words, G_CODE_OPERATIONS.MACHINE_COORDINATE, options);
	const isHome = reference?.operation === G_CODE_OPERATIONS.REFERENCE_RETURN;
	const angles = { ...state.rotaryAngles };
	const kinematics = getKinematics(options);
	const turns = [];
	for (const word of rotary) {
		const before = angles[word.letter];
		const step = state.distanceMode === "incremental" && !inMachine;
		// KAIJU has no work offsets for A, B and C. On a machine whose axes it knows, it takes
		// a machine angle as the program's own.
		const after = inMachine && kinematics && Number.isFinite(word.value) ? isHome ? 0 : word.value
			: inMachine || !Number.isFinite(word.value) ? undefined : step ? before === undefined ? undefined : before + word.value : word.value;
		angles[word.letter] = after;
		if (kinematics && Number.isFinite(after)) {
			const joint = kinematics.jointByIndex(ROTARY_LETTERS.indexOf(word.letter));
			if (joint && ((Number.isFinite(joint.min) && after < joint.min - 1e-9) || (Number.isFinite(joint.max) && after > joint.max + 1e-9))) {
				state.lastTransformWarnings.push(metaText("{0} angle {1} is beyond the axis travel limits.", word.letter, after));
			}
		}
		if (step ? word.value === 0 : after !== undefined && after === before) continue;
		// A#100 as the angle it is this time.
		const text = `${word.letter}${!Number.isFinite(word.value) || /^[-+\d.]+$/.test(word.raw) ? word.raw : formatCodeNumber(word.value)}`;
		turns.push({ letter: word.letter, text, degrees: inMachine && !(kinematics && Number.isFinite(after)) ? NaN : step ? word.value : after - (before ?? (kinematics ? 0 : NaN)) });
	}
	const turn = () => { state.rotaryAngles = angles; };
	if (reference || !state.tiltedPlane && !state.tcp) turn();
	else {
		// Read in the block's own frame before anything turns. G43.4 then holds the tip where it is
		// on the part, and without it the slides stay.
		rebaseVisionPositionForCoordinateSystem(state, inMachine ? "G53" : state.coordinateSystem, options);
		if (state.tcp) turn();
		else keepSlides(state, options, turns.map(({ text }) => text).join(" "), turn);
	}
	if (turns.length) state.rotaryMove = { text: turns.map(turn => turn.text).join(" "), turned: Object.fromEntries(turns.map(turn => [turn.letter, turn.degrees])), degrees: Math.hypot(...turns.map(turn => turn.degrees)) };
}

// Whether Vision shows how a block's rotary axes turn.
function isRotaryDrawn(state, options) {
	const kinematics = getKinematics(options);
	return Boolean(kinematics) && Object.keys(state.rotaryMove.turned).every(letter => kinematics.hasIndex(ROTARY_LETTERS.indexOf(letter)));
}

// How long the block's rotary axes take at their rapid rates (machine page): undefined where
// none turns, NaN where a rate or an angle isn't known.
function getRotaryRapidSeconds(state, options) {
	if (!state.rotaryMove) return undefined;
	const kinematics = getKinematics(options);
	return Math.max(...Object.entries(state.rotaryMove.turned).map(([letter, degrees]) => {
		const rate = kinematics?.jointByIndex(ROTARY_LETTERS.indexOf(letter))?.rapidRate;
		return rate > 0 ? Math.abs(degrees) / rate * 60 : NaN;
	}));
}

// A block that only turns the machine: the tool's path around the part, with the slides
// still. Undefined where nothing is drawn, as with the tip held still (G43.4, G53.6).
function estimateRotaryMove(state, options, activeMotionCode) {
	const move = state.rotaryMove;
	const kinematics = getKinematics(options);
	if (!move || !kinematics || move.keepsTip || state.tcp && !move.isRapid || !toPointArray(state.position).every(Number.isFinite)) return undefined;
	const frame = state.positionCoordinateSystem || state.coordinateSystem;
	const slides = toSlides(toPointArray(state.position), frame, getPlacementMode(state, options), options);
	// The slides' own frame, unless the program's coordinates are the slides already.
	const pathFrame = state.tiltedPlane ? "G53" : frame;
	const placement = getPlacement(state, options, pathFrame, state.previousRotaryAngles);
	if (!slides || !isTurning(placement)) return undefined;
	const motionCode = move.isRapid || activeMotionCode !== 1 ? 0 : 1;
	const [x, y, z] = pathFrame === "G53" ? slides : toPointArray(state.position);
	const start = { x, y, z };
	const { timeSeconds, isStopped } = timeRotaryMove(state, options, motionCode);
	return {
		motionCode, motionWord: move.word || getMotionWord(motionCode, options),
		coordinateSystem: frame, startCoordinateSystem: frame, endCoordinateSystem: frame, pathCoordinateSystem: pathFrame, machineCoordinate: false,
		start: clonePosition(state.position), end: clonePosition(state.position), distance: 0, timeSeconds,
		pathPoints: samplePlacedPath([start, { ...start }], placement), placement, ...getToolAxes(placement, state),
		warnings: [...(isStopped ? [REVOLUTION_FEED_STOPPED] : []), ...state.lastTransformWarnings, ...describePlacement(placement, state, pathFrame === "G53")]
	};
}

// { timeSeconds, length, timing } of a block's rotary words: `length` is what they add to a
// feed move, and `timing` is there when that alone gives the time.
function timeRotaryMove(state, options, motionCode) {
	const isFeedMove = motionCode === 1 && !state.threading && !state.cannedCycle && !state.rotaryMove.isRapid;
	const inverseTime = state.feedMode === "inverseTime" && motionCode !== 0 && !state.cannedCycle && !state.rotaryMove.isRapid;
	const length = isFeedMove && !inverseTime ? getMillRotaryFeed(state, options) : NaN;
	const timing = Number.isFinite(length) ? estimateLinearPathTime({ points: [state.position, state.position] }, state, options, length) : undefined;
	const rapidSeconds = isFeedMove || inverseTime || motionCode === 2 || motionCode === 3 ? NaN : getRotaryRapidSeconds(state, options);
	const isStopped = Boolean(timing) && isRevolutionFeedStopped(state, state, options);
	const timeSeconds = inverseTime ? state.feed > 0 ? 60 / state.feed : NaN : isStopped ? NaN : timing ? timing.timeSeconds : rapidSeconds;
	return { timeSeconds, length, timing, isFeedMove, inverseTime, isStopped, rapidSeconds };
}

// How much of its F length a mill block's rotary words are: undefined where nothing turns,
// NaN where KAIJU can't tell. The radius the part turns at isn't known.
function getMillRotaryFeed(state, options) {
	if (!state.rotaryMove || state.cannedCycle) return undefined;
	return options.rotaryFeedRule === "physical" ? NaN : state.rotaryMove.degrees * getRotaryUnitsPerDegree(options);
}

// The row for one, or undefined where the block's own row has the whole time: on a feed
// move KAIJU can time, and in inverse time, where F says how long the block takes.
function makeRotaryRow(lineNumber, words, motionCode, state, options, toolRange) {
	const { timeSeconds, length, timing, isFeedMove, inverseTime, isStopped, rapidSeconds } = timeRotaryMove(state, options, findReferenceMove(words, options) || state.rotaryMove.isRapid ? 0 : motionCode);
	const isAlone = !hasMotionAxisWords(words, options, state) || Boolean(state.cannedCycle);
	if ((inverseTime || Number.isFinite(length) || Number.isFinite(rapidSeconds)) && !isAlone) return undefined;
	const isDrawn = isAlone && Boolean(estimateRotaryMove(state, options, motionCode));
	return {
		type: timing || isDrawn ? "motion" : "other", lineNumber: lineNumber + 1, instruction: `${state.rotaryMove.text} rotary move`, rapid: isDrawn && !timing && !inverseTime,
		start: "", end: "", distance: NaN, timeSeconds, feed: timing ? state.feed : NaN, feedMode: timing ? state.feedMode : "",
		feedModeWord: timing ? getFeedModeWord(state.feedMode, options) : "", spindle: "", rpmUsed: "",
		toolColor: getToolColor(toolRange),
		warnings: [...(Number.isNaN(timeSeconds) ? [describeRotaryTime()] : []), ...(isRotaryDrawn(state, options) ? [] : [ROTARY_NOT_DRAWN])]
	};

	function describeRotaryTime() {
		if (isStopped) return REVOLUTION_FEED_STOPPED;
		if ((inverseTime || timing) && !(state.feed > 0)) return inverseTime ? metaText("Feed is unknown or zero: {0} needs an F in each block.", getFeedModeWord(state.feedMode, options)) : metaText("Feed is unknown or zero.");
		if (timing) return length === 0 ? metaText("Linear-only rotary feed needs linear travel to estimate time.") : metaText("Fixed RPM is unknown or zero.");
		if (isFeedMove) return Number.isNaN(state.rotaryMove.degrees) ? metaText("Its time isn't known, because the angle it starts or ends at isn't.")
			: metaText("Its time isn't known: on this machine F is the speed at the part's surface, and KAIJU doesn't know the radius it turns at. On the machine page, set Rotary feed interpretation to Scaled degrees.");
		return motionCode === 2 || motionCode === 3 ? metaText("KAIJU doesn't time an arc that turns a rotary axis as well.") : metaText("Its time isn't known: KAIJU doesn't know how fast this machine turns it.");
	}
}

function hasMotionAxisWords(words, options, state) {
	if (isCoordinateSettingLine(words, options) || isPolarInterpolationControlLine(words, options)) return false;
	if (isNonMotionBlock(words, options) || findRecognisedCycle(words, state, options)) return false;
	const letters = ["X", "Y", "Z", "U", "V", "W", ...(options.machineMode !== "mill" || state && state.polarInterpolation ? ["C", "H"] : [])];
	if (words.some(word => letters.includes(word.letter))) return true;

	// A centre-defined full circle has no endpoint axis word. Treat it as
	// motion so the shared arc builder can sample forms such as G3 I-6.
	const motionCode = getMotionCode(words, options);
	return (motionCode === 2 || motionCode === 3)
		&& words.some(word => ["I", "J", "K", "R"].includes(word.letter))
		|| isModalCircle(words, state, options);
}

// The kinds of G-code that can stand beside a repeated circle. I, J and K belong to
// any other G-code in the block, known here or not (G13 I5.).
const MODAL_CIRCLE_GROUPS = new Set(["plane", "distanceMode", "arcCenterMode", "feedMode", "units", "pathControl", "coordinateSystem"]);

// I-10. J0 on its own under G2 or G3: the circle again.
function isModalCircle(words, state, options) {
	if (!state || state.cannedCycle || (state.motionCode !== 2 && state.motionCode !== 3)) return false;
	const plane = getArcPlaneAxes(state.arcPlane);
	if (!getArcOffsetWord(words, plane.primaryAxis) && !getArcOffsetWord(words, plane.secondaryAxis)) return false;
	const matches = resolveGCodeOperations(words, options);
	return words.every(word => word.letter !== "G"
		|| matches.some(match => match.word === word && MODAL_CIRCLE_GROUPS.has(G_CODE_OPERATION_DEFINITIONS[match.operation].statusGroup)));
}

// Whether a block commands a move of any axis, for a modal macro call (G66).
function isMoveBlock(codeLine, options, macroValues, macroAliases) {
	const words = readMotionWords(codeLine, macroValues, macroAliases, options);
	if (!words.length || isDwellLine(words, options) || isCoordinateSettingLine(words, options) || isPolarInterpolationControlLine(words, options) || isNonMotionBlock(words, options)) return false;
	return hasMotionAxisWords(words, options) || words.some(word => "ABC".includes(word.letter));
}

function hasMCode(words, targetCode) {
	return words.some(word => word.letter === "M" && Number.isFinite(word.value) && Math.trunc(word.value) === targetCode);
}

function isProgramStopLine(words) {
	return [0, 1, 2, 30].some(code => hasMCode(words, code));
}

function isProgramEndLine(words) {
	return hasMCode(words, 30) || hasMCode(words, 2);
}

function isOptionalStopLine(words) {
	return hasMCode(words, 0) || hasMCode(words, 1);
}

// The block's cutter, nose radius or tool length compensation, a cancel first.
function findCompensation(words, options) {
	const found = resolveGCodeOperations(words, options)
		.map(match => ({ match, change: getCompensationChange(match) }))
		.filter(({ change }) => change);
	return found.find(({ change }) => change === "off") || found[0];
}

function getCompensationChange({ operation }) {
	const { compensation, toolLength } = G_CODE_OPERATION_DEFINITIONS[operation];
	return compensation || toolLength;
}

function isSpeedChangeLine(words) {
	return hasWord(words, "S");
}

function hasWord(words, letter) {
	return words.some(word => word.letter === letter && Number.isFinite(word.value));
}

function isDwellLine(words, options) {
	return hasGCodeOperation(words, G_CODE_OPERATIONS.DWELL, options);
}

function getDwellSeconds(words) {
	const secondsWord = lastWord(words, "X") || lastWord(words, "U");

	if (secondsWord && Number.isFinite(secondsWord.value) && secondsWord.value >= 0) {
		return secondsWord.value;
	}

	const dwellWord = lastWord(words, "P");

	if (dwellWord && Number.isFinite(dwellWord.value) && dwellWord.value >= 0) {
		return readDwellMilliseconds(dwellWord) / 1000;
	}

	return NaN;
}

function isCoordinateSettingLine(words, options) {
	return hasGCodeOperation(words, G_CODE_OPERATIONS.COORDINATE_SETTING, options);
}

function isPolarInterpolationControlLine(words, options) {
	return hasGCodeOperation(words, G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE, options)
		|| hasGCodeOperation(words, G_CODE_OPERATIONS.POLAR_INTERPOLATION_DISABLE, options);
}

function makeToolChangeRows(tool, previousTool, options) {
	if (!tool) {
		return [];
	}

	return [{
		instruction: tool.label,
		timeSeconds: estimateToolChangeTime(previousTool, tool, options),
		warnings: []
	}];
}

function makeLabelReportRow(lineNumber, line, codeLine) {
	const match = codeLine.match(/^\s*(N\d+)/i);

	if (!match) {
		return undefined;
	}

	return {
		type: "label",
		lineNumber: lineNumber + 1,
		instruction: match[1].toUpperCase(),
		comment: getLineComments(line).join(" "),
		labelTotalTimeSeconds: 0,
		labelUnknownTimeRows: 0,
		start: "",
		end: "",
		distance: NaN,
		timeSeconds: 0,
		feed: NaN,
		feedMode: "",
		spindle: "",
		rpmUsed: "",
		warnings: []
	};
}

function getLineComments(line) {
	return getCommentRanges(line)
		.map(range => line.slice(range.start, range.end + 1).trim())
		.filter(Boolean);
}

function getLastTool(words, options) {
	const toolWord = lastWord(words, "T");

	if (!toolWord) {
		return undefined;
	}

	if (!Number.isFinite(toolWord.value)) {
		return {
			label: `T${toolWord.raw.trim()}`,
			station: undefined,
			offset: undefined
		};
	}

	const value = Math.abs(Math.trunc(toolWord.value));
	const toolDigits = /^\d{1,4}$/.test(toolWord.raw.trim())
		? toolWord.raw.trim()
		: String(value).slice(-4);
	// 3- and 4-digit tool codes (T606, T0606) carry station plus a 2-digit offset.
	const splitOffset = toolDigits.length >= 3;

	return {
		label: `T${toolDigits}`,
		station: Number(splitOffset ? toolDigits.slice(0, -2) : toolDigits),
		offset: splitOffset ? Number(toolDigits.slice(-2)) : undefined
	};
}

function estimateToolChangeTime(previousTool, tool, options) {
	const isSameStation = previousTool && previousTool.station === tool.station;
	if (isSameStation && previousTool.offset === tool.offset) {
		return 0;
	}
	// T0 and T0100 only cancel an offset, and T0102 after T0101 only sets another: a
	// turret stays where it is.
	if (options.machineMode !== "mill" && (tool.station === 0 || isSameStation)) {
		return 0;
	}

	const baseTime = Number.isFinite(options.toolChangeSeconds) ? options.toolChangeSeconds : 0;

	if (!previousTool || !Number.isFinite(previousTool.station) || !Number.isFinite(tool.station)) {
		return baseTime;
	}

	let stationGap = Math.abs(tool.station - previousTool.station);
	const count = options.turretStationCount;
	if (Number.isSafeInteger(count) && count > 0 && previousTool.station >= 1 && previousTool.station <= count && tool.station >= 1 && tool.station <= count) {
		const increasing = ((tool.station - previousTool.station) % count + count) % count;
		const decreasing = increasing === 0 ? 0 : count - increasing;
		stationGap = options.turretIndexing === "increasing" ? increasing : options.turretIndexing === "decreasing" ? decreasing : Math.min(increasing, decreasing);
	}
	const extraStationSteps = Math.max(0, stationGap - 1);
	const extraStationTime = Number.isFinite(options.extraStationSeconds) ? options.extraStationSeconds : 0;

	return baseTime + extraStationSteps * extraStationTime;
}

function makeMotionReportRow(lineNumber, motionCode, estimate, options, toolRange) {
	const humanFormat = options && options.humanFormat;
	const showsFeed = motionCode >= 1 && motionCode <= 3;

	return {
		type: "motion",
		lineNumber: lineNumber + 1,
		instruction: estimate.motionWord || `G${motionCode}`,
		// Rapid vs feed is decided here, never by matching instruction text.
		rapid: motionCode === 0,
		toolColor: getToolColor(toolRange),
		start: formatPosition(estimate.start, humanFormat),
		end: formatPosition(estimate.end, humanFormat),
		distance: Number.isFinite(estimate.feedDistance) ? estimate.feedDistance : estimate.distance,
		timeSeconds: estimate.timeSeconds,
		feed: showsFeed ? estimate.feed : NaN,
		feedMode: showsFeed ? estimate.feedMode : "",
		feedModeWord: showsFeed ? estimate.feedModeWord : "",
		spindle: formatSpindle(estimate, humanFormat),
		rpmUsed: formatRpmUsed(estimate, humanFormat),
		warnings: estimate.warnings || []
	};
}

function hasCustomEventTime(code, options) {
	const seconds = options && options.customEventTimes && options.customEventTimes[code];
	return seconds !== undefined && Number.isFinite(Number(seconds)) && Number(seconds) >= 0;
}

function makeCustomEventTimeRows(words, options) {
	const customEventTimes = options && options.customEventTimes;

	if (!customEventTimes || typeof customEventTimes !== "object") {
		return [];
	}

	return words
		.filter(word => word.letter === "M" && Number.isInteger(word.value))
		.map(word => {
			const code = `M${Math.abs(word.value)}`;
			const timeSeconds = Number(customEventTimes[code]);
			return Number.isFinite(timeSeconds) && timeSeconds >= 0
				? { instruction: `M${String(Math.abs(word.value)).padStart(2, "0")}`, timeSeconds }
				: undefined;
		})
		.filter(Boolean);
}

function makeDwellReportRow(lineNumber, words, toolRange) {
	const timeSeconds = getDwellSeconds(words);

	return {
		type: "dwell",
		lineNumber: lineNumber + 1,
		instruction: "G4",
		toolColor: getToolColor(toolRange),
		start: "",
		end: "",
		distance: NaN,
		timeSeconds,
		feed: NaN,
		feedMode: "",
		spindle: "",
		rpmUsed: "",
		warnings: Number.isFinite(timeSeconds) ? [] : [metaText("Dwell time is unknown.")]
	};
}

function makeVisionMotionRow(lineNumber, words, motionCode, estimate, options, toolRange) {
	const toolColor = getToolColor(toolRange);
	const machineCoordinateWord = getGCodeWordForOperation(G_CODE_OPERATIONS.MACHINE_COORDINATE, options) || "G53";
	const coordinateSystem = estimate.endCoordinateSystem || estimate.coordinateSystem || "";
	const startCoordinateSystem = estimate.startCoordinateSystem || estimate.coordinateSystem || "";
	const start = readablePosition(clonePosition(estimate.start));
	const end = readablePosition(clonePosition(estimate.end));
	const marker = makeVisionEndpointMarker(words, options);
	const turnedBy = Number.isFinite(options.visionPolarAngle) ? options.visionPolarAngle + getWorkFrameDisplayOffset(coordinateSystem, options).c : 0;

	return {
		type: "motion",
		lineNumber: lineNumber + 1,
		instruction: estimate.machineCoordinate
			? `${machineCoordinateWord} ${estimate.motionWord || `G${motionCode}`}`
			: estimate.motionWord || `G${motionCode}`,
		motionCode,
		cAxisMode: options.visionCAxisMode,
		cAxisRetained: options.cAxisResetOnDisable === false,
		tool: toolRange ? toolRange.tool : "",
		toolColor,
		coordinateSystem,
		startCoordinateSystem,
		endCoordinateSystem: coordinateSystem,
		start,
		end,
		startLabel: formatPosition(start, options.humanFormat),
		endLabel: formatPosition(end, options.humanFormat),
		distance: estimate.distance,
		timeSeconds: estimate.timeSeconds,
		...(estimate.machiningMode ? { machiningMode: estimate.machiningMode } : {}),
		points: (estimate.pathPoints || []).map((point, index) => ({
			...toVisionPoint(
				point,
				options,
				estimate.pathCoordinateSystem || (index === 0 ? startCoordinateSystem : coordinateSystem),
				false,
				estimate.placement || null
			),
			// The distance around the cylinder, for the unrolled view.
			...(Number.isFinite(estimate.cylinderRadius) ? { s: getDistanceAround(point.c || 0, estimate.cylinderRadius) } : {})
		})),
		...(estimate.toolAxis ? { toolAxis: estimate.toolAxis } : {}),
		// A polar shape's points are turned by this from its X and C.
		...(turnedBy ? { turnedBy } : {}),
		// Its points are on the part, not at the program's X, Y and Z.
		...(estimate.placement && (estimate.placement.tiltedPlane || estimate.placement.onSlides && [...estimate.placement.from, ...estimate.placement.to].some(angle => angle !== 0)) ? { isPlaced: true } : {}),
		...(estimate.toolAxisPath ? { toolAxisPath: estimate.toolAxisPath } : {}),
		...(estimate.rotary ? { rotary: estimate.rotary } : {}),
		markerClass: marker.className,
		markerKind: marker.kind,
		warnings: estimate.warnings || []
	};
}

function makeVisionCycleRow(lineNumber, state, words, options, toolRange) {
	const cycle = state.cannedCycle || {};
	const site = makeCycleSitePosition(state.position, words, state.distanceMode);
	const top = clonePosition(site);
	const bottom = clonePosition(site);
	const warnings = [...(cycle.warnings || [metaText("Depth marker only; cycle passes and time are not implemented.")]), ...collectUnresolvedWordWarnings(words, ["X", "Y", "Z", "R", "Q", "P", "U", "V", "F"])];
	const topZ = getCannedCycleTopZ(cycle, state.position);

	if (Number.isFinite(topZ)) {
		top.z = topZ;
	}

	if (findStoringRepeat(words)) {
		bottom.z = top.z = site.z;
	} else if (Number.isFinite(cycle.z)) {
		bottom.z = cycle.z;
	} else {
		warnings.push(metaText("G{0} cycle has no Z depth.", cycle.code));
	}

	const hasDrawableDepth = Number.isFinite(top.x)
		&& Number.isFinite(top.y)
		&& Number.isFinite(top.z)
		&& Number.isFinite(bottom.z);
	const points = hasDrawableDepth
		? [toVisionPoint(top, options, state.coordinateSystem), toVisionPoint(bottom, options, state.coordinateSystem)]
		: [];

	return {
		type: "cycle",
		cAxisMode: options.visionCAxisMode,
		cAxisRetained: options.cAxisResetOnDisable === false,
		lineNumber: lineNumber + 1,
		instruction: `G${cycle.code}`,
		cycleCode: cycle.code,
		tool: toolRange ? toolRange.tool : "",
		toolColor: getToolColor(toolRange),
		coordinateSystem: state.coordinateSystem || "",
		point: toVisionPoint(bottom, options, state.coordinateSystem),
		start: readablePosition(top),
		end: readablePosition(bottom),
		startLabel: formatPosition(top, options.humanFormat),
		endLabel: formatPosition(bottom, options.humanFormat),
		distance: hasDrawableDepth ? getPhysicalDistance(top, bottom, options) : NaN,
		timeSeconds: NaN,
		points,
		warnings
	};
}

function makeVisionEventMarkerRow(lineNumber, words, position, coordinateSystem, options) {
	const marker = makeVisionEndpointMarker(words, options);

	return {
		type: "event",
		cAxisMode: options.visionCAxisMode,
		cAxisRetained: options.cAxisResetOnDisable === false,
		lineNumber: lineNumber + 1,
		instruction: marker.label || "Event",
		coordinateSystem: coordinateSystem || "",
		point: toVisionPoint(position, options, coordinateSystem),
		position: makeRowPosition(position, coordinateSystem, options),
		markerClass: marker.className,
		markerKind: marker.kind,
		distance: NaN,
		points: [],
		warnings: []
	};
}

function makeVisionToolChangeRow(lineNumber, toolRange, previousToolRange, position, coordinateSystem, options) {
	const toolColor = getToolColor(toolRange);
	// Called again, or with another offset, it is the same tool.
	const changed = previousToolRange && previousToolRange.tool !== toolRange.tool;
	const previousToolColor = changed ? getToolColor(previousToolRange) : "";
	const previousTool = changed ? previousToolRange.tool : "";

	return {
		type: "tool",
		cAxisMode: options.visionCAxisMode,
		cAxisRetained: options.cAxisResetOnDisable === false,
		lineNumber: lineNumber + 1,
		instruction: previousTool ? `${previousTool} -> ${toolRange.tool}` : toolRange.tool,
		previousTool,
		tool: toolRange.tool,
		previousToolColor,
		toolColor,
		coordinateSystem: coordinateSystem || "",
		point: toVisionPoint(position, options, coordinateSystem),
		position: makeRowPosition(position, coordinateSystem, options),
		distance: NaN,
		points: [],
		warnings: []
	};
}

function makeVisionEndpointMarker(words, options) {
	if (isProgramEndLine(words)) {
		return { className: "endpoint endpoint-program-end", kind: "programEnd", label: getProgramStopLabel(words) };
	}

	if (isOptionalStopLine(words)) {
		return { className: "endpoint endpoint-optional-stop", kind: "optionalStop", label: getProgramStopLabel(words) };
	}

	if (isSpeedChangeLine(words)) {
		return { className: "endpoint endpoint-speed-change", kind: "speedChange", label: getSpeedChangeLabel(words) };
	}

	const compensation = findCompensation(words, options);
	if (compensation) {
		const label = `G${formatCodeNumber(compensation.match.code)}`;
		return compensation.change === "off"
			? { className: "endpoint endpoint-compensation-cancel", kind: "compensationCancel", label }
			: { className: "endpoint endpoint-compensation", kind: "compensation", label };
	}

	return { className: "endpoint", kind: "endpoint", label: "" };
}

function getSpeedChangeLabel(words) {
	return hasWord(words, "S") ? "S" : "Speed";
}

function getProgramStopLabel(words) {
	if (hasMCode(words, 0)) {
		return "M00";
	}

	if (hasMCode(words, 1)) {
		return "M01";
	}

	if (hasMCode(words, 30)) {
		return "M30";
	}

	if (hasMCode(words, 2)) {
		return "M02";
	}

	return "Stop";
}

// `placement` is a move's own; without one, the pass's at this block.
function toVisionPoint(point, options, coordinateSystem, machineCoordinate = false, placement = options.getPlacement?.(machineCoordinate ? "G53" : coordinateSystem)) {
	// A polar shape is turned by the C angle it was started at.
	const sourcePoint = placement ? placePoint(point, placement) : Number.isFinite(options.visionPolarAngle) ? { ...point, c: options.visionPolarAngle } : point;
	const displayPoint = shiftVisionPosition(sourcePoint, coordinateSystem, options, machineCoordinate);
	// Turning is inspected on the C0 plane even when the controller retains C.
	// Apply this after frame offsets so a C work offset cannot rotate that plane.
	if (options.visionLathePlane) displayPoint.c = 0;
	const physicalPoint = toPhysicalPoint(displayPoint, options);

	return {
		x: physicalPoint.x,
		y: physicalPoint.y,
		z: physicalPoint.z
	};
}

function shiftVisionPosition(point, coordinateSystem, options = {}, machineCoordinate = false) {
	const shifted = readablePosition(clonePosition(point || {}));
	const offset = getWorkFrameDisplayOffset(machineCoordinate ? "G53" : coordinateSystem, options);

	if (!offset) {
		return shifted;
	}

	for (const axis of ["x", "y", "z", "c"]) {
		if (Number.isFinite(shifted[axis]) && Number.isFinite(offset[axis])) {
			shifted[axis] += offset[axis];
		}
	}

	return shifted;
}

function rebaseVisionPositionForCoordinateSystem(state, coordinateSystem, options) {
	const previousCoordinateSystem = state.positionCoordinateSystem;

	if (!previousCoordinateSystem || previousCoordinateSystem === coordinateSystem) {
		state.positionCoordinateSystem = coordinateSystem;
		return;
	}

	const mode = options.machineMode === "mill" && (state.tiltedPlane || state.tcp) ? getPlacementMode(state, options) : undefined;
	if (mode && !isPlainMode(mode) && toPointArray(state.position).some(Number.isFinite)) {
		const slides = toSlides(toPointArray(state.position), previousCoordinateSystem, mode, options);
		setPlacedPosition(state, fromSlides(slides, coordinateSystem, mode, options), coordinateSystem);
		state.positionCoordinateSystem = coordinateSystem;
		return;
	}
	const previousOffset = getWorkFrameDisplayOffset(previousCoordinateSystem, options);
	const nextOffset = getWorkFrameDisplayOffset(coordinateSystem, options);
	for (const axis of ["x", "y", "z", "c"]) {
		if (Number.isFinite(state.position[axis])) {
			state.position[axis] += (Number(previousOffset[axis]) || 0) - (Number(nextOffset[axis]) || 0);
		}
	}
	state.positionCoordinateSystem = coordinateSystem;
}

function getWorkFrameDisplayOffset(coordinateSystem, options = {}) {
	const offsets = options.workOffsets || {};
	const offset = offsets[coordinateSystem] || {};
	const referenceFrame = options.referenceFrame || "G53";
	const referenceOffset = options.referenceWorkOffset || offsets[referenceFrame] || {};
	const shift = options.workReferenceShift;
	const isWorkFrame = /^G5[4-9]$/.test(coordinateSystem);
	const shiftDirection = Number(isWorkFrame) - Number(/^G5[4-9]$/.test(referenceFrame));
	// What the program itself has added to every work frame. The display reference
	// stays where it started.
	const added = axis => isWorkFrame ? (options.frameShift?.[axis] ?? 0) + (options.externalOffset?.[axis] ?? 0) : 0;

	return {
		x: (Number.isFinite(offset.x) ? offset.x : 0) - (Number.isFinite(referenceOffset.x) ? referenceOffset.x : 0) + shiftDirection * (shift?.x ?? 0) + added("x"),
		y: (Number.isFinite(offset.y) ? offset.y : 0) - (Number.isFinite(referenceOffset.y) ? referenceOffset.y : 0) + shiftDirection * (shift?.y ?? 0) + added("y"),
		z: (Number.isFinite(offset.z) ? offset.z : 0) - (Number.isFinite(referenceOffset.z) ? referenceOffset.z : 0) + shiftDirection * (shift?.z ?? 0) + added("z"),
		c: (Number.isFinite(offset.c) ? offset.c : 0) - (Number.isFinite(referenceOffset.c) ? referenceOffset.c : 0) + added("c")
	};
}
function summarizeVisionRows(rows) {
	const motionRows = rows.filter(row => row.type === "motion");

	return {
		moveCount: motionRows.length,
		totalDistance: motionRows.reduce((total, row) => total + (Number.isFinite(row.distance) ? row.distance : 0), 0),
		unknownRows: motionRows.filter(row => !Number.isFinite(row.distance) || !row.points.length).length
	};
}

function annotateLabelSectionTotals(rows) {
	let currentLabel;
	let sectionTimeSeconds = 0;
	let sectionUnknownTimeRows = 0;

	const flush = () => {
		if (!currentLabel) {
			return;
		}

		currentLabel.labelTotalTimeSeconds = sectionTimeSeconds;
		currentLabel.labelUnknownTimeRows = sectionUnknownTimeRows;
	};

	for (const row of rows) {
		if (row.type === "label") {
			flush();
			currentLabel = row;
			sectionTimeSeconds = 0;
			sectionUnknownTimeRows = 0;
			continue;
		}

		if (!currentLabel) {
			continue;
		}

		if (Number.isFinite(row.timeSeconds)) {
			sectionTimeSeconds += row.timeSeconds;
		} else {
			sectionUnknownTimeRows++;
		}
	}

	flush();
}

function isRapidReportRow(row) {
	return row.rapid === true || row.instruction === "G0";
}

function summarizeChronobladeRows(rows) {
	const summary = {
		totalTimeSeconds: 0,
		unknownTimeRows: 0,
		totalDistance: 0,
		cuttingDistance: 0,
		rapidTimeSeconds: 0,
		cuttingTimeSeconds: 0,
		dwellTimeSeconds: 0,
		toolTimeSeconds: 0,
		otherTimeSeconds: 0
	};

	for (const row of rows) {
		if (row.type === "label") {
			continue;
		}

		if (Number.isFinite(row.distance)) {
			summary.totalDistance += row.distance;
			if (row.type === "motion" && !isRapidReportRow(row)) {
				summary.cuttingDistance += row.distance;
			}
		}

		if (!Number.isFinite(row.timeSeconds)) {
			summary.unknownTimeRows++;
			continue;
		}

		summary.totalTimeSeconds += row.timeSeconds;

		if (row.type === "tool") {
			summary.toolTimeSeconds += row.timeSeconds;
		} else if (row.type === "dwell") {
			summary.dwellTimeSeconds += row.timeSeconds;
		} else if (row.type === "other") {
			summary.otherTimeSeconds += row.timeSeconds;
		} else if (isRapidReportRow(row)) {
			summary.rapidTimeSeconds += row.timeSeconds;
		} else {
			summary.cuttingTimeSeconds += row.timeSeconds;
		}
	}

	return summary;
}

function formatSpindle(estimate, humanFormat) {
	if (estimate.spindleMode === "css") {
		return `${estimate.spindleModeWord || "G96"} S${formatCompactModalNumber(estimate.cssSurfaceSpeed, humanFormat)}${Number.isFinite(estimate.rpmLimit) ? ` [${estimate.rpmLimitWord || "limit"} S${formatCompactModalNumber(estimate.rpmLimit, humanFormat)}]` : ""}`;
	}

	if (Number.isFinite(estimate.rpm)) {
		return `${estimate.spindleModeWord || "G97"} S${formatCompactModalNumber(estimate.rpm, humanFormat)}`;
	}

	return "";
}

function formatRpmUsed(estimate, humanFormat) {
	if (Number.isFinite(estimate.minRpm) && Number.isFinite(estimate.maxRpm)) {
		if (Math.abs(estimate.minRpm - estimate.maxRpm) < 0.000000001) {
			return formatNumber(estimate.minRpm, humanFormat);
		}

		return `${formatNumber(estimate.minRpm, humanFormat)} - ${formatNumber(estimate.maxRpm, humanFormat)}`;
	}

	return "";
}

function formatCompactModalNumber(value, humanFormat) {
	const formatted = formatNumber(value, humanFormat);

	if (!String(formatted).includes(".")) {
		return formatted;
	}

	return String(formatted)
		.replace(/(\.\d*?)0+$/, "$1")
		.replace(/\.$/, "");
}

function formatPosition(position, options) {
	return formatHumanPosition(position, options);
}

function formatNumber(value, options) {
	return formatHumanNumber(value, options);
}

function formatTime(seconds) {
	return formatHumanTime(seconds);
}

module.exports = {
	getShapeLabels,
	DEFAULT_ARC_RADIUS_TOLERANCE,
	parseWords,
	describeNotSimulatedBlock,
	findLetterOs,
	findMachineCommandMotion,
	getWholeNumberWordRanges,
	createActiveCycleReader,
	estimateMotionAtLine,
	advancePathWalk,
	noteDocumentEdit,
	getMotionCodeForGCode,
	readCodeWords,
	getMotionCode,
	analyzeArcAtLine,
	analyzeArcsInDocument,
	createMotionCheck,
	isMoveBlock,
	getTouchRange,
	maskCodeLine,
	createSystemMacroReader,
	refreshSystemMacros,
	// Read-only modal snapshot for the KAIJU Sense status bar.
	getModalStateAtLine,
	getMacroValueAtLine,
	getProgramStateAtLine,
	formatModalStateStatus,
	analyzeChronobladeRange,
	analyzeVisionRange,
	computeRapidBends,
	getWorkFrameDisplayOffset,
	summarizeVisionRows,
	formatPosition,
	formatCompactModalNumber,
	formatNumber,
	formatTime
};
