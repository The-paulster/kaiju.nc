// Role: own KAIJU Alert diagnostics. Keep protected-text parsing in
// MetaTextRanges.js and nonblocking Sense fork notices in kaijuSense/fork.js.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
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
const { createMotionCheck, getTouchRange, parseWords, getMotionCodeForGCode, getMotionCode, getWholeNumberWordRanges, createActiveCycleReader, describeNotSimulatedBlock, findLetterOs, findMachineCommandMotion } = require("../MetaMotionEngine");
const { buildConditionalStructures, findTopLevelKeyword, buildExecutionTrace, readProgramFlow, addTraceObserver, scheduleExecutionTrace } = require("../MetaExecutionTrace");
const { G_CODE_OPERATIONS, isGCodeBound } = require("../MetaGCodeDialect");
const { isMachineCommandWord } = require("../MetaMachineCommands");
const { onDidChangeMachineMode } = require("../MetaMachineMode");
const { getAlertOptions } = require("./options");
const { inspectOrphanMacros, inspectUnlistedMacros } = require("../MetaMacroInspection");
const { maskProgramLines, createLabelReader, buildLabelMap } = require("../MetaSubprograms");
const { parseMacroRanges, isMacroInRanges, readMacroToken, readBracketToken, evaluateNumericExpression } = require("../MetaMacroEngine");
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
		// Changing a file's language closes it and opens it again in the same editor.
		vscode.workspace.onDidOpenTextDocument(document => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === document)) updateDiagnostics(document, diagnostics);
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
			vscode.l10n.t("{0} Switch machines from the KAIJU Machine item in the bottom bar. Motion checks are paused until then.", localizeMetaText(options.profileError, vscode.l10n.bundle)), vscode.DiagnosticSeverity.Warning);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "profileUnavailable";
		warnings.push(diagnostic);
		options.warnUnboundGCodes = false;
		options.warnRapidFeed = false;
		options.warnMissingFeed = false;
	}
	const codeLines = getCodeLines(document, options);
	// Each program in the file numbers its own lines.
	let seenSequenceNumbers = new Map();
	const readLabel = createLabelReader();
	const programStarts = new Set(readProgramFlow(document).programs.slice(1).map(program => program.startLine));
	const sequenceNumberOrder = { previous: null };
	// Live, the trace checks ride on the passive trace and publish separately.
	if (!updateOptions.motionFromTrace) {
		const check = createTraceDiagnosticsCheck(document, options);
		if (check.enabled) warnings.push(...check.finish(buildExecutionTrace(document, { visitLine: check.visitLine })));
	}
	const bindingMode = options.machineMode === "mill" ? "mill" : "lathe";

	if (options.warnUnresolvedGotos) {
		warnings.push(...makeUnresolvedGotoTargetWarnings(document, codeLines));
	}
	if (options.warnOrphanMacros) {
		warnings.push(...makeOrphanMacroWarnings(document, options));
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
		warnings.push(...makeUnmatchedLoopWarnings(codeLines, programStarts));
		warnings.push(...makeUnmatchedConditionalWarnings(document));
	}

	const readActiveCycle = createActiveCycleReader(options);
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		// Where ";" starts a comment (LinuxCNC, Mach), nothing after it is code.
		const rawLine = document.lineAt(lineNumber).text;
		const line = options.semicolonMode === "comment" ? maskSemicolonComment(rawLine) : rawLine;
		const ignoreRanges = [
			...getCommentRanges(line),
			...getAngleBracketRanges(line),
			...getNamedMacroRanges(line),
			...getPrintTextRanges(codeLines[lineNumber])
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
		const sequenceNumbers = readSequenceNumbers(codeLines[lineNumber], readLabel);
		if (options.warnDuplicateSequenceNumbers) {
			warnings.push(...makeDuplicateSequenceNumberWarnings(sequenceNumbers, lineNumber, seenSequenceNumbers));
		}
		if (options.warnSequenceNumberOrder) {
			warnings.push(...makeOutOfOrderSequenceNumberWarnings(sequenceNumbers, lineNumber, sequenceNumberOrder));
		}
		if (options.warnNonAscii) {
			warnings.push(...makeNonAsciiWarnings(line, lineNumber));
		}
		if (options.warnAdjacentOperators) {
			warnings.push(...makeAdjacentOperatorWarnings(line, lineNumber, ignoreRanges));
		}
		if (options.warnUnboundGCodes) {
			warnings.push(...makeUnboundGCodeWarnings(line, lineNumber, options, bindingMode));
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

		const letterOs = findLetterOs(codeLines[lineNumber]);
		warnings.push(...letterOs.map(found => makeLetterOWarning(lineNumber, found)));

		// Counts such as a cycle's repeats (K) are whole numbers by design.
		const decimalIgnoreRanges = [...ignoreRanges, ...letterOs.map(({ start, end }) => ({ start, end: end - 1 })), ...getWholeNumberWordRanges(line, options, readActiveCycle(line))];
		// An address may follow the word before it without a space, as in G0X100Y20, but not another letter.
		const directAddressRegex = /(?:(?<![A-Z_#])|(?<=THEN|ELSE))([XYZUVWABCIJKRF])\s*([-+]?\s*\d+)(?![.\d])/gi;

		let match;
		while ((match = directAddressRegex.exec(line)) !== null) {
			const start = match.index;
			const end = start + match[0].length;

			// Zero is the same with a decimal point.
			if (/^\D*0+$/.test(match[0]) || isInsideRange(start, decimalIgnoreRanges)) {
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

		const bracketAddressStartRegex = /(?:(?<![A-Z_#])|(?<=THEN|ELSE))([XYZUVWABCIJKRF])\s*\[/gi;

		while ((match = bracketAddressStartRegex.exec(line)) !== null) {
			const addressStart = match.index;
			const openBracketIndex = addressStart + match[0].length - 1;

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

				if (/^\D*0+$/.test(numberText) || isInsideRange(numberStart, decimalIgnoreRanges)) {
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
			...(options.warnUnresolvedGotos ? makeBlockedWarnings(document, trace, options) : []),
			...makeOpenConditionWarnings(document, trace)
		]
	};
}

// A GOTO to a number the file lacks is already flagged as written, so this is
// for a target only known when it runs, or an N block that block delete skips.
function makeBlockedWarnings(document, trace, options) {
	const problem = trace.problems.find(item => item.kind === "blockedGoto" || item.kind === "blockedCall");
	if (!problem) return [];
	const { lineNumber } = problem;
	if (makeUnresolvedGotoTargetWarnings(document, getCodeLines(document, options)).some(warning => warning.range.start.line === lineNumber)) return [];
	const isGoto = problem.kind === "blockedGoto";
	const assumed = [...trace.assumptions].filter(([, lines]) => lines.has(lineNumber)).map(([macro]) => macro);
	const [empty, zero] = [assumed.filter(macro => trace.assumedEmpty.has(macro)), assumed.filter(macro => !trace.assumedEmpty.has(macro))];
	const diagnostic = new vscode.Diagnostic(
		getCodeRange(document, lineNumber, isGoto ? /GOTO[^;]*/i : /[^\s;][^;]*/),
		(isGoto
			? vscode.l10n.t("Blocked GOTO. {0} Trace stops here.", localizeMetaText(problem.message, vscode.l10n.bundle))
			: vscode.l10n.t("Blocked call. {0} Trace stops here.", localizeMetaText(problem.message, vscode.l10n.bundle)))
		+ (zero.length ? vscode.l10n.t(" KAIJU used 0 for {0}, which this program doesn't set.", zero.join(", ")) : "")
		+ (empty.length ? vscode.l10n.t(" KAIJU doesn't know {0}, so it read as empty.", empty.join(", ")) : ""),
		assumed.length ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = problem.kind;
	return [diagnostic];
}

// An IF without its ENDIF in a called file, on the call. One in this file is flagged as written.
function makeOpenConditionWarnings(document, trace) {
	return trace.problems.filter(problem => problem.kind === "openCondition").map(({ lineNumber, message }) => {
		const diagnostic = new vscode.Diagnostic(getCodeRange(document, lineNumber, /[^\s;][^;]*/), message, vscode.DiagnosticSeverity.Error);
		diagnostic.source = DIAGNOSTIC_SOURCE;
		diagnostic.code = "openCondition";
		return diagnostic;
	});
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
			message + (others === 1
				? vscode.l10n.t(" The same on 1 other line.")
				: others > 1 ? vscode.l10n.t(" The same on {0} other lines.", others) : ""),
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
	if (options.profileError || !(options.warnIllegalArcs || options.warnMissingFeed || options.warnStoppedFeed || options.warnNotSimulated || toolChanges || safetyChecks)) return undefined;
	const check = createMotionCheck(document, options, {
		arcs: options.warnIllegalArcs, feed: options.warnMissingFeed, corners: options.warnNotSimulated,
		toolChanges, safety: safetyChecks, stoppedFeed: options.warnStoppedFeed
	});
	return {
		visitLine: check.visitLine,
		finish: () => {
			const { arcs, missingFeeds, corners, transforms, unitSwitches, lowToolChanges, safetyFindings } = check.finish();
			const make = (items, makeWarnings) => items.flatMap(item => [makeWarnings(item)].flat().map(warning => item.place ? putOnCall(document, warning, item) : warning));
			return [
				...make(missingFeeds, makeMissingFeedWarning),
				...make(lowToolChanges, item => makeToolChangeZWarning(item, options)),
				...make(safetyFindings, makeSafetyWarning),
				...make(corners, corner => makeNotSimulatedNote(corner.lineNumber, corner.word || { start: 0, end: 1 }, corner.message)),
				...make(transforms, item => makeNotSimulatedNote(item.lineNumber, item.word, item.messages.map(message => localizeMetaText(message, vscode.l10n.bundle)).join(" "))),
				...make(unitSwitches, makeUnitSwitchWarning),
				...make([...arcs.values()], arc => makeIllegalArcWarnings(arc.lineNumber, arc))
			];
		}
	};
}

// A finding in a called file: on the call, and naming its own line.
function putOnCall(document, warning, { place, lineNumber }) {
	warning.message = `${place.name}, line ${place.lineNumber + 1}: ${warning.message}`;
	warning.range = getCodeRange(document, lineNumber, /[^\s;][^;]*/);
	return warning;
}

// Settings the trace checks depend on; other alert switches don't need a trace.
function getTraceCheckSignature(document) {
	const options = getAlertOptions(document);
	return JSON.stringify(Object.entries(options).filter(([name]) => !name.startsWith("warn")
		|| name === "warnIllegalArcs" || name === "warnMissingFeed" || name === "warnStoppedFeed" || name === "warnNotSimulated" || name === "warnUsableMacros" || name === "warnUnresolvedGotos"));
}

function makeOrphanMacroWarnings(document, options) {
	return inspectOrphanMacros(document, { ...getOrphanKillerOptions(document), semicolonComments: options.semicolonMode === "comment", getTouchRange: line => getTouchRange(line, options) }).undefinedUses.map(item => {
		const first = item.occurrences[0];
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(first.line, first.start, first.line, first.end),
			vscode.l10n.t("{0} is used without an assignment or an Alias declaration in this file. It may be supplied by a calling program or the controller. Turn off via KAIJU Quick Toggles > Orphan alerts for this file, or disable Orphan Alerts in Settings.", item.macro),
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
			vscode.l10n.t("{0} isn't in the usable macros of {1}: {2}.", name ? `${macro} (${name})` : macro, options.machineLabel, options.usableMacros)
			+ (others === 1
				? vscode.l10n.t(" It is used on 1 other line.")
				: others > 1 ? vscode.l10n.t(" It is used on {0} other lines.", others) : "")
			+ vscode.l10n.t(" Change the list on the machine page's Machine tab."),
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
	const codeLines = getCodeLines(document, options);
	return makeUnlistedMacroWarnings([...linesByMacro].map(([macro, found]) => {
		const lines = found.sort((left, right) => left - right);
		return { macro, name: "", lines, occurrences: [{ line: lines[0], ...findIndirectMacro(codeLines[lines[0]], macro) }] };
	}), options);
}

// The #[...] that was `macro`: the only one whose number can be, or else the whole code.
function findIndirectMacro(codeLine, macro) {
	const tokens = [...codeLine.matchAll(/#(?=\[)/g)].map(match => readMacroToken(codeLine, match.index)).filter(token => {
		const number = token && evaluateNumericExpression(token.text.slice(2, -1), new Map());
		return token && (!Number.isFinite(number) || `#${number}` === macro);
	});
	return tokens.length === 1 ? tokens[0] : { start: codeLine.search(/\S/), end: codeLine.trimEnd().length };
}

const FOLLOWED_CALLS = new Set([G_CODE_OPERATIONS.SUBPROGRAM_CALL, G_CODE_OPERATIONS.MACRO_CALL,
	G_CODE_OPERATIONS.MODAL_MACRO_CALL, G_CODE_OPERATIONS.BLOCK_MACRO_CALL]);

// Information, not a problem: the block is valid, KAIJU just doesn't simulate it.
function makeNotSimulatedNotes(line, lineNumber, options) {
	const found = describeNotSimulatedBlock(maskProtectedRanges(line), options);
	// Trace follows calls, and the ones it can't are reported there.
	if (found && FOLLOWED_CALLS.has(found.operation)) return [];
	const notes = found && found.word ? [makeNotSimulatedNote(lineNumber, found.word, localizeMetaText(found.message, vscode.l10n.bundle))] : [];
	const ignored = findMachineCommandMotion(maskProtectedRanges(line), options);
	if (ignored) {
		const note = makeNotSimulatedNote(lineNumber, ignored.word, vscode.l10n.t("{0} does nothing here: {1} is listed under codes that aren't moves, so the whole block is that command. Put the move on its own line.", ignored.motion, ignored.command));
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

// The parts of a masked line whose words act together, as { text, offset }: each ";"
// ends a block, and a one-line IF THEN ELSE runs only one of its branches.
function splitBlocks(codeLine) {
	const parts = [];
	let offset = 0;
	const add = text => {
		parts.push({ text, offset });
		offset += text.length;
	};
	for (const block of codeLine.split(";")) {
		let rest = block;
		if (/THEN|ELSE/i.test(block)) {
			for (const keyword of ["THEN", "ELSE"]) {
				const index = findTopLevelKeyword(rest, keyword);
				if (index === -1) continue;
				add(rest.slice(0, index));
				offset += keyword.length;
				rest = rest.slice(index + keyword.length);
			}
		}
		add(rest);
		offset++;
	}
	return parts;
}

function makeRapidFeedWarnings(line, lineNumber, options) {
	return splitBlocks(maskProtectedRanges(line)).flatMap(({ text, offset }) => makeBlockRapidFeedWarnings(text, offset, lineNumber, options));
}

function makeBlockRapidFeedWarnings(block, offset, lineNumber, options) {
	const words = parseWords(block);
	const motionWords = words.filter(word => word.letter === "G"
		&& /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(word.raw)
		&& Number.isFinite(getMotionCodeForGCode(word.value, options)));
	const warnings = [];
	// Two motion codes in one block: the control uses the last one.
	if (new Set(motionWords.map(word => getMotionCodeForGCode(word.value, options))).size > 1) {
		const last = motionWords[motionWords.length - 1];
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(lineNumber, offset + motionWords[0].start, lineNumber, offset + last.end),
			vscode.l10n.t("This block has more than one motion code ({0}). The control uses the last one, G{1}.", motionWords.map(word => `G${word.raw}`).join(", "), last.raw),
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
			new vscode.Range(lineNumber, offset + word.start, lineNumber, offset + word.end),
			vscode.l10n.t("Feed rate on a rapid block. Check whether a feed move was intended."),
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
			? vscode.l10n.t("Feed move with a zero feed rate. The control alarms or doesn't move; set a positive F.")
			: item.inverseTime === "during" ? vscode.l10n.t("Feed move without its own F. In inverse time ({0}) an F is for one block only, so each feed move needs one.", item.inverseTimeWord)
			: item.inverseTime === "after" ? vscode.l10n.t("Feed move before a feed rate is set after {0}. No F carries over from inverse time. Add F here or earlier.", item.inverseTimeWord)
			: vscode.l10n.t("Feed move before any feed rate is set. No block run before it gives an F word, so the control has no feed for it (FANUC alarms). Add F here or earlier."),
		vscode.DiagnosticSeverity.Warning
	);
	diagnostic.source = DIAGNOSTIC_SOURCE;
	diagnostic.code = "missingFeed";
	return diagnostic;
}

function makeUnitSwitchWarning(item) {
	const warning = makeNotSimulatedNote(item.lineNumber, item.word, item.message);
	warning.severity = vscode.DiagnosticSeverity.Warning;
	warning.code = "unitSwitch";
	return warning;
}

function makeToolChangeZWarning(item, options) {
	const limit = item.above ? options.toolChangeMaxZ : options.toolChangeZ;
	const frame = options.toolChangeZFrame;
	const z = /^G5[4-9]$/.test(frame) ? `${frame} Z` : "Z";
	const position = formatSafetyNumber(item.z);
	const bound = formatSafetyNumber(limit);
	const message = frame === "machine"
		? (item.above
			? vscode.l10n.t("Tool change at machine Z{0}, above this machine's highest tool change Z of {1}. Check the position or review the limit on the Safety tab.", position, bound)
			: vscode.l10n.t("Tool change at machine Z{0}, below this machine's lowest tool change Z of {1}. Check the position or review the limit on the Safety tab.", position, bound))
		: (item.above
			? vscode.l10n.t("Tool change at {0}{1}, above this machine's highest tool change Z of {2}. Check the position or review the limit on the Safety tab.", z, position, bound)
			: vscode.l10n.t("Tool change at {0}{1}, below this machine's lowest tool change Z of {2}. Check the position or review the limit on the Safety tab.", z, position, bound));
	return makeSafetyDiagnostic(item, "toolChangeZ", message);
}

function makeSafetyWarning(item) {
	const value = formatSafetyNumber(item.value);
	const limit = formatSafetyNumber(item.limit);
	switch (item.kind) {
		case "excessiveFeed": {
			const units = item.units === "inch" ? "in/min" : "mm/min";
			return makeSafetyDiagnostic(item, item.kind, vscode.l10n.t("Cutting feed reaches {0} {1}, above the profile limit of {2} {3}.", value, units, limit, units));
		}
		case "excessiveSpindleRpm":
			return makeSafetyDiagnostic(item, item.kind,
				item.css
					? vscode.l10n.t("Estimated CSS spindle speed reaches {0} RPM, above the profile warning threshold of {1} RPM.", value, limit)
					: vscode.l10n.t("Programmed spindle speed is {0} RPM, above the profile warning threshold of {1} RPM.", value, limit));
		case "missingCssLimit":
			return makeSafetyDiagnostic(item, item.kind,
				vscode.l10n.t("Constant surface speed is running without a programmed RPM limit. Set the limit with {0} before running in CSS.", item.limitWord));
		case "spindleStopped":
			return makeSafetyDiagnostic(item, item.kind, vscode.l10n.t("Cutting move with the {0} stopped.", localizeMetaText(item.spindle, vscode.l10n.bundle)));
		case "stoppedFeed":
			return makeSafetyDiagnostic(item, item.kind, vscode.l10n.t("Feed per revolution with the {0} stopped: the axis won't move until it turns. Start it before this move.", localizeMetaText(item.spindle, vscode.l10n.bundle)));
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
// G1 X10. X20.: KAIJU uses the last one and many controls alarm. Macro calls are skipped: their argument specification II
// repeats I, J and K on purpose. Comma addresses (,R ,C) are separate words.
function makeDuplicateAddressWarnings(line, lineNumber, options) {
	if (!hasRepeatedAddressLetter(line)) return [];
	const masked = maskProtectedRanges(line);
	if (!hasRepeatedAddressLetter(masked)) return [];
	const warnings = [];
	for (const { text: block, offset } of splitBlocks(masked)) {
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
				new vscode.Range(lineNumber, offset + word.start, lineNumber, offset + word.end),
				vscode.l10n.t("{0} appears twice in this block ({1}{2} and {3}{4}). KAIJU uses the last one; many controls stop with an alarm.", word.letter, first.letter, first.raw, word.letter, word.raw),
				vscode.DiagnosticSeverity.Warning
			);
			diagnostic.source = DIAGNOSTIC_SOURCE;
			diagnostic.code = "duplicateAddress";
			warnings.push(diagnostic);
		}
	}
	return warnings;
}

function makeUnboundGCodeWarnings(line, lineNumber, options, mode) {
	const warnings = [];
	for (const word of parseWords(maskProtectedRanges(line))) {
		// Static membership checks only: macro and expression G values need execution context.
		if (word.letter !== "G" || !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(word.raw)) continue;
		if (isMachineCommandWord(word, options)) continue;
		if (isGCodeBound(word.value, options)) continue;
		const diagnostic = new vscode.Diagnostic(
			new vscode.Range(lineNumber, word.start, lineNumber, word.end),
			mode === "mill"
				? vscode.l10n.t("G{0} is not listed in the Mill bindings for G-code profile \"{1}\".", word.raw, options.gCodeDialect.label)
				: vscode.l10n.t("G{0} is not listed in the Lathe bindings for G-code profile \"{1}\".", word.raw, options.gCodeDialect.label),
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
		vscode.l10n.t("Illegal arc: {0}", localizeMetaText(arc.validation.message, vscode.l10n.bundle)),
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

// The program as written, without comments. Deleted blocks ("/") stay in.
function getCodeLines(document, options) {
	const lines = Array.from({ length: document.lineCount }, (_, lineNumber) => document.lineAt(lineNumber).text);
	return maskProgramLines(lines, options.semicolonMode === "comment");
}

// DPRNT[...] and BPRNT[...] send text out: letters, "*" and [53] in it aren't code.
function getPrintTextRanges(codeLine) {
	const ranges = [];
	for (const match of codeLine.matchAll(/(?<![A-Za-z_#])[BD]PRNT\s*(?=\[)/gi)) {
		const text = readBracketToken(codeLine, match.index + match[0].length);
		if (text) ranges.push({ start: match.index, end: text.end - 1 });
	}
	return ranges;
}

function makeUnresolvedGotoTargetWarnings(document, codeLines) {
	const warnings = [];
	const programs = readProgramFlow(document).programs;
	let labels;

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const program = programs.find(item => item.startLine === lineNumber);
		if (program) labels = buildLabelMap(codeLines, program);
		const codeLine = codeLines[lineNumber];
		const gotoRegex = /(?<![A-Za-z_#])GOTO\s*(N?)(\d+)(?![.\d])/gi;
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

// The sequence number of each block on a masked line. An N elsewhere, as in GOTO N20,
// is a target.
function readSequenceNumbers(codeLine, readLabel) {
	const numbers = [];
	let offset = 0;
	for (const block of codeLine.split(";")) {
		const label = readLabel(block);
		if (label && block[label.end] !== ".") numbers.push({ ...label, start: offset + label.start, end: offset + label.end });
		offset += block.length + 1;
	}
	return numbers;
}

function normalizeSequenceNumber(text) {
	return String(Number.parseInt(text, 10));
}

function makeDuplicateSequenceNumberWarnings(sequenceNumbers, lineNumber, seenSequenceNumbers) {
	const warnings = [];

	for (const { number, text, start, end } of sequenceNumbers) {
		const previous = seenSequenceNumbers.get(number);

		if (previous) {
			warnings.push(
				makeDuplicateSequenceNumberWarning(
					lineNumber,
					start,
					end,
					text,
					previous.lineNumber
				)
			);
			continue;
		}

		seenSequenceNumbers.set(number, { lineNumber });
	}

	return warnings;
}

function makeOutOfOrderSequenceNumberWarnings(sequenceNumbers, lineNumber, sequenceNumberOrder) {
	const warnings = [];

	for (const { number, text, start, end } of sequenceNumbers) {
		const value = Number(number);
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

function makeUnmatchedLoopWarnings(codeLines, programStarts) {
	const warnings = [];
	let openLoops = [];
	const reportOpenLoops = () => {
		for (const loop of openLoops) {
			warnings.push(makeUnmatchedWhileWarning(loop));
		}
		openLoops = [];
	};

	for (let lineNumber = 0; lineNumber < codeLines.length; lineNumber++) {
		const codeLine = codeLines[lineNumber];
		if (programStarts.has(lineNumber)) reportOpenLoops();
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
				const [loop] = openLoops.splice(openIndex, 1);
				if (loop.crossedBy) warnings.push(loop.crossedBy);
				// Reported when the loop inside is closed too: until then it may just lack its END.
				const inner = openLoops[openIndex];
				if (inner) inner.crossedBy ||= makeCrossedLoopWarning(lineNumber, loopEnd, inner.doNumber);
			}
		}

		if (whileStart && loopEnd && loopEnd.start < whileStart.start) {
			openLoops.push({ ...whileStart, lineNumber });
		}
	}

	reportOpenLoops();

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
// A DO that starts its block has no WHILE: it repeats until something jumps out.
function findWhileStart(codeLine) {
	const match = codeLine.match(/(?<![A-Za-z_#])WHILE(?![A-Za-z_]).*?(?<![A-Za-z_#])DO\s*(\d+)(?!\d)/i);
	const bare = match ? null : codeLine.match(/^(\s*(?:(?:N\d+|\/[1-9]?(?!\d))\s*)*)DO\s*(\d+)/i);

	if (bare) {
		return { doNumber: bare[2], name: "DO", start: bare[1].length, end: bare[0].length };
	}

	return match
		? {
			doNumber: match[1],
			name: "WHILE DO",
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
				warnings.push(makeDelimiterWarning(lineNumber, index, vscode.l10n.t("Closing parenthesis has no opening parenthesis on this line.")));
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
				warnings.push(makeDelimiterWarning(lineNumber, index, vscode.l10n.t("Closing bracket has no opening bracket on this line.")));
			}
			openBrackets.pop();
		}
	}

	for (const index of openParentheses) {
		warnings.push(makeDelimiterWarning(lineNumber, index, vscode.l10n.t("Opening parenthesis is not closed on this line.")));
	}
	for (const index of openBrackets) {
		warnings.push(makeDelimiterWarning(lineNumber, index, vscode.l10n.t("Opening bracket is not closed on this line.")));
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
		vscode.l10n.t("Two sets of comment brackets on one line may not be readable by some controls. KAIJU Reconstructor converts nested parentheses to square brackets."),
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeAddressInsideBracketWarning(lineNumber, start, end, address) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Address word \"{0}\" is inside a bracket expression. Put the address before the bracket, such as {1}[...].", address.toUpperCase(), address.toUpperCase()),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeDuplicateSequenceNumberWarning(lineNumber, start, end, sequenceNumber, firstLineNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Duplicate sequence number \"{0}\". First used on line {1}.", sequenceNumber, firstLineNumber + 1),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeOutOfOrderSequenceNumberWarning(lineNumber, start, end, sequenceNumber, previousSequenceNumber, previousLineNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Sequence number \"{0}\" is out of order. Previous sequence number is \"{1}\" on line {2}.", sequenceNumber, previousSequenceNumber, previousLineNumber + 1),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnresolvedGotoTargetWarning(lineNumber, start, end, target) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("GOTO target \"{0}\" has no matching N label.", target),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnmatchedLoopEndWarning(lineNumber, start, end, doNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("END{0} has no matching WHILE DO{1} before it.", doNumber, doNumber),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeCrossedLoopWarning(lineNumber, { start, end, doNumber }, innerDoNumber) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("END{0} comes before END{1}, but DO{1} starts inside DO{0}. Loops can't overlap.", doNumber, innerDoNumber),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUnmatchedWhileWarning({ lineNumber, start, end, doNumber, name }) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("{0}{1} has no matching END{1}.", name, doNumber),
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
		vscode.l10n.t("Non-ASCII character \"{0}\" ({1}) may not be readable by some lathe controls.", character, codePointText),
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeAdjacentOperatorWarning(lineNumber, start, end, firstOperator, secondOperator) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Adjacent math operators \"{0}{1}\" may not be accepted by some lathe controls.", firstOperator, secondOperator),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeMixedAliasModeWarning(occurrence) {
	const range = new vscode.Range(occurrence.lineNumber, occurrence.start, occurrence.lineNumber, occurrence.end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Mixed KAIJU Alias mode: use either \"{0}\" aliases or \"{1}\" numeric macros consistently.", occurrence.alias, occurrence.macro),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeUndefinedAliasWarning(occurrence) {
	const range = new vscode.Range(occurrence.lineNumber, occurrence.start, occurrence.lineNumber, occurrence.end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Undefined KAIJU Alias \"{0}\". Add a matching alias definition before the first G/M block or use a numeric macro.", occurrence.text),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

function makeLetterOWarning(lineNumber, { text, start, end }) {
	const warning = new vscode.Diagnostic(
		new vscode.Range(lineNumber, start, lineNumber, end),
		vscode.l10n.t("\"{0}\" has the letter O where a zero belongs.", text),
		vscode.DiagnosticSeverity.Error
	);

	warning.source = DIAGNOSTIC_SOURCE;
	warning.code = "letterO";
	return warning;
}

function makeMissingDecimalWarning(lineNumber, start, end, text) {
	const range = new vscode.Range(lineNumber, start, lineNumber, end);

	const warning = new vscode.Diagnostic(
		range,
		vscode.l10n.t("Numeric value \"{0}\" is missing a decimal point.", text),
		vscode.DiagnosticSeverity.Warning
	);

	warning.source = DIAGNOSTIC_SOURCE;
	return warning;
}

module.exports = {
	registerDiagnostics,
	updateDiagnostics: updateAlertDiagnostics
};
