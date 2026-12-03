// Role: execute deterministic macro control flow once per settled document
// version and expose a shared, read-only trace cache. Product UI belongs in
// the consuming feature modules.
const { getSettingDefault } = require("./MetaSettingDefaults");
const vscode = require("vscode");
const { EventEmitter } = require("events");
const {
	getCommentRanges,
	maskDeletedBlock,
	maskProtectedRanges,
	maskSemicolonComment,
	findBlockSemicolon
} = require("./MetaTextRanges");
const { getBlockDeleteEnabled, getSemicolonMode, onDidChangeMachineMode } = require("./MetaMachineMode");
const {
	buildMacroAliasMap,
	buildInitialMacroDefaults,
	evaluateNumericExpression,
	explainNumericExpression,
	describeNumericExpressionError,
	forEachMacroRead,
	readMacroToken,
	readNumericValueToken,
	resolveMacroReference,
	getExpressionMacroReferences,
	getDirectMacroReads,
	findMacroAssignments,
	normalizeMacro,
	resolveMacroAlias,
	setMacroValue,
	memoizeByText
} = require("./MetaMacroEngine");

const DEFAULT_DEBOUNCE_MS = getSettingDefault("kaijuNC.trace.debounceMs");
const DEFAULT_MAX_EXECUTION_STEPS = getSettingDefault("kaijuNC.trace.maxExecutionSteps");
const MAX_EXECUTION_STEPS_LIMIT = 10000000;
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
		vscode.workspace.onDidChangeTextDocument(event => {
			if (event.document.languageId === "gcode") {
				scheduleExecutionTrace(event.document);
			}
		}),
		vscode.workspace.onDidCloseTextDocument(document => clearExecutionTrace(document)),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.trace")) {
				scheduleActive({ force: true });
			}
			if (event.affectsConfiguration("kaijuNC.machineProfiles.blockDelete")) {
				// Every cached trace may now be wrong, not only the active one.
				for (const trace of [...traceCache.values()]) clearExecutionTrace(trace.document);
				scheduleActive({ force: true });
			}
		}),
		onDidChangeMachineMode(document => retraceIfSettingsChanged(document)),
		{ dispose: () => disposeExecutionTraceService() }
	);
}

// A machine change can change what ";" means, so a trace from other settings
// is dropped. Other documents are retraced when they become active.
function retraceIfSettingsChanged(document) {
	const key = document.uri.toString();
	const current = traceCache.get(key);
	if (!current) return;
	const signature = current.status === "running" ? pendingRuns.get(key)?.signature : runDetails.get(current)?.signature;
	// A run that hasn't started will read the current settings.
	if (signature === undefined || signature === getRunSignature(document)) return;
	clearExecutionTrace(document);
	const editor = vscode.window.activeTextEditor;
	if (editor && editor.document === document) scheduleExecutionTrace(document);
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
		} else if (runDetails.get(current)?.signature === getRunSignature(document)) {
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
	if (previousDetails && previousDetails.signature === details.signature && sameTraceInputs(previousDetails.inputs, inputs)) {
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
		publish(run.finish());
		observers.finish(traceCache.get(key));
	};
	continueRun();
}

// Everything besides the document that a passive run's results depend on.
function getRunSignature(document) {
	const { maxExecutionSteps, comparisonTolerance } = getExecutionTraceOptions(document);
	const parts = [maxExecutionSteps, comparisonTolerance, getBlockDeleteEnabled(document), getSemicolonMode(document)];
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
		sourceMaskedLines: getMaskedLines(document),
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
// { visitLine(lineNumber, effectiveCodeLine), finish(trace) }, or undefined.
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
		visitLine: active.size ? (lineNumber, codeLine) => {
			for (const observer of active) guard(observer, () => observer.visitLine(lineNumber, codeLine));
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
		inputs.comparisonTolerance ?? DEFAULT_COMPARISON_TOLERANCE,
		inputs.maxExecutionSteps ?? getExecutionTraceOptions(document).maxExecutionSteps,
		getBlockDeleteEnabled(document),
		getSemicolonMode(document)
	]);
	const cached = detailedTrace;
	if (cached && cached.document === document && cached.version === document.version && cached.key === key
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
function startExecutionTrace(document, options = {}) {
	const configuredMaxExecutionSteps = getExecutionTraceOptions(document).maxExecutionSteps;
	const traceOptions = {
		maxExecutionSteps: clampInteger(options.maxExecutionSteps, configuredMaxExecutionSteps, 1, MAX_EXECUTION_STEPS_LIMIT),
		comparisonTolerance: clampNumber(options.comparisonTolerance, DEFAULT_COMPARISON_TOLERANCE, 0),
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
		semicolonComments: getSemicolonMode(document) === "comment",
		lineSyntax: new Array(document.lineCount),
		historyPlans: new Map(),
		stateKeyNames: [],
		macroAliases,
		macroValues: new Map(inputs.macroDefaults),
		initialOverrides: new Set(),
		firstExecutableLine: findFirstExecutableGMLine(document, maskedLines),
		labels: buildLabelMap(document, maskedLines),
		conditionalStructures: buildConditionalStructures(document, maskedLines),
		conditionalStack: [],
		loopStack: [],
		whileConditionInputs: new Map(),
		whileBodyExits: new Map(),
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
	const path = options.recordPath === true ? makeExecutionPath(inputs.macroDefaults) : undefined;
	const initialMacroValues = traceOptions.includePlaybackData ? Object.fromEntries(context.macroValues) : undefined;
	let lineNumber = 0;
	let steps = 0;
	let stopReason = "complete";
	let arrivedByJump = false;
	let pausedAtStep = -1;
	const jumps = new Map();
	const lineCount = document.lineCount;

	// Runs until done (true), or until the time budget is used (false).
	function advance(budgetMs = Infinity) {
		const deadline = performance.now() + budgetMs;
		try {
			while (lineNumber < lineCount) {
				if (steps % STEPS_PER_CLOCK_CHECK === 0 && steps !== pausedAtStep && performance.now() >= deadline) {
					pausedAtStep = steps;
					return false;
				}
				if (++steps > traceOptions.maxExecutionSteps) {
					addProblem(context, lineNumber, `Stopped after ${traceOptions.maxExecutionSteps} execution steps.`);
					stopReason = "capped";
					break;
				}

				// A line can only be revisited through a jump (GOTO, END, a skipped
				// branch), so endless-loop detection only needs to look there.
				if (arrivedByJump) {
					const stateKey = makeExecutionStateKey(context);
					const previousStates = context.lineStates.get(lineNumber) || new Set();
					if (previousStates.has(stateKey)) {
						addProblem(context, lineNumber, "Stopped after reaching this line again with the same macro values.");
						stopReason = "repeating";
						break;
					}
					previousStates.add(stateKey);
					context.lineStates.set(lineNumber, previousStates);
				}

				const codeLine = context.maskedLines[lineNumber];
				const macroValuesBeforeLine = traceOptions.includePlaybackData
					? new Map(context.macroValues)
					: undefined;
				const control = executeControlLine(codeLine, lineNumber, context);
				const assignments = control.handled
					? control.assignments || []
					: applyAssignments(codeLine, lineNumber, context);
				const effectiveCodeLine = control.effectiveCodeLine === undefined ? codeLine : control.effectiveCodeLine;
				// An expression the control would alarm on (division by zero) stops
				// execution exactly like a #3000 alarm.
				const alarmReason = context.pendingAlarmReason;
				context.pendingAlarmReason = undefined;
				const macroAlarm = Boolean(alarmReason)
					|| (control.handled ? control.terminal === true : isMacroAlarmLine(effectiveCodeLine));
				const programEnd = !macroAlarm && isProgramEndLine(effectiveCodeLine);

				recordLineMacroValues(codeLine, lineNumber, context, assignments);
				if (path) recordPathStep(path, lineNumber, codeLine, effectiveCodeLine);
				// Streams executed lines to a consumer that needs no stored entries.
				if (options.visitLine) options.visitLine(lineNumber, effectiveCodeLine);
				const deletedBlock = codeLine !== sourceMaskedLines[lineNumber] && !codeLine.replace(/;/g, "").trim();
				if (traceOptions.includeExecutionEntries && !deletedBlock) {
					recordExecutionEntry(
						document.lineAt(lineNumber).text,
						codeLine,
						effectiveCodeLine,
						lineNumber,
						context,
						macroValuesBeforeLine,
						control,
						assignments,
						alarmReason ? { macroAlarm, programEnd, alarmReason } : { macroAlarm, programEnd }
					);
				}

				if (control.repeating) {
					stopReason = "repeating";
					break;
				}
				if (control.flowError || macroAlarm || programEnd) {
					stopReason = control.flowError ? "error" : macroAlarm ? "terminal" : "complete";
					break;
				}

				arrivedByJump = control.nextLine !== undefined;
				if (arrivedByJump) recordJump(jumps, lineNumber, control.nextLine);
				lineNumber = control.nextLine === undefined ? lineNumber + 1 : control.nextLine;
			}
		} catch (error) {
			addProblem(context, lineNumber, `Trace error: ${error.message || String(error)}`);
			stopReason = "error";
		}
		return true;
	}

	function finish() {
		// Trace reads an unknown macro as zero; whoever replays the path must too.
		if (path) for (const macro of context.assumptions.keys()) if (!path.initialMacroValues.has(macro)) path.initialMacroValues.set(macro, 0);
		return {
			document,
			...(path ? { executionPath: path } : {}),
			version: document.version,
			blockDelete,
			steps,
			stopReason,
			stopLine: Math.min(lineNumber, lineCount - 1),
			jumps,
			status: stopReason === "complete" ? (context.assumptions.size ? "assumed" : "ready") : stopReason,
			lineMacroHistories: context.lineMacroHistories,
			...(traceOptions.includePlaybackData ? { initialMacroValues } : {}),
			executionEntries: context.executionEntries,
			assumptions: context.assumptions,
			problems: context.problems
		};
	}

	return { advance, finish };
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

function makeExecutionPath(macroDefaults) {
	return { steps: [], variants: new Map(), straightSteps: 0, initialMacroValues: new Map(macroDefaults), index: undefined };
}

function recordPathStep(path, lineNumber, codeLine, effectiveCodeLine) {
	let variant = 0;
	if (effectiveCodeLine !== codeLine) {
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

function recordExecutionEntry(sourceLine, codeLine, effectiveCodeLine, lineNumber, context, macroValuesBeforeLine, control, assignments, termination) {
	const values = {};
	for (const macro of new Set([
		...getExpressionMacroReferences(codeLine, context.macroValues, context.macroAliases),
		...assignments.map(assignment => assignment.resolvedMacro)
	])) {
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		const value = context.macroValues.get(resolved);
		if (Number.isFinite(value)) {
			values[macro] = value;
			values[resolved] = value;
		}
	}
	const entry = {
		executionIndex: context.executionEntries.length,
		lineNumber,
		sourceLine,
		traceLine: renderTraceLine(sourceLine, context),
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
	entry.effectiveCodeLine = effectiveCodeLine;
	context.executionEntries.push(entry);
}

function makeMacroChanges(before, after) {
	const macros = new Set([...before.keys(), ...after.keys()]);
	const changes = [];

	for (const macro of macros) {
		const previous = before.get(macro);
		const current = after.get(macro);
		if (previous !== current) {
			changes.push({ macro, previous: Number.isFinite(previous) ? previous : undefined, current: Number.isFinite(current) ? current : undefined });
		}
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

function renderTraceLine(line, context) {
	const source = String(line || "");
	const semicolon = context.semicolonComments ? findBlockSemicolon(source) : -1;
	const text = semicolon === -1 ? source : source.slice(0, semicolon);
	const commentRanges = getCommentRanges(text).sort((left, right) => left.start - right.start);
	const parts = [];
	let cursor = 0;

	for (const range of commentRanges) {
		parts.push(renderTraceCodeSegment(text.slice(cursor, range.start), context));
		parts.push(text.slice(range.start, range.end + 1));
		cursor = range.end + 1;
	}

	parts.push(renderTraceCodeSegment(text.slice(cursor), context));
	if (semicolon !== -1) parts.push(source.slice(semicolon));
	return parts.join("");
}

function renderTraceCodeSegment(segment, context) {
	let result = "";
	let cursor = 0;

	while (cursor < segment.length) {
		const macro = readMacroToken(segment, cursor);
		if (macro) {
			const value = evaluateNumericExpression(macro.text, context.macroValues, context.macroAliases);
			result += Number.isFinite(value) ? formatTraceNumber(value) : macro.text;
			cursor = macro.end;
			continue;
		}
		if (segment[cursor] === "[") {
			const token = readBracketToken(segment, cursor);
			if (token) {
				const value = evaluateNumericExpression(token.text, context.macroValues, context.macroAliases);
				result += Number.isFinite(value) ? formatTraceNumber(value) : token.text;
				cursor = token.end;
				continue;
			}
		}

		result += segment[cursor++];
	}

	return result;
}

function formatTraceNumber(value) {
	return Number(value.toFixed(6)).toString();
}

const EMPTY_LINE_SYNTAX = Object.freeze({});

// A line's control-flow syntax never changes during a trace; parse it once.
function getLineSyntax(context, lineNumber, codeLine) {
	let syntax = context.lineSyntax && context.lineSyntax[lineNumber];
	if (syntax) return syntax;
	if (!/IF|WHILE|GOTO|ELSE|END/i.test(codeLine)) {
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
		const taken = !condition || condition.value;
		const jump = taken ? resolveGoto(gotoTarget, lineNumber, context) : undefined;
		const target = jump?.target ?? gotoTarget;
		return {
			handled: true,
			nextLine: jump?.targetLine,
			flowError: jump?.invalid,
			effectiveCodeLine: "",
			detail: condition
				? { kind: "ifGoto", condition, body: `GOTO ${target}`, target, taken }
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
		const condition = evaluateConditionDetails(whileStart.condition, lineNumber, context);
		if (condition.value && isRunawayWhile(lineNumber, whileStart, condition, context)) {
			const inputs = [...new Set(Object.keys(condition.macroValues).map(macro => resolveMacroAlias(macro, context.macroAliases)))].join(", ");
			addProblem(context, lineNumber, `This WHILE loop can never end: its condition reads ${inputs}, which the loop doesn't change, and nothing inside the loop jumps out.`);
			return {
				handled: true,
				repeating: true,
				effectiveCodeLine: "",
				detail: { kind: "while", condition, body: `DO${whileStart.doNumber}`, doNumber: whileStart.doNumber, taken: true }
			};
		}
		if (!condition.value) context.whileConditionInputs.delete(lineNumber);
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
			addProblem(context, lineNumber, `Could not find matching END${whileStart.doNumber}.`);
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
			addProblem(context, lineNumber, `END${loopEnd.doNumber} has no active WHILE DO${loopEnd.doNumber}.`);
			return { handled: true, effectiveCodeLine: "", detail: { kind: "loopEnd", doNumber: loopEnd.doNumber } };
		}
		context.loopStack.splice(context.loopStack.indexOf(loop), 1);
		return {
			handled: true,
			nextLine: loop.startLine,
			effectiveCodeLine: "",
			detail: { kind: "loopEnd", doNumber: loopEnd.doNumber, targetLine: loop.startLine }
		};
	}

	return { handled: false, detail: undefined };
}

function applyAssignments(codeLine, lineNumber, context) {
	const assignments = [];
	for (const assignment of findMacroAssignments(codeLine)) {
		if (assignment.macro.startsWith("#[")) {
			assumeUnknownMacros(assignment.macro.slice(2, -1), lineNumber, context);
		}
		const resolved = resolveMacroReference(assignment.macro, context.macroValues, context.macroAliases);
		if (!resolved) {
			addProblem(context, lineNumber, `Could not resolve assignment target ${assignment.macro}.`);
			continue;
		}
		if (lineNumber < context.firstExecutableLine && context.initialOverrides.has(resolved)) {
			continue;
		}
		const value = evaluateExpression(assignment.value, lineNumber, context);
		setMacroValue(context.macroValues, assignment.macro.startsWith("#[") ? resolved : assignment.macro, value, context.macroAliases);
		assignments.push({ macro: assignment.macro, value: assignment.value, resolvedValue: value, resolvedMacro: resolved });
	}
	return assignments;
}

function getMaskedLines(document) {
	const semicolonComments = getSemicolonMode(document) === "comment";
	const lines = new Array(document.lineCount);
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const masked = maskProtectedRanges(document.lineAt(lineNumber).text);
		lines[lineNumber] = semicolonComments ? maskSemicolonComment(masked) : masked;
	}
	return lines;
}

function findFirstExecutableGMLine(document, maskedLines = getMaskedLines(document)) {
	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		if (/(^|[^A-Za-z0-9_])[GgMm]\d+/.test(maskedLines[lineNumber])) {
			return lineNumber;
		}
	}
	return document.lineCount;
}

function evaluateConditionDetails(conditionText, lineNumber, context) {
	assumeUnknownMacros(conditionText, lineNumber, context);
	const result = evaluateConditionExpression(conditionText, context);
	if (result.error) {
		addProblem(context, lineNumber, `Couldn't evaluate the condition ${String(conditionText).trim()}: ${result.error}. KAIJU treats it as false.`);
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
function evaluateConditionExpression(conditionText, context) {
	const expression = stripBalancedOuterBrackets(conditionText);
	for (const keywords of [["OR", "XOR"], ["AND"]]) {
		const parts = splitTopLevelConditionWords(expression, keywords);
		if (!parts) continue;
		let { value, error } = evaluateConditionExpression(parts[0].text, context);
		for (const part of parts.slice(1)) {
			const next = evaluateConditionExpression(part.text, context);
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
	const left = explainNumericExpression(comparison.left, context.macroValues, context.macroAliases);
	const right = explainNumericExpression(comparison.right, context.macroValues, context.macroAliases);
	const failure = left.error || right.error;
	if (failure) return { value: false, error: describeNumericExpressionError(failure) };
	return { value: compareValues(left.value, right.value, comparison.operator, context.options.comparisonTolerance) };
}

const CONDITION_COMPARISONS = new Set(["EQ", "NE", "GT", "GE", "LT", "LE"]);

// Letter runs outside macro names, with their bracket depth. Compact FANUC
// text such as #1EQ1 or [#2]LT3AND#4GE5 yields EQ, LT, AND and GE.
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
		const run = expression.slice(index).match(/^[A-Za-z_]+/);
		if (run) {
			words.push({ word: run[0].toUpperCase(), start: index, end: index + run[0].length, depth });
			index += run[0].length;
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
		return { error: "it has more than one comparison without brackets or AND/OR between them" };
	}
	const [comparison] = comparisons;
	return {
		left: expression.slice(0, comparison.start).trim(),
		operator: comparison.word,
		right: expression.slice(comparison.end).trim()
	};
});

const stripBalancedOuterBrackets = memoizeByText(text => {
	let trimmed = String(text || "").trim();
	while (trimmed.startsWith("[")) {
		const token = readBracketToken(trimmed, 0);
		if (!token || token.end !== trimmed.length) break;
		trimmed = trimmed.slice(1, -1).trim();
	}
	return trimmed;
});

// Assignment values. A value KAIJU can't evaluate leaves the macro vacant and
// records why; division by zero also stops execution, as the control alarms.
function evaluateExpression(expression, lineNumber, context) {
	// #i = #0 deliberately empties #i. FANUC arithmetic reads an empty macro
	// as zero, so store zero rather than leaving an unknown input.
	if (/^\s*#0\s*$/.test(expression)) return 0;
	assumeUnknownMacros(expression, lineNumber, context);
	const result = explainNumericExpression(expression, context.macroValues, context.macroAliases);
	if (!result.error) return result.value;
	const text = String(expression).trim();
	if (result.error.code === "divideByZero") {
		const message = `Division by zero in ${text}: the control would alarm and stop here.`;
		addProblem(context, lineNumber, message);
		context.pendingAlarmReason = message;
		return NaN;
	}
	addProblem(context, lineNumber, `Couldn't evaluate ${text}: ${describeNumericExpressionError(result.error)}. The macro is left without a value.`);
	return NaN;
}

function assumeUnknownMacros(expression, lineNumber, context) {
	forEachMacroRead(expression, context.macroValues, context.macroAliases, macro => {
		// #0 is vacant by definition, never an unknown input.
		if (macro === "#0") return;
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		if (Number.isFinite(context.macroValues.get(macro)) || Number.isFinite(context.macroValues.get(resolved))) return;
		setMacroValue(context.macroValues, macro, 0, context.macroAliases);
		if (!context.assumptions.has(resolved)) context.assumptions.set(resolved, new Set());
		context.assumptions.get(resolved).add(lineNumber);
	});
}

function captureExpressionMacroValues(expression, context) {
	const values = {};
	for (const macro of getExpressionMacroReferences(expression, context.macroValues, context.macroAliases)) {
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		const value = context.macroValues.get(resolved);
		if (Number.isFinite(value)) {
			values[macro] = value;
			values[resolved] = value;
		}
	}
	return values;
}

function recordLineMacroValues(codeLine, lineNumber, context, assignments = []) {
	for (const { resolved, key } of getLineHistoryTargets(codeLine, lineNumber, context, assignments)) {
		const value = context.macroValues.get(resolved);
		if (!Number.isFinite(value)) {
			continue;
		}
		const history = context.lineMacroHistories.get(key) || { count: 0, values: [] };
		history.count++;
		if (history.count <= 10) {
			history.values.push(value);
		} else if (history.count === 11) {
			history.first = history.values.slice(0, 5);
			history.last = history.values.slice(-4);
			history.last.push(value);
			delete history.values;
		} else {
			history.last.shift();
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
		plan = reads
			? { names: new Set(reads), targets: makeHistoryTargets(new Set(reads), lineNumber, context) }
			: { names: undefined };
		context.historyPlans.set(lineNumber, plan);
	}
	if (plan.names && assignments.every(assignment => plan.names.has(assignment.resolvedMacro))) return plan.targets;
	return makeHistoryTargets(new Set([
		...(plan.names || getExpressionMacroReferences(codeLine, context.macroValues, context.macroAliases)),
		...assignments.map(assignment => assignment.resolvedMacro)
	]), lineNumber, context);
}

function makeHistoryTargets(macros, lineNumber, context) {
	return [...macros].map(macro => {
		const resolved = resolveMacroAlias(macro, context.macroAliases);
		return { resolved, key: `${lineNumber}:${resolved}` };
	});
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
	const match = statement && statement.rest.match(/^\s*THEN\b([\s\S]*)$/i);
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
	if (elseIndex === -1) return { thenBody: String(body || "").trim(), elseBody: undefined };
	return {
		thenBody: body.slice(0, elseIndex).trim(),
		elseBody: body.slice(elseIndex + 4).trim()
	};
}

function findTopLevelKeyword(text, keyword) {
	let depth = 0;
	for (let index = 0; index <= text.length - keyword.length; index++) {
		if (text[index] === "[") depth++;
		else if (text[index] === "]") depth = Math.max(0, depth - 1);
		if (depth !== 0 || text.slice(index, index + keyword.length).toUpperCase() !== keyword) continue;
		// Letters-only boundaries so compact text such as THEN#2=5ELSE#2=6 works.
		const before = text[index - 1];
		const after = text[index + keyword.length];
		if ((!before || !/[A-Za-z_#]/.test(before)) && (!after || !/[A-Za-z_]/.test(after))) return index;
	}
	return -1;
}

function findBlockElse(codeLine) {
	const match = maskBlockSkipPrefix(codeLine).match(/^\s*(?:N\d+\s*)?ELSE\b([\s\S]*)$/i);
	return match ? { body: match[1].trim(), start: match.index, end: match.index + 4 } : undefined;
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
				problems.push({ lineNumber, message: "ELSE has no matching IF THEN before it." });
			} else if (open.elseLine !== undefined) {
				problems.push({ lineNumber, message: "IF THEN block already has an ELSE." });
			} else {
				open.elseLine = lineNumber;
			}
			continue;
		}
		const blockEnd = findBlockEnd(codeLine);
		if (!blockEnd) continue;
		const open = stack.pop();
		if (!open) {
			problems.push({ lineNumber, message: "ENDIF has no matching IF THEN before it." });
			continue;
		}
		const structure = { startLine: open.lineNumber, elseLine: open.elseLine, endLine: lineNumber };
		blocks.set(open.lineNumber, structure);
		if (open.elseLine !== undefined) elses.set(open.elseLine, structure);
	}

	for (const open of stack) {
		problems.push({ lineNumber: open.lineNumber, message: "IF THEN has no matching ENDIF." });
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

function findWhileStart(codeLine) {
	const statement = readConditionalStatement(codeLine, "WHILE");
	const match = statement && statement.rest.match(/^\s*DO\s*(\d+)/i);
	return match ? { condition: statement.condition, doNumber: match[1] } : undefined;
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
	for (let lineNumber = startLine + 1; lineNumber < document.lineCount; lineNumber++) {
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

// A WHILE whose condition inputs are unchanged since its previous pass, and
// whose body has no way out (GOTO, alarm, program end), repeats forever. Catch
// that on the second pass instead of running to the step limit, which is the
// usual state of a loop that is still being written.
function isRunawayWhile(lineNumber, whileStart, condition, context) {
	const inputs = Object.entries(condition.macroValues);
	if (inputs.length > 1) inputs.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
	const key = JSON.stringify(inputs);
	const previous = context.whileConditionInputs.get(lineNumber);
	context.whileConditionInputs.set(lineNumber, key);
	if (!inputs.length || previous !== key) return false;
	return !whileBodyCanExit(lineNumber, whileStart.doNumber, context);
}

function whileBodyCanExit(lineNumber, doNumber, context) {
	if (context.whileBodyExits.has(lineNumber)) return context.whileBodyExits.get(lineNumber);
	const endLine = findMatchingEnd(context.document, lineNumber, doNumber, context.maskedLines);
	let canExit = endLine === undefined;
	for (let line = lineNumber + 1; !canExit && line < endLine; line++) {
		const codeLine = context.maskedLines[line];
		canExit = /GOTO/i.test(codeLine) || isMacroAlarmLine(codeLine) || isProgramEndLine(codeLine)
			|| /(?:^|[^A-Za-z_#])M\s*0*99(?![.\d])/i.test(codeLine);
	}
	context.whileBodyExits.set(lineNumber, canExit);
	return canExit;
}

function findOpenLoop(loopStack, doNumber) {
	return [...loopStack].reverse().find(loop => loop.doNumber === doNumber);
}

function buildLabelMap(document, maskedLines = getMaskedLines(document)) {
	const labels = new Map();
	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		const match = maskedLines[lineNumber].match(/^\s*N(\d+)/i);
		if (match && !labels.has(String(Number(match[1])))) {
			labels.set(String(Number(match[1])), lineNumber);
		}
	}
	return labels;
}

// The program's N labels, GOTOs, WHILE loops and end/alarm lines as written, read the way an
// execution reads them. `labels` has every N line, repeated numbers included;
// `gotos` give the line a fixed target resolves to (undefined when missing).
function readProgramFlow(document) {
	const blockDelete = getBlockDeleteEnabled(document);
	const maskedLines = blockDelete ? getMaskedLines(document).map(maskDeletedBlock) : getMaskedLines(document);
	const targets = buildLabelMap(document, maskedLines);
	const labels = [];
	const gotos = [];
	const loops = [];
	const ends = [];
	for (let lineNumber = 0; lineNumber < maskedLines.length; lineNumber++) {
		const codeLine = maskedLines[lineNumber];
		const label = codeLine.match(/^\s*N(\d+)/i);
		if (label) labels.push({ lineNumber, number: String(Number(label[1])), text: `N${label[1]}` });
		if (isMacroAlarmLine(codeLine)) ends.push({ lineNumber, kind: "alarm" });
		else if (isProgramEndLine(codeLine)) ends.push({ lineNumber, kind: "programEnd" });
		const { ifGoto, gotoTarget, whileStart } = getLineSyntax({}, lineNumber, codeLine);
		if (gotoTarget !== undefined) {
			const computed = !/^\d+$/.test(gotoTarget);
			gotos.push({
				lineNumber,
				target: computed ? gotoTarget : String(Number(gotoTarget)),
				computed,
				condition: ifGoto && ifGoto.condition,
				targetLine: computed ? undefined : targets.get(String(Number(gotoTarget)))
			});
		} else if (whileStart) {
			loops.push({
				lineNumber,
				condition: whileStart.condition,
				doNumber: whileStart.doNumber,
				endLine: findMatchingEnd(document, lineNumber, whileStart.doNumber, maskedLines)
			});
		}
	}
	return { codeLines: maskedLines, labels, gotos, loops, ends };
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
		value = evaluateNumericExpression(target, context.macroValues, context.macroAliases);
	}
	if (!Number.isSafeInteger(value) || value < 0) {
		addProblem(context, lineNumber, `GOTO ${target} must resolve to a non-negative whole sequence number.`, "blockedGoto");
		return { invalid: true };
	}
	const sequence = String(value);
	const targetLine = resolveTargetLabel(sequence, lineNumber, context);
	return { target: sequence, targetLine, invalid: targetLine === undefined };
}

function resolveTargetLabel(target, lineNumber, context) {
	const targetLine = context.labels.get(String(Number(target)));
	if (targetLine === undefined) {
		addProblem(context, lineNumber, `Could not find target N${target}.`, "blockedGoto");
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

function isProgramEndLine(codeLine) {
	return /\bM\s*(?:0?2|30)(?![.\d])/i.test(codeLine);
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

// Macro names rarely change between jumps, so their sorted order is kept.
function makeExecutionStateKey(context) {
	const { macroValues } = context;
	let names = context.stateKeyNames;
	if (names.length !== macroValues.size || !names.every(name => macroValues.has(name))) {
		names = context.stateKeyNames = [...macroValues.keys()].sort();
	}
	let key = "";
	for (const name of names) {
		const value = macroValues.get(name);
		if (Number.isFinite(value)) key += `${name}=${value}|`;
	}
	return key;
}

function attachTraceOutputLines(trace, decompositionLines) {
	if (!trace || !Array.isArray(trace.executionEntries)) return trace;
	const linesBySource = new Map();
	for (const line of decompositionLines || []) {
		const queue = linesBySource.get(line.sourceLineNumber) || [];
		queue.push(line);
		linesBySource.set(line.sourceLineNumber, queue);
	}
	for (const entry of trace.executionEntries) {
		const queue = linesBySource.get(entry.lineNumber);
		if (!queue || !queue.length) continue;
		const line = queue.shift();
		entry.decompositionLineNumber = line.lineNumber;
		entry.traceLine = line.line;
	}
	return trace;
}

// A "blockedGoto" problem is the taken GOTO that stopped the run.
function addProblem(context, lineNumber, message, kind) {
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
	getMacroHistory,
	attachTraceOutputLines
};
