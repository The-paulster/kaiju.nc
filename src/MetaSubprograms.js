// Role: read calls (M98, M97, G65, G66) and returns (M99), divide a file into
// its programs, and find the file a called program is in. MetaExecutionTrace
// runs the calls; nothing is executed here.
const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const { contributes } = require("../package.json");
const { G_CODE_OPERATIONS, getPreferredGCodeBinding } = require("./MetaGCodeDialect");
const { getMachineModeForDocument, getSemicolonMode } = require("./MetaMachineMode");
const { readNumericValueToken } = require("./MetaMacroEngine");
const { maskProtectedRanges, maskSemicolonComment } = require("./MetaTextRanges");
const { metaText } = require("./MetaText");

const PROGRAM_EXTENSIONS = new Set(["", ...contributes.languages.find(language => language.id === "gcode").extensions]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
// Searching files not named for a program reads only the start of each.
const MAX_SEARCHED_FILES = 300;
const SEARCHED_BYTES = 64 * 1024;

// How the document's machine writes calls. A code is undefined when its codes have
// no such call.
function getCallSettings(document) {
	const { machineSettings, profile, gCodeDialectId } = getMachineModeForDocument(document);
	const getCode = operation => getPreferredGCodeBinding(operation, { gCodeDialectId, machineMode: profile.id })?.code;
	return {
		callCode: getCode(G_CODE_OPERATIONS.SUBPROGRAM_CALL),
		macroCode: getCode(G_CODE_OPERATIONS.MACRO_CALL),
		modalCode: getCode(G_CODE_OPERATIONS.MODAL_MACRO_CALL),
		blockCode: getCode(G_CODE_OPERATIONS.BLOCK_MACRO_CALL),
		cancelCode: getCode(G_CODE_OPERATIONS.MODAL_MACRO_CANCEL),
		longNumbers: machineSettings ? machineSettings.subprogramNumbers : "program",
		m97: Boolean(machineSettings && machineSettings.m97LocalCall),
		folder: machineSettings ? machineSettings.subprogramFolder : ""
	};
}

// Cheap test for a block that might call or return.
function mayCall(codeLine, settings) {
	return /M\s*0*(?:97|98|99)(?![\d.])/i.test(codeLine)
		|| (settings.callCode !== undefined && settings.callCode !== 98 && codeLine.includes(String(settings.callCode)))
		|| getMacroCodeTest(settings).test(codeLine);
}

const MACRO_CODES = ["macroCode", "modalCode", "blockCode", "cancelCode"];
const macroCodeTests = new WeakMap();

function getMacroCodeTest(settings) {
	let test = macroCodeTests.get(settings);
	if (!test) {
		const codes = MACRO_CODES.filter(name => settings[name] !== undefined).map(name => String(settings[name]).replace(".", "\\."));
		macroCodeTests.set(settings, test = codes.length ? new RegExp(`G\\s*0*(?:${codes.join("|")})(?!\\d)`, "i") : /(?!)/);
	}
	return test;
}

// { kind: "call", program, sequence, repeats, rest } or { kind: "return",
// sequence, rest }, with numbers as written ("1000", "#100", "[#1+2]") and
// `rest` the block without the call's own words; undefined for other blocks.
// A macro call has `args`, its arguments as [local macro, text] pairs. G66 and
// G66.1 are "modal" calls (`eachBlock` for G66.1), which G67 ("cancel") ends.
function readCall(codeLine, settings) {
	if (!mayCall(codeLine, settings)) return undefined;
	const words = readWords(codeLine);
	const index = words.findIndex(word => isMacroCode(word, settings));
	if (index >= 0) return readMacroCall(codeLine, words, index, settings);
	const hasM = code => words.some(word => word.letter === "M" && code !== undefined && /^\d+$/.test(word.text) && Number(word.text) === code);
	const m97 = settings.m97 && hasM(97);
	const last = letter => words.findLast(word => word.letter === letter)?.text;
	if (m97 || hasM(settings.callCode)) {
		const code = m97 ? 97 : settings.callCode;
		return {
			kind: "call",
			program: m97 ? undefined : last("P"),
			sequence: m97 ? last("P") : last("H") ?? last("Q"),
			repeats: last("L"),
			rest: removeWords(codeLine, words, word => "PLHQ".includes(word.letter) || (word.letter === "M" && Number(word.text) === code))
		};
	}
	if (!hasM(99)) return undefined;
	return {
		kind: "return",
		sequence: last("P"),
		rest: removeWords(codeLine, words, word => "PL".includes(word.letter) || (word.letter === "M" && Number(word.text) === 99))
	};
}

function isMacroCode(word, settings, names = MACRO_CODES) {
	return word.letter === "G" && names.some(name => settings[name] !== undefined && Number(word.text) === settings[name]);
}

// Everything after G65 belongs to the call; codes before it run first.
function readMacroCall(codeLine, words, index, settings) {
	if (isMacroCode(words[index], settings, ["cancelCode"])) return { kind: "cancel", rest: removeWords(codeLine, words, word => word === words[index]) };
	const { start } = words[index];
	const callWords = words.slice(index + 1);
	const last = letter => callWords.findLast(word => word.letter === letter)?.text;
	const eachBlock = isMacroCode(words[index], settings, ["blockCode"]);
	return {
		kind: eachBlock || isMacroCode(words[index], settings, ["modalCode"]) ? "modal" : "call",
		...(eachBlock ? { eachBlock } : {}),
		program: last("P"),
		repeats: last("L"),
		args: readArguments(callWords),
		rest: codeLine.slice(0, start) + " ".repeat(codeLine.length - start)
	};
}

// A block after G66.1: its words are the arguments of a call, and only its G codes
// still take effect. Undefined when it has none, or is a G67 or M99.
function readArgumentBlock(codeLine, settings) {
	const words = readWords(codeLine);
	const own = words.findIndex(word => word.letter !== "N" && word.letter !== "O");
	if (own < 0 || words.some(word => isMacroCode(word, settings, ["cancelCode"]) || (word.letter === "M" && Number(word.text) === 99))) return undefined;
	const args = readArguments(words);
	// The last G, and an N after the block's own words, are arguments here too.
	const code = words.findLast(word => word.letter === "G");
	const label = words.slice(own).findLast(word => word.letter === "N");
	if (code) args.push(["#10", code.text]);
	if (label) args.push(["#14", label.text]);
	return { kind: "call", args, rest: removeWords(codeLine, words, word => word.letter !== "G" && word.letter !== "N") };
}

// Argument specification I. G, L, N, O and P can't be arguments.
const ARGUMENT_MACROS = Object.freeze({
	A: 1, B: 2, C: 3, I: 4, J: 5, K: 6, D: 7, E: 8, F: 9, H: 11, M: 13,
	Q: 17, R: 18, S: 19, T: 20, U: 21, V: 22, W: 23, X: 24, Y: 25, Z: 26
});

// [local macro, text] pairs in order: the last one for a macro counts. I, J and K
// again, or out of order, are the next group of specification II: #7, #8, #9 ...
function readArguments(words) {
	const args = [];
	let group = 0;
	let previous = -1;
	for (const { letter, text } of words) {
		let number = ARGUMENT_MACROS[letter];
		const position = "IJK".indexOf(letter);
		if (position >= 0) {
			if (position <= previous) group++;
			previous = position;
			number += group * 3;
		}
		if (number <= 33) args.push([`#${number}`, text]);
	}
	return args;
}

// Older FANUC controls: the last four digits are the program, any before them
// how often to run it.
function splitLongNumber(number, settings) {
	if (settings.longNumbers !== "repeatsFirst" || number < 10000) return { number };
	return { number: number % 10000, repeats: Math.floor(number / 10000) };
}

function readWords(codeLine) {
	const words = [];
	for (let index = 0; index < codeLine.length;) {
		const char = codeLine[index];
		if (char === "#" || char === "[") {
			const token = readNumericValueToken(codeLine, index);
			index = token ? token.end : index + 1;
			continue;
		}
		if (!/[A-Za-z]/.test(char)) {
			index++;
			continue;
		}
		let end = index + 1;
		while (end < codeLine.length && /\s/.test(codeLine[end])) end++;
		const token = readNumericValueToken(codeLine, end);
		if (token && codeLine[index - 1] !== ",") words.push({ letter: char.toUpperCase(), text: token.text.trim(), start: index, end: token.end });
		index = token ? token.end : end;
	}
	return words;
}

function removeWords(codeLine, words, isRemoved) {
	let rest = codeLine;
	for (const word of words.filter(isRemoved)) rest = rest.slice(0, word.start) + " ".repeat(word.end - word.start) + rest.slice(word.end);
	return rest;
}

const PROGRAM_NUMBER = /^\s*O\s*(\d+)/i;

// Programs in masked lines, each from its O number to the line before the next:
// { number, startLine, endLine }. Comments and % before the first O number
// belong to it; code there is a program of its own, with no number.
function findPrograms(maskedLines) {
	const programs = [];
	let code = false;
	maskedLines.forEach((line, lineNumber) => {
		const match = line.match(PROGRAM_NUMBER);
		if (match) programs.push({ number: Number(match[1]), startLine: lineNumber, endLine: maskedLines.length - 1 });
		else if (!programs.length && line.replace(/[%;\s]/g, "")) code = true;
	});
	if (!programs.length || code) programs.unshift({ number: undefined, startLine: 0, endLine: maskedLines.length - 1 });
	else programs[0].startLine = 0;
	programs.forEach((program, index) => {
		if (index + 1 < programs.length) program.endLine = programs[index + 1].startLine - 1;
	});
	return programs;
}

const LABEL = /^(\s*(?:\/[1-9]?(?!\d)\s*)?)N(\d+)/i;
const PARAMETER_INPUT = /(?<![A-Z_#])G\s*0*10(?![\d.]).*(?<![A-Z_#])L\s*0*5[02](?![\d.])/i;
const PARAMETER_INPUT_END = /(?<![A-Z_#])G\s*0*11(?![\d.])/i;

// Reads the N label at the start of each masked line in turn, as { number, text,
// start, end } or undefined. A "/" or "/1" to "/9" can come before it. From G10 L50
// or L52 to G11, N is a control's parameter number.
function createLabelReader() {
	let parameterInput = false;
	return codeLine => {
		if (parameterInput && (PARAMETER_INPUT_END.test(codeLine) || PROGRAM_NUMBER.test(codeLine))) parameterInput = false;
		const match = parameterInput ? null : LABEL.exec(codeLine);
		if (PARAMETER_INPUT.test(codeLine)) parameterInput = true;
		return match ? { number: String(Number(match[2])), text: `N${match[2]}`, start: match[1].length, end: match[0].length } : undefined;
	};
}

// N labels of one program: a file can hold several, each with its own numbers.
function buildLabelMap(maskedLines, program) {
	const labels = new Map();
	const readLabel = createLabelReader();
	for (let lineNumber = program.startLine; lineNumber <= program.endLine; lineNumber++) {
		const label = readLabel(maskedLines[lineNumber]);
		if (label && !labels.has(label.number)) labels.set(label.number, lineNumber);
	}
	return labels;
}

// The call at a position, for going to what it calls: { start, end, uri, lineNumber },
// with `start` and `end` around the call's own words, `uri` a string for a program in
// another file and `lineNumber` its O number or N label. Undefined where there is no
// call, its numbers aren't written out, or it isn't found.
function findCallAt(document, lineNumber, character) {
	const settings = getCallSettings(document);
	const semicolonComments = getSemicolonMode(document) === "comment";
	const [codeLine] = maskProgramLines([document.lineAt(lineNumber).text], semicolonComments);
	const call = readCall(codeLine, settings);
	if (!call || !["call", "modal"].includes(call.kind)) return undefined;

	// Not the arguments of a macro call, which can have macros to go to.
	const words = readWords(codeLine);
	const isCode = word => call.args ? isMacroCode(word, settings) : word.letter === "M" && [settings.callCode, ...(settings.m97 ? [97] : [])].includes(Number(word.text));
	const own = words.slice(call.args ? words.findIndex(isCode) : 0).filter(word => isCode(word) || (call.args ? "P" : "PHQ").includes(word.letter));
	if (!own.some(word => character >= word.start && character <= word.end)) return undefined;

	const target = findCallTarget(document, lineNumber, call, settings, semicolonComments);
	return target && { start: Math.min(...own.map(word => word.start)), end: Math.max(...own.map(word => word.end)), ...target };
}

function findCallTarget(document, lineNumber, call, settings, semicolonComments) {
	const isWritten = text => text === undefined || /^\d+$/.test(text);
	if (!isWritten(call.program) || !isWritten(call.sequence) || (call.program === undefined && call.sequence === undefined)) return undefined;
	const readPrograms = lines => {
		const masked = maskProgramLines(lines, semicolonComments);
		return { masked, programs: findPrograms(masked) };
	};
	const { masked, programs } = readPrograms(Array.from({ length: document.lineCount }, (_, line) => document.lineAt(line).text));
	if (call.program === undefined) return findInProgram(masked, programs.findLast(program => program.startLine <= lineNumber), call.sequence);

	const written = Number(call.program);
	const { number } = call.args || call.repeats !== undefined ? { number: written } : splitLongNumber(written, settings);
	const program = programs.find(item => item.number === number);
	if (program) return findInProgram(masked, program, call.sequence);
	const file = createProgramFinder(document).find(number);
	if (!file) return undefined;
	const other = readPrograms(file.lines);
	const target = findInProgram(other.masked, other.programs.find(item => item.number === number) || other.programs[0], call.sequence);
	return target && { ...target, uri: file.uri };
}

function findInProgram(maskedLines, program, sequence) {
	if (sequence !== undefined) {
		const lineNumber = buildLabelMap(maskedLines, program).get(String(Number(sequence)));
		return lineNumber === undefined ? undefined : { lineNumber };
	}
	// Comments before a file's first O number belong to its program.
	const index = maskedLines.slice(program.startLine, program.endLine + 1).findIndex(line => PROGRAM_NUMBER.test(line));
	return { lineNumber: program.startLine + Math.max(index, 0) };
}

// The block without its O number, for a program called from another.
function removeProgramNumber(codeLine) {
	return codeLine.replace(PROGRAM_NUMBER, match => " ".repeat(match.length));
}

// Finds called programs in the document's folder, then in the machine's
// subprogram folder: open files first, as they are in the editor. `find(number)`
// gives { path, uri, name, lines, stamp }, or undefined. `found` records every
// lookup, so a trace can tell later whether a file it used, or missed, has changed.
function createProgramFinder(document) {
	const found = new Map();
	const files = new Map();
	const folders = getProgramFolders(document);
	return {
		found,
		find(number) {
			// A cycle kept in the control can be called hundreds of times.
			if (found.has(number)) return files.get(number);
			const file = findProgramFile(document, number, folders);
			files.set(number, file);
			found.set(number, file ? `${file.path}|${file.stamp}` : "");
			return file;
		},
		// Why a program wasn't found, to follow "Could not find program O1000 ".
		describeSearch() {
			if (!folders.extra) return metaText("in this file or its folder.");
			return listFiles(folders.extra) ? metaText("in this file, its folder or the subprogram folder.") : metaText("in this file, its folder or the subprogram folder. The subprogram folder ({0}) could not be read.", folders.extra);
		}
	};
}

// { own, extra }: the document's folder, and the machine's subprogram folder when
// it has another one. A relative path is from the workspace folder.
function getProgramFolders(document) {
	const uri = document.uri;
	const own = uri && uri.scheme === "file" && uri.fsPath ? path.dirname(uri.fsPath) : undefined;
	const { folder } = getCallSettings(document);
	if (!folder) return { own };
	const workspace = vscode.workspace.getWorkspaceFolder && uri ? vscode.workspace.getWorkspaceFolder(uri) : undefined;
	const base = workspace ? workspace.uri.fsPath : own;
	if (!base && !path.isAbsolute(folder)) return { own };
	const extra = path.resolve(base || "", folder);
	return own && isSamePath(own, extra) ? { own } : { own, extra };
}

function isSamePath(left, right) {
	return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

// Whether the lookups recorded in `found` would still give the same files.
function areProgramFilesCurrent(document, found) {
	if (!found || !found.size) return true;
	const folders = getProgramFolders(document);
	for (const [number, stamp] of found) {
		const file = findProgramFile(document, number, folders);
		if ((file ? `${file.path}|${file.stamp}` : "") !== stamp) return false;
	}
	return true;
}

// Whether one of the lookups in `found` gave this document's file.
function usesProgramFile(found, document) {
	const filePath = document.uri && document.uri.fsPath;
	return Boolean(filePath) && [...found.values()].some(stamp => isSamePath(stamp.slice(0, stamp.lastIndexOf("|")), filePath));
}

function findProgramFile(document, number, { own, extra }) {
	return (own && findInFolder(own, document, number)) || (extra && findInFolder(extra, document, number)) || undefined;
}

// A network drive that is away takes many seconds to say so: it isn't asked again
// for a while.
const SLOW_FOLDER_MS = 1000;
const SLOW_FOLDER_WAIT_MS = 60 * 1000;
const slowFolders = new Map();

// The names of a folder's files, or undefined when it can't be read.
function listFiles(folder) {
	const started = Date.now();
	if (slowFolders.get(folder) > started) return undefined;
	try {
		return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => !entry.isDirectory()).map(entry => entry.name);
	} catch {
		if (Date.now() - started > SLOW_FOLDER_MS) slowFolders.set(folder, Date.now() + SLOW_FOLDER_WAIT_MS);
		return undefined;
	}
}

function findInFolder(folder, document, number) {
	const names = listFiles(folder);
	if (!names) return undefined;
	const documentPath = document.uri && document.uri.fsPath || "";
	const extension = path.extname(documentPath).toLowerCase();
	const candidates = names.filter(name => !isSamePath(path.join(folder, name), documentPath) && (PROGRAM_EXTENSIONS.has(path.extname(name).toLowerCase()) || path.extname(name).toLowerCase() === extension))
		.sort((left, right) => (path.extname(right).toLowerCase() === extension) - (path.extname(left).toLowerCase() === extension) || (left < right ? -1 : 1));
	const isNamed = name => {
		const match = path.basename(name, path.extname(name)).match(/^O?(\d+)$/i);
		return Boolean(match) && Number(match[1]) === number;
	};
	// A file named for the program, unless it says it is another one.
	for (const name of candidates.filter(isNamed)) {
		const file = readProgramFile(path.join(folder, name));
		if (file && (file.numbers.includes(number) || !file.numbers.length)) return file;
	}
	const others = candidates.filter(name => !isNamed(name));
	const open = others.find(name => findOpenDocument(path.join(folder, name)) && readProgramFile(path.join(folder, name))?.numbers.includes(number));
	const name = open || searchFolder(folder, others, number);
	const file = name && readProgramFile(path.join(folder, name));
	return file && file.numbers.includes(number) ? file : undefined;
}

// The program numbers in a folder's files, kept while the folder's list of files
// is unchanged: checking every file's date each time is slow on a network drive.
const folderCache = new Map();

function searchFolder(folder, names, number) {
	let modified;
	try {
		modified = fs.statSync(folder).mtimeMs;
	} catch {
		return undefined;
	}
	let cached = folderCache.get(folder);
	if (!cached || cached.modified !== modified) folderCache.set(folder, cached = { modified, numbers: new Map() });
	return names.slice(0, MAX_SEARCHED_FILES).find(name => {
		if (!cached.numbers.has(name)) cached.numbers.set(name, readNumbers(readStart(path.join(folder, name)).split(LINE_END)));
		return cached.numbers.get(name).includes(number);
	});
}

// The O numbers of a file are kept until its folder changes, which saving into the file
// doesn't do.
function forgetProgramNumbers({ uri }) {
	const filePath = uri && uri.fsPath || "";
	for (const [folder, { numbers }] of folderCache) {
		for (const name of numbers.keys()) if (isSamePath(path.join(folder, name), filePath)) numbers.delete(name);
	}
}

function readStart(filePath) {
	let handle;
	try {
		handle = fs.openSync(filePath, "r");
		const buffer = Buffer.alloc(SEARCHED_BYTES);
		return buffer.toString("utf8", 0, fs.readSync(handle, buffer, 0, SEARCHED_BYTES, 0));
	} catch {
		return "";
	} finally {
		if (handle !== undefined) fs.closeSync(handle);
	}
}

function readNumbers(lines) {
	const numbers = [];
	for (const line of lines) {
		const match = /^\s*O/i.test(line) && line.match(PROGRAM_NUMBER);
		if (match) numbers.push(Number(match[1]));
	}
	return numbers;
}

function findOpenDocument(filePath) {
	return (vscode.workspace.textDocuments || []).find(item => item.uri && item.uri.scheme === "file" && isSamePath(item.uri.fsPath, filePath));
}

// As the editor breaks lines. Files from a punched tape or an old control can have a CR alone.
const LINE_END = /\r\n|\r|\n/;
// By path, while the file is unchanged.
const fileCache = new Map();

// A document closed and opened again starts at version 1 again, maybe with other text.
const openIds = new WeakMap();
let lastOpenId = 0;

function getOpenStamp(document) {
	if (!openIds.has(document)) openIds.set(document, ++lastOpenId);
	return `open${openIds.get(document)}.${document.version}`;
}

function readProgramFile(filePath) {
	const open = findOpenDocument(filePath);
	try {
		const stats = open ? undefined : fs.statSync(filePath);
		if (stats && stats.size > MAX_FILE_BYTES) return undefined;
		const stamp = open ? getOpenStamp(open) : `${stats.mtimeMs}:${stats.size}`;
		const cached = fileCache.get(filePath);
		if (cached && cached.stamp === stamp) return cached;
		const lines = (open ? open.getText() : fs.readFileSync(filePath, "utf8")).split(LINE_END);
		const file = { path: filePath, uri: vscode.Uri.file(filePath).toString(), name: path.basename(filePath), lines, numbers: readNumbers(lines), stamp };
		if (fileCache.size >= MAX_SEARCHED_FILES * 2) fileCache.clear();
		fileCache.set(filePath, file);
		return file;
	} catch {
		return undefined;
	}
}

function maskProgramLines(lines, semicolonComments) {
	return lines.map(line => {
		const masked = maskProtectedRanges(line);
		return semicolonComments ? maskSemicolonComment(masked) : masked;
	});
}

module.exports = {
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
	findCallAt,
	createProgramFinder,
	isSamePath,
	areProgramFilesCurrent,
	usesProgramFile
};
