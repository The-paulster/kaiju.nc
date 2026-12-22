// Role: own KAIJU Alert diagnostics. Keep protected-text parsing in
// MetaTextRanges.js and nonblocking Sense fork notices in kaijuSense/fork.js.
const vscode = require("vscode");
const {
	getCommentRanges,
	getAngleBracketRanges,
	isInsideRange,
	maskProtectedRanges,
	maskSemicolonComment
} = require("../MetaTextRanges");
const {
	getAliasModeState,
	getUndefinedAliasOccurrences
} = require("../kaijuAlias");
const { getAliasOptions } = require("../kaijuAlias/options");
const { createMotionCheck, parseWords, getMotionCodeForGCode, getMotionCode, getCycleRepeatWordRanges, describeNotSimulatedBlock, findMachineCommandMotion } = require("../MetaMotionEngine");
const { buildConditionalStructures, buildExecutionTrace, readProgramFlow, addTraceObserver, scheduleExecutionTrace } = require("../MetaExecutionTrace");
const { G_CODE_OPERATIONS } = require("../MetaGCodeDialect");
const { isMachineCommandWord } = require("../MetaMachineCommands");
const { onDidChangeMachineMode } = require("../MetaMachineMode");
const { getAlertOptions } = require("./options");
const { inspectOrphanMacros, inspectUnlistedMacros } = require("../MetaMacroInspection");
const { parseMacroRanges, isMacroInRanges, readMacroToken, readBracketToken } = require("../MetaMacroEngine");
const { getOrphanKillerOptions } = require("../kaijuOrphanKiller/options");
const { initializeAlertState, onDidChangeOrphanAlerts } = require("./state");

const DIAGNOSTIC_SOURCE = "Kaiju Alert";
const UNDEFINED_ALIAS_DIAGNOSTIC_DELAY_MS = 900;
const EDIT_DIAGNOSTIC_DELAY_MS = 250;
const LARGE_DOCUMENT_LINES = 20000;

function registerDiagnostics(context) {
	initializeAlertState(context);
	const diagnostics = vscode.languages.createDiagnosticCollection("gcode");
	const undefinedAliasTimers = new Map();
	const editTimers = new Map();
	context.subscriptions.push({ dispose: () => {
		for (const timer of [...editTimers.values(), ...undefinedAliasTimers.values()]) clearTimeout(timer);
	} });
	context.subscriptions.push(diagnostics);
	// Published when the passive trace finishes, so it has its own collection.
	const motionDiagnostics = vscode.languages.createDiagnosticCollection("gcode-motion");
	context.subscriptions.push(motionDiagnostics, addTraceObserver(document => {
		const check = createTraceDiagnosticsCheck(document, getAlertOptions(document));
		return {
			visitLine: check.visitLine,
			finish: trace => motionDiagnostics.set(document.uri, check.finish(trace))
		};
	}, { getSignature: getTraceCheckSignature }));
	const updateDiagnostics = (document, collection) => updateAlertDiagnostics(document, collection, { motionFromTrace: true });
	// Reruns only when the settings the motion checks use have changed.
	const retrace = document => scheduleExecutionTrace(document);

	if (vscode.window.activeTextEditor) {
		updateDiagnostics(vscode.window.activeTextEditor.document, diagnostics);
	}

	context.subscriptions.push(
		onDidChangeOrphanAlerts(document => updateDiagnostics(document, diagnostics)),
		vscode.window.onDidChangeActiveTextEditor(editor => {
			if (editor) {
				updateDiagnostics(editor.document, diagnostics);
			}
		}),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (event.document.languageId !== "gcode" || !event.contentChanges.length) return;
			// Never analyse on every keystroke: a quick pass once typing pauses,
			// then the full pass (including undefined aliases) a little later.
			scheduleEditDiagnostics(event.document, diagnostics, editTimers);
			scheduleUndefinedAliasDiagnostics(event.document, diagnostics, undefinedAliasTimers);
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (
				event.affectsConfiguration("kaijuNC.alerts")
				|| event.affectsConfiguration("kaijuNC.orphanKiller.ignoredMacros")
				|| event.affectsConfiguration("kaijuNC.alias")
				|| event.affectsConfiguration("kaijuNC.chronoblade.machineMode")
				|| event.affectsConfiguration("kaijuNC.chronoblade.gCodeDialect")
				|| event.affectsConfiguration("kaijuNC.chronoblade.xAxisMode")
				|| event.affectsConfiguration("kaijuNC.gCodeDialect")
				|| event.affectsConfiguration("kaijuNC.machineProfiles")
				|| event.affectsConfiguration("kaijuNC.syntax.unresolvedGotos.enabled")
			) {
				for (const editor of vscode.window.visibleTextEditors) {
					updateDiagnostics(editor.document, diagnostics);
					retrace(editor.document);
				}
			}
		}),
		onDidChangeMachineMode(document => {
			updateDiagnostics(document, diagnostics);
			retrace(document);
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			clearUndefinedAliasTimer(document, undefinedAliasTimers);
			clearUndefinedAliasTimer(document, editTimers);
			diagnostics.delete(document.uri);
			motionDiagnostics.delete(document.uri);
		})
	);
}

function updateAlertDiagnostics(document, diagnostics, updateOptions = {}) {
	if (document.languageId !== "gcode") {
		diagnostics.delete(document.uri);
		return;
	}

	const includeUndefinedAliases = updateOptions.includeUndefinedAliases !== false;
	const warnings = [];
	const options = getAlertOptions(document);
	if (options.profileError) {
		const diagnostic = new vscode.Diagnostic(new vscode.Range(0, 0, 0, Math.max(1, document.lineAt(0).text.length)),
			`${options.profileError} Switch machines from the KAIJU Machine item in the bottom bar. Motion checks are paused until then.`, vscode.DiagnosticSeverity.Warning);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "profileUnavailable";
		warnings.push(diagnostic);
		options.warnUnboundGCodes = false;
		options.warnRapidFeed = false;
		options.warnMissingFeed = false;
	}
	// Each program in the file numbers its own lines.
	let seenSequenceNumbers = new Map();
	const programStarts = new Set(readProgramFlow(document).programs.slice(1).map(program => program.startLine));
	const sequenceNumberOrder = { previous: null };
	// Live, the trace checks ride on the passive trace and publish separately.
	if (!updateOptions.motionFromTrace) {
		const check = createTraceDiagnosticsCheck(document, options);
		if (check.enabled) warnings.push(...check.finish(buildExecutionTrace(document, { visitLine: check.visitLine })));
	}
	const bindingMode = options.machineMode === "mill" ? "mill" : "lathe";
	const boundGCodes = options.warnUnboundGCodes
		? Object.values(options.gCodeDialect.bindings[bindingMode]).filter(binding => binding && (binding.letter || "G") === "G").map(binding => binding.code)
		: [];

	if (options.warnUnresolvedGotos) {
		warnings.push(...makeUnresolvedGotoTargetWarnings(document));
	}
	if (options.warnOrphanMacros) {
		warnings.push(...makeOrphanMacroWarnings(document));
	}
	if (options.warnUsableMacros && options.usableMacros) {
		warnings.push(...makeUnlistedMacroWarnings(findUnlistedMacros(document, options), options));
	}
	if (options.warnMixedAliasMode) {
		warnings.push(...makeMixedAliasModeWarnings(document));
	}
	if (includeUndefinedAliases && options.warnUndefinedAliases) {
		warnings.push(...makeUndefinedAliasWarnings(document));
	}
	if (options.warnUnmatchedLoops) {
		warnings.push(...makeUnmatchedLoopWarnings(document));
		warnings.push(...makeUnmatchedConditionalWarnings(document));
	}

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		// Where ";" starts a comment (LinuxCNC, Mach), nothing after it is code.
		const rawLine = document.lineAt(lineNumber).text;
		const line = options.semicolonMode === "comment" ? maskSemicolonComment(rawLine) : rawLine;
		const ignoreRanges = [
			...getCommentRanges(line),
			...getAngleBracketRanges(line),
			...getNamedMacroRanges(line)
		];

		warnings.push(...makeUnbalancedDelimiterWarnings(line, lineNumber));
		warnings.push(...makeAddressInsideBracketWarnings(line, lineNumber, ignoreRanges));
		if (options.warnMultipleCommentParenthesisWarnings) {
			warnings.push(...makeMultipleCommentParenthesisWarnings(line, lineNumber));
		}
		if (programStarts.has(lineNumber)) {
			seenSequenceNumbers = new Map();
			sequenceNumberOrder.previous = null;
		}
		if (options.warnDuplicateSequenceNumbers) {
			warnings.push(...makeDuplicateSequenceNumberWarnings(line, lineNumber, ignoreRanges, seenSequenceNumbers));
		}
		if (options.warnSequenceNumberOrder) {
			warnings.push(...makeOutOfOrderSequenceNumberWarnings(line, lineNumber, ignoreRanges, sequenceNumberOrder));
		}
		if (options.warnNonAscii) {
			warnings.push(...makeNonAsciiWarnings(line, lineNumber));
		}
		if (options.warnAdjacentOperators) {
			warnings.push(...makeAdjacentOperatorWarnings(line, lineNumber, ignoreRanges));
		}
		if (options.warnUnboundGCodes) {
			warnings.push(...makeUnboundGCodeWarnings(line, lineNumber, options, bindingMode, boundGCodes));
		}
		if (options.warnRapidFeed) {
			warnings.push(...makeRapidFeedWarnings(line, lineNumber, options));
		}
		if (options.warnDuplicateAddresses) {
			warnings.push(...makeDuplicateAddressWarnings(line, lineNumber, options));
		}
		if (options.warnNotSimulated && !options.profileError) {
			warnings.push(...makeNotSimulatedNotes(line, lineNumber, options));
		}

		// Canned-cycle repeat counts (K) are whole numbers by design.
		const decimalIgnoreRanges = [...ignoreRanges, ...getCycleRepeatWordRanges(line, options)];
		const directAddressRegex = /\b([XYZUVWABCIJKRFxyzuvwabcijkrf])([-+]?\d+)(?![.\d])/g;

		let match;
		while ((match = directAddressRegex.exec(line)) !== null) {
			const start = match.index;
			const end = start + match[0].length;

			if (isInsideRange(start, decimalIgnoreRanges)) {
				continue;
			}

			warnings.push(
				makeMissingDecimalWarning(
					lineNumber,
					start,
					end,
					match[0]
				)
			);
		}

		const bracketAddressStartRegex = /\b([XYZUVWABCIJKRFxyzuvwabcijkrf])\[/g;

		while ((match = bracketAddressStartRegex.exec(line)) !== null) {
			const addressStart = match.index;
			const openBracketIndex = addressStart + 1;

			if (line[addressStart - 1] === "#" || isInsideRange(addressStart, decimalIgnoreRanges)) {
				continue;
			}

			const bracketToken = readBracketToken(line, openBracketIndex);
			if (!bracketToken) {
				continue;
			}

			const expressionStartInLine = openBracketIndex + 1;
			const expression = line.slice(expressionStartInLine, bracketToken.end - 1);
			const integerLiteralRegex = /(^|[^#A-Za-z0-9_.])([-+]?\d+(?:[eE][-+]?\d+)?)(?![.\dA-Za-z_])/g;

			let innerMatch;
			while ((innerMatch = integerLiteralRegex.exec(expression)) !== null) {
				const prefix = innerMatch[1];
				let numberText = innerMatch[2];
				if (/[eE]/.test(numberText)) {
					continue;
				}
				if ((prefix === "+" || prefix === "-") && /(?:\d+(?:\.\d*)?|\.\d+)[eE]$/.test(expression.slice(0, innerMatch.index))) {
					continue;
				}
				let numberStart = expressionStartInLine + innerMatch.index + prefix.length;
				if (prefix === "]" && /^[+-]/.test(numberText)) {
					numberStart += 1;
					numberText = numberText.slice(1);
				}
				const numberEnd = numberStart + numberText.length;

				if (isInsideRange(numberStart, decimalIgnoreRanges)) {
					continue;
				}

				warnings.push(
					makeMissingDecimalWarning(
						lineNumber,
						numberStart,
						numberEnd,
						numberText
					)
				);
			}

			bracketAddressStartRegex.lastIndex = bracketToken.end;
		}
	}

	diagnostics.set(document.uri, warnings);
}

// What only a run can show: the motion checks, a GOTO or call that blocked it, macro
// calls it had to skip, and which macro an indirect #[...] is.
function createTraceDiagnosticsCheck(document, options) {
	const motion = createMotionDiagnosticsCheck(document, options);
	return {
		enabled: Boolean(motion) || options.warnUnresolvedGotos || Boolean(options.warnUsableMacros && options.usableMacros),
		visitLine: motion ? motion.visitLine : () => {},
		finish: trace => [
			...(motion ? motion.finish() : []),
			...(options.warnNotSimulated ? makeSkippedCallWarnings(document, trace) : []),
			...(options.warnUsableMacros && options.usableMacros ? makeIndirectUnlistedMacroWarnings(document, trace, options) : []),
			...(options.warnUnresolvedGotos ? makeBlockedWarnings(document, trace) : [])
		]
	};
}

// A GOTO to a number the file lacks is already flagged as written, so this is
// for a target only known when it runs, or an N block that block delete skips.
function makeBlockedWarnings(document, trace) {
	const problem = trace.problems.find(item => item.kind === "blockedGoto" || item.kind === "blockedCall");
	if (!problem) return [];
	const { lineNumber } = problem;
	if (makeUnresolvedGotoTargetWarnings(document).some(warning => warning.range.start.line === lineNumber)) return [];
	const isGoto = problem.kind === "blockedGoto";
	const assumed = [...trace.assumptions].filter(([, lines]) => lines.has(lineNumber)).map(([macro]) => macro);
	const [empty, zero] = [assumed.filter(macro => trace.assumedEmpty.has(macro)), assumed.filter(macro => !trace.assumedEmpty.has(macro))];
	const diagnostic = new vscode.Diagnostic(
		getCodeRange(document, lineNumber, isGoto ? /GOTO[^;]*/i : /[^\s;][^;]*/),
		`Blocked ${isGoto ? "GOTO" : "call"}. ${problem.message} Trace stops here.${zero.length ? ` KAIJU used 0 for ${zero.join(", ")}, which this program doesn't set.` : ""}${empty.length ? ` KAIJU doesn't know ${empty.join(", ")}, so it read as empty.` : ""}`,
		assumed.length ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = problem.kind;
	return [diagnostic];
}

// Once per missing macro program, where it is first called: a probing program
// can call one on every other line.
function makeSkippedCallWarnings(document, trace) {
	const linesByMessage = new Map();
	for (const { kind, message, lineNumber } of trace.problems) {
		if (kind !== "skippedCall") continue;
		if (!linesByMessage.has(message)) linesByMessage.set(message, []);
		linesByMessage.get(message).push(lineNumber);
	}
	return [...linesByMessage].map(([message, lines]) => {
		const others = lines.length - 1;
		const diagnostic = new vscode.Diagnostic(
			getCodeRange(document, Math.min(...lines), /[^\s;][^;]*/),
			`${message}${others ? ` The same on ${others} other ${others === 1 ? "line" : "lines"}.` : ""}`,
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "skippedCall";
		return diagnostic;
	});
}

function getCodeRange(document, lineNumber, pattern) {
	const code = maskProtectedRanges(document.lineAt(lineNumber).text);
	const match = code.match(pattern);
	return match
		? new vscode.Range(lineNumber, match.index, lineNumber, match.index + match[0].trimEnd().length)
		: new vscode.Range(lineNumber, 0, lineNumber, code.length);
}

// Arc and feed diagnostics for the lines a trace executes: GOTO, WHILE and the
// branch taken, up to M30.
function createMotionDiagnosticsCheck(document, options) {
	const safety = options.safety;
	const toolChanges = Boolean(safety) && (Number.isFinite(options.toolChangeZ) || Number.isFinite(options.toolChangeMaxZ));
	const safetyChecks = safety && (Number.isFinite(safety.maxCuttingFeed) || Number.isFinite(safety.spindleWarningRpm)
		|| safety.requireCssLimit || safety.warnMillSpindleStopped || safety.warnLatheSpindleStopped || safety.warnLiveToolStopped);
	if (options.profileError || !(options.warnIllegalArcs || options.warnMissingFeed || options.warnNotSimulated || toolChanges || safetyChecks)) return undefined;
	const check = createMotionCheck(document, options, {
		arcs: options.warnIllegalArcs, feed: options.warnMissingFeed, corners: options.warnNotSimulated,
		toolChanges, safety: safetyChecks
	});
	return {
		visitLine: check.visitLine,
		finish: () => {
			const { arcs, missingFeeds, corners, lowToolChanges, safetyFindings } = check.finish();
			return [
				...missingFeeds.map(makeMissingFeedWarning),
				...lowToolChanges.map(item => makeToolChangeZWarning(item, options)),
				...safetyFindings.map(makeSafetyWarning),
				...corners.map(corner => makeNotSimulatedNote(corner.lineNumber, corner.word, corner.message)),
				...[...arcs].flatMap(([lineNumber, arc]) => makeIllegalArcWarnings(lineNumber, arc))
			];
		}
	};
}

// Settings the trace checks depend on; other alert switches don't need a trace.
function getTraceCheckSignature(document) {
	const options = getAlertOptions(document);
	return JSON.stringify(Object.entries(options).filter(([name]) => !name.startsWith("warn")
		|| name === "warnIllegalArcs" || name === "warnMissingFeed" || name === "warnNotSimulated" || name === "warnUsableMacros" || name === "warnUnresolvedGotos"));
}

function makeOrphanMacroWarnings(document) {
	return inspectOrphanMacros(document, getOrphanKillerOptions(document)).undefinedUses.map(item => {
		const first = item.occurrences[0];
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(first.line, first.start, first.line, first.end),
			`${item.macro} is used without an assignment or an Alias declaration in this file. It may be supplied by a calling program or the controller. Turn off via KAIJU Quick Toggles > Orphan alerts for this file, or disable Orphan Alerts in Settings.`,
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "orphanMacro";
		return diagnostic;
	});
}

function findUnlistedMacros(document, options) {
	return inspectUnlistedMacros(document, { ranges: parseMacroRanges(options.usableMacros), semicolonComments: options.semicolonMode === "comment" });
}

// Once per macro, where the program first uses it.
function makeUnlistedMacroWarnings(items, options) {
	return items.map(({ macro, name, lines, occurrences: [first] }) => {
		const others = lines.length - 1;
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(first.line, first.start, first.line, first.end),
			`${macro}${name ? ` (${name})` : ""} isn't in the usable macros of ${options.machineLabel}: ${options.usableMacros}.${others ? ` It is used on ${others} other ${others === 1 ? "line" : "lines"}.` : ""} Change the list on the machine page's Machine tab.`,
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "unlistedMacro";
		return diagnostic;
	});
}

// The macros an indirect #[...] turned out to be. One the program also names is
// already reported, and an address worked out from an assumed macro isn't known.
function makeIndirectUnlistedMacroWarnings(document, trace, options) {
	const ranges = parseMacroRanges(options.usableMacros);
	const linesByMacro = new Map();
	for (const key of trace.lineMacroHistories.keys()) {
		const [lineText, macro] = key.split(":");
		if (macro === "#0" || isMacroInRanges(macro, ranges) !== false || Number(lineText) >= document.lineCount) continue;
		if ([...trace.assumptions].some(([assumed, lines]) => assumed !== macro && lines.has(Number(lineText)))) continue;
		if (!linesByMacro.has(macro)) linesByMacro.set(macro, []);
		linesByMacro.get(macro).push(Number(lineText));
	}
	if (!linesByMacro.size) return [];
	for (const { macro } of findUnlistedMacros(document, options)) linesByMacro.delete(macro);
	return makeUnlistedMacroWarnings([...linesByMacro].map(([macro, found]) => {
		const lines = found.sort((left, right) => left - right);
		const code = maskProtectedRanges(document.lineAt(lines[0]).text);
		const { start, end } = readMacroToken(code, code.indexOf("#[")) || { start: 0, end: code.length };
		return { macro, name: "", lines, occurrences: [{ line: lines[0], start, end }] };
	}), options);
}

const FOLLOWED_CALLS = new Set([G_CODE_OPERATIONS.SUBPROGRAM_CALL, G_CODE_OPERATIONS.MACRO_CALL,
	G_CODE_OPERATIONS.MODAL_MACRO_CALL, G_CODE_OPERATIONS.BLOCK_MACRO_CALL]);

// Information, not a problem: the block is valid, KAIJU just doesn't simulate it.
function makeNotSimulatedNotes(line, lineNumber, options) {
	const found = describeNotSimulatedBlock(maskProtectedRanges(line), options);
	// Trace follows calls, and the ones it can't are reported there.
	if (found && FOLLOWED_CALLS.has(found.operation)) return [];
	const notes = found && found.word ? [makeNotSimulatedNote(lineNumber, found.word, found.message)] : [];
	const ignored = findMachineCommandMotion(maskProtectedRanges(line), options);
	if (ignored) {
		const note = makeNotSimulatedNote(lineNumber, ignored.word, `${ignored.motion} does nothing here: ${ignored.command} is listed under codes that aren't moves, so the whole block is that command. Put the move on its own line.`);
		note.severity = vscode.DiagnosticSeverity.Warning;
		note.code = "machineCommandMotion";
		notes.push(note);
	}
	return notes;
}

function makeNotSimulatedNote(lineNumber, word, message) {
	const range = word || { start: 0, end: 1 };
	const diagnostic = new vscode.Diagnostic(
		new vscode.Range(lineNumber, range.start, lineNumber, range.end),
		message,
		// A Hint keeps this message on hover without a squiggle under every such word.
		vscode.DiagnosticSeverity.Hint
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = "notSimulated";
	return diagnostic;
}

function makeRapidFeedWarnings(line, lineNumber, options) {
	const words = parseWords(maskProtectedRanges(line));
	const motionWords = words.filter(word => word.letter === "G"
		&& /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(word.raw)
		&& Number.isFinite(getMotionCodeForGCode(word.value, options)));
	const warnings = [];
	// Two motion codes in one block: the control uses the last one.
	if (new Set(motionWords.map(word => getMotionCodeForGCode(word.value, options))).size > 1) {
		const last = motionWords[motionWords.length - 1];
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(lineNumber, motionWords[0].start, lineNumber, last.end),
			`This block has more than one motion code (${motionWords.map(word => `G${word.raw}`).join(", ")}). The control uses the last one, G${last.raw}.`,
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "multipleMotionCodes";
		warnings.push(diagnostic);
	}
	// The block's effective motion, as the motion engine reads it.
	if (!motionWords.length || getMotionCode(words, options) !== 0) return warnings;

	return warnings.concat(words.filter(word => word.letter === "F").map(word => {
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(lineNumber, word.start, lineNumber, word.end),
			"Feed rate on a rapid block. Check whether a feed move was intended.",
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "rapidFeed";
		return diagnostic;
	}));
}

// The first feed move run before any F word: the control has no feed for it.
function makeMissingFeedWarning(item) {
	const range = item.word || { start: 0, end: 1 };
	const diagnostic = new vscode.Diagnostic(
		new vscode.Range(item.lineNumber, range.start, item.lineNumber, range.end),
		item.zeroFeed
			? "Feed move with a zero feed rate. The control alarms or doesn't move; set a positive F."
			: "Feed move before any feed rate is set. No block run before it gives an F word, so the control has no feed for it (FANUC alarms). Add F here or earlier.",
		vscode.DiagnosticSeverity.Warning
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = "missingFeed";
	return diagnostic;
}

function makeToolChangeZWarning(item, options) {
	const limit = item.above ? options.toolChangeMaxZ : options.toolChangeZ;
	const direction = item.above ? "above" : "below";
	const bound = item.above ? "highest" : "lowest";
	const frame = options.toolChangeZFrame;
	const z = frame === "machine" ? "machine Z" : /^G5[4-9]$/.test(frame) ? `${frame} Z` : "Z";
	return makeSafetyDiagnostic(item, "toolChangeZ",
		`Tool change at ${z}${formatSafetyNumber(item.z)}, ${direction} this machine's ${bound} tool change Z of ${formatSafetyNumber(limit)}. Check the position or review the limit on the Safety tab.`);
}

function makeSafetyWarning(item) {
	const value = formatSafetyNumber(item.value);
	const limit = formatSafetyNumber(item.limit);
	switch (item.kind) {
		case "excessiveFeed": {
			const units = item.units === "inch" ? "in/min" : "mm/min";
			return makeSafetyDiagnostic(item, item.kind, `Cutting feed reaches ${value} ${units}, above the profile limit of ${limit} ${units}.`);
		}
		case "excessiveSpindleRpm":
			return makeSafetyDiagnostic(item, item.kind,
				`${item.css ? "Estimated CSS spindle speed reaches" : "Programmed spindle speed is"} ${value} RPM, above the profile warning threshold of ${limit} RPM.`);
		case "missingCssLimit":
			return makeSafetyDiagnostic(item, item.kind,
				`Constant surface speed is running without a programmed RPM limit. Set the limit with ${item.limitWord} before running in CSS.`);
		case "spindleStopped":
			return makeSafetyDiagnostic(item, item.kind, `Cutting move with the ${item.spindle} stopped.`);
	}
}

function formatSafetyNumber(value) {
	return Number(Number(value).toFixed(4));
}

function makeSafetyDiagnostic(item, code, message) {
	const range = item.word || { start: 0, end: 1 };
	const diagnostic = new vscode.Diagnostic(
		new vscode.Range(item.lineNumber, range.start, item.lineNumber, range.end),
		message,
		vscode.DiagnosticSeverity.Warning
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = code;
	return diagnostic;
}

// Addresses that must appear once per block. G, M and others can repeat.
const SINGLE_ADDRESS_LETTERS = new Set(["X", "Y", "Z", "U", "V", "W", "A", "B", "C", "I", "J", "K", "R", "F", "S"]);
const SINGLE_ADDRESS_MASK = [...SINGLE_ADDRESS_LETTERS].reduce((mask, letter) => mask | (1 << (letter.charCodeAt(0) - 65)), 0);
const MACRO_CALL_CODES = [65, 66, 66.1];

// Cheap first look: does any single-use letter occur twice on the line at all?
// Most lines have no repeat, so they skip word parsing entirely.
function hasRepeatedAddressLetter(text) {
	let seen = 0;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index) & 0xDF;
		if (code < 65 || code > 90) continue;
		const bit = 1 << (code - 65);
		if (!(SINGLE_ADDRESS_MASK & bit)) continue;
		if (seen & bit) return true;
		seen |= bit;
	}
	return false;
}

// The same axis, arc, feed or spindle address twice in one block, such as
// G1 X10. X20.: KAIJU uses the last one and many controls alarm. Each ";"
// ends a block. Macro calls are skipped: their argument specification II
// repeats I, J and K on purpose. Comma addresses (,R ,C) are separate words.
function makeDuplicateAddressWarnings(line, lineNumber, options) {
	if (!hasRepeatedAddressLetter(line)) return [];
	const masked = maskProtectedRanges(line);
	if (!hasRepeatedAddressLetter(masked)) return [];
	const warnings = [];
	let offset = 0;
	for (const block of masked.split(";")) {
		const blockOffset = offset;
		offset += block.length + 1;
		const words = parseWords(block);
		const firstByLetter = new Map();
		const repeats = [];
		for (const word of words) {
			if (!SINGLE_ADDRESS_LETTERS.has(word.letter)) continue;
			const first = firstByLetter.get(word.letter);
			if (first) repeats.push({ first, word });
			else firstByLetter.set(word.letter, word);
		}
		if (!repeats.length) continue;
		if (words.some(word => word.letter === "G" && MACRO_CALL_CODES.some(code => Math.abs(word.value - code) < 0.000001))) continue;
		const call = describeNotSimulatedBlock(block, options);
		if (call && call.kind === "call") continue;
		for (const { first, word } of repeats) {
			const diagnostic = new vscode.Diagnostic(
				new vscode.Range(lineNumber, blockOffset + word.start, lineNumber, blockOffset + word.end),
				`${word.letter} appears twice in this block (${first.letter}${first.raw} and ${word.letter}${word.raw}). KAIJU uses the last one; many controls stop with an alarm.`,
				vscode.DiagnosticSeverity.Warning
			);
			diagnostic.source = DIAGNOSTIC_SOURCE;
			diagnostic.code = "duplicateAddress";
			warnings.push(diagnostic);
		}
	}
	return warnings;
}

function makeUnboundGCodeWarnings(line, lineNumber, options, mode, boundGCodes) {
	const warnings = [];
	for (const word of parseWords(maskProtectedRanges(line))) {
		// Static membership checks only: macro and expression G values need execution context.
		if (word.letter !== "G" || !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(word.raw)) continue;
		if (isMachineCommandWord(word, options)) continue;
		if (boundGCodes.some(code => Math.abs(code - word.value) < 0.000000001)) continue;
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(lineNumber, word.start, lineNumber, word.end),
			`G${word.raw} is not listed in the ${mode === "mill" ? "Mill" : "Lathe"} bindings for G-code profile "${options.gCodeDialect.label}".`,
			vscode.DiagnosticSeverity.Warning
		);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "unboundGCode";
		warnings.push(diagnostic);
	}
	return warnings;
}

function makeIllegalArcWarnings(lineNumber, arc) {
	if (!arc || !arc.validation || arc.validation.valid !== false) {
		return [];
	}

	const range = arc.motionRange || { start: 0, end: 1 };
	const diagnostic = new vscode.Diagnostic(
		new vscode.Range(lineNumber, range.start, lineNumber, range.end),
		`Illegal arc: ${arc.validation.message}`,
		vscode.DiagnosticSeverity.Error
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	return [diagnostic];
}

function scheduleEditDiagnostics(document, diagnostics, timers) {
	clearUndefinedAliasTimer(document, timers);
	// Very large programs skip the quick pass; the full pass follows shortly.
	if (document.lineCount > LARGE_DOCUMENT_LINES) return;
	const timer = setTimeout(() => {
		timers.delete(document.uri.toString());
		updateAlertDiagnostics(document, diagnostics, { includeUndefinedAliases: false, motionFromTrace: true });
	}, EDIT_DIAGNOSTIC_DELAY_MS);
	timers.set(document.uri.toString(), timer);
}

function scheduleUndefinedAliasDiagnostics(document, diagnostics, timers) {
	clearUndefinedAliasTimer(document, timers);

	if (document.languageId !== "gcode") {
		return;
	}

	const timer = setTimeout(() => {
		timers.delete(document.uri.toString());
		updateAlertDiagnostics(document, diagnostics, { motionFromTrace: true });
	}, UNDEFINED_ALIAS_DIAGNOSTIC_DELAY_MS);

	timers.set(document.uri.toString(), timer);
}

function clearUndefinedAliasTimer(document, timers) {
	const key = document.uri.toString();
	const timer = timers.get(key);

	if (!timer) {
		return;
	}

	clearTimeout(timer);
	timers.delete(key);
}

function getNamedMacroRanges(line) {
	const ranges = [];
	const macroRegex = /#[A-Za-z_][A-Za-z0-9_]*/g;
	let match;

	while ((match = macroRegex.exec(line)) !== null) {
		ranges.push({
			start: match.index,
			end: match.index + match[0].length - 1
		});
	}

	return ranges;
}

function makeUnresolvedGotoTargetWarnings(document) {
	const warnings = [];
	const programs = readProgramFlow(document).programs;
	let labels;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const program = programs.find(item => item.startLine === lineNumber);
		if (program) labels = getSequenceLabels(document, program);
		const line = document.lineAt(lineNumber).text;
		const codeLine = maskProtectedRanges(line);
		const gotoRegex = /\bGOTO\s*(N?)(\d+)(?![.\d])/gi;
		let match;

		while ((match = gotoRegex.exec(codeLine)) !== null) {
			const normalizedTarget = normalizeSequenceNumber(match[2]);

			if (labels.has(normalizedTarget)) {
				continue;
			}

			const targetText = `${match[1]}${match[2]}`;
			const targetStart = match.index + match[0].length - targetText.length;

			warnings.push(
				makeUnresolvedGotoTargetWarning(
					lineNumber,
					targetStart,
					targetStart + targetText.length,
					targetText.toUpperCase()
				)
			);
		}
	}

	return warnings;
}

function getSequenceLabels(document, program) {
	const labels = new Set();

	for (let lineNumber = program.startLine; lineNumber <= program.endLine; lineNumber++) {
		const codeLine = maskProtectedRanges(document.lineAt(lineNumber).text);
		const match = codeLine.match(/^\s*[Nn](\d+)(?![.\d])/);

		if (match) {
			labels.add(normalizeSequenceNumber(match[1]));
		}
	}

	return labels;
}

function normalizeSequenceNumber(text) {
	return String(Number.parseInt(text, 10));
}

function makeDuplicateSequenceNumberWarnings(line, lineNumber, ignoreRanges, seenSequenceNumbers) {
	const warnings = [];
	const sequenceNumberRegex = /\b[Nn](\d+)(?![.\d])/g;
	let match;

	while ((match = sequenceNumberRegex.exec(line)) !== null) {
		const start = match.index;
		const end = start + match[0].length;

		if (isInsideRange(start, ignoreRanges)) {
			continue;
		}

		const normalizedSequenceNumber = String(Number.parseInt(match[1], 10));
		const previous = seenSequenceNumbers.get(normalizedSequenceNumber);

		if (previous) {
			warnings.push(
				makeDuplicateSequenceNumberWarning(
					lineNumber,
					start,
					end,
					match[0].toUpperCase(),
					previous.lineNumber
				)
			);
			continue;
		}

		seenSequenceNumbers.set(normalizedSequenceNumber, { lineNumber });
	}

	return warnings;
}

function makeOutOfOrderSequenceNumberWarnings(line, lineNumber, ignoreRanges, sequenceNumberOrder) {
	const warnings = [];
	const sequenceNumberRegex = /\b[Nn](\d+)(?![.\d])/g;
	let match;

	while ((match = sequenceNumberRegex.exec(line)) !== null) {
		const start = match.index;
		const end = start + match[0].length;

		if (isInsideRange(start, ignoreRanges)) {
			continue;
		}

		const value = Number.parseInt(match[1], 10);
		const text = match[0].toUpperCase();
		const previous = sequenceNumberOrder.previous;

		if (previous && value < previous.value) {
			warnings.push(
				makeOutOfOrderSequenceNumberWarning(
					lineNumber,
					start,
					end,
					text,
					previous.text,
					previous.lineNumber
				)
			);
		}

		sequenceNumberOrder.previous = { value, text, lineNumber };
	}

	return warnings;
}

function makeNonAsciiWarnings(line, lineNumber) {
	const warnings = [];

	for (let index = 0; index < line.length;) {
		const codePoint = line.codePointAt(index);
		const character = String.fromCodePoint(codePoint);
		const characterLength = character.length;

		if (codePoint > 0x7F) {
			warnings.push(makeNonAsciiWarning(lineNumber, index, index + characterLength, character, codePoint));
		}

		index += characterLength;
	}

	return warnings;
}

function makeAdjacentOperatorWarnings(line, lineNumber, ignoreRanges) {
	const warnings = [];
	const adjacentOperatorRegex = /([+\-*/])\s*([+\-*/])/g;
	let match;

	while ((match = adjacentOperatorRegex.exec(line)) !== null) {
		const start = match.index;
		const end = match.index + match[0].length;

		if (rangeTouchesIgnoredText(start, end, ignoreRanges)) {
			continue;
		}

		warnings.push(makeAdjacentOperatorWarning(lineNumber, start, end, match[1], match[2]));
	}

	return warnings;
}

function rangeTouchesIgnoredText(start, end, ignoreRanges) {
	for (let index = start; index < end; index++) {
		if (isInsideRange(index, ignoreRanges)) {
			return true;
		}
	}

	return false;
}

function makeMixedAliasModeWarnings(document) {
	const state = getAliasModeState(document, getAliasOptions(document));

	if (state.mode !== "mixed") {
		return [];
	}

	return [
		...state.aliasOccurrences,
		...state.numericOccurrences
	].map(makeMixedAliasModeWarning);
}

function makeUndefinedAliasWarnings(document) {
	return getUndefinedAliasOccurrences(document, getAliasOptions(document))
		.map(makeUndefinedAliasWarning);
}

function makeUnmatchedLoopWarnings(document) {
	const warnings = [];
	const openLoops = [];

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const codeLine = maskProtectedRanges(document.lineAt(lineNumber).text);
		const whileStart = findWhileStart(codeLine);
		const loopEnd = findLoopEnd(codeLine);

		if (whileStart && (!loopEnd || whileStart.start <= loopEnd.start)) {
			openLoops.push({ ...whileStart, lineNumber });
		}

		if (loopEnd) {
			const openIndex = findOpenLoopIndex(openLoops, loopEnd.doNumber);

			if (openIndex === -1) {
				warnings.push(makeUnmatchedLoopEndWarning(lineNumber, loopEnd.start, loopEnd.end, loopEnd.doNumber));
			} else {
				openLoops.splice(openIndex, 1);
			}
		}

		if (whileStart && loopEnd && loopEnd.start < whileStart.start) {
			openLoops.push({ ...whileStart, lineNumber });
		}
	}

	for (const loop of openLoops) {
		warnings.push(makeUnmatchedWhileWarning(loop.lineNumber, loop.start, loop.end, loop.doNumber));
	}

	return warnings;
}

function makeUnmatchedConditionalWarnings(document) {
	return buildConditionalStructures(document).problems.map(problem => {
		const lineLength = document.lineAt(problem.lineNumber).text.length;
		const warning = new vscode.Diagnostic(
			new vscode.Range(problem.lineNumber, 0, problem.lineNumber, lineLength),
			problem.message,
			vscode.DiagnosticSeverity.Error
		);
		warning.source = DIAGNOSTIC_SOURCE;
		return warning;
	});
}

// Letters-only boundaries: N5WHILE[...]DO1 and N6END1 are flow markers, but
// macro aliases such as #STOPWHILE or #LEGEND1 are not.
function findWhileStart(codeLine) {
	const match = codeLine.match(/(?<![A-Za-z_#])WHILE(?![A-Za-z_]).*?(?<![A-Za-z_#])DO\s*(\d+)(?!\d)/i);

	return match
		? {
			doNumber: match[1],
			start: match.index,
			end: match.index + match[0].length
		}
		: undefined;
}

function findLoopEnd(codeLine) {
	const match = codeLine.match(/(?<![A-Za-z_#])END\s*(\d+)(?!\d)/i);

	return match
		? {
			doNumber: match[1],
			start: match.index,
			end: match.index + match[0].length
		}
		: undefined;
}

function findOpenLoopIndex(openLoops, doNumber) {
	for (let index = openLoops.length - 1; index >= 0; index--) {
		if (openLoops[index].doNumber === doNumber) {
			return index;
		}
	}

	return -1;
}

function makeMultipleCommentParenthesisWarnings(line, lineNumber) {
	const warnings = [];
	let insideComment = false;
	let insideAngleBrackets = false;
	let hasClosedComment = false;

	for (let index = 0; index < line.length; index++) {
		const character = line[index];

		if (character === "<" && !insideComment) {
			insideAngleBrackets = true;
			continue;
		}

		if (character === ">" && insideAngleBrackets) {
			insideAngleBrackets = false;
			continue;
		}

		if (insideAngleBrackets) {
			continue;
		}

		if (character === "(") {
			if (insideComment || hasClosedComment) {
				warnings.push(makeMultipleCommentParenthesisWarning(lineNumber, index));
			}

			insideComment = true;
			continue;
		}

		if (character === ")" && insideComment) {
			insideComment = false;
			hasClosedComment = true;
		}
	}

	return warnings;
}

function makeAddressInsideBracketWarnings(line, lineNumber, ignoreRanges) {
	const warnings = [];
	const bracketRanges = getBracketExpressionRanges(line, ignoreRanges);
	const addressInsideBracketRegex = /(^|[^#A-Za-z0-9_])([GMXYZUVWABCIJKRFLPQTSHgmxyzuvwabcijkrflpqtsh])(?=\s*(?:[-+]?(?:#|\d|\.|\[)))/g;

	for (const range of bracketRanges) {
		const expression = line.slice(range.start + 1, range.end);
		let match;

		while ((match = addressInsideBracketRegex.exec(expression)) !== null) {
			const prefixLength = match[1].length;
			const start = range.start + 1 + match.index + prefixLength;
			const end = start + match[2].length;

			warnings.push(makeAddressInsideBracketWarning(lineNumber, start, end, match[2]));
		}
	}

	return warnings;
}

function getBracketExpressionRanges(line, ignoreRanges) {
	const ranges = [];
	const stack = [];

	for (let index = 0; index < line.length; index++) {
		if (isInsideRange(index, ignoreRanges)) {
			continue;
		}

		if (line[index] === "[") {
			stack.push(index);
			continue;
		}

		if (line[index] === "]" && stack.length) {
			const start = stack.pop();
			ranges.push({ start, end: index });
		}
	}

	return ranges;
}

// Every "(" and "[" needs its own closer. Brackets inside comments and
// parentheses inside angle-bracket text are only text.
function makeUnbalancedDelimiterWarnings(line, lineNumber) {
	const warnings = [];
	const openParentheses = [];
	const openBrackets = [];

	for (let index = 0; index < line.length; index++) {
		const character = line[index];

		if (character === "(") {
			openParentheses.push(index);
		} else if (character === ")") {
			if (!openParentheses.length) {
				warnings.push(makeDelimiterWarning(lineNumber, index, "Closing parenthesis has no opening parenthesis on this line."));
			}
			openParentheses.pop();
		} else if (openParentheses.length) {
			continue;
		} else if (character === "<") {
			const end = line.indexOf(">", index);
			if (end !== -1) index = end;
		} else if (character === "[") {
			openBrackets.push(index);
		} else if (character === "]") {
			if (!openBrackets.length) {
				warnings.push(makeDelimiterWarning(lineNumber, index, "Closing bracket has no opening bracket on this line."));
			}
			openBrackets.pop();
		}
	}

	for (const index of openParentheses) {
		warnings.push(makeDelimiterWarning(lineNumber, index, "Opening parenthesis is not closed on this line."));
	}
	for (const index of openBrackets) {
		warnings.push(makeDelimiterWarning(lineNumber, index, "Opening bracket is not closed on this line."));
	}

	return warnings;
}

function makeDelimiterWarning(lineNumber, character, message) {
	const range = new vscode.Range(lineNumber, character, lineNumber, character + 1);

	const warning = new vscode.Diagnostic(
		range,
		message,
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeMultipleCommentParenthesisWarning(lineNumber, character) {
	const range = new vscode.Range(lineNumber, character, lineNumber, character + 1);

	const warning = new vscode.Diagnostic(
		range,
		"Two sets of comment brackets on one line may not be readable by some controls. KAIJU Reconstructor converts nested parentheses to square brackets.",
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeAddressInsideBracketWarning(lineNumber, start, end, address) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`Address word "${address.toUpperCase()}" is inside a bracket expression. Put the address before the bracket, such as ${address.toUpperCase()}[...].`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeDuplicateSequenceNumberWarning(lineNumber, start, end, sequenceNumber, firstLineNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`Duplicate sequence number "${sequenceNumber}". First used on line ${firstLineNumber + 1}.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeOutOfOrderSequenceNumberWarning(lineNumber, start, end, sequenceNumber, previousSequenceNumber, previousLineNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`Sequence number "${sequenceNumber}" is out of order. Previous sequence number is "${previousSequenceNumber}" on line ${previousLineNumber + 1}.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnresolvedGotoTargetWarning(lineNumber, start, end, target) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`GOTO target "${target}" has no matching N label.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnmatchedLoopEndWarning(lineNumber, start, end, doNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`END${doNumber} has no matching WHILE DO${doNumber} before it.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnmatchedWhileWarning(lineNumber, start, end, doNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`WHILE DO${doNumber} has no matching END${doNumber}.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeNonAsciiWarning(lineNumber, start, end, character, codePoint) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);
	const codePointText = `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

	const warning = new vscode.Diagnostic(
		range,
		`Non-ASCII character "${character}" (${codePointText}) may not be readable by some lathe controls.`,
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeAdjacentOperatorWarning(lineNumber, start, end, firstOperator, secondOperator) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`Adjacent math operators "${firstOperator}${secondOperator}" may not be accepted by some lathe controls.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeMixedAliasModeWarning(occurrence) {
	const range = new vscode.Range(occurrence.lineNumber, occurrence.start, occurrence.lineNumber, occurrence.end);

	const warning = new vscode.Diagnostic(
		range,
		`Mixed KAIJU Alias mode: use either "${occurrence.alias}" aliases or "${occurrence.macro}" numeric macros consistently.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUndefinedAliasWarning(occurrence) {
	const range = new vscode.Range(occurrence.lineNumber, occurrence.start, occurrence.lineNumber, occurrence.end);

	const warning = new vscode.Diagnostic(
		range,
		`Undefined KAIJU Alias "${occurrence.text}". Add a matching alias definition before the first G/M block or use a numeric macro.`,
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeMissingDecimalWarning(lineNumber, start, end, text) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		`Numeric value "${text}" is missing a decimal point.`,
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

module.exports = {
	registerDiagnostics,
	updateDiagnostics: updateAlertDiagnostics
};
