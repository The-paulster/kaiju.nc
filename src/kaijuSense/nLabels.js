// Role: own KAIJU Sense N-label and GOTO editor UX: inline reference markers,
// label/GOTO hovers, Ctrl+Click target navigation, and related highlights.
// Keep fork-resolution alerts in fork.js.
const vscode = require("vscode");
const { getSemicolonMode, onDidChangeMachineMode } = require("../MetaMachineMode");
const { getSettingDefault } = require("../MetaSettingDefaults");
const { createLabelReader, findPrograms, maskProgramLines } = require("../MetaSubprograms");
const { createHoverCard, escapeHtml, getHoverStyle, makeCodeFence } = require("./hoverCard");
const { areHoverValuesColored } = require("./options");

const LABEL_REFERENCE_MARKER = "\u21A9";
const REFERENCE_HIGHLIGHT_BACKGROUND = "rgba(255, 193, 7, 0.22)";
const REFERENCE_HIGHLIGHT_BORDER = "rgba(255, 193, 7, 0.65)";
const HOVER_HIGHLIGHT_CLEAR_DELAY_MS = 1500;

function registerKaijuSenseNLabels(context) {
	const decorationType = vscode.window.createTextEditorDecorationType({
		after: {
			margin: "0 0 0 1ch",
			color: new vscode.ThemeColor("editorWarning.foreground"),
			fontWeight: "600"
		},
		rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed
	});
	const incomingReferenceDecorationType = vscode.window.createTextEditorDecorationType({
		isWholeLine: true,
		backgroundColor: REFERENCE_HIGHLIGHT_BACKGROUND,
		border: `1px solid ${REFERENCE_HIGHLIGHT_BORDER}`
	});
	const targetLabelDecorationType = vscode.window.createTextEditorDecorationType({
		isWholeLine: true,
		backgroundColor: REFERENCE_HIGHLIGHT_BACKGROUND,
		border: `1px solid ${REFERENCE_HIGHLIGHT_BORDER}`
	});
	const hoverIncomingReferenceDecorationType = vscode.window.createTextEditorDecorationType({
		isWholeLine: true,
		backgroundColor: REFERENCE_HIGHLIGHT_BACKGROUND,
		border: `1px solid ${REFERENCE_HIGHLIGHT_BORDER}`
	});
	const hoverTargetLabelDecorationType = vscode.window.createTextEditorDecorationType({
		isWholeLine: true,
		backgroundColor: REFERENCE_HIGHLIGHT_BACKGROUND,
		border: `1px solid ${REFERENCE_HIGHLIGHT_BORDER}`
	});

	context.subscriptions.push(decorationType);
	context.subscriptions.push(incomingReferenceDecorationType);
	context.subscriptions.push(targetLabelDecorationType);
	context.subscriptions.push(hoverIncomingReferenceDecorationType);
	context.subscriptions.push(hoverTargetLabelDecorationType);
	let pendingHoverClear;
	let hoveredDocument;
	context.subscriptions.push(
		vscode.languages.registerHoverProvider({ language: "gcode", scheme: "*" }, {
			provideHover(document, position) {
				if (!areLabelReferenceDecorationsEnabled(document)) {
					clearHoverHighlightDecorations(document, {
						incomingReference: hoverIncomingReferenceDecorationType,
						targetLabel: hoverTargetLabelDecorationType
					});
					return undefined;
				}

				const referenceInfo = getLabelReferenceAtPosition(document, position)
					|| getGotoReferenceAtPosition(document, position);

				if (!referenceInfo) {
					clearHoverHighlightDecorations(document, {
						incomingReference: hoverIncomingReferenceDecorationType,
						targetLabel: hoverTargetLabelDecorationType
					});
					return undefined;
				}

				if (hoveredDocument && hoveredDocument !== document) {
					clearHoverHighlightDecorations(hoveredDocument, {
						incomingReference: hoverIncomingReferenceDecorationType,
						targetLabel: hoverTargetLabelDecorationType
					});
				}
				hoveredDocument = document;
				updateHoverHighlightDecorations(document, position, {
					incomingReference: hoverIncomingReferenceDecorationType,
					targetLabel: hoverTargetLabelDecorationType
				});
				clearTimeout(pendingHoverClear);
				pendingHoverClear = setTimeout(() => {
					clearHoverHighlightDecorations(document, {
						incomingReference: hoverIncomingReferenceDecorationType,
						targetLabel: hoverTargetLabelDecorationType
					});
				}, HOVER_HIGHLIGHT_CLEAR_DELAY_MS);

				return new vscode.Hover(referenceInfo.detail, referenceInfo.range);
			}
		}),
		vscode.languages.registerDefinitionProvider({ language: "gcode", scheme: "*" }, {
			provideDefinition(document, position) {
				if (!areLabelReferenceDecorationsEnabled(document)) {
					return undefined;
				}

				const referenceInfo = getGotoReferenceAtPosition(document, position);

				if (!referenceInfo || !referenceInfo.target) {
					return undefined;
				}

				return new vscode.Location(document.uri, makeLabelRange(referenceInfo.target));
			}
		})
	);

	let pendingUpdate;
	const scheduleUpdate = () => {
		clearTimeout(pendingUpdate);
		pendingUpdate = setTimeout(() => {
			pendingUpdate = undefined;
			updateVisibleLabelReferenceDecorations({
				labelReference: decorationType,
				incomingReference: incomingReferenceDecorationType,
				targetLabel: targetLabelDecorationType
			});
		}, 100);
	};

	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(scheduleUpdate),
		vscode.window.onDidChangeVisibleTextEditors(scheduleUpdate),
		vscode.window.onDidChangeTextEditorSelection(event => {
			if (vscode.window.visibleTextEditors.includes(event.textEditor)) {
				clearHoverHighlightDecorations(event.textEditor.document, {
					incomingReference: hoverIncomingReferenceDecorationType,
					targetLabel: hoverTargetLabelDecorationType
				});
				// While typing, the pending update draws the highlights too.
				if (pendingUpdate) return;
				// Moving the caret doesn't change the labels, only the highlights.
				updateSelectionHighlights(event.textEditor, {
					incomingReference: incomingReferenceDecorationType,
					targetLabel: targetLabelDecorationType
				});
			}
		}),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === event.document)) {
				scheduleUpdate();
			}
		}),
		// A new language mode closes and opens the document in the same editor.
		vscode.workspace.onDidOpenTextDocument(document => {
			if (vscode.window.visibleTextEditors.some(editor => editor.document === document)) {
				scheduleUpdate();
			}
		}),
		// The machine says whether ";" starts a comment.
		onDidChangeMachineMode(scheduleUpdate),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.sense.labelReferences.enabled")) {
				scheduleUpdate();
			}
		}),
		{
			dispose() {
				clearTimeout(pendingUpdate);
				clearTimeout(pendingHoverClear);
			}
		}
	);

	updateVisibleLabelReferenceDecorations({
		labelReference: decorationType,
		incomingReference: incomingReferenceDecorationType,
		targetLabel: targetLabelDecorationType
	});
}

function updateVisibleLabelReferenceDecorations(decorationTypes) {
	for (const editor of vscode.window.visibleTextEditors) {
		updateLabelReferenceDecorations(editor, decorationTypes);
	}
}

function updateLabelReferenceDecorations(editor, decorationTypes) {
	const enabled = editor.document.languageId === "gcode" && areLabelReferenceDecorationsEnabled(editor.document);

	editor.setDecorations(decorationTypes.labelReference, enabled ? buildLabelReferenceDecorations(editor.document) : []);
	updateSelectionHighlights(editor, decorationTypes);
}

function updateSelectionHighlights(editor, decorationTypes) {
	const enabled = editor.document.languageId === "gcode" && areLabelReferenceDecorationsEnabled(editor.document);
	const highlightDecorations = enabled
		? buildSelectionHighlightDecorations(editor.document, editor.selections || [editor.selection])
		: { incomingReferences: [], targetLabels: [] };

	editor.setDecorations(decorationTypes.incomingReference, highlightDecorations.incomingReferences);
	editor.setDecorations(decorationTypes.targetLabel, highlightDecorations.targetLabels);
}

function areLabelReferenceDecorationsEnabled(document) {
	const config = vscode.workspace.getConfiguration("kaijuNC.sense", document.uri);

	return config.get("labelReferences.enabled", getSettingDefault("kaijuNC.sense.labelReferences.enabled"));
}

function buildLabelReferenceDecorations(document) {
	const decorations = [];

	for (const { labels, references } of getLabelIndex(document).programs) {
		for (const [label, labelReferences] of references) {
			if (!labels.has(label)) {
				continue;
			}

			decorations.push({
				range: makeLabelRange(labels.get(label)[0]),
				renderOptions: {
					after: {
						contentText: ` ${LABEL_REFERENCE_MARKER} ${formatReferenceCount(labelReferences.length)}`
					}
				}
			});
		}
	}

	return decorations;
}

function getLabelReferenceAtPosition(document, position) {
	const index = getLabelIndex(document);
	const labelInfo = index.labelsByLine.get(position.line);

	if (!labelInfo || position.character < labelInfo.start || position.character > labelInfo.end) {
		return undefined;
	}

	const references = getProgramAt(index, position.line).references.get(labelInfo.label);

	if (!references || references.length === 0) {
		return undefined;
	}

	return {
		range: makeLabelRange(labelInfo),
		detail: formatReferenceDetail(document, labelInfo, references)
	};
}

function getGotoReferenceAtPosition(document, position) {
	const index = getLabelIndex(document);
	const reference = getReferencesAtLine(document, position.line, index)
		.find(({ start, end }) => position.character >= start && position.character <= end);

	if (!reference) {
		return undefined;
	}

	const target = getTargetLabel(index, reference);

	if (!target) {
		return undefined;
	}

	return {
		range: new vscode.Range(position.line, reference.start, position.line, reference.end),
		target,
		detail: formatGotoReferenceDetail(document, reference, target)
	};
}

function buildSelectionHighlightDecorations(document, selections, options = {}) {
	const index = getLabelIndex(document);
	const incomingReferenceLines = new Map();
	const targetLabelLines = new Map();
	const includeHoverMessages = options.includeHoverMessages !== false;
	const style = includeHoverMessages ? getHoverStyle(areHoverValuesColored(document)) : undefined;

	for (const lineNumber of getSelectedLineNumbers(document, selections)) {
		const labelInfo = index.labelsByLine.get(lineNumber);

		if (labelInfo) {
			const labelReferences = getProgramAt(index, lineNumber).references.get(labelInfo.label) || [];

			for (const reference of labelReferences) {
				incomingReferenceLines.set(reference.lineNumber, {
					lineNumber: reference.lineNumber,
					makeMessage: () => formatHighlightMessage(style, card => vscode.l10n.t("References {0} on line {1}.", card.badge(labelInfo.text, "label"), lineNumber + 1))
				});
			}
		}

		for (const reference of getReferencesAtLine(document, lineNumber, index)) {
			const target = getTargetLabel(index, reference);

			if (target) {
				targetLabelLines.set(target.lineNumber, {
					lineNumber: target.lineNumber,
					makeMessage: () => formatHighlightMessage(style, card => vscode.l10n.t("{0} on line {1} targets {2}.", card.badge(reference.kind, "logic"), lineNumber + 1, card.badge(target.text, "label")))
				});
			}
		}
	}

	return {
		incomingReferences: [...incomingReferenceLines.values()]
			.map(lineInfo => makeLineHighlightDecoration(lineInfo, { includeHoverMessages })),
		targetLabels: [...targetLabelLines.values()]
			.map(lineInfo => makeLineHighlightDecoration(lineInfo, { includeHoverMessages }))
	};
}

function updateHoverHighlightDecorations(document, position, decorationTypes) {
	const highlightDecorations = buildSelectionHighlightDecorations(document, [{
		start: position,
		end: position
	}], { includeHoverMessages: false });

	for (const editor of getVisibleEditorsForDocument(document)) {
		editor.setDecorations(decorationTypes.incomingReference, highlightDecorations.incomingReferences);
		editor.setDecorations(decorationTypes.targetLabel, highlightDecorations.targetLabels);
	}
}

function clearHoverHighlightDecorations(document, decorationTypes) {
	for (const editor of getVisibleEditorsForDocument(document)) {
		editor.setDecorations(decorationTypes.incomingReference, []);
		editor.setDecorations(decorationTypes.targetLabel, []);
	}
}

// VS Code doesn't say in which of them a hover is.
function getVisibleEditorsForDocument(document) {
	const documentKey = document && document.uri && document.uri.toString
		? document.uri.toString()
		: undefined;

	return vscode.window.visibleTextEditors.filter(editor => {
		if (editor.document === document) {
			return true;
		}

		return documentKey && editor.document && editor.document.uri && editor.document.uri.toString() === documentKey;
	});
}

// One label and reference index per document version, so caret moves and
// hovers don't re-read the program. Each program of the file has its own N
// numbers: { number, startLine, labels, references }, both by normalized number.
// A GOTO goes to the first of its label's lines.
const labelIndexes = new WeakMap();

function getLabelIndex(document) {
	const semicolonComments = getSemicolonMode(document) === "comment";
	let index = labelIndexes.get(document);

	if (!index || index.version !== document.version || index.semicolonComments !== semicolonComments) {
		index = buildLabelIndex(document, semicolonComments);
		labelIndexes.set(document, index);
	}

	return index;
}

function buildLabelIndex(document, semicolonComments) {
	const lines = Array.from({ length: document.lineCount }, (_, lineNumber) => document.lineAt(lineNumber).text);
	const codeLines = maskProgramLines(lines, semicolonComments);
	const labelsByLine = new Map();
	const programs = findPrograms(codeLines).map(({ number, startLine, endLine }) => {
		const labels = new Map();
		const references = new Map();
		const readLabel = createLabelReader();

		for (let lineNumber = startLine; lineNumber <= endLine; lineNumber++) {
			const label = readLabel(codeLines[lineNumber]);
			const labelInfo = label && { ...label, label: label.number, lineNumber };

			if (labelInfo) {
				addByLabel(labels, labelInfo);
				labelsByLine.set(lineNumber, labelInfo);
			}

			for (const reference of readReferences(lines[lineNumber], codeLines[lineNumber], lineNumber)) {
				addByLabel(references, { ...reference, originLabelText: labelInfo && labelInfo.text });
			}
		}

		return { number, startLine, labels, references };
	});

	return { version: document.version, semicolonComments, programs, labelsByLine };
}

function getProgramAt(index, lineNumber) {
	return index.programs.findLast(program => program.startLine <= lineNumber);
}

function getTargetLabel(index, reference) {
	const targets = getProgramAt(index, reference.lineNumber).labels.get(reference.label);

	return targets && targets[0];
}

function getReferencesAtLine(document, lineNumber, { semicolonComments }) {
	const line = document.lineAt(lineNumber).text;

	return readReferences(line, maskProgramLines([line], semicolonComments)[0], lineNumber);
}

// Letters-only boundaries, as Trace reads them: N20GOTO40 and N10IF[...] count.
function readReferences(line, codeLine, lineNumber) {
	const references = [];
	const gotoRegex = /(?<![A-Za-z_#])GOTO\s*(N?(\d+))(?![.\d])/gi;
	let match;

	while ((match = gotoRegex.exec(codeLine)) !== null) {
		const prefix = codeLine.slice(0, match.index);

		references.push({
			label: normalizeSequenceNumber(match[2]),
			kind: /(?<![A-Za-z_#])IF(?![A-Za-z_])/i.test(prefix) ? "IF GOTO" : "GOTO",
			lineNumber,
			text: line,
			targetText: match[1],
			start: match.index,
			end: match.index + match[0].length
		});
	}

	return references;
}

function addByLabel(map, item) {
	const items = map.get(item.label);

	if (items) {
		items.push(item);
	} else {
		map.set(item.label, [item]);
	}
}

function formatReferenceDetail(document, labelInfo, references) {
	const card = createLabelCard(document);
	card.header(card.badge(labelInfo.text, "label"), {
		title: vscode.l10n.t("Label references"),
		subtitle: references.length === 1
			? vscode.l10n.t("1 GOTO jumps here")
			: vscode.l10n.t("{0} GOTOs jump here", references.length)
	});
	card.rule();
	card.table(references.map(reference => [
		`${card.dim(`L${reference.lineNumber + 1}`)}&nbsp;&nbsp;`,
		makeCodeFence(reference.text)
	]));
	return card.markdown();
}

function formatGotoReferenceDetail(document, reference, target) {
	const card = createLabelCard(document);
	card.header(card.badge(reference.kind, "logic"), {
		title: vscode.l10n.t("Jumps to {0}", target.text),
		subtitle: `L${target.lineNumber + 1}`
	});
	card.rule();
	card.code(document.lineAt(target.lineNumber).text);
	card.line(`${card.icon("link", "dim")}&nbsp;&nbsp;${card.dim(vscode.l10n.t("Ctrl+Click to jump to {0}.", escapeHtml(target.text)))}`);
	return card.markdown();
}

function createLabelCard(document) {
	return createHoverCard(getHoverStyle(areHoverValuesColored(document)));
}

function formatHighlightMessage(style, describe) {
	const card = createHoverCard(style);
	return card.line(describe(card)).markdown();
}

function formatReferenceCount(count) {
	return count === 1 ? vscode.l10n.t("1 ref") : vscode.l10n.t("{0} refs", count);
}

function makeLabelRange(labelInfo) {
	return new vscode.Range(labelInfo.lineNumber, labelInfo.start, labelInfo.lineNumber, labelInfo.end);
}

function makeLineHighlightDecoration(lineInfo, options = {}) {
	const decoration = {
		range: new vscode.Range(lineInfo.lineNumber, 0, lineInfo.lineNumber, Number.MAX_SAFE_INTEGER)
	};

	if (options.includeHoverMessages !== false) {
		decoration.hoverMessage = lineInfo.makeMessage();
	}

	return decoration;
}

function getSelectedLineNumbers(document, selections) {
	const lineNumbers = new Set();

	for (const selection of selections || []) {
		if (!selection) {
			continue;
		}

		const startLine = Math.max(0, Math.min(selection.start.line, selection.end.line));
		const endLine = Math.min(document.lineCount - 1, Math.max(selection.start.line, selection.end.line));

		for (let lineNumber = startLine; lineNumber <= endLine; lineNumber++) {
			lineNumbers.add(lineNumber);
		}
	}

	return lineNumbers;
}

function normalizeSequenceNumber(text) {
	return String(Number.parseInt(text, 10));
}

module.exports = {
	registerKaijuSenseNLabels,
	buildLabelReferenceDecorations,
	getLabelIndex,
	getLabelReferenceAtPosition,
	buildSelectionHighlightDecorations
};
