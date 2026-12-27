// Role: render and run KAIJU Vision motion-table reports. Keep shared motion
// interpretation in MetaMotionEngine.js and machine defaults in
// MetaMachineMode.js.
const { makeWebviewNonce, escapeScriptJson } = require("../MetaWebviewSecurity");
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { localizeWebviewHtml, sentence } = require("../MetaWebviewLocalization");
const { G_CODE_OPERATIONS, G_CODE_OPERATION_DEFINITIONS, getGCodeWordForOperation } = require("../MetaGCodeDialect");
const {
	analyzeVisionRange,
	formatNumber,
	getWorkFrameDisplayOffset,
	summarizeVisionRows
} = require("../MetaMotionEngine");
const {
	getDetailedExecutionTrace,
	getExecutionTrace,
	onDidChangeExecutionTrace,
	scheduleExecutionTrace,
	getAssumedMacros,
	describeTraceStop,
	attachTraceOutputLines
} = require("../MetaExecutionTrace");
const { decomposeDocument } = require("../kaijuDecomposition");
const { onDidChangeMachineMode, getDocumentWorkOffsets, getMachineModeForDocument, saveDocumentWorkOffsets } = require("../MetaMachineMode");
const { MACRO_REGEX, buildAliasEntries, buildInitialMacroDefaults, buildMacroAliasMap, isLocalMacro, normalizeMacro, resolveMacroAlias } = require("../MetaMacroEngine");
const { maskProtectedRanges } = require("../MetaTextRanges");
const { isSamePath } = require("../MetaSubprograms");
const {
	UNROLLED_VISION_PLANE,
	VISION_COORDINATE_FRAME_CODES,
	getVisionOptions,
	normalizeVisionInitialPosition,
	normalizeVisionReferenceFrame,
	normalizeVisionWorkOffsets
} = require("./options");

const { AXIS_COLORS, CUT_COLOR, CYCLE_COLOR, RAPID_COLOR } = require("../MetaPalette");
const { createReportSource } = require("../MetaReportSource");
const { onDidChangeSelectedOccurrence, selectOccurrence } = require("../kaijuSense/occurrence");
const { changeCursorLines, getChosenLines, joinLines, makeLinkTarget, nameLines, numberLineRuns } = require("./link");
const { makePlaybackSteps } = require("./playback");

const visionSource = createReportSource();
// The lines Isolate was used on, a source for each part.
let filterSources = [];
let visionPanel;
let visionState;
let visionContext;
// The program the panel shows, its version, and the other files it ran.
let shownDocument;
let shownVersion;
let shownFiles = new Set();
let calledFileEdits = 0;
let shownFileEdits = 0;
// What the report is of, and the run of the command that opened it.
let reportKey;
let reportRun = 0;
// The editor the report last followed.
let linkEditor;

function registerKaijuVisionWebview(context) {
	visionContext = context;
	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(event => {
			visionSource.noteEdit(event);
			for (const source of filterSources) source.noteEdit(event);
			// VS Code also reports a save here, without changes.
			const isCalledFile = shownFiles.has(getReportUri(event.document)) && event.contentChanges.length > 0;
			if (isCalledFile) calledFileEdits++;
			if (isCalledFile || isVisionSource(event.document)) sendLinkTarget(findVisibleEditor(event.document));
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			void forgetUntitledProgram(document);
		}),
		vscode.window.onDidChangeTextEditorSelection(event => sendLinkTarget(event.textEditor)),
		vscode.window.onDidChangeActiveTextEditor(editor => sendLinkTarget(editor)),
		onDidChangeSelectedOccurrence(document => {
			if (isVisionSource(document)) sendLinkTarget(findVisibleEditor(document));
		}),
		vscode.commands.registerCommand("kaijuNC.vision", async () => {
			await runKaijuVision();
		}),
		onDidChangeExecutionTrace(document => {
			void refreshLiveVision(document);
		}),
		onDidChangeMachineMode(document => {
			void resetVisionPlaneForMachineMode(document);
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration("kaijuNC.chronoblade.machineMode") || event.affectsConfiguration("kaijuNC.chronoblade.gCodeDialect")) {
				const editor = vscode.window.activeTextEditor;
				if (editor && editor.document.languageId === "gcode") {
					void resetVisionPlaneForMachineMode(editor.document);
				}
			}
		})
	);
}

async function runKaijuVision() {
	const editor = vscode.window.activeTextEditor;

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before running KAIJU Vision."));
		return;
	}

	const mode = editor.selection && !editor.selection.isEmpty ? "selection" : "whole";
	const options = makeVisionOptions(editor.document);

	await showVisionPanel(editor, mode, options);
}

async function showVisionPanel(editor, mode, options) {
	visionSource.capture(editor);
	filterSources = [];
	linkEditor = editor;
	const selected = mode === "selection" ? visionSource.getSelectedRange(editor.document) : undefined;
	reportKey = [editor.document.uri.toString(), ...(selected ? [selected.start.line, selected.end.line] : [])].join(" ");
	reportRun++;
	visionState = {
		documentUriText: editor.document.uri.toString(),
		mode,
		options
	};

	const isNewPanel = !visionPanel;
	if (isNewPanel) {
		visionPanel = vscode.window.createWebviewPanel(
			"kaijuVision",
			vscode.l10n.t("KAIJU Vision"),
			vscode.ViewColumn.Beside,
			{
				enableScripts: true,
				retainContextWhenHidden: true
			}
		);

		visionPanel.onDidDispose(() => {
			visionPanel = undefined;
			visionState = undefined;
			linkEditor = undefined;
			visionSource.clear();
			filterSources = [];
		});

		visionPanel.webview.onDidReceiveMessage(async message => {
			if (!message) {
				return;
			}
			if (message.type === "visionReady") {
				const current = getVisionSourceEditor();
				const active = vscode.window.activeTextEditor;
				if (current) sendLinkTarget(active && active.document.languageId === "gcode" ? active
					: linkEditor && !linkEditor.document.isClosed ? linkEditor : findVisibleEditor(current.document));
				return;
			}
			if (!getVisionSourceEditor() && message.type !== "offsetDraft") {
				vscode.window.showWarningMessage(vscode.l10n.t("The program this Vision report shows is closed. Open it and run KAIJU Vision again."));
				return;
			}
			if (message.type === "openProfiles") {
				const document = getVisionSourceEditor()?.document;
				if (document) await vscode.commands.executeCommand("kaijuNC.machineProfiles.manage", { document });
				return;
			}
			// A playback page always says Trace; the report it left keeps its own Motion data.
			if (visionState && visionState.playbackLocked && message.options && message.type !== "setVisionAnalysis") {
				message.options.analysisMode = visionState.options.analysisMode;
			}

			if (message.type === "saveOffsets") {
				await saveOffsetsFromWebview(message.offsets, message.referenceFrame, message.options || {});
				return;
			}
			if (message.type === "previewOffsets") {
				await previewOffsetsFromWebview(message.offsets, message.referenceFrame, message.options || {});
				return;
			}
			if (message.type === "offsetDraft" && visionState) {
				visionState.options = Object.assign({}, visionState.options, message.options || {}, {
					workOffsets: normalizeVisionWorkOffsets(message.offsets),
					referenceFrame: normalizeVisionReferenceFrame(message.referenceFrame), offsetsDirty: true, offsetPanelOpen: true
				});
				return;
			}
			if (message.type === "resetOffsets") {
				await resetOffsetsFromWebview(message.options || {});
				return;
			}
			if (message.type === "revealVisionSourceLine") {
				await revealVisionSourceLine(message.lineNumber, message.externalUri, message.externalLine);
				return;
			}
			if (message.type === "openVisionMove") {
				await openVisionMove(message);
				return;
			}
			if (message.type === "changeVisionLines") {
				await changeVisionLines(message);
				return;
			}
			if (message.type === "getChosenLines") {
				sendChosenLines();
				return;
			}
			if (message.type === "setLineFilter") {
				if (message.lines && linkEditor) captureLineFilter(linkEditor, message.lines);
				else filterSources = [];
				return;
			}
			if (message.type === "setVisionAnalysis") {
				const editor = getVisionSourceEditor();
				if (editor) {
					await saveDocumentVisionSettings(editor.document, message.options || {});
					const options = makeVisionOptions(editor.document, message.options || {});
					visionState = { documentUriText: editor.document.uri.toString(), mode: visionState.mode, options };
					await renderVisionPanel(editor, visionState.mode, options);
				}
			}
			if (message.type === "startVisionPlayback") {
				const editor = getVisionSourceEditor();
				if (editor) {
					const options = makeVisionOptions(editor.document, visionState.options);
					visionState = {
						documentUriText: editor.document.uri.toString(),
						mode: visionState.mode,
						options,
						playbackLocked: true
					};
					let isPlaying = false;
					try {
						isPlaying = await renderVisionPanel(editor, visionState.mode, Object.assign({}, options, { playbackAutoStart: true }));
					} finally {
						// Without a playback to show, Live goes on.
						if (visionState) visionState.playbackLocked = isPlaying === true;
					}
				}
				return;
			}
			if (message.type === "stopVisionPlayback") {
				const editor = getVisionSourceEditor();
				if (editor) {
					const options = makeVisionOptions(editor.document, Object.assign({}, visionState.options, { playbackAutoStart: false }));
					visionState = {
						documentUriText: editor.document.uri.toString(),
						mode: visionState.mode,
						options,
						playbackLocked: false
					};
					await renderVisionPanel(editor, visionState.mode, options);
				}
				return;
			}
			if (message.type === "setVisionLive") {
				const editor = getVisionSourceEditor();
				if (editor) {
					await saveDocumentVisionSettings(editor.document, message.options || {});
					const options = makeVisionOptions(editor.document, message.options || {});
					visionState = Object.assign({}, visionState, { options });
					if (options.live) {
						// An unchanged program is not traced again, so no trace event
						// would arrive: refresh now to catch up with edits made while off.
						scheduleExecutionTrace(editor.document);
						await refreshLiveVision(editor.document);
					}
				}
			}
			if (message.type === "saveVisionSettings") {
				const editor = getVisionSourceEditor();
				if (editor) {
					const inputs = JSON.stringify(getDocumentVisionTraceInputs(editor.document));
					await saveDocumentVisionSettings(editor.document, message.options || {});
					visionState = Object.assign({}, visionState, { options: makeVisionOptions(editor.document, message.options || {}) });
					// The override box turns the values applied with it on and off.
					if (!visionState.playbackLocked && inputs !== JSON.stringify(getDocumentVisionTraceInputs(editor.document))) {
						await renderVisionPanel(editor, visionState.mode, visionState.options);
					}
				}
			}
			if (message.type === "saveMacroInputs") {
				await saveMacroInputsFromWebview(message.macroInputs || {}, message.overrideProgramInitialValues === true, message.options || {});
			}
			if (message.type === "resetMacroInputs") {
				await resetMacroInputsFromWebview(message.options || {});
			}

		});
	} else {
		visionPanel.reveal(vscode.ViewColumn.Beside);
	}

	await renderVisionPanel(editor, mode, options);
	if (isNewPanel) await compactVisionPanelEditorGroup(options);
}

async function saveOffsetsFromWebview(offsets, referenceFrame, rawOptions) {
	const editor = getVisionSourceEditor();

	if (!editor || editor.document.languageId !== "gcode") {
		vscode.window.showWarningMessage(vscode.l10n.t("Focus a G-code document before saving Vision offsets."));
		return;
	}

	const normalizedOffsets = normalizeVisionWorkOffsets(offsets);
	const normalizedReferenceFrame = normalizeVisionReferenceFrame(referenceFrame);
	await saveDocumentVisionWorkOffsets(editor.document, normalizedOffsets);
	await saveDocumentVisionReferenceFrame(editor.document, normalizedReferenceFrame);
	await saveDocumentVisionSettings(editor.document, rawOptions, true);

	const options = makeVisionOptions(editor.document, Object.assign({}, rawOptions, {
		workOffsets: normalizedOffsets,
		referenceFrame: normalizedReferenceFrame, offsetsDirty: false
	}));
	const mode = visionState && visionState.mode ? visionState.mode : "whole";

	visionState = {
		documentUriText: editor.document.uri.toString(),
		mode,
		options
	};

	await renderVisionPanel(editor, mode, options);
}

async function previewOffsetsFromWebview(offsets, referenceFrame, rawOptions) {
	const editor = getVisionSourceEditor();

	if (!editor || editor.document.languageId !== "gcode") return;
	const options = makeVisionOptions(editor.document, Object.assign({}, rawOptions, {
		workOffsets: normalizeVisionWorkOffsets(offsets),
		referenceFrame: normalizeVisionReferenceFrame(referenceFrame), offsetsDirty: true
	}));
	options.offsetPanelOpen = true;
	const mode = visionState && visionState.mode ? visionState.mode : "whole";
	visionState = { documentUriText: editor.document.uri.toString(), mode, options };
	await renderVisionPanel(editor, mode, options);
}

async function resetOffsetsFromWebview(rawOptions) {
	const editor = getVisionSourceEditor();

	if (!editor || editor.document.languageId !== "gcode" || !visionContext || !visionContext.workspaceState) {
		return;
	}

	const documentKey = getVisionDocumentKey(editor.document);
	await saveDocumentWorkOffsets(editor.document, undefined);
	const allReferenceFrames = getStoredVisionReferenceFrames();
	delete allReferenceFrames[documentKey];
	await visionContext.workspaceState.update("kaijuVision.referenceFramesByDocument", allReferenceFrames);

	const settings = Object.assign({}, getDocumentVisionSettings(editor.document), rawOptions);
	delete settings.workOffsets;
	delete settings.referenceFrame;
	delete settings.initialPosition;
	settings.offsetsDirty = false;
	await saveDocumentVisionSettings(editor.document, settings, true);
	const options = makeVisionOptions(editor.document, settings);
	const mode = visionState && visionState.mode ? visionState.mode : "whole";
	visionState = { documentUriText: editor.document.uri.toString(), mode, options };
	await renderVisionPanel(editor, mode, options);
}

function makeVisionOptions(document, rawOptions = {}) {
	const savedOffsets = getDocumentVisionWorkOffsets(document);
	const savedReferenceFrame = getDocumentVisionReferenceFrame(document);
	const savedSettings = getDocumentVisionSettings(document);
	const options = getVisionOptions(document, Object.assign({}, savedSettings, rawOptions, {
		workOffsets: rawOptions.workOffsets || savedOffsets,
		referenceFrame: rawOptions.referenceFrame || savedReferenceFrame
	}));
	const panelSettings = normalizeVisionPanelSettings(Object.assign({}, savedSettings, rawOptions));

	// getVisionOptions resolves the selected plane from the machine profile when
	// this document has no saved plane. Do not replace that resolved value with
	// the panel normalizer's undefined placeholder, or the select falls back to
	// its first (X-Y) option.
	return Object.assign(options, panelSettings, { plane: options.plane });
}

async function resetVisionPlaneForMachineMode(document) {
	if (!document || document.languageId !== "gcode") return;
	if (!visionState || visionState.documentUriText !== document.uri.toString()) return;
	const defaults = getVisionOptions(document);
	const plane = visionState.options.machineMode === defaults.machineMode ? visionState.options.plane : defaults.plane;
	const settings = Object.assign({}, getDocumentVisionSettings(document), { plane });
	await saveDocumentVisionSettings(document, settings);

	const refreshed = Object.assign({}, visionState.options, { plane });
	if (!refreshed.offsetsDirty) delete refreshed.workOffsets;
	const options = makeVisionOptions(document, refreshed);
	// Playback ends with an unavailable machine, so that the report comes back with a machine.
	visionState = Object.assign({}, visionState, { options, playbackLocked: visionState.playbackLocked && !options.profileError });
	if (!visionState.playbackLocked) {
		const editor = getVisionSourceEditor();
		if (editor && editor.document.uri.toString() === document.uri.toString()) {
			await renderVisionPanel(editor, visionState.mode, options);
		}
	}
}

function normalizeVisionPanelSettings(value = {}) {
	return {
		analysisMode: value.analysisMode === "asWritten" ? "asWritten" : "trace",
		showTraceLine: value.showTraceLine !== false,
		plane: value.plane,
		useToolColors: value.useToolColors === true,
		useDepthColors: value.useDepthColors === true && value.useToolColors !== true,
		initialPosition: normalizeVisionInitialPosition(value.initialPosition),
		showLabels: value.showLabels !== false,
		showWcsNumbers: value.showWcsNumbers === true,
		showEndpoints: value.showEndpoints !== false,
		showZeroLines: value.showZeroLines === true,
		showGrid: value.showGrid === true,
		gridSize: normalizeVisionGridSize(value.gridSize),
		showMarkerLegend: value.showMarkerLegend === true,
		overrideProgramInitialValues: value.overrideProgramInitialValues === true,
		live: value.live === true
	};
}

function normalizeVisionGridSize(value) {
	const size = Number(value);
	return Number.isFinite(size) && size > 0 ? Math.max(0.001, Math.min(size, 1000000)) : 10;
}

function getDocumentVisionSettings(document) {
	const all = visionContext && visionContext.workspaceState ? visionContext.workspaceState.get("kaijuVision.settingsByDocument", {}) : {};
	const saved = Object.assign({}, all[getVisionDocumentKey(document)] || {});
	// A plane is kept for the machine type it was saved with.
	if (saved.planeMachineMode && saved.planeMachineMode !== getMachineModeForDocument(document).profile.id) delete saved.plane;
	return saved;
}

// The assumed start may be a preview, so only Apply and Reset save it.
async function saveDocumentVisionSettings(document, settings, savesStart = false) {
	if (!visionContext || !visionContext.workspaceState) return;
	const all = Object.assign({}, visionContext.workspaceState.get("kaijuVision.settingsByDocument", {}));
	const { initialPosition } = savesStart ? settings : getDocumentVisionSettings(document);
	all[getVisionDocumentKey(document)] = Object.assign(normalizeVisionPanelSettings(Object.assign({}, settings, { initialPosition })), {
		planeMachineMode: getMachineModeForDocument(document).profile.id
	});
	await visionContext.workspaceState.update("kaijuVision.settingsByDocument", all);
}

// VS Code gives the next untitled program the same name, so nothing saved for one outlives it.
async function forgetUntitledProgram(document) {
	if (document.uri.scheme !== "untitled" || !visionContext || !visionContext.workspaceState) return;
	const documentKey = getVisionDocumentKey(document);
	for (const store of ["kaijuVision.settingsByDocument", "kaijuVision.macroInputsByDocument", "kaijuVision.referenceFramesByDocument"]) {
		const all = Object.assign({}, visionContext.workspaceState.get(store, {}));
		if (!Object.prototype.hasOwnProperty.call(all, documentKey)) continue;
		delete all[documentKey];
		await visionContext.workspaceState.update(store, all);
	}
}

function getDocumentVisionWorkOffsets(document) {
	return getDocumentWorkOffsets(document);
}

async function saveDocumentVisionWorkOffsets(document, offsets) {
	if (!visionContext || !visionContext.workspaceState) {
		return;
	}

	await saveDocumentWorkOffsets(document, normalizeVisionWorkOffsets(offsets));
}

function getDocumentVisionReferenceFrame(document) {
	const allFrames = getStoredVisionReferenceFrames();
	const documentKey = getVisionDocumentKey(document);

	return documentKey ? allFrames[documentKey] : undefined;
}

async function saveDocumentVisionReferenceFrame(document, referenceFrame) {
	if (!visionContext || !visionContext.workspaceState) return;
	const documentKey = getVisionDocumentKey(document);
	const allFrames = getStoredVisionReferenceFrames();

	if (documentKey) {
		allFrames[documentKey] = normalizeVisionReferenceFrame(referenceFrame);
		await visionContext.workspaceState.update("kaijuVision.referenceFramesByDocument", allFrames);
	}
}

function getStoredVisionReferenceFrames() {
	return visionContext && visionContext.workspaceState
		? Object.assign({}, visionContext.workspaceState.get("kaijuVision.referenceFramesByDocument", {}))
		: {};
}

function getVisionDocumentKey(document) {
	return document && document.uri ? document.uri.toString() : "";
}
function getVisionSourceEditor() {
	return visionSource.get();
}

function isVisionSource(document) {
	const current = visionPanel && getVisionSourceEditor();
	return Boolean(current) && current.document === document;
}

// A document's address as the report has it. A folder setting can be typed in other
// capitals than the editor has.
function getReportUri(document) {
	const uri = document.uri.toString();
	if (shownFiles.has(uri) || document.uri.scheme !== "file") return uri;
	return [...shownFiles].find(item => isSamePath(vscode.Uri.parse(item).fsPath, document.uri.fsPath)) || uri;
}

function findVisibleEditor(document) {
	const shows = editor => editor && editor.document === document;
	return shows(vscode.window.activeTextEditor) ? vscode.window.activeTextEditor : (vscode.window.visibleTextEditors || []).find(shows);
}

// Whether the program, or a file it runs, is no longer what the report shows.
function isReportStale(document) {
	if (document !== shownDocument) {
		// Closed and opened again: the same program only with the same text.
		if (!shownDocument || shownDocument.version !== shownVersion || shownDocument.getText() !== document.getText()) return true;
		shownDocument = document;
		shownVersion = document.version;
	}
	return document.version !== shownVersion || calledFileEdits !== shownFileEdits;
}

// Tells the report which lines the caret is on. Once the program is edited, its
// lines may no longer be the report's.
function sendLinkTarget(editor) {
	const current = visionPanel && getVisionSourceEditor();
	if (!current || !editor || editor.document.languageId !== "gcode") return;
	const stale = isReportStale(current.document);
	linkEditor = editor;
	void visionPanel.webview.postMessage({ type: "linkTarget", stale, target: stale ? undefined : makeLinkTarget(editor, current.document, getReportUri(editor.document)) });
}

// Answers the report's Isolate. The report sends setLineFilter if it uses the
// lines: only it knows whether they have moves to show.
function sendChosenLines() {
	const { document } = getVisionSourceEditor();
	const chosen = linkEditor && !linkEditor.document.isClosed && getChosenLines(linkEditor);
	const problem = !chosen ? vscode.l10n.t("Select lines in the program, or put the caret in an N block.")
		: isReportStale(document) ? vscode.l10n.t("The program was edited. Turn on Live, or run KAIJU Vision again.")
		: undefined;
	void visionPanel.webview.postMessage({ type: "chosenLines", problem, lines: problem ? undefined : makeLineFilter(linkEditor.document, chosen, document) });
}

// Holds whole lines of an editor, so that they follow its edits.
function captureLineFilter({ document, viewColumn }, lines) {
	filterSources = (lines.ranges || [lines]).map(({ start, end }) => {
		const source = createReportSource();
		source.capture({ document, viewColumn, selection: new vscode.Selection(start, 0, end + 1, 0) });
		return source;
	});
}

// The lines Isolate was used on, where they are now.
function getLineFilter(sourceDocument) {
	filterSources = filterSources.filter(source => !source.isDeleted());
	const filtered = filterSources.length ? filterSources[0].get() : undefined;
	if (!filtered) return undefined;
	const ranges = filterSources.map(source => source.getSelectedRange(filtered.document));
	return makeLineFilter(filtered.document, joinLines(ranges.map(({ start, end }) => ({ start: start.line, end: end.line }))), sourceDocument);
}

// { uri, start, end, ranges, name }, with `uri` set for another program's file, as in
// a link target.
function makeLineFilter(document, lines, sourceDocument) {
	return { uri: document === sourceDocument ? "" : getReportUri(document), ...lines, name: nameLines(document, lines) };
}

// Goes to the line of a move clicked in the report, at the run of it that made
// the move. Ignores a click on a report the program has since left.
async function openVisionMove({ lineNumber, run, externalUri, externalLine }) {
	const { document } = getVisionSourceEditor();
	if (isReportStale(document)) return;
	if (!externalUri) selectOccurrence(document, lineNumber, run);
	await revealVisionSourceLine(lineNumber, externalUri, externalLine);
}

// Ctrl+click in the report: a cursor on another line, one line's taken away, or
// both. Vision keeps the focus, so that typing can't go to every cursor.
async function changeVisionLines({ uri, add, run, remove }) {
	const { document } = getVisionSourceEditor();
	if (isReportStale(document)) return;
	const file = await getVisionFile(uri);
	if (!file || file.document.languageId !== "gcode") return;
	if (!uri && Number.isInteger(add)) selectOccurrence(document, add, run);
	const editor = await vscode.window.showTextDocument(file.document, file.viewColumn, true);
	const selections = changeCursorLines(editor.selections, { add, remove });
	if (selections.length) editor.selections = selections;
	if (Number.isInteger(add)) editor.revealRange(new vscode.Range(add, 0, add, 0), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

// The report's program, or another file as { document, viewColumn }.
async function getVisionFile(externalUri) {
	const source = getVisionSourceEditor();
	if (!externalUri || !source) return source;
	// Only a file the report has run.
	if (!shownFiles.has(externalUri)) return undefined;
	return { document: await vscode.workspace.openTextDocument(vscode.Uri.parse(externalUri)), viewColumn: source.viewColumn };
}

async function revealVisionSourceLine(rawLineNumber, externalUri, externalLine) {
	const editor = await getVisionFile(externalUri);
	const lineNumber = Math.floor(Number(externalUri ? externalLine : rawLineNumber));

	// A called file can have any name, and so any language.
	if (!editor || !externalUri && editor.document.languageId !== "gcode" || !Number.isFinite(lineNumber)) {
		return;
	}

	const targetLine = Math.max(0, Math.min(editor.document.lineCount - 1, lineNumber));
	const position = new vscode.Position(targetLine, 0);
	const sourceEditor = await vscode.window.showTextDocument(editor.document, editor.viewColumn, false);
	sourceEditor.selection = new vscode.Selection(position, position);
	sourceEditor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

const VISION_PROFILE_STRINGS = Object.freeze([
	"Machine unavailable",
	"Motion analysis is unavailable until the machine is repaired or another machine is chosen.",
	"Open Machines"
]);

// Shown instead of the report while the machine or its codes can't be loaded.
function renderProfileUnavailableHtml(profileError) {
	const nonce = makeWebviewNonce();
	const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><style>body{font:13px var(--vscode-font-family);color:var(--vscode-foreground);padding:8px 16px;max-width:60em;}h2{font-weight:600;}button{font:inherit;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:1px solid var(--vscode-button-border,transparent);border-radius:2px;padding:4px 12px;cursor:pointer;}button:hover{background:var(--vscode-button-hoverBackground);}button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px;}</style></head><body><h2>Machine unavailable</h2><p>${escapeHtml(localizeMetaText(profileError, vscode.l10n.bundle))}</p><p>Motion analysis is unavailable until the machine is repaired or another machine is chosen.</p><button id="openProfiles">Open Machines</button><script nonce="${nonce}">const api=acquireVsCodeApi();document.getElementById('openProfiles').addEventListener('click',()=>api.postMessage({type:'openProfiles'}));</script></body></html>`;
	return localizeWebviewHtml(html, VISION_PROFILE_STRINGS, vscode.l10n.bundle);
}

// Answers whether the page it shows has a playback.
async function renderVisionPanel(editor, mode, options) {
	if (options.profileError) {
		visionPanel.webview.html = renderProfileUnavailableHtml(options.profileError);
		return false;
	}
	const range = mode === "selection" ? visionSource.getSelectedRange(editor.document) : undefined;

	if (mode === "selection" && !range) {
		vscode.window.showWarningMessage(vscode.l10n.t("Select a G-code section before sending the selection to KAIJU Vision."));
		return;
	}

	const version = editor.document.version;
	const fileEdits = calledFileEdits;
	const traceResult = options.analysisMode === "trace" || options.playbackAutoStart === true ? await getVisionTrace(editor.document, options.playbackAutoStart === true) : undefined;
	if (options.preserveOnUnusableTrace && traceResult && !isUsableVisionTrace(traceResult.trace)) {
		showLiveTraceWarning(makeLiveTraceWarning(traceResult.trace));
		return false;
	}
	if (traceResult && traceResult.trace && traceResult.decomposition) {
		attachTraceOutputLines(traceResult.trace, traceResult.decomposition.decompositionLines);
	}
	const analysisOptions = traceResult && traceResult.trace && isUsableVisionTrace(traceResult.trace)
		? Object.assign({}, options, { executionTrace: traceResult.trace })
		: options;
	const result = analyzeVisionRange(editor.document, range, analysisOptions);
	result.executionTrace = options.playbackAutoStart === true && traceResult && traceResult.trace && isUsableVisionTrace(traceResult.trace)
		? traceResult.trace
		: undefined;
	if (result.executionTrace) {
		result.playbackSteps = makePlaybackSteps(editor.document, range, analysisOptions);
		options = Object.assign({}, options, { analysisMode: "trace" });
	}
	result.traceWarning = traceResult && traceResult.warning;
	result.sourceTrace = analysisOptions.executionTrace;
	if (analysisOptions.executionTrace) numberLineRuns(result.rows, analysisOptions.executionTrace.executionEntries);
	result.lineFilter = getLineFilter(editor.document);
	Object.assign(result, { reportKey, reportRun });

	visionPanel.title = vscode.l10n.t("KAIJU Vision");
	shownDocument = editor.document;
	shownVersion = version;
	shownFileEdits = fileEdits;
	shownFiles = new Set();
	for (const { external } of analysisOptions.executionTrace ? analysisOptions.executionTrace.executionEntries : []) if (external) shownFiles.add(external.uri);
	visionPanel.webview.html = renderVisionHtml(editor.document, mode, options, result);
	return Boolean(result.executionTrace);
}

async function refreshLiveVision(document) {
	if (!visionPanel || !visionState || visionState.playbackLocked || !document || document.uri.toString() !== visionState.documentUriText || !visionState.options.live) {
		return;
	}

	const trace = getExecutionTrace(document);
	if (!trace || trace.status === "running") {
		return;
	}
	// The program's own Trace knows nothing of the values applied in Vision, which can be
	// what makes it readable. With any, the refresh below traces with them and decides.
	const inputs = getDocumentVisionTraceInputs(document);
	const hasMacroValues = Object.keys(inputs.initialValues).length + Object.keys(inputs.overrides).length > 0;
	if (!isUsableVisionTrace(trace) && !hasMacroValues && visionState.options.analysisMode === "trace") {
		showLiveTraceWarning(makeLiveTraceWarning(trace));
		return;
	}

	const editor = getVisionSourceEditor();
	if (!editor || editor.document.uri.toString() !== visionState.documentUriText) {
		return;
	}

	const options = makeVisionOptions(editor.document, visionState.options);
	visionState = { documentUriText: editor.document.uri.toString(), mode: visionState.mode, options };
	try {
		await renderVisionPanel(editor, visionState.mode, Object.assign({}, options, { preserveOnUnusableTrace: true }));
	} catch (error) {
		showLiveTraceWarning(makeLiveTraceWarning(error));
	}
}

function showLiveTraceWarning(warning) {
	if (!visionPanel || !warning) return;
	void visionPanel.webview.postMessage({ type: "liveTraceWarning", warning });
}

function makeLiveTraceWarning(traceOrError) {
	const isTrace = traceOrError && typeof traceOrError === "object" && typeof traceOrError.status === "string";
	const details = [];
	if (isTrace) {
		details.push(...describeTraceStop(traceOrError));
		for (const problem of traceOrError.problems.filter(problem => problem !== traceOrError.stop?.problem)) {
			details.push(vscode.l10n.t("Line {0}: {1}", Number(problem.lineNumber) + 1, problem.message));
		}
	} else if (traceOrError) {
		details.push(vscode.l10n.t("The newest trace could not be read: {0}", traceOrError.message || String(traceOrError)));
	}
	return [
		vscode.l10n.t("Vision is still showing the last usable trace, not the current document version."),
		...details
	].join("\n");
}

async function getVisionTrace(document, includePlaybackData = false) {
	const inputs = getDocumentVisionTraceInputs(document);
	const trace = getDetailedExecutionTrace(document, {
		initialMacroValues: inputs.initialValues,
		initialMacroOverrides: inputs.overrides,
		includeExecutionEntries: true,
		includePlaybackData,
		includeDecompositionData: true
	});
	const decomposition = isUsableVisionTrace(trace)
		? await decomposeDocument(document, { initialMacroValues: inputs.initialValues, initialMacroOverrides: inputs.overrides, promptForUnknownMacros: false, executionTrace: trace })
		: undefined;
	const warningItems = [];
	if (trace.status === "assumed") {
		const { zero, empty } = getAssumedMacros(trace);
		warningItems.push(empty.length ? vscode.l10n.t("Trace used assumed macro values.") : vscode.l10n.t("Trace used assumed-zero macro values."));
		if (zero.length) warningItems.push(vscode.l10n.t("Assumed zero: {0}.", zero.join(", ")));
		if (empty.length) warningItems.push(vscode.l10n.t("Unknown system variables, read as empty: {0}.", empty.join(", ")));
		warningItems.push(vscode.l10n.t("Set values in Macro values to inspect a specific result."));
	}
	if (decomposition && decomposition.warnings.length) {
		const count = decomposition.warnings.length;
		warningItems.push(count === 1
			? vscode.l10n.t("Decomposition line data has 1 warning.")
			: vscode.l10n.t("Decomposition line data has {0} warnings.", count));
	}
	if (!isUsableVisionTrace(trace)) {
		warningItems.push(...describeTraceStop(trace));
		warningItems.push(vscode.l10n.t("Vision is showing as-written motion."));
	}
	return {
		trace,
		decomposition,
		warning: warningItems.length ? `• ${warningItems.join("\n• ")}` : ""
	};
}

function isUsableVisionTrace(trace) {
	return trace && (trace.status === "ready" || trace.status === "assumed");
}

function getDocumentVisionTraceInputs(document) {
	const all = visionContext && visionContext.workspaceState ? visionContext.workspaceState.get("kaijuVision.macroInputsByDocument", {}) : {};
	const saved = Object.assign({}, all[getVisionDocumentKey(document)] || {});
	const initialValues = {};
	const overrides = {};
	const isOverriding = getDocumentVisionSettings(document).overrideProgramInitialValues !== false;
	const variables = Object.keys(saved).length ? getVisionMacroVariables(document) : [];
	const initialized = new Set(variables.filter(variable => variable.initialized).map(variable => variable.macro));
	for (const [macro, entry] of Object.entries(saved)) {
		if (!entry || !Number.isFinite(Number(entry.value))) continue;
		if (entry.override && isOverriding) overrides[macro] = Number(entry.value);
		// A value the program sets itself is hidden in the panel, and isn't used.
		else if (!initialized.has(macro)) initialValues[macro] = Number(entry.value);
	}
	return { initialValues, overrides };
}

// The lines of other files a trace ran, each once: { code, ownLocals }. ownLocals is
// set inside a macro call, whose #1 to #33 come from its arguments.
function getCalledLines(trace) {
	const lines = new Map();
	const calls = [];
	for (const { external, codeLine, call } of trace && trace.executionEntries || []) {
		const ownLocals = calls.length > 0 && calls[calls.length - 1];
		if (external && codeLine && !(lines.get(external)?.ownLocals === false)) lines.set(external, { code: codeLine, ownLocals });
		if (call && call.kind === "call") calls.push(ownLocals || call.ownLocals === true);
		else if (call && call.kind === "return") calls.pop();
	}
	return [...lines.values()];
}

function getVisionMacroVariables(document, calledLines = []) {
	const macros = new Set();
	const initialized = new Set();
	const aliases = buildMacroAliasMap(document);
	const aliasEntries = buildAliasEntries(document);
	const aliasLabels = new Map(aliasEntries.filter(entry => entry.alias).map(entry => [normalizeMacro(entry.macro), `#${entry.alias}`]));
	let firstExecutableLine = document.lineCount;
	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const code = maskVisionMacroText(document.lineAt(lineNumber).text);
		if (firstExecutableLine === document.lineCount && /(^|[^A-Za-z0-9_])[GgMm]\d+/.test(code)) firstExecutableLine = lineNumber;
		for (const match of code.matchAll(MACRO_REGEX)) macros.add(resolveMacroAlias(normalizeMacro(match[0]), aliases));
		if (lineNumber < firstExecutableLine) {
			for (const match of code.matchAll(/#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)\s*=/g)) initialized.add(resolveMacroAlias(normalizeMacro(match[0].match(MACRO_REGEX)[0]), aliases));
		}
	}
	for (const { code, ownLocals } of calledLines) {
		for (const [name] of code.matchAll(MACRO_REGEX)) {
			const macro = resolveMacroAlias(normalizeMacro(name), aliases);
			if (!ownLocals || !isLocalMacro(macro)) macros.add(macro);
		}
	}
	for (const macro of buildInitialMacroDefaults(document, aliases).keys()) initialized.add(resolveMacroAlias(macro, aliases));
	return [...macros].sort((left, right) => left.localeCompare(right, undefined, { numeric: true })).map(macro => ({ macro, label: aliasLabels.get(macro) || macro, initialized: initialized.has(macro) }));
}

function getVisionProgramAxes(document, calledLines = []) {
	const axes = [];
	// Not in a name such as FIX[ or #c1, nor a corner's ,C.
	const axisPatterns = {
		x: /(?<![A-Z])X(?=\s*[-+#.\d\[])/i,
		y: /(?<![A-Z])Y(?=\s*[-+#.\d\[])/i,
		z: /(?<![A-Z])Z(?=\s*[-+#.\d\[])/i,
		c: /(?<![A-Z]|,\s*)C(?=\s*[-+#.\d\[])/i
	};

	const isIn = (axis, code) => axisPatterns[axis].test(code.replace(MACRO_REGEX, "#"));

	for (const axis of ["x", "y", "z", "c"]) {
		let isUsed = calledLines.some(({ code }) => isIn(axis, code));
		for (let lineNumber = 0; !isUsed && lineNumber < document.lineCount; lineNumber++) isUsed = isIn(axis, maskVisionMacroText(document.lineAt(lineNumber).text));
		if (isUsed) axes.push(axis);
	}

	return axes;
}

// What the page plays of an executed line. The rest of it can be half the page's size.
function makePlaybackEntry({ executionIndex, lineNumber, external, sourceLine, traceLine, decompositionLineNumber, effectiveCodeLine, macroChanges, macroDisplayPrecisionChanges }) {
	return { executionIndex, lineNumber, external, sourceLine, traceLine, decompositionLineNumber, effectiveCodeLine, macroChanges, macroDisplayPrecisionChanges };
}

function maskVisionMacroText(line) {
	return maskProtectedRanges(line);
}

async function saveMacroInputsFromWebview(inputs, overrideProgramInitialValues, rawOptions) {
	const editor = getVisionSourceEditor();
	if (!editor || editor.document.languageId !== "gcode") return;
	if (!visionContext || !visionContext.workspaceState) return;
	const all = Object.assign({}, visionContext.workspaceState.get("kaijuVision.macroInputsByDocument", {}));
	const valid = {};
	for (const [macro, value] of Object.entries(inputs)) {
		if (Number.isFinite(Number(value))) valid[normalizeMacro(macro)] = { value: Number(value), override: overrideProgramInitialValues };
	}
	all[getVisionDocumentKey(editor.document)] = valid;
	await visionContext.workspaceState.update("kaijuVision.macroInputsByDocument", all);
	await saveDocumentVisionSettings(editor.document, Object.assign({}, rawOptions, { overrideProgramInitialValues }));
	const options = makeVisionOptions(editor.document, Object.assign({}, rawOptions, { overrideProgramInitialValues }));
	visionState = { documentUriText: editor.document.uri.toString(), mode: visionState.mode, options };
	await renderVisionPanel(editor, visionState.mode, options);
}

async function resetMacroInputsFromWebview(rawOptions) {
	const editor = getVisionSourceEditor();
	if (!editor || editor.document.languageId !== "gcode" || !visionContext || !visionContext.workspaceState) return;
	const all = Object.assign({}, visionContext.workspaceState.get("kaijuVision.macroInputsByDocument", {}));
	delete all[getVisionDocumentKey(editor.document)];
	await visionContext.workspaceState.update("kaijuVision.macroInputsByDocument", all);
	const settings = Object.assign({}, rawOptions, { overrideProgramInitialValues: false });
	await saveDocumentVisionSettings(editor.document, settings);
	const options = makeVisionOptions(editor.document, settings);
	visionState = { documentUriText: editor.document.uri.toString(), mode: visionState.mode, options };
	await renderVisionPanel(editor, visionState.mode, options);
}

async function compactVisionPanelEditorGroup(options) {
	const compactPanelWidth = options.compactPanelWidth;

	try {
		const layout = await vscode.commands.executeCommand("vscode.getEditorLayout");

		if (!isSimpleSideBySideLayout(layout)) {
			return;
		}

		await vscode.commands.executeCommand("vscode.setEditorLayout", {
			orientation: 0,
			groups: [
				{ size: 1 - compactPanelWidth },
				{ size: compactPanelWidth }
			]
		});
	} catch {
		// Editor layout commands are best-effort; Vision still works without resizing.
	}
}

function isSimpleSideBySideLayout(layout) {
	return layout
		&& layout.orientation === 0
		&& Array.isArray(layout.groups)
		&& layout.groups.length === 2
		&& layout.groups.every(group => !Array.isArray(group.groups));
}

const VISION_STRINGS = Object.freeze([
	"No tool",
	"Program units between grid lines. Set Size in the View panel; it is widened when the lines would be too dense.",
	"Grid planes",
	"Middle-drag rotates. Drag or Ctrl+middle-drag pans; Shift+middle-drag zooms. Click a dot to view from that corner.",
	"Alias",
	"Motion data",
	"As written",
	"Node line",
	"Source program",
	"Trace output",
	"Live",
	"Plane",
	"Unrolled cylinder",
	"View",
	"Dual View",
	"Shared axis",
	"X horizontal",
	"X vertical",
	"Y horizontal",
	"Y vertical",
	"Z horizontal",
	"Z vertical",
	"Offsets",
	"Macro",
	"Show only the lines selected in the editor, or the N block its caret is in",
	"Isolate",
	"Fit View",
	"Motion table",
	"Play program",
	"Program playback",
	"Play or pause (Space)",
	"Play",
	"Pause",
	"Speed. Real time uses Chronoblade's times; a move or event without a known time takes one step.",
	"Playback speed",
	"Steps",
	"Previous event",
	"Next event",
	"Playback position",
	"Show macro values",
	"Macros",
	"Use arrows, Page Up/Down, Home/End, Space, or mouse wheel to navigate playback.",
	"Playback macro values",
	"Macro values",
	"Macro sort order",
	"Number",
	"Recently updated",
	"Close macro values",
	"Value",
	"Show all moves again",
	"Open Motion table to see which offset writes were skipped.",
	"Work-offset warning",
	"⚠ TRACE WARNING",
	"⚠ LIVE WARNING",
	"3D viewpoint",
	"Plane grids",
	"Show the X-Y plane grid",
	"Show the X-Z plane grid",
	"Show the Y-Z plane grid",
	"Grid plane position",
	"Box: grids on the far faces around the toolpath. A work coordinate system: grids through its zero.",
	"Box",
	"No resolved macro values yet.",
	"Exit playback",
	"No drawable moves found for the selected plane.",
	"No WCS",
	"Tool change",
	" (Lathe mode; retained)",
	" (Lathe mode)",
	"Program edited",
	"Lines and moves aren't linked, because this report shows the program before your edits. Turn on Live, or run KAIJU Vision again.",
	"Program end",
	"M00 / M01 stop",
	"Current G00 rapid",
	"Current G01/G02/G03 cut",
	"Spindle speed change",
	"Current macro maths",
	"Current M command",
	"Compensation on",
	"Compensation off",
	"▼ Enter subprogram",
	"▲ Leave subprogram",
	"Recognised, not simulated",
	"Current flow / modal",
	"Preview — not applied",
	"Using program overrides",
	"Using machine defaults",
	"Use this coordinate frame as the display reference",
	"C offset in degrees",
	"Vision draws the first move from this assumed physical tool position. The coordinates are expressed in the selected frame.",
	"Assumed start",
	"Frame",
	"Ref.",
	"Show axes",
	"C (degrees)",
	"Note",
	"Apply",
	"Reset to machine defaults",
	"Labels",
	"WCS numbers",
	"Endpoints",
	"Zero lines",
	"Legend",
	"Grid",
	"Program units between grid lines.",
	"Size",
	"Tools",
	"Reset to defaults",
	"Values replace header macro initialisations before the first executable G/M block. With override off, only macros without an initial value are shown.",
	"Override program initial values",
	"No macro variables in this program.",
	"None",
	"No motion rows found.",
	"Line",
	"Move",
	"Start",
	"Distance",
	"Notes",
	"Color by",
	"Starting values",
	"Motion data: the path as the program runs, or each line read once as written",
	"Node line: show the source program's lines, or the Trace output's",
	"Refresh this report as the program changes",
	"Show two views that move together",
	"Shared axis: the one both views show",
	"Show only the lines selected in the editor, or the N block its caret is in. Ctrl+click moves to select several.",
	"Click the ends of two moves for the distance between them. Esc clears.",
	"Measure",
	"Zoom",
	"Fit",
	"Fit View: show the whole path",
	"Zoom out",
	"Zoom in",
	"Program units between grid lines",
	"Grid size",
	"Click to show or hide. Double-click for only this one.",
	"Show or hide them all",
	"Click the end of a move.",
	"Vision WebGL shader failed to compile.",
	"Vision WebGL program failed to link.",
	"Moves of the line the editor's caret is on.",
	"Moves of the lines selected in the editor.",
	" Ctrl+click a move to add it or take it out. Click empty space or press Esc to clear.",
	"C-axis engagement",
	"C-axis cancellation",
	"Chronoblade time",
	", below",
	", above",
	"Around",
	sentence("View from {0} {1}{2}", "signedAxis(plane.across, corner[0] === \"p\" ? 1 : -1)", "signedAxis(plane.away, corner[1] === \"p\" ? 1 : -1)", "(below ? \", below\" : \", above\")"),
	sentence("No moves on {0} in this report.", "lines.name"),
	sentence("The Tools or WCS list hides {0}.", "lines.name"),
	sentence("Only {0} ×", "lineFilter.name"),
	sentence("Event {0} / {1}", "(playback.cursor + 1)", "playback.entries.length"),
	sentence(". {0} moves or events have no known time; each plays as one step.", "steps.untimed"),
	sentence("The editor's line runs {0} times. The chosen occurrence is bright and the others faint. Click another move, or choose an occurrence in a Sense tooltip or Macro Hunter.", "link.runs"),
	sentence("Merged node · {0} entries · scroll to browse · click an entry for its line, or the node to release", "items.length"),
	sentence("From {0}. Click the end of another move.", "svgEscape(from.line)")
]);

// Meta's words on a row, in the display language: the page only shows them.
function localizeVisionRow(row) {
	if (!row.warnings?.length && !row.machiningMode) return row;
	const localized = { ...row };
	if (row.warnings?.length) localized.warnings = row.warnings.map(text => localizeMetaText(text, vscode.l10n.bundle));
	if (row.machiningMode) localized.machiningMode = localizeMetaText(row.machiningMode, vscode.l10n.bundle);
	return localized;
}

function renderVisionHtml(document, mode, options, result) {
	const nonce = makeWebviewNonce();
	const coordinateFrameLabels = getVisionCoordinateFrameLabels(options);
	const coordinateFrameNumbers = { G53: "M" };
	for (let number = 1; number <= 6; number++) {
		const operation = G_CODE_OPERATIONS[`WORK_COORDINATE_${number}`];
		coordinateFrameNumbers[G_CODE_OPERATION_DEFINITIONS[operation].coordinateSystem] = String(number);
	}
	const rangeText = result.range.startLine === 0 && result.range.endLine === document.lineCount - 1
		? vscode.l10n.t("Whole program")
		: vscode.l10n.t("Lines {0}-{1}", result.range.startLine + 1, result.range.endLine + 1);
	const summary = summarizeVisionRows(result.rows);
	const workOffsetRows = result.rows.filter(row => row.markerKind === "workOffset");
	const hasWorkOffsetWarnings = workOffsetRows.some(row => row.warnings?.length);
	const rapidMotionLabel = result.motionDisplayWords && result.motionDisplayWords.rapid || vscode.l10n.t("Rapid");
	const cuttingMotionLabel = result.motionDisplayWords && result.motionDisplayWords.cutting.length
		? result.motionDisplayWords.cutting.join("/")
		: "Cutting";
	const calledLines = getCalledLines(result.sourceTrace);
	const macroVariables = getVisionMacroVariables(document, calledLines);
	const programAxes = getVisionProgramAxes(document, calledLines);
	const hasCylinderMoves = result.rows.some(row => (row.points || []).some(point => Number.isFinite(point.s)));
	if (options.plane === UNROLLED_VISION_PLANE && !hasCylinderMoves) options = { ...options, plane: getVisionOptions(document).plane };
	const savedMacroInputs = visionContext && visionContext.workspaceState
		? Object.assign({}, visionContext.workspaceState.get("kaijuVision.macroInputsByDocument", {})[getVisionDocumentKey(document)] || {})
		: {};
	const payload = {
		coordinateFrameNumbers,
		coordinateFrameLabels,
		workFrameDisplayOffsets: Object.fromEntries(VISION_COORDINATE_FRAME_CODES.map(code => [code, getWorkFrameDisplayOffset(code, options)])),
		workFrameOrigins: result.workFrameOrigins || {},
		units: result.programUnits === "inch" ? "in" : result.programUnits || "",
		rows: vscode.l10n.bundle ? result.rows.map(localizeVisionRow) : result.rows,
		positionEvents: result.positionEvents || [],
		options,
		lineFilter: result.lineFilter,
		reportKey: result.reportKey,
		reportRun: result.reportRun,
		rangeText,
		sourceName: document.fileName || document.uri.toString(),
		summary,
		macroVariables,
		programAxes,
		playback: result.executionTrace && Array.isArray(result.executionTrace.executionEntries)
			? {
				entries: result.executionTrace.executionEntries.map(makePlaybackEntry),
				initialMacroValues: result.executionTrace.initialMacroValues || {},
				steps: result.playbackSteps || [],
				autoStart: options.playbackAutoStart === true
			}
			: undefined
	};

	const html = `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
	<style>
		:root {
			--rapid: ${RAPID_COLOR};
			--cut: ${CUT_COLOR};
			--axis-x: ${AXIS_COLORS.x};
			--axis-y: ${AXIS_COLORS.y};
			--axis-z: ${AXIS_COLORS.z};
			--vision-overlay-background: var(--vscode-kaijuNC-tooltip-background, var(--vscode-editorHoverWidget-background, #0a0a0a));
			--vision-row-height: 26px;
		}

		body {
			font-family: var(--vscode-font-family);
			color: var(--vscode-foreground);
			background: var(--vscode-editor-background);
			margin: 0;
			padding: 6px 16px 16px;
			box-sizing: border-box;
			height: 100vh;
			overflow: hidden;
			display: flex;
			flex-direction: column;
		}

		body.playback-macros-open { padding-right: 414px; }

		.empty,
		.note {
			color: var(--vscode-descriptionForeground);
			font-size: 12px;
		}

		.controls {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 6px;
			margin: 0 0 4px;
		}

		label {
			display: grid;
			gap: 4px;
			font-size: 12px;
			color: var(--vscode-descriptionForeground);
		}

		select {
			box-sizing: border-box;
			min-width: 110px;
			color: var(--vscode-dropdown-foreground);
			background: var(--vscode-dropdown-background);
			border: 1px solid var(--vscode-dropdown-border, var(--vscode-panel-border));
			padding: 5px 6px;
		}

		.checkbox {
			display: flex;
			align-items: center;
			gap: 6px;
			min-height: 28px;
		}

		button {
			color: var(--vscode-button-foreground);
			background: var(--vscode-button-background);
			border: 0;
			border-radius: 4px;
			padding: 6px 10px;
			cursor: pointer;
		}

		button:hover {
			background: var(--vscode-button-hoverBackground);
		}

		/* A list shows its choice; its name is kept for screen readers. */
		.controls label:not(.checkbox) { gap: 0; font-size: 0; }
		.controls select {
			min-width: 0;
			padding: 3px 4px;
			border-color: var(--vscode-panel-border);
			border-radius: 4px;
			color: var(--vscode-foreground);
			background: transparent;
			font-size: 12px;
		}
		.controls option { color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); }
		.controls button {
			padding: 3px 7px;
			border: 1px solid var(--vscode-contrastBorder, transparent);
			color: var(--vscode-foreground);
			background: transparent;
			font-size: 12px;
		}
		.controls button:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, .2)); }
		.controls button[aria-pressed="true"],
		.controls button[aria-expanded="true"] {
			border-color: var(--vscode-contrastActiveBorder, transparent);
			color: var(--vscode-list-activeSelectionForeground, #fff);
			background: var(--vscode-list-activeSelectionBackground, #04395e);
		}
		.controls button:focus-visible, .controls select:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 0; }
		.controls button:disabled, .controls select:disabled { opacity: .45; cursor: default; }

		.zoom-group {
			display: inline-flex;
			align-items: center;
			margin-left: 6px;
			border: 1px solid var(--vscode-panel-border);
			border-radius: 4px;
		}
		.zoom-group .zoom-readout { min-width: 42px; font-size: 12px; text-align: center; }

		.controls .playback-button {
			height: 26px;
			color: var(--vscode-button-foreground);
			background: var(--vscode-button-background);
			font-size: 15px;
		}
		.controls .playback-button:hover { background: var(--vscode-button-hoverBackground); }

		.playback-button {
			display: inline-grid;
			place-items: center;
			margin-left: auto;
			min-width: 32px;
			height: 28px;
			padding: 0 9px;
			font-size: 15px;
			line-height: 1;
			font-family: var(--vscode-font-family);
		}

		.controls .playback-button.stop {
			background: var(--vscode-inputValidation-errorBackground, #a1260d);
			color: var(--vscode-inputValidation-errorForeground, #ffffff);
		}

		.controls .playback-button.stop:hover {
			background: var(--vscode-inputValidation-errorBorder, #f14c4c);
		}

		.playback-button:focus-visible {
			outline: 1px solid var(--vscode-focusBorder);
			outline-offset: 2px;
		}

		.playback-panel {
			display: none;
			flex: 0 0 auto;
			gap: 8px;
			margin: 0 0 10px;
			padding: 8px 10px;
			border: 1px solid var(--vscode-panel-border);
			border-radius: 4px;
			background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
		}

		.playback-panel.open { display: grid; grid-template-columns: minmax(0, 1fr); }
		.playback-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
		.playback-actions button { min-width: 30px; padding: 5px 8px; }
		.playback-actions .playback-play { min-width: 58px; }
		.playback-actions select { width: auto; min-width: 0; flex: 0 0 auto; }
		.playback-track { flex: 1 1 100px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 3px; min-width: 100px; }
		.playback-scrubber { width: 100%; min-width: 0; margin: 0; }
		/* As wide as the scrubber's own travel, which stops half a thumb from each end. */
		.playback-tools { display: flex; gap: 1px; height: 15px; margin: 0 7px; }
		.playback-tools[hidden] { display: none; }
		/* A name that doesn't fit wraps out of sight. */
		.playback-actions .playback-tools button {
			display: flex;
			flex: 1 1 0;
			flex-wrap: wrap;
			justify-content: center;
			min-width: 2px;
			height: 100%;
			padding: 0;
			overflow: hidden;
			border-radius: 0;
			color: #000;
			background: var(--tool-color);
			opacity: .45;
			font: 600 10px/15px var(--vscode-font-family);
		}
		.playback-tools button::before { content: ""; height: 100%; }
		.playback-actions .playback-tools button:hover { opacity: .8; }
		.playback-actions .playback-tools button[aria-current="true"] { opacity: 1; }
		.playback-position { color: var(--vscode-descriptionForeground); font-size: 12px; white-space: nowrap; }
		.playback-code { cursor: pointer; outline: none; }
		.playback-code:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 3px; }
		.playback-line { color: var(--vscode-descriptionForeground); font-size: 12px; }
		.playback-context { display: grid; gap: 1px; font: 12px/1.45 var(--vscode-editor-font-family, monospace); }
		.playback-context-line { display: grid; grid-template-columns: 6ch minmax(50%, 1fr) minmax(0, auto); gap: 8px; padding: 1px 5px; border-left: 4px solid var(--tool-color, transparent); border-radius: 2px; color: var(--vscode-descriptionForeground); }
		.playback-context-line > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.playback-context-line.current { color: var(--vscode-editor-foreground); background: var(--vscode-list-activeSelectionBackground); }
		.playback-macro-panel { display: none; position: fixed; z-index: 8; top: 8px; right: 8px; bottom: 16px; box-sizing: border-box; width: 390px; overflow: auto; padding: 8px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-editorWidget-background, var(--vscode-editor-background)); }
		.playback-macro-panel.open { display: block; animation: playback-macro-slide-in .12s ease-out; }
		.playback-macro-header { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 12px; }
		.playback-macro-header strong { margin-right: auto; }
		.playback-macro-header select { min-width: 0; padding: 3px 5px; font-size: 11px; }
		.playback-macro-close { min-width: 24px; padding: 3px 7px; }
		.playback-macro-panel table { width: 100%; font-size: 11px; }
		.playback-macro-panel th { position: static; }
		.playback-macro-panel td, .playback-macro-panel th { padding: 2px 5px; white-space: nowrap; }
		/* An alias gives way to the value. */
		.playback-macro-panel td:nth-child(2):not(.note) { width: 100%; max-width: 0; overflow: hidden; text-overflow: ellipsis; }
		.playback-macro-panel th:last-child, .playback-macro-panel td:last-child { width: 14ch; min-width: 14ch; text-align: right; }
		@keyframes playback-macro-slide-in { from { transform: translateX(12px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
		@media (max-width: 700px) { body.playback-macros-open { padding-right: 294px; } .playback-macro-panel { width: 278px; } }
		/* No room beside the drawing: under the code lines. */
		@media (max-width: 560px) { body.playback-macros-open { padding-right: 16px; } .playback-macro-panel { position: static; width: auto; max-height: 25vh; } }
		tr[data-playback-index] { cursor: pointer; }

		/* One of the View, Offsets and Macro panels is open at a time. */
		.control-panel {
			display: none;
			flex: 0 0 auto;
			flex-wrap: wrap;
			gap: 6px 18px;
			align-items: center;
			box-sizing: border-box;
			max-height: 45vh;
			overflow: auto;
			margin: 0 0 6px;
			padding: 6px 0;
			border: solid var(--vscode-panel-border);
			border-width: 1px 0;
			font-size: 12px;
		}
		.control-panel.open { display: flex; }
		.control-panel button { padding: 3px 9px; font-size: 12px; }
		.control-panel label { display: inline-flex; align-items: center; gap: 5px; }
		.control-panel input:not([type="checkbox"], [type="radio"]), .control-panel select {
			box-sizing: border-box;
			width: 9ch;
			min-width: 0;
			height: 22px;
			padding: 0 5px;
			border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
			border-radius: 3px;
			color: var(--vscode-input-foreground);
			background: var(--vscode-input-background);
			font: inherit;
		}
		.control-panel select { width: auto; }
		.control-panel input:disabled { opacity: .55; }

		.panel-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
		.visibility-group-title { margin: 0 4px 0 0; color: var(--vscode-descriptionForeground); }

		/* A switch: its checkbox is unseen, and its text shows the state. */
		.control-panel .chip { position: relative; }
		.chip input[type="checkbox"] { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
		.chip span {
			display: flex;
			align-items: center;
			gap: 5px;
			height: 20px;
			padding: 0 7px;
			border: 1px solid var(--vscode-panel-border);
			border-radius: 4px;
			color: var(--vscode-descriptionForeground);
			white-space: nowrap;
		}
		.chip:hover span { background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, .2)); }
		.chip input:checked + span {
			border-color: var(--vscode-contrastActiveBorder, transparent);
			color: var(--vscode-list-activeSelectionForeground, #fff);
			background: var(--vscode-list-activeSelectionBackground, #04395e);
		}
		.chip input:focus-visible + span { outline: 1px solid var(--vscode-focusBorder); }
		/* Tools and work frames are usually all shown, so the hidden ones stand out. */
		.chip.shown-item span { padding: 0 5px; border-color: transparent; text-decoration: line-through; opacity: .6; }
		.chip.shown-item span::before { content: ""; width: 7px; height: 7px; border: 1px solid var(--tool-color, currentColor); border-radius: 2px; }
		.chip.shown-item input:checked + span { color: var(--vscode-foreground); background: transparent; text-decoration: none; opacity: 1; }
		.chip.shown-item input:checked + span::before { background: var(--tool-color, currentColor); }
		.chip.shown-item:hover input + span { background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, .2)); }
		.control-panel .panel-link { padding: 2px 6px; color: var(--vscode-textLink-foreground, #3794ff); background: transparent; }
		.control-panel .panel-link:hover { text-decoration: underline; }

		.offset-panel { align-items: flex-start; }
		.offset-panel p { margin: 0; color: var(--vscode-descriptionForeground); }
		.offset-panel table { width: auto; }
		.offset-panel th { position: static; padding-right: 6px; }
		.offset-panel th, .offset-panel td { height: 24px; border: 0; padding: 0 6px 0 0; line-height: 24px; vertical-align: middle; }
		.offset-panel td [type="checkbox"], .offset-panel td [type="radio"] { display: block; margin: 0 auto; }
		.offset-panel input[data-offset-note] { width: 16ch; }
		.offset-side { display: grid; gap: 6px; padding-top: 4px; }

		.macro-fields { flex: 1 1 100%; display: grid; grid-template-columns: repeat(auto-fill, 180px); gap: 4px 18px; }
		.macro-fields label { display: flex; gap: 6px; }
		.macro-fields label[hidden] { display: none; }
		.macro-fields label > span { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.control-panel .macro-fields input { flex: 0 0 auto; width: 11ch; }

		.filter-readout { padding: 0 6px; font-size: 12px; line-height: 18px; color: var(--vscode-editorWarning-foreground); background: transparent; border: 1px solid currentColor; }
		.filter-readout:hover { background: var(--vscode-toolbar-hoverBackground, transparent); }
		.filter-readout[hidden] { display: none; }

		.summary {
			flex: 0 0 auto;
			display: flex;
			flex-wrap: wrap;
			gap: 14px;
			margin: 0 0 6px;
			font-size: 12px;
		}

		.legend {
			display: flex;
			gap: 10px;
			align-items: center;
		}

		.zoom-readout {
			color: var(--vscode-descriptionForeground);
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		.trace-warning {
			color: var(--vscode-editorWarning-foreground);
			cursor: help;
			font-weight: 600;
		}

		.swatch {
			display: inline-block;
			width: 18px;
			height: 3px;
			vertical-align: middle;
			margin-right: 4px;
		}

		.viewer {
			width: 100%;
			height: 100%;
			background: transparent;
			overflow: hidden;
			position: relative;
			cursor: default;
			user-select: none;
			touch-action: none;
		}

		.viewer-slot {
			flex: 1 1 auto;
			min-height: 0;
			position: relative;
			overflow: hidden;
		}

		.viewer-grid {
			width: 100%;
			height: 100%;
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}

		.viewer-slot.dual-view .viewer-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 1px;
			background: var(--vscode-panel-border, #3c3c3c);
		}

		.secondary-viewer[hidden],
		.plane-control[hidden],
		.shared-axis-control[hidden] { display: none !important; }

		.viewer-slot.dual-view .viewer {
			background: var(--vscode-editor-background);
		}

		.viewer-slot.measuring .viewer { cursor: crosshair; }

		.viewer-slot .viewer.dragging {
			cursor: move;
		}

		.viewer canvas,
		.viewer svg {
			display: block;
			width: 100%;
			height: 100%;
		}

		.viewer canvas,
		.viewer svg {
			position: absolute;
			inset: 0;
		}

		.viewer canvas {
			pointer-events: none;
		}

		.viewer svg.vision-iso-grid, .viewer svg.vision-marks { pointer-events: none; }
		.vision-marks { --mark: var(--vscode-foreground, #d4d4d4); --mark-under: var(--vscode-editor-background, #1e1e1e); }
		.vision-marks polyline { fill: none; stroke: var(--mark); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
		.vision-marks .under { stroke: var(--mark-under); stroke-width: 8; stroke-opacity: .75; }
		.vision-marks circle { fill: none; stroke: var(--mark); stroke-width: 2; }
		.vision-marks circle.near { stroke-dasharray: 3 2.5; }
		.vision-marks .tool-axis, .playback-tool-axis { stroke: #ffa24c; stroke-width: 4; }
		.vision-marks .tape { stroke-width: 1.5; stroke-dasharray: 5 4; stroke-linecap: butt; }
		.vision-iso-grid path { fill: none; stroke: var(--vscode-foreground, #d4d4d4); stroke-width: 1; vector-effect: non-scaling-stroke; }
		.vision-iso-grid .iso-plane { stroke-opacity: .34; fill: var(--vscode-foreground, #d4d4d4); fill-opacity: .025; }
		.vision-iso-grid .iso-lines { stroke-opacity: .13; }

		.iso-control {
			position: absolute;
			top: 10px;
			right: 10px;
			z-index: 8;
			box-sizing: border-box;
			width: 148px;
			max-height: calc(100% - 20px);
			overflow-y: auto;
			padding: 8px;
			display: flex;
			flex-direction: column;
			gap: 6px;
			border: 1px solid var(--vscode-panel-border, #3c3c3c);
			border-radius: 6px;
			background: var(--vision-overlay-background);
			color: var(--vscode-editorHoverWidget-foreground, #d4d4d4);
			box-shadow: 0 2px 8px rgba(0, 0, 0, .3);
			font: 11px var(--vscode-font-family, sans-serif);
		}
		.iso-control > * { flex-shrink: 0; }
		.iso-control[hidden] { display: none !important; }
		.iso-cube { position: relative; width: 128px; height: 114px; margin: 0 auto; }
		.iso-cube-lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
		.iso-cube-lines polygon { fill: none; stroke: var(--vscode-descriptionForeground, #9ca3af); stroke-opacity: .55; stroke-width: 1; }
		.iso-cube-lines .iso-axis { stroke-width: 2; stroke-linecap: round; }
		.iso-cube-lines text { font: 600 10px Consolas, monospace; text-anchor: middle; }
		.iso-control .iso-corner {
			position: absolute;
			width: 20px;
			height: 20px;
			min-width: 0;
			padding: 0;
			transform: translate(-50%, -50%);
			border: 0;
			border-radius: 50%;
			background: transparent;
			cursor: pointer;
		}
		.iso-corner::before {
			content: "";
			position: absolute;
			inset: 5px;
			box-sizing: border-box;
			border: 1.5px solid var(--vscode-descriptionForeground, #9ca3af);
			border-radius: 50%;
			background: var(--vision-overlay-background);
			transition: inset .1s;
		}
		.iso-corner:hover::before { inset: 3px; border-color: var(--vscode-focusBorder, #007fd4); }
		.iso-corner[aria-pressed="true"]::before {
			inset: 3px;
			border-color: var(--vscode-button-background, #0e639c);
			background: var(--vscode-button-background, #0e639c);
			box-shadow: 0 0 0 2px var(--vision-overlay-background), 0 0 0 3px var(--vscode-button-background, #0e639c);
		}
		.iso-corner:focus-visible { outline: 1px solid var(--vscode-focusBorder, #007fd4); }
		.iso-section { display: flex; flex-direction: column; gap: 5px; padding-top: 7px; border-top: 1px solid var(--vscode-panel-border, #3c3c3c); }
		.iso-heading { display: flex; justify-content: space-between; color: var(--vscode-descriptionForeground, #9ca3af); }
		.iso-hint { color: var(--vscode-descriptionForeground, #9ca3af); line-height: 1.35; }
		.iso-grid-toggles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
		.iso-control .iso-chip { position: relative; display: block; margin: 0; cursor: pointer; }
		.iso-chip input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
		.iso-chip span {
			display: block;
			padding: 3px 0;
			border: 1px solid var(--vscode-panel-border, #3c3c3c);
			border-radius: 4px;
			color: var(--vscode-descriptionForeground, #9ca3af);
			text-align: center;
			white-space: nowrap;
		}
		.iso-chip:hover span { border-color: var(--vscode-focusBorder, #007fd4); }
		.iso-chip input:checked + span {
			border-color: var(--vscode-button-background, #0e639c);
			background: var(--vscode-button-background, #0e639c);
			color: var(--vscode-button-foreground, #fff);
		}
		.iso-chip input:focus-visible + span { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: 1px; }
		.iso-control select { box-sizing: border-box; width: 100%; min-width: 0; height: 24px; margin: 0; padding: 0 4px; border-radius: 4px; font: inherit; }

		.vision-tooltip {
			position: absolute;
			display: none;
			z-index: 10;
			max-width: min(520px, 78vw);
			padding: 8px 10px;
			border: 1px solid var(--vscode-panel-border,#3c3c3c);
			background: var(--vision-overlay-background);
			color: var(--vscode-editorHoverWidget-foreground,#d4d4d4);
			box-shadow: 0 4px 12px rgba(0,0,0,0.35);
			font-family: Consolas, monospace;
			font-size: 12px;
			line-height: 1.35;
			pointer-events: none;
		}

		.vision-tooltip.pinned {
			max-height: min(55vh, 390px);
			min-width: min(260px, 62vw);
			pointer-events: auto;
			overflow: hidden;
		}

		.pinned-tooltip-title {
			color: var(--vscode-descriptionForeground, #9ca3af);
			font: 600 11px var(--vscode-font-family, sans-serif);
			letter-spacing: .03em;
			margin: 0 0 6px;
		}

		.pinned-tooltip-list {
			max-height: min(45vh, 320px);
			overflow-y: auto;
			padding-right: 6px;
		}

		.pinned-tooltip-entry { cursor: pointer; }
		.pinned-tooltip-entry:hover { background: var(--vscode-list-hoverBackground, rgba(128, 128, 128, .2)); }

		.vision-marker-legend {
			position: absolute;
			display: none;
			right: 10px;
			bottom: 10px;
			z-index: 9;
			min-width: 170px;
			padding: 8px 10px;
			border: 1px solid var(--vscode-panel-border,#3c3c3c);
			background: var(--vision-overlay-background);
			color: var(--vscode-editorHoverWidget-foreground,#d4d4d4);
			box-shadow: 0 4px 12px rgba(0,0,0,0.35);
			font-size: 12px;
			line-height: 1.4;
			pointer-events: none;
		}

		.playback-position-readout {
			position: absolute;
			display: none;
			left: 10px;
			bottom: 10px;
			z-index: 9;
			gap: 10px;
			align-items: center;
			padding: 6px 8px;
			border: 1px solid var(--vscode-panel-border, #3c3c3c);
			border-radius: 3px;
			background: var(--vision-overlay-background);
			color: var(--vscode-editorHoverWidget-foreground, #d4d4d4);
			font: 12px var(--vscode-editor-font-family, monospace);
			font-variant-numeric: tabular-nums;
			pointer-events: none;
		}

		.measure-readout {
			position: absolute;
			left: 50%;
			bottom: 14px;
			z-index: 9;
			box-sizing: border-box;
			max-width: calc(100% - 20px);
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 2px 12px;
			padding: 7px 10px;
			transform: translateX(-50%);
			border: 1px solid var(--vscode-panel-border, #3c3c3c);
			border-radius: 4px;
			background: var(--vision-overlay-background);
			color: var(--vscode-editorHoverWidget-foreground, #d4d4d4);
			box-shadow: 0 4px 12px rgba(0, 0, 0, .35);
			font: 12px/1.5 var(--vscode-editor-font-family, monospace);
			pointer-events: none;
		}
		.measure-readout[hidden] { display: none; }
		.measure-readout strong { font-size: 15px; }
		.measure-readout span { white-space: nowrap; }
		.measure-readout .lines { color: var(--vscode-descriptionForeground, #9ca3af); }

		.depth-key {
			position: absolute;
			top: 50%;
			right: 12px;
			z-index: 7;
			display: flex;
			flex-direction: column;
			align-items: flex-end;
			gap: 4px;
			transform: translateY(-50%);
			color: var(--vscode-foreground, #d4d4d4);
			font: 11px var(--vscode-editor-font-family, monospace);
			pointer-events: none;
		}
		.depth-key[hidden] { display: none; }
		.depth-key.beside-iso { right: 172px; }
		.depth-key div { width: 9px; height: min(150px, 30vh); border-radius: 2px; }

		.move-line { color: var(--vscode-descriptionForeground, #9ca3af); }
		.move-line strong { color: var(--vscode-editorHoverWidget-foreground, #d4d4d4); }
		.move-facts { display: flex; gap: 12px; }
		.move-tool { display: inline-block; width: 8px; height: 8px; margin-right: 5px; border-radius: 2px; }

		.playback-position-readout.open { display: flex; }
		.playback-position-axis { white-space: nowrap; }

		.marker-legend-row {
			display: flex;
			align-items: center;
			gap: 7px;
			white-space: nowrap;
		}

		.marker-legend-row + .marker-legend-row {
			margin-top: 4px;
		}

		.marker-legend-swatch {
			width: 10px;
			height: 10px;
			border-radius: 50%;
			border: 1px solid var(--vscode-editor-background,#1e1e1e);
			flex: 0 0 auto;
		}

		.tooltip-items {
			display: flex;
			gap: 14px;
		}

		.tooltip-item {
			min-width: 74px;
		}

		.tooltip-row + .tooltip-row {
			margin-top: 6px;
			padding-top: 6px;
			border-top: 1px solid var(--vscode-panel-border,#3c3c3c);
		}

		.tooltip-line {
			white-space: nowrap;
		}

		.axis-x { color: ${AXIS_COLORS.x}; }
		.axis-y { color: ${AXIS_COLORS.y}; }
		.axis-z { color: ${AXIS_COLORS.z}; }
		.axis-c { color: #C678DD; }
		.table-wrap {
			display: none;
			flex: 0 0 calc(var(--vision-row-height) * 9);
			overflow: auto;
			max-height: calc(var(--vision-row-height) * 9);
			border-top: 1px solid var(--vscode-panel-border);
			margin-top: 10px;
			position: relative;
		}
		.table-wrap.open { display: block; }

		table {
			width: 100%;
			border-collapse: collapse;
			font-size: 12px;
		}

		th {
			position: sticky;
			top: 0;
			background: var(--vscode-editor-background);
			color: var(--vscode-descriptionForeground);
			text-align: left;
			font-size: 11px;
			text-transform: uppercase;
			z-index: 1;
		}

		th,
		td {
			border-bottom: 1px solid var(--vscode-panel-border);
			height: var(--vision-row-height);
			line-height: var(--vision-row-height);
			padding: 0 10px 0 0;
			vertical-align: top;
			white-space: nowrap;
		}

		td.notes {
			white-space: normal;
			min-width: 18ch;
		}

		th.tool-marker-header,
		td.tool-marker-cell {
			width: 4px;
			min-width: 4px;
			max-width: 4px;
			padding: 0;
		}

		th.tool-marker-gap,
		td.tool-marker-gap {
			width: 6px;
			min-width: 6px;
			max-width: 6px;
			padding: 0;
		}

		tr.label-row td {
			background: var(--vscode-editor-inactiveSelectionBackground);
			color: var(--vscode-descriptionForeground);
			font-weight: 600;
		}

		tr.table-spacer td {
			border-bottom: 0;
			height: 0;
			line-height: 0;
			padding: 0;
		}

		code {
			font-family: var(--vscode-editor-font-family);
			background: var(--vscode-textCodeBlock-background);
			padding: 1px 4px;
			border-radius: 3px;
		}
	</style>
</head>
<body>
	<section class="controls">
		<label>Motion data
			<select id="analysisMode" title="Motion data: the path as the program runs, or each line read once as written">
				<option value="trace"${options.analysisMode === "trace" ? " selected" : ""}>Trace</option>
				<option value="asWritten"${options.analysisMode === "asWritten" ? " selected" : ""}>As written</option>
			</select>
		</label>
		<label>Node line
			<select id="lineData" title="Node line: show the source program's lines, or the Trace output's"${options.analysisMode === "asWritten" ? " disabled" : ""}>
				<option value="source"${options.analysisMode !== "trace" || !options.showTraceLine ? " selected" : ""}>Source program</option>
				<option value="trace"${options.analysisMode === "trace" && options.showTraceLine ? " selected" : ""}>Trace output</option>
			</select>
		</label>
		<label class="checkbox" title="Refresh this report as the program changes"><input type="checkbox" id="live"${options.live ? " checked" : ""}> Live</label>
		<label id="planeControl" class="plane-control">Plane
			<select id="plane" title="Plane">
				<option value="xy"${options.plane === "xy" ? " selected" : ""}>X-Y</option>
				<option value="yx"${options.plane === "yx" ? " selected" : ""}>Y-X</option>
				<option value="xz"${options.plane === "xz" ? " selected" : ""}>X-Z</option>
				<option value="zx"${options.plane === "zx" ? " selected" : ""}>Z-X</option>
				<option value="yz"${options.plane === "yz" ? " selected" : ""}>Y-Z</option>
				<option value="zy"${options.plane === "zy" ? " selected" : ""}>Z-Y</option>
				<option value="iso"${options.plane === "iso" ? " selected" : ""}>3D</option>
				${hasCylinderMoves ? `<option value="unrolled"${options.plane === UNROLLED_VISION_PLANE ? " selected" : ""}>Unrolled cylinder</option>` : ""}
			</select>
		</label>
		<button id="viewToggle">View</button>
		<button id="dualViewToggle" type="button" aria-pressed="false" title="Show two views that move together">Dual View</button>
		<label id="sharedAxisControl" class="shared-axis-control" hidden>Shared axis
			<select id="sharedAxis" title="Shared axis: the one both views show">
				<option value="xHorizontal">X horizontal</option>
				<option value="xVertical">X vertical</option>
				<option value="yHorizontal">Y horizontal</option>
				<option value="yVertical">Y vertical</option>
				<option value="zHorizontal">Z horizontal</option>
				<option value="zVertical">Z vertical</option>
			</select>
		</label>
		<button id="offsetsToggle">Offsets</button>
		<button id="macrosToggle">Macro</button>
		<button id="isolate" type="button" title="Show only the lines selected in the editor, or the N block its caret is in. Ctrl+click moves to select several.">Isolate</button>
		<button id="measureToggle" type="button" aria-pressed="false" title="Click the ends of two moves for the distance between them. Esc clears.">Measure</button>
		<span class="zoom-group" role="group" aria-label="Zoom">
			<button id="fit" type="button" title="Fit View: show the whole path">Fit</button>
			<button id="zoomOut" type="button" title="Zoom out" aria-label="Zoom out">&#8722;</button>
			<span id="zoomLabel" class="zoom-readout" title="Zoom">100%</span>
			<button id="zoomIn" type="button" title="Zoom in" aria-label="Zoom in">+</button>
		</span>
		${workOffsetRows.length ? '<button id="motionTableToggle" type="button" aria-expanded="false" aria-controls="visionTableWrap">Motion table</button>' : ""}
		<button id="playbackToggle" class="playback-button" type="button" title="Play program" aria-label="Play program">&#9654;</button>
	</section>

	<section id="playbackPanel" class="playback-panel" aria-label="Program playback">
		<div class="playback-actions">
			<button id="playbackPlay" class="playback-play" type="button" title="Play or pause (Space)">Play</button>
			<select id="playbackSpeed" title="Speed. Real time uses Chronoblade's times; a move or event without a known time takes one step." aria-label="Playback speed">
				<option value="0">Steps</option>
				<option value="0.5">&#189;&#215;</option>
				<option value="1" selected>1&#215;</option>
				<option value="2">2&#215;</option>
				<option value="5">5&#215;</option>
				<option value="10">10&#215;</option>
				<option value="30">30&#215;</option>
				<option value="100">100&#215;</option>
			</select>
			<button id="playbackBack" type="button" title="Previous event" aria-label="Previous event">&#9664;</button>
			<button id="playbackForward" type="button" title="Next event" aria-label="Next event">&#9654;</button>
			<div class="playback-track">
				<div id="playbackTools" class="playback-tools" hidden></div>
				<input id="playbackScrubber" class="playback-scrubber" type="range" min="1" value="1" aria-label="Playback position">
			</div>
			<span id="playbackTime" class="playback-position"></span>
			<span id="playbackPosition" class="playback-position"></span>
			<button id="playbackMacrosToggle" type="button" title="Show macro values" aria-expanded="false" aria-controls="playbackMacroPanel">Macros</button>
		</div>
		<div id="playbackCode" class="playback-code" tabindex="0" title="Use arrows, Page Up/Down, Home/End, Space, or mouse wheel to navigate playback.">
			<div id="playbackContext" class="playback-context"></div>
		</div>
		<aside id="playbackMacroPanel" class="playback-macro-panel" aria-label="Playback macro values"><div class="playback-macro-header"><strong>Macro values</strong><select id="playbackMacroSort" aria-label="Macro sort order"><option value="number">Number</option><option value="recent">Recently updated</option></select><button id="playbackMacroClose" class="playback-macro-close" type="button" title="Close macro values" aria-label="Close macro values">&#215;</button></div><table><thead><tr><th>Macro</th><th>Alias</th><th>Value</th></tr></thead><tbody id="playbackMacroValues"></tbody></table></aside>
	</section>

	${renderVisionViewPanel(options, result.rows, coordinateFrameLabels)}
	${renderVisionOffsetPanel(options.workOffsets, options.referenceFrame, options.initialPosition, options.offsetPanelOpen, coordinateFrameLabels, options.offsetsDirty ? vscode.l10n.t("Preview — not applied") : options.workOffsetsSource === "program" ? vscode.l10n.t("Using program overrides") : vscode.l10n.t("Using machine defaults"), options.workReferenceShift)}
	${renderVisionMacroPanel(macroVariables, savedMacroInputs, options.overrideProgramInitialValues)}
	<section class="summary">
		<span>${vscode.l10n.t("{0} move(s)", escapeHtml(summary.moveCount))}</span>
		<span>${vscode.l10n.t("{0} total distance", escapeHtml(formatNumber(summary.totalDistance, options.humanFormat)))}</span>
		${summary.unknownRows ? `<span>${vscode.l10n.t("{0} row(s) have incomplete path data", escapeHtml(summary.unknownRows))}</span>` : ""}
		<span class="legend"><span><span class="swatch" style="background: var(--rapid)"></span>${escapeHtml(rapidMotionLabel)}</span><span><span class="swatch" style="background: var(--cut)"></span>${escapeHtml(cuttingMotionLabel)}</span></span>
		<span id="linkReadout" class="zoom-readout" hidden></span>
		<button id="filterReadout" class="filter-readout" type="button" title="Show all moves again" hidden></button>
		<span id="filterProblem" class="note" role="status" hidden></span>
		${hasWorkOffsetWarnings ? '<span class="trace-warning" title="Open Motion table to see which offset writes were skipped.">Work-offset warning</span>' : ""}
		${result.traceWarning ? `<span class="trace-warning" title="${escapeAttribute(result.traceWarning)}">⚠ TRACE WARNING</span>` : ""}
		<span id="liveWarning" class="trace-warning" hidden></span>
	</section>

	<div id="viewerSlot" class="viewer-slot">
		<div id="viewerGrid" class="viewer-grid">
			<div id="viewer" class="viewer" data-view-key="primary"></div>
			<div id="secondaryViewer" class="viewer secondary-viewer" data-view-key="secondary" hidden></div>
		</div>
		<div id="isoControl" class="iso-control" hidden>
			<div class="iso-cube" role="group" aria-label="3D viewpoint">
				<svg class="iso-cube-lines" viewBox="0 0 128 114" aria-hidden="true">
					<polygon points="72,10 118,36 72,62 26,36" />
					<polygon points="56,52 102,78 56,104 10,78" />
					<line id="isoAxisAcross" class="iso-axis" x1="10" y1="78" x2="56" y2="104" />
					<line id="isoAxisAway" class="iso-axis" x1="10" y1="78" x2="56" y2="52" />
					<line id="isoAxisVertical" class="iso-axis" x1="10" y1="78" x2="26" y2="36" />
					<text id="isoAxisAcrossLabel" x="28" y="102"></text>
					<text id="isoAxisAwayLabel" x="26" y="60"></text>
					<text id="isoAxisVerticalLabel" x="9" y="54"></text>
				</svg>
				<button id="isoCorner_np" class="iso-corner" type="button" style="left:72px;top:10px"></button>
				<button id="isoCorner_pp" class="iso-corner" type="button" style="left:118px;top:36px"></button>
				<button id="isoCorner_pn" class="iso-corner" type="button" style="left:72px;top:62px"></button>
				<button id="isoCorner_nn" class="iso-corner" type="button" style="left:26px;top:36px"></button>
				<button id="isoCorner_np_below" class="iso-corner" type="button" style="left:56px;top:52px"></button>
				<button id="isoCorner_pp_below" class="iso-corner" type="button" style="left:102px;top:78px"></button>
				<button id="isoCorner_pn_below" class="iso-corner" type="button" style="left:56px;top:104px"></button>
				<button id="isoCorner_nn_below" class="iso-corner" type="button" style="left:10px;top:78px"></button>
			</div>
			<div class="iso-hint">Middle-drag rotates. Drag or Ctrl+middle-drag pans; Shift+middle-drag zooms. Click a dot to view from that corner.</div>
			<div class="iso-section">
				<div class="iso-heading"><span>Grid planes</span><span id="isoGridStep" title="Program units between grid lines. Set Size in the View panel; it is widened when the lines would be too dense."></span></div>
				<div class="iso-grid-toggles" role="group" aria-label="Plane grids">
					<label class="iso-chip" title="Show the X-Y plane grid"><input id="isoGrid_xy" type="checkbox"><span>XY</span></label>
					<label class="iso-chip" title="Show the X-Z plane grid"><input id="isoGrid_xz" type="checkbox"><span>XZ</span></label>
					<label class="iso-chip" title="Show the Y-Z plane grid"><input id="isoGrid_yz" type="checkbox"><span>YZ</span></label>
				</div>
				<select id="isoGridMode" aria-label="Grid plane position" title="Box: grids on the far faces around the toolpath. A work coordinate system: grids through its zero."><option value="box">Box</option></select>
			</div>
		</div>
		<div id="visionTooltip" class="vision-tooltip"></div>
		<div id="markerLegend" class="vision-marker-legend"></div>
		<div id="playbackPositionReadout" class="playback-position-readout" aria-live="polite"></div>
		<div id="depthKey" class="depth-key" hidden><span id="depthKeyTop"></span><div id="depthKeyScale"></div><span id="depthKeyBottom"></span></div>
		<div id="measureReadout" class="measure-readout" role="status" hidden></div>
	</div>
	${renderRows(result.rows, options.humanFormat)}

	<script nonce="${nonce}" type="application/json" id="vision-data">${escapeScriptJson(payload)}</script>
	<script nonce="${nonce}">
		const vscode = acquireVsCodeApi();
		const data = JSON.parse(document.getElementById("vision-data").textContent);
		const savedWebviewState = vscode.getState() || {};
		// The view is kept for the same program and lines; what is hidden, and the open
		// panel, until Vision is run again.
		const savedView = savedWebviewState.reportKey === data.reportKey ? savedWebviewState : {};
		const savedRun = savedWebviewState.reportRun === data.reportRun ? savedWebviewState : {};
		const savedViewport = savedView.viewport && (savedWebviewState.dualView === true || String(savedWebviewState.viewport.plane).replace(/^iso_.*/, "iso") === data.options.plane)
			? savedWebviewState.viewport
			: undefined;
		const planeSelect = document.getElementById("plane");
		const planeControl = document.getElementById("planeControl");
		const dualViewToggle = document.getElementById("dualViewToggle");
		const sharedAxisControl = document.getElementById("sharedAxisControl");
		const sharedAxisSelect = document.getElementById("sharedAxis");
		const analysisModeSelect = document.getElementById("analysisMode");
		const lineDataSelect = document.getElementById("lineData");
		const liveInput = document.getElementById("live");
		const playbackToggle = document.getElementById("playbackToggle");
		const playbackPanel = document.getElementById("playbackPanel");
		const playbackPlay = document.getElementById("playbackPlay");
		const playbackSpeed = document.getElementById("playbackSpeed");
		const playbackTime = document.getElementById("playbackTime");
		const playbackBack = document.getElementById("playbackBack");
		const playbackForward = document.getElementById("playbackForward");
		const playbackScrubber = document.getElementById("playbackScrubber");
		const playbackTools = document.getElementById("playbackTools");
		const playbackPosition = document.getElementById("playbackPosition");
		const playbackCode = document.getElementById("playbackCode");
		const playbackContext = document.getElementById("playbackContext");
		const playbackMacrosToggle = document.getElementById("playbackMacrosToggle");
		const playbackMacroPanel = document.getElementById("playbackMacroPanel");
		const playbackMacroSort = document.getElementById("playbackMacroSort");
		const playbackMacroClose = document.getElementById("playbackMacroClose");
		const playbackMacroValues = document.getElementById("playbackMacroValues");
		const labelsInput = document.getElementById("labels");
		const wcsNumbersInput = document.getElementById("wcsNumbers");
		const endpointsInput = document.getElementById("endpoints");
		const zeroLinesInput = document.getElementById("zeroLines");
		const gridInput = document.getElementById("grid");
		const gridSizeInput = document.getElementById("gridSize");
		const toolColorsInput = document.getElementById("toolColors");
		const depthColorsInput = document.getElementById("depthColors");
		const markerLegendToggle = document.getElementById("markerLegendToggle");
		const viewToggle = document.getElementById("viewToggle");
		const viewPanel = document.getElementById("viewPanel");
		const offsetsToggle = document.getElementById("offsetsToggle");
		const offsetPanel = document.getElementById("offsetPanel");
		const macrosToggle = document.getElementById("macrosToggle");
		const macroPanel = document.getElementById("macroPanel");
		const overrideProgramInitialValues = document.getElementById("overrideProgramInitialValues");
		const viewerSlot = document.getElementById("viewerSlot");
		const viewerGrid = document.getElementById("viewerGrid");
		const viewer = document.getElementById("viewer");
		const secondaryViewer = document.getElementById("secondaryViewer");
		const tooltip = document.getElementById("visionTooltip");
		const isoControl = document.getElementById("isoControl");
		const markerLegend = document.getElementById("markerLegend");
		const playbackPositionReadout = document.getElementById("playbackPositionReadout");
		const measureToggle = document.getElementById("measureToggle");
		const measureReadout = document.getElementById("measureReadout");
		const tableWrap = document.getElementById("visionTableWrap");
		const tableBody = document.getElementById("visionTableBody");
		const motionTableToggle = document.getElementById("motionTableToggle");
		const zoomLabel = document.getElementById("zoomLabel");
		const zoomStep = Math.max(1.01, Number(data.options.zoomStep) || 1.75);
		const wheelZoomStep = Math.max(1.01, Number(data.options.wheelZoomStep) || 1.36);
		const tableRowHeight = 26;
		const labelCacheLimitBytes = Math.max(0, Number(data.options.labelCacheMB) || 0) * 1024 * 1024;
		const labelCache = new Map();
		let labelCacheBytes = 0;
		let labelCacheRunId = 0;
		const prewarmJobs = new Map();
		let zoom = savedViewport && Number.isFinite(Number(savedViewport.zoom)) ? Math.max(1, Number(savedViewport.zoom)) : 1;
		const hasSavedWorldPan = savedViewport && savedWebviewState.worldPan
			&& ["x", "y", "z"].every(axis => Number.isFinite(Number(savedWebviewState.worldPan[axis])))
		let worldPan = hasSavedWorldPan
			? { x: Number(savedWebviewState.worldPan.x), y: Number(savedWebviewState.worldPan.y), z: Number(savedWebviewState.worldPan.z) }
			: { x: 0, y: 0, z: 0 };
		let dualView = savedWebviewState.dualView === true;
		const isoCorners = ["pn", "pp", "np", "nn"];
		const isoGridPlanes = ["xy", "xz", "yz"];
		let isoCorner = [...isoCorners, "free"].includes(savedWebviewState.isoCorner) ? savedWebviewState.isoCorner : "pn";
		// Box, or the work coordinate system whose zero the grids pass through.
		const isoWcsCodes = [...new Set(data.rows.map(getRowWcsKey))].filter(code => (data.workFrameDisplayOffsets || {})[code]).sort();
		let isoGridMode = isoWcsCodes.includes(savedWebviewState.isoGridMode) ? savedWebviewState.isoGridMode : "box";
		document.getElementById("isoGridMode").innerHTML = '<option value="box">Box</option>'
			+ isoWcsCodes.map(code => '<option value="' + escapeAttribute(code) + '">' + svgEscape(getIsoWcsLabel(code)) + '</option>').join("");
		let isoBelow = savedWebviewState.isoBelow === true;
		// The free 3D camera: right, up and toward the viewer, in world axes.
		let isoCamera = readSavedIsoCamera(savedWebviewState.isoCamera);
		let isoRevision = 0;
		const isoExtentsCache = new Map();
		const positionLineCache = new WeakMap();
		// Above this many moves, labels are built in the background and 3D settles late.
		const largeProgram = data.rows.length > 2000;
		let isoSettleTimer;
		// Labels being built in the background, and the last ones shown, by plane.
		const labelJobs = new Map();
		const shownLabels = new Map();
		const isoGrid = Object.assign({ xy: true, xz: true, yz: true }, savedWebviewState.isoGrid);
		const sharedAxisModes = ["xHorizontal", "xVertical", "yHorizontal", "yVertical", "zHorizontal", "zVertical"];
		let sharedAxis = sharedAxisModes.includes(savedWebviewState.sharedAxis)
			? savedWebviewState.sharedAxis
			: ["x", "y", "z"].includes(savedWebviewState.sharedAxis)
				? savedWebviewState.sharedAxis + "Horizontal"
				: "";
		zoomLabel.textContent = Math.round(zoom * 100) + "%";
		let currentFitBounds;
		let currentBounds;
		const viewStateByKey = new Map();
		const currentLabelEntryByViewer = new WeakMap();
		let currentTableRows = [];
		let currentTableVisibilityKey = "";
		let currentLabelEntry;
		const projectedPlaneCache = new Map();
		const visibleSceneCache = new WeakMap();
		const playbackProjectionIndexes = new WeakMap();
		const canvasSceneKeys = new WeakMap();
		const webglRenderers = new WeakMap();
		const toolColorCache = new Map();
		const arrowGeometryCache = new WeakMap();
		let pathChunkCache = new WeakMap();
		let pathChunkBytes = 0;
		const pathChunkLimitBytes = 16 * 1024 * 1024;
		let renderPending = false;
		let dualFitUnitsPerPixel;
		let dragState;
		let pinnedTooltip;
		let playbackMacroSortMode = "number";
		// The lines the editor's cursors and selections are on; undefined when the
		// program has changed since the report.
		let linkTarget;
		// A clicked move's line is on its way to being the target.
		let linkAwaited = false;
		let linkStale = false;
		let linkRevision = 0;
		// The lines whose marks were cleared, until the target is another place.
		let clearedLinkPlace = savedView.clearedLinkPlace;
		// The Tools and WCS boxes that are off.
		let hiddenItems = savedRun.hiddenItems || { tools: [], wcs: [] };
		let openPanelId = savedRun.openPanelId;
		let framesUnfolded = savedRun.framesUnfolded === true;
		let linkPress;
		let linkClick;
		// The move under the mouse, when no node is.
		let hoveredMove;
		// picks are the one or two move ends chosen, and near the one under the mouse,
		// each { point, line, plane }.
		const measure = { active: false, picks: [], near: undefined };
		// The chosen run of each line of another file, which only the report numbers.
		const externalLinkRuns = new Map();
		// The only lines shown, as { uri, start, end, ranges, name }.
		let lineFilter = data.lineFilter;
		const linkIndexes = new WeakMap();

		function saveViewport() {
			vscode.setState(Object.assign({}, vscode.getState() || {}, {
				viewport: { plane: getPrimaryPlaneKey(), zoom, pan: getProjectedPan(planes[getPrimaryPlaneKey()] || planes.xz) },
				worldPan: { x: worldPan.x, y: worldPan.y, z: worldPan.z },
				dualView,
				sharedAxis,
				isoCorner,
				isoBelow,
				isoGridMode,
				isoCamera,
				isoGrid,
				clearedLinkPlace,
				reportKey: data.reportKey,
				reportRun: data.reportRun,
				hiddenItems,
				openPanelId,
				offsetPlace,
				framesUnfolded,
				playbackSpeed: playbackSpeed.value
			}));
		}
		// From the highest cut to the lowest, as [share, red, green, blue].
		const DEPTH_COLORS = {
			"depth": { stops: [[0, 255, 236, 130], [0.35, 255, 150, 60], [0.65, 226, 70, 120], [1, 90, 110, 255]], rapid: "#5b4a38", unknown: "#8a8a8a" },
			"depth light": { stops: [[0, 196, 132, 0], [0.35, 214, 84, 24], [0.65, 186, 28, 104], [1, 40, 52, 190]], rapid: "#d3c4b2", unknown: "#8a8a8a" }
		};
		let depthRange;
		const PLAYBACK_STEP_SECONDS = 0.35;
		if (savedWebviewState.playbackSpeed) playbackSpeed.value = savedWebviewState.playbackSpeed;

		function makePlaybackMotionState(rows) {
			const motionExecutionIndexes = [];
			const motionIndexByExecutionIndex = new Map();
			for (const row of rows || []) {
				if ((row.type === "motion" || row.type === "cycle") && Number.isFinite(row.executionIndex) && !motionIndexByExecutionIndex.has(row.executionIndex)) {
					motionIndexByExecutionIndex.set(row.executionIndex, motionExecutionIndexes.length);
					motionExecutionIndexes.push(row.executionIndex);
				}
			}
			return { motionExecutionIndexes, motionIndexByExecutionIndex };
		}

		const playback = data.playback && Array.isArray(data.playback.entries) && data.playback.entries.length
			? Object.assign({ entries: data.playback.entries, initialMacroValues: data.playback.initialMacroValues || {}, cursor: 0, active: false, playing: false, timer: undefined, macroValues: new Map(Object.entries(data.playback.initialMacroValues || {})), usedAxes: Array.isArray(data.programAxes) ? data.programAxes : getPlaybackUsedAxes(data.playback.entries) }, makePlaybackMotionState(data.rows))
			: undefined;

		function getPlaybackUsedAxes(entries) {
			const axisPatterns = {
				x: /X(?=[-+#.\\d\\[])/i,
				y: /Y(?=[-+#.\\d\\[])/i,
				z: /Z(?=[-+#.\\d\\[])/i
			};
			return Object.keys(axisPatterns).filter(axis => entries.some(entry => axisPatterns[axis].test(String(entry.sourceLine || ""))));
		}
		const planes = {
			xy: makePlane("X-Y", getOrderedOrientation(data.options.xyOrientation, "xRightYUp", "x", "y"), "x", "y"),
			yx: makePlane("Y-X", getOrderedOrientation(data.options.xyOrientation, "yRightXUp", "y", "x"), "y", "x"),
			xz: makePlane("X-Z", getOrderedOrientation(data.options.xzOrientation, "xRightZUp", "x", "z"), "x", "z"),
			zx: makePlane("Z-X", getOrderedOrientation(data.options.xzOrientation, "zRightXUp", "z", "x"), "z", "x"),
			yz: makePlane("Y-Z", getOrderedOrientation(data.options.zyOrientation, "yRightZUp", "y", "z"), "y", "z"),
			zy: makePlane("Z-Y", getOrderedOrientation(data.options.zyOrientation, "zRightYUp", "z", "y"), "z", "y")
		};
		// The cylinder's surface laid flat: s is the distance around it.
		planes.unrolled = { label: "Unrolled cylinder", h: "z", v: "s", hSign: planes.zx.hSign, vSign: 1, hLabel: "Z", vLabel: "C" };
		const isoLathe = data.options.machineMode !== "mill";
		for (const corner of isoCorners) {
			planes["iso_" + corner] = makeIsoPlane(corner, isoLathe);
			planes["iso_" + corner + "_below"] = makeIsoPlane(corner, isoLathe, true);
		}
		planes.iso_free = makeFreePlane();
		if (!hasSavedWorldPan && savedViewport && savedViewport.pan && !String(savedViewport.plane).startsWith("iso")
			&& Number.isFinite(Number(savedViewport.pan.x)) && Number.isFinite(Number(savedViewport.pan.y))) {
			const savedPlane = planes[savedViewport.plane] || planes.xz;
			worldPan[savedPlane.h] = Number(savedViewport.pan.x) / savedPlane.hSign;
			worldPan[savedPlane.v] = -Number(savedViewport.pan.y) / savedPlane.vSign;
		}
		if (savedViewport && savedViewport.pan && savedViewport.plane === "unrolled") worldPan.s = -(Number(savedViewport.pan.y) || 0);

		function getSharedAxisModeForPlane(planeKey) {
			if (planeKey === "yx" || planeKey === "yz") return "yHorizontal";
			if (planeKey === "zx" || planeKey === "zy" || planeKey === "unrolled") return "zHorizontal";
			return "xHorizontal";
		}

		function getDualPlanePair(axisMode) {
			if (axisMode === "xVertical") return ["yx", "zx"];
			if (axisMode === "yHorizontal") return ["yx", "yz"];
			if (axisMode === "yVertical") return ["xy", "zy"];
			if (axisMode === "zHorizontal") return ["zx", "zy"];
			if (axisMode === "zVertical") return ["xz", "yz"];
			return ["xy", "xz"];
		}

		function getPrimaryPlaneKey() {
			if (dualView) return getDualPlanePair(sharedAxis)[0];
			return planeSelect.value === "iso" ? "iso_" + isoCorner + (isoBelow && isoCorner !== "free" ? "_below" : "") : planeSelect.value;
		}

		function getSecondaryPlaneKey() {
			return getDualPlanePair(sharedAxis)[1];
		}

		function updateDualViewControls() {
			planeControl.hidden = dualView;
			sharedAxisControl.hidden = !dualView;
			sharedAxisSelect.value = sharedAxis;
			viewerSlot.classList.toggle("dual-view", dualView);
			secondaryViewer.hidden = !dualView;
			dualViewToggle.setAttribute("aria-pressed", String(dualView));
			updateIsoControl();
		}

		function updateIsoControl() {
			isoControl.hidden = dualView || planeSelect.value !== "iso";
			const plane = planes["iso_" + isoCorner];
			const signedAxis = (entry, sign) => (entry.sign * sign > 0 ? "+" : "-") + entry.axis.toUpperCase();
			// The bottom-left corner's edges use the compass's axis colours.
			for (const [id, axis] of [["Across", plane.across.axis], ["Away", plane.away.axis], ["Vertical", isoLathe ? "x" : "z"]]) {
				document.getElementById("isoAxis" + id).style.stroke = "var(--axis-" + axis + ")";
				const label = document.getElementById("isoAxis" + id + "Label");
				label.textContent = axis.toUpperCase();
				label.style.fill = "var(--axis-" + axis + ")";
			}
			for (const corner of isoCorners) for (const below of [false, true]) {
				const button = document.getElementById("isoCorner_" + corner + (below ? "_below" : ""));
				const title = "View from " + signedAxis(plane.across, corner[0] === "p" ? 1 : -1) + " " + signedAxis(plane.away, corner[1] === "p" ? 1 : -1) + (below ? ", below" : ", above");
				button.title = title;
				button.setAttribute("aria-label", title);
				button.setAttribute("aria-pressed", String(corner === isoCorner && below === isoBelow));
			}
			for (const key of isoGridPlanes) document.getElementById("isoGrid_" + key).checked = isoGrid[key] !== false;
			document.getElementById("isoGridMode").value = isoGridMode;
		}

		function getProjectedPan(plane, sourceWorldPan = worldPan) {
			if (plane.iso) {
				const pan = project(sourceWorldPan, plane);
				return { x: pan.x, y: pan.y };
			}
			return {
				x: (sourceWorldPan[plane.h] || 0) * plane.hSign,
				y: -(sourceWorldPan[plane.v] || 0) * plane.vSign
			};
		}

		function getWorldPanForProjectedPan(plane, projectedPan, baseWorldPan = worldPan) {
			if (plane.iso) {
				// The basis is orthonormal, so this is the pan with no depth component.
				const next = {};
				for (const axis of ["x", "y", "z"]) next[axis] = projectedPan.x * plane.right[axis] - projectedPan.y * plane.up[axis];
				return next;
			}
			const next = Object.assign({}, baseWorldPan || worldPan);
			next[plane.h] = projectedPan.x / plane.hSign;
			next[plane.v] = -projectedPan.y / plane.vSign;
			return next;
		}

		function setProjectedPan(plane, projectedPan, baseWorldPan) {
			worldPan = getWorldPanForProjectedPan(plane, projectedPan, baseWorldPan);
		}

		if (!sharedAxis) sharedAxis = getSharedAxisModeForPlane(planeSelect.value);
		updateDualViewControls();


		// Whether the offsets differ from what is saved.
		let offsetsDirty = data.options.offsetsDirty === true;

		function collectVisionOptions() {
			return {
				offsetPanelOpen: offsetPanel.classList.contains("open"),
				offsetsDirty,
				analysisMode: analysisModeSelect.value,
				showTraceLine: lineDataSelect.value === "trace",
				plane: planeSelect.value,
				useToolColors: toolColorsInput.checked,
				useDepthColors: depthColorsInput.checked,
				workOffsets: collectWorkOffsets(),
				referenceFrame: collectReferenceFrame(),
				initialPosition: collectInitialPosition(),
				showLabels: labelsInput.checked,
				showWcsNumbers: wcsNumbersInput.checked,
				showEndpoints: endpointsInput.checked,
				showZeroLines: zeroLinesInput.checked,
				showGrid: gridInput.checked,
				gridSize: gridSizeInput.value,
				showMarkerLegend: markerLegendToggle.checked,
				overrideProgramInitialValues: overrideProgramInitialValues.checked,
				live: liveInput.checked
			};
		}

		function saveVisionSettings() {
			vscode.postMessage({ type: "saveVisionSettings", options: collectVisionOptions() });
		}

		function collectMacroInputs() {
			const values = {};
			document.querySelectorAll("[data-macro-value]").forEach(input => {
				if (input.value.trim() !== "" && Number.isFinite(Number(input.value))) values[input.getAttribute("data-macro-value")] = Number(input.value);
			});
			return values;
		}

		// Panel values are relative to Ref.; analysis and persistence retain G53 values.
		const offsetReferenceOrigin = Object.assign({ x: 0, y: 0, z: 0, c: 0 },
			(data.options.workOffsets || {})[data.options.referenceFrame || "G53"]);

		// Without the noise that adding or subtracting Ref. leaves in the last digits.
		function roundOffset(value) {
			return Number(value.toFixed(6));
		}

		function collectWorkOffsets() {
			const offsets = {};

			document.querySelectorAll("[data-offset-code]").forEach(row => {
				const code = row.getAttribute("data-offset-code");
				const read = axis => roundOffset((Number(row.querySelector("[data-offset-axis='" + axis + "']").value) || 0) + offsetReferenceOrigin[axis]);
				offsets[code] = {
					showZeroLines: row.querySelector("[data-offset-zero]").checked,
					x: read("x"),
					y: read("y"),
					z: read("z"),
					c: read("c"),
					note: row.querySelector("[data-offset-note]").value || ""
				};
			});

			return offsets;
		}

		function collectReferenceFrame() {
			const selected = document.querySelector("[data-offset-reference]:checked");
			return selected ? selected.value : "G53";
		}

		function collectInitialPosition() {
			return {
				coordinateSystem: document.querySelector("[data-start-frame]").value,
				x: Number(document.querySelector("[data-start-axis='x']").value) || 0,
				y: Number(document.querySelector("[data-start-axis='y']").value) || 0,
				z: Number(document.querySelector("[data-start-axis='z']").value) || 0
			};
		}

		function postOffsets(type) {
			vscode.postMessage({ type, offsets: collectWorkOffsets(), referenceFrame: collectReferenceFrame(), options: collectVisionOptions() });
		}

		function draftOffsets() {
			offsetsDirty = true;
			document.getElementById("offsetSource").textContent = "Preview — not applied";
			postOffsets("offsetDraft");
		}

		// A preview replaces the page. It waits for a pause in the typing, and for the
		// mouse button to come up, as the click would be lost with the page.
		const OFFSET_PREVIEW_DELAY = 300;
		let previewDue = false;
		let previewTimer;
		let mouseIsDown = false;

		function previewOffsets() {
			draftOffsets();
			previewDue = true;
			schedulePreview();
		}

		function cancelPreview() {
			previewDue = false;
			window.clearTimeout(previewTimer);
		}

		function schedulePreview() {
			window.clearTimeout(previewTimer);
			if (!previewDue || mouseIsDown) return;
			previewTimer = window.setTimeout(() => {
				previewDue = false;
				postOffsets("previewOffsets");
			}, OFFSET_PREVIEW_DELAY);
		}

		function setMouseDown(isDown) {
			mouseIsDown = isDown;
			schedulePreview();
		}

		// The control of the Offsets panel in use, so that a page that replaces this one goes
		// on there: { index, before, typed }, with the text typed after the text before it.
		const offsetControls = [...document.querySelectorAll("#offsetPanel input, #offsetPanel select, #offsetPanel button")];
		let offsetPlace = savedRun.offsetPlace;

		function keepOffsetPlace(place) {
			offsetPlace = place;
			saveViewport();
		}

		// A number field gives no text for an unfinished number such as "-" or "5.".
		function getTypedText(input, inserted) {
			if (input.value || !input.validity.badInput) return input.value;
			if (inserted === "-") return inserted;
			const before = (offsetPlace.typed ?? offsetPlace.before) || "";
			return inserted ? before + inserted : before.slice(0, -1);
		}

		function restoreOffsetPlace() {
			const control = offsetPlace && offsetControls[offsetPlace.index];
			if (!control || !offsetPanel.classList.contains("open")) return;
			const { typed } = offsetPlace;
			if (control.closest("[hidden]")) moreFrames.click();
			control.focus();
			if (control.select) control.select();
			// As if typed again, so that leaving the field previews it.
			if (typed !== undefined) document.execCommand(typed ? "insertText" : "delete", false, typed);
		}

		function selectOffsetReference(referenceInput) {
			const selectedRow = referenceInput.closest("[data-offset-code]");
			if (!selectedRow) return;
			const pivot = {};
			for (const axis of ["x", "y", "z", "c"]) {
				pivot[axis] = Number(selectedRow.querySelector("[data-offset-axis='" + axis + "']").value) || 0;
				offsetReferenceOrigin[axis] += pivot[axis];
			}
			document.querySelectorAll("[data-offset-code]").forEach(row => {
				for (const axis of ["x", "y", "z", "c"]) {
					const input = row.querySelector("[data-offset-axis='" + axis + "']");
					input.value = String(roundOffset((Number(input.value) || 0) - pivot[axis]));
					input.disabled = row === selectedRow;
				}
			});
			previewOffsets();
		}

		function getVisibilityState() {
			return {
				tools: new Set([...document.querySelectorAll("[data-visibility-tool]")].filter(input => input.checked).map(input => input.value)),
				wcs: new Set([...document.querySelectorAll("[data-visibility-wcs]")].filter(input => input.checked).map(input => input.value)),
				lines: lineFilter
			};
		}

		function isRowVisible(row, visibility) {
			if (!row || row.type === "label") {
				return true;
			}

			if (visibility.lines && !isRowOnLines(row, visibility.lines)) return false;
			return visibility.tools.has(getRowToolKey(row)) && visibility.wcs.has(getRowWcsKey(row));
		}

		// A call's line has all the moves made in it.
		function isRowOnLines(row, lines) {
			const isOn = line => isLineOn(lines, line);
			return getRowLinkLines(row).some(place => place.uri === lines.uri && isOn(place.line))
				|| (row.callLines || []).some(call => typeof call === "number" ? !lines.uri && isOn(call) : call.uri === lines.uri && isOn(call.line));
		}

		// Whether a line is in { start, end }, or in one of its sorted ranges.
		function isLineOn({ start, end, ranges }, line) {
			if (line < start || line > end || !ranges) return line >= start && line <= end;
			let low = 0, high = ranges.length - 1;
			while (low < high) {
				const middle = (low + high) >> 1;
				if (ranges[middle].end < line) low = middle + 1;
				else high = middle;
			}
			return line >= ranges[low].start;
		}

		function getVisibilityKey(visibility) {
			const lines = visibility.lines ? "::" + getLinkPlace(visibility.lines) : "";
			return [...visibility.tools].sort().join("|") + "::" + [...visibility.wcs].sort().join("|") + lines;
		}

		// Shows only these lines, or all without any, and fits the view to them. Lines
		// that would leave nothing to see change nothing.
		function setLineFilter(lines, problem) {
			if (!problem && lines) {
				const rows = data.rows.filter(row => row.type !== "label" && isRowOnLines(row, lines));
				const visibility = Object.assign(getVisibilityState(), { lines });
				if (!rows.length) problem = "No moves on " + lines.name + " in this report.";
				else if (!rows.some(row => isRowVisible(row, visibility))) problem = "The Tools or WCS list hides " + lines.name + ".";
			}
			showFilterProblem(problem);
			if (problem) return;
			lineFilter = lines;
			if (playback) playback.progress = undefined;
			updatePlaybackTime();
			vscode.postMessage({ type: "setLineFilter", lines });
			updateFilterReadout();
			resetView();
		}

		function showFilterProblem(problem) {
			const note = document.getElementById("filterProblem");
			note.hidden = !problem;
			note.textContent = problem || "";
		}

		function updateFilterReadout() {
			const readout = document.getElementById("filterReadout");
			readout.hidden = !lineFilter;
			readout.textContent = lineFilter ? "Only " + lineFilter.name + " ×" : "";
		}

		function getRowToolKey(row) {
			return row && row.tool ? row.tool : "__none";
		}

		function getRowWcsKey(row) {
			if (row && row.instruction && row.instruction.indexOf("G53") === 0) {
				return "G53";
			}

			if (row && row.coordinateSystem) {
				return row.coordinateSystem;
			}

			return "__none";
		}

		function getOrderedOrientation(orientation, fallback, firstAxis, secondAxis) {
			const match = String(orientation || "").match(/^([xyz])(Right|Left)([xyz])(Up|Down)$/i);

			if (!match
				|| match[1].toLowerCase() !== firstAxis
				|| match[3].toLowerCase() !== secondAxis) {
				return fallback;
			}

			return orientation;
		}


		function makePlane(label, orientation, firstAxis, secondAxis) {
			const match = String(orientation).match(/^([xyz])(Right|Left)([xyz])(Up|Down)$/i);

			if (!match) {
				return {
					label,
					h: firstAxis,
					v: secondAxis,
					hSign: 1,
					vSign: 1,
					hLabel: firstAxis.toUpperCase(),
					vLabel: secondAxis.toUpperCase()
				};
			}

			const h = match[1].toLowerCase();
			const v = match[3].toLowerCase();
			const axes = new Set([firstAxis, secondAxis]);

			if (!axes.has(h) || !axes.has(v) || h === v) {
				return {
					label,
					h: firstAxis,
					v: secondAxis,
					hSign: 1,
					vSign: 1,
					hLabel: firstAxis.toUpperCase(),
					vLabel: secondAxis.toUpperCase()
				};
			}

			return {
				label,
				h,
				v,
				hSign: match[2].toLowerCase() === "right" ? 1 : -1,
				vSign: match[4].toLowerCase() === "up" ? 1 : -1,
				hLabel: h.toUpperCase(),
				vLabel: v.toUpperCase()
			};
		}

		// Orthonormal isometric camera above or below one corner of the floor square. Mills
		// stand Z up on an X-Y floor; lathes keep X up with Z running to the right.
		function makeIsoPlane(corner, lathe, below = false) {
			const across = lathe ? { axis: "z", sign: 1 } : { axis: "x", sign: 1 };
			const away = lathe ? { axis: "y", sign: -1 } : { axis: "y", sign: 1 };
			const vertical = lathe ? "x" : "z";
			const a = corner[0] === "p" ? 1 : -1;
			const b = corner[1] === "p" ? 1 : -1;
			const side = below ? -1 : 1;
			const vector = (acrossValue, awayValue, upValue, length) => ({
				[across.axis]: acrossValue * across.sign / length,
				[away.axis]: awayValue * away.sign / length,
				[vertical]: upValue / length
			});
			return {
				label: "3D",
				iso: true,
				across,
				away,
				right: vector(-b, a, 0, Math.sqrt(2)),
				up: vector(-a * side, -b * side, 2, Math.sqrt(6)),
				toward: vector(a, b, side, Math.sqrt(3))
			};
		}

		function makeFreePlane() {
			const base = makeIsoPlane("pn", isoLathe);
			if (!isoCamera) isoCamera = makeIsoCamera(base.right, base.up);
			return Object.assign(base, {
				label: "3D",
				free: true,
				revision: ++isoRevision,
				right: isoCamera.right,
				up: isoCamera.up,
				toward: isoCamera.toward
			});
		}

		// Right-handed and orthonormal: toward = right x up, as in makeIsoPlane.
		function makeIsoCamera(right, up) {
			const unit = v => {
				const length = Math.hypot(v.x, v.y, v.z) || 1;
				return { x: v.x / length, y: v.y / length, z: v.z / length };
			};
			const r = unit(right);
			const along = up.x * r.x + up.y * r.y + up.z * r.z;
			const u = unit({ x: up.x - along * r.x, y: up.y - along * r.y, z: up.z - along * r.z });
			return { right: r, up: u, toward: { x: r.y * u.z - r.z * u.y, y: r.z * u.x - r.x * u.z, z: r.x * u.y - r.y * u.x } };
		}

		function readSavedIsoCamera(saved) {
			const valid = v => v && ["x", "y", "z"].every(axis => Number.isFinite(v[axis]));
			if (!saved || !valid(saved.right) || !valid(saved.up)) return undefined;
			const camera = makeIsoCamera(saved.right, saved.up);
			return ["x", "y", "z"].every(axis => Number.isFinite(camera.toward[axis])) && Math.hypot(camera.toward.x, camera.toward.y, camera.toward.z) > 0.5 ? camera : undefined;
		}

		function beginIsoRotation(event) {
			if (isoCorner !== "free") {
				const plane = planes["iso_" + isoCorner + (isoBelow ? "_below" : "")];
				isoCamera = makeIsoCamera(plane.right, plane.up);
			}
			return { lastX: event.clientX, lastY: event.clientY };
		}

		// SolidWorks-style: the model turns about the screen's own axes and follows
		// the mouse. Horizontal drags turn about the screen's vertical, vertical
		// drags about its horizontal, so the part can tumble past any pole.
		function rotateIso(state, event) {
			const turn = (event.clientX - state.lastX) * 0.008;
			const tilt = -(event.clientY - state.lastY) * 0.008;
			state.lastX = event.clientX;
			state.lastY = event.clientY;
			const mix = (a, b, cos, sin) => ({ x: a.x * cos + b.x * sin, y: a.y * cos + b.y * sin, z: a.z * cos + b.z * sin });
			let { right, up, toward } = isoCamera;
			[right, toward] = [mix(right, toward, Math.cos(turn), Math.sin(turn)), mix(toward, right, Math.cos(turn), -Math.sin(turn))];
			[up, toward] = [mix(up, toward, Math.cos(tilt), Math.sin(tilt)), mix(toward, up, Math.cos(tilt), -Math.sin(tilt))];
			isoCamera = makeIsoCamera(right, up);
			planes.iso_free = makeFreePlane();
			projectedPlaneCache.delete("iso_free");
			if (isoCorner !== "free") leaveIsoCorner();
			if (!previewIsoRotation()) render();
		}

		// The free camera fits more than a corner does; the zoom keeps the part's size.
		function leaveIsoCorner() {
			const { bounds, fitHeight } = viewStateByKey.get("primary"), { worldBox } = getViewScene("primary");
			if (worldBox) zoom *= getFitHeight(getFreeRotationBounds(worldBox, planes.iso_free), bounds.width / bounds.height) / fitHeight;
			zoomLabel.textContent = Math.round(zoom * 100) + "%";
			isoCorner = "free";
			updateIsoControl();
		}

		function getIsoBoxCentre(box) {
			return { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 };
		}

		function getIsoBoxBounds({ min, max }, plane) {
			const corners = [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => project({ x, y, z }, plane))));
			return makeBounds([{ projectedPoints: corners }], [], [], []);
		}

		// A fixed enclosing sphere keeps the scale steady while rotating. It is no smaller
		// than a corner's view, as leaving one can't zoom out below 100%.
		function getFreeRotationBounds(box, plane) {
			const middle = project(getIsoBoxCentre(box), plane);
			const corner = getIsoBoxBounds(box, planes.iso_pn);
			const diameter = Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
			const width = Math.max(diameter, corner.width), height = Math.max(diameter, corner.height);
			return { minX: middle.x - width / 2, minY: middle.y - height / 2, width, height };
		}

		// While dragging, the GPU rotates one uploaded copy of the 3D path. The full
		// projection, index, arrows and labels are rebuilt once on release.
		function previewIsoRotation() {
			const canvas = viewer.querySelector("canvas");
			const renderer = canvas && webglRenderers.get(canvas);
			const state = renderer && renderer.drawState;
			const scene = state && state.sceneToken;
			if (!renderer || renderer.lost || !renderer.orbitProgram || !scene || !scene.worldBox) return false;
			if (dragState.previewPending) return true;
			dragState.previewPending = true;
			const drag = dragState;
			window.requestAnimationFrame(() => {
				drag.previewPending = false;
				if (dragState !== drag) return;
				drawIsoRotationPreview(canvas, renderer, state, scene);
			});
			return true;
		}

		function drawIsoRotationPreview(canvas, renderer, state, scene) {
			const plane = planes.iso_free;
			const rect = canvas.getBoundingClientRect();
			const aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
			const fitBounds = getFreeRotationBounds(scene.worldBox, plane);
			const bounds = zoomBounds(fitBounds, aspect, plane, getFitHeight(fitBounds, aspect));
			uploadWebglOrbitScene(renderer, state, scene);
			drawWebglOrbitScene(renderer, state, plane, bounds, canvas.width, canvas.height);
			const layer = viewer.querySelector(".vision-iso-grid");
			if (layer) {
				layer.innerHTML = renderIsoGrid(scene.worldBox, plane, getIsoGridStep(scene.worldBox, normalizeGridSize(gridSizeInput.value)), isoGrid, scene.gridOrigin);
				layer._scene = undefined;
				setIsoGridViewBox(viewer, bounds);
			}
			const overlayHost = viewer.querySelector(".vision-overlay-host");
			const unitsPerPixel = bounds.height / Math.max(1, rect.height);
			const size = unitsPerPixel * data.options.compassSize;
			overlayHost.innerHTML = '<svg class="vision-overlay" xmlns="http://www.w3.org/2000/svg" viewBox="' + [bounds.minX, bounds.minY, bounds.width, bounds.height].join(" ") + '" preserveAspectRatio="none" aria-hidden="true">'
				+ '<style>.zero-line{stroke:#6f6f6f;stroke-width:' + 0.8 * data.options.lineThickness + ';stroke-dasharray:6 5;vector-effect:non-scaling-stroke;}.compass{font-family:Consolas,monospace;font-weight:600;}</style>'
				+ (zeroLinesInput.checked ? renderZeroAxes(bounds, plane) : "")
				+ renderCompass(bounds, plane, size, unitsPerPixel * data.options.compassOffsetX, unitsPerPixel * data.options.compassOffsetY, size * 0.16) + '</svg>';
			overlayHost._markup = undefined;
			drawMarks(viewer, plane, bounds);
		}

		function uploadWebglOrbitScene(renderer, state, scene) {
			const centre = getIsoBoxCentre(scene.worldBox);
			const playbackMap = state.playback && state.playback.motionIndexByExecutionIndex;
			const key = [scene.key, state.colorBy, state.lineScale].join();
			if (renderer.orbitKey === key && renderer.orbitPlaybackMap === playbackMap) return;
			const rows = [...(state.sceneRows || []), ...(state.sceneCycles || [])];
			const values = new Float32Array(rows.reduce((sum, row) => sum + Math.max(0, (row.points || []).length - 1), 0) * 13);
			const coordinate = (point, axis) => (Number.isFinite(Number(point[axis])) ? Number(point[axis]) : 0) - centre[axis];
			let at = 0;
			for (const row of rows) {
				const points = row.points || [];
				if (points.length < 2) continue;
				const cycle = row.type === "cycle", rapid = !cycle && row.motionCode === 0;
				const color = webglColor(cycle ? getCycleStrokeColor(row, state.colorBy) : getMotionStrokeColor(row, state.colorBy));
				const motion = getWebglMotionIndex(row, state);
				const width = (cycle ? 1.45 : rapid ? 1.1 : 1.4) * state.lineScale;
				for (let index = 1; index < points.length; index++) {
					for (const point of [points[index - 1], points[index]]) for (const axis of ["x", "y", "z"]) values[at++] = coordinate(point, axis);
					for (const channel of color) values[at++] = channel;
					values[at++] = motion;
					values[at++] = width;
					values[at++] = rapid ? 1 : 0;
				}
			}
			const gl = renderer.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, renderer.orbitBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
			renderer.orbitCount = at / 13;
			renderer.orbitCentre = centre;
			renderer.orbitKey = key;
			renderer.orbitPlaybackMap = playbackMap;
		}

		function drawWebglOrbitScene(renderer, state, plane, bounds, width, height) {
			const gl = renderer.gl, program = renderer.orbitProgram;
			const uniform = name => gl.getUniformLocation(program, name);
			gl.viewport(0, 0, width, height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			if (!renderer.orbitCount) return;
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, renderer.orbitBuffer);
			const layout = [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 1, 10], [4, 1, 11], [5, 1, 12]];
			for (const [location, size, offset] of layout) {
				gl.enableVertexAttribArray(location);
				gl.vertexAttribPointer(location, size, gl.FLOAT, false, 13 * 4, offset * 4);
				gl.vertexAttribDivisor(location, 1);
			}
			gl.disableVertexAttribArray(6);
			gl.vertexAttrib1f(6, 0);
			const centre = project(renderer.orbitCentre, plane);
			gl.uniform3f(uniform("uRight"), plane.right.x, plane.right.y, plane.right.z);
			gl.uniform3f(uniform("uUp"), plane.up.x, plane.up.y, plane.up.z);
			gl.uniform4f(uniform("uBounds"), bounds.minX - centre.x, bounds.minY - centre.y, bounds.width, bounds.height);
			gl.uniform2f(uniform("uViewport"), width, height);
			gl.uniform1f(uniform("uPixelRatio"), window.devicePixelRatio || 1);
			const active = state.playbackActive === true;
			gl.uniform1i(uniform("uPlaybackActive"), active ? 1 : 0);
			gl.uniform1f(uniform("uCurrentMotion"), active ? state.playback.currentMotionIndex : -1);
			gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, renderer.orbitCount);
			for (const [location] of layout) gl.vertexAttribDivisor(location, 0);
		}

		function getPlaneLabelAxes(plane) {
			if (plane.iso) return ["x", "y", "z", "c"];
			return [plane.h, plane.v, "c"].filter(axis => axis !== "s");
		}

		// Extents of the cutting moves plus nearby rapids. A far home move is still
		// drawn, but does not shrink the part to make room for itself.
		function makeIsoWorldBox(scene) {
			const axes = ["x", "y", "z"];
			const box = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } };
			// Match project(): an unresolved axis is drawn at zero.
			const value = (point, axis) => Number.isFinite(Number(point && point[axis])) ? Number(point[axis]) : 0;
			const include = point => {
				for (const axis of axes) {
					box.min[axis] = Math.min(box.min[axis], value(point, axis));
					box.max[axis] = Math.max(box.max[axis], value(point, axis));
				}
			};
			const other = [];
			for (const row of scene.rows) {
				for (const point of row.points || []) {
					if (row.motionCode === 0) other.push(point);
					else include(point);
				}
			}
			for (const row of scene.cycles) {
				for (const point of row.points || []) include(point);
				if (!(row.points || []).length) include(row.point || row.end);
			}
			for (const row of [...scene.toolChanges, ...scene.events]) if (row.point) other.push(row.point);
			const getSpan = () => Math.max(...axes.map(axis => box.max[axis] - box.min[axis]));
			if (Number.isFinite(box.min.x)) {
				const reach = getSpan();
				const near = { min: { ...box.min }, max: { ...box.max } };
				for (const point of other) {
					if (axes.every(axis => value(point, axis) >= near.min[axis] - reach && value(point, axis) <= near.max[axis] + reach)) include(point);
				}
			} else other.forEach(include);
			if (!Number.isFinite(box.min.x)) return undefined;
			const pad = getSpan() * 0.04 || 1;
			for (const axis of axes) { box.min[axis] -= pad; box.max[axis] += pad; }
			return box;
		}


		function getIsoWcsLabel(code) {
			return (data.coordinateFrameLabels || {})[code] || code;
		}

		function getIsoGridOrigin(code) {
			const offset = (data.workFrameOrigins || {})[code] || (data.workFrameDisplayOffsets || {})[code] || {};
			const x = Number(offset.x) || 0;
			return { code, x: data.options.xAxisMode === "diameter" ? x / 2 : x, y: Number(offset.y) || 0, z: Number(offset.z) || 0 };
		}

		function includeIsoOrigin(box, origin) {
			const pad = Math.max(...["x", "y", "z"].map(axis => box.max[axis] - box.min[axis])) * 0.04;
			for (const axis of ["x", "y", "z"]) {
				box.min[axis] = Math.min(box.min[axis], origin[axis] - pad);
				box.max[axis] = Math.max(box.max[axis], origin[axis] + pad);
			}
		}

		function getIsoGridStep(box, size) {
			const span = Math.max(...["x", "y", "z"].map(axis => box.max[axis] - box.min[axis]));
			let step = size;
			for (let index = 0; span / step > 80 && index < 100; index++) step *= index % 3 === 1 ? 2.5 : 2;
			return step;
		}

		// Box grids lie on the faces of the program's extents furthest from the
		// camera; WCS grids pass through that work zero and count from it.
		function renderIsoGrid(box, plane, step, enabled, origin) {
			const pathPoint = point => { const at = project(point, plane); return round(at.x) + " " + round(at.y); };
			return ["xy", "xz", "yz"].filter(key => enabled[key] !== false).map(key => {
				const first = key[0], second = key[1];
				const normal = ["x", "y", "z"].find(axis => !key.includes(axis));
				const level = origin ? origin[normal] : plane.toward[normal] > 0 ? box.min[normal] : box.max[normal];
				const at = (u, v) => pathPoint({ [first]: u, [second]: v, [normal]: level });
				const lines = [];
				for (const [axis, other, place] of [[first, second, at], [second, first, (u, v) => at(v, u)]]) {
					const base = origin ? origin[axis] : 0;
					for (let index = Math.ceil((box.min[axis] - base) / step); base + index * step <= box.max[axis]; index++) lines.push("M" + place(base + index * step, box.min[other]) + "L" + place(base + index * step, box.max[other]));
				}
				return '<path class="iso-plane" d="M' + [at(box.min[first], box.min[second]), at(box.max[first], box.min[second]), at(box.max[first], box.max[second]), at(box.min[first], box.max[second])].join("L") + 'Z" /><path class="iso-lines" d="' + lines.join("") + '" />';
			}).join("");
		}

		function setIsoGridViewBox(viewerElement, bounds) {
			const layer = viewerElement.querySelector(".vision-iso-grid");
			if (layer) layer.setAttribute("viewBox", [bounds.minX, bounds.minY, bounds.width, bounds.height].join(" "));
		}

		function updateIsoGridLayer(viewerElement, plane, scene, bounds, size) {
			const layer = viewerElement.querySelector(".vision-iso-grid");
			if (!layer) return;
			layer.style.display = plane.iso && scene.worldBox ? "" : "none";
			if (!plane.iso || !scene.worldBox) return;
			const step = getIsoGridStep(scene.worldBox, size);
			const key = [size, ...isoGridPlanes.map(name => isoGrid[name] !== false)].join();
			if (layer._scene !== scene || layer._key !== key) {
				layer.innerHTML = renderIsoGrid(scene.worldBox, plane, step, isoGrid, scene.gridOrigin);
				layer._scene = scene;
				layer._key = key;
			}
			document.getElementById("isoGridStep").textContent = "every " + Number(step.toFixed(6));
			setIsoGridViewBox(viewerElement, bounds);
		}

		function project(point, plane) {
			if (plane.iso) {
				const px = Number(point.x), py = Number(point.y), pz = Number(point.z);
				const hasX = Number.isFinite(px), hasY = Number.isFinite(py), hasZ = Number.isFinite(pz);
				if (!hasX && !hasY && !hasZ) return undefined;
				// Draw an unresolved axis at zero rather than hiding the whole move.
				const x = hasX ? px : 0, y = hasY ? py : 0, z = hasZ ? pz : 0;
				const { right, up, toward } = plane;
				return {
					x: x * right.x + y * right.y + z * right.z,
					y: -(x * up.x + y * up.y + z * up.z),
					depth: x * toward.x + y * toward.y + z * toward.z
				};
			}

			const x = Number(point[plane.h]);
			const y = Number(point[plane.v]);

			if (!Number.isFinite(x) || !Number.isFinite(y)) {
				return undefined;
			}

			return {
				x: x * plane.hSign,
				y: -y * plane.vSign
			};
		}

		// Coordinate text does not depend on the projection.
		function getCachedPositionLine(position) {
			if (!position || typeof position !== "object") return makeVisiblePositionLine(position, data.options.humanFormat);
			let line = positionLineCache.get(position);
			if (line === undefined) {
				line = makeVisiblePositionLine(position, data.options.humanFormat);
				positionLineCache.set(position, line);
			}
			return line;
		}

		function getProjectedPlaneData(planeKey, plane) {
			if (projectedPlaneCache.has(planeKey)) {
				return projectedPlaneCache.get(planeKey);
			}

			const projected = {
				plane,
				rows: [],
				cycles: [],
				toolChanges: [],
				events: [],
				positionEvents: (data.positionEvents || []).map(event => ({
					executionIndex: event.executionIndex,
					lineNumber: event.lineNumber,
					cAxisMode: event.cAxisMode,
					cAxisRetained: event.cAxisRetained,
					tool: event.tool,
					coordinateSystem: event.coordinateSystem,
					projectedStart: project(event.startPoint || {}, plane),
					projectedPoint: project(event.point || {}, plane),
					position: event.position
				}))
			};

			for (const row of data.rows) {
				if (row.type === "cycle") {
					const points = (row.points || [])
						.map(point => project(point, plane))
						.filter(Boolean);
					const projectedPoint = project(row.point || row.end || {}, plane) || points[points.length - 1];

					if (projectedPoint) {
						projected.cycles.push(Object.assign(Object.create(row), {
							projectedPoints: points,
							projectedPoint,
							projectedBounds: makePointSetBounds(points.length ? points : [projectedPoint]),
							labelCoordinateLine: getCachedPositionLine(row.end),
							labelHoverHtml: { row, position: row.end }
						}));
					}
				} else if (row.type === "tool") {
					const projectedPoint = project(row.point || {}, plane);

					if (projectedPoint) {
						projected.toolChanges.push(Object.assign(Object.create(row), {
							projectedPoint,
							labelHoverHtml: { row, tool: true }
						}));
					}
				} else if (row.type === "event") {
					const projectedPoint = project(row.point || {}, plane);

					if (projectedPoint) {
						projected.events.push(Object.assign(Object.create(row), {
							projectedPoint,
							labelCoordinateLine: makePlaneCoordinateLine(row.position || row.point, plane, data.options.humanFormat, data.options.trimLabelTrailingZeros !== false),
							labelHoverHtml: { row, position: row.position || row.point }
						}));
					}
				} else if (row.type !== "label") {
					const points = (row.points || [])
						.map(point => project(point, plane))
						.filter(Boolean);
					const end = points[points.length - 1];

					if (points.length >= 2) {
						projected.rows.push(Object.assign(Object.create(row), {
							projectedPoints: points,
							projectedEnd: end,
							projectedBounds: makePointSetBounds(points),
							startHoverHtml: { row, position: row.start, start: true },
							endHoverHtml: { row, position: row.end }
						}));
					}
				}
			}

			projectedPlaneCache.set(planeKey, projected);
			return projected;
		}

		function getVisibleProjectedData(projected, visibility) {
			const iso = Boolean(projected.plane && projected.plane.iso);
			const key = getVisibilityKey(visibility) + (iso ? "::" + isoGridMode : "");
			const cached = visibleSceneCache.get(projected);
			if (cached && cached.key === key) return cached;
			const visible = {
				key,
				rows: projected.rows.filter(row => isRowVisible(row, visibility)),
				cycles: projected.cycles.filter(row => isRowVisible(row, visibility)),
				toolChanges: projected.toolChanges.filter(row => isRowVisible(row, visibility)),
				events: projected.events.filter(row => isRowVisible(row, visibility)),
				positionEvents: (projected.positionEvents || []).filter(row => isRowVisible(row, visibility))
			};
			if (iso) {
				// The extents do not depend on the camera, so rotating reuses them.
				let extents = isoExtentsCache.get(key);
				if (!extents) {
					extents = { worldBox: makeIsoWorldBox(visible) };
					if (extents.worldBox && isoGridMode !== "box") {
						extents.gridOrigin = getIsoGridOrigin(isoGridMode);
						includeIsoOrigin(extents.worldBox, extents.gridOrigin);
					}
					isoExtentsCache.set(key, extents);
				}
				Object.assign(visible, extents);
				if (visible.worldBox) {
					// Fit the whole projected box so the plane grids are never cropped.
					visible.bounds = (projected.plane.free ? getFreeRotationBounds : getIsoBoxBounds)(visible.worldBox, projected.plane);
				}
			}
			if (!visible.bounds) visible.bounds = makeBounds(visible.rows, visible.cycles, visible.toolChanges, visible.events);
			visible.iso = iso;
			visibleSceneCache.set(projected, visible);
			return visible;
		}

		// WebGL draws the whole path, so only the Canvas renderer needs the rows in
		// view: index a scene when it first draws it.
		function getScenePathIndexes(scene) {
			if (scene.pathIndexes) return scene.pathIndexes;
			const { rows, cycles } = scene;
			// Isometric scenes are short-lived, so scanning is cheaper than indexing
			// every new angle.
			if (scene.iso) return scene.pathIndexes = { rows: { linear: true, rows }, cycles: { linear: true, rows: cycles } };
			try {
				return scene.pathIndexes = { rows: buildPathIndex(rows), cycles: buildPathIndex(cycles) };
			} catch (error) {
				// Keep Vision usable and expose the original failure in Developer Tools.
				// queryPathIndex recognises these row-only fallback nodes.
				console.error("KAIJU Vision spatial index build failed; using the safe linear fallback.", error);
				return scene.pathIndexes = { rows: { rows }, cycles: { rows: cycles } };
			}
		}

		// A packed R-tree groups neighbouring path bounds rather than adjacent source
		// rows. Entries retain their original index and are re-sorted before drawing,
		// preserving the authored paint order after a spatial query.
		function buildPathIndex(rows) {
			if (!rows.length) return undefined;
			const maxChildren = 32;
			const entries = rows.map((row, index) => ({ row, index, bounds: row.projectedBounds }));
			const hasUsableBounds = entry => entry.bounds && ["minX", "minY", "maxX", "maxY"].every(key => Number.isFinite(entry.bounds[key]));
			const boundedEntries = entries.filter(hasUsableBounds);
			const unboundedEntries = entries.filter(entry => !hasUsableBounds(entry));

			const makeBounds = items => {
				let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
				for (const item of items) {
					const itemBounds = item.bounds;
					minX = Math.min(minX, itemBounds.minX); minY = Math.min(minY, itemBounds.minY);
					maxX = Math.max(maxX, itemBounds.maxX); maxY = Math.max(maxY, itemBounds.maxY);
				}
				return { minX, minY, maxX, maxY };
			};
			const centre = (item, axis) => (item.bounds["min" + axis] + item.bounds["max" + axis]) / 2;
			const packLevel = (items, leaf) => {
				if (!items.length) return [];
				const nodeCount = Math.ceil(items.length / maxChildren);
				const sliceCount = Math.max(1, Math.ceil(Math.sqrt(nodeCount)));
				const sliceSize = Math.ceil(items.length / sliceCount);
				const xSorted = items.slice().sort((left, right) => centre(left, "X") - centre(right, "X"));
				const packed = [];

				for (let sliceStart = 0; sliceStart < xSorted.length; sliceStart += sliceSize) {
					const slice = xSorted.slice(sliceStart, sliceStart + sliceSize)
						.sort((left, right) => centre(left, "Y") - centre(right, "Y"));
					for (let start = 0; start < slice.length; start += maxChildren) {
						const children = slice.slice(start, start + maxChildren);
						packed.push(leaf
							? { entries: children, bounds: makeBounds(children) }
							: { children, bounds: makeBounds(children) });
					}
				}
				return packed;
			};

			let level = packLevel(boundedEntries, true);
			while (level.length > 1) level = packLevel(level, false);
			const tree = level[0];
			return { rows, tree, unboundedEntries, bounds: tree && tree.bounds };
		}

		function queryPathIndex(node, bounds, result = []) {
			if (!node) return result;
			if (node.linear) {
				for (const row of node.rows) {
					if (rowBoundsIntersect(row.projectedBounds, bounds)) result.push(row);
				}
				return result;
			}
			try {
				const maxX = bounds.minX + bounds.width;
				const maxY = bounds.minY + bounds.height;
				const containsTree = node.bounds
					&& bounds.minX <= node.bounds.minX && maxX >= node.bounds.maxX
					&& bounds.minY <= node.bounds.minY && maxY >= node.bounds.maxY;
				if (containsTree) {
					result.push(...node.rows);
					return result;
				}

				const matches = node.unboundedEntries.slice();
				const visit = current => {
					if (!current || !rowBoundsIntersect(current.bounds, bounds)) return;
					if (current.entries) {
						for (const entry of current.entries) {
							if (rowBoundsIntersect(entry.bounds, bounds)) matches.push(entry);
						}
						return;
					}
					for (const child of current.children) visit(child);
				};
				visit(node.tree);
				matches.sort((left, right) => left.index - right.index);
				result.push(...matches.map(entry => entry.row));
				return result;
			} catch (error) {
				console.error("KAIJU Vision spatial index query failed; using the safe linear fallback.", error);
				for (const row of node.rows || []) {
					if (rowBoundsIntersect(row.projectedBounds, bounds)) result.push(row);
				}
				return result;
			}
		}

		function makePointSetBounds(points) {
			let minX = Infinity;
			let maxX = -Infinity;
			let minY = Infinity;
			let maxY = -Infinity;

			for (const point of points || []) {
				if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
					continue;
				}

				minX = Math.min(minX, point.x);
				maxX = Math.max(maxX, point.x);
				minY = Math.min(minY, point.y);
				maxY = Math.max(maxY, point.y);
			}

			return minX === Infinity
				? undefined
				: { minX, maxX, minY, maxY };
		}

		function expandBounds(bounds, padding) {
			return {
				minX: bounds.minX - padding,
				minY: bounds.minY - padding,
				width: bounds.width + padding * 2,
				height: bounds.height + padding * 2
			};
		}

		function rowBoundsIntersect(rowBounds, bounds) {
			if (!rowBounds) {
				return true;
			}

			return rowBounds.maxX >= bounds.minX
				&& rowBounds.minX <= bounds.minX + bounds.width
				&& rowBounds.maxY >= bounds.minY
				&& rowBounds.minY <= bounds.minY + bounds.height;
		}

		function makeBounds(rows, cycles, toolChanges, events) {
			let minX = Infinity;
			let maxX = -Infinity;
			let minY = Infinity;
			let maxY = -Infinity;
			let hasPoint = false;

			const includePoint = point => {
				if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
					return;
				}

				hasPoint = true;
				minX = Math.min(minX, point.x);
				maxX = Math.max(maxX, point.x);
				minY = Math.min(minY, point.y);
				maxY = Math.max(maxY, point.y);
			};

			for (const row of rows) {
				for (const point of row.projectedPoints) {
					includePoint(point);
				}
			}

			for (const cycle of cycles) {
				if (cycle.projectedPoints && cycle.projectedPoints.length) {
					for (const point of cycle.projectedPoints) {
						includePoint(point);
					}
				} else {
					includePoint(cycle.projectedPoint);
				}
			}

			for (const toolChange of toolChanges) {
				includePoint(toolChange.projectedPoint);
			}

			for (const event of events) {
				includePoint(event.projectedPoint);
			}

			if (!hasPoint) {
				return { minX: -10, minY: -10, width: 20, height: 20 };
			}

			const span = Math.max(maxX - minX, maxY - minY);
			// A single place gets a view one unit wide.
			const pad = span < 0.001 ? 0.5 : span * 0.08;

			return {
				minX: minX - pad,
				minY: minY - pad,
				width: maxX - minX + pad * 2,
				height: maxY - minY + pad * 2
			};
		}

		function getFitHeight(bounds, viewportAspect = 1) {
			const aspect = Math.max(0.000001, Number(viewportAspect) || 1);
			return Math.max(bounds.height, bounds.width / aspect);
		}

		function getDualViewFitHeight(viewportAspect = 1) {
			const visibility = getVisibilityState();
			return getDualPlanePair(sharedAxis).reduce((largestFitHeight, planeKey) => {
				const projected = getProjectedPlaneData(planeKey, planes[planeKey] || planes.xz);
				const visible = getVisibleProjectedData(projected, visibility);
				return Math.max(largestFitHeight, getFitHeight(visible.bounds, viewportAspect));
			}, 0);
		}

		function getZoomFitHeight(bounds, viewportAspect = 1) {
			return dualView ? getDualViewFitHeight(viewportAspect) : getFitHeight(bounds, viewportAspect);
		}

		function zoomBounds(bounds, viewportAspect = 1, plane = planes[getPrimaryPlaneKey()] || planes.xz, fitHeight = getZoomFitHeight(bounds, viewportAspect)) {
			const centerX = bounds.minX + bounds.width / 2;
			const centerY = bounds.minY + bounds.height / 2;
			const aspect = Math.max(0.000001, Number(viewportAspect) || 1);
			const fitWidth = fitHeight * aspect;
			const width = fitWidth / zoom;
			const height = fitHeight / zoom;
			const pan = getProjectedPan(plane);

			return {
				minX: centerX + pan.x - width / 2,
				minY: centerY + pan.y - height / 2,
				width,
				height
			};
		}

		function isPointNearBounds(point, bounds, padding) {
			return point
				&& point.x >= bounds.minX - padding
				&& point.x <= bounds.minX + bounds.width + padding
				&& point.y >= bounds.minY - padding
				&& point.y <= bounds.minY + bounds.height + padding;
		}

		// A view is at least 0.001 units high, and higher where coordinates are large: SVG
		// holds them in 32 bits, and closer up its marks would leave the path.
		function limitZoom(value) {
			for (const viewKey of dualView ? ["primary", "secondary"] : ["primary"]) {
				const { fitBounds, fitHeight } = viewStateByKey.get(viewKey) || {};
				if (!fitBounds) continue;
				const { minX, minY, width, height } = fitBounds;
				const farthest = Math.max(Math.abs(minX), Math.abs(minX + width), Math.abs(minY), Math.abs(minY + height));
				value = Math.min(value, fitHeight / Math.max(0.001, farthest * 0.0003));
			}
			return Math.max(1, value);
		}

		// -1 for a wheel turned up, 1 for down and 0 for a swipe sideways. Some systems
		// report a wheel turned with Shift as sideways.
		function getWheelDirection({ deltaX, deltaY, shiftKey }) {
			return Math.sign(deltaY || (shiftKey ? deltaX : 0));
		}

		function setZoom(nextZoom, event, viewKey = "primary") {
			const state = viewStateByKey.get(viewKey);
			const targetViewer = viewKey === "secondary" ? secondaryViewer : viewer;
			const planeKey = viewKey === "secondary" ? getSecondaryPlaneKey() : getPrimaryPlaneKey();
			const plane = planes[planeKey] || planes.xz;
			if (!state || !state.fitBounds) {
				zoom = limitZoom(nextZoom);
				zoomLabel.textContent = Math.round(zoom * 100) + "%";
				saveViewport();
				render();
				return;
			}

			const rect = targetViewer.getBoundingClientRect();
			const viewportAspect = Math.max(1, rect.width) / Math.max(1, rect.height);
			const fitHeight = state.fitHeight || getZoomFitHeight(state.fitBounds, viewportAspect);
			const oldBounds = zoomBounds(state.fitBounds, viewportAspect, plane, fitHeight);
			const oldZoom = zoom;
			zoom = limitZoom(nextZoom);

			if (event && oldZoom !== zoom) {
				const ratioX = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
				const ratioY = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
				const anchorX = oldBounds.minX + ratioX * oldBounds.width;
				const anchorY = oldBounds.minY + ratioY * oldBounds.height;
				const fitWidth = fitHeight * viewportAspect;
				const newWidth = fitWidth / zoom;
				const newHeight = fitHeight / zoom;
				const newMinX = anchorX - ratioX * newWidth;
				const newMinY = anchorY - ratioY * newHeight;
				const fitCenterX = state.fitBounds.minX + state.fitBounds.width / 2;
				const fitCenterY = state.fitBounds.minY + state.fitBounds.height / 2;
				setProjectedPan(plane, {
					x: newMinX + newWidth / 2 - fitCenterX,
					y: newMinY + newHeight / 2 - fitCenterY
				});
			}

			zoomLabel.textContent = Math.round(zoom * 100) + "%";
			saveViewport();
			render();
		}

		function resetView() {
			zoom = 1;
			worldPan = { x: 0, y: 0, z: 0 };
			zoomLabel.textContent = "100%";
			saveViewport();
			render();
		}

		// As much as a drawing's place can need at any zoom, without the last digits' noise.
		function round(value) {
			return Number(Number(value).toPrecision(10));
		}

		// As MetaHumanFormat's formatHumanNumber, except that labels can drop the zeros.
		function formatAxisNumber(value, humanFormat, trimTrailingZeros = false) {
			const { minimumDecimalPlaces: minimum = 3, maximumDecimalPlaces = 3 } = humanFormat || {};
			const [whole, decimals = ""] = Number(value).toFixed(Math.max(minimum, maximumDecimalPlaces)).replace(/^-(?=[0.]+$)/, "").split(".");
			return whole + "." + decimals.replace(/0+$/, "").padEnd(trimTrailingZeros ? 0 : minimum, "0");
		}

		function svgEscape(value) {
			return String(value)
				.replace(/&/g, "&amp;")
				.replace(/</g, "&lt;")
				.replace(/>/g, "&gt;")
				.replace(/"/g, "&quot;");
		}

		// Each pane fills whole screen pixels: a stretched canvas has blurred, dimmer lines.
		function sizeViewer() {
			const rect = viewerSlot.getBoundingClientRect();
			viewerSlot._size = rect.width + "x" + rect.height;
			const ratio = window.devicePixelRatio || 1;
			const [width, height] = [rect.width, rect.height].map(size => Math.max(1, Math.floor(size * ratio + 0.05)));
			const gap = Math.max(1, Math.round(ratio)), pane = Math.max(1, Math.floor((width - gap) / 2));
			viewerGrid.style.width = (dualView ? pane * 2 + gap : width) / ratio + "px";
			viewerGrid.style.height = height / ratio + "px";
			viewerGrid.style.gridTemplateColumns = dualView ? "repeat(2, " + pane / ratio + "px)" : "";
			viewerGrid.style.gap = dualView ? gap / ratio + "px" : "";
			placeMarkerLegend();
		}

		// A canvas's size in screen pixels. The browser's own rounding of its size is let go.
		function getCanvasPixels({ width, height }) {
			const ratio = window.devicePixelRatio || 1;
			return { ratio, width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
		}

		function makePlaybackCheckpoints() {
			if (!playback) return new Map();
			const checkpoints = new Map([[0, new Map(Object.entries(playback.initialMacroValues))]]);
			const values = new Map(Object.entries(playback.initialMacroValues));
			for (let index = 0; index < playback.entries.length; index++) {
				applyPlaybackChanges(values, playback.entries[index].macroChanges);
				if ((index + 1) % 200 === 0) checkpoints.set(index + 1, new Map(values));
			}
			return checkpoints;
		}

		function applyPlaybackChanges(values, changes, reverse = false) {
			for (const change of changes || []) {
				const value = reverse ? change.previous : change.current;
				if (Number.isFinite(value)) values.set(change.macro, value);
				else values.delete(change.macro);
			}
		}

		function makePlaybackPrecisionCheckpoints() {
			if (!playback) return new Map();
			const checkpoints = new Map([[0, new Map()]]);
			const precisions = new Map();
			for (let index = 0; index < playback.entries.length; index++) {
				applyPlaybackDisplayPrecisionChanges(precisions, playback.entries[index].macroDisplayPrecisionChanges);
				if ((index + 1) % 200 === 0) checkpoints.set(index + 1, new Map(precisions));
			}
			return checkpoints;
		}

		function applyPlaybackDisplayPrecisionChanges(precisions, changes) {
			for (const change of changes || []) {
				precisions.set(change.macro, Math.max(0, Math.min(6, Number(change.precision) || 0)));
			}
		}

		const playbackCheckpoints = makePlaybackCheckpoints();
		const playbackPrecisionCheckpoints = makePlaybackPrecisionCheckpoints();

		function restorePlaybackMacroValues(cursor) {
			if (!playback) return;
			if (cursor === playback.restoredCursor + 1) {
				applyPlaybackChanges(playback.macroValues, playback.entries[cursor].macroChanges);
				applyPlaybackDisplayPrecisionChanges(playback.macroDisplayPrecisions, playback.entries[cursor].macroDisplayPrecisionChanges);
				playback.restoredCursor = cursor;
				return;
			}
			playback.restoredCursor = cursor;
			const completedEntries = cursor + 1;
			const checkpointIndex = Math.floor(completedEntries / 200) * 200;
			const checkpoint = playbackCheckpoints.get(checkpointIndex) || playbackCheckpoints.get(0);
			const precisionCheckpoint = playbackPrecisionCheckpoints.get(checkpointIndex) || playbackPrecisionCheckpoints.get(0);
			playback.macroValues = new Map(checkpoint);
			playback.macroDisplayPrecisions = new Map(precisionCheckpoint);
			for (let index = checkpointIndex; index < completedEntries; index++) {
				applyPlaybackChanges(playback.macroValues, playback.entries[index].macroChanges);
				applyPlaybackDisplayPrecisionChanges(playback.macroDisplayPrecisions, playback.entries[index].macroDisplayPrecisionChanges);
			}
		}

		function updatePlaybackPanel() {
			if (!playback || !playback.active) return;
			const entry = playback.entries[playback.cursor];
			const showTrace = analysisModeSelect.value === "trace" && lineDataSelect.value === "trace";
			playbackPosition.textContent = "Event " + (playback.cursor + 1) + " / " + playback.entries.length;
			playbackScrubber.value = String(playback.cursor + 1);
			markPlaybackTool();
			// Always five lines, where there are so many, so that the drawing keeps its height.
			const start = Math.max(0, Math.min(playback.cursor - 2, playback.entries.length - 5));
			playbackContext.innerHTML = playback.entries.slice(start, start + 5).map((contextEntry, offset) => {
				const index = start + offset;
				const isOutputLine = showTrace && Number.isFinite(contextEntry.decompositionLineNumber);
				const lineNumber = isOutputLine
					? contextEntry.decompositionLineNumber
					: contextEntry.external ? contextEntry.external.name + ":" + (contextEntry.external.lineNumber + 1) : Number(contextEntry.lineNumber) + 1;
				const external = contextEntry.external ? ' data-external-uri="' + escapeAttribute(contextEntry.external.uri) + '" data-external-line="' + contextEntry.external.lineNumber + '"' : '';
				const code = showTrace ? (contextEntry.traceLine || contextEntry.sourceLine) : contextEntry.sourceLine;
				const tool = playback.tools.find(({ start, to }) => index >= start && index < to);
				const color = tool && tool.color ? ' style="--tool-color:' + escapeAttribute(boostToolColor(tool.color)) + '"' : "";
				return '<div class="playback-context-line' + (index === playback.cursor ? ' current' : '') + '"' + color + ' data-source-line="' + contextEntry.lineNumber + '"' + external + ' title="Open ' + (contextEntry.external ? escapeAttribute(contextEntry.external.name) + ', line ' + (contextEntry.external.lineNumber + 1) : 'source line ' + (Number(contextEntry.lineNumber) + 1)) + '"><span>' + (isOutputLine ? 'T' : 'S') + svgEscape(lineNumber) + '</span><code>' + svgEscape(code || '') + '</code>'
					+ (index === playback.cursor && tool ? '<span>' + svgEscape([tool.tool, tool.name].filter(Boolean).join(" · ")) + '</span>' : "") + '</div>';
			}).join("");
			if (!playbackMacroPanel.classList.contains("open")) return;
			const aliases = new Map((data.macroVariables || []).map(variable => [variable.macro, variable.label]));
			const macroLastUpdates = playbackMacroSortMode === "recent" ? getPlaybackMacroLastUpdates() : new Map();
			const values = [...playback.macroValues.entries()].filter(([, value]) => Number.isFinite(value)).sort(([left], [right]) => {
				if (playbackMacroSortMode === "recent") {
					const updateDifference = (macroLastUpdates.get(right) ?? -1) - (macroLastUpdates.get(left) ?? -1);
					if (updateDifference) return updateDifference;
				}
				return left.localeCompare(right, undefined, { numeric: true });
			});
			playbackMacroValues.innerHTML = values.length
				? values.map(([macro, value]) => '<tr><td><code>' + svgEscape(macro) + '</code></td><td title="' + escapeAttribute(aliases.get(macro) || '') + '">' + svgEscape(aliases.get(macro) || '—') + '</td><td><code>' + svgEscape(formatPlaybackMacroValue(value, playback.macroDisplayPrecisions.get(macro))) + '</code></td></tr>').join("")
				: '<tr><td class="note" colspan="3">No resolved macro values yet.</td></tr>';
		}

		function formatPlaybackMacroValue(value, explicitPrecision) {
			const numericValue = Number(value);
			if (!Number.isFinite(numericValue)) return String(value);
			const decimalPlaces = Math.max(3, Math.min(6, Number(explicitPrecision) || 0));
			let formatted = numericValue.toFixed(decimalPlaces);
			if (!data.options.playbackMacroSignificantFiguresOnly) return numericValue === 0 ? (0).toFixed(decimalPlaces) : formatted;
			while (formatted.includes(".") && formatted.endsWith("0")) formatted = formatted.slice(0, -1);
			if (formatted.endsWith(".")) formatted = formatted.slice(0, -1);
			return formatted === "-0" ? "0" : formatted;
		}

		function getPlaybackMacroLastUpdates() {
			if (!playback.macroUpdateIndexes) {
				playback.macroUpdateIndexes = new Map();
				playback.entries.forEach((entry, index) => {
					for (const change of entry.macroChanges || []) {
						if (!playback.macroUpdateIndexes.has(change.macro)) playback.macroUpdateIndexes.set(change.macro, []);
						playback.macroUpdateIndexes.get(change.macro).push(index);
					}
				});
			}
			const lastUpdates = new Map();
			for (const [macro, indexes] of playback.macroUpdateIndexes) {
				let low = 0, high = indexes.length;
				while (low < high) {
					const middle = (low + high) >>> 1;
					if (indexes[middle] <= playback.cursor) low = middle + 1; else high = middle;
				}
				if (low) lastUpdates.set(macro, indexes[low - 1]);
			}
			return lastUpdates;
		}

		// The events each tool works in: { tool, color, name, start, from, to, seconds },
		// from start, its tool change, to the next one. The first also has the events
		// before it (from). The name is the comment on the tool's line, or on an N line
		// since the last cut.
		function getPlaybackTools(rows, entryCount, steps) {
			const tools = [];
			let change, note = "";
			for (const row of rows) {
				if (!Number.isFinite(row.executionIndex)) continue;
				if (row.type === "label") note = row.comment || note;
				if (row.type === "tool") change = row;
				if (row.type !== "motion" && row.type !== "cycle") continue;
				const last = tools[tools.length - 1], tool = row.tool || "";
				if (!last || last.tool !== tool) {
					const changed = change && change.tool === tool ? change : undefined;
					const comment = String(changed && changed.sourceLine || "").match(/[(]([^()]+)[)]/);
					const start = (changed || row).executionIndex;
					tools.push({ tool, color: row.toolColor, start, from: last ? start : 0, to: entryCount, seconds: 0,
						name: (comment ? comment[1] : note.replace(/[()]/g, "")).trim() });
					if (last) last.to = tools[tools.length - 1].from;
				}
				if (row.type === "cycle" || row.motionCode !== 0) note = "";
			}
			let current = 0;
			for (const [index, , seconds] of steps) {
				while (current < tools.length && index >= tools[current].to) current++;
				if (tools[current]) tools[current].seconds += seconds || 0;
			}
			return tools;
		}

		function renderPlaybackTools() {
			playback.tools = getPlaybackTools(data.rows, playback.entries.length, data.playback.steps || []);
			playbackTools.hidden = playback.tools.length < 2;
			if (playbackTools.hidden) return;
			playbackTools.innerHTML = playback.tools.map(({ tool, color, name, from, to, seconds }) =>
				'<button type="button" tabindex="-1" data-from="' + from + '" style="flex-grow:' + (to - from) + ';--tool-color:' + escapeAttribute(color ? boostToolColor(color) : "#888888")
				+ '" title="' + escapeAttribute([tool || "No tool", name, formatPlaybackTime(seconds)].filter(Boolean).join(" · ")) + '"><span>' + svgEscape(tool || "No tool") + '</span></button>').join("");
		}

		function markPlaybackTool() {
			for (const [index, button] of [...playbackTools.children || []].entries()) {
				const { from, to } = playback.tools[index];
				button.setAttribute("aria-current", String(playback.cursor >= from && playback.cursor < to));
			}
		}

		function setPlaybackMacroDockOpen(isOpen) {
			playbackMacroPanel.classList.toggle("open", isOpen);
			document.body.classList.toggle("playback-macros-open", isOpen);
			playbackMacrosToggle.setAttribute("aria-expanded", String(isOpen));
			if (isOpen) updatePlaybackPanel();
			render();
		}

		// progress is the place within the entry that real-time playback has reached.
		// Without it the entry is done.
		function setPlaybackCursor(nextCursor, progress) {
			if (!playback) return;
			const next = Math.max(0, Math.min(playback.entries.length - 1, Math.round(nextCursor)));
			if (next === playback.cursor && !progress && !playback.progress) return;
			const moved = next !== playback.cursor;
			playback.progress = progress;
			if (!progress) playback.clock = undefined;
			if (moved) {
				playback.cursor = next;
				restorePlaybackMacroValues(next);
				updatePlaybackPanel();
				updateVirtualTable(false);
			}
			updatePlaybackTime();
			render();
		}

		// What real-time playback spends time on: { entry, row, rows, fraction, seconds,
		// start }. A move has its row. Waiting has the row it waits at the start
		// (fraction 0) or end (1) of, if its block moves. rows are the block's earlier
		// moves. seconds is null where unknown. Only the isolated lines' steps.
		function getPlaybackSteps() {
			if (playback.steps && playback.stepsFilter === lineFilter) return playback.steps;
			if (!playback.rowsByEntry) {
				playback.rowsByEntry = new Map();
				for (const row of data.rows) {
					if (row.type === "label" || !Number.isFinite(row.executionIndex)) continue;
					if (!playback.rowsByEntry.has(row.executionIndex)) playback.rowsByEntry.set(row.executionIndex, []);
					playback.rowsByEntry.get(row.executionIndex).push(row);
				}
			}
			const steps = [];
			let start = 0, untimed = 0, entry, moves, next;
			for (const [index, isMotion, seconds, callLines] of data.playback.steps) {
				if (index !== entry) {
					entry = index;
					moves = (playback.rowsByEntry.get(index) || []).filter(row => row.type === "motion");
					next = 0;
				}
				const row = isMotion ? moves[next++] : moves[next - 1] || moves[0];
				if (lineFilter && !isPlaybackEntryOnLines(index, callLines)) continue;
				const rows = row ? moves.slice(0, moves.indexOf(row)) : [];
				steps.push({ entry: index, row, rows, fraction: isMotion ? undefined : next ? 1 : 0, seconds, start });
				if (seconds === null) untimed++;
				else start += seconds;
			}
			playback.stepsFilter = lineFilter;
			playback.clock = undefined;
			return playback.steps = Object.assign(steps, { total: start, untimed });
		}

		function isPlaybackEntryOnLines(index, callLines) {
			const { lineNumber, external } = playback.entries[index];
			return isRowOnLines({ lineNumber: lineNumber + 1, external, callLines }, lineFilter);
		}

		// The entry playback stops at.
		function getPlaybackEnd() {
			const steps = getPlaybackSteps();
			return lineFilter && steps.length ? steps[steps.length - 1].entry : playback.entries.length - 1;
		}

		// The next entry of the program, or of the isolated lines, macro lines too.
		function getNextPlaybackEntry() {
			const end = getPlaybackEnd();
			let next = playback.cursor + 1;
			if (lineFilter) {
				playback.callLinesByEntry ||= new Map(data.playback.steps.map(([index, , , callLines]) => [index, callLines]));
				while (next < end && !isPlaybackEntryOnLines(next, playback.callLinesByEntry.get(next))) next++;
			}
			return Math.min(next, end);
		}

		// The first step after the cursor's entry.
		function findPlaybackStep(steps, cursor) {
			let low = 0, high = steps.length;
			while (low < high) {
				const middle = (low + high) >>> 1;
				if (steps[middle].entry <= cursor) low = middle + 1;
				else high = middle;
			}
			return low;
		}

		function advancePlayback(now) {
			if (!playback.playing || !playback.active) return;
			playback.frame = window.requestAnimationFrame(advancePlayback);
			const steps = getPlaybackSteps();
			// A hidden tab gets no frames; don't jump ahead when it is shown.
			let left = Math.min(0.25, Math.max(0, (now - playback.frameTime) / 1000));
			playback.frameTime = now;
			if (!playback.clock) playback.clock = { index: findPlaybackStep(steps, playback.cursor), fraction: 0 };
			const clock = playback.clock;
			while (clock.index < steps.length) {
				const seconds = steps[clock.index].seconds;
				const duration = seconds === null ? PLAYBACK_STEP_SECONDS : seconds / Number(playbackSpeed.value);
				const needed = duration * (1 - clock.fraction);
				if (left < needed) {
					clock.fraction += left / duration;
					break;
				}
				left -= needed;
				clock.index++;
				clock.fraction = 0;
			}
			if (clock.index >= steps.length) {
				setPlaybackPlaying(false);
				setPlaybackCursor(getPlaybackEnd());
				return;
			}
			const step = steps[clock.index];
			setPlaybackCursor(step.entry, { step, fraction: step.fraction === undefined ? clock.fraction : step.fraction, elapsed: step.start + (step.seconds || 0) * clock.fraction });
		}

		function updatePlaybackTime() {
			if (!playback || !playback.active) return;
			const steps = getPlaybackSteps();
			const next = steps[findPlaybackStep(steps, playback.cursor)];
			const elapsed = playback.progress ? playback.progress.elapsed : next ? next.start : steps.total;
			playbackTime.textContent = formatPlaybackTime(elapsed) + " / " + formatPlaybackTime(steps.total) + (steps.untimed ? " + ?" : "");
			playbackTime.title = "Chronoblade time" + (steps.untimed ? ". " + steps.untimed + " moves or events have no known time; each plays as one step." : "");
		}

		function formatPlaybackTime(seconds) {
			const whole = Math.floor(seconds + 0.0001);
			const pad = value => String(value).padStart(2, "0");
			const hours = Math.floor(whole / 3600);
			return (hours ? hours + ":" + pad(Math.floor(whole / 60) % 60) : Math.floor(whole / 60)) + ":" + pad(whole % 60);
		}

		// The part of a row's path done at a fraction of its length.
		function getPlaybackPath(row, fraction) {
			const points = (row.points || []).filter(point => point);
			if (fraction >= 1 || points.length < 2) return points;
			const lengths = points.slice(1).map((point, index) => Math.hypot((point.x || 0) - (points[index].x || 0), (point.y || 0) - (points[index].y || 0), (point.z || 0) - (points[index].z || 0)));
			let left = lengths.reduce((total, length) => total + length, 0) * fraction;
			const path = [points[0]];
			for (let index = 0; index < lengths.length; index++) {
				if (left < lengths[index]) {
					const ratio = left / lengths[index];
					const mix = axis => (points[index][axis] || 0) + ((points[index + 1][axis] || 0) - (points[index][axis] || 0)) * ratio;
					path.push({ x: mix("x"), y: mix("y"), z: mix("z"), ...(Number.isFinite(points[index].s) ? { s: mix("s") } : {}) });
					break;
				}
				left -= lengths[index];
				path.push(points[index + 1]);
			}
			return path;
		}

		// The current block's path so far, which the retained path leaves out.
		function renderPlaybackProgress(plane, visibility, colorBy, lineScale) {
			const progress = playback && playback.active && playback.progress;
			if (!progress || !progress.step.row) return "";
			const moves = [...progress.step.rows.map(row => [row, 1]), [progress.step.row, progress.fraction]];
			return moves.filter(([row]) => isRowVisible(row, visibility)).map(([row, fraction]) => {
				const points = getPlaybackPath(row, fraction).map(point => project(point, plane)).filter(Boolean);
				return points.length < 2 ? "" : '<polyline fill="none" vector-effect="non-scaling-stroke" stroke="' + escapeAttribute(getMotionStrokeColor(row, colorBy)) + '" stroke-width="' + (row.motionCode === 0 ? 1.1 : 1.4) * lineScale + '"' + (row.motionCode === 0 ? ' stroke-dasharray="8 6"' : '') + ' points="' + points.map(point => point.x + "," + point.y).join(" ") + '" />';
			}).join("");
		}

		function setPlaybackPlaying(playing) {
			if (!playback || !playback.active) return;
			if (playing && !playback.playing && !playback.progress && playback.cursor >= getPlaybackEnd()) setPlaybackCursor(0);
			playback.playing = playing;
			playbackPlay.textContent = playing ? "Pause" : "Play";
			if (playback.timer) window.clearInterval(playback.timer);
			playback.timer = undefined;
			if (playback.frame) window.cancelAnimationFrame(playback.frame);
			playback.frame = undefined;
			if (playing && Number(playbackSpeed.value)) {
				playback.frameTime = performance.now();
				playback.frame = window.requestAnimationFrame(advancePlayback);
			} else if (playing) {
				playback.timer = window.setInterval(() => {
					if (playback.cursor >= getPlaybackEnd()) {
						setPlaybackPlaying(false);
						return;
					}
					setPlaybackCursor(getNextPlaybackEntry());
				}, PLAYBACK_STEP_SECONDS * 1000);
			}
		}

		function startPlayback() {
			if (!playback) {
				vscode.postMessage({ type: "startVisionPlayback" });
				return;
			}
			playback.active = true;
			playbackPanel.classList.add("open");
			playbackToggle.textContent = "■";
			playbackToggle.classList.add("stop");
			playbackToggle.title = "Exit playback";
			playbackToggle.setAttribute("aria-label", "Exit playback");
			playbackScrubber.max = String(playback.entries.length);
			setMeasuring(false);
			measureToggle.disabled = true;
			restorePlaybackMacroValues(playback.cursor);
			renderPlaybackTools();
			updatePlaybackPanel();
			updatePlaybackTime();
			playbackCode.focus();
			render();
			setPlaybackPlaying(false);
		}

		function render() {
			if (renderPending) return;
			renderPending = true;
			window.requestAnimationFrame(() => {
				renderPending = false;
				renderFrame();
			});
		}

		function renderFrame() {
			// A frame drawn during a drag, such as playback's, is drawn where the drag has got to.
			if (dragState && dragState.pendingProjectedPan) setProjectedPan(dragState.plane, dragState.pendingProjectedPan, dragState.startWorldPan);
			if (playback && playback.active) {
				playback.currentMotionIndex = getCurrentPlaybackMotionIndex(playback);
				if (playback.progress && playback.motionIndexByExecutionIndex.has(playback.cursor)) playback.currentMotionIndex--;
			}
			// Projecting the whole path again for each angle would be too slow to follow the mouse.
			if (dragState && dragState.rotated && previewIsoRotation()) {
				// The position is the same from any angle.
				if (playback && playback.active) updatePlaybackPositionReadout(getCurrentPlaybackPosition(getProjectedPlaneData("iso_pn", planes.iso_pn)));
				return;
			}
			sizeViewer();
			dualFitUnitsPerPixel = undefined;
			if (dualView) {
				const visibility = getVisibilityState();
				dualFitUnitsPerPixel = Math.max(...getDualPlanePair(sharedAxis).map((planeKey, i) => {
					const rect = (i ? secondaryViewer : viewer).getBoundingClientRect();
					const scene = getVisibleProjectedData(getProjectedPlaneData(planeKey, planes[planeKey]), visibility);
					return Math.max(scene.bounds.width / Math.max(1, rect.width), scene.bounds.height / Math.max(1, rect.height));
				}));
			}
			renderViewport(viewer, getPrimaryPlaneKey(), "primary");
			if (dualView) renderViewport(secondaryViewer, getSecondaryPlaneKey(), "secondary");
			// A saved zoom can be too close for this report.
			if (limitZoom(zoom) < zoom) setZoom(zoom);
		}

		function renderViewport(viewerElement, planeKey, viewKey) {
			const plane = planes[planeKey] || planes.xz;
			const visibility = getVisibilityState();
			const visibilityKey = getVisibilityKey(visibility);
			const projected = getProjectedPlaneData(planeKey, plane);
			const visible = getVisibleProjectedData(projected, visibility);
			const rows = visible.rows;
			const cycles = visible.cycles;
			const toolChanges = visible.toolChanges;
			const events = visible.events;
			const viewerRect = viewerElement.getBoundingClientRect();
			const fitBounds = visible.bounds;
			const viewportAspect = Math.max(1, viewerRect.width) / Math.max(1, viewerRect.height);
			const fitHeight = dualView && dualFitUnitsPerPixel ? dualFitUnitsPerPixel * Math.max(1, viewerRect.height) : getZoomFitHeight(fitBounds, viewportAspect);
			const bounds = zoomBounds(fitBounds, viewportAspect, plane, fitHeight);
			viewStateByKey.set(viewKey, { fitBounds, fitHeight, bounds, planeKey });
			if (viewKey === "primary") { currentFitBounds = fitBounds; currentBounds = bounds; }
			const playbackActive = playback && playback.active;
			const showLabels = labelsInput.checked && !playbackActive;
			const showWcsNumbers = wcsNumbersInput.checked && !playbackActive;
			const showEndpoints = endpointsInput.checked && !playbackActive;
			const showZeroLines = zeroLinesInput.checked;
			const showGrid = gridInput.checked && !plane.iso;
			const gridSize = normalizeGridSize(gridSizeInput.value);
			const colorBy = getPathColoring();
			if (viewKey === "primary") updateDepthKey(colorBy);
			const unitsPerPixel = bounds.height / Math.max(1, viewerRect.height);
			const labelFontSize = unitsPerPixel * data.options.labelFontSize;
			const compassSize = unitsPerPixel * data.options.compassSize;
			const compassOffsetX = unitsPerPixel * data.options.compassOffsetX;
			const compassOffsetY = unitsPerPixel * data.options.compassOffsetY;
			const compassTextSize = unitsPerPixel * data.options.compassSize * 0.16;
			const endpointSize = unitsPerPixel * data.options.endpointSize;
			const arrowSize = unitsPerPixel * 8 * data.options.arrowSize;
			const endpointLabelOutline = unitsPerPixel * 4;
			const lineScale = data.options.lineThickness;

			if (viewKey === "primary" && visibilityKey !== currentTableVisibilityKey) {
				currentTableVisibilityKey = visibilityKey;
				currentTableRows = data.rows.filter(row => row.type === "label" || isRowVisible(row, visibility));
				updateVirtualTable(true);
			}

			const link = playback && playback.active ? undefined : getSceneLink(visible);
			if (viewKey === "primary") updateLinkReadout(link);
			if (!rows.length && !cycles.length && !toolChanges.length && !events.length) {
				viewerElement.innerHTML = '<p class="empty" style="padding: 16px;">No drawable moves found for the selected plane.</p>';
				return;
			}

			const svgId = viewKey === "primary" ? "vision-svg" : "vision-svg-secondary";
			const canvasId = viewKey === "primary" ? "vision-canvas" : "vision-canvas-secondary";
			let canvas = document.getElementById(canvasId);
			if (!canvas) {
				viewerElement.innerHTML = '<svg class="vision-iso-grid" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" aria-hidden="true"></svg><canvas id="' + canvasId + '" class="vision-canvas"></canvas><div class="vision-overlay-host"></div><svg class="vision-marks" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>';
				canvas = document.getElementById(canvasId);
			}
			const webgl = data.options.renderer !== "canvas" && getWebglRenderer(canvas);
			const gpuDots = Boolean(webgl && !webgl.lost);
			const zoomBucket = getZoomBucket(zoom);
			const rotating = Boolean(dragState && dragState.rotated);
			const labelContext = { planeKey, plane, visibilityKey, showLabels, showWcsNumbers, showEndpoints, gpuDots, zoomBucket, viewportAspect, fitBounds, fitHeight, viewerSize: Math.max(1, viewerRect.height), rows, cycles, toolChanges, events };
			const labelEntry = playbackActive || rotating ? makeEmptyLabelEntry() : getLabelEntry(labelContext);
			currentLabelEntryByViewer.set(viewerElement, labelEntry);
			if (viewKey === "primary") currentLabelEntry = labelEntry;
			if (!playbackActive && labelEntry.key === makeLabelCacheKey(labelContext) && !(plane.iso && largeProgram) && !plane.free) scheduleLabelCachePrewarm(labelContext);
			// Labels are laid out for a zoom level; keep their size on screen between levels.
			const labelScale = labelEntry.unitsPerPixel ? unitsPerPixel / labelEntry.unitsPerPixel : 1;
			const visibleLabelTargets = playbackActive || rotating ? [] : scaleLabelTargets(queryLabelCacheEntry(labelEntry, bounds, Math.max(labelEntry.mergeDistance, labelEntry.labelSize * 8 * labelScale)), labelScale);
			const drawBounds = expandBounds(bounds, Math.max(unitsPerPixel * 48, labelEntry.mergeDistance));
			const currentPlaybackDot = getCurrentPlaybackDot(projected);
			// The unrolled cylinder leaves out every other move.
			const positions = plane.v === "s" && playback && playback.active ? getProjectedPlaneData("iso_pn", planes.iso_pn) : projected;
			if (viewKey === "primary") updatePlaybackPositionReadout(getCurrentPlaybackPosition(positions));
			const labelsAndMarkers = layoutPointLabels(visibleLabelTargets, { labelSize: labelFontSize, labelOffset: unitsPerPixel * data.options.labelOffset, compass: getCompassBox(bounds, compassSize, compassOffsetX, compassOffsetY), dots: visibleLabelTargets.length ? getDotsWithin(labelEntry.dots, bounds, endpointSize) : [] })
				.map(target => renderPointLabel(target, labelFontSize, endpointLabelOutline)).join("");
			const zeroAxes = showZeroLines ? renderZeroAxes(bounds, plane) : "";
			const resetConnectors = renderPositionResetConnectors(visible.positionEvents, bounds, playbackActive ? playback.cursor : undefined);
			const compass = renderCompass(bounds, plane, compassSize, compassOffsetX, compassOffsetY, compassTextSize);
			const playbackDot = renderPlaybackProgress(plane, visibility, colorBy, lineScale) + renderPlaybackDotSvg(currentPlaybackDot, unitsPerPixel);
			const overlaySvg = '<svg id="' + svgId + '" class="vision-overlay" xmlns="http://www.w3.org/2000/svg" viewBox="' + [bounds.minX, bounds.minY, bounds.width, bounds.height].map(round).join(" ") + '" preserveAspectRatio="none" role="img" aria-label="KAIJU Vision ' + plane.label + ' path">' +
				'<style>' +
					'.zero-line{stroke:#6f6f6f;stroke-width:' + 0.8 * lineScale + ';stroke-dasharray:6 5;vector-effect:non-scaling-stroke;}.position-reset{stroke:#9a9a9a;stroke-width:1;stroke-dasharray:2 4;stroke-opacity:.75;vector-effect:non-scaling-stroke;}.compass{fill:var(--vscode-foreground,#d4d4d4);font-family:Consolas,monospace;font-weight:600;}.endpoint-label,.start-label{fill:var(--vscode-foreground,#d4d4d4);font-family:Consolas,monospace;}.endpoint-label,.start-label{stroke:var(--vscode-editor-background,#000);stroke-linejoin:round;paint-order:stroke fill;}.wcs-number{stroke:none;font-weight:700;}.wcs-number-back{fill:var(--vscode-editor-background,#1e1e1e);stroke:var(--vscode-foreground,#d4d4d4);stroke-opacity:.45;vector-effect:non-scaling-stroke;}.point-label{text-anchor:middle;}.cycle-point{fill:${CYCLE_COLOR};stroke:var(--vscode-editor-background,#1e1e1e);stroke-width:' + 0.85 * lineScale + ';vector-effect:non-scaling-stroke;}.tool-change-dot{fill:#88ff00;stroke:var(--vscode-editor-background,#1e1e1e);stroke-width:' + 0.85 * lineScale + ';vector-effect:non-scaling-stroke;}.endpoint{fill:var(--vscode-foreground,#d4d4d4);stroke:var(--vscode-editor-background,#1e1e1e);stroke-width:' + 0.75 * lineScale + ';vector-effect:non-scaling-stroke;}.endpoint-program-end{fill:#7f1d1d;}.endpoint-optional-stop{fill:#dcdc6b;}.endpoint-speed-change{fill:#ff2b2b;}.endpoint-compensation{fill:#1f7a3a;}.endpoint-compensation-cancel{fill:#8e44ad;}.endpoint-not-simulated{fill:#ffa24c;}.endpoint-subprogram-enter,.endpoint-subprogram-leave{fill:#2ec4b6;}.start-point{fill:#6A9955;stroke:var(--vscode-editor-background,#1e1e1e);stroke-width:' + 0.85 * lineScale + ';vector-effect:non-scaling-stroke;}.arrow-rapid{fill:${RAPID_COLOR};}.arrow-cut{fill:${CUT_COLOR};}' +
				'</style>' + zeroAxes + resetConnectors + compass + playbackDot + labelsAndMarkers + '</svg>';

			updateIsoGridLayer(viewerElement, plane, visible, bounds, gridSize);
			const overlayHost = viewerElement.querySelector(".vision-overlay-host");
			if (overlayHost._markup !== overlaySvg) {
				clearPinnedTooltip();
				overlayHost.innerHTML = overlaySvg;
				overlayHost._markup = overlaySvg;
			}
			drawMarks(viewerElement, plane, bounds);
			drawCanvasLayer({ canvasId, sceneToken: visible, link, planeKey, drawBounds, dots: labelEntry.dots, sceneRows: rows, sceneCycles: cycles, bounds, showGrid, gridSize, colorBy, endpointSize, arrowSize, unitsPerPixel, lineScale, playback, playbackActive, currentPlaybackDot });
		}

		function getZoomBucket(value) {
			const base = Math.max(1.01, wheelZoomStep);

			return Math.round(Math.log(Math.max(1, value)) / Math.log(base));
		}

		function getZoomForBucket(bucket) {
			return Math.pow(Math.max(1.01, wheelZoomStep), bucket);
		}

		function getLabelCacheEntry(context) {
			const key = makeLabelCacheKey(context);

			if (labelCacheLimitBytes > 0 && labelCache.has(key)) {
				const cached = labelCache.get(key);
				cached.lastUsed = Date.now();
				cached.currentDistance = Math.abs(cached.zoomBucket - getZoomBucket(zoom));
				return cached;
			}

			const entry = buildLabelCacheEntry(context, key);

			cacheLabelEntry(entry, context.zoomBucket);

			return entry;
		}

		function makeEmptyLabelEntry() {
			return { mergeDistance: 0, labelSize: 0, targets: [], spatialCells: new Map(), spatialCellSize: 1, hoverItemsById: new Map(), hoverHtmlById: new Map() };
		}

		function getLabelEntry(context) {
			if (!largeProgram) return getLabelCacheEntry(context);
			const key = makeLabelCacheKey(context);
			if (labelCacheLimitBytes > 0 && labelCache.has(key)) return keepShownLabels(context, getLabelCacheEntry(context));
			return getBackgroundLabelEntry(context, key);
		}

		// Builds a large program's labels in short slices, drawing the path first.
		// Until they are ready, the last ones for the same plane and options stay,
		// at their size on screen. An isometric layout isn't cached: each angle and
		// zoom needs its own.
		function getBackgroundLabelEntry(context, key) {
			const generation = labelCacheRunId;
			const current = labelJobs.get(context.planeKey);
			if (current && current.key === key && current.generation === generation) return current.entry || current.waiting;
			const shown = shownLabels.get(context.planeKey);
			const job = { key, generation, entry: undefined, waiting: shown && shown.key === makeShownLabelsKey(context) ? shown.entry : makeEmptyLabelEntry() };
			labelJobs.set(context.planeKey, job);
			const builder = buildLabelCacheEntrySteps(context, key);
			const work = () => {
				if (labelJobs.get(context.planeKey) !== job || job.generation !== labelCacheRunId) return;
				if (!dragState) {
					const stop = performance.now() + 8;
					let step;
					do { step = builder.next(); } while (!step.done && performance.now() < stop);
					if (step.done) {
						job.entry = step.value;
						if (!(context.plane && context.plane.iso)) cacheLabelEntry(job.entry, context.zoomBucket);
						keepShownLabels(context, job.entry);
						render();
						return;
					}
				}
				window.setTimeout(work, dragState ? 100 : 0);
			};
			window.setTimeout(work, 0);
			return job.waiting;
		}

		function keepShownLabels(context, entry) {
			shownLabels.set(context.planeKey, { key: makeShownLabelsKey(context), entry });
			return entry;
		}

		// What labels must share to stand in for each other at another zoom.
		function makeShownLabelsKey(context) {
			return [labelCacheRunId, context.plane && context.plane.free ? context.plane.revision : "", context.visibilityKey,
				context.showLabels, context.showWcsNumbers, context.showEndpoints, context.gpuDots].join("::");
		}

		function cacheLabelEntry(entry, zoomBucket) {
			if (labelCacheLimitBytes <= 0 || labelCache.has(entry.key)) return;
			labelCache.set(entry.key, entry);
			labelCacheBytes += entry.bytes;
			evictLabelCache(zoomBucket);
		}

		function scaleLabelTargets(targets, scale) {
			return Math.abs(scale - 1) < 0.000001 ? targets : targets.map(target => Object.assign({}, target, { pointSize: target.pointSize * scale }));
		}

		function scheduleIsoSettle() {
			window.clearTimeout(isoSettleTimer);
			isoSettleTimer = window.setTimeout(() => {
				isoSettleTimer = undefined;
				if (!dragState) render();
			}, 350);
		}

		// Panning and zooming need the projected scene for the current angle.
		function flushIsoSettle() {
			if (isoSettleTimer === undefined) return;
			window.clearTimeout(isoSettleTimer);
			isoSettleTimer = undefined;
			renderFrame();
		}

		function makeLabelCacheKey(context) {
			return [
				context.planeKey + (context.plane && context.plane.free ? ":" + context.plane.revision : ""),
				context.visibilityKey,
				context.showLabels ? "labels" : "markers",
				context.showWcsNumbers ? "wcs-numbers" : "no-wcs-numbers",
				context.showEndpoints ? "endpoints" : "no-endpoints",
				context.gpuDots ? "gpu-dots" : "svg-dots",
				Math.round((Number(context.viewportAspect) || 1) * 1000) / 1000,
				Number(context.fitHeight) || 0,
				context.viewerSize,
				context.zoomBucket
			].join("::");
		}

		function buildLabelCacheEntry(context, key) {
			const steps = buildLabelCacheEntrySteps(context, key);
			let step;
			do { step = steps.next(); } while (!step.done);
			return step.value;
		}

		function* buildLabelCacheEntrySteps(context, key) {
			const bucketZoom = getZoomForBucket(context.zoomBucket);
			const aspect = Math.max(0.000001, Number(context.viewportAspect) || 1);
			const fitHeight = Number(context.fitHeight) || getFitHeight(context.fitBounds, aspect);
			const bucketUnitsPerPixel = fitHeight / Math.max(1, bucketZoom) / Math.max(1, context.viewerSize);
			const metrics = makeLabelMetrics(bucketUnitsPerPixel);
			const entry = {
				key,
				zoomBucket: context.zoomBucket,
				lastUsed: Date.now(),
				currentDistance: Math.abs(context.zoomBucket - getZoomBucket(zoom)),
				labelSize: metrics.labelSize,
				unitsPerPixel: bucketUnitsPerPixel,
				mergeDistance: bucketUnitsPerPixel * data.options.pointMergeDistance,
				targets: [],
				dots: undefined,
				spatialCells: new Map(),
				hoverItemsById: new Map(),
				hoverHtmlById: new Map(),
				bytes: 0
			};
			const targets = [];
			const chunkSize = 128;
			for (const kind of ["cycles", "toolChanges", "events", "rows"]) {
				for (let i = 0; i < context[kind].length; i += chunkSize) {
					const chunk = Object.assign({}, context, { rows: [], cycles: [], toolChanges: [], events: [], skipStart: i > 0 });
					chunk[kind] = context[kind].slice(i, i + chunkSize);
					targets.push(...makeLabelTargetsForCache(chunk, metrics));
					yield;
				}
			}
			const collapsedTargets = yield* collapseLabelTargetSteps(targets, context.plane, data.options.humanFormat, entry.mergeDistance, context.showLabels);
			yield* thinCrowdedDots(collapsedTargets, bucketUnitsPerPixel);

			entry.targets = [];
			entry.nextHoverId = 1;
			entry.spatialCellSize = Math.max(entry.mergeDistance, entry.labelSize * 8, 0.000001);
			const nodes = [];
			const dots = [];
			for (let i = 0; i < collapsedTargets.length; i += 128) {
				const chunk = collapsedTargets.slice(i, i + 128);
				assignHoverIds(entry, chunk);
				entry.targets = chunk.filter(target => !(context.gpuDots && isPlainDot(target)));
				if (entry.targets.length < chunk.length) dots.push(...chunk.filter(target => target.showMarker && isPlainDot(target)));
				nodes.push(...entry.targets);
				indexLabelTargets(entry);
				yield;
			}
			entry.targets = nodes;
			if (dots.length) entry.dots = makeLabelDots(dots);
			entry.bytes = estimateLabelCacheEntryBytes(entry);
			return entry;
		}

		// An endpoint with no meaning of its own.
		function isPlainEndpoint(target) {
			return target.pointClass === "endpoint" && target.kind === "endpoint" && !(target.markerSlices && target.markerSlices.length);
		}

		// One with nothing written at it either. WebGL draws these: a dense view has too
		// many for SVG.
		function isPlainDot(target) {
			return isPlainEndpoint(target) && !target.labelLine && !target.coordinateLine && !(target.wcsNumbers && target.wcsNumbers.length);
		}

		// Shrinks plain endpoints with more than two others within 18 pixels, and leaves
		// out those with seven, which would cover the path, and what is written at them.
		// Points within 2 pixels count as one.
		function* thinCrowdedDots(targets, unitsPerPixel) {
			const spotSize = unitsPerPixel * 2, reach = unitsPerPixel * 18;
			const getKey = (point, size) => Math.floor(point.x / size) * 67108864 + Math.floor(point.y / size);
			const scales = new Map(), cells = new Map();
			const plain = targets.filter(isPlainEndpoint);
			for (const [index, { point }] of plain.entries()) {
				if (index % 512 === 511) yield;
				const spot = getKey(point, spotSize);
				if (scales.has(spot)) continue;
				scales.set(spot, undefined);
				const cell = getKey(point, reach);
				if (cells.has(cell)) cells.get(cell).push(point);
				else cells.set(cell, [point]);
			}
			const countNear = point => {
				const cell = getKey(point, reach);
				let near = 0;
				for (const x of [0, -67108864, 67108864]) for (const y of [0, -1, 1]) {
					for (const other of cells.get(cell + x + y) || []) {
						if (Math.hypot(other.x - point.x, other.y - point.y) <= reach && ++near > 7) return near;
					}
				}
				return near;
			};
			for (const [index, target] of plain.entries()) {
				if (index % 512 === 511) yield;
				const spot = getKey(target.point, spotSize);
				if (scales.get(spot) === undefined) scales.set(spot, Math.min(1, (9 - countNear(target.point)) / 6));
				const scale = scales.get(spot);
				if (scale < 0.25) Object.assign(target, { showMarker: false, labelLine: "", coordinateLine: "", wcsNumbers: [] });
				else {
					target.dotScale = scale;
					target.pointSize *= scale;
				}
			}
		}

		// The dots WebGL draws inside bounds, as labels need them to keep clear.
		function getDotsWithin(dots, bounds, dotSize) {
			const found = [];
			for (let index = 0; dots && index < dots.count; index++) {
				const x = dots.points[index * 2], y = dots.points[index * 2 + 1];
				if (x >= bounds.minX && x <= bounds.minX + bounds.width && y >= bounds.minY && y <= bounds.minY + bounds.height) found.push({ point: { x, y }, pointSize: dotSize * dots.scales[index] });
			}
			return found;
		}

		function makeLabelDots(targets) {
			const points = new Float64Array(targets.length * 2);
			const scales = new Float32Array(targets.length);
			const hoverIds = new Array(targets.length);
			targets.forEach((target, index) => {
				points[index * 2] = target.point.x;
				points[index * 2 + 1] = target.point.y;
				scales[index] = target.dotScale || 1;
				hoverIds[index] = target.hoverId;
			});
			return { points, scales, hoverIds, count: targets.length };
		}

		// The marker or label under the mouse, as { hoverId, merged, markerKeys }.
		function getNodeAt(event, targetViewer, viewKey, element = event.target) {
			const hit = element && element.closest ? element.closest(".point-label-hit") : undefined;
			if (hit) return { hoverId: hit.getAttribute("data-tooltip-id"), merged: hit.getAttribute("data-tooltip-merged") === "true", markerKeys: (hit.getAttribute("data-marker-keys") || "").split(",").filter(Boolean) };
			const entry = currentLabelEntryByViewer.get(targetViewer);
			const state = viewStateByKey.get(viewKey);
			if (!entry || !entry.dots || !state || !state.bounds) return undefined;
			const point = getPointAt(event, targetViewer, state.bounds);
			const hoverId = findLabelDot(entry.dots, point, (data.options.endpointSize + 0.375 * data.options.lineThickness) * point.units);
			return hoverId ? { hoverId, merged: (entry.hoverItemsById.get(hoverId) || []).length > 1, markerKeys: [] } : undefined;
		}

		// A press captures the pointer for a drag, so a click's own target is the viewer.
		function getClickedNode(event, targetViewer, viewKey) {
			return getNodeAt(event, targetViewer, viewKey, document.elementFromPoint ? document.elementFromPoint(event.clientX, event.clientY) : event.target);
		}

		// The last drawn dot over the point. Cells are indexed on the first look.
		function findLabelDot(dots, point, radius) {
			if (!dots.cells || radius > dots.cellSize) {
				dots.cellSize = radius * 4;
				dots.cells = new Map();
				for (let index = 0; index < dots.count; index++) {
					const key = Math.floor(dots.points[index * 2] / dots.cellSize) * 67108864 + Math.floor(dots.points[index * 2 + 1] / dots.cellSize);
					const cell = dots.cells.get(key);
					if (cell) cell.push(index);
					else dots.cells.set(key, [index]);
				}
			}
			let found = -1;
			const lastX = Math.floor((point.x + radius) / dots.cellSize), lastY = Math.floor((point.y + radius) / dots.cellSize);
			for (let x = Math.floor((point.x - radius) / dots.cellSize); x <= lastX; x++) for (let y = Math.floor((point.y - radius) / dots.cellSize); y <= lastY; y++) {
				for (const index of dots.cells.get(x * 67108864 + y) || []) {
					if (index > found && Math.hypot(dots.points[index * 2] - point.x, dots.points[index * 2 + 1] - point.y) <= radius) found = index;
				}
			}
			return found < 0 ? undefined : dots.hoverIds[found];
		}

		function makeLabelMetrics(unitsPerPixel) {
			return {
				labelSize: unitsPerPixel * data.options.labelFontSize,
				endpointSize: unitsPerPixel * data.options.endpointSize,
				startPointSize: unitsPerPixel * data.options.startPointSize,
				toolChangeSize: unitsPerPixel * 4,
				cyclePointSize: unitsPerPixel * 4
			};
		}

		function makeLabelTargetsForCache(context, metrics) {
			const targets = [];
			const cycleTargets = context.cycles.map(cycle => makePointLabelTarget(cycle.projectedPoint, metrics.cyclePointSize, "cycle-point", "endpoint-label", context.showLabels ? getVisionLineLabel(cycle) + " " + cycle.instruction : "", context.showLabels ? cycle.labelCoordinateLine : "", { kind: "cycle", position: cycle.end, hoverItems: [cycle.labelHoverHtml], showMarker: context.showEndpoints }));
			const toolTargets = context.toolChanges.map(toolChange => makeToolChangeLabelTarget(toolChange, context.showLabels, metrics.toolChangeSize, context.showEndpoints));
			const eventTargets = context.events.map(event => makePointLabelTarget(event.projectedPoint, metrics.endpointSize, event.markerClass || "endpoint endpoint-stop", "endpoint-label", context.showLabels ? event.instruction : "", context.showLabels ? event.labelCoordinateLine : "", { kind: event.markerKind || "event", position: event.position, hoverItems: [event.labelHoverHtml], showMarker: context.showEndpoints }));
			const firstRow = context.rows[0];
			const firstPoint = firstRow && firstRow.projectedPoints[0];

			if (firstPoint && !context.skipStart) {
				targets.push(makePointLabelTarget(firstPoint, metrics.startPointSize, "start-point", "start-label", context.showLabels ? "START" : "", context.showLabels ? getCachedPositionLine(firstRow.start) : "", { kind: "start", position: firstRow.start, hoverItems: [firstRow.startHoverHtml], showMarker: context.showEndpoints }));
			}

			targets.push(...cycleTargets);
			targets.push(...toolTargets);
			targets.push(...eventTargets);

			for (const row of context.rows) {
				const end = row.projectedEnd || row.projectedPoints[row.projectedPoints.length - 1];

				if (!end) {
					continue;
				}

				targets.push(makePointLabelTarget(end, metrics.endpointSize, row.markerClass || "endpoint", "endpoint-label", context.showLabels ? getVisionLineLabel(row) : "", context.showLabels ? getCachedPositionLine(row.end) : "", { kind: row.markerKind || "endpoint", position: row.end, hoverItems: [row.endHoverHtml], showMarker: context.showEndpoints }));
			}

			return targets.map(target => Object.assign(target, {
				wcsNumbers: context.showWcsNumbers ? [...new Set((target.hoverItems || []).filter(item => item && item.row)
					.map(item => (data.coordinateFrameNumbers || {})[getNodeWcsKey(item.row, item.start)]).filter(Boolean))] : []
			}));
		}

		function assignHoverIds(entry, targets) {
			let nextId = entry.nextHoverId || 1;
			const idsByItems = entry.idsByItems || (entry.idsByItems = new WeakMap());

			for (const target of targets) {
				if (!target.hoverItems || !target.hoverItems.length) {
					continue;
				}

				let hoverId = idsByItems.get(target.hoverItems);

				if (!hoverId) {
					hoverId = String(nextId++);
					idsByItems.set(target.hoverItems, hoverId);
					entry.hoverItemsById.set(hoverId, target.hoverItems);
				}

				target.hoverId = hoverId;
				target.hoverItemCount = target.hoverItems.length;
				delete target.hoverItems;
			}
			entry.nextHoverId = nextId;
		}

		function indexLabelTargets(entry) {
			for (const target of entry.targets) {
				const cell = makeLabelCacheCell(target.point, entry.spatialCellSize);
				const key = cell.x + "," + cell.y;
				const targets = entry.spatialCells.get(key) || [];
				targets.push(target);
				entry.spatialCells.set(key, targets);
			}
		}

		function queryLabelCacheEntry(entry, bounds, padding) {
			if (!entry) {
				return [];
			}

			const queryBounds = expandBounds(bounds, padding);
			const minCell = makeLabelCacheCell({ x: queryBounds.minX, y: queryBounds.minY }, entry.spatialCellSize);
			const maxCell = makeLabelCacheCell({ x: queryBounds.minX + queryBounds.width, y: queryBounds.minY + queryBounds.height }, entry.spatialCellSize);
			const targets = [];
			const seen = new Set();

			for (let x = minCell.x; x <= maxCell.x; x++) {
				for (let y = minCell.y; y <= maxCell.y; y++) {
					const cellTargets = entry.spatialCells.get(x + "," + y);

					if (!cellTargets) {
						continue;
					}

					for (const target of cellTargets) {
						if (seen.has(target)) {
							continue;
						}

						seen.add(target);

						if (isPointNearBounds(target.point, bounds, padding)) {
							targets.push(target);
						}
					}
				}
			}

			return targets;
		}

		function makeLabelCacheCell(point, cellSize) {
			const size = Math.max(cellSize, 0.000001);

			return {
				x: Math.floor(point.x / size),
				y: Math.floor(point.y / size)
			};
		}

		// More than fit in any panel. The pinned list has the rest, a part at a time.
		const TOOLTIP_ENTRIES = 24;
		const PINNED_ENTRIES = 200;

		function getCachedTooltipHtml(entry, hoverId) {
			if (!entry || !hoverId) {
				return "";
			}

			if (entry.hoverHtmlById.has(hoverId)) {
				return entry.hoverHtmlById.get(hoverId);
			}

			const count = (entry.hoverItemsById.get(hoverId) || []).length;
			const items = getCachedTooltipItems(entry, hoverId, 0, TOOLTIP_ENTRIES);
			const html = (count > TOOLTIP_ENTRIES ? '<div class="pinned-tooltip-title">' + count + ' entries here · click to browse them</div>' : "")
				+ '<div class="tooltip-item">' + items.join("") + '</div>';
			entry.hoverHtmlById.set(hoverId, html);
			const addedBytes = html.length * 2;
			entry.bytes += addedBytes;
			if (labelCache.get(entry.key) === entry) {
				labelCacheBytes += addedBytes;
				evictLabelCache(getZoomBucket(zoom));
			}
			return html;
		}

		function getCachedTooltipItems(entry, hoverId, from = 0, to = undefined) {
			const items = entry && hoverId ? entry.hoverItemsById.get(hoverId) || [] : [];
			return items.slice(from, to).map(item => typeof item === "string" ? item : item.tool
				? makeToolChangeHoverHtml(item.row)
				: makePointHoverHtml(item.position, item.start ? Object.assign({}, item.row, { instruction: "START" }) : item.row, item.start));
		}

		function estimateLabelCacheEntryBytes(entry) {
			// Conservative accounting for target objects, index cells and shared row references.
			return entry.targets.length * 768 + (entry.dots ? entry.dots.count * 48 : 0) + entry.spatialCells.size * 128 + entry.hoverItemsById.size * 128;
		}

		function evictLabelCache(currentBucket) {
			if (labelCacheBytes <= labelCacheLimitBytes) {
				return;
			}

			const entries = [...labelCache.values()].sort((a, b) => {
				const distance = Math.abs(b.zoomBucket - currentBucket) - Math.abs(a.zoomBucket - currentBucket);

				return distance || a.lastUsed - b.lastUsed;
			});

			for (const entry of entries) {
				if (labelCacheBytes <= labelCacheLimitBytes) {
					break;
				}

				labelCache.delete(entry.key);
				labelCacheBytes -= entry.bytes;
			}
		}

		function scheduleLabelCachePrewarm(context) {
			if (labelCacheLimitBytes <= 0) return;
			const key = makeLabelCacheKey(context);
			if (prewarmJobs.get(context.planeKey)?.key === key) return;
			const job = { key, generation: labelCacheRunId };
			prewarmJobs.set(context.planeKey, job);
			const buckets = [-1, 1, -2, 2].map(offset => context.zoomBucket + offset).filter(bucket => bucket >= 0);
			const schedule = window.requestIdleCallback || (callback => window.setTimeout(() => callback({ timeRemaining: () => 4 }), 80));
			let builder;
			const work = deadline => {
				if (job.generation !== labelCacheRunId || prewarmJobs.get(context.planeKey) !== job ||
					(playback && playback.active) || ![getPrimaryPlaneKey(), ...(dualView ? [getSecondaryPlaneKey()] : [])].includes(context.planeKey)) return;
				const stop = performance.now() + 4;
				while (deadline.timeRemaining() > 1 && performance.now() < stop) {
					if (!builder) {
						if (!buckets.length) return;
						const nextContext = Object.assign({}, context, { zoomBucket: buckets.shift() });
						const nextKey = makeLabelCacheKey(nextContext);
						if (labelCache.has(nextKey)) continue;
						builder = buildLabelCacheEntrySteps(nextContext, nextKey);
					}
					const step = builder.next();
					if (step.done) {
						const entry = step.value;
						cacheLabelEntry(entry, context.zoomBucket);
						builder = undefined;
					}
				}
				schedule(work);
			};
			schedule(work);
		}

		function updateVirtualTable(resetScroll = false) {
			if (!tableWrap || !tableBody) {
				return;
			}

			if (resetScroll) {
				tableWrap.scrollTop = 0;
			}

			const totalRows = currentTableRows.length;
			const overscan = 6;
			const visibleCount = Math.max(1, Math.ceil(tableWrap.clientHeight / tableRowHeight) + overscan * 2);
			const startIndex = Math.max(0, Math.floor(tableWrap.scrollTop / tableRowHeight) - overscan);
			const endIndex = Math.min(totalRows, startIndex + visibleCount);
			const topHeight = startIndex * tableRowHeight;
			const bottomHeight = Math.max(0, (totalRows - endIndex) * tableRowHeight);
			const rows = [];

			if (topHeight > 0) {
				rows.push(makeTableSpacerRow(topHeight));
			}

			for (let index = startIndex; index < endIndex; index++) {
				rows.push(renderVirtualTableRow(currentTableRows[index]));
			}

			if (bottomHeight > 0) {
				rows.push(makeTableSpacerRow(bottomHeight));
			}

			tableBody.innerHTML = rows.join("");
		}

		function makeTableSpacerRow(height) {
			return '<tr class="table-spacer"><td colspan="9" style="height:' + Math.max(0, Math.round(height)) + 'px"></td></tr>';
		}

		// A line of another file is numbered there.
		function getTableLineLabel(row) {
			return row.external ? row.external.name + ":" + (row.external.lineNumber + 1) : row.lineNumber;
		}

		function renderVirtualTableRow(row) {
			const playbackAttribute = Number.isFinite(row.executionIndex) ? ' data-playback-index="' + row.executionIndex + '"' : "";
			if (row.type === "label") {
				const comment = row.comment ? " " + row.comment : "";

				return '<tr class="label-row"' + playbackAttribute + '>' +
					renderTableToolMarkerCell(row) +
					'<td class="tool-marker-gap"></td>' +
					'<td>' + svgEscape(getTableLineLabel(row)) + '</td>' +
					'<td colspan="6"><code>' + svgEscape(row.instruction) + '</code>' + svgEscape(comment) + '</td>' +
				'</tr>';
			}

			return '<tr' + playbackAttribute + '>' +
				renderTableToolMarkerCell(row) +
				'<td class="tool-marker-gap"></td>' +
				'<td>' + svgEscape(getTableLineLabel(row)) + '</td>' +
				'<td><code>' + svgEscape(row.instruction) + '</code></td>' +
				'<td>' + svgEscape(getRowWcsLabel(row)) + '</td>' +
				'<td>' + svgEscape(row.startLabel || "-") + '</td>' +
				'<td>' + svgEscape(row.endLabel || "-") + '</td>' +
				'<td>' + svgEscape(formatTableDistance(row)) + '</td>' +
				'<td class="notes">' + (svgEscape((row.warnings || []).join(" ")) || "-") + '</td>' +
			'</tr>';
		}

		function renderTableToolMarkerCell(row) {
			const style = row.toolColor ? ' style="background:' + escapeAttribute(row.toolColor) + '"' : "";

			return '<td class="tool-marker-cell"' + style + '></td>';
		}

		function getRowWcsLabel(row) {
			const key = getRowWcsKey(row);

			return key === "__none" ? "No WCS" : (data.coordinateFrameLabels[key] || key);
		}

		function formatTableDistance(row) {
			if (row.type === "tool") {
				return "Tool change";
			}

			if (Number.isFinite(row.distance) && Math.abs(row.distance) < 0.000000001) {
				return "0.00";
			}

			return Number.isFinite(row.distance)
				? formatAxisNumber(row.distance, data.options.humanFormat)
				: "-";
		}

		function makePointLabelTarget(point, pointSize, pointClass, labelClass, labelLine, coordinateLine, details = {}) {
			return {
				point,
				pointSize,
				pointClass,
				labelClass,
				labelLine,
				coordinateLine,
				kind: details.kind || "endpoint",
				sourcePosition: details.position,
				showMarker: details.showMarker !== false,
				hoverItems: details.hoverItems || (details.hoverHtml ? [details.hoverHtml] : [])
			};
		}

		function makeToolChangeLabelTarget(toolChange, showLabels, toolChangeSize, showMarker) {
			return makePointLabelTarget(
				toolChange.projectedPoint,
				toolChangeSize,
				"tool-change-dot",
				"endpoint-label",
				showLabels ? toolChange.tool || toolChange.instruction : "",
				"",
				{ kind: "tool", position: toolChange.position || toolChange.point, hoverItems: [toolChange.labelHoverHtml], showMarker }
			);
		}

		function getNodeWcsKey(row, isStart) {
			return row && (isStart ? row.startCoordinateSystem : row.endCoordinateSystem) || getRowWcsKey(row);
		}

		function getNodeWcsLabel(row, isStart) {
			const key = getNodeWcsKey(row, isStart);
			return key === "__none" ? "No WCS" : (data.coordinateFrameLabels[key] || key);
		}

		function makePointHoverHtml(position, row, isStart) {
			const showTraceLine = isTraceLineShown(row);
			const lineLabel = getVisionLineLabel(row);
			const instruction = row && row.instruction ? row.instruction : "";
			const lines = ['<div class="tooltip-line">' + svgEscape((lineLabel + " " + instruction).trim()) + '</div>'];
			lines.push('<div class="tooltip-line">' + svgEscape(getNodeWcsLabel(row, isStart)) + '</div>');
			const codeLine = showTraceLine ? row.traceLine : row && row.sourceLine;
			if (codeLine) lines.push('<div class="tooltip-line">' + svgEscape(codeLine.trim()) + '</div>');
			if (row && row.machiningMode) lines.push('<div class="tooltip-line">' + svgEscape(row.machiningMode) + '</div>');

			for (const axis of ["x", "y", "z", "c"]) {
				const value = position && position[axis];

				if (Number.isFinite(value)) {
					lines.push('<div class="tooltip-line axis-' + axis + '">' + axis.toUpperCase() + formatAxisNumber(value, data.options.humanFormat) + '</div>');
				}
			}

			return '<div class="tooltip-row">' + lines.filter(Boolean).join("") + '</div>';
		}

		function makeToolChangeHoverHtml(toolChange) {
			const lineLabel = getVisionLineLabel(toolChange);
			const previousTool = toolChange.previousTool || "";
			const currentTool = toolChange.tool || toolChange.instruction || "";
			const previousColor = toolChange.previousToolColor || "var(--vscode-foreground,#d4d4d4)";
			const currentColor = toolChange.toolColor || "var(--vscode-foreground,#d4d4d4)";
			const toolText = previousTool
				? '<span style="color:' + escapeAttribute(previousColor) + '">' + svgEscape(previousTool) + '</span> -> <span style="color:' + escapeAttribute(currentColor) + '">' + svgEscape(currentTool) + '</span>'
				: '<span style="color:' + escapeAttribute(currentColor) + '">' + svgEscape(currentTool) + '</span>';
			const lines = ['<div class="tooltip-line">' + svgEscape(lineLabel + (lineLabel ? " " : "")) + toolText + '</div>'];
			lines.push('<div class="tooltip-line">' + svgEscape(getNodeWcsLabel(toolChange)) + '</div>');

			for (const axis of ["x", "y", "z"]) {
				const value = (toolChange.position || toolChange.point) && (toolChange.position || toolChange.point)[axis];

				if (Number.isFinite(value)) {
					lines.push('<div class="tooltip-line axis-' + axis + '">' + axis.toUpperCase() + formatAxisNumber(value, data.options.humanFormat) + '</div>');
				}
			}

			return '<div class="tooltip-row">' + lines.join("") + '</div>';
		}
		function collapseCoincidentLabelTargets(targets, plane, humanFormat, mergeDistance, showLabels) {
			const steps = collapseLabelTargetSteps(targets, plane, humanFormat, mergeDistance, showLabels);
			let step;
			do { step = steps.next(); } while (!step.done);
			return step.value;
		}

		function* collapseLabelTargetSteps(targets, plane, humanFormat, mergeDistance, showLabels) {
			const tolerance = Math.max(0, Number(mergeDistance) || 0);
			// Dense views merge by screen position like the 2D planes do; keeping
			// every depth apart would draw thousands of overlapping labels.
			const matchDepth = targets.length <= 4000;
			// In a dense isometric view, keep every label but drop markers that would
			// overlap another one.
			const markerCells = !matchDepth && tolerance > 0 && Number.isFinite(targets[0].point.depth) ? new Set() : undefined;
			const groups = [];
			const exactGroups = new Map();
			const spatialCells = new Map();
			let processed = 0;

			for (const target of targets) {
				if (++processed % 128 === 0) yield;
				let group;

				if (tolerance <= 0) {
					const key = makePointKey(target.point) + (matchDepth && Number.isFinite(target.point.depth) ? "," + round(target.point.depth) : "");
					group = exactGroups.get(key);

					if (!group) {
						group = [];
						exactGroups.set(key, group);
						groups.push(group);
					}
				} else {
					// Measured from the group's first point: a path of short moves is many
					// nodes, each with the moves near it, and not one.
					group = findNearbyLabelGroup(target, spatialCells, tolerance, matchDepth);

					if (!group) {
						group = [];
						groups.push(group);
						addLabelTargetToSpatialCells(target, group, spatialCells, tolerance);
					}
				}

				group.push(target);
			}

			const collapsed = [];
			for (const group of groups) {
				const entries = group.length > 1 ? makeCollapsedLabelTargets(group, plane, humanFormat, showLabels) : [group[0]];
				for (const [index, entry] of entries.entries()) {
					if (markerCells) {
						const cell = makeMergeCell(entry.point, tolerance / 3);
						const key = cell.x + "," + cell.y;
						if (index > 0 && markerCells.has(key)) continue;
						markerCells.add(key);
					}
					collapsed.push(entry);
				}
				if (++processed % 128 === 0) yield;
			}
			return collapsed;
		}

		function findNearbyLabelGroup(target, spatialCells, tolerance, matchDepth = true) {
			const cell = makeMergeCell(target.point, tolerance);

			for (let dx = -1; dx <= 1; dx++) {
				for (let dy = -1; dy <= 1; dy++) {
					const entries = spatialCells.get((cell.x + dx) * 67108864 + cell.y + dy);

					if (!entries) {
						continue;
					}

					for (const entry of entries) {
						// Isometric points can share a screen position at different depths.
						if (getPointDistance(entry.target.point, target.point) <= tolerance
							&& (!matchDepth || Math.abs((entry.target.point.depth || 0) - (target.point.depth || 0)) <= tolerance)) {
							return entry.group;
						}
					}
				}
			}

			return undefined;
		}

		function addLabelTargetToSpatialCells(target, group, spatialCells, tolerance) {
			const cell = makeMergeCell(target.point, tolerance);
			const key = cell.x * 67108864 + cell.y;
			const entries = spatialCells.get(key);
			if (entries) entries.push({ target, group });
			else spatialCells.set(key, [{ target, group }]);
		}

		function makeMergeCell(point, tolerance) {
			const size = Math.max(tolerance, 0.000001);

			return {
				x: Math.floor(point.x / size),
				y: Math.floor(point.y / size)
			};
		}

		function makeCollapsedLabelTargets(group, plane, humanFormat, showLabels) {
			const representative = chooseRepresentativeTarget(group);
			const sourcePosition = representative.sourcePosition || (group.find(target => target.sourcePosition) || {}).sourcePosition;
			const tools = [...new Set(group.filter(target => target.kind === "tool").map(target => target.labelLine))];
			const hoverItems = group.flatMap(target => target.hoverItems && target.hoverItems.length
				? target.hoverItems
				: ['<div class="tooltip-row"><div class="tooltip-line">' + svgEscape([target.labelLine, target.coordinateLine].filter(Boolean).join(" ")) + '</div></div>']);
			const markerSlices = makeMergedMarkerSlices(group);
			const mergedSemanticEndpointScale = Math.max(1, Number(data.options.mergedSemanticEndpointScale) || 1.5);
			const mergedPointSize = group.reduce((largest, target) => Math.max(largest, target.pointSize || 0), 0) * (markerSlices && markerSlices.length > 1 ? mergedSemanticEndpointScale : 1);

			const collapsedTarget = Object.assign({}, representative, {
				pointSize: mergedPointSize,
				wcsNumbers: [...new Set(group.flatMap(target => target.wcsNumbers || []))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
				// The tools called there, or the first line and how many more there are.
				labelLine: !showLabels ? "" : tools.length ? tools.slice(0, 3).join(" ") + (tools.length > 3 ? " +" + (tools.length - 3) : "")
					: representative.labelLine + " +" + (group.length - 1),
				coordinateLine: showLabels && !tools.length ? makePlaneCoordinateLine(sourcePosition, plane, humanFormat, data.options.trimLabelTrailingZeros !== false) : "",
				markerSlices,
				showMarker: representative.showMarker,
				isMerged: true,
				hoverItems
			});
			const markerTargets = group
				.filter(target => target !== representative)
				.map(target => Object.assign({}, target, {
					labelLine: "",
					wcsNumbers: [],
					coordinateLine: "",
					// The merged marker has the colours of the others with a meaning, and
					// covers the plain ones under it.
					showMarker: target.showMarker && !(markerSlices && markerSlices.length
						&& (getMarkerSlice(target) || getPointDistance(target.point, representative.point) <= mergedPointSize)),
					isMerged: true,
					hoverItems
				}));

			return [collapsedTarget, ...markerTargets];
		}

		function makeMergedMarkerSlices(group) {
			const slices = [];
			const seen = new Set();

			for (const target of group) {
				const slice = getMarkerSlice(target);

				if (!slice || seen.has(slice.key)) {
					continue;
				}

				seen.add(slice.key);
				slices.push(slice);
			}

			return slices.length ? slices : undefined;
		}

		function getMarkerSlice(target) {
			if (target.kind === "programEnd" || hasClassName(target.pointClass, "endpoint-program-end")) {
				return { key: "programEnd", color: "#7f1d1d" };
			}

			if (target.kind === "optionalStop" || hasClassName(target.pointClass, "endpoint-optional-stop")) {
				return { key: "optionalStop", color: "#dcdc6b" };
			}

			if (target.kind === "speedChange" || hasClassName(target.pointClass, "endpoint-speed-change")) {
				return { key: "speedChange", color: "#ff2b2b" };
			}

			if (target.kind === "tool" || hasClassName(target.pointClass, "tool-change-dot")) {
				return { key: "tool", color: "#88ff00" };
			}

			if (target.kind === "compensation" || hasClassName(target.pointClass, "endpoint-compensation")) {
				return { key: "compensation", color: "#1f7a3a" };
			}

			if (target.kind === "compensationCancel" || hasClassName(target.pointClass, "endpoint-compensation-cancel")) {
				return { key: "compensationCancel", color: "#8e44ad" };
			}

			if (target.kind === "notSimulated" || hasClassName(target.pointClass, "endpoint-not-simulated")) {
				return { key: "notSimulated", color: "#ffa24c" };
			}

			if (target.kind === "subprogramEnter" || hasClassName(target.pointClass, "endpoint-subprogram-enter")) {
				return { key: "subprogramEnter", color: "#2ec4b6" };
			}

			if (target.kind === "subprogramLeave" || hasClassName(target.pointClass, "endpoint-subprogram-leave")) {
				return { key: "subprogramLeave", color: "#2ec4b6" };
			}

			return undefined;
		}

		function hasClassName(classText, className) {
			return (" " + String(classText || "") + " ").includes(" " + className + " ");
		}

		function chooseRepresentativeTarget(group) {
			const priority = { programEnd: 8, optionalStop: 7, speedChange: 6, tool: 5, notSimulated: 5, subprogramEnter: 5, subprogramLeave: 5, start: 4, compensation: 3, compensationCancel: 3, cycle: 2, endpoint: 1 };

			return group.slice().sort((a, b) => (priority[b.kind] || 0) - (priority[a.kind] || 0))[0] || group[0];
		}

		function makePlaneCoordinateLine(position, plane, humanFormat, trimTrailingZeros) {
			const parts = [];

			for (const axis of getPlaneLabelAxes(plane)) {
				const value = position && position[axis];

				if (Number.isFinite(value)) {
					parts.push(axis.toUpperCase() + formatAxisNumber(value, humanFormat, trimTrailingZeros));
				}
			}

			return parts.join(" ");
		}

		function makeVisiblePositionLine(position, humanFormat) {
			const parts = [];

			for (const axis of ["x", "y", "z", "c"]) {
				const value = position && position[axis];

				if (Number.isFinite(value)) {
					parts.push(axis.toUpperCase() + formatAxisNumber(value, humanFormat, data.options.trimLabelTrailingZeros !== false));
				}
			}

			return parts.join(" ");
		}
		// Gives each label a place where it covers nothing else: below its point, else
		// above or beside it, else none. Markers with a meaning come first, then single
		// points, then merged ones. With many in view, a label is one line.
		function layoutPointLabels(targets, { labelSize, labelOffset, compass, dots = [] }) {
			const cellSize = Math.max(labelSize * 8, 0.000001);
			const taken = new Map(), markers = new Map();
			const getCells = box => {
				const cells = [];
				for (let x = Math.floor(box.left / cellSize); x <= Math.floor(box.right / cellSize); x++) {
					for (let y = Math.floor(box.top / cellSize); y <= Math.floor(box.bottom / cellSize); y++) cells.push(x * 67108864 + y);
				}
				return cells;
			};
			const isFree = (boxes, box) => !getCells(box).some(cell => (boxes.get(cell) || []).some(other => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top));
			const add = (boxes, box) => {
				for (const cell of getCells(box)) {
					if (boxes.has(cell)) boxes.get(cell).push(box);
					else boxes.set(cell, [box]);
				}
			};
			const measureText = lines => ({ width: Math.max(...lines.map(line => line.length)) * labelSize * 0.58, height: lines.length * labelSize * 1.15 });
			const isMeaningful = target => !isPlainEndpoint(target) && target.kind !== "cycle";
			const written = targets.filter(target => target.labelLine || target.coordinateLine);
			const isCrowded = written.length > 45;
			const placed = new Map();
			// Neighbours mostly share a number, so each keeps some room around it.
			const room = labelSize;
			const numbered = targets.filter(target => target.wcsNumbers && target.wcsNumbers.length);
			for (const target of [...numbered.filter(isMeaningful), ...numbered.filter(target => !isMeaningful(target))]) {
				const { left, right, top, bottom } = getWcsNumberBox(target, labelSize);
				const box = { left: left - room, right: right + room, top: top - room, bottom };
				if (isFree(taken, box)) add(taken, box);
				else placed.set(target, { wcsNumbers: [] });
			}
			if (compass) add(taken, compass);
			for (const { point, pointSize } of [...targets.filter(target => target.showMarker), ...dots]) {
				add(markers, { left: point.x - pointSize, right: point.x + pointSize, top: point.y - pointSize, bottom: point.y + pointSize });
			}
			const getRank = target => isMeaningful(target) ? 0 : target.isMerged ? 2 : 1;
			for (const rank of [0, 1, 2]) for (const target of written) {
				if (getRank(target) !== rank) continue;
				placed.set(target, Object.assign({ labelLine: "", coordinateLine: "" }, placed.get(target), findLabelPlace(target)));
			}

			function findLabelPlace({ point, pointSize, labelLine, coordinateLine }) {
				const lines = [labelLine, coordinateLine].filter(Boolean);
				const gap = pointSize + labelOffset;
				for (const shown of isCrowded || lines.length < 2 ? [lines.slice(0, 1)] : [lines, lines.slice(0, 1)]) {
					const { width, height } = measureText(shown);
					for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
						const labelX = point.x + x * (gap + width / 2);
						const top = y > 0 ? point.y + gap : y < 0 ? point.y - gap - height : point.y - height / 2;
						// Many labels keep a line's height between them, to leave the path in sight.
						const margin = labelSize * (isCrowded ? 0.6 : 0.25);
						const box = { left: labelX - width / 2 - margin, right: labelX + width / 2 + margin, top: top - margin + labelSize * 0.25, bottom: top + height + margin - labelSize * 0.25 };
						if (!isFree(taken, box) || !isFree(markers, { left: labelX - width / 2, right: labelX + width / 2, top, bottom: top + height })) continue;
						add(taken, box);
						return { labelLine: shown[0], coordinateLine: shown[1] || "", labelX, firstBaselineY: top + labelSize * 0.85 };
					}
				}
				return undefined;
			}

			// The meaningful ones last, so that no plain dot is drawn over one.
			const drawn = targets.map(target => placed.has(target) ? Object.assign({}, target, placed.get(target)) : target);
			return [...drawn.filter(target => !isMeaningful(target)), ...drawn.filter(isMeaningful)];
		}

		function makePointKey(point) {
			return round(point.x) + "," + round(point.y);
		}

		function getPointDistance(a, b) {
			return Math.hypot(a.x - b.x, a.y - b.y);
		}

		function renderPointLabel(target, fontSize, outlineWidth) {
			const x = round(target.point.x);
			const y = round(target.point.y);
			const tooltipAttribute = target.hoverId ? ' data-tooltip-id="' + escapeAttribute(target.hoverId) + '"' : "";
			const tooltipCountAttribute = target.hoverItemCount > 1 ? ' data-tooltip-count="' + target.hoverItemCount + '" data-tooltip-merged="true"' : "";
			const markerKeys = getMarkerLegendKeys(target);
			const markerKeysAttribute = markerKeys.length ? ' data-marker-keys="' + escapeAttribute(markerKeys.join(",")) + '"' : "";
			const marker = target.showMarker === false ? "" : renderPointMarker(target, x, y);
			const wcsNumber = (target.wcsNumbers || []).join("/");
			const wcsBox = wcsNumber ? getWcsNumberBox(target, fontSize) : undefined;
			const wcsText = wcsNumber
				? '<rect class="wcs-number-back" x="' + round(wcsBox.left) + '" y="' + round(wcsBox.top) + '" width="' + round(wcsBox.right - wcsBox.left) + '" height="' + round(wcsBox.bottom - wcsBox.top) + '" rx="' + round(fontSize * 0.25) + '" />'
					+ '<text class="point-label endpoint-label wcs-number" font-size="' + round(fontSize * 1.05) + '" x="' + x + '" y="' + round(target.point.y - target.pointSize - fontSize * 0.35) + '">' + svgEscape(wcsNumber) + '</text>'
				: "";

			if (!target.labelLine && !target.coordinateLine) {
				return marker || wcsText ? '<g class="point-label-hit"' + tooltipAttribute + tooltipCountAttribute + markerKeysAttribute + '>' + marker + wcsText + '</g>' : "";
			}

			return '<g class="point-label-hit"' + tooltipAttribute + tooltipCountAttribute + markerKeysAttribute + '>' + marker + wcsText +
				'<text class="point-label ' + target.labelClass + '" font-size="' + round(fontSize) + '" stroke-width="' + round(outlineWidth) + '" x="' + round(target.labelX) + '" y="' + round(target.firstBaselineY) + '">' +
					'<tspan x="' + round(target.labelX) + '">' + svgEscape(target.labelLine) + '</tspan>' +
					(target.coordinateLine ? '<tspan x="' + round(target.labelX) + '" dy="1.15em">' + svgEscape(target.coordinateLine) + '</tspan>' : "") +
				'</text>' +
				'</g>';
		}

		// The plate behind a point's WCS number, which keeps the path out of its digits.
		function getWcsNumberBox({ point, pointSize, wcsNumbers }, fontSize) {
			const width = Math.max(0.62 * (wcsNumbers || []).join("/").length + 0.5, 1.1) * fontSize;
			const baseline = point.y - pointSize - fontSize * 0.35;
			return { left: point.x - width / 2, right: point.x + width / 2, top: baseline - fontSize * 0.95, bottom: baseline + fontSize * 0.25 };
		}

		function getMarkerLegendKeys(target) {
			if (target.markerSlices && target.markerSlices.length) {
				return target.markerSlices.map(slice => slice.key);
			}

			const slice = getMarkerSlice(target);

			return slice ? [slice.key] : [];
		}

		// Beside the point's own marker: a triangle above it, pointing in, where the
		// path enters a subprogram, and one below it where the path leaves.
		function renderSubprogramMarkers(target, keys, x, y) {
			const size = (Number(target.pointSize) || 0) * 1.5;
			const triangle = side => '<path class="endpoint endpoint-subprogram-enter" d="M ' + round(x - size) + ' ' + round(y + side * size * 2.2) + ' H ' + round(x + size) + ' L ' + x + ' ' + round(y + side * size * 0.5) + ' Z" />';
			return (keys.includes("subprogramEnter") ? triangle(-1) : "") + (keys.includes("subprogramLeave") ? triangle(1) : "");
		}

		function renderPointMarker(target, x, y) {
			const keys = getMarkerLegendKeys(target);
			const isSubprogram = key => key === "subprogramEnter" || key === "subprogramLeave";
			if (keys.some(isSubprogram)) {
				const rest = (target.markerSlices || []).filter(slice => !isSubprogram(slice.key));
				const point = Object.assign({}, target, { kind: "endpoint", pointClass: "endpoint", markerSlices: rest });
				return '<g>' + renderPointMarker(point, x, y) + renderSubprogramMarkers(target, keys, x, y) + '</g>';
			}

			if (!target.markerSlices || !target.markerSlices.length) {
				return '<circle class="' + target.pointClass + '" cx="' + x + '" cy="' + y + '" r="' + target.pointSize + '" />';
			}

			if (target.markerSlices.length === 1) {
				return '<circle class="' + target.pointClass + '" cx="' + x + '" cy="' + y + '" r="' + target.pointSize + '" style="fill:' + escapeAttribute(target.markerSlices[0].color) + '" />';
			}

			const radius = Number(target.pointSize) || 0;
			const angleStep = Math.PI * 2 / target.markerSlices.length;
			const slices = target.markerSlices.map((slice, index) => {
				const startAngle = -Math.PI / 2 + index * angleStep;
				const endAngle = startAngle + angleStep;
				const start = makePiePoint(x, y, radius, startAngle);
				const end = makePiePoint(x, y, radius, endAngle);
				const largeArc = angleStep > Math.PI ? 1 : 0;

				return '<path d="M ' + x + ' ' + y + ' L ' + round(start.x) + ' ' + round(start.y) + ' A ' + radius + ' ' + radius + ' 0 ' + largeArc + ' 1 ' + round(end.x) + ' ' + round(end.y) + ' Z" fill="' + escapeAttribute(slice.color) + '" />';
			}).join("");

			return '<g>' + slices +
				'<circle class="' + target.pointClass + '" cx="' + x + '" cy="' + y + '" r="' + radius + '" style="fill:none" />' +
				'</g>';
		}

		function makePiePoint(x, y, radius, angle) {
			return {
				x: x + Math.cos(angle) * radius,
				y: y + Math.sin(angle) * radius
			};
		}

		function renderPlaybackDotSvg(currentDot, unitsPerPixel) {
			if (!currentDot || !currentDot.point) return "";
			const radius = Math.max(0.000001, unitsPerPixel * 5);
			const stroke = Math.max(0.000001, unitsPerPixel * 1.5);
			const tool = (currentDot.tool ? getToolLine(currentDot.tool.row, currentDot.tool.tip, unitsPerPixel) || [] : []).map(at => project(at, currentDot.plane)).filter(Boolean);
			const toolLine = tool.length > 1 ? '<polyline class="playback-tool-axis" fill="none" vector-effect="non-scaling-stroke" points="' + tool.map(at => round(at.x) + "," + round(at.y)).join(" ") + '" />' : "";
			return toolLine + '<circle class="playback-current-dot" cx="' + round(currentDot.point.x) + '" cy="' + round(currentDot.point.y) + '" r="' + radius + '" fill="' + escapeAttribute(currentDot.color) + '" stroke="#1e1e1e" stroke-width="' + stroke + '" />';
		}

		function drawCanvasLayer(state) {
			const canvas = document.getElementById(state && state.canvasId ? state.canvasId : "vision-canvas");

			if (!canvas || !state) {
				return;
			}

			if (data.options.renderer !== "canvas" && drawWebglLayer(canvas, state)) return;
			drawCanvas2dLayer(canvas, state);
		}

		function drawCanvas2dLayer(canvas, state) {
			const rect = canvas.getBoundingClientRect();
			const { width, height, ratio: scale } = getCanvasPixels(rect);

			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}

			const context = canvas.getContext("2d");

			if (!context) {
				return;
			}

			const sceneKey = JSON.stringify([state.planeKey, state.bounds, width, height, scale, state.showGrid,
				state.gridSize, state.colorBy, state.endpointSize, state.arrowSize, state.lineScale,
				state.playback ? state.playback.currentMotionIndex : null, state.link ? linkRevision : null]);
			let cached = canvasSceneKeys.get(canvas);
			context.clearRect(0, 0, width, height);
			if (cached && cached.key === sceneKey && cached.token === state.sceneToken) {
				context.drawImage(cached.surface, 0, 0);
				return;
			}
			context.save();
			context.scale(scale, scale);
			const transform = makeCanvasTransform(state.bounds, rect.width, rect.height);

			drawGrid(context, state.bounds, transform, state.gridSize, state.showGrid);
			const linkStrokes = makeLinkStrokes(state);
			const indexes = getScenePathIndexes(state.sceneToken);
			const rows = queryPathIndex(indexes.rows, state.drawBounds);
			drawLinkStrokes(context, linkStrokes.under, transform);
			drawMotionRows(context, rows, state, transform);
			drawCycleRows(context, queryPathIndex(indexes.cycles, state.drawBounds), state, transform);
			drawLinkStrokes(context, linkStrokes.over, transform);
			drawDirectionArrows(context, state.playbackActive ? rows : getArrowRows(state), state, transform);
			const surface = cached ? cached.surface : document.createElement("canvas");
			if (surface.width !== width) surface.width = width;
			if (surface.height !== height) surface.height = height;
			const surfaceContext = surface.getContext("2d");
			surfaceContext.clearRect(0, 0, width, height);
			surfaceContext.drawImage(canvas, 0, 0);
			canvasSceneKeys.set(canvas, { key: sceneKey, token: state.sceneToken, surface });
			context.restore();
		}

		function drawWebglLayer(canvas, state) {
			const renderer = getWebglRenderer(canvas);
			if (!renderer || renderer.lost) return false;
			const rect = canvas.getBoundingClientRect();
			const { width, height, ratio: pixelRatio } = getCanvasPixels(rect);
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			}
			const playbackMap = state.playback && state.playback.motionIndexByExecutionIndex;
			const sceneChanged = renderer.sceneToken !== state.sceneToken
				|| renderer.colorBy !== state.colorBy
				|| renderer.playbackMap !== playbackMap;
			if (sceneChanged) {
				uploadWebglPathScene(renderer, state);
				renderer.sceneToken = state.sceneToken;
				renderer.colorBy = state.colorBy;
				renderer.playbackMap = playbackMap;
			}
			if (renderer.arrowToken !== state.sceneToken
				|| renderer.arrowPlaybackMap !== playbackMap
				|| renderer.arrowSize !== state.arrowSize
				|| renderer.endpointSize !== state.endpointSize
				|| renderer.arrowUnitsPerPixel !== state.unitsPerPixel
				|| renderer.arrowPlaybackActive !== state.playbackActive
				|| renderer.arrowColorBy !== state.colorBy) {
				uploadWebglArrows(renderer, Object.assign({}, state, { sceneRows: getArrowRows(state) }));
				renderer.arrowPlaybackActive = state.playbackActive;
				renderer.arrowToken = state.sceneToken;
				renderer.arrowPlaybackMap = playbackMap;
				renderer.arrowSize = state.arrowSize;
				renderer.endpointSize = state.endpointSize;
				renderer.arrowUnitsPerPixel = state.unitsPerPixel;
				renderer.arrowColorBy = state.colorBy;
			}
			const linkKey = state.link ? [linkRevision, state.unitsPerPixel, state.colorBy, state.lineScale].join() : "";
			if (renderer.linkToken !== state.sceneToken || renderer.linkKey !== linkKey) {
				uploadWebglLink(renderer, state);
				renderer.linkToken = state.sceneToken;
				renderer.linkKey = linkKey;
			}
			if (state.dots && (renderer.dots !== state.dots || renderer.dotToken !== state.sceneToken)) {
				uploadWebglDots(renderer, state);
				renderer.dots = state.dots;
				renderer.dotToken = state.sceneToken;
			}
			renderer.drawState = state;
			drawWebglScene(renderer, state, width, height, pixelRatio);
			return true;
		}

		function getWebglRenderer(canvas) {
			if (webglRenderers.has(canvas)) return webglRenderers.get(canvas);
			let gl;
			try {
				gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
			} catch {
				return undefined;
			}
			if (!gl || typeof gl.createShader !== "function" || typeof gl.drawArraysInstanced !== "function") {
				webglRenderers.set(canvas, undefined);
				return undefined;
			}
			try {
				const renderer = makeWebglRenderer(gl);
				canvas.addEventListener("webglcontextlost", event => {
					event.preventDefault();
					renderer.lost = true;
				});
				canvas.addEventListener("webglcontextrestored", () => {
					webglRenderers.delete(canvas);
					render();
				});
				webglRenderers.set(canvas, renderer);
				return renderer;
			} catch {
				webglRenderers.set(canvas, undefined);
				return undefined;
			}
		}

		function makeWebglRenderer(gl) {
			const lineVertexSource = [
				"#version 300 es", "precision highp float;",
				"layout(location=0) in vec2 aStart;", "layout(location=1) in vec2 aEnd;",
				"layout(location=2) in vec4 aColor;", "layout(location=3) in float aMotion;",
				"layout(location=4) in float aWidth;", "layout(location=5) in float aRapid;", "layout(location=6) in float aDashPhase;",
				"uniform vec4 uBounds;", "uniform vec2 uViewport;", "uniform float uPixelRatio;",
				"out vec4 vColor;", "flat out float vMotion;", "flat out float vRapid;", "flat out vec2 vLineStartPx;", "flat out vec2 vLineTangent;", "flat out float vDashPhase;", "out float vAcrossPx;", "flat out float vHalfWidth;",
				"void main() {", "  int id = gl_VertexID % 6;",
				"  float t = (id == 1 || id == 2 || id == 4) ? 1.0 : 0.0;",
				"  float side = (id == 0 || id == 1 || id == 3) ? -1.0 : 1.0;",
				"  vec2 startPx = (aStart - uBounds.xy) / uBounds.zw * uViewport;",
				"  vec2 endPx = (aEnd - uBounds.xy) / uBounds.zw * uViewport;",
				"  vec2 direction = endPx - startPx;", "  float lengthPx = max(length(direction), 0.0001);",
				"  vec2 tangent = direction / lengthPx;", "  vec2 normal = vec2(-tangent.y, tangent.x);",
				"  float halfWidth = aWidth * uPixelRatio * 0.5;", "  float outerHalfWidth = halfWidth + 1.0;",
				"  float joinOverlap = min(1.0 * uPixelRatio, lengthPx * 0.25);",
				"  vec2 pixel = mix(startPx, endPx, t) + tangent * mix(-joinOverlap, joinOverlap, t) + normal * side * outerHalfWidth;",
				"  gl_Position = vec4(pixel.x / uViewport.x * 2.0 - 1.0, 1.0 - pixel.y / uViewport.y * 2.0, 0.0, 1.0);",
				"  vColor = aColor;", "  vMotion = aMotion;", "  vRapid = aRapid;", "  vLineStartPx = startPx;", "  vLineTangent = tangent;", "  vDashPhase = aDashPhase;", "  vAcrossPx = side * outerHalfWidth / uPixelRatio;", "  vHalfWidth = aWidth * 0.5;", "}"
			].join("\\n");
			const sharedFragmentSource = [
				"#version 300 es", "precision highp float;", "in vec4 vColor;", "flat in float vMotion;",
				"uniform bool uPlaybackActive;", "uniform float uCurrentMotion;", "out vec4 outColor;",
				"void main() {", "  float alpha = vColor.a;",
				"  if (uPlaybackActive) {", "    if (vMotion < 0.0 || vMotion > uCurrentMotion) discard;",
				"    float age = uCurrentMotion - vMotion;", "    alpha *= age == 0.0 ? 1.0 : max(0.06, 1.0 - age / 24.0);", "  }",
				// Premultiply only after coverage and playback opacity have been applied.
				"  outColor = vec4(vColor.rgb * alpha, alpha);", "}"
			].join("\\n");
			const lineFragmentSource = sharedFragmentSource.replace("void main() {", "uniform float uPixelRatio; uniform vec2 uViewport; flat in vec2 vLineStartPx; flat in vec2 vLineTangent; flat in float vDashPhase; in float vAcrossPx; flat in float vHalfWidth; flat in float vRapid;\\nvoid main() {")
				.replace("  float alpha = vColor.a;", "  float alpha = vColor.a;\\n  float crossAa = max(0.5 * length(vec2(dFdx(vAcrossPx), dFdy(vAcrossPx))), 0.0001);\\n  float strokeDistance = abs(vAcrossPx) - vHalfWidth;\\n  float strokeCoverage = 1.0 - smoothstep(-crossAa, crossAa, strokeDistance);\\n  vec2 fragmentPx = vec2(gl_FragCoord.x, uViewport.y - gl_FragCoord.y);\\n  float dashAlong = vDashPhase + dot(fragmentPx - vLineStartPx, vLineTangent) / uPixelRatio;\\n  float dashAa = max(0.5 * length(vec2(dFdx(dashAlong), dFdy(dashAlong))), 0.0001);\\n  float dashDistance = abs(fract((dashAlong - 4.0) / 14.0 + 0.5) - 0.5) * 14.0 - 4.0;\\n  float dashCoverage = vRapid > 0.5 ? 1.0 - smoothstep(-dashAa, dashAa, dashDistance) : 1.0;\\n  alpha *= strokeCoverage * dashCoverage;\\n  if (alpha <= 0.001) discard;");
			const arrowVertexSource = [
				"#version 300 es", "precision highp float;", "layout(location=0) in vec2 aPosition;",
				"layout(location=1) in vec4 aColor;", "layout(location=2) in float aMotion;",
				"uniform vec4 uBounds;", "uniform vec2 uViewport;", "out vec4 vColor;", "flat out float vMotion;",
				"void main() {", "  vec2 pixel = (aPosition - uBounds.xy) / uBounds.zw * uViewport;",
				"  gl_Position = vec4(pixel.x / uViewport.x * 2.0 - 1.0, 1.0 - pixel.y / uViewport.y * 2.0, 0.0, 1.0);",
				"  vColor = aColor;", "  vMotion = aMotion;", "}"
			].join("\\n");
			const gridVertexSource = [
				"#version 300 es", "precision highp float;", "uniform vec4 uBounds;", "out vec2 vWorld;",
				"void main() {", "  vec2 clip = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);",
				"  vWorld = uBounds.xy + vec2(clip.x * 0.5 + 0.5, 0.5 - clip.y * 0.5) * uBounds.zw;",
				"  gl_Position = vec4(clip, 0.0, 1.0);", "}"
			].join("\\n");
			const gridFragmentSource = [
				"#version 300 es", "precision highp float;", "in vec2 vWorld;", "uniform float uGridSize;", "uniform float uCssPixelsPerWorld;", "uniform float uPixelRatio;", "out vec4 outColor;",
				"void main() {", "  vec2 cellDistance = abs(fract(vWorld / uGridSize + 0.5) - 0.5) * uGridSize;",
				"  float distanceCss = min(cellDistance.x, cellDistance.y) * uCssPixelsPerWorld;", "  float aa = 0.5 / uPixelRatio;",
				"  float coverage = 1.0 - smoothstep(aa, 2.0 * aa, distanceCss);", "  float alpha = 0.18 * coverage;",
				"  outColor = vec4(vec3(0.588) * alpha, alpha);", "}"
			].join("\\n");
			const lineProgram = makeWebglProgram(gl, lineVertexSource, lineFragmentSource);
			const orbitVertexSource = lineVertexSource
				.replace("in vec2 aStart;", "in vec3 aStart;").replace("in vec2 aEnd;", "in vec3 aEnd; uniform vec3 uRight; uniform vec3 uUp;")
				.replace("(aStart - uBounds.xy)", "(vec2(dot(aStart, uRight), -dot(aStart, uUp)) - uBounds.xy)")
				.replace("(aEnd - uBounds.xy)", "(vec2(dot(aEnd, uRight), -dot(aEnd, uUp)) - uBounds.xy)");
			const dotVertexSource = [
				"#version 300 es", "precision highp float;", "layout(location=0) in vec2 aCenter;", "layout(location=1) in float aScale;",
				"uniform vec4 uBounds;", "uniform vec2 uViewport;", "uniform float uOuterRadius;", "out vec2 vFromCenter;", "flat out float vScale;",
				"void main() {", "  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2.0 - 1.0;", "  vScale = aScale;",
				"  vFromCenter = corner * (uOuterRadius * aScale + 1.0);",
				"  vec2 pixel = (aCenter - uBounds.xy) / uBounds.zw * uViewport + vFromCenter;",
				"  gl_Position = vec4(pixel.x / uViewport.x * 2.0 - 1.0, 1.0 - pixel.y / uViewport.y * 2.0, 0.0, 1.0);", "}"
			].join("\\n");
			const dotFragmentSource = [
				"#version 300 es", "precision highp float;", "in vec2 vFromCenter;", "flat in float vScale;", "uniform float uOuterRadius;", "uniform float uInnerRadius;",
				"uniform vec3 uFill;", "uniform vec3 uStroke;", "out vec4 outColor;",
				"void main() {", "  float distancePx = length(vFromCenter);", "  float outer = uOuterRadius * vScale;", "  float inner = uInnerRadius * vScale;",
				"  float alpha = 1.0 - smoothstep(outer - 0.5, outer + 0.5, distancePx);", "  if (alpha <= 0.001) discard;",
				"  outColor = vec4(mix(uFill, uStroke, smoothstep(inner - 0.5, inner + 0.5, distancePx)) * alpha, alpha);", "}"
			].join("\\n");
			let orbitProgram, dotProgram;
			const arrowProgram = makeWebglProgram(gl, arrowVertexSource, sharedFragmentSource);
			const gridProgram = makeWebglProgram(gl, gridVertexSource, gridFragmentSource);
			return {
				gl, lineProgram, orbitBuffer: gl.createBuffer(), dotBuffer: gl.createBuffer(),
				// Compiled when first needed, so opening a report doesn't wait for them.
				get orbitProgram() { return orbitProgram || (orbitProgram = makeWebglProgram(gl, orbitVertexSource, lineFragmentSource)); },
				get dotProgram() { return dotProgram || (dotProgram = makeWebglProgram(gl, dotVertexSource, dotFragmentSource)); },
				 arrowProgram, gridProgram, lineBuffer: gl.createBuffer(), dashPhaseBuffer: gl.createBuffer(), arrowBuffer: gl.createBuffer(),
				lineCount: 0, arrowCount: 0, sceneToken: undefined, arrowKey: "", lost: false,
				linkUnder: { gl, lineBuffer: gl.createBuffer(), dashPhaseBuffer: gl.createBuffer(), lineCount: 0 },
				linkOver: { gl, lineBuffer: gl.createBuffer(), dashPhaseBuffer: gl.createBuffer(), lineCount: 0 }
			};
		}

		function makeWebglProgram(gl, vertexSource, fragmentSource) {
			const compile = (type, source) => {
				const shader = gl.createShader(type);
				gl.shaderSource(shader, source);
				gl.compileShader(shader);
				if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "Vision WebGL shader failed to compile.");
				return shader;
			};
			const program = gl.createProgram();
			gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
			gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
			gl.linkProgram(program);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Vision WebGL program failed to link.");
			return program;
		}

		function uploadWebglPathScene(renderer, state) {
			const values = [];
			const sceneBounds = state.sceneToken && state.sceneToken.bounds;
			renderer.origin = sceneBounds ? {
				x: sceneBounds.minX + sceneBounds.width / 2,
				y: sceneBounds.minY + sceneBounds.height / 2
			} : { x: 0, y: 0 };
			for (const row of state.sceneRows || []) {
				const rapid = row.motionCode === 0;
				appendWebglPolyline(values, row, getMotionStrokeColor(row, state.colorBy), (rapid ? 1.1 : 1.4) * state.lineScale, rapid, state, renderer.origin);
			}
			for (const cycle of state.sceneCycles || []) appendWebglPolyline(values, cycle, getCycleStrokeColor(cycle, state.colorBy), 1.45 * state.lineScale, false, state, renderer.origin);
			uploadWebglLines(renderer, values);
		}

		// A layer is the renderer, for the path, or one of its link layers.
		function uploadWebglLines(layer, values) {
			const gl = layer.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, layer.lineBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
			layer.lineCount = values.length / 12;
			layer.dashDistances = new Float64Array(layer.lineCount);
			for (let index = 0; index < layer.lineCount; index++) layer.dashDistances[index] = values[index * 12 + 11];
			layer.dashScaleKey = undefined;
		}

		function uploadWebglLink(renderer, state) {
			const strokes = makeLinkStrokes(state);
			for (const [layer, items] of [[renderer.linkUnder, strokes.under], [renderer.linkOver, strokes.over]]) {
				const values = [];
				for (const item of items) appendWebglPolyline(values, item, item.color, item.width, item.rapid, state, renderer.origin);
				uploadWebglLines(layer, values);
			}
		}

		// Rapid dashes are measured along the line from a fixed scene point, in one
		// direction whichever way the move runs. Moves over the same line (an
		// approach and its retract) then dash in step instead of filling each
		// other's gaps, and near-parallel moves stay close to in step.
		function appendWebglPolyline(values, row, color, width, rapid, state, origin = { x: 0, y: 0 }) {
			const points = row && row.projectedPoints;
			if (!points || points.length < 2) return;
			const rgba = webglColor(color);
			const motion = getWebglMotionIndex(row, state);
			for (let index = 1; index < points.length; index++) {
				let start = points[index - 1], end = points[index];
				if (!start || !end) continue;
				let dashOffset = 0;
				if (rapid) {
					if (end.x < start.x || (end.x === start.x && end.y < start.y)) [start, end] = [end, start];
					const dx = end.x - start.x, dy = end.y - start.y;
					const length = Math.hypot(dx, dy);
					if (length > 0) dashOffset = ((start.x - origin.x) * dx + (start.y - origin.y) * dy) / length;
				}
				values.push(start.x - origin.x, start.y - origin.y, end.x - origin.x, end.y - origin.y, rgba[0], rgba[1], rgba[2], rgba[3], motion, width, rapid ? 1 : 0, dashOffset);
			}
		}

		// One arrow in a neighbourhood of 46 pixels, the longest move's, so that they
		// don't cover a dense path. Playback has all of its trail's.
		function getArrowRows(state) {
			if (state.playbackActive) return state.sceneRows || [];
			const scene = state.sceneToken;
			if (!scene.arrowOrder) {
				scene.arrowOrder = state.sceneRows.map((row, index) => {
					const { minX, maxX, minY, maxY } = row.projectedBounds;
					return { row, index, extent: Math.max(maxX - minX, maxY - minY) };
				}).sort((left, right) => right.extent - left.extent || left.index - right.index);
			}
			// No path is longer than its extent by more than this, but one with loops.
			const shortest = (state.endpointSize + Math.max(state.arrowSize * 0.5, state.unitsPerPixel * 4)) / 3.2;
			const cellSize = state.unitsPerPixel * 46;
			const filled = new Set(), chosen = [];
			for (const { row, extent } of scene.arrowOrder) {
				if (extent < shortest) break;
				const x = Math.floor(row.projectedEnd.x / cellSize), y = Math.floor(row.projectedEnd.y / cellSize);
				let isNear = false;
				for (let dx = -1; dx <= 1 && !isNear; dx++) for (let dy = -1; dy <= 1; dy++) isNear = isNear || filled.has((x + dx) * 67108864 + y + dy);
				if (isNear) continue;
				filled.add(x * 67108864 + y);
				chosen.push(row);
			}
			return chosen;
		}

		// Runs for every zoom step, so it reuses one array and takes the common
		// two-point move without building objects.
		function uploadWebglArrows(renderer, state) {
			const rows = state.sceneRows || [];
			if (!renderer.arrowValues || renderer.arrowValues.length < rows.length * 21) renderer.arrowValues = new Float32Array(rows.length * 21);
			const values = renderer.arrowValues;
			const origin = renderer.origin || { x: 0, y: 0 };
			const inset = state.endpointSize + state.unitsPerPixel * 0.5;
			const minimumLength = inset + Math.max(state.arrowSize * 0.5, state.unitsPerPixel * 4);
			const size = Math.max(state.unitsPerPixel * 4, state.arrowSize);
			const wing = size * 0.45;
			let at = 0;
			for (const row of rows) {
				const points = row.projectedPoints;
				let x, y, dx, dy;
				if (points.length === 2) {
					dx = points[1].x - points[0].x;
					dy = points[1].y - points[0].y;
					if (!(Math.hypot(dx, dy) >= minimumLength)) continue;
				} else {
					const segment = calculateDirectionArrowSegment(points, state.endpointSize, state.arrowSize, state.unitsPerPixel);
					if (!segment) continue;
					({ x, y } = segment.end);
					dx = x - segment.start.x;
					dy = y - segment.start.y;
				}
				const length = Math.hypot(dx, dy);
				if (!Number.isFinite(length) || length <= 0) continue;
				const ux = dx / length, uy = dy / length;
				if (points.length === 2) {
					x = points[1].x - ux * inset;
					y = points[1].y - uy * inset;
				}
				x -= origin.x;
				y -= origin.y;
				const color = webglColor(getMotionStrokeColor(row, state.colorBy));
				const motion = getWebglMotionIndex(row, state);
				for (let corner = 0; corner < 3; corner++) {
					const side = corner === 0 ? 0 : corner === 1 ? wing : -wing;
					const back = corner === 0 ? 0 : size;
					values[at++] = x - ux * back - uy * side;
					values[at++] = y - uy * back + ux * side;
					values[at++] = color[0];
					values[at++] = color[1];
					values[at++] = color[2];
					values[at++] = color[3];
					values[at++] = motion;
				}
			}
			const gl = renderer.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, renderer.arrowBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, values.subarray(0, at), gl.DYNAMIC_DRAW);
			renderer.arrowCount = at / 7;
		}

		function uploadWebglDots(renderer, state) {
			const { points, scales, count } = state.dots;
			const origin = renderer.origin || { x: 0, y: 0 };
			const values = new Float32Array(count * 3);
			for (let index = 0; index < count; index++) {
				values[index * 3] = points[index * 2] - origin.x;
				values[index * 3 + 1] = points[index * 2 + 1] - origin.y;
				values[index * 3 + 2] = scales[index];
			}
			const gl = renderer.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, renderer.dotBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
		}

		// The same circle as the overlay's .endpoint: filled, with a thin outline.
		function drawWebglDots(renderer, state, width, height, pixelRatio) {
			const gl = renderer.gl, program = renderer.dotProgram;
			const colors = getLinkColors();
			const uniform = name => gl.getUniformLocation(program, name);
			const origin = renderer.origin || { x: 0, y: 0 };
			const halfOutline = 0.375 * state.lineScale;
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, renderer.dotBuffer);
			for (const [location, size, offset] of [[0, 2, 0], [1, 1, 8]]) {
				gl.enableVertexAttribArray(location);
				gl.vertexAttribPointer(location, size, gl.FLOAT, false, 12, offset);
				gl.vertexAttribDivisor(location, 1);
			}
			for (const location of [2, 3, 4, 5, 6]) gl.disableVertexAttribArray(location);
			gl.uniform4f(uniform("uBounds"), state.bounds.minX - origin.x, state.bounds.minY - origin.y, state.bounds.width, state.bounds.height);
			gl.uniform2f(uniform("uViewport"), width, height);
			gl.uniform1f(uniform("uOuterRadius"), (data.options.endpointSize + halfOutline) * pixelRatio);
			gl.uniform1f(uniform("uInnerRadius"), Math.max(0, data.options.endpointSize - halfOutline) * pixelRatio);
			gl.uniform3fv(uniform("uFill"), webglColor(colors.bright).slice(0, 3));
			gl.uniform3fv(uniform("uStroke"), webglColor(colors.background).slice(0, 3));
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, state.dots.count);
			for (const location of [0, 1]) gl.vertexAttribDivisor(location, 0);
		}

		function getWebglMotionIndex(row, state) {
			const map = state.playback && state.playback.motionIndexByExecutionIndex;
			return map && Number.isFinite(row && row.executionIndex) && map.has(row.executionIndex) ? map.get(row.executionIndex) : -1;
		}

		// Not to be changed by callers: the same colour is packed for every move.
		function webglColor(value) {
			const known = webglColor.known || (webglColor.known = new Map());
			if (known.has(value)) return known.get(value);
			const remember = color => { known.set(value, color); return color; };
			const text = String(value || "#ffffff").trim();
			const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
			if (hex) {
				const source = hex[1].length === 3 ? hex[1].split("").map(character => character + character).join("") : hex[1];
				return remember([parseInt(source.slice(0, 2), 16) / 255, parseInt(source.slice(2, 4), 16) / 255, parseInt(source.slice(4, 6), 16) / 255, 1]);
			}
			// calculateBoostedToolColor returns modern space-separated HSL. Canvas
			// resolves that CSS directly; convert the same form before GPU upload.
			const hsl = text.match(/^hsl[(][ ]*(-?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))[ ]+(-?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))%[ ]+(-?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))%[ ]*[)]$/i);
			if (!hsl) return [1, 1, 1, 1];
			const hue = ((Number(hsl[1]) % 360) + 360) % 360 / 360;
			const saturation = Math.max(0, Math.min(1, Number(hsl[2]) / 100));
			const lightness = Math.max(0, Math.min(1, Number(hsl[3]) / 100));
			const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
			const section = hue * 6;
			const secondary = chroma * (1 - Math.abs(section % 2 - 1));
			const match = lightness - chroma / 2;
			const channels = section < 1 ? [chroma, secondary, 0]
				: section < 2 ? [secondary, chroma, 0]
					: section < 3 ? [0, chroma, secondary]
						: section < 4 ? [0, secondary, chroma]
							: section < 5 ? [secondary, 0, chroma]
								: [chroma, 0, secondary];
			return remember([channels[0] + match, channels[1] + match, channels[2] + match, 1]);
		}

		function drawWebglScene(renderer, state, width, height, pixelRatio) {
			const gl = renderer.gl;
			gl.viewport(0, 0, width, height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			// Both the shader output and browser compositor use premultiplied alpha.
			// SRC_ALPHA here would darken edges and square playback trail opacity.
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			if (state.showGrid) drawWebglGrid(renderer, state, width, pixelRatio);
			for (const layer of state.link ? [renderer.linkUnder, renderer, renderer.linkOver] : [renderer]) {
				updateWebglDashPhases(layer, state, width, pixelRatio);
				drawWebglBuffer(renderer, renderer.lineProgram, layer.lineBuffer, layer.lineCount, 12, true, state, width, height, pixelRatio, layer.dashPhaseBuffer);
			}
			drawWebglBuffer(renderer, renderer.arrowProgram, renderer.arrowBuffer, renderer.arrowCount, 7, false, state, width, height, pixelRatio);
			if (state.dots) drawWebglDots(renderer, state, width, height, pixelRatio);
		}

		function drawWebglGrid(renderer, state, width, pixelRatio) {
			const gl = renderer.gl;
			const cssPixelsPerWorldUnit = width / Math.max(0.000001, pixelRatio * state.bounds.width);
			const gridSize = normalizeGridSize(state.gridSize);
			if (!Number.isFinite(gridSize) || gridSize <= 0) return;
			const originX = Math.floor(state.bounds.minX / gridSize) * gridSize;
			const originY = Math.floor(state.bounds.minY / gridSize) * gridSize;
			gl.useProgram(renderer.gridProgram);
			gl.uniform4f(gl.getUniformLocation(renderer.gridProgram, "uBounds"), state.bounds.minX - originX, state.bounds.minY - originY, state.bounds.width, state.bounds.height);
			gl.uniform1f(gl.getUniformLocation(renderer.gridProgram, "uGridSize"), gridSize);
			gl.uniform1f(gl.getUniformLocation(renderer.gridProgram, "uCssPixelsPerWorld"), cssPixelsPerWorldUnit);
			gl.uniform1f(gl.getUniformLocation(renderer.gridProgram, "uPixelRatio"), pixelRatio);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}

		function updateWebglDashPhases(layer, state, width, pixelRatio) {
			if (!layer.lineCount || !layer.dashDistances) return;
			const cssPixelsPerWorldUnit = width / Math.max(0.000001, pixelRatio * state.bounds.width);
			const scaleKey = Math.round(cssPixelsPerWorldUnit * 1000000000) / 1000000000;
			if (layer.dashScaleKey === scaleKey) return;
			const periodWorld = 14 / Math.max(0.000001, cssPixelsPerWorldUnit);
			const phases = new Float32Array(layer.lineCount);
			for (let index = 0; index < layer.lineCount; index++) {
				const distance = layer.dashDistances[index];
				phases[index] = ((distance % periodWorld) + periodWorld) % periodWorld * cssPixelsPerWorldUnit;
			}
			const gl = layer.gl;
			gl.bindBuffer(gl.ARRAY_BUFFER, layer.dashPhaseBuffer);
			gl.bufferData(gl.ARRAY_BUFFER, phases, gl.DYNAMIC_DRAW);
			layer.dashScaleKey = scaleKey;
		}

		function drawWebglBuffer(renderer, program, buffer, count, stride, lines, state, width, height, pixelRatio, dashPhaseBuffer) {
			if (!count) return;
			const gl = renderer.gl;
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			const bytes = stride * 4;
			gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, bytes, 0);
			if (lines) {
				gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, bytes, 2 * 4);
				gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bytes, 4 * 4);
				gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, bytes, 8 * 4);
				gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, bytes, 9 * 4);
				gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, bytes, 10 * 4);
				gl.bindBuffer(gl.ARRAY_BUFFER, dashPhaseBuffer);
				gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 4, 0);
				for (const location of [0, 1, 2, 3, 4, 5, 6]) gl.vertexAttribDivisor(location, 1);
			} else {
				gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, bytes, 2 * 4);
				gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, bytes, 6 * 4);
			}
			const origin = renderer.origin || { x: 0, y: 0 };
			gl.uniform4f(gl.getUniformLocation(program, "uBounds"), state.bounds.minX - origin.x, state.bounds.minY - origin.y, state.bounds.width, state.bounds.height);
			gl.uniform2f(gl.getUniformLocation(program, "uViewport"), width, height);
			const active = state.playbackActive === true;
			gl.uniform1i(gl.getUniformLocation(program, "uPlaybackActive"), active ? 1 : 0);
			gl.uniform1f(gl.getUniformLocation(program, "uCurrentMotion"), active ? state.playback.currentMotionIndex : -1);
			if (lines) {
				gl.uniform1f(gl.getUniformLocation(program, "uPixelRatio"), pixelRatio);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
				for (const location of [0, 1, 2, 3, 4, 5, 6]) gl.vertexAttribDivisor(location, 0);
			} else {
				gl.drawArrays(gl.TRIANGLES, 0, count);
			}
		}

		function normalizeGridSize(value) {
			const size = Number(value);
			return Number.isFinite(size) && size > 0 ? Math.max(0.001, Math.min(size, 1000000)) : 10;
		}

		function drawGrid(context, bounds, transform, size, showGrid) {
			if (!showGrid || !bounds || !Number.isFinite(size) || size <= 0) return;
			const verticalCount = Math.ceil(bounds.width / size) + 1;
			const horizontalCount = Math.ceil(bounds.height / size) + 1;

			// A very small program-unit grid can otherwise create enough lines to
			// make panning sluggish. The entered size remains intact for closer zoom.
			if (verticalCount > 500 || horizontalCount > 500) return;

			context.save();
			context.strokeStyle = "rgba(150, 150, 150, 0.18)";
			context.lineWidth = 1;
			context.beginPath();
			const startX = Math.ceil(bounds.minX / size) * size;
			const startY = Math.ceil(bounds.minY / size) * size;
			const maxX = bounds.minX + bounds.width;
			const maxY = bounds.minY + bounds.height;

			for (let x = startX; x <= maxX + size * 0.000001; x += size) {
				const screenX = transform.x({ x, y: 0 });
				context.moveTo(screenX, 0);
				context.lineTo(screenX, transform.y({ x: 0, y: maxY }));
			}
			for (let y = startY; y <= maxY + size * 0.000001; y += size) {
				const screenY = transform.y({ x: 0, y });
				context.moveTo(0, screenY);
				context.lineTo(transform.x({ x: maxX, y: 0 }), screenY);
			}
			context.stroke();
			context.restore();
		}

		function getPlaybackProjectionIndex(projected) {
			let index = playbackProjectionIndexes.get(projected);
			if (index) return index;
			const candidates = [...(projected.positionEvents || []), ...projected.rows, ...projected.cycles, ...projected.toolChanges, ...projected.events]
				.filter(row => Number.isFinite(row.executionIndex)).sort((a, b) => a.executionIndex - b.executionIndex);
			let point, position, cAxisMode, cAxisRetained, machiningMode;
			const positions = candidates.map(row => {
				point = row.projectedEnd || row.projectedPoint || (row.projectedPoints && row.projectedPoints[row.projectedPoints.length - 1]) || point;
				position = row.end || row.position || row.point || position;
				if (row.cAxisMode !== undefined) cAxisMode = row.cAxisMode;
				if (row.cAxisRetained !== undefined) cAxisRetained = row.cAxisRetained;
				if (row.machiningMode !== undefined) machiningMode = row.machiningMode;
				return { executionIndex: row.executionIndex, point, position, cAxisMode, cAxisRetained, machiningMode };
			});
			index = { positions, motions: new Map([...projected.rows, ...projected.cycles].map(row => [row.executionIndex, row])) };
			playbackProjectionIndexes.set(projected, index);
			return index;
		}

		function getPlaybackLocation(projected) {
			const positions = getPlaybackProjectionIndex(projected).positions;
			let low = 0, high = positions.length;
			while (low < high) {
				const middle = (low + high) >>> 1;
				if (positions[middle].executionIndex <= playback.cursor) low = middle + 1;
				else high = middle;
			}
			return positions[low - 1];
		}

		// The tool part of the way through a move that turns it.
		function turnTool(row, fraction) {
			const path = row.toolAxisPath;
			if (!path || fraction >= 1) return row;
			const at = Math.max(0, fraction) * (path.length - 1), index = Math.floor(at);
			const axis = path[index].map((value, place) => value + (path[index + 1][place] - value) * (at - index));
			const length = Math.hypot(axis[0], axis[1], axis[2]) || 1;
			return { toolAxis: axis.map(value => value / length) };
		}

		function getCurrentPlaybackDot(projected) {
			if (!playback || !playback.active) return undefined;
			const location = getPlaybackLocation(projected);
			const progress = playback.progress && playback.progress.step.row ? playback.progress : undefined;
			const point = progress ? project(getPlaybackPath(progress.step.row, progress.fraction).at(-1) || {}, projected.plane) : location && location.point;
			if (!point) return undefined;
			const row = progress ? progress.step.row : getPlaybackProjectionIndex(projected).motions.get(playback.cursor);
			return { point, color: getPlaybackDotColor(playback.entries[playback.cursor], row), tool: row && row.toolAxis ? { row: turnTool(row, progress ? progress.fraction : 1), tip: (progress ? getPlaybackPath(row, progress.fraction) : row.points || []).slice(-1)[0] } : undefined, plane: projected.plane };
		}

		function getCurrentPlaybackPosition(projected) {
			if (!playback || !playback.active) return undefined;
			const location = getPlaybackLocation(projected);
			if (!location || !location.position) return location && location.position;
			const { cAxisMode, cAxisRetained, machiningMode } = location;
			if (playback.progress && playback.progress.step.row) {
				return { ...getPlaybackProgressPosition(playback.progress), cAxisMode, cAxisRetained, machiningMode: playback.progress.step.row.machiningMode };
			}
			return { ...location.position, cAxisMode, cAxisRetained, machiningMode };
		}

		// A straight move is read from its ends. An arc, or a move between work frames,
		// is read from its path, as far from its end as the path is.
		function getPlaybackProgressPosition({ step: { row }, fraction }) {
			const start = row.start || {}, end = row.end || {};
			const position = { ...end };
			const path = getPlaybackPath(row, fraction);
			const here = path[path.length - 1], last = (row.points || [])[row.points.length - 1];
			const usesPath = here && last && !row.isPlaced && (row.motionCode > 1 || row.startCoordinateSystem !== row.endCoordinateSystem);
			const left = usesPath && { x: here.x - last.x, y: here.y - last.y, z: here.z - last.z };
			if (left && row.turnedBy) {
				// Back to the shape's own X and C.
				const turn = -row.turnedBy * Math.PI / 180, { x, y } = left;
				left.x = x * Math.cos(turn) - y * Math.sin(turn);
				left.y = x * Math.sin(turn) + y * Math.cos(turn);
			}
			for (const axis of ["x", "y", "z", "c"]) {
				if (!Number.isFinite(end[axis])) continue;
				if (usesPath && axis !== "c") position[axis] = end[axis] + left[axis] * (axis === "x" && data.options.xAxisMode === "diameter" ? 2 : 1);
				else if (Number.isFinite(start[axis])) position[axis] = start[axis] + (end[axis] - start[axis]) * fraction;
			}
			return position;
		}

		function updatePlaybackPositionReadout(position) {
			if (!playbackPositionReadout) return;
			const axes = playback && playback.active ? playback.usedAxes : [];
			if (!position || !axes.length) {
				playbackPositionReadout.classList.remove("open");
				playbackPositionReadout.textContent = "";
				return;
			}
			playbackPositionReadout.innerHTML = axes.map(axis => {
				const value = position[axis];
				const text = Number.isFinite(value) ? formatAxisNumber(value, data.options.humanFormat) : "—";
				const mode = axis === "c" && position.cAxisMode === false
					? position.cAxisRetained ? " (Lathe mode; retained)" : " (Lathe mode)" : "";
				return '<span class="playback-position-axis axis-' + axis + '"><span class="axis-letter">' + axis.toUpperCase() + '</span> ' + svgEscape(text + mode) + '</span>';
			}).join("") + (position.machiningMode ? '<span class="playback-position-axis">' + svgEscape(position.machiningMode) + '</span>' : "");
			playbackPositionReadout.classList.add("open");
		}

		function getPlaybackDotColor(entry, motionRow) {
			// What Trace ran, without comments. A word's letter isn't in a name such as #T1 or COS[.
			const code = String(entry && entry.effectiveCodeLine || "").replace(/\\s/g, "");
			if (/(?<![A-Z#_])T[-+#\\d[]/i.test(code)) return "#88ff00";
			if (motionRow) return motionRow.motionCode === 0 ? "${RAPID_COLOR}" : "${CUT_COLOR}";
			if (code.includes("=")) return "#eb17e4";
			if (/(?<![A-Z#_])S[-+#.\\d[]/i.test(code)) return "#ff2b2b";
			if (/(?<![A-Z#_])M[#\\d[]/i.test(code)) return "#9CDCFE";
			if (/(?<![A-Z#_])G(?:41|42|43|44|46)(?!\\d)/i.test(code)) return "#1f7a3a";
			if (/(?<![A-Z#_])G(?:40|49)(?!\\d)/i.test(code)) return "#8e44ad";
			return "#2F6DA5";
		}

		function drawCurrentPlaybackDot(context, currentDot, transform) {
			if (!currentDot || !currentDot.point) return;
			context.save();
			context.beginPath();
			context.arc(transform.x(currentDot.point), transform.y(currentDot.point), 5, 0, Math.PI * 2);
			context.fillStyle = currentDot.color;
			context.strokeStyle = "#1e1e1e";
			context.lineWidth = 1.5;
			context.fill();
			context.stroke();
			context.restore();
		}

		function makeCanvasTransform(bounds, width, height) {
			return {
				scaleX: width / bounds.width,
				scaleY: height / bounds.height,
				x: point => (point.x - bounds.minX) / bounds.width * width,
				y: point => (point.y - bounds.minY) / bounds.height * height
			};
		}

		function drawMotionRows(context, rows, state, transform) {
			const buckets = new Map();

			for (const row of rows) {
				const alpha = getPlaybackRowAlpha(row, state.playback);
				if (alpha <= 0) continue;
				const color = getMotionStrokeColor(row, state.colorBy);
				const width = (row.motionCode === 0 ? 1.1 : 1.4) * state.lineScale;
				const dash = row.motionCode === 0 ? "8,6" : "";
				const key = color + "|" + width + "|" + dash + "|" + alpha;
				const bucket = buckets.get(key) || {
					color,
					width,
					alpha,
					dash: row.motionCode === 0 ? [8, 6] : undefined,
					rows: []
				};
				bucket.rows.push(row.projectedPoints);
				buckets.set(key, bucket);
			}

			for (const bucket of buckets.values()) {
				drawPolylineBucket(context, bucket.rows, bucket, transform);
			}
		}

		function drawCycleRows(context, cycles, state, transform) {
			const buckets = new Map();

			for (const cycle of cycles) {
				const alpha = getPlaybackRowAlpha(cycle, state.playback);
				if (alpha <= 0) continue;
				const color = getCycleStrokeColor(cycle, state.colorBy);
				const width = 1.45 * state.lineScale;
				const key = color + "|" + width + "|" + alpha;
				const bucket = buckets.get(key) || {
					color,
					width,
					alpha,
					rows: []
				};
				bucket.rows.push(cycle.projectedPoints);
				buckets.set(key, bucket);
			}

			for (const bucket of buckets.values()) {
				drawPolylineBucket(context, bucket.rows, bucket, transform);
			}
		}

		function drawPolylineBucket(context, pointSets, style, transform) {
			context.save();
			context.globalAlpha = Number.isFinite(style.alpha) ? style.alpha : 1;
			context.beginPath();
			context.strokeStyle = style.color;
			context.lineWidth = Math.max(0.5, style.width || 1);
			context.lineCap = "round";
			context.lineJoin = "round";
			context.setLineDash(style.dash || []);
			if (typeof Path2D !== "undefined") {
				const combined = new Path2D();
				const origin = { x: 0, y: 0 };
				const matrix = { a: transform.scaleX, b: 0, c: 0,
					d: transform.scaleY, e: transform.x(origin), f: transform.y(origin) };
				for (let start = 0; start < pointSets.length; start += 128) {
					const end = Math.min(start + 128, pointSets.length);
					const first = pointSets[start], last = pointSets[end - 1];
					if (!first) continue;
					let cached = pathChunkCache.get(first);
					// Verify every reference: filtering can change the middle of a chunk.
					if (!cached || cached.last !== last || cached.sets.length !== end - start ||
						cached.sets.some((points, offset) => points !== pointSets[start + offset])) {
						const path = new Path2D();
						let bytes = 128;
						for (let i = start; i < end; i++) {
							const points = pointSets[i];
							if (!points || points.length < 2) continue;
							path.moveTo(points[0].x, points[0].y);
							for (let j = 1; j < points.length; j++) path.lineTo(points[j].x, points[j].y);
							bytes += points.length * 32;
						}
						if (pathChunkBytes + bytes > pathChunkLimitBytes) {
							pathChunkCache = new WeakMap(); pathChunkBytes = 0;
						}
						cached = { path, sets: pointSets.slice(start, end), last, bytes };
						if (bytes <= pathChunkLimitBytes) { pathChunkCache.set(first, cached); pathChunkBytes += bytes; }
					}
					combined.addPath(cached.path, matrix);
				}
				context.stroke(combined);
				context.restore();
				return;
			}

			for (const points of pointSets) {
				if (!points || points.length < 2) {
					continue;
				}

				context.moveTo(transform.x(points[0]), transform.y(points[0]));

				for (let index = 1; index < points.length; index++) {
					context.lineTo(transform.x(points[index]), transform.y(points[index]));
				}
			}

			context.stroke();
			context.restore();
		}

		function drawDirectionArrows(context, rows, state, transform) {
			const buckets = new Map();

			for (const row of rows) {
				const alpha = getPlaybackRowAlpha(row, state.playback);
				if (alpha <= 0) continue;
				const arrowSegment = makeDirectionArrowSegment(row.projectedPoints, state.endpointSize, state.arrowSize, state.unitsPerPixel);

				if (!arrowSegment) {
					continue;
				}

				const color = getMotionStrokeColor(row, state.colorBy);
				const width = 1.35 * state.lineScale;
				const size = Math.max(6, state.arrowSize / Math.max(state.unitsPerPixel, 0.000001));
				const key = color + "|" + width + "|" + size + "|" + alpha;
				const bucket = buckets.get(key) || {
					color,
					width,
					size,
					alpha,
					segments: []
				};
				bucket.segments.push(arrowSegment);
				buckets.set(key, bucket);
			}

			for (const bucket of buckets.values()) {
				drawArrowBucket(context, bucket, transform);
			}
		}

		function drawArrowBucket(context, bucket, transform) {
			context.save();
			context.globalAlpha = Number.isFinite(bucket.alpha) ? bucket.alpha : 1;
			context.strokeStyle = bucket.color;
			context.fillStyle = bucket.color;
			context.lineWidth = Math.max(0.5, bucket.width || 1);
			context.lineCap = "round";
			context.beginPath();

			const triangles = [];
			const size = Math.max(4, Math.min(28, bucket.size));
			const wing = size * 0.45;

			for (const segment of bucket.segments) {
				const start = {
					x: transform.x(segment.start),
					y: transform.y(segment.start)
				};
				const end = {
					x: transform.x(segment.end),
					y: transform.y(segment.end)
				};
				const dx = end.x - start.x;
				const dy = end.y - start.y;
				const length = Math.hypot(dx, dy);

				if (!Number.isFinite(length) || length <= 0) {
					continue;
				}

				const ux = dx / length;
				const uy = dy / length;
				context.moveTo(start.x, start.y);
				context.lineTo(end.x, end.y);
				triangles.push([
					end,
					{ x: end.x - ux * size - uy * wing, y: end.y - uy * size + ux * wing },
					{ x: end.x - ux * size + uy * wing, y: end.y - uy * size - ux * wing }
				]);
			}

			context.stroke();
			context.beginPath();

			for (const triangle of triangles) {
				context.moveTo(triangle[0].x, triangle[0].y);
				context.lineTo(triangle[1].x, triangle[1].y);
				context.lineTo(triangle[2].x, triangle[2].y);
				context.closePath();
			}

			context.fill();
			context.restore();
		}

		// What gives a path its colour: "tool", "depth" or "move", its kind of move.
		// Depth has other colours on a light background.
		function getPathColoring() {
			if (toolColorsInput.checked) return "tool";
			if (!depthColorsInput.checked) return "move";
			const [red, green, blue] = webglColor(getLinkColors().background);
			return red * 0.3 + green * 0.59 + blue * 0.11 > 0.5 ? "depth light" : "depth";
		}

		function getMotionStrokeColor(row, colorBy) {
			if (colorBy === "tool" && row.toolColor) {
				return boostToolColor(row.toolColor);
			}

			if (DEPTH_COLORS[colorBy]) return row.motionCode === 0 ? DEPTH_COLORS[colorBy].rapid : getDepthColor(getRowDepth(row), colorBy);
			return row.motionCode === 0 ? "${RAPID_COLOR}" : "${CUT_COLOR}";
		}

		function getCycleStrokeColor(cycle, colorBy) {
			if (DEPTH_COLORS[colorBy]) return getDepthColor(getRowDepth(cycle), colorBy);
			return colorBy === "tool" && cycle.toolColor ? boostToolColor(cycle.toolColor) : "${CYCLE_COLOR}";
		}

		// How deep a cut goes, in program coordinates: its lowest Z, or on a lathe its
		// lowest X.
		function getRowDepth(row) {
			const axis = isoLathe ? "x" : "z";
			return Math.min(...[row.start, row.end].map(position => position ? position[axis] : undefined).filter(Number.isFinite));
		}

		// The depths of the report's cuts, whatever is filtered: { top, bottom }. When
		// most cutting is below Z0, feed moves above it count as Z0.
		function getDepthRange() {
			if (depthRange) return depthRange;
			let top = -Infinity, bottom = Infinity, length = 0, below = 0;
			for (const row of data.rows) {
				if (row.type !== "cycle" && (row.type !== "motion" || row.motionCode === 0)) continue;
				const depth = getRowDepth(row);
				if (!Number.isFinite(depth)) continue;
				top = Math.max(top, depth);
				bottom = Math.min(bottom, depth);
				length += row.distance || 0;
				if (depth <= 0) below += row.distance || 0;
			}
			if (!isoLathe && bottom < 0 && below * 2 > length) top = Math.min(top, 0);
			return depthRange = { top, bottom };
		}

		// In 48 steps, as each colour is a stroke of its own on a canvas.
		function getDepthColor(depth, colorBy) {
			const { top, bottom } = getDepthRange();
			const { stops, unknown } = DEPTH_COLORS[colorBy];
			if (!Number.isFinite(depth)) return unknown;
			const share = top > bottom ? Math.round(Math.max(0, Math.min(1, (top - depth) / (top - bottom))) * 48) / 48 : 0;
			const next = Math.max(1, stops.findIndex(stop => stop[0] >= share));
			const [from, to] = [stops[next - 1], stops[next]];
			const ratio = (share - from[0]) / (to[0] - from[0]);
			return "#" + [1, 2, 3].map(channel => Math.round(from[channel] + (to[channel] - from[channel]) * ratio).toString(16).padStart(2, "0")).join("");
		}

		function updateDepthKey(colorBy) {
			const key = document.getElementById("depthKey");
			key.hidden = !DEPTH_COLORS[colorBy] || !Number.isFinite(getDepthRange().top);
			if (key.hidden) return;
			key.classList.toggle("beside-iso", !dualView && planeSelect.value === "iso");
			const { top, bottom } = getDepthRange();
			const name = depth => (isoLathe ? "X" : "Z") + formatAxisNumber(depth, data.options.humanFormat, true);
			document.getElementById("depthKeyTop").textContent = name(top);
			document.getElementById("depthKeyBottom").textContent = name(bottom);
			document.getElementById("depthKeyScale").style.background = "linear-gradient("
				+ DEPTH_COLORS[colorBy].stops.map(([share, ...color]) => "rgb(" + color.join(",") + ") " + share * 100 + "%").join(",") + ")";
		}

		// The lines a row belongs to: its own, and for a move of another file, the
		// calling line in this program too.
		function getRowLinkLines(row) {
			const lines = Number.isFinite(row.lineNumber) ? [{ uri: "", line: row.lineNumber - 1, run: row.lineRun, runs: row.lineRuns }] : [];
			if (row.external) lines.push({ uri: row.external.uri, line: row.external.lineNumber, run: row.externalRun, runs: row.externalRuns });
			return lines;
		}

		function getLinkIndex(scene) {
			let index = linkIndexes.get(scene);
			if (index) return index;
			index = new Map();
			const rows = [...scene.rows, ...scene.cycles, ...scene.toolChanges, ...scene.events];
			for (const row of rows) for (const place of getRowLinkLines(row)) {
				if (!index.has(place.uri)) index.set(place.uri, new Map());
				const lines = index.get(place.uri);
				if (!lines.has(place.line)) lines.set(place.line, []);
				lines.get(place.line).push({ row, run: place.run, runs: place.runs });
			}
			linkIndexes.set(scene, Object.assign(index, { rowCount: rows.length }));
			return index;
		}

		// The rows of the target's lines: the chosen run's are bright, the line's other
		// runs faint. undefined without a target. A selection of every move marks none.
		function getSceneLink(scene) {
			if (!linkTarget || clearedLinkPlace) return undefined;
			if (scene.link && scene.link.revision === linkRevision) return scene.link;
			const link = { revision: linkRevision, bright: [], faint: [], run: undefined, runs: undefined };
			const index = getLinkIndex(scene);
			const uri = linkTarget.uri || "";
			const lines = index.get(uri) || new Map();
			for (const [line, items] of lines) {
				if (!isLineOn(linkTarget, line)) continue;
				const chosen = (uri ? externalLinkRuns.get(getExternalLinkKey(uri, line)) : linkTarget.occurrences[line]) || 0;
				for (const { row, run, runs } of items) {
					const wanted = Math.min(chosen, (runs || 1) - 1);
					if (linkTarget.start === linkTarget.end) Object.assign(link, { run: wanted, runs: runs || 1 });
					(run === undefined || run === wanted ? link.bright : link.faint).push(row);
				}
			}
			if (linkTarget.start !== linkTarget.end && link.bright.length + link.faint.length >= index.rowCount) Object.assign(link, { bright: [], faint: [] });
			return scene.link = link;
		}

		function getExternalLinkKey(uri, line) {
			return line + " " + uri;
		}

		function updateLinkReadout(link) {
			const readout = document.getElementById("linkReadout");
			const marked = link && (link.bright.length || link.faint.length);
			const paused = linkStale && !liveInput.checked && !(playback && playback.active);
			readout.hidden = !marked && !paused;
			if (readout.hidden) return;
			if (!marked) {
				readout.textContent = "Program edited";
				readout.title = "Lines and moves aren't linked, because this report shows the program before your edits. Turn on Live, or run KAIJU Vision again.";
				return;
			}
			const ranges = linkTarget.ranges || [linkTarget];
			const names = ranges.slice(0, 3).map(({ start, end }) => "L" + (start + 1) + (end > start ? "–" + (end + 1) : ""));
			readout.textContent = names.join(", ") + (ranges.length > 3 ? " +" + (ranges.length - 3) : "") + (link.runs > 1 ? " · " + (link.run + 1) + "/" + link.runs : "");
			readout.title = (link.runs > 1
				? "The editor's line runs " + link.runs + " times. The chosen occurrence is bright and the others faint. Click another move, or choose an occurrence in a Sense tooltip or Macro Hunter."
				: linkTarget.start === linkTarget.end ? "Moves of the line the editor's caret is on." : "Moves of the lines selected in the editor.") + " Ctrl+click a move to add it or take it out. Click empty space or press Esc to clear.";
		}

		// Strokes marking the linked rows, below and above the path. A row with no
		// visible length, such as a plunge seen from above, is ringed.
		function makeLinkStrokes(state) {
			const strokes = { under: [], over: [] };
			if (!state.link || !state.link.bright.length && !state.link.faint.length) return strokes;
			const colors = getLinkColors();
			const rings = new Set();
			const add = (row, bright) => {
				const points = row.projectedPoints || [];
				const bounds = makePointSetBounds(points);
				const point = row.projectedEnd || row.projectedPoint || points[points.length - 1];
				if (points.length < 2 || Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) < state.unitsPerPixel * 3) {
					const key = bright + makePointKey({ x: Math.round(point.x / state.unitsPerPixel), y: Math.round(point.y / state.unitsPerPixel) });
					if (rings.has(key)) return;
					rings.add(key);
					strokes[bright ? "over" : "under"].push({ projectedPoints: makeLinkRing(point, state.endpointSize + state.unitsPerPixel * 5), color: bright ? colors.bright : colors.faint, width: bright ? 2.5 : 4 });
					return;
				}
				const cycle = row.type === "cycle", rapid = !cycle && row.motionCode === 0;
				const width = (cycle ? 1.45 : rapid ? 1.1 : 1.4) * state.lineScale + 1.2;
				if (!bright) {
					strokes.under.push({ projectedPoints: points, color: colors.faint, width: width + 4 });
					return;
				}
				strokes.over.push({ projectedPoints: points, color: colors.bright, width: width + 4 });
				strokes.over.push({ projectedPoints: points, color: colors.background, width: width + 1 });
				strokes.over.push({ projectedPoints: points, color: cycle ? getCycleStrokeColor(row, state.colorBy) : getMotionStrokeColor(row, state.colorBy), width, rapid });
			};
			for (const row of state.link.faint) add(row, false);
			for (const row of state.link.bright) add(row, true);
			return strokes;
		}

		function makeLinkRing(point, radius) {
			const points = [];
			for (let step = 0; step <= 24; step++) points.push(makePiePoint(point.x, point.y, radius, step / 24 * Math.PI * 2));
			return points;
		}

		// Opaque, so the joints of a sampled arc don't show through.
		function getLinkColors() {
			const style = window.getComputedStyle ? window.getComputedStyle(document.body) : {};
			const read = (value, fallback) => {
				const channels = String(value || "").match(/[0-9.]+/g);
				return channels && channels.length >= 3 ? channels.slice(0, 3).map(Number) : fallback;
			};
			const background = read(style.backgroundColor, [30, 30, 30]);
			const foreground = read(style.color, [212, 212, 212]);
			const mix = share => "#" + foreground.map((channel, index) => Math.round(background[index] + (channel - background[index]) * share).toString(16).padStart(2, "0")).join("");
			return { bright: mix(1), faint: mix(0.38), background: mix(0) };
		}

		function drawLinkStrokes(context, strokes, transform) {
			for (const stroke of strokes) drawPolylineBucket(context, [stroke.projectedPoints], { color: stroke.color, width: stroke.width, dash: stroke.rapid ? [8, 6] : undefined }, transform);
		}

		// The place in the drawing under the mouse, and the units in a pixel there.
		function getPointAt(event, targetViewer, bounds) {
			const rect = targetViewer.getBoundingClientRect();
			const unitsX = bounds.width / Math.max(1, rect.width), unitsY = bounds.height / Math.max(1, rect.height);
			return { x: bounds.minX + (event.clientX - rect.left) * unitsX, y: bounds.minY + (event.clientY - rect.top) * unitsY, units: Math.max(unitsX, unitsY) };
		}

		function getViewScene(viewKey) {
			const { planeKey } = viewStateByKey.get(viewKey);
			return getVisibleProjectedData(getProjectedPlaneData(planeKey, planes[planeKey] || planes.xz), getVisibilityState());
		}

		// The moves within a few pixels of the mouse, nearest first, then as they run.
		// Checking every row's bounds takes a few milliseconds in the largest programs.
		function getRowsAt(event, targetViewer, viewKey) {
			const state = viewStateByKey.get(viewKey);
			if (!state) return [];
			const point = getPointAt(event, targetViewer, state.bounds);
			const reach = 6 * point.units;
			const near = { minX: point.x - reach, minY: point.y - reach, width: reach * 2, height: reach * 2 };
			const found = [];
			const { rows, cycles } = getViewScene(viewKey);
			for (const list of [rows, cycles]) for (const row of list) {
				if (!rowBoundsIntersect(row.projectedBounds, near)) continue;
				const distance = getPolylineDistance(row.projectedPoints, point);
				if (distance <= reach) found.push({ row, pixels: Math.round(distance / point.units) });
			}
			const seen = new Set();
			return found
				.sort((left, right) => left.pixels - right.pixels || (left.row.executionIndex || 0) - (right.row.executionIndex || 0))
				.map(item => item.row)
				.filter(row => {
					const key = getRowLinkKey(row);
					return !seen.has(key) && seen.add(key);
				});
		}

		// Rows of one run of one line, such as a cycle's moves, link alike.
		function getRowLinkKey(row) {
			const place = getRowLinkLines(row).pop();
			return place ? [place.line, place.run, place.uri].join(" ") : "";
		}

		function getPolylineDistance(points, point) {
			let nearest = Infinity;
			for (let index = 0; index < points.length; index++) {
				const start = points[Math.max(0, index - 1)], end = points[index];
				const dx = end.x - start.x, dy = end.y - start.y;
				const length = dx * dx + dy * dy;
				const along = length ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length)) : 0;
				nearest = Math.min(nearest, Math.hypot(start.x + dx * along - point.x, start.y + dy * along - point.y));
			}
			return nearest;
		}

		// Clicking again at the same place goes on to the next move under it, such as
		// another pass over the same path. Ctrl+click adds a move to the marked ones, or
		// takes out a marked one, and again there goes on to the next, then to none.
		function openRowAt(event, targetViewer, viewKey, releasedPin = false) {
			const several = event.ctrlKey || event.metaKey;
			if (playback && playback.active || linkStale) return;
			if (!linkPress || Math.hypot(event.clientX - linkPress.x, event.clientY - linkPress.y) > 4) return;
			const hit = getClickedNode(event, targetViewer, viewKey);
			if (hit && hit.merged) return;
			if (hit) {
				const entry = currentLabelEntryByViewer.get(targetViewer) || currentLabelEntry;
				const items = entry && entry.hoverItemsById.get(hit.hoverId) || [];
				if (items[0] && items[0].row) (several ? toggleRow : openRow)(items[0].row);
				return;
			}
			const rows = getRowsAt(event, targetViewer, viewKey);
			if (!rows.length) {
				// That click released the pinned list.
				if (!releasedPin && !several) clearLink();
				return;
			}
			const again = linkClick && linkClick.viewKey === viewKey && Math.hypot(event.clientX - linkClick.x, event.clientY - linkClick.y) <= 4;
			const last = again ? rows.findIndex(row => getRowLinkKey(row) === linkClick.key) : -1;
			let row = rows[(last + 1) % rows.length], without;
			if (several) {
				const isMarked = getMarkedTest();
				without = last >= 0 && isMarked(rows[last]) ? rows[last] : rows.find(isMarked);
				if (!without) row = rows[0];
				else row = last < 0 ? undefined : rows.slice(rows.indexOf(without) + 1).find(item => !isMarked(item));
			}
			linkClick = { viewKey, x: event.clientX, y: event.clientY, key: getRowLinkKey(row || without) };
			if (several) changeMarkedRows(row, without);
			else openRow(row);
		}

		function getMarkedTest() {
			const link = getSceneLink(getViewScene("primary"));
			const keys = new Set(link ? link.bright.map(getRowLinkKey) : []);
			return Object.assign(row => keys.has(getRowLinkKey(row)), { any: keys.size > 0 });
		}

		function toggleRow(row) {
			if (getMarkedTest()(row)) changeMarkedRows(undefined, row);
			else changeMarkedRows(row);
		}

		// Adds a row's line to the target, takes another's out, or both. Only lines of one
		// file can be the target together; for another file's move that is the calling line.
		function changeMarkedRows(row, without) {
			const uri = linkTarget && linkTarget.uri || "";
			const getPlace = item => item && getRowLinkLines(item).find(place => place.uri === uri);
			const added = getPlace(row), removed = getPlace(without);
			if (!removed && (!added || !linkAwaited && !getMarkedTest().any)) {
				if (row) openRow(row);
				return;
			}
			if (!added && linkTarget.start === linkTarget.end) {
				clearLink();
				return;
			}
			if (added && uri && Number.isFinite(added.run)) externalLinkRuns.set(getExternalLinkKey(uri, added.line), added.run);
			linkAwaited = true;
			setClearedLinkPlace(undefined);
			vscode.postMessage({ type: "changeVisionLines", uri, add: added && added.line, run: added && added.run, remove: removed && removed.line });
		}

		function openRow(row) {
			if (!Number.isFinite(row.lineNumber)) return;
			if (row.external && Number.isFinite(row.externalRun)) externalLinkRuns.set(getExternalLinkKey(row.external.uri, row.external.lineNumber), row.externalRun);
			linkAwaited = true;
			setClearedLinkPlace(undefined);
			vscode.postMessage({
				type: "openVisionMove", lineNumber: row.lineNumber - 1, run: row.lineRun,
				externalUri: row.external && row.external.uri, externalLine: row.external && row.external.lineNumber
			});
		}

		function getLinkPlace({ uri, start, end, ranges }) {
			return [start, end, uri || "", ...(ranges || []).map(range => range.start + "-" + range.end)].join(" ");
		}

		// Clears the marks until the caret is on another line, another occurrence is
		// chosen, or a move is clicked.
		function clearLink() {
			linkClick = undefined;
			linkAwaited = false;
			if (linkTarget) setClearedLinkPlace(getLinkPlace(linkTarget));
		}

		function setClearedLinkPlace(place) {
			clearedLinkPlace = place;
			linkRevision++;
			saveViewport();
			render();
		}

		function setLinkTarget(target, stale) {
			linkAwaited = false;
			if (stale === linkStale && JSON.stringify(target) === JSON.stringify(linkTarget)) return;
			// An edit forgets the chosen occurrences, but the marks stay cleared.
			const marksAgain = clearedLinkPlace && target && (getLinkPlace(target) !== clearedLinkPlace || linkTarget);
			linkTarget = target;
			linkStale = stale;
			setClearedLinkPlace(marksAgain ? undefined : clearedLinkPlace);
		}

		function getPlaybackRowAlpha(row, playbackState) {
			if (!playbackState || !Number.isFinite(row.executionIndex)) return 1;
			const motionIndex = playbackState.motionIndexByExecutionIndex.get(row.executionIndex);
			if (!Number.isFinite(motionIndex)) return 0;
			const currentMotionIndex = playbackState.currentMotionIndex ?? getCurrentPlaybackMotionIndex(playbackState);
			const age = currentMotionIndex - motionIndex;
			if (age < 0) return 0;
			if (age === 0) return 1;
			return Math.max(0.06, 1 - age / 24);
		}

		function getCurrentPlaybackMotionIndex(playbackState) {
			const indexes = playbackState.motionExecutionIndexes;
			let low = 0;
			let high = indexes.length - 1;
			let result = -1;
			while (low <= high) {
				const middle = Math.floor((low + high) / 2);
				if (indexes[middle] <= playbackState.cursor) {
					result = middle;
					low = middle + 1;
				} else {
					high = middle - 1;
				}
			}
			return result;
		}

		function makeDirectionArrowSegment(points, endpointSize, arrowSize, unitsPerPixel) {
			if (!points) return undefined;
			const cached = arrowGeometryCache.get(points);
			if (cached && cached.endpointSize === endpointSize && cached.arrowSize === arrowSize && cached.unitsPerPixel === unitsPerPixel) return cached.segment;
			const segment = calculateDirectionArrowSegment(points, endpointSize, arrowSize, unitsPerPixel);
			arrowGeometryCache.set(points, { endpointSize, arrowSize, unitsPerPixel, segment });
			return segment;
		}

		function calculateDirectionArrowSegment(points, endpointSize, arrowSize, unitsPerPixel) {
			if (!points || points.length < 2) {
				return undefined;
			}

			const endpointInset = endpointSize + unitsPerPixel * 0.5;
			const arrowLength = Math.max(arrowSize * 0.5, unitsPerPixel * 4);
			const minimumLength = endpointInset + arrowLength;

			if (getPolylineLength(points) < minimumLength) {
				return undefined;
			}

			const arrowEnd = getPointBeforePolylineEnd(points, endpointInset);
			const arrowStart = getPointBeforePolylineEnd(points, endpointInset + arrowLength);

			return arrowStart && arrowEnd ? { start: arrowStart, end: arrowEnd } : undefined;
		}

		function getPointBeforePolylineEnd(points, distanceFromEnd) {
			let remaining = distanceFromEnd;

			for (let index = points.length - 1; index > 0; index--) {
				const end = points[index];
				const start = points[index - 1];
				const dx = end.x - start.x;
				const dy = end.y - start.y;
				const length = Math.hypot(dx, dy);

				if (!Number.isFinite(length) || length <= 0) {
					continue;
				}

				if (remaining <= length) {
					return interpolateSegmentPoint(start, end, length - remaining, length);
				}

				remaining -= length;
			}

			return undefined;
		}

		function interpolateSegmentPoint(start, end, distanceFromStart, length) {
			const fraction = Math.max(0, Math.min(1, distanceFromStart / length));

			return {
				x: start.x + (end.x - start.x) * fraction,
				y: start.y + (end.y - start.y) * fraction
			};
		}

		function getPolylineLength(points) {
			let length = 0;

			for (let index = 1; index < points.length; index++) {
				length += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
			}

			return length;
		}
		function renderCompass(bounds, plane, compassSize, offsetX, offsetY, fontSize) {
			const x = bounds.minX + offsetX + compassSize * 0.55;
			const y = bounds.minY + offsetY + compassSize * 0.55;
			const arm = compassSize * 0.42;
			const text = compassSize * 0.16;
			const stroke = 0.85;

			if (plane.iso) {
				return '<g class="compass" font-size="' + round(fontSize) + '">' + ["x", "y", "z"].map(axis => {
					const dx = plane.right[axis] * arm;
					const dy = -plane.up[axis] * arm;
					return '<line x1="' + x + '" y1="' + y + '" x2="' + (x + dx) + '" y2="' + (y + dy) + '" stroke="var(--axis-' + axis + ')" stroke-width="1.5" vector-effect="non-scaling-stroke" />'
						+ '<text text-anchor="middle" style="fill:var(--axis-' + axis + ')" x="' + (x + dx * 1.35) + '" y="' + (y + dy * 1.35 + text * 0.35) + '">+' + axis.toUpperCase() + '</text>';
				}).join("") + '</g>';
			}

			return [
				'<g class="compass" font-size="' + round(fontSize) + '">',
				'<line x1="' + x + '" y1="' + y + '" x2="' + (x + arm) + '" y2="' + y + '" style="stroke:var(--vscode-editor-foreground,#d4d4d4)" stroke-width="' + stroke + '" vector-effect="non-scaling-stroke" />',
				'<line x1="' + x + '" y1="' + y + '" x2="' + x + '" y2="' + (y - arm) + '" style="stroke:var(--vscode-editor-foreground,#d4d4d4)" stroke-width="' + stroke + '" vector-effect="non-scaling-stroke" />',
				'<text x="' + (x + arm + text * 0.4) + '" y="' + (y + text * 0.35) + '">' + axisDirectionLabel(plane.hLabel, plane.hSign) + '</text>',
				'<text x="' + (x - text * 3.2) + '" y="' + (y + text * 0.35) + '">' + axisDirectionLabel(plane.hLabel, -plane.hSign) + '</text>',
				'<text x="' + (x - text * 0.45) + '" y="' + (y - arm - text * 0.35) + '">' + axisDirectionLabel(plane.vLabel, plane.vSign) + '</text>',
				'<text x="' + (x - text * 0.45) + '" y="' + (y + text * 2.2) + '">' + axisDirectionLabel(plane.vLabel, -plane.vSign) + '</text>',
				'</g>'
			].join("");
		}

		// What renderCompass covers, with its letters.
		function getCompassBox(bounds, compassSize, offsetX, offsetY) {
			const x = bounds.minX + offsetX + compassSize * 0.55, y = bounds.minY + offsetY + compassSize * 0.55;
			const reach = compassSize * 0.62;
			return { left: x - reach, right: x + reach, top: y - reach, bottom: y + reach };
		}

		function axisDirectionLabel(axis, sign) {
			return (sign >= 0 ? "+" : "-") + axis;
		}

		function renderPositionResetConnectors(events, bounds, playbackCursor) {
			return events.map(event => {
				const start = event.projectedStart, end = event.projectedPoint;
				if (!start || !end || getPointDistance(start, end) < 0.000001
					|| (Number.isFinite(playbackCursor) && event.executionIndex > playbackCursor)
					|| !rowBoundsIntersect(makePointSetBounds([start, end]), bounds)) return "";
				return '<line class="position-reset" x1="' + round(start.x) + '" y1="' + round(start.y)
					+ '" x2="' + round(end.x) + '" y2="' + round(end.y)
					+ '"><title>' + (event.cAxisMode === true ? 'C-axis engagement' : 'C-axis cancellation') + ': projected position reset, no tool motion</title></line>';
			}).join("");
		}

		function renderZeroAxes(bounds, plane) {
			const lines = [];

			for (const input of document.querySelectorAll("[data-offset-zero]:checked")) {
				const code = input.closest("[data-offset-code]").getAttribute("data-offset-code");
				// The program's own offset wins over the panel's starting value.
				const offset = (data.workFrameOrigins || {})[code] || data.workFrameDisplayOffsets[code];
				const origin = project({
					x: data.options.xAxisMode === "diameter" ? offset.x / 2 : offset.x,
					y: offset.y,
					z: offset.z,
					s: 0
				}, plane);
				if (!origin) continue;
				if (plane.iso) {
					const reach = bounds.width + bounds.height + Math.hypot(origin.x - bounds.minX, origin.y - bounds.minY);
					for (const axis of ["x", "y", "z"]) {
						const length = Math.hypot(plane.right[axis], plane.up[axis]);
						const dx = plane.right[axis] / length * reach;
						const dy = -plane.up[axis] / length * reach;
						lines.push('<line class="zero-line" data-zero-frame="' + code + '" x1="' + (origin.x - dx) + '" y1="' + (origin.y - dy) + '" x2="' + (origin.x + dx) + '" y2="' + (origin.y + dy) + '" />');
					}
					continue;
				}
				if (bounds.minY <= origin.y && bounds.minY + bounds.height >= origin.y) {
					lines.push('<line class="zero-line" data-zero-frame="' + code + '" x1="' + bounds.minX + '" y1="' + origin.y + '" x2="' + (bounds.minX + bounds.width) + '" y2="' + origin.y + '" />');
				}
				if (bounds.minX <= origin.x && bounds.minX + bounds.width >= origin.x) {
					lines.push('<line class="zero-line" data-zero-frame="' + code + '" x1="' + origin.x + '" y1="' + bounds.minY + '" x2="' + origin.x + '" y2="' + (bounds.minY + bounds.height) + '" />');
				}
			}

			return lines.join("");
		}

		function isTraceLineShown(row) {
			return analysisModeSelect.value === "trace" && lineDataSelect.value === "trace" && Boolean(row) && Boolean(row.traceLine) && Number.isFinite(row.decompositionLineNumber);
		}

		// "L14", or "O2000.nc:4" for the line of another file.
		function getVisionLineLabel(row) {
			if (row && row.external && !isTraceLineShown(row)) return getTableLineLabel(row);
			const lineNumber = getDisplayedVisionLineNumber(row);
			return Number.isFinite(lineNumber) ? "L" + lineNumber : "";
		}

		function getDisplayedVisionLineNumber(row) {
			return isTraceLineShown(row)
				? row.decompositionLineNumber
				: row && Number.isFinite(row.lineNumber) ? row.lineNumber : undefined;
		}

		function escapeAttribute(value) {
			return String(value || "")
				.replace(/&/g, "&amp;")
				.replace(/"/g, "&quot;")
				.replace(/</g, "&lt;")
				.replace(/>/g, "&gt;");
		}

		function boostToolColor(color) {
			if (toolColorCache.has(color)) return toolColorCache.get(color);
			const boosted = calculateBoostedToolColor(color);
			toolColorCache.set(color, boosted);
			return boosted;
		}

		function calculateBoostedToolColor(color) {
			const match = String(color || "").match(/^#([0-9a-f]{6})$/i);

			if (!match) {
				return color;
			}

			const red = parseInt(match[1].slice(0, 2), 16) / 255;
			const green = parseInt(match[1].slice(2, 4), 16) / 255;
			const blue = parseInt(match[1].slice(4, 6), 16) / 255;
			const max = Math.max(red, green, blue);
			const min = Math.min(red, green, blue);
			const lightness = (max + min) / 2;
			const delta = max - min;
			let hue = 0;
			let saturation = 0;

			if (delta !== 0) {
				saturation = delta / (1 - Math.abs(2 * lightness - 1));

				if (max === red) {
					hue = 60 * (((green - blue) / delta) % 6);
				} else if (max === green) {
					hue = 60 * ((blue - red) / delta + 2);
				} else {
					hue = 60 * ((red - green) / delta + 4);
				}
			}

			if (hue < 0) {
				hue += 360;
			}

			const boostedSaturation = Math.min(100, Math.round((saturation * 1.55 + 0.22) * 100));
			const boostedLightness = Math.min(66, Math.max(48, Math.round((lightness * 1.12 + 0.1) * 100)));

			return "hsl(" + Math.round(hue) + " " + boostedSaturation + "% " + boostedLightness + "%)";
		}

		for (const corner of isoCorners) for (const below of [false, true]) {
			document.getElementById("isoCorner_" + corner + (below ? "_below" : "")).addEventListener("click", () => {
				isoCorner = corner;
				isoBelow = below;
				clearPinnedTooltip();
				hideTooltip();
				updateIsoControl();
				resetView();
			});
		}
		document.getElementById("isoGridMode").addEventListener("change", event => {
			isoGridMode = isoWcsCodes.includes(event.target.value) ? event.target.value : "box";
			resetView();
		});
		for (const key of isoGridPlanes) {
			const input = document.getElementById("isoGrid_" + key);
			input.addEventListener("change", () => { isoGrid[key] = input.checked; saveViewport(); render(); });
		}
		planeSelect.addEventListener("change", () => {
			updateIsoControl();
			resetView();
			saveVisionSettings();
		});
		sharedAxisSelect.addEventListener("change", () => {
			sharedAxis = sharedAxisSelect.value;
			resetView();
			saveViewport();
		});
		dualViewToggle.addEventListener("click", () => {
			dualView = !dualView;
			if (dualView && !sharedAxis) sharedAxis = getSharedAxisModeForPlane(planeSelect.value);
			updateDualViewControls();
			saveViewport();
			resetView();
		});
		analysisModeSelect.addEventListener("change", () => {
			lineDataSelect.disabled = analysisModeSelect.value !== "trace";
			if (lineDataSelect.disabled) lineDataSelect.value = "source";
			vscode.postMessage({ type: "setVisionAnalysis", options: collectVisionOptions() });
		});
		liveInput.addEventListener("change", () => {
			vscode.postMessage({ type: "setVisionLive", options: collectVisionOptions() });
		});
		playbackToggle.addEventListener("click", () => {
			cancelPreview();
			if (!playback || !playback.active) vscode.postMessage({ type: "startVisionPlayback" });
			else {
				setPlaybackPlaying(false);
				vscode.postMessage({ type: "stopVisionPlayback" });
			}
		});
		playbackPlay.addEventListener("click", event => {
			if (!playback || !playback.active) return;
			setPlaybackPlaying(!playback.playing);
			// After a mouse click, so that Space and the arrow keys work.
			if (event.detail) playbackCode.focus();
		});
		playbackSpeed.addEventListener("change", () => {
			saveViewport();
			if (playback && playback.playing) setPlaybackPlaying(true);
		});
		playbackBack.addEventListener("click", () => { if (playback && playback.active) setPlaybackCursor(playback.cursor - 1); });
		playbackForward.addEventListener("click", () => { if (playback && playback.active) setPlaybackCursor(playback.cursor + 1); });
		playbackScrubber.addEventListener("input", () => { if (playback && playback.active) setPlaybackCursor(Number(playbackScrubber.value) - 1); });
		playbackTools.addEventListener("click", event => {
			const button = event.target && event.target.closest ? event.target.closest("[data-from]") : undefined;
			if (!button) return;
			setPlaybackCursor(Number(button.getAttribute("data-from")));
			// So that Space and the arrow keys work.
			playbackCode.focus();
		});
		playbackMacrosToggle.addEventListener("click", () => setPlaybackMacroDockOpen(!playbackMacroPanel.classList.contains("open")));
		playbackMacroClose.addEventListener("click", () => setPlaybackMacroDockOpen(false));
		playbackMacroSort.addEventListener("change", () => {
			playbackMacroSortMode = playbackMacroSort.value === "recent" ? "recent" : "number";
			updatePlaybackPanel();
		});
		playbackCode.addEventListener("wheel", event => {
			if (!playback || !playback.active) return;
			event.preventDefault();
			setPlaybackCursor(playback.cursor + getWheelDirection(event) * (event.shiftKey ? 10 : 1));
		}, { passive: false });
		playbackContext.addEventListener("click", event => {
			const line = event.target && event.target.closest ? event.target.closest("[data-source-line]") : undefined;
			if (line) vscode.postMessage({ type: "revealVisionSourceLine", lineNumber: Number(line.getAttribute("data-source-line")), externalUri: line.getAttribute("data-external-uri") || undefined, externalLine: Number(line.getAttribute("data-external-line")) });
		});
		document.addEventListener("keydown", event => {
			if (event.key === "Escape" && !(playback && playback.active)) {
				if (measure.active) setMeasuring(measure.picks.length > 0);
				else if (pinnedTooltip) clearPinnedTooltip();
				else clearLink();
				return;
			}
			if (!playback || !playback.active || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(document.activeElement && document.activeElement.tagName)) return;
			const key = event.key;
			const steps = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 5, ArrowUp: -5, PageDown: 50, PageUp: -50 };
			if (key === " ") { event.preventDefault(); setPlaybackPlaying(!playback.playing); return; }
			if (key === "Home") { event.preventDefault(); setPlaybackCursor(0); return; }
			if (key === "End") { event.preventDefault(); setPlaybackCursor(playback.entries.length - 1); return; }
			if (Object.prototype.hasOwnProperty.call(steps, key)) { event.preventDefault(); setPlaybackCursor(playback.cursor + steps[key]); }
		});
		lineDataSelect.addEventListener("change", () => {
			projectedPlaneCache.clear();
			labelCache.clear();
			labelCacheBytes = 0;
			labelCacheRunId++;
			currentLabelEntry = undefined;
			updatePlaybackPanel();
			render();
			saveVisionSettings();
		});
		wcsNumbersInput.addEventListener("change", () => { render(); saveVisionSettings(); });
		labelsInput.addEventListener("change", () => { render(); saveVisionSettings(); });
		endpointsInput.addEventListener("change", () => { render(); saveVisionSettings(); });
		zeroLinesInput.addEventListener("change", () => { render(); saveVisionSettings(); });
		gridInput.addEventListener("change", () => { render(); saveVisionSettings(); });
		gridSizeInput.addEventListener("change", () => { gridSizeInput.value = normalizeGridSize(gridSizeInput.value); render(); saveVisionSettings(); });
		for (const [input, other] of [[toolColorsInput, depthColorsInput], [depthColorsInput, toolColorsInput]]) {
			input.addEventListener("change", () => {
				if (input.checked) other.checked = false;
				render();
				saveVisionSettings();
			});
		}
		const visibilityInputs = {
			tools: [...document.querySelectorAll("[data-visibility-tool]")],
			wcs: [...document.querySelectorAll("[data-visibility-wcs]")]
		};
		function restoreHiddenItems() {
			const off = Object.entries(visibilityInputs).flatMap(([list, inputs]) => inputs.filter(input => hiddenItems[list].includes(input.value)));
			if (!off.length) return;
			for (const input of off) input.checked = false;
			const visibility = getVisibilityState();
			// An edit can leave only what is hidden; an empty view would look like a fault.
			if (!data.rows.some(row => row.type !== "label" && isRowVisible(row, visibility))) for (const input of off) input.checked = true;
		}
		function saveHiddenItems() {
			const getOff = inputs => inputs.filter(input => !input.checked).map(input => input.value);
			hiddenItems = { tools: getOff(visibilityInputs.tools), wcs: getOff(visibilityInputs.wcs) };
			saveViewport();
		}
		restoreHiddenItems();
		document.querySelectorAll("[data-visibility-tool], [data-visibility-wcs]").forEach(input => input.addEventListener("change", render));
		document.querySelectorAll("[data-visibility-group]").forEach(group => {
			const inputs = [...group.querySelectorAll("input")];
			const all = group.querySelector("[data-visibility-all]");
			const showState = () => { if (all) all.textContent = inputs.every(input => input.checked) ? "None" : "All"; };
			const choose = isShown => {
				for (const input of inputs) input.checked = isShown(input);
				showState();
				saveHiddenItems();
				render();
			};
			showState();
			group.addEventListener("change", () => { showState(); saveHiddenItems(); });
			if (all) all.addEventListener("click", () => {
				const showAll = !inputs.every(input => input.checked);
				choose(() => showAll);
			});
			// Its two clicks have put the box back as it was. Again on the only one shown
			// shows all.
			for (const input of inputs) input.addEventListener("dblclick", () => {
				const isOnly = inputs.every(other => other.checked === (other === input));
				choose(other => isOnly || other === input);
			});
		});
		// A tool's box has its colour and name, as in playback.
		for (const { tool, color, name } of getPlaybackTools(data.rows, Infinity, [])) {
			const input = [...document.querySelectorAll("[data-visibility-tool]")].find(item => item.value === tool);
			const label = input && input.closest && input.closest("label");
			if (!label) continue;
			if (color) label.style.setProperty("--tool-color", boostToolColor(color));
			if (name) label.title = name + ". " + label.title;
		}
		document.getElementById("isolate").addEventListener("click", () => vscode.postMessage({ type: "getChosenLines" }));
		document.getElementById("filterReadout").addEventListener("click", () => setLineFilter(undefined));
		if (tableWrap) {
			tableWrap.addEventListener("scroll", () => updateVirtualTable(false));
		}
		if (tableBody) {
			tableBody.addEventListener("click", event => {
				const row = event.target && event.target.closest ? event.target.closest("[data-playback-index]") : undefined;
				if (playback && playback.active && row) setPlaybackCursor(Number(row.getAttribute("data-playback-index")));
			});
		}
		function updateTooltip(event) {
			if (!tooltip || dragState || pinnedTooltip) {
				if (!pinnedTooltip) hideTooltip();
				return;
			}

			const viewKey = event.currentTarget.getAttribute("data-view-key");
			if (measure.active) {
				measure.near = findMoveEnd(event, event.currentTarget, viewKey);
				updateMarks();
				return;
			}

			const target = getNodeAt(event, event.currentTarget, viewKey);
			const labelEntry = currentLabelEntryByViewer.get(event.currentTarget) || currentLabelEntry;
			const moves = target || playback && playback.active ? [] : getRowsAt(event, event.currentTarget, viewKey);
			const html = moves.length ? makeMoveHoverHtml(moves) : getCachedTooltipHtml(labelEntry, target && target.hoverId);
			updateMarkerLegend(target);
			setHoveredMove(moves[0]);

			if (!html) {
				hideTooltipOnly();
				return;
			}

			if (tooltip._html !== html) {
				tooltip.innerHTML = html;
				tooltip._html = html;
			}
			tooltip.style.display = "block";
			positionTooltip(event);
		}

		function togglePinnedTooltip(event) {
			// The end of a drag isn't a click on what is under it.
			if (linkPress && Math.hypot(event.clientX - linkPress.x, event.clientY - linkPress.y) > 4) return;
			const node = getClickedNode(event, event.currentTarget, event.currentTarget.getAttribute("data-view-key"));
			const target = node && node.merged ? node : undefined;

			if (!target) {
				if (pinnedTooltip) clearPinnedTooltip();
				return;
			}
			const hoverId = target.hoverId;

			if (!hoverId) return;
			// Each pane numbers its own nodes.
			const viewKey = event.currentTarget.getAttribute("data-view-key");
			if (pinnedTooltip && pinnedTooltip.hoverId === hoverId && pinnedTooltip.viewKey === viewKey) {
				clearPinnedTooltip();
				return;
			}

			const labelEntry = currentLabelEntryByViewer.get(event.currentTarget) || currentLabelEntry;
			const items = labelEntry && labelEntry.hoverItemsById.get(hoverId) || [];

			if (items.length < 2) return;
			const renderEntries = from => getCachedTooltipItems(labelEntry, hoverId, from, from + PINNED_ENTRIES)
				.map((item, index) => '<div class="pinned-tooltip-entry" data-link-entry="' + (from + index) + '">' + item + '</div>').join("");
			pinnedTooltip = { hoverId, viewKey, rows: items.map(item => item.row) };
			tooltip.innerHTML = '<div class="pinned-tooltip-title">Merged node · ' + items.length + ' entries · scroll to browse · click an entry for its line, or the node to release</div><div class="pinned-tooltip-list">' + renderEntries(0) + '</div>';
			tooltip._html = undefined;
			if (items.length > PINNED_ENTRIES) {
				let shown = PINNED_ENTRIES;
				const list = tooltip.querySelector(".pinned-tooltip-list");
				list.addEventListener("scroll", () => {
					if (shown >= items.length || list.scrollTop + list.clientHeight * 3 < list.scrollHeight) return;
					list.insertAdjacentHTML("beforeend", renderEntries(shown));
					shown += PINNED_ENTRIES;
				});
			}
			tooltip.classList.add("pinned");
			tooltip.style.display = "block";
			updateMarkerLegend(target);
			positionTooltip(event);
		}

		function positionTooltip(event) {
			const slotRect = viewerSlot.getBoundingClientRect();
			const tooltipRect = tooltip.getBoundingClientRect();
			let left = event.clientX - slotRect.left + 12;
			let top = event.clientY - slotRect.top + 12;

			if (left + tooltipRect.width > slotRect.width) {
				left = event.clientX - slotRect.left - tooltipRect.width - 12;
			}

			if (top + tooltipRect.height > slotRect.height) {
				top = event.clientY - slotRect.top - tooltipRect.height - 12;
			}

			tooltip.style.left = Math.max(4, left) + "px";
			tooltip.style.top = Math.max(4, top) + "px";
		}

		function hideTooltip() {
			if (pinnedTooltip) return;
			hideTooltipOnly();
			hideMarkerLegend();
		}

		function clearPinnedTooltip() {
			pinnedTooltip = undefined;
			if (tooltip) tooltip.classList.remove("pinned");
			hideTooltipOnly();
			hideMarkerLegend();
		}

		function hideTooltipOnly() {
			setHoveredMove(undefined);
			if (tooltip) {
				tooltip.style.display = "none";
			}
		}

		// The nearest move under the mouse, and how many others are there.
		function makeMoveHoverHtml(moves) {
			const row = moves[0];
			const isRapid = row.type === "motion" && row.motionCode === 0;
			const lineLabel = getVisionLineLabel(row);
			const code = String(lineDataSelect.value === "trace" && row.traceLine || row.sourceLine || row.instruction).trim();
			const facts = ['<i class="move-tool" style="background:' + escapeAttribute(row.toolColor ? boostToolColor(row.toolColor) : "#888888") + '"></i>' + svgEscape(row.tool || "No tool"),
				isRapid ? "rapid" : row.distance > 0 && row.timeSeconds > 0 ? Number((row.distance / row.timeSeconds * 60).toPrecision(4)) + " " + (data.units || "units") + "/min" : "",
				row.distance > 0 ? [formatLength(row.distance), data.units, "long"].filter(Boolean).join(" ") : "", row.timeSeconds > 0 ? formatSeconds(row.timeSeconds) : "",
				row.rotary ? ["A", "B", "C"].map((letter, index) => row.rotary.to[index] ? letter + Number(row.rotary.to[index].toFixed(3)) + "°" : "").filter(Boolean).join(" ") : ""];
			return '<div class="tooltip-line move-line">' + (lineLabel ? svgEscape(lineLabel) + " " : "") + '<strong>' + svgEscape(code) + '</strong></div>'
				+ '<div class="move-facts">' + facts.filter(Boolean).map(fact => '<span class="tooltip-line">' + fact + '</span>').join("") + '</div>'
				+ '<div class="tooltip-line move-line">to ' + svgEscape(getCachedPositionLine(row.end)) + (moves.length > 1 ? " · " + (moves.length - 1) + " more under it" : "") + '</div>';
		}

		function formatLength(value) {
			return String(Number(value.toFixed(data.units === "in" ? 4 : 3)));
		}

		function formatSeconds(seconds) {
			return seconds >= 60 ? formatPlaybackTime(seconds) : Number(seconds.toFixed(seconds < 10 ? 2 : 1)) + " s";
		}

		function setHoveredMove(row) {
			if (row === hoveredMove) return;
			hoveredMove = row;
			updateMarks();
		}

		function updateMarks() {
			for (const [viewKey, targetViewer] of [["primary", viewer], ["secondary", secondaryViewer]]) {
				const state = viewStateByKey.get(viewKey);
				if (state && (viewKey === "primary" || dualView)) drawMarks(targetViewer, planes[state.planeKey], state.bounds);
			}
		}

		// From the tip up the tool, 56 pixels long: which way it points on the part.
		function getToolLine(row, tip, unitsPerPixel) {
			if (!row.toolAxis || !tip) return undefined;
			const length = 56 * unitsPerPixel;
			return [tip, { x: (tip.x || 0) + row.toolAxis[0] * length, y: (tip.y || 0) + row.toolAxis[1] * length, z: (tip.z || 0) + row.toolAxis[2] * length }];
		}

		// Over the drawing: the move under the mouse, and what is being measured. In
		// pixels, so that they stay exact at any zoom.
		function drawMarks(targetViewer, plane, bounds) {
			const layer = targetViewer.querySelector(".vision-marks");
			if (!layer) return;
			const rect = targetViewer.getBoundingClientRect();
			const place = point => {
				const at = project(point, plane);
				return at && [(at.x - bounds.minX) / bounds.width * rect.width, (at.y - bounds.minY) / bounds.height * rect.height].map(value => value.toFixed(1));
			};
			const line = (points, classes) => {
				const places = points.map(place).filter(Boolean).map(at => at.join()).join(" ");
				return classes.map(name => '<polyline class="' + name + '" points="' + places + '" />').join("");
			};
			const ends = [...measure.picks, measure.near].filter(Boolean);
			const tool = hoveredMove && getToolLine(hoveredMove, (hoveredMove.points || [])[(hoveredMove.points || []).length - 1], bounds.width / Math.max(1, rect.width));
			const markup = (hoveredMove ? line(hoveredMove.points || [], ["under", "move"]) : "")
				+ (tool ? line(tool, ["under", "tool-axis"]) : "")
				+ (measure.picks.length && ends.length > 1 ? line(ends.slice(0, 2).map(end => end.point), ["under", "tape"]) : "")
				+ ends.map(end => ({ end, at: place(end.point) })).filter(({ at }) => at)
					.map(({ end, at }) => '<circle' + (end === measure.near ? ' class="near"' : "") + ' cx="' + at[0] + '" cy="' + at[1] + '" r="6" />').join("");
			if ((layer._marks || "") === markup) return;
			layer.innerHTML = markup;
			layer._marks = markup;
		}

		// The end of a visible move nearest to the mouse, within 14 pixels.
		function findMoveEnd(event, targetViewer, viewKey) {
			const state = viewStateByKey.get(viewKey);
			if (!state) return undefined;
			const plane = planes[state.planeKey], at = getPointAt(event, targetViewer, state.bounds);
			const { rows, cycles } = getViewScene(viewKey);
			let nearest = 14 * at.units, found, isStart;
			for (const list of [rows, cycles]) for (const row of list) {
				const points = row.projectedPoints;
				if (!points.length) continue;
				const end = Math.hypot(points[points.length - 1].x - at.x, points[points.length - 1].y - at.y);
				const start = Math.hypot(points[0].x - at.x, points[0].y - at.y);
				if (Math.min(end, start) >= nearest) continue;
				nearest = Math.min(end, start);
				found = row;
				isStart = start < end;
			}
			if (!found) return undefined;
			const points = found.points.filter(point => project(point, plane));
			return { point: points[isStart ? 0 : points.length - 1], line: getVisionLineLabel(found), plane };
		}

		function setMeasuring(active) {
			Object.assign(measure, { active, picks: [], near: undefined });
			measureToggle.setAttribute("aria-pressed", String(active));
			viewerSlot.classList.toggle("measuring", active);
			clearPinnedTooltip();
			updateMeasure();
		}

		function pickMeasurePoint(event, targetViewer, viewKey) {
			const end = findMoveEnd(event, targetViewer, viewKey);
			if (!end) return;
			measure.picks = measure.picks.length === 2 ? [end] : [...measure.picks, end];
			measure.near = undefined;
			updateMeasure();
		}

		function updateMeasure() {
			measureReadout.hidden = !measure.active;
			if (measure.active) measureReadout.innerHTML = makeMeasureHtml(measure.picks);
			updateMarks();
		}

		// Two ends in one flat view are measured in that view: which of the moves
		// stacked there was meant can't be told. Otherwise it is the distance in space.
		// Points hold X as a radius.
		function makeMeasureHtml([from, to]) {
			if (!from) return "<span>Click the end of a move.</span>";
			if (!to) return "<span>From " + svgEscape(from.line) + ". Click the end of another move.</span>";
			const axes = from.plane === to.plane && !from.plane.iso ? [from.plane.h, from.plane.v] : ["x", "y", "z"];
			const parts = axes.map(axis => to.point[axis] - from.point[axis]);
			const show = value => Number.isFinite(value) ? formatLength(value) : "?";
			return "<strong>" + [show(Math.hypot(...parts)), data.units].filter(Boolean).join(" ") + "</strong>" + axes.map((axis, index) => {
				const diameter = axis === "x" && data.options.xAxisMode === "diameter" ? " (⌀" + show(parts[index] * 2) + ")" : "";
				return '<span class="axis-' + axis + '">' + (axis === "s" ? "Around" : axis.toUpperCase()) + " " + show(parts[index]) + diameter + "</span>";
			}).join("") + '<span class="lines">' + svgEscape(from.line + " to " + to.line) + "</span>";
		}

		function updateMarkerLegend(target) {
			if (!markerLegend) {
				return;
			}

			const keys = markerLegendToggle && markerLegendToggle.checked
				? getCompleteMarkerLegendKeys()
				: target ? target.markerKeys : [];
			const entries = keys.map(getMarkerLegendEntry).filter(Boolean);

			if (!entries.length) {
				hideMarkerLegend();
				return;
			}

			if (markerLegend._keys === keys.join() && markerLegend.style.display === "block") return;
			markerLegend._keys = keys.join();
			markerLegend.innerHTML = entries.map(entry =>
				'<div class="marker-legend-row"><span class="marker-legend-swatch" style="background:' + escapeAttribute(entry.color) + '"></span><span>' + svgEscape(entry.label) + '</span></div>'
			).join("");
			markerLegend.style.display = "block";
			placeMarkerLegend();
		}

		// Beside the 3D controls where the drawing is too low for both.
		function placeMarkerLegend() {
			const fits = isoControl.hidden || isoControl.offsetHeight + markerLegend.offsetHeight + 30 <= viewerSlot.clientHeight;
			markerLegend.style.right = fits ? "" : isoControl.offsetWidth + 20 + "px";
		}

		function hideMarkerLegend() {
			if (markerLegendToggle && markerLegendToggle.checked) {
				updateMarkerLegend();
				return;
			}

			if (markerLegend) {
				markerLegend.style.display = "none";
			}
		}

		function getCompleteMarkerLegendKeys() {
			return ["programEnd", "optionalStop", "playbackRapid", "playbackCut", "tool", "playbackMacro", "playbackM", "speedChange", "compensation", "compensationCancel", "subprogramEnter", "subprogramLeave", "notSimulated", "playbackFlow"];
		}

		function getMarkerLegendEntry(key) {
			const entries = {
				programEnd: { color: "#7f1d1d", label: "Program end" },
				optionalStop: { color: "#dcdc6b", label: "M00 / M01 stop" },
				playbackRapid: { color: "${RAPID_COLOR}", label: "Current G00 rapid" },
				playbackCut: { color: "${CUT_COLOR}", label: "Current G01/G02/G03 cut" },
				speedChange: { color: "#ff2b2b", label: "Spindle speed change" },
				tool: { color: "#88ff00", label: "Tool change" },
				playbackMacro: { color: "#eb17e4", label: "Current macro maths" },
				playbackM: { color: "#9CDCFE", label: "Current M command" },
				compensation: { color: "#1f7a3a", label: "Compensation on" },
				compensationCancel: { color: "#8e44ad", label: "Compensation off" },
				subprogramEnter: { color: "#2ec4b6", label: "▼ Enter subprogram" },
				subprogramLeave: { color: "#2ec4b6", label: "▲ Leave subprogram" },
				notSimulated: { color: "#ffa24c", label: "Recognised, not simulated" },
				playbackFlow: { color: "#2F6DA5", label: "Current flow / modal" }
			};

			return entries[key];
		}
		document.getElementById("fit").addEventListener("click", () => {
			resetView();
		});
		document.getElementById("zoomOut").addEventListener("click", () => {
			setZoom(zoom / zoomStep);
		});
		document.getElementById("zoomIn").addEventListener("click", () => {
			setZoom(zoom * zoomStep);
		});
		function bindViewerNavigation(targetViewer, viewKey) {
			targetViewer.addEventListener("mousemove", updateTooltip);
			targetViewer.addEventListener("mouseleave", hideTooltip);
			targetViewer.addEventListener("click", event => {
				if (measure.active) {
					// The end of a drag isn't a pick.
					if (linkPress && Math.hypot(event.clientX - linkPress.x, event.clientY - linkPress.y) <= 4) pickMeasurePoint(event, targetViewer, viewKey);
					return;
				}
				const wasPinned = pinnedTooltip;
				togglePinnedTooltip(event);
				openRowAt(event, targetViewer, viewKey, Boolean(wasPinned));
			});
			targetViewer.addEventListener("wheel", event => {
				event.preventDefault();
				flushIsoSettle();
				const direction = getWheelDirection(event);
				if (direction) setZoom(zoom * (direction < 0 ? wheelZoomStep : 1 / wheelZoomStep), event, viewKey);
			}, { passive: false });
			// Keep the browser's middle-button autoscroll out of the viewer.
			targetViewer.addEventListener("mousedown", event => {
				if (event.button === 1) event.preventDefault();
			});
			targetViewer.addEventListener("pointerdown", event => {
				let state = viewStateByKey.get(viewKey);
				if (event.button === 0) linkPress = { x: event.clientX, y: event.clientY };
				if (!state || !state.bounds || (event.button !== 0 && event.button !== 1)) return;
				const planeKey = viewKey === "secondary" ? getSecondaryPlaneKey() : getPrimaryPlaneKey();
				const plane = planes[planeKey] || planes.xz;
				// SolidWorks-style camera: middle-drag rotates the 3D view, Ctrl+middle
				// pans and Shift+middle zooms. The left button pans, as before.
				const middle = event.button === 1;
				const zooming = middle && event.shiftKey;
				const rotating = middle && plane.iso && !event.ctrlKey && !zooming;
				if (middle) event.preventDefault();
				const settlePending = isoSettleTimer !== undefined;
				if (rotating) {
					window.clearTimeout(isoSettleTimer);
					isoSettleTimer = undefined;
				} else flushIsoSettle();
				state = viewStateByKey.get(viewKey);
				targetViewer.setPointerCapture(event.pointerId);
				hideTooltip();
				dragState = { pointerId: event.pointerId, viewer: targetViewer, viewKey, plane, startX: event.clientX, startY: event.clientY, startWorldPan: Object.assign({}, worldPan), startProjectedPan: getProjectedPan(plane), bounds: state.bounds };
				if (rotating) Object.assign(dragState, { rotation: beginIsoRotation(event), settlePending });
				if (zooming) dragState.zoomDrag = { startZoom: zoom, anchor: { clientX: event.clientX, clientY: event.clientY } };
			});
			targetViewer.addEventListener("pointermove", event => {
				if (!dragState || dragState.viewer !== targetViewer || dragState.pointerId !== event.pointerId) return;
				// A click keeps the arrow: the cursor changes once the press has moved.
				if (Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY) > 4) targetViewer.classList.add("dragging");
				if (dragState.rotation) {
					rotateIso(dragState.rotation, event);
					dragState.rotated = true;
					return;
				}
				if (dragState.zoomDrag) {
					// Drag up to zoom in, about the point where the drag started.
					setZoom(dragState.zoomDrag.startZoom * Math.exp(-(event.clientY - dragState.startY) * 0.01), dragState.zoomDrag.anchor, dragState.viewKey);
					return;
				}
				const rect = targetViewer.getBoundingClientRect();
				const dx = event.clientX - dragState.startX;
				const dy = event.clientY - dragState.startY;
				const projectedPan = {
					x: dragState.startProjectedPan.x - dx / Math.max(1, rect.width) * dragState.bounds.width,
					y: dragState.startProjectedPan.y - dy / Math.max(1, rect.height) * dragState.bounds.height
				};
				if (previewWebglPan(dragState, projectedPan)) return;
				setProjectedPan(dragState.plane, projectedPan, dragState.startWorldPan);
				saveViewport();
				render();
			});
			const finishDrag = event => {
				if (!dragState || dragState.viewer !== targetViewer || (event && dragState.pointerId !== event.pointerId)) return;
				const finishedDrag = dragState;
				dragState = undefined;
				targetViewer.classList.remove("dragging");
				if (finishedDrag.rotation) {
					if (finishedDrag.rotated) saveViewport();
					if (largeProgram && finishedDrag.rotated) scheduleIsoSettle();
					else if (finishedDrag.rotated || finishedDrag.settlePending) render();
					return;
				}
				if (finishedDrag.pendingProjectedPan) {
					setProjectedPan(finishedDrag.plane, finishedDrag.pendingProjectedPan, finishedDrag.startWorldPan);
					setDualOverlayVisibility("");
					saveViewport();
					render();
				}
			};
			targetViewer.addEventListener("pointerup", finishDrag);
			targetViewer.addEventListener("pointercancel", finishDrag);
		}

		function previewWebglPan(state, projectedPan) {
			const canvas = state.viewer && state.viewer.querySelector ? state.viewer.querySelector("canvas") : undefined;
			const renderer = canvas && webglRenderers.get(canvas);
			if (!renderer || renderer.lost || !renderer.drawState) return false;
			state.pendingProjectedPan = projectedPan;
			// Real-time playback draws every frame, so its dot can stay.
			setDualOverlayVisibility(playback && playback.frame ? "" : "hidden");
			if (state.previewPending) return true;
			state.previewPending = true;
			window.requestAnimationFrame(() => {
				state.previewPending = false;
				if (dragState !== state || !state.pendingProjectedPan) return;
				const previewWorldPan = getWorldPanForProjectedPan(state.plane, state.pendingProjectedPan, state.startWorldPan);
				drawWebglPanPreview(state.viewer, state.viewKey, previewWorldPan);
				if (dualView) drawWebglPanPreview(state.viewKey === "secondary" ? viewer : secondaryViewer,
					state.viewKey === "secondary" ? "primary" : "secondary", previewWorldPan);
			});
			return true;
		}

		function drawWebglPanPreview(targetViewer, viewKey, previewWorldPan) {
			const canvas = targetViewer && targetViewer.querySelector ? targetViewer.querySelector("canvas") : undefined;
			const renderer = canvas && webglRenderers.get(canvas);
			const viewState = viewStateByKey.get(viewKey);
			if (!renderer || renderer.lost || !renderer.drawState || !viewState || !viewState.bounds) return;
			const planeKey = viewKey === "secondary" ? getSecondaryPlaneKey() : getPrimaryPlaneKey();
			const plane = planes[planeKey] || planes.xz;
			const rect = canvas.getBoundingClientRect();
			if (plane.iso) setIsoGridViewBox(targetViewer, getPanPreviewBounds(viewState.bounds, plane, getProjectedPan(plane, previewWorldPan)));
			const previewState = Object.assign({}, renderer.drawState, {
				bounds: getPanPreviewBounds(viewState.bounds, plane, getProjectedPan(plane, previewWorldPan))
			});
			drawMarks(targetViewer, plane, previewState.bounds);
			const { width, height, ratio } = getCanvasPixels(rect);
			drawWebglScene(renderer, previewState, width, height, ratio);
		}

		function setDualOverlayVisibility(visibility) {
			for (const targetViewer of dualView ? [viewer, secondaryViewer] : [viewer]) {
				const overlayHost = targetViewer.querySelector(".vision-overlay-host");
				if (overlayHost) overlayHost.style.visibility = visibility;
			}
		}

		function getPanPreviewBounds(bounds, plane, pan) {
			const currentPan = getProjectedPan(plane);
			return {
				minX: bounds.minX + pan.x - currentPan.x,
				minY: bounds.minY + pan.y - currentPan.y,
				width: bounds.width,
				height: bounds.height
			};
		}
		bindViewerNavigation(viewer, "primary");
		bindViewerNavigation(secondaryViewer, "secondary");
		tooltip.addEventListener("click", event => {
			const entry = event.target && event.target.closest ? event.target.closest("[data-link-entry]") : undefined;
			const row = entry && pinnedTooltip && pinnedTooltip.rows[Number(entry.getAttribute("data-link-entry"))];
			if (row && !linkStale && !(playback && playback.active)) (event.ctrlKey || event.metaKey ? toggleRow : openRow)(row);
		});
		markerLegendToggle.addEventListener("change", () => { updateMarkerLegend(); saveVisionSettings(); });
		measureToggle.addEventListener("click", () => setMeasuring(!measure.active));
		const panels = [[viewToggle, viewPanel], [offsetsToggle, offsetPanel], [macrosToggle, macroPanel]];
		if (openPanelId !== undefined) for (const [, panel] of panels) panel.classList.toggle("open", panel.id === openPanelId);
		// Opens one panel in place of another. Without one, only shows the state.
		function setOpenPanel(openPanel) {
			for (const [button, panel] of panels) {
				panel.classList.toggle("open", panel === openPanel);
				button.setAttribute("aria-expanded", String(panel === openPanel));
			}
			openPanelId = openPanel ? openPanel.id : "";
			saveViewport();
			render();
		}
		for (const [button, panel] of panels) {
			button.setAttribute("aria-expanded", String(panel.classList.contains("open")));
			button.addEventListener("click", () => setOpenPanel(panel.classList.contains("open") ? undefined : panel));
		}

		// Frames the program doesn't use and that have nothing entered are folded away.
		const moreFrames = document.getElementById("moreFrames");
		const unusedFrames = [...document.querySelectorAll("[data-offset-code]")].filter(row => {
			const code = row.getAttribute("data-offset-code");
			const offset = (data.options.workOffsets || {})[code] || {};
			return code !== "G53" && code !== data.options.referenceFrame && !offset.showZeroLines && !offset.note
				&& !["x", "y", "z", "c"].some(axis => offset[axis]) && !data.rows.some(row => row.coordinateSystem === code || row.startCoordinateSystem === code);
		});
		for (const row of unusedFrames) row.hidden = !framesUnfolded;
		moreFrames.hidden = framesUnfolded || !unusedFrames.length;
		moreFrames.textContent = unusedFrames.length + " unused frames";
		moreFrames.addEventListener("click", () => {
			for (const row of unusedFrames) row.hidden = false;
			moreFrames.hidden = true;
			framesUnfolded = true;
			saveViewport();
			render();
		});
		motionTableToggle?.addEventListener("click", () => {
			const open = tableWrap.classList.toggle("open");
			motionTableToggle.setAttribute("aria-expanded", String(open));
			updateVirtualTable(false);
			renderFrame();
		});
		overrideProgramInitialValues.addEventListener("change", () => {
			document.querySelectorAll("[data-macro-initialized='true']").forEach(row => row.hidden = !overrideProgramInitialValues.checked);
			saveVisionSettings();
		});
		document.getElementById("saveMacroInputs").addEventListener("click", () => {
			vscode.postMessage({ type: "saveMacroInputs", macroInputs: collectMacroInputs(), overrideProgramInitialValues: overrideProgramInitialValues.checked, options: collectVisionOptions() });
		});
		document.getElementById("resetMacroInputs").addEventListener("click", () => {
			vscode.postMessage({ type: "resetMacroInputs", options: collectVisionOptions() });
		});
		document.getElementById("saveOffsets").addEventListener("click", () => {
			cancelPreview();
			postOffsets("saveOffsets");
		});
		document.querySelectorAll("[data-offset-reference]").forEach(input => input.addEventListener("change", () => selectOffsetReference(input)));
		document.querySelectorAll("[data-offset-zero]").forEach(input => input.addEventListener("change", () => {
			draftOffsets();
			render();
		}));
		document.querySelectorAll("[data-offset-axis]").forEach(input => input.addEventListener("change", previewOffsets));
		document.querySelectorAll("[data-offset-axis], [data-offset-note], [data-start-axis]").forEach(input => input.addEventListener("input", event => {
			offsetPlace ||= { index: offsetControls.indexOf(input) };
			keepOffsetPlace({ ...offsetPlace, typed: getTypedText(input, event.data) });
			draftOffsets();
			schedulePreview();
		}));
		document.querySelector("[data-start-frame]").addEventListener("change", previewOffsets);
		document.querySelectorAll("[data-start-axis]").forEach(input => input.addEventListener("change", previewOffsets));
		document.getElementById("resetOffsets").addEventListener("click", () => {
			cancelPreview();
			vscode.postMessage({ type: "resetOffsets", options: collectVisionOptions() });
		});
		// The Tab key selects a field's text, and a click doesn't.
		offsetPanel.addEventListener("focusin", event => keepOffsetPlace({ index: offsetControls.indexOf(event.target), before: mouseIsDown ? event.target.value : "" }));
		offsetPanel.addEventListener("change", event => { if (offsetPlace) keepOffsetPlace({ index: offsetPlace.index, before: event.target.value }); });
		offsetPanel.addEventListener("focusout", event => {
			if (!offsetPanel.contains(event.relatedTarget)) keepOffsetPlace(undefined);
		});
		window.addEventListener("pointerdown", () => setMouseDown(true), true);
		for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => setMouseDown(false), true);
		window.addEventListener("blur", event => { if (event.target === window) setMouseDown(false); });
		window.addEventListener("resize", render);
		// The lines above the drawing can wrap or grow without the window changing.
		if (window.ResizeObserver) new window.ResizeObserver(() => {
			const { width, height } = viewerSlot.getBoundingClientRect();
			if (viewerSlot._size !== width + "x" + height) render();
		}).observe(viewerSlot);
		// Paths and dots on the canvas can't follow a theme change by themselves.
		if (window.MutationObserver) {
			const themeObserver = new window.MutationObserver(() => { linkRevision++; render(); });
			themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
			themeObserver.observe(document.body, { attributes: true, attributeFilter: ["data-vscode-theme-id", "data-vscode-theme-kind"] });
		}
		window.addEventListener("message", event => {
			const message = event.data;
			if (message && message.type === "linkTarget") {
				showFilterProblem();
				setLinkTarget(message.target, message.stale === true);
			}
			if (message && message.type === "chosenLines") setLineFilter(message.lines, message.problem);
			if (!message || message.type !== "liveTraceWarning") return;
			const warning = String(message.warning || "");
			const liveWarning = document.getElementById("liveWarning");
			if (!warning || !liveWarning) return;
			liveWarning.textContent = "⚠ LIVE WARNING";
			liveWarning.title = warning;
			liveWarning.hidden = false;
		});

		updateFilterReadout();
		if (data.playback && data.playback.autoStart) startPlayback();
		else render();
		restoreOffsetPlace();
		vscode.postMessage({ type: "visionReady" });
	</script>
</body>
</html>`;
	return localizeWebviewHtml(html, VISION_STRINGS, vscode.l10n.bundle);
}

function getVisionCoordinateFrameLabels(options = {}) {
	const labels = { G53: "G53" };
	for (let number = 1; number <= 6; number++) {
		const operation = G_CODE_OPERATIONS[`WORK_COORDINATE_${number}`];
		const frame = G_CODE_OPERATION_DEFINITIONS[operation].coordinateSystem;
		const word = getGCodeWordForOperation(operation, options);
		labels[frame] = word ? `WCS${number} (${word})` : vscode.l10n.t("WCS{0} (unbound)", number);
	}
	return labels;
}

function renderVisionOffsetPanel(workOffsets, referenceFrame, initialPosition, isOpen = false, frameLabels = getVisionCoordinateFrameLabels(), sourceLabel = vscode.l10n.t("Using machine defaults"), workReferenceShift) {
	const reference = normalizeVisionReferenceFrame(referenceFrame);
	const normalizedOffsets = normalizeVisionWorkOffsets(workOffsets);
	const referenceOffset = normalizedOffsets[reference];
	const start = normalizeVisionInitialPosition(initialPosition);
	const rows = VISION_COORDINATE_FRAME_CODES.map(code => {
		const offset = Object.assign({}, normalizedOffsets[code]);
		for (const axis of ["x", "y", "z", "c"]) offset[axis] -= referenceOffset[axis];
		const isReference = code === reference;

		return `<tr data-offset-code="${escapeAttribute(code)}">
			<td><code>${escapeHtml(frameLabels[code] || code)}</code></td>
			<td><input data-offset-reference type="radio" name="offsetReference" value="${escapeAttribute(code)}"${code === reference ? " checked" : ""} title="Use this coordinate frame as the display reference"></td>
			<td><input data-offset-zero type="checkbox"${offset.showZeroLines ? " checked" : ""} title="${vscode.l10n.t("Show this frame's origin axes when View > Zero lines is enabled").replace(/"/g, "&quot;")}"></td>
			<td><input data-offset-axis="x" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(offset.x))}"${isReference ? " disabled" : ""}></td>
			<td><input data-offset-axis="y" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(offset.y))}"${isReference ? " disabled" : ""}></td>
			<td><input data-offset-axis="z" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(offset.z))}"${isReference ? " disabled" : ""}></td>
			<td><input data-offset-axis="c" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(offset.c))}"${isReference ? " disabled" : ""} title="C offset in degrees"></td>
			<td><input data-offset-note type="text" value="${escapeAttribute(offset.note || "")}"></td>
		</tr>`;
	}).join("");
	return `<section id="offsetPanel" class="control-panel offset-panel${isOpen ? " open" : ""}">
		<div>
		<table>
			<thead>
				<tr>
					<th>Frame</th>
					<th>Ref.</th>
					<th>Show axes</th>
					<th>X</th>
					<th>Y</th>
					<th>Z</th>
					<th>C (degrees)</th>
					<th>Note</th>
				</tr>
			</thead>
			<tbody>${rows}</tbody>
		</table>
		<button id="moreFrames" class="panel-link" type="button" hidden></button>
		</div>
		<div class="offset-side">
		<div class="panel-group" title="Vision draws the first move from this assumed physical tool position. The coordinates are expressed in the selected frame.">
			<label>Assumed start
				<select data-start-frame>${VISION_COORDINATE_FRAME_CODES.map(code => `<option value="${escapeAttribute(code)}"${code === start.coordinateSystem ? " selected" : ""}>${escapeHtml(frameLabels[code] || code)}</option>`).join("")}</select>
			</label>
			<label>X <input data-start-axis="x" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(start.x))}"></label>
			<label>Y <input data-start-axis="y" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(start.y))}"></label>
			<label>Z <input data-start-axis="z" type="number" step="0.001" value="${escapeAttribute(formatOffsetInputValue(start.z))}"></label>
		</div>
		${workReferenceShift && Object.values(workReferenceShift).some(value => value !== 0)
			? `<p id="workReferenceShift">Machine profile shared shift ${["x", "y", "z"].map(axis => `${axis.toUpperCase()}${escapeHtml(formatOffsetInputValue(workReferenceShift[axis] ?? 0))}`).join(" ")}</p>`
			: ""}
		<div class="panel-group"><button id="saveOffsets">Apply</button><button id="resetOffsets">Reset to machine defaults</button><p id="offsetSource">${escapeHtml(sourceLabel)}</p></div>
		</div>
	</section>`;
}

function renderVisionViewPanel(options, rows, frameLabels = getVisionCoordinateFrameLabels(options)) {
	const toolEntries = getVisibilityEntries(rows, getVisionToolKey, getVisionToolLabel);
	const wcsEntries = getVisibilityEntries(rows, getVisionWcsKey, row => getVisionWcsLabel(row, frameLabels));

	const renderSwitch = (id, label, isOn, title) => `<label class="chip" title="${title}"><input id="${id}" type="checkbox"${isOn ? " checked" : ""}><span>${label}</span></label>`;

	return `<section id="viewPanel" class="control-panel">
		<div class="panel-group">
			${renderSwitch("labels", vscode.l10n.t("Labels"), options.showLabels, vscode.l10n.t("Line numbers and coordinates"))}
			${renderSwitch("endpoints", vscode.l10n.t("Endpoints"), options.showEndpoints, vscode.l10n.t("A dot at the end of each move, and the markers"))}
			${renderSwitch("wcsNumbers", vscode.l10n.t("WCS numbers"), options.showWcsNumbers, vscode.l10n.t("The work coordinate system of each point"))}
			${renderSwitch("zeroLines", vscode.l10n.t("Zero lines"), options.showZeroLines, vscode.l10n.t("Axes through the zero of each frame chosen under Offsets"))}
			${renderSwitch("markerLegendToggle", vscode.l10n.t("Legend"), options.showMarkerLegend, vscode.l10n.t("What the marker colors mean"))}
			${renderSwitch("grid", vscode.l10n.t("Grid"), options.showGrid, vscode.l10n.t("A grid behind the toolpath"))}
			<input id="gridSize" type="number" min="0.001" step="any" value="${escapeAttribute(options.gridSize)}" title="Program units between grid lines" aria-label="Grid size">
		</div>
		<div class="panel-group">
			<span class="visibility-group-title">Color by</span>
			${renderSwitch("toolColors", vscode.l10n.t("Tool"), options.useToolColors, vscode.l10n.t("Each path in its tool's color, instead of rapid and cutting colors"))}
			${renderSwitch("depthColors", vscode.l10n.t("Depth"), options.useDepthColors, options.machineMode === "mill" ? vscode.l10n.t("Cutting moves by their Z") : vscode.l10n.t("Cutting moves by their X"))}
		</div>
		${renderVisibilityGroup("Tools", toolEntries, "tool")}
		${renderVisibilityGroup("WCS", wcsEntries, "wcs")}
	</section>`;
}

function formatOffsetInputValue(value) {
	return Number.isFinite(value) ? String(Number(value.toFixed(6))) : "0";
}
function renderVisionMacroPanel(macros, savedInputs, overrideProgramInitialValues) {
	const rows = macros.map(entry => {
		const saved = savedInputs[entry.macro];
		const value = saved && Number.isFinite(Number(saved.value)) ? String(saved.value) : "";
		const hidden = entry.initialized && !overrideProgramInitialValues ? " hidden" : "";
		const name = entry.label === entry.macro ? entry.macro : `${entry.label} ${entry.macro}`;
		return `<label data-macro-initialized="${entry.initialized ? "true" : "false"}" title="${escapeAttribute(name)}: ${entry.initialized ? vscode.l10n.t("the program sets it") : vscode.l10n.t("the program doesn't set it")}"${hidden}><span><code>${escapeHtml(entry.label)}</code>${entry.label !== entry.macro ? ` <span class="note">${escapeHtml(entry.macro)}</span>` : ""}</span><input data-macro-value="${escapeAttribute(entry.macro)}" type="number" step="any" value="${escapeAttribute(value)}"${entry.initialized ? ' placeholder="program"' : ""}></label>`;
	}).join("");
	const uninitialized = macros.filter(entry => !entry.initialized).length;
	return `<section id="macroPanel" class="control-panel macro-panel">
		<div class="panel-group">
			<span class="visibility-group-title">Starting values</span>
			<button id="saveMacroInputs">Apply</button><button id="resetMacroInputs">Reset to defaults</button>
			<label class="chip" title="Values replace header macro initialisations before the first executable G/M block. With override off, only macros without an initial value are shown."><input id="overrideProgramInitialValues" type="checkbox"${overrideProgramInitialValues ? " checked" : ""}><span>Override program initial values</span></label>
			${macros.length && uninitialized ? "" : `<span class="note">${macros.length ? vscode.l10n.t("The program sets every macro it uses.") : vscode.l10n.t("No macro variables in this program.")}</span>`}
		</div>
		<div class="macro-fields">${rows}</div>
	</section>`;
}

function renderVisibilityGroup(title, entries, kind) {
	const options = entries.map(entry => `<label class="chip shown-item" title="Click to show or hide. Double-click for only this one."><input data-visibility-${kind} type="checkbox" value="${escapeAttribute(entry.key)}" checked><span>${escapeHtml(entry.label)}</span></label>`).join("");

	return `<div class="panel-group" data-visibility-group>
		<span class="visibility-group-title">${escapeHtml(title)}</span>
		${options || "<span class=\"note\">None</span>"}
		${entries.length > 2 ? "<button class=\"panel-link\" type=\"button\" title=\"Show or hide them all\" data-visibility-all>None</button>" : ""}
	</div>`;
}

function getVisibilityEntries(rows, getKey, getLabel) {
	const entries = new Map();

	for (const row of rows) {
		if (!row || row.type === "label") {
			continue;
		}

		const key = getKey(row);

		if (!entries.has(key)) {
			entries.set(key, {
				key,
				label: getLabel(row)
			});
		}
	}

	return [...entries.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function getVisionToolKey(row) {
	return row && row.tool ? row.tool : "__none";
}

function getVisionToolLabel(row) {
	return row && row.tool ? row.tool : "No tool";
}

function getVisionWcsKey(row) {
	if (row && row.instruction && row.instruction.startsWith("G53")) {
		return "G53";
	}

	if (row && row.coordinateSystem) {
		return row.coordinateSystem;
	}

	return "__none";
}

function getVisionWcsLabel(row, frameLabels) {
	const key = getVisionWcsKey(row);

	return key === "__none" ? "No WCS" : (frameLabels[key] || key);
}
function renderRows(rows, humanFormat) {
	if (!rows.length) {
		return "<p class=\"empty\">No motion rows found.</p>";
	}

	return `<div id="visionTableWrap" class="table-wrap">
		<table>
			<thead>
				<tr>
					<th class="tool-marker-header"></th>
					<th class="tool-marker-gap"></th>
					<th>Line</th>
					<th>Move</th>
					<th>WCS</th>
					<th>Start</th>
					<th>${escapeHtml(vscode.l10n.t("End"))}</th>
					<th>Distance</th>
					<th>Notes</th>
				</tr>
			</thead>
			<tbody id="visionTableBody"></tbody>
		</table>
	</div>`;
}

function escapeHtml(text) {
	return String(text)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function escapeAttribute(text) {
	return escapeHtml(text);
}

module.exports = {
	registerKaijuVisionWebview,
	getVisionSettingsSnapshot: document => ({
		saved: getDocumentVisionSettings(document),
		effective: makeVisionOptions(document),
		referenceFrame: getDocumentVisionReferenceFrame(document),
		macroInputs: getDocumentVisionTraceInputs(document)
	})
};
