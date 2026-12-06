// Role: own KAIJU Sense N-label and GOTO editor UX: inline reference markers,
// label/GOTO hovers, Ctrl+Click target navigation, and related highlights.
// Keep fork-resolution alerts in fork.js.
const vscode = require("vscode");
const { getSettingDefault } = require("../MetaSettingDefaults");
const { maskProtectedRanges } = require("../MetaTextRanges");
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
	const { labels, references } = getLabelIndex(document);
	const decorations = [];

	for (const [label, labelInfo] of labels) {
		const labelReferences = references.get(label);

		if (!labelReferences || labelReferences.length === 0) {
			continue;
		}

		decorations.push({
			range: makeLabelRange(labelInfo),
			renderOptions: {
				after: {
					contentText: ` ${LABEL_REFERENCE_MARKER} ${formatReferenceCount(labelReferences.length)}`
				}
			}
		});
	}

	return decorations;
}

function getLabelReferenceAtPosition(document, position) {
	const labelInfo = getLabelAtLine(document, position.line);

	if (!labelInfo || position.character < labelInfo.start || position.character > labelInfo.end) {
		return undefined;
	}

	const references = getLabelIndex(document).references.get(labelInfo.label);

	if (!references || references.length === 0) {
		return undefined;
	}

	return {
		range: makeLabelRange(labelInfo),
		detail: formatReferenceDetail(document, labelInfo, references)
	};
}

function getGotoReferenceAtPosition(document, position) {
	const reference = getReferenceAtPosition(document, position);

	if (!reference) {
		return undefined;
	}

	const { labels } = getLabelIndex(document);
	const target = labels.get(reference.label);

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
	const { labels, references } = getLabelIndex(document);
	const incomingReferenceLines = new Map();
	const targetLabelLines = new Map();
	const includeHoverMessages = options.includeHoverMessages !== false;
	const style = includeHoverMessages ? getHoverStyle(areHoverValuesColored(document)) : undefined;

	for (const lineNumber of getSelectedLineNumbers(document, selections)) {
		const labelInfo = getLabelAtLine(document, lineNumber);

		if (labelInfo) {
			const labelReferences = references.get(labelInfo.label) || [];

			for (const reference of labelReferences) {
				incomingReferenceLines.set(reference.lineNumber, {
					lineNumber: reference.lineNumber,
					makeMessage: () => formatHighlightMessage(style, card => vscode.l10n.t("References {0} on line {1}.", card.badge(labelInfo.text, "label"), lineNumber + 1))
				});
			}
		}

		for (const reference of getReferencesAtLine(document, lineNumber)) {
			const target = labels.get(reference.label);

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
	const editor = getVisibleEditorForDocument(document);

	if (!editor) {
		return;
	}

	const highlightDecorations = buildSelectionHighlightDecorations(document, [{
		start: position,
		end: position
	}], { includeHoverMessages: false });

	editor.setDecorations(decorationTypes.incomingReference, highlightDecorations.incomingReferences);
	editor.setDecorations(decorationTypes.targetLabel, highlightDecorations.targetLabels);
}

function clearHoverHighlightDecorations(document, decorationTypes) {
	const editor = getVisibleEditorForDocument(document);

	if (!editor) {
		return;
	}

	editor.setDecorations(decorationTypes.incomingReference, []);
	editor.setDecorations(decorationTypes.targetLabel, []);
}

function getVisibleEditorForDocument(document) {
	const documentKey = document && document.uri && document.uri.toString
		? document.uri.toString()
		: undefined;

	return vscode.window.visibleTextEditors.find(editor => {
		if (editor.document === document) {
			return true;
		}

		return documentKey && editor.document && editor.document.uri && editor.document.uri.toString() === documentKey;
	});
}

// One label and reference index per document version, so caret moves and
// hovers don't re-read the program.
const labelIndexes = new WeakMap();

function getLabelIndex(document) {
	let index = labelIndexes.get(document);

	if (!index || index.version !== document.version) {
		index = {
			version: document.version,
			labels: buildLabelMap(document),
			references: buildReferenceMap(document)
		};
		labelIndexes.set(document, index);
	}

	return index;
}

function buildLabelMap(document) {
	const labels = new Map();

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const labelInfo = getLabelAtLine(document, lineNumber);

		if (!labelInfo) {
			continue;
		}

		const label = labelInfo.label;

		if (labels.has(label)) {
			continue;
		}

		labels.set(label, labelInfo);
	}

	return labels;
}

function getLabelAtLine(document, lineNumber) {
	const line = document.lineAt(lineNumber).text;
	const codeLine = maskProtectedRanges(line);
	const match = codeLine.match(/^(\s*)[Nn](\d+)(?![.\d])/);

	if (!match) {
		return undefined;
	}

	const start = match[1].length;
	const text = line.slice(start, start + match[0].length - match[1].length).toUpperCase();

	return {
		label: normalizeSequenceNumber(match[2]),
		lineNumber,
		start,
		end: start + text.length,
		text
	};
}

function buildReferenceMap(document) {
	const references = new Map();

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		for (const reference of getReferencesAtLine(document, lineNumber)) {
			addReference(references, reference.label, {
				kind: reference.kind,
				lineNumber,
				text: reference.text
			});
		}
	}

	return references;
}

function getReferencesAtLine(document, lineNumber) {
	const line = document.lineAt(lineNumber).text;
	const codeLine = maskProtectedRanges(line);
	const references = [];
	const gotoRegex = /\bGOTO\s*N?(\d+)(?![.\d])/gi;
	let match;

	while ((match = gotoRegex.exec(codeLine)) !== null) {
		const prefix = codeLine.slice(0, match.index);

		references.push({
			label: normalizeSequenceNumber(match[1]),
			kind: /\bIF\b/i.test(prefix) ? "IF GOTO" : "GOTO",
			text: line
		});
	}

	return references;
}

function getReferenceAtPosition(document, position) {
	const line = document.lineAt(position.line).text;
	const codeLine = maskProtectedRanges(line);
	const gotoRegex = /\bGOTO\s*N?(\d+)(?![.\d])/gi;
	let match;

	while ((match = gotoRegex.exec(codeLine)) !== null) {
		const start = match.index;
		const end = match.index + match[0].length;

		if (position.character < start || position.character > end) {
			continue;
		}

		const prefix = codeLine.slice(0, match.index);

		return {
			label: normalizeSequenceNumber(match[1]),
			kind: /\bIF\b/i.test(prefix) ? "IF GOTO" : "GOTO",
			text: line,
			start,
			end
		};
	}

	return undefined;
}

function addReference(references, label, reference) {
	if (!references.has(label)) {
		references.set(label, []);
	}

	references.get(label).push(reference);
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
	getLabelReferenceAtPosition,
	buildSelectionHighlightDecorations
};
