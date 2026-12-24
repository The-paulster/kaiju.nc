// Role: read the program around a line for Coil: where the tool is, the arc or KAIJU
// block there, and what surrounds it. Everything is the shared engine's answer; this
// file only picks out what Coil needs.
const vscode = require("vscode");
const { buildExecutionTrace, getPathStep, readProgramFlow } = require("../MetaExecutionTrace");
const { analyzeVisionRange, estimateMotionAtLine, getProgramStateAtLine, maskCodeLine, parseWords, getMotionCode } = require("../MetaMotionEngine");
const { G_CODE_OPERATIONS, getGCodeWordForOperation, hasGCodeOperation } = require("../MetaGCodeDialect");
const { getSemicolonMode } = require("../MetaMachineMode");
const { evaluateWordValue, normalizeMacro, resolveMacroAlias } = require("../MetaMacroEngine");
const { inspectUnlistedMacros } = require("../MetaMacroInspection");
const { addSemicolonToLine, getFormattingOptions } = require("../kaijuReconstructor/formatter");
const { getSenseExecution } = require("../kaijuSense/occurrence");
const { PLANES, INCREMENTAL_LETTERS } = require("./code");
const { readShape } = require("./arc");
const { CONTROL_FLOW, readSources } = require("./sources");

const BLOCK_START = /^\s*(?:\/?\s*N\d+\s*)?;?\s*\(KAIJU (CIRCLE|HELIX|SPIRAL) (CW|CCW)\b([^)]*)\)/i;
const BLOCK_END = /\(KAIJU END\)/i;
// A block is a few lines; a spiral without a loop can be hundreds.
const LONGEST_BLOCK = 900;
const LINES_AROUND = 30;
// Programmed positions are rounded, so a tangent end is rarely exact. In degrees.
const TANGENT_WITHIN = 0.15;

// `options` are the motion options of the document. asNew: what a new shape there needs,
// whatever is already there.
function readProgram(document, lineNumber, options, { asNew = false, usableMacros } = {}) {
	const execution = findExecution(document, lineNumber);
	const before = getProgramStateAtLine(document, lineNumber, options, execution);
	const program = {
		document, options, lineNumber, usableMacros, asNew, execution, version: document.version,
		diameter: options.machineMode !== "mill" && options.xAxisMode === "diameter",
		lathe: options.machineMode !== "mill",
		codes: readCodes(document, options), endLine: makeLineEnd(document, options, lineNumber),
		getDoNumber: range => findFreeDoNumber(document, lineNumber, range),
		findMacroUse: (macro, range) => findMacroUse(document, macro, range)
	};
	if (before.profileError) return { ...program, unavailable: before.profileError };
	const block = findBlock(document, lineNumber);
	if (block && !asNew) {
		const start = findExecution(document, block.start);
		return finish({ ...program, kind: "block", block }, getProgramStateAtLine(document, block.start, options, start), block.start);
	}
	const after = getProgramStateAtLine(document, lineNumber, options, execution, { after: true });
	// The line may set its own plane and distance mode.
	const arc = asNew ? undefined : readArc(program, before, after.distanceMode, lineNumber);
	if (arc) return finish({ ...program, kind: "arc", arc }, { ...before, arcPlane: after.arcPlane, distanceMode: after.distanceMode }, lineNumber);
	const blank = !document.lineAt(lineNumber).text.trim();
	return finish({ ...program, kind: "new", insertLine: blank ? lineNumber : lineNumber + 1, replaceBlank: blank }, after, lineNumber, true);
}

// state: before a line, or after it.
function finish(program, state, lineNumber, after = false) {
	const aliases = state.macroAliases;
	// By the rule for a position; a feed names its own word.
	const evaluate = (text, values = state.macroValues, letter = "X") => {
		const source = String(text).trim();
		if (!source) return NaN;
		if (!/[#[]/.test(source)) return /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(source) ? Number(source) : NaN;
		const value = evaluateWordValue(letter, `[${source}]`, values, aliases);
		return Number.isFinite(value) ? value : NaN;
	};
	const { polarCoordinates } = state.activeTransforms;
	const unavailable = polarCoordinates ? vscode.l10n.t("Coil doesn't write polar coordinates ({0}).", polarCoordinates)
		: state.polarInterpolation || state.cylindricalInterpolation ? vscode.l10n.t("Coil doesn't write code for polar or cylindrical interpolation.")
		: state.arcCenterMode === "absolute" ? vscode.l10n.t("I, J and K are absolute centres here (G90.1). Coil writes them from the start of the arc.")
			: undefined;
	// On a lathe in absolute mode U and W are the incremental words; otherwise G91 is.
	const resolveMacro = name => resolveMacroAlias(normalizeMacro(name), aliases);
	const result = { ...program, state, evaluate, resolveMacro, unavailable, uvw: program.lathe && state.distanceMode !== "incremental" };
	let sources;
	// What the program wrote to get here, and where it is when it comes here again.
	result.getSources = () => sources = sources || readSources(result, state, lineNumber + (after ? 1 : 0), step(findExecution(program.document, lineNumber), after ? 1 : 0));
	const { occurrence, count } = getSenseExecution(program.document, lineNumber);
	const again = count > 1 && getSenseExecution(program.document, lineNumber, occurrence ? 0 : 1).execution;
	if (again) result.again = getProgramStateAtLine(program.document, lineNumber, program.options, again, { after });
	return result;
}

const step = (execution, by) => execution && { ...execution, step: execution.step + by };

// The run of a line that Sense shows: its first, or the one chosen there.
const findExecution = (document, lineNumber) => getSenseExecution(document, lineNumber).execution;

// The last run of a line up to another one's.
function findRunBefore(execution, lineNumber) {
	for (let step = execution.step; step >= Math.max(0, execution.step - LINES_AROUND * 2); step--) {
		if (getPathStep(execution.path, step).lineNumber === lineNumber) return { ...execution, step };
	}
	return undefined;
}

// The machine's own words, written G1 or G01 as the program does.
function readCodes(document, options) {
	let padSingleDigit = false;
	for (let line = 0; line < Math.min(document.lineCount, 400); line++) {
		const found = /\bG(0?)[0-3](?![\d.])/i.exec(document.lineAt(line).text);
		if (!found) continue;
		padSingleDigit = found[1] === "0";
		if (!/\bG0(?!\d)/i.test(found[0])) break;
	}
	const code = operation => getGCodeWordForOperation(operation, options, { padSingleDigit });
	return {
		rapid: code(G_CODE_OPERATIONS.MOTION_RAPID), linear: code(G_CODE_OPERATIONS.MOTION_LINEAR),
		cw: code(G_CODE_OPERATIONS.MOTION_ARC_CW), ccw: code(G_CODE_OPERATIONS.MOTION_ARC_CCW),
		xy: code(G_CODE_OPERATIONS.PLANE_XY), xz: code(G_CODE_OPERATIONS.PLANE_XZ), yz: code(G_CODE_OPERATIONS.PLANE_YZ),
		absolute: code(G_CODE_OPERATIONS.DISTANCE_ABSOLUTE), incremental: code(G_CODE_OPERATIONS.DISTANCE_INCREMENTAL),
		inch: code(G_CODE_OPERATIONS.UNITS_INCH), mm: code(G_CODE_OPERATIONS.UNITS_METRIC)
	};
}

// Ends a written line with ; where the machine asks for it or the lines around do it.
function makeLineEnd(document, options, lineNumber) {
	if (getSemicolonMode(document) === "comment") return text => text;
	const isRequired = getFormattingOptions(document).autoSemicolon;
	let [code, ended] = [0, 0];
	for (let line = Math.max(0, lineNumber - 6); line <= Math.min(document.lineCount - 1, lineNumber + 6); line++) {
		const text = maskCodeLine(document.lineAt(line).text, options);
		if (!/[A-Z]/i.test(text)) continue;
		code++;
		if (document.lineAt(line).text.replace(/\(.*?\)/g, "").includes(";")) ended++;
	}
	return text => isRequired || ended * 2 > code && !text.startsWith("(") ? addSemicolonToLine(text) : text;
}

// The KAIJU block a line is in: its lines and its opening comment's parts.
function findBlock(document, lineNumber) {
	for (let line = lineNumber; line >= Math.max(0, lineNumber - LONGEST_BLOCK); line--) {
		const text = document.lineAt(line).text;
		const start = BLOCK_START.exec(text);
		if (start) {
			for (let end = line + 1; end < Math.min(document.lineCount, line + LONGEST_BLOCK); end++) {
				const endText = document.lineAt(end).text;
				if (BLOCK_START.test(endText)) return undefined;
				if (BLOCK_END.test(endText)) return {
					start: line, end, shape: start[1].toLowerCase(), turn: start[2].toUpperCase() === "CW" ? -1 : 1, mark: start[3].trim(),
					lines: Array.from({ length: end - line + 1 }, (_, index) => document.lineAt(line + index).text)
				};
			}
			return undefined;
		}
		if (line < lineNumber && BLOCK_END.test(text)) return undefined;
	}
	return undefined;
}

const getMotionWord = ({ codes }, motionCode) => [codes.rapid, codes.linear, codes.cw, codes.ccw][motionCode];

// A few lines as a program of their own, starting from a known state.
function makeSample(program, state, lines) {
	const plain = lines.map(line => line.replace(/#[A-Za-z_]\w*/g, name => resolveMacroAlias(normalizeMacro(name), state.macroAliases)));
	const used = new Set(plain.join("\n").match(/#\d+/g) || []);
	const head = [
		...[...used].filter(macro => Number.isFinite(state.macroValues.get(macro))).map(macro => `${macro}=${Number(state.macroValues.get(macro).toFixed(9))}`),
		// A start-up plane of XY is XZ on a lathe, so the plane is written out. The units say
		// how closely an arc has to fit.
		[program.codes[state.programUnits], program.codes[state.arcPlane], getMotionWord(program, state.motionCode), Number.isFinite(state.feed) && `F${state.feed}`, Number.isFinite(state.rpm) && `S${state.rpm}`].filter(Boolean).join(" ")
	].filter(Boolean);
	const text = [...head, ...plain];
	return {
		firstLine: head.length,
		document: {
			languageId: "gcode", version: 1, uri: program.document.uri, fileName: program.document.fileName, lineCount: text.length,
			lineAt: line => ({ lineNumber: line, text: text[line], isEmptyOrWhitespace: !text[line].trim() }),
			getText: () => text.join("\n")
		},
		// No work offsets: positions stay as they are programmed.
		options: {
			...program.options, workOffsets: {}, workReferenceShift: undefined, initialPosition: state.position,
			startupPlane: state.arcPlane, startupDistanceMode: state.distanceMode, defaultFeedMode: state.feedMode
		}
	};
}

// The moves of a few lines, loops and all, from the shared trace and motion engine.
// Their points have X as a radius.
function runLines(program, state, lines) {
	const { document, options, firstLine } = makeSample(program, state, lines);
	const trace = buildExecutionTrace(document, { includeDecompositionData: true });
	const vision = analyzeVisionRange(document, undefined, { ...options, executionTrace: trace });
	return {
		moves: vision.rows.filter(row => row.type === "motion" && row.lineNumber > firstLine).map(row => ({ ...row, line: row.lineNumber - 1 - firstLine })),
		problems: (trace.problems || []).map(({ lineNumber, message }) => ({ line: lineNumber - firstLine, message }))
	};
}

// The last of a few lines as one move with its geometry, or undefined when it isn't one.
function measureMove(program, state, lines) {
	const { document, options, firstLine } = makeSample(program, state, lines);
	const line = firstLine + lines.length - 1;
	const code = getMotionCode(parseWords(maskCodeLine(document.lineAt(line).text, options), new Map(), new Map()), options);
	return Number.isFinite(code) ? estimateMotionAtLine(document, line, { code }, options) : undefined;
}

// A line with the motion code it inherits written out.
function withMotionCode(program, state, text) {
	const { words } = readText(program, state, text);
	if (Number.isFinite(getMotionCode(words, program.options))) return text;
	const code = state.motionCode > 0 && getMotionWord(program, state.motionCode);
	return code && words.length ? `${code} ${text}` : text;
}

// Programmed position to the arc's plane, X as a radius.
function toPlane(program, plane, position) {
	const axes = PLANES[plane];
	return [axes.u, axes.v].map(axis => position[axis.toLowerCase()] / (program.diameter && axis === "X" ? 2 : 1));
}

function readText(program, state, text) {
	const code = maskCodeLine(text, program.options);
	return { code, words: parseWords(code, new Map(state.macroValues), state.macroAliases) };
}

// state: before the line. mode: the distance mode the line itself runs in.
function readArc(program, state, mode, lineNumber) {
	const { document, options } = program;
	const text = document.lineAt(lineNumber).text;
	const { code, words } = readText(program, state, text);
	if (!words.length || CONTROL_FLOW.test(code)) return undefined;
	const own = getMotionCode(words, options);
	const motionCode = Number.isFinite(own) ? own : state.motionCode;
	if (motionCode !== 2 && motionCode !== 3 || !words.some(word => "XYZUVWIJKR".includes(word.letter))) return undefined;
	const move = measureMove(program, state, [withMotionCode(program, state, text)]);
	if (!move || !move.geometry || move.geometry.kind !== "arc") return undefined;
	const plane = move.geometry.plane.toLowerCase();
	const start = toPlane(program, plane, move.start);
	const end = toPlane(program, plane, move.end);
	const centre = toPlane(program, plane, move.geometry.center);
	const turn = motionCode === 3 ? 1 : -1;
	const incremental = isIncremental(program, words, plane, mode);
	const lineOut = findLineOut(program, plane, state, lineNumber, { mode, travels: incremental && mode !== "incremental" });
	return {
		lineNumber, text, words, plane, turn, start, end, lineOut, incremental,
		problems: move.warnings.filter(warning => warning.startsWith("Illegal arc")),
		shape: readShape({ start, end, centre, turn, out: lineOut && lineOut.end }),
		fullCircle: move.geometry.sweepDegrees > 359.9,
		lineIn: findLineIn(program, plane, lineNumber, start)
	};
}

function isIncremental(program, words, plane, mode) {
	const axes = PLANES[plane];
	const has = letters => words.some(word => letters.includes(word.letter));
	return mode === "incremental" || program.lathe && has([INCREMENTAL_LETTERS[axes.u], INCREMENTAL_LETTERS[axes.v]]) && !has([axes.u, axes.v]);
}

// The feed move before the arc, and the direction it arrives in.
function findLineIn(program, plane, lineNumber, start) {
	const { document, options } = program;
	const after = program.execution;
	for (let line = lineNumber - 1; line >= Math.max(0, lineNumber - LINES_AROUND); line--) {
		const code = maskCodeLine(document.lineAt(line).text, options);
		if (!code.trim()) continue;
		if (CONTROL_FLOW.test(code)) return undefined;
		if (!/[XYZUVW]/i.test(code)) continue;
		const execution = after && findRunBefore(after, line);
		if (after && !execution) return undefined;
		const state = getProgramStateAtLine(document, line, options, execution);
		const move = measureMove(program, state, [withMotionCode(program, state, document.lineAt(line).text)]);
		if (!move || !move.motionCode || move.pathPoints.length < 2) return undefined;
		const points = move.pathPoints.map(point => toPlane(program, plane, point));
		const last = points[points.length - 1];
		if (!(Math.hypot(last[0] - start[0], last[1] - start[1]) < 0.01)) return undefined;
		const geometry = move.geometry;
		let angle;
		if (geometry && geometry.kind === "arc" && geometry.plane.toLowerCase() === plane) {
			// Along the circle, not the last drawn chord.
			const centre = toPlane(program, plane, geometry.center);
			angle = Math.atan2(last[1] - centre[1], last[0] - centre[0]) + (move.motionCode === 3 ? 1 : -1) * Math.PI / 2;
		} else {
			const previous = points[points.length - 2];
			if (Math.hypot(last[0] - previous[0], last[1] - previous[1]) < 1e-6) return undefined;
			angle = Math.atan2(last[1] - previous[1], last[0] - previous[0]);
		}
		const isArc = move.motionCode > 1;
		return {
			lineNumber: line, angle, from: isArc ? undefined : points[0],
			// A macro in an arc turns the direction it ends in.
			varies: isArc && /[#[]/.test(code),
			getSources: evaluating => readSources({ ...program, ...evaluating }, state, line, execution)
		};
	}
	return undefined;
}

// The straight feed move right after the arc, in its plane. With `isNew` the arc isn't
// there yet, and the move may be a modal one. mode: the arc's distance mode; travels: it
// is written with U and W. A line whose words are read another way isn't taken: it keeps
// its own end.
function findLineOut(program, plane, state, lineNumber, { isNew = false, mode = state.distanceMode, travels = false } = {}) {
	const { document, options } = program;
	const axes = PLANES[plane];
	for (let line = lineNumber + 1; line < Math.min(document.lineCount, lineNumber + LINES_AROUND); line++) {
		const text = document.lineAt(line).text;
		const { code, words } = readText(program, state, text);
		if (!code.trim()) {
			if (BLOCK_START.test(text)) return undefined;
			continue;
		}
		if (CONTROL_FLOW.test(code)) return undefined;
		const letters = [axes.u, axes.v, INCREMENTAL_LETTERS[axes.u], INCREMENTAL_LETTERS[axes.v]];
		const own = getMotionCode(words, options);
		const isLine = own === 1 || own === undefined && isNew && state.motionCode === 1;
		if (!isLine || !words.some(word => letters.includes(word.letter)) || words.some(word => word.letter.startsWith(","))) return undefined;
		if (hasGCodeOperation(words, mode === "incremental" ? G_CODE_OPERATIONS.DISTANCE_ABSOLUTE : G_CODE_OPERATIONS.DISTANCE_INCREMENTAL, options)) return undefined;
		if (travels && words.some(word => word.letter === axes.u || word.letter === axes.v)) return undefined;
		const move = measureMove(program, state, isNew ? [withMotionCode(program, state, text)] : [withMotionCode(program, state, document.lineAt(lineNumber).text), text]);
		if (!move || move.motionCode !== 1) return undefined;
		const end = toPlane(program, plane, move.end);
		const from = toPlane(program, plane, move.start);
		if (!(Math.hypot(end[0] - from[0], end[1] - from[1]) > 1e-6)) return undefined;
		return { lineNumber: line, text, words, end };
	}
	return undefined;
}

// Where a new arc in this plane would start, and what it could be tangent to.
function readNewArc(program, plane) {
	const { state, insertLine } = program;
	const start = toPlane(program, plane, state.position);
	if (!start.every(Number.isFinite)) return undefined;
	return {
		start, plane,
		lineIn: findLineIn(program, plane, insertLine, start),
		lineOut: findLineOut(program, plane, state, insertLine - 1, { isNew: true })
	};
}

function findFreeDoNumber(document, lineNumber, range) {
	const around = readProgramFlow(document).loops.filter(loop => loop.lineNumber <= lineNumber && loop.endLine > lineNumber && !(range && loop.lineNumber >= range.start && loop.lineNumber <= range.end));
	const taken = new Set(around.map(loop => Number(loop.doNumber)));
	return [1, 2, 3].find(number => !taken.has(number));
}

// The first line outside `range` that uses the macro.
function findMacroUse(document, macro, range) {
	const number = Number(macro.slice(1));
	const others = [{ start: 0, end: number - 1 }, { start: number + 1, end: Infinity }];
	const found = inspectUnlistedMacros(document, { ranges: others }).find(item => item.macro === macro);
	const use = found && found.occurrences.find(item => !range || item.line < range.start || item.line > range.end);
	return use && use.line;
}

module.exports = { TANGENT_WITHIN, getMotionWord, readProgram, readNewArc, runLines };
