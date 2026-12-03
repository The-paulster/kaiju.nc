// Role: read subprogram calls (M98, M97) and returns (M99), divide a file into
// its programs, and find the file a called program is in. MetaExecutionTrace
// runs the calls; nothing is executed here.
const fs = require("fs");
const path = require("path");
const vscode = require("vscode");
const { contributes } = require("../package.json");
const { G_CODE_OPERATIONS, getPreferredGCodeBinding } = require("./MetaGCodeDialect");
const { getMachineModeForDocument } = require("./MetaMachineMode");
const { readNumericValueToken } = require("./MetaMacroEngine");
const { maskProtectedRanges, maskSemicolonComment } = require("./MetaTextRanges");

const PROGRAM_EXTENSIONS = new Set(["", ...contributes.languages.find(language => language.id === "gcode").extensions]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
// Searching files not named for a program reads only the start of each.
const MAX_SEARCHED_FILES = 300;
const SEARCHED_BYTES = 64 * 1024;

// How the document's machine writes calls: { callCode, longNumbers, m97 }.
// callCode is undefined when its codes have no subprogram call.
function getCallSettings(document) {
	const { machineSettings, profile, gCodeDialectId } = getMachineModeForDocument(document);
	return {
		callCode: getPreferredGCodeBinding(G_CODE_OPERATIONS.SUBPROGRAM_CALL, { gCodeDialectId, machineMode: profile.id })?.code,
		longNumbers: machineSettings ? machineSettings.subprogramNumbers : "program",
		m97: Boolean(machineSettings && machineSettings.m97LocalCall)
	};
}

// Cheap test for a block that might call or return.
function mayCall(codeLine, settings) {
	return /M\s*0*(?:97|98|99)(?![\d.])/i.test(codeLine) || (settings.callCode !== undefined && settings.callCode !== 98 && codeLine.includes(String(settings.callCode)));
}

// { kind: "call", program, sequence, repeats, rest } or { kind: "return",
// sequence, rest }, with numbers as written ("1000", "#100", "[#1+2]") and
// `rest` the block without the call's own words; undefined for other blocks.
function readCall(codeLine, settings) {
	if (!mayCall(codeLine, settings)) return undefined;
	const words = readWords(codeLine);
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

// The block without its O number, for a program called from another.
function removeProgramNumber(codeLine) {
	return codeLine.replace(PROGRAM_NUMBER, match => " ".repeat(match.length));
}

// Finds called programs in the document's folder: open files first, as they
// are in the editor. `find(number)` gives { path, uri, name, lines, stamp }, or
// undefined. `found` records every lookup, so a trace can tell later whether a
// file it used, or missed, has changed.
function createProgramFinder(document) {
	const found = new Map();
	return {
		found,
		find(number) {
			const file = findProgramFile(document, number);
			found.set(number, file ? `${file.path}|${file.stamp}` : "");
			return file;
		}
	};
}

// Whether the lookups recorded in `found` would still give the same files.
function areProgramFilesCurrent(document, found) {
	for (const [number, stamp] of found || []) {
		const file = findProgramFile(document, number);
		if ((file ? `${file.path}|${file.stamp}` : "") !== stamp) return false;
	}
	return true;
}

function findProgramFile(document, number) {
	const uri = document.uri;
	if (!uri || uri.scheme !== "file" || !uri.fsPath) return undefined;
	const folder = path.dirname(uri.fsPath);
	const extension = path.extname(uri.fsPath).toLowerCase();
	let names;
	try {
		names = fs.readdirSync(folder, { withFileTypes: true }).filter(entry => !entry.isDirectory()).map(entry => entry.name);
	} catch {
		return undefined;
	}
	const own = path.basename(uri.fsPath).toLowerCase();
	const candidates = names.filter(name => name.toLowerCase() !== own && (PROGRAM_EXTENSIONS.has(path.extname(name).toLowerCase()) || path.extname(name).toLowerCase() === extension))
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
		if (!cached.numbers.has(name)) cached.numbers.set(name, readNumbers(readStart(path.join(folder, name)).split(/\r?\n/)));
		return cached.numbers.get(name).includes(number);
	});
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
	return (vscode.workspace.textDocuments || []).find(item => item.uri && item.uri.scheme === "file" && item.uri.fsPath === filePath);
}

// By path, while the file is unchanged.
const fileCache = new Map();

function readProgramFile(filePath) {
	const open = findOpenDocument(filePath);
	try {
		const stats = open ? undefined : fs.statSync(filePath);
		if (stats && stats.size > MAX_FILE_BYTES) return undefined;
		const stamp = open ? `open${open.version}` : `${stats.mtimeMs}:${stats.size}`;
		const cached = fileCache.get(filePath);
		if (cached && cached.stamp === stamp) return cached;
		const lines = (open ? open.getText() : fs.readFileSync(filePath, "utf8")).split(/\r?\n/);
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
	splitLongNumber,
	findPrograms,
	removeProgramNumber,
	maskProgramLines,
	createProgramFinder,
	areProgramFilesCurrent
};
