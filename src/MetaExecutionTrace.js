// Role: execute deterministic macro control flow once per settled document
// version and expose a shared, read-only trace cache. Product UI belongs in
// the consuming feature modules.
const { getSettingDefault } = require("./MetaSettingDefaults");
const vscode = require("vscode");
const { metaText } = require("./MetaText");
const { EventEmitter } = require("events");
const {
	getCommentRanges,
	maskDeletedBlock,
	maskProtectedRanges,
	findBlockSemicolon,
	findCommentValue
} = require("./MetaTextRanges");
const {
	getCallSettings,
	readCall,
	readArgumentBlock,
	splitLongNumber,
	findPrograms,
	removeProgramNumber,
	forgetProgramNumbers,
	maskProgramLines,
	createLabelReader,
	buildLabelMap,
	createProgramFinder,
	areProgramFilesCurrent,
	usesProgramFile
} = require("./MetaSubprograms");
const { getBlockDeleteEnabled, getSemicolonMode, getEmptyMacros, getMotionOptions, onDidChangeMachineMode } = require("./MetaMachineMode");
const { isMoveBlock, maskCodeLine, parseWords, createSystemMacroReader, refreshSystemMacros } = require("./MetaMotionEngine");
const {
	MACRO_REGEX,
	buildMacroAliasMap,
	buildInitialMacroDefaults,
	evaluateNumericExpression,
	evaluateWordValue,
	explainNumericExpression,
	describeNumericExpressionError,
	forEachMacroRead,
	getJoinedOperatorLength,
	readMacroToken,
	readNumericValueToken,
	resolveMacroReference,
	getExpressionMacroReferences,
	getDirectMacroReads,
	findMacroAssignments,
	normalizeMacro,
	resolveMacroAlias,
	setMacroValue,
	isVacantMacro,
	applyMachineMacroRules,
	isMachineMacroRule,
	getEmptyMacroValue,
	namesSystemMacro,
	isLocalMacro,
	isSystemMacro,
	getLocalMacros,
	replaceLocalMacros,
	memoizeByText
} = require("./MetaMacroEngine");

const DEFAULT_DEBOUNCE_MS = getSettingDefault("kaijuNC.trace.debounceMs");
const DEFAULT_MAX_EXECUTION_STEPS = getSettingDefault("kaijuNC.trace.maxExecutionSteps");
const MAX_EXECUTION_STEPS_LIMIT = 10000000;
// Controls allow 4, 8 or 10 levels; beyond the most any has, it's a mistake.
const MAX_CALL_DEPTH = 10;
const DEFAULT_COMPARISON_TOLERANCE = getSettingDefault("kaijuNC.trace.comparisonTolerance");
const traceCache = new Map();
const pendingRuns = new Map();
const traceEvents = new EventEmitter();
const traceObservers = new Map();
let observerCount = 0;
// Per finished trace: the settings signature and document inputs it used.
const runDetails = new WeakMap();
const TRACE_SLICE_MS = 12;
const STEPS_PER_CLOCK_CHECK = 64;
// The latest detailed trace only: its per-occurrence entries are large.
let detailedTrace;

function registerExecutionTrace(context) {
	const scheduleActive = (options) => {
		const editor = vscode.window.activeTextEditor;
		if (editor && editor.document.languageId === "gcode") {
			scheduleExecutionTrace(editor.document, options);
		}
	};

	scheduleActive();
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(scheduleActive),
		// Changing a file's language closes it and opens it again in the same editor.
		vscode.workspace.onDidOpenTextDocument(document => {
			if (vscode.window.activeTextEditor?.document === document) scheduleExecutionTrace(document);
		}),
		vscode.workspace.onDidChangeTextDocument(event => {
			scheduleExecutionTrace(event.document);
			for (const { document, programFiles } of [...traceCache.values()]) {
				if (document === event.document || !programFiles || !programFiles.size) continue;
				// Programs that ran this file, also behind its tab, and those on screen that
				// may now find it.
				if (usesProgramFile(programFiles, event.document) || event.document.languageId === "gcode" && isShown(document)) scheduleExecutionTrace(document);
			}
		}),
		vscode.workspace.onDidCloseTextDocument(document => clearExecutionTrace(document)),
		vscode.workspace.onDidSaveTextDocument(forgetProgramNumbers),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.trace")) {
				scheduleActive({ force: true });
			}
			if (event.affectsConfiguration("kaijuNC.machineProfiles.blockDelete")) {
				// Every cached trace may now be wrong, not only the active one.
				const documents = [...traceCache.values()].map(trace => trace.document);
				documents.forEach(clearExecutionTrace);
				documents.filter(isShown).forEach(document => scheduleExecutionTrace(document));
				scheduleActive({ force: true });
			}
		}),
		onDidChangeMachineMode(document => retraceIfSettingsChanged(document)),
		{ dispose: () => disposeExecutionTraceService() }
	);
}

// A machine change can change what ";" means, so a trace from other settings
// is dropped. Documents that aren't on screen are retraced when they become active.
function retraceIfSettingsChanged(document) {
	const key = document.uri.toString();
	const current = traceCache.get(key);
	if (!current) return;
	const signature = current.status === "running" ? pendingRuns.get(key)?.signature : runDetails.get(current)?.signature;
	// A run that hasn't started will read the current settings.
	if (signature === undefined || signature === getRunSignature(document)) return;
	clearExecutionTrace(document);
	if (isShown(document)) scheduleExecutionTrace(document);
}

// No editor is active while a panel, such as the settings, has the focus.
function isShown(document) {
	return [vscode.window.activeTextEditor, ...(vscode.window.visibleTextEditors || [])].some(editor => editor && editor.document === document);
}

function scheduleExecutionTrace(document, { force = false } = {}) {
	if (!document || document.languageId !== "gcode") {
		return;
	}

	const key = document.uri.toString();
	const existing = pendingRuns.get(key);
	const current = traceCache.get(key);

	// Nothing to redo: this version is already traced, or being traced, with the
	// same settings. Trace-state notifications are synchronous, so this also
	// stops a consumer that refreshes on "running" from restarting that run.
	if (!force && current && current.document === document && current.version === document.version) {
		if (current.status === "running") {
			if (existing && (existing.signature === undefined || existing.signature === getRunSignature(document))) return;
		} else if (runDetails.get(current)?.signature === getRunSignature(document) && areProgramFilesCurrent(document, current.programFiles)) {
			return;
		}
	}

	cancelPendingRun(key);
	const pending = {
		timer: undefined,
		immediate: undefined,
		// Set once the run starts; until then it will read current settings.
		signature: undefined,
		// The last finished trace, in case the edit changes nothing it read.
		previous: force ? undefined : existing ? existing.previous : current && current.status !== "running" ? current : undefined
	};
	pending.timer = setTimeout(() => startPassiveRun(document, key, pending), getExecutionTraceOptions(document).debounceMs);
	pendingRuns.set(key, pending);
	setTraceState(key, { status: "running", version: document.version, document });
}

function cancelPendingRun(key) {
	const pending = pendingRuns.get(key);
	if (!pending) return;
	clearTimeout(pending.timer);
	clearImmediate(pending.immediate);
	pendingRuns.delete(key);
}

function startPassiveRun(document, key, pending) {
	// Its language changed while the run was waiting.
	if (document.languageId !== "gcode") {
		clearExecutionTrace(document);
		return;
	}
	const version = document.version;
	pending.signature = getRunSignature(document);
	const inputs = readTraceInputs(document);
	const details = { signature: pending.signature, inputs };
	const publish = trace => {
		pendingRuns.delete(key);
		runDetails.set(trace, details);
		setTraceState(key, trace);
	};

	const previous = pending.previous;
	const previousDetails = previous && previous.document === document ? runDetails.get(previous) : undefined;
	if (previousDetails && previousDetails.signature === details.signature && sameTraceInputs(previousDetails.inputs, inputs)
		&& areProgramFilesCurrent(document, previous.programFiles)
		// An alarm's message is a comment.
		&& previous.stopReason !== "terminal") {
		// Only comments or trailing blanks changed: every result, and every
		// observer's findings, still hold.
		publish({ ...previous, version });
		return;
	}

	const observers = startTraceObservers(document);
	const run = startExecutionTrace(document, { ...getExecutionTraceOptions(document), visitLine: observers.visitLine, recordPath: true, inputs });
	// Run in short slices so typing is never blocked by a long program.
	const continueRun = () => {
		pending.immediate = undefined;
		if (document.version !== version) {
			pendingRuns.delete(key);
			scheduleExecutionTrace(document);
			return;
		}
		if (!run.advance(TRACE_SLICE_MS)) {
			pending.immediate = setImmediate(continueRun);
			return;
		}
		const trace = run.finish();
		// A called file was edited while this ran.
		if (!areProgramFilesCurrent(document, trace.programFiles)) {
			pendingRuns.delete(key);
			scheduleExecutionTrace(document);
			return;
		}
		publish(trace);
		observers.finish(trace);
	};
	continueRun();
}

// Everything besides the document that a passive run's results depend on.
function getRunSignature(document) {
	const { maxExecutionSteps, comparisonTolerance } = getExecutionTraceOptions(document);
	const parts = [maxExecutionSteps, comparisonTolerance, getBlockDeleteEnabled(document), getSemicolonMode(document), getEmptyMacros(document), getCallSettings(document), getMotionOptions(document)];
	for (const observer of traceObservers.values()) {
		let signature = "";
		try {
			signature = observer.getSignature ? observer.getSignature(document) : "";
		} catch (error) {
			console.error("KAIJU trace observer failed", error);
		}
		parts.push(observer.id, signature);
	}
	return JSON.stringify(parts);
}

// What a trace reads from the document: code without comments, and the macro
// aliases and defaults that header comments declare.
function readTraceInputs(document) {
	const macroAliases = buildMacroAliasMap(document);
	return {
		sourceMaskedLines: maskTraceLines(readDocumentLines(document), document),
		macroAliases,
		macroDefaults: buildInitialMacroDefaults(document, macroAliases)
	};
}

// Leading text is compared exactly: findings underline by column.
function sameTraceInputs(left, right) {
	return left.sourceMaskedLines.length === right.sourceMaskedLines.length
		&& left.sourceMaskedLines.every((line, index) => line === right.sourceMaskedLines[index]
			|| line.trimEnd() === right.sourceMaskedLines[index].trimEnd())
		&& JSON.stringify([...left.macroAliases]) === JSON.stringify([...right.macroAliases])
		&& JSON.stringify([...left.macroDefaults]) === JSON.stringify([...right.macroDefaults]);
}

// Let a consumer follow the passive trace's executed lines instead of running
// its own trace. `factory(document)` is called per run and returns
// { visitLine(lineNumber, effectiveCodeLine, localChange, place), finish(trace) }, or
// undefined. `localChange` is set on the first line after the local macros change
// with a macro call: { kind: "enter" | "repeat" | "leave", values, args }. A modal
// call (G66) sets its arguments once, with kind "modal", and keeps them between
// calls: `modal` identifies it there and in its "enter" and "leave".
// A run is spread over several turns and may be abandoned before `finish`.
// `getSignature(document)` names the settings the observer depends on; while it
// and the code are unchanged, the previous run (and its findings) are kept.
function addTraceObserver(factory, { getSignature } = {}) {
	traceObservers.set(factory, { id: ++observerCount, getSignature });
	return { dispose: () => traceObservers.delete(factory) };
}

// An observer that throws is dropped for the run; it can't break the trace.
function startTraceObservers(document) {
	const active = new Set();
	const guard = (observer, action) => {
		try {
			return action();
		} catch (error) {
			active.delete(observer);
			console.error("KAIJU trace observer failed", error);
			return undefined;
		}
	};
	for (const factory of traceObservers.keys()) {
		const observer = guard(undefined, () => factory(document));
		if (observer) active.add(observer);
	}
	return {
		visitLine: active.size ? (...line) => {
			for (const observer of active) guard(observer, () => observer.visitLine(...line));
		} : undefined,
		finish: trace => {
			for (const observer of active) guard(observer, () => observer.finish(trace));
		}
	};
}

function getExecutionTrace(document) {
	if (!document) {
		return undefined;
	}

	const trace = traceCache.get(document.uri.toString());
	return trace && trace.version === document.version ? trace : undefined;
}

function onDidChangeExecutionTrace(listener) {
	traceEvents.on("change", listener);
	return { dispose: () => traceEvents.off("change", listener) };
}

function clearExecutionTrace(document) {
	if (!document) {
		return;
	}

	const key = document.uri.toString();
	cancelPendingRun(key);
	traceCache.delete(key);
	if (detailedTrace && detailedTrace.document === document) detailedTrace = undefined;
	traceEvents.emit("change", document);
}

function disposeExecutionTraceService() {
	for (const key of [...pendingRuns.keys()]) cancelPendingRun(key);
	detailedTrace = undefined;
	traceCache.clear();
	traceEvents.removeAllListeners();
	traceObservers.clear();
}

function setTraceState(key, trace) {
	traceCache.set(key, trace);
	traceEvents.emit("change", trace.document);
}

function getExecutionTraceOptions(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.trace", document.uri);
	return {
		debounceMs: clampInteger(config.get("debounceMs", DEFAULT_DEBOUNCE_MS), DEFAULT_DEBOUNCE_MS, 50, 5000),
		maxExecutionSteps: clampInteger(config.get("maxExecutionSteps", DEFAULT_MAX_EXECUTION_STEPS), DEFAULT_MAX_EXECUTION_STEPS, 1, MAX_EXECUTION_STEPS_LIMIT),
		comparisonTolerance: clampNumber(config.get("comparisonTolerance", DEFAULT_COMPARISON_TOLERANCE), DEFAULT_COMPARISON_TOLERANCE, 0)
	};
}

function buildExecutionTrace(document, options = {}) {
	const run = startExecutionTrace(document, options);
	run.advance();
	return run.finish();
}

// One detailed trace shared by the reports (Vision, Chronoblade, Decomposition,
// Macro Hunter). Reused while the document and inputs are unchanged and it has
// the data asked for. Treat it as read-only; attachTraceOutputLines is safe to
// repeat because it derives the same lines from the same trace.
function getDetailedExecutionTrace(document, options = {}) {
	const { includePlaybackData = false, includeDecompositionData = false, includeExecutionEntries = false, ...inputs } = options;
	const key = JSON.stringify([
		Object.entries(inputs.initialMacroValues || {}),
		Object.entries(inputs.initialMacroOverrides || {}),
		inputs.comparisonTolerance ?? getExecutionTraceOptions(document).comparisonTolerance,
		inputs.maxExecutionSteps ?? getExecutionTraceOptions(document).maxExecutionSteps,
		getBlockDeleteEnabled(document),
		getSemicolonMode(document),
		getEmptyMacros(document),
		getCallSettings(document),
		getMotionOptions(document)
	]);
	const cached = detailedTrace;
	if (cached && cached.document === document && cached.version === document.version && cached.key === key
		&& areProgramFilesCurrent(document, cached.trace.programFiles)
		&& (cached.playback || !includePlaybackData) && (cached.decomposition || !includeDecompositionData)) {
		return cached.trace;
	}
	const trace = buildExecutionTrace(document, { ...inputs, includePlaybackData, includeDecompositionData, includeExecutionEntries });
	detailedTrace = {
		document, version: document.version, key, trace,
		playback: includePlaybackData, decomposition: includeDecompositionData
	};
	return trace;
}

// A trace that can be advanced in slices. The document must not change between
// slices; scheduleExecutionTrace abandons the run when it does.
// How many of the last main-program jumps a stop keeps, to show the way in.
const RECENT_JUMPS = 4;

function startExecutionTrace(document, options = {}) {
	const configured = getExecutionTraceOptions(document);
	const traceOptions = {
		maxExecutionSteps: clampInteger(options.maxExecutionSteps, configured.maxExecutionSteps, 1, MAX_EXECUTION_STEPS_LIMIT),
		comparisonTolerance: clampNumber(options.comparisonTolerance, configured.comparisonTolerance, 0),
		includePlaybackData: options.includePlaybackData === true,
		includeDecompositionData: options.includeDecompositionData === true,
		// The passive file-open trace only feeds health and Sense macro history.
		// Construct per-occurrence source/trace records only for an explicit
		// inspection consumer such as Vision or Playback.
		includeExecutionEntries: options.includeExecutionEntries === true
			|| options.includePlaybackData === true
			|| options.includeDecompositionData === true
	};
	const inputs = options.inputs || readTraceInputs(document);
	const macroAliases = inputs.macroAliases;
	// Mask comments once per trace; loops revisit the same lines many times.
	// With block delete on, deleted blocks are blank for control flow too.
	const blockDelete = getBlockDeleteEnabled(document);
	const sourceMaskedLines = inputs.sourceMaskedLines;
	const maskedLines = blockDelete ? sourceMaskedLines.map(maskDeletedBlock) : sourceMaskedLines;
	const context = {
		document,
		maskedLines,
		sourceMaskedLines,
		// Lines from here on are other files', added as they are called.
		mainLineCount: document.lineCount,
		otherFiles: [],
		programs: findPrograms(maskedLines),
		callSettings: getCallSettings(document),
		programFinder: createProgramFinder(document),
		calls: [],
		callCounts: new Map(),
		callsFromFiles: new Map(),
		// The modal macro calls in effect; the last is the one a block makes.
		modalCalls: [],
		motionOptions: options.motionOptions || getMotionOptions(document),
		// System variables the run has set, by what it has done so far.
		systemMacros: new Set(),
		assumedEmpty: new Set(),
		assumptionPlaces: new Map(),
		// Macros read as zero because the program hasn't set them, so far.
		assumedMacros: new Set(),
		semicolonComments: getSemicolonMode(document) === "comment",
		lineSyntax: new Array(document.lineCount),
		historyPlans: new Map(),
		macroDigests: new Map(),
		macroAliases,
		macroValues: applyMachineMacroRules(new Map(inputs.macroDefaults), getMotionOptions(document)),
		initialOverrides: new Set(),
		firstExecutableLine: findFirstExecutableGMLine(document, maskedLines),
		conditionalStructures: buildConditionalStructures(document, maskedLines),
		conditionalStack: [],
		loopStack: [],
		whileConditionInputs: new Map(),
		whileBodyExits: new Map(),
		whileBodyTargets: new Map(),
		// The WHILE line an END has just gone back to.
		passEndedFor: undefined,
		lineStates: new Map(),
		lineMacroHistories: new Map(),
		executionEntries: [],
		assumptions: new Map(),
		problems: [],
		options: traceOptions
	};
	for (const problem of context.conditionalStructures.problems) {
		addProblem(context, problem.lineNumber, problem.message);
	}
	for (const [macro, value] of Object.entries(options.initialMacroValues || {})) {
		if (Number.isFinite(Number(value))) {
			setMacroValue(context.macroValues, macro, Number(value), macroAliases);
		}
	}
	for (const [macro, value] of Object.entries(options.initialMacroOverrides || {})) {
		if (Number.isFinite(Number(value))) {
			const resolved = resolveMacroAlias(normalizeMacro(macro), macroAliases);
			context.initialOverrides.add(resolved);
			setMacroValue(context.macroValues, macro, Number(value), macroAliases);
		}
	}
	// A canned cycle's macro starts with its block's words, like a called macro program.
	if (options.localMacros) replaceLocalMacros(context.macroValues, Object.entries(options.localMacros), true, macroAliases);
	if (readsSystemMacros(context)) context.systemReader = createSystemMacroReader(context.motionOptions);
	const path = options.recordPath === true ? makeExecutionPath(applyMachineMacroRules(new Map(inputs.macroDefaults), context.motionOptions), document.lineCount) : undefined;
	context.path = path;
	const initialMacroValues = traceOptions.includePlaybackData ? Object.fromEntries([...context.macroValues].filter(([macro]) => macro !== "#0" && !isMachineMacroRule(macro))) : undefined;
	let lineNumber = 0;
	let steps = 0;
	let stopReason = "complete";
	let stopMessage;
	let stopProblem;
	// The last jump taken in the main program, the last one back up it, and
	// the transitions taken between landing lines, to say how a stop was
	// reached and which loop it was in.
	let lastJump;
	let lastBackJump;
	let jumpSeq = 0;
	let prevTarget = 0;
	let repeatFirstSeq;
	const jumpTransitions = new Map();
	// The last few, oldest first, and whether any came before them.
	const recentJumps = [];
	let olderJumps = false;
	let arrivedByJump = false;
	// It stopped on a line it jumped to, before running it.
	let stoppedOnArrival = false;
	let pausedAtStep = -1;
	const jumps = new Map();
	const returns = new Map();
	let program = getProgramAt(0, context);
	let localChange;

	function keepRecentJump(jump) {
		recentJumps.push(jump);
		if (recentJumps.length <= RECENT_JUMPS) return;
		recentJumps.shift();
		olderJumps = true;
	}

	// Runs until done (true), or until the time budget is used (false).
	function advance(budgetMs = Infinity) {
		const deadline = performance.now() + budgetMs;
		try {
			while (lineNumber < context.maskedLines.length) {
				if (steps % STEPS_PER_CLOCK_CHECK === 0 && steps !== pausedAtStep && performance.now() >= deadline) {
					pausedAtStep = steps;
					return false;
				}
				if (++steps > traceOptions.maxExecutionSteps) {
					addProblem(context, lineNumber, metaText("Stopped after {0} execution steps.", traceOptions.maxExecutionSteps));
					stopReason = "capped";
					stoppedOnArrival = arrivedByJump;
					break;
				}

				// A line can only be revisited through a jump (GOTO, END, a skipped
				// branch), so endless-loop detection only needs to look there.
				if (arrivedByJump) {
					const stateKey = makeExecutionStateKey(context);
					const previousStates = context.lineStates.get(lineNumber) || new Map();
					if (previousStates.has(stateKey)) {
						repeatFirstSeq = previousStates.get(stateKey);
						addProblem(context, lineNumber, metaText("Stopped after reaching this line again with the same macro values."));
						stopReason = "repeating";
						stoppedOnArrival = true;
						break;
					}
					previousStates.set(stateKey, jumpSeq);
					context.lineStates.set(lineNumber, previousStates);
				}

				const codeLine = context.maskedLines[lineNumber];
				const macroValuesBeforeLine = traceOptions.includePlaybackData
					? new Map(context.macroValues)
					: undefined;
				// What the line's assignments read.
				let valuesRead = macroValuesBeforeLine;
				if (context.systemReader) {
					const changes = setSystemMacros(codeLine, lineNumber, context);
					addStepMacros(path, changes);
					if (valuesRead && changes.length) valuesRead = new Map([...valuesRead, ...changes]);
				}
				const control = executeControlLine(codeLine, lineNumber, context);
				const assignments = control.handled
					? control.assignments || []
					: applyAssignments(codeLine, lineNumber, context);
				let effectiveCodeLine = control.effectiveCodeLine === undefined ? codeLine : control.effectiveCodeLine;
				if (context.calls.length) effectiveCodeLine = removeProgramNumber(effectiveCodeLine);
				const wholeCodeLine = effectiveCodeLine;
				const modal = context.modalCalls.at(-1);
				const call = (modal && modal.eachBlock && readArgumentBlock(effectiveCodeLine, context.callSettings))
					|| readCall(effectiveCodeLine, context.callSettings);
				if (call && !control.flowError) effectiveCodeLine = call.rest;
				// An expression the control would alarm on (division by zero) stops
				// execution exactly like a #3000 alarm.
				const alarmReason = context.pendingAlarmReason;
				context.pendingAlarmReason = undefined;
				const macroAlarm = Boolean(alarmReason)
					|| (control.handled ? control.terminal === true : isMacroAlarmLine(effectiveCodeLine));
				const programEnd = !macroAlarm && isProgramEndLine(effectiveCodeLine);
				// Before a return forgets the call.
				const mainLine = getMainLine(lineNumber, context);
				const move = control.flowError || macroAlarm || programEnd ? undefined
					: call ? runCall(call, modal, lineNumber, program, context)
						: modal && modal.called && !modal.eachBlock && isMoveBlock(effectiveCodeLine, context.motionOptions, context.macroValues, macroAliases)
							? enterModalMacro(modal, lineNumber, context) : undefined;
				const nextLine = move ? move.nextLine : control.nextLine;
				// The block of a call that is skipped still says what KAIJU lacks.
				if (move && move.skipped) effectiveCodeLine = wholeCodeLine;

				recordLineMacroValues(codeLine, lineNumber, context, assignments);
				// With its G66 or G67, which is a mode for whoever reads the path.
				const isModalCall = call && (call.kind === "modal" || call.kind === "cancel");
				if (path) recordPathStep(path, lineNumber, codeLine, isModalCall ? wholeCodeLine : effectiveCodeLine);
				// Streams executed lines to a consumer that needs no stored entries.
				if (options.visitLine) options.visitLine(mainLine, effectiveCodeLine, localChange, lineNumber < context.mainLineCount ? undefined : getExternalPlace(lineNumber, context), context.macroValues);
				localChange = move && move.localChange;
				const deletedBlock = codeLine !== context.sourceMaskedLines[lineNumber] && !codeLine.replace(/;/g, "").trim();
				if (traceOptions.includeExecutionEntries && !deletedBlock) {
					recordExecutionEntry(
						readSourceLine(lineNumber, context),
						codeLine,
						effectiveCodeLine,
						lineNumber,
						context,
						macroValuesBeforeLine,
						control,
						assignments,
						alarmReason ? { macroAlarm, programEnd, alarmReason } : { macroAlarm, programEnd },
						move && move.detail,
						mainLine,
						valuesRead,
						Boolean(call && call.args)
					);
				}
				if (context.systemReader) context.systemReader.advance(effectiveCodeLine, context.macroValues, macroAliases);
				// After the block has been recorded with the macros it read.
				if (localChange) {
					changeLocalMacros(localChange, context);
					if (path && localChange.kind !== "modal") path.localChanges.set(path.steps.length, localChange);
					if (traceOptions.includePlaybackData && !deletedBlock) context.executionEntries.at(-1).macroChanges = makeMacroChanges(macroValuesBeforeLine, context.macroValues);
				}

				if (control.repeating) {
					stopReason = "repeating";
					break;
				}
				if (move && move.ends) break;
				if (control.flowError || (move && move.invalid) || macroAlarm || programEnd) {
					stopReason = control.flowError || (move && move.invalid) ? "error" : macroAlarm ? "terminal" : "complete";
					if (alarmReason) {
						stopProblem = context.problems.findLast(problem => problem.lineNumber === mainLine && problem.message.endsWith(alarmReason));
						stopMessage = stopProblem.message;
					} else if (macroAlarm) stopMessage = nameLine(describeMacroAlarm(readSourceLine(lineNumber, context)), lineNumber, context);
					break;
				}

				arrivedByJump = nextLine !== undefined;
				// Calls and returns are counted apart, in `calls`.
				if (arrivedByJump && !(move && move.detail) && lineNumber < context.mainLineCount) {
					recordJump(jumps, lineNumber, nextLine);
					lastJump = { from: lineNumber, to: nextLine };
					if (!context.calls.length) {
						jumpSeq++;
						recordTransition(jumpTransitions, prevTarget, lineNumber, nextLine, jumpSeq);
						prevTarget = nextLine;
						keepRecentJump(lastJump);
					}
					if (nextLine <= lineNumber) lastBackJump = lastJump;
				}
				// M99 P goes on at another line than the one after the call.
				if (move && move.returnedFrom !== undefined && nextLine < context.mainLineCount) {
					recordJump(returns, move.returnedFrom, nextLine);
					if (!context.calls.length) keepRecentJump({ from: move.returnedFrom, to: nextLine });
				}
				const following = arrivedByJump ? nextLine : lineNumber + 1;
				if (move && move.program) program = move.program;
				if (following < program.startLine || following > program.endLine) {
					// The end of the program's text. A called one must return.
					if (context.calls.length) {
						addProblem(context, lineNumber, metaText("{0} has no M99 to return with.", context.calls.at(-1).name), "blockedCall");
						stopReason = "error";
					}
					break;
				}
				lineNumber = following;
			}
		} catch (error) {
			addProblem(context, lineNumber, metaText("Trace error: {0}", error.message || String(error)));
			stopReason = "error";
		}
		return true;
	}

	function finish() {
		return {
			document,
			...(path ? { executionPath: path } : {}),
			version: document.version,
			blockDelete,
			// The machine's rules for angles and ROUND, for consumers that rebuild values from entries.
			signedAngles: context.motionOptions.signedAngles === true,
			wordRounding: context.motionOptions.wordRounding,
			steps,
			stopReason,
			stopLine: Math.min(getMainLine(lineNumber, context), document.lineCount - 1),
			stop: describeStop(),
			stoppedOnArrival,
			jumps,
			returns,
			// The calls the run was in when it stopped, as lines of the document.
			stopCallLines: context.calls.map(call => call.lineNumber).filter(line => line < document.lineCount),
			calls: context.callCounts,
			callsFromFiles: context.callsFromFiles,
			programFiles: context.programFinder.found,
			status: stopReason === "complete" ? (context.assumptions.size ? "assumed" : "ready") : stopReason,
			lineMacroHistories: context.lineMacroHistories,
			...(traceOptions.includePlaybackData ? { initialMacroValues } : {}),
			executionEntries: context.executionEntries,
			assumptions: context.assumptions,
			assumedEmpty: context.assumedEmpty,
			assumptionPlaces: context.assumptionPlaces,
			problems: context.problems
		};
	}

	// Why and where a run ended before the program did, in words, for any
	// consumer: { line, message, problem, arrival, loop }. Undefined for a full
	// run. `loop` ({ top, back, jumps }) is the loop a repeating or capped run
	// was caught in; it then takes the place of `arrival`.
	function describeStop() {
		if (stopReason === "complete") return undefined;
		const line = Math.min(getMainLine(lineNumber, context), document.lineCount - 1);
		const problem = stopReason === "terminal" ? stopProblem
			: context.problems.findLast(item => item.lineNumber === lineNumber) || context.problems.at(-1);
		const message = stopMessage || (problem ? problem.message : "Trace stopped here.");
		const inMain = lineNumber < context.mainLineCount;
		const loop = describeStopLoop(inMain);
		const arrival = context.calls.length || loop || stopReason === "capped" ? undefined
			: { jumps: recentJumps.slice(), olderJumps };
		return { line, message, problem, arrival, ...(loop ? { loop } : {}) };
	}

	function describeStopLoop(inMain) {
		if (stopReason === "capped") {
			return lastBackJump && formatStopLoop([lastBackJump]);
		}
		if (stopReason !== "repeating" || !inMain) return undefined;
		if (repeatFirstSeq !== undefined && !context.calls.length) {
			const cycle = findRepeatingCycle(jumpTransitions, lineNumber, repeatFirstSeq);
			if (cycle) return formatStopLoop(cycle);
		}
		if (arrivedByJump && lastJump && lastJump.to === lineNumber && lastJump.to <= lastJump.from) {
			return formatStopLoop([lastJump]);
		}
		return undefined;
	}

	return { advance, finish };
}

function recordTransition(transitions, startLine, from, to, seq) {
	let edges = transitions.get(startLine);
	if (!edges) {
		edges = new Map();
		transitions.set(startLine, edges);
	}
	const key = `${from}:${to}`;
	const existing = edges.get(key);
	if (existing) existing.lastSeq = seq;
	else edges.set(key, { from, to, lastSeq: seq });
}

function findTransitionPath(transitions, fromLine, toLine, firstSeq, blocked) {
	if (fromLine === toLine) return [];
	const queue = [{ line: fromLine, path: [] }];
	const visited = new Set([fromLine]);
	while (queue.length) {
		const { line, path } = queue.shift();
		const edges = transitions.get(line);
		if (!edges) continue;
		for (const edge of edges.values()) {
			if (edge.lastSeq <= firstSeq) continue;
			const nextPath = [...path, { from: edge.from, to: edge.to }];
			if (edge.to === toLine) return nextPath;
			if (visited.has(edge.to) || (blocked && blocked.has(edge.to))) continue;
			visited.add(edge.to);
			queue.push({ line: edge.to, path: nextPath });
		}
	}
	return undefined;
}

// Reconstructs the outer repeating cycle passing through `stopLine`, picking
// the deepest active back-jump (to <= from) so an inner loop does not mask it.
function findRepeatingCycle(transitions, stopLine, firstSeq) {
	const backJumps = [];
	for (const [startLine, edges] of transitions) {
		for (const edge of edges.values()) {
			if (edge.lastSeq <= firstSeq || edge.to > edge.from) continue;
			if (startLine === edge.to && startLine !== stopLine) continue;
			backJumps.push({ startLine, edge });
		}
	}
	backJumps.sort((a, b) => (b.edge.from - a.edge.from) || (a.edge.to - b.edge.to));
	for (const { startLine, edge } of backJumps) {
		const before = findTransitionPath(transitions, stopLine, startLine, firstSeq);
		if (!before) continue;
		const used = new Set(before.map(jump => jump.to));
		used.delete(stopLine);
		const after = findTransitionPath(transitions, edge.to, stopLine, firstSeq, used);
		if (!after) continue;
		return [...before, { from: edge.from, to: edge.to }, ...after];
	}
	return undefined;
}

function formatStopLoop(cycle) {
	let topIndex = 0;
	for (let index = 1; index < cycle.length; index++) {
		if (cycle[index].to < cycle[topIndex].to) topIndex = index;
	}
	const jumps = [...cycle.slice(topIndex + 1), ...cycle.slice(0, topIndex + 1)];
	const closing = jumps.at(-1);
	return { top: closing.to, back: closing.from, jumps };
}

// A #3000 block stops the control with the comment as its message.
function describeMacroAlarm(sourceLine) {
	const start = sourceLine.search(/#\s*3000\s*=/);
	const range = start === -1 ? undefined : getCommentRanges(sourceLine).find(item => item.start > start);
	const text = range ? sourceLine.slice(range.start + 1, range.end).trim() : "";
	return text ? metaText("#3000 alarm \"{0}\": the control would alarm and stop here.", text) : metaText("#3000 alarm: the control would alarm and stop here.");
}

// Counts every jump taken (GOTO, WHILE exit, END, a skipped branch): a Map of
// source line to a Map of target line to count.
function recordJump(jumps, lineNumber, targetLine) {
	let targets = jumps.get(lineNumber);
	if (!targets) jumps.set(lineNumber, targets = new Map());
	targets.set(targetLine, (targets.get(targetLine) || 0) + 1);
}

// The executed lines in order, small enough to keep for a million steps. Each
// step is lineNumber * PATH_VARIANTS + variant; variant 0 is the whole source
// line, others index the line's selected branch texts. `straightSteps` is how
// many leading steps ran in plain source order. Immutable once the run ends.
const PATH_VARIANTS = 8;

function makeExecutionPath(initialMacroValues, mainLineCount) {
	return { mainLineCount, steps: [], localChanges: new Map(), systemMacros: new Map(), variants: new Map(), straightSteps: 0, initialMacroValues, index: undefined };
}

// What the step about to be recorded reads that no assignment gave: system variables,
// and macros assumed zero from here on.
function addStepMacros(path, values) {
	if (!path || !values.length) return;
	const step = path.steps.length;
	path.systemMacros.set(step, [...(path.systemMacros.get(step) || []), ...values]);
}

function recordPathStep(path, lineNumber, codeLine, effectiveCodeLine) {
	let variant = 0;
	// A line of another file keeps its text: the document hasn't got it.
	if (effectiveCodeLine !== codeLine || lineNumber >= path.mainLineCount) {
		let texts = path.variants.get(lineNumber);
		if (!texts) path.variants.set(lineNumber, texts = [undefined]);
		variant = texts.indexOf(effectiveCodeLine);
		if (variant < 0) variant = texts.push(effectiveCodeLine) - 1;
	}
	if (path.straightSteps === path.steps.length && lineNumber === path.steps.length && variant === 0) path.straightSteps++;
	path.steps.push(lineNumber * PATH_VARIANTS + variant);
}

// { lineNumber, text }; text is undefined when the whole source line ran.
function getPathStep(path, step) {
	const packed = path.steps[step];
	const variant = packed % PATH_VARIANTS;
	const lineNumber = (packed - variant) / PATH_VARIANTS;
	return { lineNumber, text: variant ? path.variants.get(lineNumber)[variant] : undefined };
}

// One run of a source line in a finished passive trace: { step, occurrence,
// count }, occurrence being 0-based and clamped. Undefined if it never ran.
function getLineOccurrence(trace, lineNumber, occurrence = 0) {
	const path = trace && trace.executionPath;
	if (!path) return undefined;
	const lineOf = packed => Math.floor(packed / PATH_VARIANTS);
	if (!path.index) {
		path.index = new Map();
		path.steps.forEach((packed, step) => {
			const entry = path.index.get(lineOf(packed));
			if (entry) entry.count++;
			else path.index.set(lineOf(packed), { first: step, count: 1 });
		});
	}
	const entry = path.index.get(lineNumber);
	if (!entry) return undefined;
	const wanted = Math.max(0, Math.min(occurrence, entry.count - 1));
	let step = entry.first;
	for (let left = wanted; left > 0;) if (lineOf(path.steps[++step]) === lineNumber) left--;
	return { step, occurrence: wanted, count: entry.count };
}

function recordExecutionEntry(sourceLine, codeLine, effectiveCodeLine, lineNumber, context, macroValuesBeforeLine, control, assignments, termination, call, mainLine, valuesRead, hasArguments) {
	const values = {};
	for (const macro of new Set([
		...getExpressionMacroReferences(codeLine, context.macroValues, context.macroAliases),
		...assignments.map(assignment => assignment.resolvedMacro)
	])) {
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		const value = context.macroValues.get(resolved);
		if (value === null || Number.isFinite(value)) {
			values[macro] = value;
			values[resolved] = value;
		}
	}
	const entry = {
		executionIndex: context.executionEntries.length,
		lineNumber: mainLine,
		...(lineNumber >= context.mainLineCount ? { external: getExternalPlace(lineNumber, context) } : {}),
		...(call ? { call } : {}),
		...(hasArguments ? { hasArguments } : {}),
		sourceLine,
		traceLine: renderTraceLine(effectiveCodeLine.includes("[@") ? renderTouch(sourceLine, context) : sourceLine, context, valuesRead, hasArguments),
		macroValues: values
	};
	if (context.options.includePlaybackData) {
		entry.macroChanges = makeMacroChanges(macroValuesBeforeLine || new Map(), context.macroValues);
		entry.macroDisplayPrecisionChanges = makeMacroDisplayPrecisionChanges(assignments, context.macroAliases);
	}
	if (context.options.includeDecompositionData) {
		entry.codeLine = effectiveCodeLine;
		entry.control = control.detail;
		entry.assignments = assignments;
		entry.termination = termination;
	}
	if (control.detail?.clockWait) entry.clockWait = control.detail.clockWait;
	entry.effectiveCodeLine = effectiveCodeLine;
	context.executionEntries.push(entry);
}

function makeMacroChanges(before, after) {
	const macros = new Set([...before.keys(), ...after.keys()]);
	const changes = [];
	// An empty macro shows no value, like one that isn't set.
	const read = (values, macro) => Number.isFinite(values.get(macro)) ? values.get(macro) : undefined;

	for (const macro of macros) {
		const previous = read(before, macro);
		const current = read(after, macro);
		if (previous !== current) changes.push({ macro, previous, current });
	}

	return changes;
}

function makeMacroDisplayPrecisionChanges(assignments, macroAliases) {
	const precisionByMacro = new Map();

	for (const assignment of assignments) {
		const precision = getExplicitDecimalPrecision(assignment.value);
		const normalized = assignment.macro.startsWith("#[") ? assignment.resolvedMacro : normalizeMacro(assignment.macro);
		if (!normalized) continue;
		const resolved = resolveMacroAlias(normalized, macroAliases);
		precisionByMacro.set(normalized, precision);
		precisionByMacro.set(resolved, precision);
	}

	return [...precisionByMacro].map(([macro, precision]) => ({ macro, precision }));
}

function getExplicitDecimalPrecision(expression) {
	let precision = 0;

	for (const match of String(expression || "").matchAll(/(?:\d+\.(\d*)|\.(\d+))(?:[Ee][-+]?\d+)?/g)) {
		precision = Math.max(precision, (match[1] || match[2] || "").length);
	}

	return Math.min(6, precision);
}

// A skip move's touch, (TOUCH [@#26]), with its value.
function renderTouch(line, context) {
	const found = findCommentValue(line);
	const match = found && /^(\s*[XYZ]?\s*)(.*#.*)$/i.exec(found.text);
	const value = match ? evaluateNumericExpression(`[${match[2]}]`, context.macroValues, context.macroAliases) : NaN;
	return Number.isFinite(value) ? line.slice(0, found.start) + appendTraceNumber(match[1], value) + line.slice(found.end) : line;
}

// With `valuesRead`, an assignment keeps the macro it sets and shows what it read:
// #1=4+1. With `hasArguments`, the words after a macro call aren't the machine's.
function renderTraceLine(line, context, valuesRead, hasArguments = false) {
	const source = String(line || "");
	const semicolon = context.semicolonComments ? findBlockSemicolon(source) : -1;
	const text = semicolon === -1 ? source : source.slice(0, semicolon);
	const commentRanges = getCommentRanges(text).sort((left, right) => left.start - right.start);
	const parts = [];
	const assignment = { valuesRead, target: undefined, setBefore: new Set(), hasArguments };
	let cursor = 0;

	for (const range of commentRanges) {
		parts.push(renderTraceCodeSegment(text.slice(cursor, range.start), context, assignment));
		parts.push(text.slice(range.start, range.end + 1));
		cursor = range.end + 1;
	}

	parts.push(renderTraceCodeSegment(text.slice(cursor), context, assignment));
	if (semicolon !== -1) parts.push(source.slice(semicolon));
	return parts.join("");
}

function renderTraceCodeSegment(segment, context, assignment) {
	const { macroAliases } = context;
	let result = "";
	let cursor = 0;

	while (cursor < segment.length) {
		const macro = readMacroToken(segment, cursor);
		if (macro && assignment.valuesRead && /^\s*=/.test(segment.slice(macro.end))) {
			if (assignment.target) assignment.setBefore.add(assignment.target);
			assignment.target = resolveMacroReference(macro.text, assignment.valuesRead, macroAliases);
			result += macro.text;
			cursor = macro.end;
			continue;
		}
		if (assignment.target) {
			if (segment[cursor] === ";") {
				assignment.setBefore.add(assignment.target);
				assignment.target = undefined;
			}
			const token = macro || (segment[cursor] === "[" ? readBracketToken(segment, cursor) : undefined);
			const text = token ? token.text : segment[cursor];
			result += token ? renderAssignedValue(text, context, assignment) : text;
			cursor += text.length;
			continue;
		}
		if (macro && isVacantMacro(macro.text, context.macroValues, context.macroAliases) && /[A-Za-z]\s*[-+]?$/.test(result)) {
			// An address with an empty macro is ignored.
			result = result.replace(/[A-Za-z]\s*[-+]?$/, "");
			cursor = macro.end;
			continue;
		}
		if (macro) {
			const value = evaluateNumericExpression(macro.text, context.macroValues, context.macroAliases);
			result = Number.isFinite(value) ? appendTraceNumber(result, value) : result + macro.text;
			cursor = macro.end;
			continue;
		}
		if (segment[cursor] === "[") {
			const token = readBracketToken(segment, cursor);
			if (token) {
				const letter = !assignment.hasArguments && /(?<![A-Za-z])(,?\s*[A-Za-z])\s*[-+]?$/.exec(result)?.[1].replace(/\s/g, "").toUpperCase();
				const value = evaluateWordValue(letter, token.text, context.macroValues, context.macroAliases);
				result = Number.isFinite(value) ? appendTraceNumber(result, value) : result + token.text;
				cursor = token.end;
				continue;
			}
		}

		result += segment[cursor++];
	}

	return result;
}

// A macro set earlier in the line, or an empty one, stays as written.
function renderAssignedValue(text, { macroAliases }, { valuesRead, setBefore }) {
	const isSet = setBefore.size && getExpressionMacroReferences(text, valuesRead, macroAliases).some(macro => setBefore.has(resolveMacroAlias(macro, macroAliases)));
	const value = isSet || isVacantMacro(text, valuesRead, macroAliases) ? NaN : evaluateNumericExpression(text, valuesRead, macroAliases);
	return Number.isFinite(value) ? formatTraceNumber(value) : text;
}

// The sign before a macro becomes part of its value: X-#1 is X10 when #1 is -10.
function appendTraceNumber(text, value) {
	const signed = text.match(/[A-Za-z]\s*([-+])$/);
	return signed ? text.slice(0, -1) + formatTraceNumber(signed[1] === "-" ? -value : value) : text + formatTraceNumber(value);
}

function formatTraceNumber(value) {
	return Number(value.toFixed(6)).toString();
}

const EMPTY_LINE_SYNTAX = Object.freeze({});

// A line's control-flow syntax never changes during a trace; parse it once.
function getLineSyntax(context, lineNumber, codeLine) {
	let syntax = context.lineSyntax && context.lineSyntax[lineNumber];
	if (syntax) return syntax;
	if (!/IF|DO|GOTO|ELSE|END/i.test(codeLine)) {
		syntax = EMPTY_LINE_SYNTAX;
	} else {
		const ifGoto = findIfGoto(codeLine);
		syntax = {
			ifGoto,
			gotoTarget: ifGoto ? ifGoto.target : readGotoTarget(maskBlockSkipPrefix(codeLine)),
			ifThen: findIfThen(codeLine),
			blockElse: findBlockElse(codeLine),
			blockEnd: findBlockEnd(codeLine),
			whileStart: findWhileStart(codeLine),
			loopEnd: findLoopEnd(codeLine)
		};
	}
	if (context.lineSyntax) context.lineSyntax[lineNumber] = syntax;
	return syntax;
}

function executeControlLine(codeLine, lineNumber, context) {
	const syntax = getLineSyntax(context, lineNumber, codeLine);
	const ifGoto = syntax.ifGoto;
	const gotoTarget = syntax.gotoTarget;
	if (gotoTarget !== undefined) {
		const condition = ifGoto && evaluateConditionDetails(ifGoto.condition, lineNumber, context);
		let taken = !condition || condition.value;
		let jump = taken ? resolveGoto(gotoTarget, lineNumber, context) : undefined;
		// IF[#3001 LT 60000]GOTO 10 back to N10: the pass before it was the one to run.
		const clockWait = condition && jump?.targetLine <= lineNumber && readClockWait(condition, jump.targetLine, lineNumber, context);
		if (clockWait) {
			noteClockWait(clockWait, lineNumber, context);
			taken = false;
			jump = undefined;
		}
		const target = jump?.target ?? gotoTarget;
		return {
			handled: true,
			nextLine: jump?.targetLine,
			flowError: jump?.invalid,
			effectiveCodeLine: "",
			detail: condition
				? { kind: "ifGoto", condition, body: `GOTO ${target}`, target, taken, ...(clockWait ? { clockWait } : {}) }
				: { kind: "goto", target, targetLine: jump.targetLine }
		};
	}

	const ifThen = syntax.ifThen;
	if (ifThen) {
		const condition = evaluateConditionDetails(ifThen.condition, lineNumber, context);
		if (ifThen.isBlock) {
			const structure = context.conditionalStructures.blocks.get(lineNumber);
			if (!structure) {
				return {
					handled: true,
					effectiveCodeLine: "",
					detail: { kind: "ifBlock", condition, body: "", taken: condition.value, invalid: true }
				};
			}
			// A GOTO out of the branch leaves it open; coming back starts it again.
			context.conditionalStack = context.conditionalStack.filter(frame => frame.startLine !== lineNumber);
			if (condition.value) {
				context.conditionalStack.push({ startLine: lineNumber, endLine: structure.endLine });
			}
			return {
				handled: true,
				nextLine: condition.value ? undefined : (structure.elseLine === undefined ? structure.endLine + 1 : structure.elseLine),
				effectiveCodeLine: "",
				detail: { kind: "ifBlock", condition, body: "", taken: condition.value, elseLine: structure.elseLine, endLine: structure.endLine }
			};
		}
		const body = condition.value ? ifThen.thenBody : ifThen.elseBody;
		const jump = body && readGotoTarget(body) !== undefined ? resolveGoto(readGotoTarget(body), lineNumber, context) : undefined;
		if (jump) return makeJump(jump, { kind: "ifThen", condition, body: `GOTO ${jump.target ?? readGotoTarget(body)}`, taken: condition.value });
		const assignments = body ? applyAssignments(body, lineNumber, context) : [];
		return {
			handled: true,
			assignments,
			terminal: Boolean(body) && isMacroAlarmLine(body),
			effectiveCodeLine: body || "",
			detail: { kind: "ifThen", condition, body, taken: condition.value }
		};
	}

	const blockElse = syntax.blockElse;
	if (blockElse) {
		const structure = context.conditionalStructures.elses.get(lineNumber);
		if (!structure) {
			return { handled: true, effectiveCodeLine: "", detail: { kind: "else", invalid: true } };
		}
		const openIndex = context.conditionalStack.findLastIndex(frame => frame.startLine === structure.startLine);
		if (openIndex !== -1) {
			context.conditionalStack.splice(openIndex, 1);
			return {
				handled: true,
				nextLine: structure.endLine + 1,
				effectiveCodeLine: "",
				detail: { kind: "else", body: blockElse.body, endLine: structure.endLine, skipped: true }
			};
		}
		const elseTarget = readGotoTarget(blockElse.body);
		if (elseTarget !== undefined) {
			const jump = resolveGoto(elseTarget, lineNumber, context);
			return makeJump(jump, { kind: "goto", target: jump.target, targetLine: jump.targetLine });
		}
		const assignments = blockElse.body ? applyAssignments(blockElse.body, lineNumber, context) : [];
		return {
			handled: true,
			assignments,
			terminal: Boolean(blockElse.body) && isMacroAlarmLine(blockElse.body),
			effectiveCodeLine: blockElse.body,
			detail: { kind: "else", body: blockElse.body, endLine: structure.endLine }
		};
	}

	const blockEnd = syntax.blockEnd;
	if (blockEnd) {
		const openIndex = context.conditionalStack.findLastIndex(frame => frame.endLine === lineNumber);
		if (openIndex !== -1) context.conditionalStack.splice(openIndex, 1);
		return { handled: true, effectiveCodeLine: "", detail: { kind: "endif" } };
	}

	const whileStart = syntax.whileStart;
	if (whileStart) {
		const condition = whileStart.condition === undefined ? ALWAYS : evaluateConditionDetails(whileStart.condition, lineNumber, context);
		const isNextPass = context.passEndedFor === lineNumber;
		context.passEndedFor = undefined;
		const lastLine = isNextPass && condition.value ? findMatchingEnd(context.document, lineNumber, whileStart.doNumber, context.maskedLines) : undefined;
		const clockWait = lastLine !== undefined && readClockWait(condition, lineNumber + 1, lastLine, context);
		if (clockWait) {
			noteClockWait(clockWait, lineNumber, context);
			context.whileConditionInputs.delete(lineNumber);
			return {
				handled: true,
				nextLine: lastLine + 1,
				effectiveCodeLine: "",
				detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: false, clockWait }
			};
		}
		if (condition.value && isRunawayWhile(lineNumber, whileStart, condition, context)) {
			const inputs = [...new Set(Object.keys(condition.macroValues).map(macro => resolveMacroAlias(macro, context.macroAliases)))].join(", ");
			addProblem(context, lineNumber, condition === ALWAYS
				? metaText("This DO{0} loop can never end: it has no WHILE, and nothing inside the loop jumps out.", whileStart.doNumber)
				: metaText("This WHILE loop can never end: its condition reads {0}, which the loop doesn't change, and nothing inside the loop jumps out.", inputs));
			return {
				handled: true,
				repeating: true,
				effectiveCodeLine: "",
				detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: true }
			};
		}
		if (!condition.value) context.whileConditionInputs.delete(lineNumber);
		// As for an IF: a GOTO out of the loop leaves it open.
		context.loopStack = context.loopStack.filter(loop => loop.startLine !== lineNumber);
		if (condition.value) {
			context.loopStack.push({ doNumber: whileStart.doNumber, startLine: lineNumber });
			return {
				handled: true,
				effectiveCodeLine: "",
				detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: true }
			};
		}
		const endLine = findMatchingEnd(context.document, lineNumber, whileStart.doNumber, context.maskedLines);
		if (endLine === undefined) {
			addProblem(context, lineNumber, metaText("Could not find matching END{0}.", whileStart.doNumber));
			return {
				handled: true,
				detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: false }
			};
		}
		return {
			handled: true,
			nextLine: endLine + 1,
			effectiveCodeLine: "",
			detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: false }
		};
	}

	const loopEnd = syntax.loopEnd;
	if (loopEnd) {
		const loop = findOpenLoop(context.loopStack, loopEnd.doNumber);
		if (!loop) {
			addProblem(context, lineNumber, metaText("END{0} has no active WHILE DO{0}.", loopEnd.doNumber));
			return { handled: true, effectiveCodeLine: "", detail: { kind: "loopEnd", doNumber: loopEnd.doNumber } };
		}
		context.loopStack.splice(context.loopStack.indexOf(loop), 1);
		context.passEndedFor = loop.startLine;
		return {
			handled: true,
			nextLine: loop.startLine,
			effectiveCodeLine: "",
			detail: { kind: "loopEnd", doNumber: loopEnd.doNumber, targetLine: getFileLine(loop.startLine, context) }
		};
	}

	return { handled: false, detail: undefined };
}

// A GOTO after THEN or ELSE.
function makeJump({ targetLine, invalid }, detail) {
	return { handled: true, nextLine: targetLine, flowError: invalid, effectiveCodeLine: "", detail };
}

function applyAssignments(codeLine, lineNumber, context) {
	const assignments = [];
	for (const assignment of findMacroAssignments(codeLine)) {
		if (assignment.macro.startsWith("#[")) {
			assumeUnknownMacros(assignment.macro.slice(2, -1), lineNumber, context);
		}
		const resolved = resolveMacroReference(assignment.macro, context.macroValues, context.macroAliases);
		if (!resolved) {
			addProblem(context, lineNumber, metaText("Could not resolve assignment target {0}.", assignment.macro));
			continue;
		}
		if (lineNumber < context.firstExecutableLine && context.initialOverrides.has(resolved)) {
			continue;
		}
		const value = evaluateExpression(assignment.value, lineNumber, context);
		// A copy of a macro that may be empty may be empty too.
		const isAssumed = isAssumedMacro(assignment.value, context);
		setMacroValue(context.macroValues, assignment.macro.startsWith("#[") ? resolved : assignment.macro, value, context.macroAliases);
		if (isAssumed) context.assumedMacros.add(resolved);
		else context.assumedMacros.delete(resolved);
		assignments.push({ macro: assignment.macro, value: assignment.value, resolvedValue: value, resolvedMacro: resolved });
	}
	return assignments;
}

function readDocumentLines(document) {
	return Array.from({ length: document.lineCount }, (_, lineNumber) => document.lineAt(lineNumber).text);
}

function getMaskedLines(document) {
	return maskProgramLines(readDocumentLines(document), getSemicolonMode(document) === "comment");
}

// As the motion engine masks them, so what a comment says of a block's motion (a
// skip move's touch) is part of the block. Deleted blocks are the pass's own.
function maskTraceLines(lines, document) {
	const options = { ...getMotionOptions(document), blockDelete: false };
	return lines.map(line => maskCodeLine(line, options));
}

// Where the header ends. A code can follow another word directly (N10G90), and a macro
// name such as #m6_depth is none.
function findFirstExecutableGMLine(document, maskedLines = getMaskedLines(document)) {
	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		if (/(?<![A-Za-z_])[GM]\d/i.test(maskedLines[lineNumber].replace(MACRO_REGEX, " "))) {
			return lineNumber;
		}
	}
	return document.lineCount;
}

function evaluateConditionDetails(conditionText, lineNumber, context) {
	assumeUnknownMacros(conditionText, lineNumber, context);
	const result = evaluateConditionExpression(conditionText, context);
	if (result.error) {
		addProblem(context, lineNumber, metaText("Couldn't evaluate the condition {0}: {1}. KAIJU treats it as false.", String(conditionText).trim(), result.error));
	}
	return {
		text: conditionText,
		value: result.value,
		...(result.error ? { error: result.error } : {}),
		macroValues: captureExpressionMacroValues(conditionText, context)
	};
}

// FANUC conditions: comparisons (EQ NE GT GE LT LE) joined by AND, OR and XOR,
// with or without spaces (IF[#1EQ1]...) and with or without brackets around each
// comparison. Here AND/OR/XOR are logical and bind more loosely than comparisons:
// OR and XOR loosest, then AND. Returns { value, error? }.
function evaluateConditionExpression(conditionText, context, depth = 0) {
	if (depth > 64) return { value: false, error: metaText("the condition is nested too deeply") };
	const expression = stripBalancedOuterBrackets(conditionText);
	for (const keywords of [["OR", "XOR"], ["AND"]]) {
		const parts = splitTopLevelConditionWords(expression, keywords);
		if (!parts) continue;
		let { value, error } = evaluateConditionExpression(parts[0].text, context, depth + 1);
		for (const part of parts.slice(1)) {
			const next = evaluateConditionExpression(part.text, context, depth + 1);
			error = error || next.error;
			value = part.operator === "AND" ? value && next.value
				: part.operator === "OR" ? value || next.value
					: value !== next.value;
		}
		return { value, error };
	}
	const comparison = splitTopLevelComparison(expression);
	if (comparison && comparison.error) return { value: false, error: comparison.error };
	if (!comparison) {
		const result = explainNumericExpression(expression, context.macroValues, context.macroAliases);
		return result.error
			? { value: false, error: describeNumericExpressionError(result.error) }
			: { value: result.value !== 0 };
	}
	if (comparison.operator === "EQ" || comparison.operator === "NE") {
		// Only these two tell an empty macro from zero. A macro KAIJU had to assume
		// could be either, so it matches both.
		const [leftEmpty, rightEmpty] = [comparison.left, comparison.right].map(text => isVacantMacro(text, context.macroValues, context.macroAliases));
		if (leftEmpty || rightEmpty) {
			const equal = (leftEmpty || isAssumedMacro(comparison.left, context)) && (rightEmpty || isAssumedMacro(comparison.right, context));
			return { value: equal === (comparison.operator === "EQ") };
		}
	}
	const left = explainNumericExpression(comparison.left, context.macroValues, context.macroAliases);
	const right = explainNumericExpression(comparison.right, context.macroValues, context.macroAliases);
	const failure = left.error || right.error;
	if (failure) return { value: false, error: describeNumericExpressionError(failure) };
	return { value: compareValues(left.value, right.value, comparison.operator, context.options.comparisonTolerance) };
}

function isAssumedMacro(text, context) {
	const macro = resolveMacroReference(stripBalancedOuterBrackets(text), context.macroValues, context.macroAliases);
	return macro !== undefined && context.assumedMacros.has(macro);
}

const CONDITION_COMPARISONS = new Set(["EQ", "NE", "GT", "GE", "LT", "LE"]);

const CONDITION_WORD_TOKEN = /[A-Za-z_]+/y;

// Letter runs outside macro names, with their bracket depth. Compact FANUC
// text such as #1EQ1, #1LTABS[#2] or [#2]LT3AND#4GE5 yields EQ, LT, AND and GE.
const scanConditionWords = memoizeByText(expression => {
	const words = [];
	let depth = 0;
	for (let index = 0; index < expression.length;) {
		const char = expression[index];
		if (char === "#") {
			const token = readMacroToken(expression, index);
			index = token ? token.end : index + 1;
			continue;
		}
		if (char === "[") { depth++; index++; continue; }
		if (char === "]") { depth = Math.max(0, depth - 1); index++; continue; }
		CONDITION_WORD_TOKEN.lastIndex = index;
		const run = CONDITION_WORD_TOKEN.exec(expression);
		if (run) {
			const length = getJoinedOperatorLength(run[0], expression, index + run[0].length) || run[0].length;
			words.push({ word: run[0].slice(0, length).toUpperCase(), start: index, end: index + length, depth });
			index += length;
			continue;
		}
		index++;
	}
	return words;
});

function splitTopLevelConditionWords(expression, keywords) {
	const splits = scanConditionWords(expression).filter(word => word.depth === 0 && keywords.includes(word.word));
	if (!splits.length) return undefined;
	const parts = [];
	let start = 0;
	let operator;
	for (const split of splits) {
		parts.push({ operator, text: expression.slice(start, split.start).trim() });
		operator = split.word;
		start = split.end;
	}
	parts.push({ operator, text: expression.slice(start).trim() });
	return parts;
}

const splitTopLevelComparison = memoizeByText(expression => {
	const comparisons = scanConditionWords(expression).filter(word => word.depth === 0 && CONDITION_COMPARISONS.has(word.word));
	if (!comparisons.length) return undefined;
	if (comparisons.length > 1) {
		return { error: metaText("it has more than one comparison without brackets or AND/OR between them") };
	}
	const [comparison] = comparisons;
	return {
		left: expression.slice(0, comparison.start).trim(),
		operator: comparison.word,
		right: expression.slice(comparison.end).trim()
	};
});

const stripBalancedOuterBrackets = memoizeByText(text => {
	const trimmed = String(text || "").trim();
	if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return trimmed;
	const closeFor = new Map();
	const stack = [];
	for (let index = 0; index < trimmed.length; index++) {
		const char = trimmed[index];
		if (char === "[") stack.push(index);
		else if (char === "]" && stack.length) closeFor.set(stack.pop(), index);
	}
	let left = 0;
	let right = trimmed.length - 1;
	while (left < right && trimmed[left] === "[" && closeFor.get(left) === right) {
		left++;
		right--;
		while (left <= right && /\s/.test(trimmed[left])) left++;
		while (right >= left && /\s/.test(trimmed[right])) right--;
	}
	return trimmed.slice(left, right + 1);
});

// Assignment values. A value KAIJU can't evaluate leaves the macro vacant and
// records why; division by zero also stops execution, as the control alarms.
function evaluateExpression(expression, lineNumber, context) {
	// #i = #0, or another empty macro, empties #i rather than making it zero.
	if (isVacantMacro(expression, context.macroValues, context.macroAliases)) return null;
	assumeUnknownMacros(expression, lineNumber, context);
	const result = explainNumericExpression(expression, context.macroValues, context.macroAliases);
	if (!result.error) return result.value;
	const text = String(expression).trim();
	if (result.error.code === "divideByZero") {
		const message = metaText("Division by zero in {0}: the control would alarm and stop here.", text);
		addProblem(context, lineNumber, message);
		context.pendingAlarmReason = message;
		return NaN;
	}
	addProblem(context, lineNumber, metaText("Couldn't evaluate {0}: {1}. The macro is left without a value.", text, describeNumericExpressionError(result.error)));
	return NaN;
}

// Whether the program needs its modes and position followed. A program in another
// file can read them too, and by then it is too late to start.
function readsSystemMacros({ maskedLines, programs, callSettings, macroAliases }) {
	return maskedLines.some(line => {
		if (namesSystemMacro(line, macroAliases)) return true;
		const call = readCall(line, callSettings);
		return call !== undefined && call.program !== undefined && !programs.some(program => program.number === Number(call.program));
	});
}

// Gives the system variables a line reads the values they have before it. One
// KAIJU can't know is empty, so a block that restores a mode (G#1) changes none.
function setSystemMacros(codeLine, lineNumber, context) {
	return refreshSystemMacros(codeLine, context.macroValues, context.macroAliases, macro => {
		const value = context.systemReader.read(macro);
		const known = Number.isFinite(value);
		// A value the user or a header comment gave.
		if (!known && !context.systemMacros.has(macro) && Number.isFinite(context.macroValues.get(macro))) return undefined;
		context.systemMacros.add(macro);
		if (known) return value;
		addAssumption(macro, lineNumber, context);
		const empty = getEmptyMacroValue(context.macroValues);
		if (empty === null) context.assumedEmpty.add(macro);
		return empty;
	});
}

function addAssumption(macro, lineNumber, context) {
	if (!context.assumptions.has(macro)) context.assumptions.set(macro, new Set());
	const lines = context.assumptions.get(macro), mainLine = getMainLine(lineNumber, context);
	if (lineNumber >= context.mainLineCount && !lines.has(mainLine)) context.assumptionPlaces.set(`${mainLine}:${macro}`, getExternalPlace(lineNumber, context));
	lines.add(mainLine);
}

// Where a trace first read an assumed macro on one of its lines, as in an entry:
// { lineNumber, external }, with `external` for a line of a file called there.
function getAssumptionPlace(trace, macro, lineNumber) {
	return { lineNumber, external: trace.assumptionPlaces.get(`${lineNumber}:${macro}`) };
}

// The macros a trace had to assume a value for: { zero, empty }.
// Why a trace gave no full run, for the reports that then show the program as written:
// lines such as "Trace stopped at line 9: ...".
function describeTraceStop(trace) {
	const { zero, empty } = getAssumedMacros(trace);
	return [
		trace.stop ? metaText("Trace stopped at line {0}: {1}", trace.stop.line + 1, trace.stop.message) : metaText("Trace is {0}.", trace.status),
		...(zero.length ? [metaText("Assumed zero: {0}.", zero.join(", "))] : []),
		...(empty.length ? [metaText("Unknown system variables, read as empty: {0}.", empty.join(", "))] : [])
	];
}

function getAssumedMacros(trace) {
	const names = [...trace.assumptions.keys()];
	return { zero: names.filter(macro => !trace.assumedEmpty.has(macro)), empty: names.filter(macro => trace.assumedEmpty.has(macro)) };
}

function assumeUnknownMacros(expression, lineNumber, context) {
	forEachMacroRead(expression, context.macroValues, context.macroAliases, macro => {
		// #0 is vacant by definition, never an unknown input.
		if (macro === "#0") return;
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		const value = context.macroValues.has(resolved) ? context.macroValues.get(resolved) : context.macroValues.get(macro);
		if (value === null || Number.isFinite(value)) return;
		setMacroValue(context.macroValues, macro, 0, context.macroAliases);
		addStepMacros(context.path, [[resolved, 0]]);
		context.assumedMacros.add(resolved);
		addAssumption(resolved, lineNumber, context);
	});
}

function captureExpressionMacroValues(expression, context) {
	const values = {};
	for (const macro of getExpressionMacroReferences(expression, context.macroValues, context.macroAliases)) {
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		const value = context.macroValues.get(resolved);
		if (value === null || Number.isFinite(value)) {
			values[macro] = value;
			values[resolved] = value;
		}
	}
	return values;
}

function recordLineMacroValues(codeLine, lineNumber, context, assignments = []) {
	for (const { resolved, key } of getLineHistoryTargets(codeLine, lineNumber, context, assignments)) {
		const value = context.macroValues.get(resolved);
		if (value !== null && !Number.isFinite(value)) {
			continue;
		}
		const history = context.lineMacroHistories.get(key) || { count: 0, values: [] };
		history.count++;
		if (history.count <= 10) {
			history.values.push(value);
		} else if (history.count === 11) {
			history.first = history.values.slice(0, 5);
			[history.beforeLast, ...history.last] = history.values.slice(-5);
			history.last.push(value);
			delete history.values;
		} else {
			history.beforeLast = history.last.shift();
			history.last.push(value);
		}
		context.lineMacroHistories.set(key, history);
	}
}

const NO_HISTORY_TARGETS = Object.freeze([]);

// The macros whose values a line records. Worked out once per line, unless an
// indirect macro (#[...]) or an unlisted assignment target makes it vary.
function getLineHistoryTargets(codeLine, lineNumber, context, assignments) {
	let plan = context.historyPlans.get(lineNumber);
	if (!plan) {
		if (!assignments.length && !codeLine.includes("#")) return NO_HISTORY_TARGETS;
		const reads = getDirectMacroReads(codeLine);
		const names = reads && new Set(reads.map(macro => resolveMacroAlias(macro, context.macroAliases)));
		plan = names
			? { names, targets: makeHistoryTargets(names, lineNumber, context) }
			: { names: undefined };
		context.historyPlans.set(lineNumber, plan);
	}
	if (plan.names && assignments.every(assignment => plan.names.has(assignment.resolvedMacro))) return plan.targets;
	return makeHistoryTargets(new Set([
		...(plan.names || getExpressionMacroReferences(codeLine, context.macroValues, context.macroAliases)),
		...assignments.map(assignment => assignment.resolvedMacro)
	]), lineNumber, context);
}

// Once for a macro written both as a name and as its number.
function makeHistoryTargets(macros, lineNumber, context) {
	const names = new Set([...macros].map(macro => resolveMacroAlias(macro, context.macroAliases)));
	return [...names].map(resolved => ({ resolved, key: `${lineNumber}:${resolved}` }));
}

function getMacroHistory(trace, lineNumber, macro, macroAliases = new Map()) {
	if (!trace || !trace.lineMacroHistories) {
		return undefined;
	}
	const resolved = resolveMacroAlias(normalizeMacro(macro), macroAliases);
	return trace.lineMacroHistories.get(`${lineNumber}:${resolved}`);
}

function findIfGoto(codeLine) {
	const statement = readConditionalStatement(codeLine, "IF");
	const target = statement && readGotoTarget(statement.rest);
	return target === undefined ? undefined : { condition: statement.condition, target };
}

function findIfThen(codeLine) {
	const statement = readConditionalStatement(codeLine, "IF");
	const match = statement && statement.rest.match(/^\s*THEN([\s\S]*)$/i);
	if (!match) return undefined;
	const branches = splitInlineElse(match[1]);
	return {
		condition: statement.condition,
		thenBody: branches.thenBody,
		elseBody: branches.elseBody,
		isBlock: !branches.thenBody && branches.elseBody === undefined
	};
}

function splitInlineElse(body) {
	const elseIndex = findTopLevelKeyword(body, "ELSE");
	if (elseIndex === -1) return { thenBody: trimBranch(body), elseBody: undefined };
	return {
		thenBody: trimBranch(body.slice(0, elseIndex)),
		elseBody: trimBranch(body.slice(elseIndex + 4))
	};
}

// A ";" alone only ends the block: THEN; has no body.
function trimBranch(text) {
	return /[^;\s]/.test(text) ? text.trim() : "";
}

function findTopLevelKeyword(text, keyword) {
	let depth = 0;
	for (let index = 0; index <= text.length - keyword.length; index++) {
		if (text[index] === "[") depth++;
		else if (text[index] === "]") depth = Math.max(0, depth - 1);
		if (depth !== 0 || text.slice(index, index + keyword.length).toUpperCase() !== keyword) continue;
		// Compact text such as THEN#2=5ELSE#2=6 or ELSEG0 works. ELSEIF isn't read.
		if (!/[A-Za-z_#]/.test(text[index - 1] || "") && !(keyword === "ELSE" ? /^(?:IF|_)/i : /^_/).test(text.slice(index + keyword.length))) return index;
	}
	return -1;
}

function findBlockElse(codeLine) {
	const match = maskBlockSkipPrefix(codeLine).match(/^\s*(?:N\d+\s*)?ELSE(?!IF|_)([\s\S]*)$/i);
	return match ? { body: trimBranch(match[1]), start: match.index, end: match.index + 4 } : undefined;
}

function findBlockEnd(codeLine) {
	const match = maskBlockSkipPrefix(codeLine).match(/^\s*(?:N\d+\s*)?ENDIF\b/i);
	return match ? { start: match.index, end: match.index + match[0].length } : undefined;
}

function buildConditionalStructures(document, maskedLines = getMaskedLines(document)) {
	const blocks = new Map();
	const elses = new Map();
	const problems = [];
	const stack = [];

	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		const codeLine = maskedLines[lineNumber];
		if (!/IF|ELSE|END/i.test(codeLine)) continue;
		const ifThen = findIfThen(codeLine);
		if (ifThen && ifThen.isBlock) {
			stack.push({ lineNumber, elseLine: undefined });
			continue;
		}
		const blockElse = findBlockElse(codeLine);
		if (blockElse) {
			const open = stack[stack.length - 1];
			if (!open) {
				problems.push({ lineNumber, message: metaText("ELSE has no matching IF THEN before it.") });
			} else if (open.elseLine !== undefined) {
				problems.push({ lineNumber, message: metaText("IF THEN block already has an ELSE.") });
			} else {
				open.elseLine = lineNumber;
			}
			continue;
		}
		const blockEnd = findBlockEnd(codeLine);
		if (!blockEnd) continue;
		const open = stack.pop();
		if (!open) {
			problems.push({ lineNumber, message: metaText("ENDIF has no matching IF THEN before it.") });
			continue;
		}
		const structure = { startLine: open.lineNumber, elseLine: open.elseLine, endLine: lineNumber };
		blocks.set(open.lineNumber, structure);
		if (open.elseLine !== undefined) elses.set(open.elseLine, structure);
	}

	for (const open of stack) {
		problems.push({ lineNumber: open.lineNumber, message: metaText("IF THEN has no matching ENDIF.") });
	}
	return { blocks, elses, problems };
}

function readGotoTarget(codeLine) {
	const statement = codeLine.match(/^\s*(?:N\d+\s*)?GOTO\s*([^;]*)/i);
	if (!statement) return undefined;
	const target = statement[1].trim();
	if (target.startsWith("#") || target.startsWith("[")) return target;
	return target.match(/^N?(\d+)/i)?.[1];
}

// The condition of a DO without WHILE: it repeats until something jumps out.
const ALWAYS = Object.freeze({ text: "", value: true, macroValues: Object.freeze({}) });

function findWhileStart(codeLine) {
	if (!/DO/i.test(codeLine)) return undefined;
	const statement = readConditionalStatement(codeLine, "WHILE");
	const match = statement
		? statement.rest.match(/^\s*DO\s*(\d+)/i)
		: maskBlockSkipPrefix(codeLine).match(/^\s*(?:N\d+\s*)?DO\s*(\d+)/i);
	return match ? { condition: statement && statement.condition, doNumber: match[1] } : undefined;
}

function findLoopEnd(codeLine) {
	// Letters-only boundary: N20END1 is a loop end; a macro alias such as
	// #LEGEND1 is not.
	const match = codeLine.match(/(?:^|[^A-Za-z_#])END\s*(\d+)/i);
	return match ? { doNumber: match[1] } : undefined;
}

// Recognize optional-block prefixes of blocks that run, without changing source
// offsets (deleted blocks are already masked). Division elsewhere is untouched.
function maskBlockSkipPrefix(codeLine) {
	return String(codeLine || "").replace(/^\s*(?:N\d+\s*)?\/[1-9]?(?!\d)\s*/i,
		prefix => " ".repeat(prefix.length));
}

// Letters-only boundaries so N10IF[...] is found, but not a macro alias such
// as #MODIFY or #STOPWHILE.
const CONDITIONAL_KEYWORD_PATTERNS = Object.freeze({
	IF: /(?:^|[^A-Za-z_#])IF(?![A-Za-z_])/i,
	WHILE: /(?:^|[^A-Za-z_#])WHILE(?![A-Za-z_])/i
});

function readConditionalStatement(codeLine, keyword) {
	codeLine = maskBlockSkipPrefix(codeLine);
	const keywordMatch = codeLine.match(CONDITIONAL_KEYWORD_PATTERNS[keyword]);
	if (!keywordMatch) {
		return undefined;
	}
	const conditionStart = skipWhitespace(codeLine, keywordMatch.index + keywordMatch[0].length);
	const condition = readBracketToken(codeLine, conditionStart);
	return condition ? { condition: condition.text, rest: codeLine.slice(condition.end) } : undefined;
}

function findMatchingEnd(document, startLine, doNumber, maskedLines) {
	let depth = 0;
	const lineCount = maskedLines ? maskedLines.length : document.lineCount;
	for (let lineNumber = startLine + 1; lineNumber < lineCount; lineNumber++) {
		const line = maskedLines ? maskedLines[lineNumber] : maskProtectedRanges(document.lineAt(lineNumber).text);
		const nested = findWhileStart(line);
		const end = findLoopEnd(line);
		if (nested && nested.doNumber === doNumber) {
			depth++;
		} else if (end && end.doNumber === doNumber) {
			if (depth === 0) {
				return lineNumber;
			}
			depth--;
		}
	}
	return undefined;
}

// The control's clocks: milliseconds and hours.
const CLOCK_MACROS = new Set(["#3001", "#3002"]);

// The clock a loop waits for: its condition reads one, and nothing on the loop's lines
// changes what the condition reads. Undefined for any other loop.
function readClockWait(condition, startLine, endLine, context) {
	const inputs = Object.keys(condition.macroValues).map(macro => resolveMacroAlias(macro, context.macroAliases));
	const clock = inputs.find(macro => CLOCK_MACROS.has(macro));
	if (!clock || context.modalCalls.length || inputs.some(isSystemMacro)) return undefined;
	const lines = context.maskedLines.slice(startLine, endLine);
	const targets = lines.flatMap(line => findMacroAssignments(line)).map(({ macro }) => macro.startsWith(ANY_MACRO) ? ANY_MACRO : resolveMacroAlias(macro, context.macroAliases));
	return targets.some(macro => macro === ANY_MACRO || inputs.includes(macro)) ? undefined : clock;
}

function noteClockWait(clock, lineNumber, context) {
	addProblem(context, lineNumber, metaText("This loop waits for the control's clock, {0}. KAIJU runs it once and goes on, so the time isn't complete.", clock), "clockWait");
}

// A WHILE whose condition inputs are unchanged since its previous pass, and
// whose body never sets one and has no way out (GOTO, alarm, program end),
// repeats forever. Catch that on the second pass instead of running to the step
// limit, which is the usual state of a loop that is still being written.
function isRunawayWhile(lineNumber, whileStart, condition, context) {
	const inputs = Object.entries(condition.macroValues);
	if (inputs.length && canInputsChange(inputs, lineNumber, whileStart.doNumber, context)) return false;
	if (inputs.length > 1) inputs.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
	const key = JSON.stringify(inputs);
	const previous = context.whileConditionInputs.get(lineNumber);
	context.whileConditionInputs.set(lineNumber, key);
	if ((!inputs.length && condition !== ALWAYS) || previous !== key) return false;
	return !whileBodyCanExit(lineNumber, whileStart.doNumber, context);
}

// Whether a later pass could change what the condition reads. What a modal call
// runs can, and a move changes a system variable.
function canInputsChange(inputs, lineNumber, doNumber, context) {
	if (context.modalCalls.length) return true;
	const targets = getWhileBodyTargets(lineNumber, doNumber, context);
	return targets.has(ANY_MACRO) || inputs.some(([macro]) => targets.has(macro) || isSystemMacro(macro));
}

const ANY_MACRO = "#[";

// The macros a loop's body sets; ANY_MACRO for an indirect one (#[#1]=).
function getWhileBodyTargets(lineNumber, doNumber, context) {
	let targets = context.whileBodyTargets.get(lineNumber);
	if (targets) return targets;
	const endLine = findMatchingEnd(context.document, lineNumber, doNumber, context.maskedLines);
	targets = new Set(context.maskedLines.slice(lineNumber + 1, endLine).flatMap(line => findMacroAssignments(line)
		.map(({ macro }) => macro.startsWith(ANY_MACRO) ? ANY_MACRO : resolveMacroAlias(macro, context.macroAliases))));
	context.whileBodyTargets.set(lineNumber, targets);
	return targets;
}

function whileBodyCanExit(lineNumber, doNumber, context) {
	if (context.whileBodyExits.has(lineNumber)) return context.whileBodyExits.get(lineNumber);
	const endLine = findMatchingEnd(context.document, lineNumber, doNumber, context.maskedLines);
	let canExit = endLine === undefined;
	for (let line = lineNumber + 1; !canExit && line < endLine; line++) {
		const codeLine = context.maskedLines[line];
		canExit = /GOTO/i.test(codeLine) || isMacroAlarmLine(codeLine) || isProgramEndLine(codeLine)
			|| readCall(codeLine, context.callSettings) !== undefined;
	}
	context.whileBodyExits.set(lineNumber, canExit);
	return canExit;
}

function findOpenLoop(loopStack, doNumber) {
	return loopStack.findLast(loop => loop.doNumber === doNumber);
}

// The N labels, GOTOs, WHILE loops, calls and end/alarm lines as written, read the way an
// execution reads them. `labels` has every N line, repeated numbers included;
// `gotos` give the line a fixed target resolves to (undefined when missing), and
// `calls` the line a fixed call in this file goes to. `programs` are the file's
// programs, from one O number to the next.
function readProgramFlow(document) {
	const blockDelete = getBlockDeleteEnabled(document);
	const maskedLines = blockDelete ? getMaskedLines(document).map(maskDeletedBlock) : getMaskedLines(document);
	const callSettings = getCallSettings(document);
	const programs = findPrograms(maskedLines);
	const labelMaps = new Map();
	const getTarget = (number, lineNumber) => {
		const program = programs.findLast(item => item.startLine <= lineNumber);
		if (!labelMaps.has(program)) labelMaps.set(program, buildLabelMap(maskedLines, program));
		return labelMaps.get(program).get(String(Number(number)));
	};
	const labels = [];
	const gotos = [];
	const calls = [];
	const loops = [];
	const ends = [];
	// The conditions of the IF blocks a line is in.
	const openBlocks = [];
	const readLabel = createLabelReader();
	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		const codeLine = maskedLines[lineNumber];
		const label = readLabel(codeLine);
		if (label) labels.push({ lineNumber, number: label.number, text: label.text });
		if (isMacroAlarmLine(codeLine)) ends.push({ lineNumber, kind: "alarm" });
		else if (isProgramEndLine(codeLine)) ends.push({ lineNumber, kind: "programEnd" });
		const { ifGoto, gotoTarget, ifThen, blockElse, blockEnd, whileStart } = getLineSyntax({}, lineNumber, codeLine);
		if (gotoTarget !== undefined) addGoto(gotoTarget, ifGoto && ifGoto.condition, lineNumber);
		else if (ifThen) {
			if (ifThen.isBlock) openBlocks.push(ifThen.condition);
			addGoto(readGotoTarget(ifThen.thenBody), ifThen.condition, lineNumber);
			addGoto(readGotoTarget(ifThen.elseBody || ""), `NOT ${ifThen.condition}`, lineNumber);
		} else if (blockElse) {
			addGoto(readGotoTarget(blockElse.body), openBlocks.length ? `NOT ${openBlocks.at(-1)}` : undefined, lineNumber);
		} else if (blockEnd) {
			openBlocks.pop();
		} else if (whileStart) {
			loops.push({
				lineNumber,
				condition: whileStart.condition,
				doNumber: whileStart.doNumber,
				endLine: findMatchingEnd(document, lineNumber, whileStart.doNumber, maskedLines)
			});
		}
		const call = readCall(codeLine, callSettings);
		if (call && (call.kind === "call" || call.kind === "modal")) calls.push(readCallTarget(call, lineNumber));
	}
	return { codeLines: maskedLines, labels, gotos, loops, calls, ends, programs };

	function addGoto(target, condition, lineNumber) {
		if (target === undefined) return;
		const computed = !/^\d+$/.test(target);
		gotos.push({
			lineNumber,
			target: computed ? target : String(Number(target)),
			computed,
			condition,
			targetLine: computed ? undefined : getTarget(target, lineNumber)
		});
	}

	function readCallTarget(call, lineNumber) {
		const { program, sequence } = call;
		const fixed = [program, sequence].every(text => text === undefined || /^\d+$/.test(text));
		const value = fixed && program !== undefined ? Number(program) : 0;
		const { number } = call.args ? { number: value } : splitLongNumber(value, callSettings);
		const called = program === undefined ? programs.findLast(item => item.startLine <= lineNumber) : programs.find(item => item.number === number);
		return {
			lineNumber,
			text: [program === undefined ? "" : fixed ? `O${number}` : `O${program}`, sequence === undefined ? "" : `N${sequence}`].filter(Boolean).join(" "),
			targetLine: !fixed || !called ? undefined : sequence === undefined ? program === undefined ? undefined : called.startLine : getTarget(sequence, called.startLine)
		};
	}
}

// The program a line is in.
function getProgramAt(lineNumber, context) {
	let low = 0;
	let high = context.programs.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if (context.programs[middle].startLine <= lineNumber) low = middle;
		else high = middle - 1;
	}
	return context.programs[low];
}

// The document's own line: for a line of another file, the call it came from.
function getMainLine(lineNumber, context) {
	if (lineNumber < context.mainLineCount) return lineNumber;
	return context.calls.findLast(call => call.lineNumber < context.mainLineCount)?.lineNumber ?? context.mainLineCount - 1;
}

function getOtherFile(lineNumber, context) {
	return context.otherFiles.findLast(file => file.startLine <= lineNumber);
}

// Where a line of another file is: { name, uri, lineNumber }, the same object each time.
function getExternalPlace(lineNumber, context) {
	const { startLine, file, places } = getOtherFile(lineNumber, context);
	return places[lineNumber - startLine] ||= { name: file.name, uri: file.uri, lineNumber: lineNumber - startLine };
}

// A line's number in its own file.
function getFileLine(lineNumber, context) {
	return lineNumber < context.mainLineCount ? lineNumber : getExternalPlace(lineNumber, context).lineNumber;
}

function readSourceLine(lineNumber, context) {
	if (lineNumber < context.mainLineCount) return context.document.lineAt(lineNumber).text;
	const { startLine, file } = getOtherFile(lineNumber, context);
	return file.lines[lineNumber - startLine];
}

// A file's own names for its macros, as the numbers they stand for. A name only the main
// program declares is left for its own table.
function useMacroNumbers(maskedLines, file, document) {
	const names = buildMacroAliasMap({ uri: document.uri, languageId: document.languageId, lineCount: file.lines.length, lineAt: line => ({ text: file.lines[line] }) });
	if (!names.size) return maskedLines;
	return maskedLines.map(line => line.replace(/#[A-Za-z_]\w*/g, name => (names.get(name.toUpperCase()) || name).padEnd(name.length)));
}

// Adds another file's lines after those the trace already has.
function addProgramFile(file, context) {
	const startLine = context.maskedLines.length;
	const source = useMacroNumbers(maskTraceLines(file.lines, context.document), file, context.document);
	const masked = getBlockDeleteEnabled(context.document) ? source.map(maskDeletedBlock) : source;
	context.sourceMaskedLines = [...context.sourceMaskedLines, ...source];
	context.maskedLines = [...context.maskedLines, ...masked];
	context.otherFiles.push({ startLine, file, places: [] });
	const { blocks, elses, problems } = buildConditionalStructures(undefined, masked);
	for (const program of findPrograms(masked)) {
		context.programs.push({
			...program, startLine: program.startLine + startLine, endLine: program.endLine + startLine, file,
			problems: problems.filter(({ lineNumber }) => lineNumber >= program.startLine && lineNumber <= program.endLine)
		});
	}
	const move = structure => ({ startLine: structure.startLine + startLine, elseLine: structure.elseLine === undefined ? undefined : structure.elseLine + startLine, endLine: structure.endLine + startLine });
	for (const [line, structure] of blocks) context.conditionalStructures.blocks.set(line + startLine, move(structure));
	for (const [line, structure] of elses) context.conditionalStructures.elses.set(line + startLine, move(structure));
}

// Programs in the file of the call come first, then the document's, then the folders.
function findCalledProgram(number, lineNumber, context) {
	const ownFile = lineNumber < context.mainLineCount ? undefined : getOtherFile(lineNumber, context).file;
	const known = ownFile && context.programs.find(program => program.number === number && program.file === ownFile)
		|| context.programs.find(program => program.number === number && !program.file);
	if (known) return known;
	const file = context.programFinder.find(number);
	if (!file) return undefined;
	const added = context.otherFiles.find(other => other.file === file);
	if (!added) addProgramFile(file, context);
	// A file named for the program need not have its O number inside.
	const programs = context.programs.filter(program => program.file === file);
	return programs.find(program => program.number === number) || programs[0];
}

function findLabel(number, program, context) {
	if (!program.labels) program.labels = buildLabelMap(context.maskedLines, program);
	return program.labels.get(String(Number(number)));
}

// A P, L, H or Q value: a whole number, or undefined.
function readCallNumber(text, lineNumber, context) {
	if (/^\d+$/.test(text)) return Number(text);
	assumeUnknownMacros(text, lineNumber, context);
	return toWholeNumber(evaluateNumericExpression(text, context.macroValues, context.macroAliases));
}

// A program or sequence number that was worked out, without the noise of JavaScript's
// numbers: 1.1*100 is 110.00000000000001. Undefined for a real fraction.
function toWholeNumber(value) {
	const whole = Math.round(value);
	return Math.abs(value - whole) <= 1e-7 && Number.isSafeInteger(whole) && whole >= 0 ? whole : undefined;
}

function runCall(call, modal, lineNumber, program, context) {
	if (call.kind === "return") return returnFromSubprogram(call, lineNumber, program, context);
	if (call.kind === "modal") return setModalCall(call, lineNumber, context);
	if (call.kind === "cancel") return cancelModalCall(lineNumber, context);
	if (call.args) return callMacro(call, lineNumber, context, modal && modal.eachBlock ? modal : undefined);
	return callSubprogram(call, lineNumber, program, context);
}

// M98: { nextLine, detail }, {} when L0 skips it, or { invalid } with a problem.
function callSubprogram(call, lineNumber, program, context) {
	const blocked = message => {
		addProblem(context, lineNumber, message, "blockedCall");
		return { invalid: true };
	};
	const values = {};
	for (const [key, letter] of [["program", "P"], ["sequence", metaText("N number")], ["repeats", "L"]]) {
		if (call[key] === undefined) continue;
		values[key] = readCallNumber(call[key], lineNumber, context);
		if (values[key] === undefined) return blocked(metaText("This call's {0} ({1}) must be a whole number.", letter === "N number" ? metaText("N number") : letter, call[key]));
	}
	if (values.program === undefined && values.sequence === undefined) return blocked(metaText("This call has no program (P) or N number (H or Q) that KAIJU can follow."));

	const long = values.program === undefined || call.repeats !== undefined ? { number: values.program } : splitLongNumber(values.program, context.callSettings);
	const repeats = values.repeats ?? long.repeats ?? 1;
	const called = long.number === undefined ? program : findCalledProgram(long.number, lineNumber, context);
	if (!called) {
		const searched = context.programFinder.describeSearch();
		if (values.program >= 10000 && context.callSettings.longNumbers === "program") return blocked(metaText("Could not find program O{0} {1} If this machine reads it as O{2}, {3} times, change Subprogram numbers on its machine page.", long.number, searched, values.program % 10000, Math.floor(values.program / 10000)));
		if (long.number === values.program) return blocked(metaText("Could not find program O{0} {1}", long.number, searched));
		return blocked(long.repeats === 1
			? metaText("Could not find program O{0} {1} This machine reads P{2} as O{0}, 1 time. For O{2}, write L1 after it.", long.number, searched, values.program)
			: metaText("Could not find program O{0} {1} This machine reads P{2} as O{0}, {3} times. For O{2}, write L1 after it.", long.number, searched, values.program, long.repeats));
	}
	const startLine = values.sequence === undefined ? called.startLine : findLabel(values.sequence, called, context);
	if (startLine === undefined) return blocked(long.number === undefined ? metaText("Could not find N{0}.", values.sequence) : metaText("Could not find N{0} in O{1}.", values.sequence, long.number));
	if (repeats === 0) return {};
	if (context.calls.length >= MAX_CALL_DEPTH) return blocked(CALLS_TOO_DEEP);

	const name = [long.number === undefined ? "" : `O${long.number}`, values.sequence === undefined ? "" : `N${values.sequence}`].filter(Boolean).join(" ");
	return enterProgram(called, startLine, { name, lineNumber, repeats }, context);
}

const CALLS_TOO_DEEP = metaText("Calls are nested more than {0} deep.", MAX_CALL_DEPTH);

// The program a macro call runs: { number, repeats, called }, or { skipped, detail }.
// Macro programs are often in the control, so a call to one that isn't found is
// skipped, and the run goes on.
function readMacroTarget(call, lineNumber, context) {
	const skipped = reason => {
		const message = metaText("Skipped this macro call: {0} Anything it moves or sets is missing.", reason);
		addProblem(context, lineNumber, message, "skippedCall");
		return { skipped: true, detail: { kind: "skipped", message } };
	};
	if (call.program === undefined) return skipped(metaText("it has no program number (P)."));
	const number = readCallNumber(call.program, lineNumber, context);
	if (number === undefined) return skipped(metaText("its P ({0}) must be a whole number.", call.program));
	const repeats = call.repeats === undefined ? 1 : readCallNumber(call.repeats, lineNumber, context);
	if (repeats === undefined) return skipped(metaText("its L ({0}) must be a whole number.", call.repeats));
	const called = findCalledProgram(number, lineNumber, context);
	return called ? { number, repeats, called } : skipped(metaText("could not find program O{0} {1}", number, context.programFinder.describeSearch()));
}

// G65, or a block in G66.1 (`modal`): as callSubprogram, with local macros of its own.
function callMacro(call, lineNumber, context, modal) {
	const target = modal || readMacroTarget(call, lineNumber, context);
	if (target.skipped) return modal ? { detail: target.detail } : target;
	const values = readArguments(call.args, lineNumber, context);
	return enterMacro(target, { values, args: call.args }, lineNumber, context, modal);
}

function readArguments(args, lineNumber, context) {
	return new Map(args.map(([macro, text]) => [macro, readArgument(text, lineNumber, context)]));
}

// `locals` are the program's local macros: { values, args, modal? }.
function enterMacro({ number, repeats, called }, locals, lineNumber, context, modal) {
	if (repeats === 0) return {};
	if (context.calls.length >= MAX_CALL_DEPTH) {
		addProblem(context, lineNumber, CALLS_TOO_DEEP, "blockedCall");
		return { invalid: true };
	}
	const callerLocals = getLocalMacros(context.macroValues);
	const call = {
		name: `O${number}`, lineNumber, repeats,
		locals: { ...locals, callerLocals, key: makeMacroKey(callerLocals), callerAssumed: [...context.assumedMacros].filter(isLocalMacro) }
	};
	// What a modal call runs makes the calls set before it, but not that one.
	if (modal) Object.assign(call, { callLine: modal.lineNumber, modalCalls: context.modalCalls });
	const move = enterProgram(called, called.startLine, call, context);
	if (modal) context.modalCalls = context.modalCalls.slice(0, context.modalCalls.indexOf(modal));
	return { ...move, localChange: { kind: "enter", ...locals } };
}

// G66 or G66.1. One that is skipped stays in effect, for the G67 that ends it.
function setModalCall(call, lineNumber, context) {
	const target = readMacroTarget(call, lineNumber, context);
	const modal = { ...target, eachBlock: call.eachBlock, lineNumber };
	context.modalCalls = [...context.modalCalls, modal];
	if (target.skipped) return target;
	// The block itself is a call only after G66.1.
	if (call.eachBlock) return callMacro(call, lineNumber, context, modal);
	modal.values = readArguments(call.args, lineNumber, context);
	return { localChange: { kind: "modal", modal, values: modal.values, args: call.args } };
}

function cancelModalCall(lineNumber, context) {
	if (!context.modalCalls.length) addProblem(context, lineNumber, metaText("G67 has no G66 to end. Many controls stop with an alarm."));
	context.modalCalls = context.modalCalls.slice(0, -1);
	return {};
}

// After a move. The arguments were set by G66 and aren't set again, so the program
// starts with its local macros as the last call left them.
function enterModalMacro(modal, lineNumber, context) {
	return enterMacro(modal, { values: modal.values, modal }, lineNumber, context, modal);
}

// An argument's value. An empty macro leaves the argument out.
function readArgument(text, lineNumber, context) {
	if (isVacantMacro(text, context.macroValues, context.macroAliases)) return null;
	assumeUnknownMacros(text, lineNumber, context);
	const { value, error } = explainNumericExpression(text, context.macroValues, context.macroAliases);
	if (!error) return value;
	addProblem(context, lineNumber, metaText("Couldn't evaluate the argument {0}: {1}. It is left out.", text, describeNumericExpressionError(error)));
	return getEmptyMacroValue(context.macroValues);
}

function enterProgram(called, startLine, call, context) {
	const { name, repeats } = call;
	context.calls.push({
		...call, startLine, pass: 1,
		target: startLine < context.mainLineCount ? startLine : `${name} (${called.file.name})`,
		loopStack: context.loopStack, conditionalStack: context.conditionalStack
	});
	countCall(context);
	// Told on the call, so not before it is made.
	if (called.problems) {
		const { startLine: fileStart } = getOtherFile(called.startLine, context);
		for (const { lineNumber, message } of called.problems.splice(0)) addProblem(context, lineNumber + fileStart, message, "openCondition");
	}
	// Loops and branches open in the caller are its own.
	context.loopStack = [];
	context.conditionalStack = [];
	return { nextLine: startLine, program: called, detail: { kind: "call", name, repeats, ...(call.locals ? { ownLocals: true } : {}) } };
}

// Gives the called macro program its arguments, or the caller its own back.
function changeLocalMacros({ kind, values, assumed }, context) {
	if (kind === "modal") return;
	replaceLocalMacros(context.macroValues, values, kind !== "leave", context.macroAliases);
	for (const macro of [...context.assumedMacros]) if (isLocalMacro(macro)) context.assumedMacros.delete(macro);
	for (const macro of assumed || []) context.assumedMacros.add(macro);
}

// Each pass of a call made in the document: a Map of call line (its G66, for a modal
// call) to a Map of target line, or a name for one in another file, to count.
function countCall(context) {
	const { lineNumber: fromLine, callLine, target } = context.calls.at(-1);
	const lineNumber = callLine ?? fromLine;
	if (lineNumber >= context.mainLineCount) {
		// Into the document from another file: a Map of target line to count.
		if (Number.isInteger(target)) context.callsFromFiles.set(target, (context.callsFromFiles.get(target) || 0) + 1);
		return;
	}
	let targets = context.callCounts.get(lineNumber);
	if (!targets) context.callCounts.set(lineNumber, targets = new Map());
	targets.set(target, (targets.get(target) || 0) + 1);
}

// M99: back to the caller, or round again while passes are left. In the main
// program it goes back to the start, so one run ends there.
function returnFromSubprogram(call, lineNumber, program, context) {
	const frame = context.calls.at(-1);
	if (frame && frame.pass < frame.repeats) {
		frame.pass++;
		countCall(context);
		context.loopStack = [];
		context.conditionalStack = [];
		return {
			nextLine: frame.startLine, program: getProgramAt(frame.startLine, context),
			detail: { kind: "repeat", name: frame.name, pass: frame.pass, repeats: frame.repeats },
			// Each pass starts with the same arguments.
			localChange: frame.locals && !frame.locals.modal ? { kind: "repeat", values: frame.locals.values, args: frame.locals.args } : undefined
		};
	}
	const target = call.sequence === undefined ? undefined : readCallNumber(call.sequence, lineNumber, context);
	const destination = frame ? getProgramAt(frame.lineNumber, context) : program;
	const targetLine = target === undefined ? undefined : findLabel(target, destination, context);
	if (call.sequence !== undefined && targetLine === undefined) {
		addProblem(context, lineNumber, target === undefined
			? metaText("This M99's P ({0}) must be a whole number.", call.sequence)
			: (frame ? metaText("M99 P{0}: could not find N{0} in the calling program.", target) : metaText("M99 P{0}: could not find N{0}.", target)), "blockedCall");
		return { invalid: true };
	}
	if (!frame) return targetLine === undefined ? { ends: true } : { nextLine: targetLine };
	context.calls.pop();
	context.loopStack = frame.loopStack;
	context.conditionalStack = frame.conditionalStack;
	if (frame.modalCalls) context.modalCalls = frame.modalCalls;
	const modal = frame.locals && frame.locals.modal;
	if (modal) modal.values = getLocalMacros(context.macroValues);
	return {
		nextLine: targetLine ?? frame.lineNumber + 1, program: destination, detail: { kind: "return", name: frame.name },
		...(targetLine === undefined ? {} : { returnedFrom: frame.lineNumber }),
		localChange: frame.locals && { kind: "leave", values: frame.locals.callerLocals, assumed: frame.locals.callerAssumed, ...(modal ? { modal } : {}) }
	};
}

function resolveGoto(target, lineNumber, context) {
	if (/^\d+$/.test(target)) {
		const targetLine = resolveTargetLabel(target, lineNumber, context);
		return { target, targetLine, invalid: targetLine === undefined };
	}
	const token = readNumericValueToken(target);
	let value;
	if (token?.end === target.length) {
		assumeUnknownMacros(target, lineNumber, context);
		value = toWholeNumber(evaluateNumericExpression(target, context.macroValues, context.macroAliases));
	}
	if (value === undefined) {
		addProblem(context, lineNumber, metaText("GOTO {0} must resolve to a non-negative whole sequence number.", target), "blockedGoto");
		return { invalid: true };
	}
	const sequence = String(value);
	const targetLine = resolveTargetLabel(sequence, lineNumber, context);
	return { target: sequence, targetLine, invalid: targetLine === undefined };
}

function resolveTargetLabel(target, lineNumber, context) {
	const targetLine = findLabel(target, getProgramAt(lineNumber, context), context);
	if (targetLine === undefined) {
		addProblem(context, lineNumber, metaText("Could not find target N{0}.", target), "blockedGoto");
	}
	return targetLine;
}

function compareValues(left, right, operator, tolerance) {
	const delta = left - right;
	return operator === "EQ" ? Math.abs(delta) <= tolerance
		: operator === "NE" ? Math.abs(delta) > tolerance
			: operator === "GT" ? delta > tolerance
				: operator === "GE" ? delta >= -tolerance
					: operator === "LT" ? delta < -tolerance
						: operator === "LE" ? delta <= tolerance : false;
}

function isMacroAlarmLine(codeLine) {
	return /#\s*3000\s*=/.test(codeLine);
}

// Read as words: M follows the word before it directly in N40M30, and is part of a
// name in #m30_depth.
function isProgramEndLine(codeLine) {
	return /M\s*0*(?:2|30)(?!\d)/i.test(codeLine)
		&& parseWords(codeLine).some(({ letter, value }) => letter === "M" && (value === 2 || value === 30));
}

function readBracketToken(text, start) {
	let depth = 0;
	for (let index = start; index < text.length; index++) {
		if (text[index] === "[") depth++;
		if (text[index] === "]" && --depth === 0) return { text: text.slice(start, index + 1), end: index + 1 };
	}
	return undefined;
}

function skipWhitespace(text, index) {
	while (index < text.length && /\s/.test(text[index])) index++;
	return index;
}

// A 128-bit digest, since a run keeps one for every jump it takes. Few macros change
// between jumps, so each one's own digest is kept and they are combined with XOR.
function makeExecutionStateKey(context) {
	const { macroValues, macroDigests } = context;
	// A macro read as zero because nothing set it also matches an empty one.
	let key = `${context.assumedMacros.size}:` + makeOpenBlocksKey(context) + context.calls.map(call => `${call.lineNumber}:${call.pass}/${call.locals ? call.locals.key : ""}${makeOpenBlocksKey(call)}`).join("");
	for (const modal of context.modalCalls) key += `${modal.lineNumber}~${modal.values ? makeMacroKey(modal.values) : ""}`;
	let [a, b, c, d] = digestText(key);
	macroValues.forEach((value, name) => {
		let known = macroDigests.get(name);
		if (!known || !Object.is(known.value, value)) {
			const text = formatMacroKey(name, value);
			macroDigests.set(name, known = { value, digest: text ? digestText(text) : NO_DIGEST });
		}
		const { digest } = known;
		a ^= digest[0];
		b ^= digest[1];
		c ^= digest[2];
		d ^= digest[3];
	});
	return String.fromCharCode(a & 0xffff, a >>> 16, b & 0xffff, b >>> 16, c & 0xffff, c >>> 16, d & 0xffff, d >>> 16);
}

const NO_DIGEST = Object.freeze([0, 0, 0, 0]);

function digestText(text) {
	let a = 0x243f6a88, b = 0x85a308d3, c = 0x13198a2e, d = 0x03707344;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		a = b ^ Math.imul(a ^ code, 0x239b961b);
		b = c ^ Math.imul(b ^ code, 0xab0e9789);
		c = d ^ Math.imul(c ^ code, 0x38b34ae5);
		d = a ^ Math.imul(d ^ code, 0xa1e38b93);
	}
	a = scrambleBits(a + b);
	b = scrambleBits(b + a);
	c = scrambleBits(c + b);
	d = scrambleBits(d + c);
	return [scrambleBits(a + d), b, c, d];
}

function scrambleBits(value) {
	value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
	value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
	return value ^ (value >>> 16);
}

// What ELSE, ENDIF and END do next: the branches and loops still open.
function makeOpenBlocksKey({ conditionalStack, loopStack }) {
	return conditionalStack.length || loopStack.length ? `${conditionalStack.map(frame => frame.startLine)};${loopStack.map(loop => loop.startLine)};` : "";
}

function makeMacroKey(macroValues) {
	let key = "";
	for (const [name, value] of macroValues) key += formatMacroKey(name, value);
	return key;
}

function formatMacroKey(name, value) {
	return Number.isFinite(value) ? `${name}=${value}|` : value === null ? `${name}=|` : "";
}

function attachTraceOutputLines(trace, decompositionLines) {
	if (!trace || !Array.isArray(trace.executionEntries)) return trace;
	// By executed block: several have the same source line (a loop, a called file), and
	// some give no output, so they keep the trace's own text.
	const lines = new Map((decompositionLines || []).map(line => [line.executionIndex, line]));
	for (const entry of trace.executionEntries) {
		const line = lines.get(entry.executionIndex);
		entry.decompositionLineNumber = line && line.lineNumber;
		if (line) entry.traceLine = line.line;
	}
	return trace;
}

// Says which line of another file a message is about.
function nameLine(message, lineNumber, context) {
	if (lineNumber < context.mainLineCount) return message;
	const place = getExternalPlace(lineNumber, context);
	return metaText("{0}, line {1}: {2}", place.name, place.lineNumber + 1, message);
}

// A "blockedGoto" or "blockedCall" problem is the jump that stopped the run; a
// "skippedCall" one is a macro call it went past. One in another file is reported
// on the call that led there.
function addProblem(context, lineNumber, message, kind) {
	message = nameLine(message, lineNumber, context);
	lineNumber = getMainLine(lineNumber, context);
	const entry = { lineNumber: Math.max(0, lineNumber), message, ...(kind ? { kind } : {}) };
	if (!context.problems.some(problem => problem.lineNumber === entry.lineNumber && problem.message === entry.message)) context.problems.push(entry);
}

function clampInteger(value, fallback, min, max) {
	const number = Number(value);
	return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.trunc(number))) : fallback;
}

function clampNumber(value, fallback, min) {
	const number = Number(value);
	return Number.isFinite(number) && number >= min ? number : fallback;
}

module.exports = {
	getPathStep,
	getLineOccurrence,
	readProgramFlow,
	registerExecutionTrace,
	scheduleExecutionTrace,
	getExecutionTrace,
	onDidChangeExecutionTrace,
	addTraceObserver,
	buildExecutionTrace,
	getDetailedExecutionTrace,
	buildConditionalStructures,
	findTopLevelKeyword,
	getMacroHistory,
	getAssumedMacros,
	getAssumptionPlace,
	describeTraceStop,
	attachTraceOutputLines
};
