// Role: parse macro aliases and evaluate macro expressions shared by
// Decomposition, motion analysis, aliases, KAIJU Sense macro hovers, and tool
// modeling. Keep UI behavior out; UI commands/hovers belong in kaijuAlias/ and
// kaijuSense/macro.js.
const {
	getCommentRanges,
	maskProtectedRanges
} = require("./MetaTextRanges");
const { metaText } = require("./MetaText");

const MACRO_REGEX = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/g;

// Steps such as 0.1 add up a hair past the number they should reach. A comparison allows
// for that, so the pass still runs; SQRT, ASIN and ACOS allow for it too.
const SQRT_TOLERANCE = 1e-6;
const UNIT_TOLERANCE = 1e-9;

// FANUC Custom Macro B functions. Angles are degrees. FIX/FUP/ROUND follow the
// FANUC rule for negative values: FIX[-1.2] = -1, FUP[-1.2] = -2,
// ROUND[-1.5] = -2 (absolute value rounded, sign kept). `signed` is the
// machine's signed-angle rule (FANUC NAT, parameter 6004 bit 0): off, ASIN gives
// 270..360 for a negative value and two-argument ATAN 0..360; on, -90..90 and
// -180..180. ACOS is 0..180 either way.
const MACRO_FUNCTIONS = new Map([
	["SIN", { arity: [1], apply: ([value]) => Math.sin(toRadians(value)) }],
	["COS", { arity: [1], apply: ([value]) => Math.cos(toRadians(value)) }],
	["TAN", { arity: [1], apply: ([value]) => Math.tan(toRadians(value)) }],
	["ASIN", { arity: [1], apply: ([value], signed) => Math.abs(value) <= 1 + UNIT_TOLERANCE ? unsignAngle(toDegrees(Math.asin(clampUnit(value))), signed) : domainError("ASIN", value) }],
	["ACOS", { arity: [1], apply: ([value]) => Math.abs(value) <= 1 + UNIT_TOLERANCE ? toDegrees(Math.acos(clampUnit(value))) : domainError("ACOS", value) }],
	// Two arguments (ATAN[a]/[b] or ATAN[a,b]): the quadrant-aware angle of the
	// point (b, a); the point (0, 0) has none, and the control alarms. One
	// argument: -90..90.
	["ATAN", { arity: [1, 2], apply: (values, signed) => values.length === 1 ? toDegrees(Math.atan(values[0]))
		: values[0] === 0 && values[1] === 0 ? domainError("ATAN", undefined) : unsignAngle(toDegrees(Math.atan2(values[0], values[1])), signed) }],
	["SQRT", { arity: [1], apply: ([value]) => value > -SQRT_TOLERANCE ? Math.sqrt(Math.max(0, value)) : domainError("SQRT", value) }],
	["ABS", { arity: [1], apply: ([value]) => Math.abs(value) }],
	["ROUND", { arity: [1], apply: ([value], signed, places) => Math.sign(value) * Math.round(Math.abs(value) * 10 ** places) / 10 ** places }],
	["FIX", { arity: [1], apply: ([value]) => Math.trunc(value) }],
	["FUP", { arity: [1], apply: ([value]) => Math.sign(value) * Math.ceil(Math.abs(value)) }],
	["LN", { arity: [1], apply: ([value]) => value > 0 ? Math.log(value) : domainError("LN", value) }],
	["EXP", { arity: [1], apply: ([value]) => Math.exp(value) }],
	["POW", { arity: [2], apply: ([base, exponent]) => {
		const result = Math.pow(base, exponent);
		return Number.isFinite(result) ? result : domainError("POW", base);
	} }]
]);
// The shorter names FANUC and Mitsubishi also take.
const FUNCTION_SHORT_NAMES = Object.freeze({ SQR: "SQRT", RND: "ROUND", ATN: "ATAN" });
// Real FANUC functions KAIJU does not evaluate yet: reported, never guessed.
const UNSUPPORTED_MACRO_FUNCTIONS = new Set(["BIN", "BCD", "ADP", "PRM"]);
// Where a pass's macro values hold the machine's signed-angle rule. It can't be
// written as a macro, so no program reads or sets it.
const SIGNED_ANGLES_KEY = "@signedAngles";
// The same for how many decimal places ROUND keeps in each word, { X: 3, ... }: on
// FANUC and Haas, X[ROUND[#1]] keeps the smallest input step. A word that isn't listed,
// and anything outside a word (#2=ROUND[#1]), gets a whole number.
const WORD_ROUNDING_KEY = "@wordRounding";
const WORD_ROUNDING = Object.freeze(Object.fromEntries([["mm", 3], ["inch", 4]].map(([units, places]) => {
	const list = (letters, value) => Object.fromEntries(letters.map(letter => [letter, value]));
	const mill = { ...list(["X", "Y", "Z", "U", "V", "W", "I", "J", "K", "R", "Q", ",R", ",C"], places), ...list(["A", "B", "C", ",A"], 3) };
	return [units, Object.freeze({ mill: Object.freeze(mill), lathe: Object.freeze({ ...mill, H: 3 }) })];
})));
const MULTIPLICATIVE_OPERATORS = new Set(["*", "/", "AND", "MOD"]);
const ADDITIVE_OPERATORS = new Set(["+", "-", "OR", "XOR"]);
const CLOSING_BRACKETS = Object.freeze({ "[": "]", "(": ")" });

function buildAliasEntries(document) {
	const aliases = new Map();
	const defaultComments = new Map();
	const macros = new Set();

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;

		if (hasExecutableGMCode(line, document)) {
			break;
		}

		for (const macro of collectNumericMacros(line)) {
			macros.add(macro);
		}

		for (const candidate of findAliasCandidatesInLine(line, lineNumber)) {
			// A comment with only a default, (#100 [@3.0]), names nothing: it
			// must not take the place of a later comment that does.
			if (!defaultComments.has(candidate.macro)) {
				defaultComments.set(candidate.macro, candidate.comment);
			}
			if (candidate.alias && !aliases.has(candidate.macro)) {
				aliases.set(candidate.macro, candidate);
			}
		}
	}

	// Two macros can't share a name: it couldn't be turned back into the right
	// number. Both keep their numbers, and conflictingAlias says why.
	const macrosByAlias = new Map();
	for (const { alias, macro } of aliases.values()) {
		macrosByAlias.set(alias, [...(macrosByAlias.get(alias) || []), macro]);
	}

	return [...macros]
		.sort(compareMacroNames)
		.map(macro => {
			const alias = aliases.get(macro);
			const isConflict = Boolean(alias) && macrosByAlias.get(alias.alias).length > 1;

			return {
				macro,
				alias: alias && !isConflict ? alias.alias : "",
				conflictingAlias: isConflict ? alias.alias : "",
				comment: alias ? alias.comment : "",
				defaultComment: defaultComments.get(macro) || "",
				phrase: alias ? alias.phrase : "",
				sourceLine: alias ? alias.lineNumber : -1
			};
		});
}

function collectNumericMacros(text) {
	const macros = new Set();
	const macroRegex = /#\d+/g;
	let match;

	while ((match = macroRegex.exec(text)) !== null) {
		macros.add(match[0]);
	}

	return macros;
}

// Whether ";" starts a comment on a document's machine. MetaMachineMode, which uses this
// module, sets it.
let hasSemicolonComments = () => false;

function setSemicolonCommentReader(reader) {
	hasSemicolonComments = reader;
}

// A macro name such as #m6_tap_depth is no code; a code may follow another word (N10G90).
function hasExecutableGMCode(line, document) {
	const searchableLine = maskProtectedRanges(line).replace(MACRO_REGEX, " ");
	const code = /(?<![A-Za-z_])[GM]\d/i.exec(searchableLine);
	if (!code) return false;
	const semicolon = searchableLine.indexOf(";");
	return semicolon === -1 || semicolon > code.index || !document || !hasSemicolonComments(document);
}

function findAliasCandidatesInLine(line, lineNumber) {
	const candidates = [];
	const commentRanges = getCommentRanges(line);

	for (const range of commentRanges) {
		const commentText = line.slice(range.start + 1, range.end);
		// A macro's number alone names nothing.
		if (/^\s*#\d+\s*$/.test(commentText)) continue;

		const commentCandidate = makeCommentAliasCandidate(commentText, lineNumber);

		if (commentCandidate) {
			candidates.push({ ...commentCandidate, range });
			continue;
		}

		const inlineCandidate = makeInlineAssignmentAliasCandidate(line, range, lineNumber);

		if (inlineCandidate) {
			candidates.push({ ...inlineCandidate, range });
		}
	}

	return candidates;
}

// The ranges of the header comments that name a macro or give it a default, by line.
function findNamingComments(document) {
	const comments = new Map();

	for (let lineNumber = 0; lineNumber < document.lineCount; lineNumber++) {
		const line = document.lineAt(lineNumber).text;
		if (hasExecutableGMCode(line, document)) break;
		const candidates = findAliasCandidatesInLine(line, lineNumber);
		if (candidates.length) comments.set(lineNumber, candidates.map(candidate => candidate.range));
	}

	return comments;
}

function makeCommentAliasCandidate(commentText, lineNumber) {
	const match = commentText.match(/^\s*(#\d+)(?!\d)\s*(?:=\s*)?(.+)$/);

	if (!match) {
		return undefined;
	}

	return makeAliasCandidate(match[1], match[2], lineNumber);
}

function makeInlineAssignmentAliasCandidate(line, commentRange, lineNumber) {
	const codeBeforeComment = line.slice(0, commentRange.start);
	const assignments = [...codeBeforeComment.matchAll(/#\d+\s*=/g)];

	if (!assignments.length) {
		return undefined;
	}

	const macro = assignments[assignments.length - 1][0].match(/#\d+/)[0];
	const commentText = line.slice(commentRange.start + 1, commentRange.end);

	return makeAliasCandidate(macro, commentText, lineNumber);
}

// Optional [unit] notes, then a default marker, and no name.
const NAMELESS_DEFAULT = /^\s*(?:\[[^@\]][^\]]*\]\s*)*(?:\{[^}]*\}|\[@[^\]]*\])\s*$/;

function makeAliasCandidate(macro, phrase, lineNumber) {
	const alias = makeAliasName(phrase);

	if (!alias && !NAMELESS_DEFAULT.test(phrase)) {
		return undefined;
	}

	return {
		macro,
		alias,
		comment: cleanAliasComment(phrase),
		phrase: cleanAliasPhrase(phrase),
		lineNumber
	};
}

function makeAliasName(phrase) {
	const cleanedPhrase = cleanAliasPhrase(phrase);

	if (!cleanedPhrase) {
		return "";
	}

	const alias = cleanedPhrase
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.replace(/_+/g, "_");

	if (!alias) {
		return "";
	}

	return /^[a-z_]/.test(alias) ? alias : `var_${alias}`;
}

function cleanAliasPhrase(phrase) {
	return phrase
		.split(/[\[{]/)[0]
		.replace(/\s+/g, " ")
		.trim();
}

function cleanAliasComment(phrase) {
	return phrase
		.replace(/\s+/g, " ")
		.trim();
}

function buildMacroAliasMap(document) {
	const macroAliases = new Map();

	for (const entry of buildAliasEntries(document)) {
		if (!entry.alias) {
			continue;
		}

		const numericMacro = normalizeMacro(entry.macro);
		const aliasMacro = normalizeMacro(`#${entry.alias}`);

		macroAliases.set(aliasMacro, numericMacro);
		macroAliases.set(numericMacro, numericMacro);
	}

	return macroAliases;
}

// A trailing {value} or [@value]: a signed decimal, or one numeric macro such
// as [@#100] that copies that macro's own header default.
const HEADER_DEFAULT = /(?:\{\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)|#\d+)\s*\}|\[@\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)|#\d+)\s*\])\s*$/;

function buildInitialMacroDefaults(document, macroAliases = buildMacroAliasMap(document)) {
	const written = new Map();

	for (const entry of buildAliasEntries(document)) {
		const match = String(entry.defaultComment || "").match(HEADER_DEFAULT);
		if (match) written.set(entry.macro, match[1] ?? match[2]);
	}

	// A reference follows other header defaults in any order. One that ends in
	// a macro without a default, or in a loop, gives no default.
	const resolve = (macro, seen) => {
		const text = written.get(macro);
		if (text === undefined || seen.has(macro)) return undefined;
		if (!text.startsWith("#")) return Number(text);
		seen.add(macro);
		return resolve(text, seen);
	};

	const defaults = new Map();
	for (const macro of written.keys()) {
		const value = resolve(macro, new Set());
		if (value !== undefined) setMacroValue(defaults, macro, value, macroAliases);
	}

	return defaults;
}

// Balanced tokens are shared by motion, tool, and trace consumers.
function readBracketToken(text, start) {
	if (text[start] !== "[") return undefined;
	let depth = 0;
	for (let index = start; index < text.length; index++) {
		if (text[index] === "[") depth++;
		if (text[index] === "]" && --depth === 0) {
			return { text: text.slice(start, index + 1), start, end: index + 1 };
		}
	}
	return undefined;
}

// Sticky: matches at an exact index without copying the rest of the line.
const UNSIGNED_NUMBER_TOKEN = /(?:\d+(?:\.\d*)?|\.\d+)/y;
const NUMERIC_LITERAL = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const MACRO_NAME_TOKEN = /#(?:\d+|[A-Za-z_][A-Za-z0-9_]*)/y;

function readMacroToken(text, start = 0) {
	if (text[start] !== "#") return undefined;
	if (text[start + 1] === "[") {
		const bracket = readBracketToken(text, start + 1);
		return bracket ? { text: text.slice(start, bracket.end), start, end: bracket.end } : undefined;
	}
	MACRO_NAME_TOKEN.lastIndex = start;
	const match = MACRO_NAME_TOKEN.exec(text);
	return match ? { text: match[0], start, end: start + match[0].length } : undefined;
}

function readNumericValueToken(text, start = 0) {
	if (text[start] === "[") return readBracketToken(text, start);
	// A sign before a number, a macro or an expression: Z-5., Z-#1, Z - [#1+#2].
	let valueStart = start;
	if (/[-+]/.test(text[start] || "")) do valueStart++; while (/\s/.test(text[valueStart] || ""));
	const value = text[valueStart] === "[" ? readBracketToken(text, valueStart) : readMacroToken(text, valueStart);
	if (value) return { text: text.slice(start, value.end), start, end: value.end };
	UNSIGNED_NUMBER_TOKEN.lastIndex = valueStart;
	const end = UNSIGNED_NUMBER_TOKEN.test(text) ? UNSIGNED_NUMBER_TOKEN.lastIndex : -1;
	return end === -1 ? undefined : { text: text.slice(start, end), start, end };
}

// Loops revisit the same text many times, so what depends only on the text is
// worked out once. Bounded: cleared when full. Results must not be mutated.
function memoizeByText(compute, limit = 5000) {
	const cache = new Map();
	return text => {
		let result = cache.get(text);
		if (result === undefined) {
			result = compute(text);
			if (cache.size >= limit) cache.clear();
			cache.set(text, result);
		}
		return result;
	};
}

const NO_ASSIGNMENTS = Object.freeze([]);

function findMacroAssignments(codeLine) {
	const text = String(codeLine || "");
	return text.includes("=") && text.includes("#") ? scanMacroAssignments(text) : NO_ASSIGNMENTS;
}

const scanMacroAssignments = memoizeByText(text => {
	const matches = [];
	for (let index = 0; index < text.length; index++) {
		const token = readMacroToken(text, index);
		if (!token) {
			if (text[index] === "#" && text[index + 1] === "[") break;
			continue;
		}
		const suffix = text.slice(token.end).match(/^\s*=/);
		if (suffix) matches.push({ token, valueStart: token.end + suffix[0].length });
		index = token.end - 1;
	}
	return matches.map(({ token, valueStart }, index) => {
		const semicolon = text.indexOf(";", valueStart);
		const valueEnd = Math.min(matches[index + 1]?.token.start ?? text.length,
			semicolon === -1 ? text.length : semicolon);
		return { macro: normalizeMacro(token.text), value: text.slice(valueStart, valueEnd).trim() };
	});
});

// A block without the macros it only assigns: what it reads.
function getMacroSources(codeLine) {
	return findMacroAssignments(codeLine).length ? blankAssignedMacros(codeLine) : codeLine;
}

const blankAssignedMacros = memoizeByText(text => {
	let result = "";
	for (let index = 0; index < text.length;) {
		const token = readMacroToken(text, index);
		if (!token) { result += text[index++]; continue; }
		const assigned = /^\s*=/.test(text.slice(token.end));
		// The address of an indirect one (#[#1+1]=) is read.
		result += !assigned ? token.text : token.text.startsWith("#[") ? ` ${token.text.slice(1)}` : " ".repeat(token.text.length);
		index = token.end;
	}
	return result;
});

// The direct macros a text reads, in order; null when one is indirect (#[...]),
// since its address depends on current values.
const getDirectMacroReads = memoizeByText(text => {
	const macros = [];
	for (let index = text.indexOf("#"); index !== -1; index = text.indexOf("#", index)) {
		const token = readMacroToken(text, index);
		if (!token) { index++; continue; }
		if (token.text.startsWith("#[")) return null;
		macros.push(normalizeMacro(token.text));
		index = token.end;
	}
	return macros;
});

// Tokens of an expression with a slot for each direct macro. null: use the
// general path (indirect macros, or text that can't be tokenized).
const getExpressionTemplate = memoizeByText(text => {
	if (text.includes("#[")) return null;
	const template = [];
	let start = 0;
	for (let index = 0; index <= text.length;) {
		const macro = index < text.length && text[index] === "#" ? readMacroToken(text, index) : undefined;
		if (index < text.length && !macro) { index++; continue; }
		const tokens = tokenizeExpression(text.slice(start, index));
		if (!tokens) return null;
		template.push(...tokens);
		if (!macro) break;
		template.push({ macro: normalizeMacro(macro.text) });
		start = index = macro.end;
	}
	return template;
});

const OPEN_GROUP = Object.freeze({ type: "op", value: "(" });
const CLOSE_GROUP = Object.freeze({ type: "op", value: ")" });

// Undefined when a macro has no value, so the general path reports why.
function fillExpressionTemplate(template, macroValues, macroAliases) {
	const tokens = [];
	for (const item of template) {
		if (item.macro === undefined) { tokens.push(item); continue; }
		const value = getMacroValue(item.macro, macroValues, macroAliases);
		if (!Number.isFinite(value)) return undefined;
		tokens.push(OPEN_GROUP, { type: "number", value: value === 0 ? 0 : value }, CLOSE_GROUP);
	}
	return tokens;
}

function resolveMacroReference(macro, macroValues, macroAliases = new Map(), onMacroRead, depth = 0) {
	const text = String(macro).trim();
	const token = readMacroToken(text);
	if (!token || token.end !== text.length || depth > 64) return undefined;
	if (!text.startsWith("#[")) return resolveMacroAlias(text, macroAliases);
	const index = evaluateNumericExpression(text.slice(2, -1), macroValues, macroAliases, onMacroRead, depth + 1);
	// Keep invalid addresses unresolved instead of guessing a rounding rule.
	return Number.isSafeInteger(index) && index >= 0 ? `#${index}` : undefined;
}

function getExpressionMacroReferences(expression, macroValues, macroAliases = new Map()) {
	const macros = new Set();
	forEachMacroRead(expression, macroValues, macroAliases, macro => macros.add(macro));
	return [...macros];
}

// Reports each macro an expression or block reads, in order, without
// evaluating it. Indirect addresses (#[#1+1]) are resolved with current values.
function forEachMacroRead(expression, macroValues, macroAliases = new Map(), onMacroRead) {
	const text = String(expression || "");
	if (!text.includes("#")) return;
	const direct = getDirectMacroReads(text);
	if (direct) {
		if (onMacroRead) direct.forEach(macro => onMacroRead(macro));
		return;
	}
	for (let index = text.indexOf("#"); index !== -1; index = text.indexOf("#", index)) {
		const token = readMacroToken(text, index);
		if (!token) { index++; continue; }
		const macro = resolveMacroReference(token.text, macroValues, macroAliases, onMacroRead, 0);
		if (macro && onMacroRead) onMacroRead(token.text.startsWith("#[") ? macro : normalizeMacro(token.text));
		index = token.end;
	}
}

function replaceMacroReads(expression, macroValues, macroAliases, onMacroRead, depth) {
	if (!expression.includes("#")) return expression;
	let result = "";
	for (let index = 0; index < expression.length;) {
		const next = expression.indexOf("#", index);
		if (next === -1) { result += expression.slice(index); break; }
		if (next > index) { result += expression.slice(index, next); index = next; }
		const token = readMacroToken(expression, index);
		if (!token) { result += expression[index++]; continue; }
		const macro = resolveMacroReference(token.text, macroValues, macroAliases, onMacroRead, depth);
		if (macro && onMacroRead) onMacroRead(token.text.startsWith("#[") ? macro : normalizeMacro(token.text));
		const value = macro ? getMacroValue(macro, macroValues, macroAliases) : NaN;
		result += Number.isFinite(value) ? `(${value})` : "NaN";
		index = token.end;
	}
	return result;
}

function evaluateNumericExpression(expression, macroValues, macroAliases = new Map(), onMacroRead, depth = 0) {
	return explainNumericExpression(expression, macroValues, macroAliases, onMacroRead, depth).value;
}

// The value of a word such as X[ROUND[#1]], by the machine's rule for ROUND in a word.
// `letter` has the comma of ,R and ,C. Not for the arguments of a macro call.
function evaluateWordValue(letter, text, macroValues, macroAliases) {
	const places = macroValues && text.includes("[") && macroValues.get(WORD_ROUNDING_KEY)?.[letter];
	return explainNumericExpression(text, macroValues, macroAliases, undefined, 0, places || 0).value;
}

// Evaluates a FANUC Custom Macro B arithmetic expression and, when it cannot,
// says why: { value } or { value: NaN, error: { code, name?, argument? } }.
// Precedence follows FANUC: functions and brackets, then * / AND MOD, then
// + - OR XOR. AND/OR/XOR are bitwise on whole numbers here; conditions use
// them logically (see MetaExecutionTrace). Macro reads are reported through
// onMacroRead before evaluation, even when the expression later fails.
function explainNumericExpression(expression, macroValues, macroAliases = new Map(), onMacroRead, depth = 0, roundPlaces = 0) {
	if (depth > 64) return { value: NaN, error: { code: "syntax" } };
	const source = String(expression || "").trim();
	if (NUMERIC_LITERAL.test(source)) return { value: Number(source) || 0 };
	const template = onMacroRead ? null : getExpressionTemplate(source);
	const tokens = (template && fillExpressionTemplate(template, macroValues, macroAliases))
		|| tokenizeExpression(replaceMacroReads(source, macroValues, macroAliases, onMacroRead, depth));
	if (!tokens || !tokens.length) return { value: NaN, error: { code: "syntax" } };
	const parser = { tokens, index: 0, error: undefined, readVacant: false, depth, roundPlaces, signedAngles: !!macroValues && macroValues.get(SIGNED_ANGLES_KEY) === true };
	const value = parseAdditive(parser);
	if (!parser.error && parser.index !== tokens.length) parser.error = { code: "syntax" };
	if (parser.error) return { value: NaN, error: parser.error };
	if (!Number.isFinite(value)) return { value: NaN, error: { code: parser.readVacant ? "vacant" : "syntax" } };
	return { value: value === 0 ? 0 : value };
}

function describeNumericExpressionError(error) {
	if (!error) return "";
	switch (error.code) {
		case "divideByZero": return metaText("it divides by zero (the control would alarm)");
		case "domain": return error.name === "ATAN" ? metaText("ATAN[0]/[0] has no angle (the control would alarm)") : metaText("{0} is undefined for {1}", error.name, formatErrorArgument(error.argument));
		case "unsupportedFunction": return metaText("KAIJU doesn't evaluate {0} yet", error.name);
		case "unknownName": return metaText("\"{0}\" isn't a macro function or operator", error.name);
		case "nonInteger": return metaText("AND, OR and XOR need whole numbers");
		case "vacant": return metaText("it reads a macro that has no value");
		default: return metaText("the expression couldn't be read");
	}
}

function formatErrorArgument(value) {
	return Number.isFinite(value) ? String(Number(value.toFixed(6))) : metaText("this value");
}

// Sticky patterns: tokenizing never copies the remaining text.
// Substituted macro values may use exponent form (1e-7).
const NUMBER_TOKEN = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/y;
// Letters only, so compact forms such as 1MOD2 split into 1 MOD 2.
const NAME_TOKEN = /[A-Za-z_]+/y;
const JOINED_OPERATOR = /^(EQ|NE|GT|GE|LT|LE|AND|OR|XOR|MOD)([A-Z]+)$/;

// An operator written right against the function after it, as in #1LTABS[#2]: the length
// of the operator, or 0. `run` is the letters, which end at `end` in `text`.
function getJoinedOperatorLength(run, text, end) {
	const joined = JOINED_OPERATOR.exec(run.toUpperCase());
	if (!joined || !/^\s*\[/.test(text.slice(end, end + 8))) return 0;
	const name = joined[2];
	return MACRO_FUNCTIONS.has(FUNCTION_SHORT_NAMES[name] || name) || UNSUPPORTED_MACRO_FUNCTIONS.has(name) ? joined[1].length : 0;
}

function tokenizeExpression(text) {
	const tokens = [];
	for (let index = 0; index < text.length;) {
		const char = text[index];
		if (char === " " || char === "\t" || char === "\r" || char === "\n") { index++; continue; }
		NUMBER_TOKEN.lastIndex = index;
		const number = NUMBER_TOKEN.exec(text);
		if (number) {
			tokens.push({ type: "number", value: Number(number[0]) });
			index += number[0].length;
			continue;
		}
		NAME_TOKEN.lastIndex = index;
		const name = NAME_TOKEN.exec(text);
		if (name) {
			const length = getJoinedOperatorLength(name[0], text, index + name[0].length) || name[0].length;
			tokens.push({ type: "name", value: name[0].slice(0, length).toUpperCase() });
			index += length;
			continue;
		}
		if ("+-*/,[]()".includes(char)) {
			tokens.push({ type: "op", value: char });
			index++;
			continue;
		}
		return undefined;
	}
	return tokens;
}

function peekOperator(parser, operators) {
	const token = parser.tokens[parser.index];
	return token && token.type !== "number" && operators.has(token.value) ? token.value : undefined;
}

function parseAdditive(parser) {
	let left = parseMultiplicative(parser);
	for (let operator = peekOperator(parser, ADDITIVE_OPERATORS); operator && !parser.error; operator = peekOperator(parser, ADDITIVE_OPERATORS)) {
		parser.index++;
		left = applyBinaryOperator(parser, operator, left, parseMultiplicative(parser));
	}
	return left;
}

function parseMultiplicative(parser) {
	let left = parseUnary(parser);
	for (let operator = peekOperator(parser, MULTIPLICATIVE_OPERATORS); operator && !parser.error; operator = peekOperator(parser, MULTIPLICATIVE_OPERATORS)) {
		parser.index++;
		left = applyBinaryOperator(parser, operator, left, parseUnary(parser));
	}
	return left;
}

function parseUnary(parser) {
	let sign = 1;
	while (true) {
		const token = parser.tokens[parser.index];
		if (!token || token.type !== "op" || (token.value !== "-" && token.value !== "+")) break;
		parser.index++;
		if (token.value === "-") sign = -sign;
	}
	const value = parsePrimary(parser);
	return sign === -1 ? -value : value;
}

function parsePrimary(parser) {
	const token = parser.tokens[parser.index];
	if (!token) return failParse(parser, { code: "syntax" });
	if (token.type === "number") {
		parser.index++;
		return token.value;
	}
	if (token.type === "op" && CLOSING_BRACKETS[token.value]) {
		return parseGroup(parser)[0];
	}
	if (token.type === "name") {
		parser.index++;
		if (token.value === "NAN") {
			parser.readVacant = true;
			return NaN;
		}
		const functionName = FUNCTION_SHORT_NAMES[token.value] || token.value;
		const definition = MACRO_FUNCTIONS.get(functionName);
		if (!definition && !UNSUPPORTED_MACRO_FUNCTIONS.has(token.value)) {
			return failParse(parser, { code: "unknownName", name: token.value });
		}
		const args = parseGroup(parser, true);
		if (parser.error) return NaN;
		// FANUC's two-argument arctangent is written ATAN[a]/[b].
		if (functionName === "ATAN" && args.length === 1 && peekOperator(parser, new Set(["/"]))
			&& parser.tokens[parser.index + 1]?.value === "[") {
			parser.index++;
			args.push(parseGroup(parser)[0]);
			if (parser.error) return NaN;
		}
		if (!definition) return failParse(parser, { code: "unsupportedFunction", name: token.value });
		if (!definition.arity.includes(args.length)) return failParse(parser, { code: "syntax" });
		if (args.some(value => !Number.isFinite(value))) return NaN;
		const result = definition.apply(args, parser.signedAngles, parser.roundPlaces);
		if (result && typeof result === "object" && result.domainError) {
			return failParse(parser, { code: "domain", name: result.name, argument: result.argument });
		}
		return result;
	}
	return failParse(parser, { code: "syntax" });
}

// Reads [expr] or (expr); a function call may pass comma-separated values.
function parseGroup(parser, allowList = false) {
	if (parser.depth >= 64) return [failParse(parser, { code: "syntax" })];
	const open = parser.tokens[parser.index];
	if (!open || open.type !== "op" || !CLOSING_BRACKETS[open.value]) return [failParse(parser, { code: "syntax" })];
	parser.index++;
	parser.depth++;
	const values = [parseAdditive(parser)];
	while (allowList && !parser.error && parser.tokens[parser.index]?.value === ",") {
		parser.index++;
		values.push(parseAdditive(parser));
	}
	parser.depth--;
	const close = parser.tokens[parser.index];
	if (parser.error) return values;
	if (!close || close.value !== CLOSING_BRACKETS[open.value]) return [failParse(parser, { code: "syntax" })];
	parser.index++;
	return values;
}

function applyBinaryOperator(parser, operator, left, right) {
	if (parser.error || !Number.isFinite(left) || !Number.isFinite(right)) return NaN;
	switch (operator) {
		case "+": return left + right;
		case "-": return left - right;
		case "*": return left * right;
		case "/": return right === 0 ? failParse(parser, { code: "divideByZero" }) : left / right;
		case "MOD": {
			// FANUC rounds both to whole numbers first. The result has the first one's sign.
			const divisor = roundAwayFromZero(right);
			return divisor === 0 ? failParse(parser, { code: "divideByZero" }) : roundAwayFromZero(left) % divisor;
		}
		default: {
			const a = Math.round(left), b = Math.round(right);
			if (Math.abs(a - left) > 1e-9 || Math.abs(b - right) > 1e-9) return failParse(parser, { code: "nonInteger" });
			return operator === "AND" ? a & b : operator === "OR" ? a | b : a ^ b;
		}
	}
}

function roundAwayFromZero(value) {
	return Math.sign(value) * Math.round(Math.abs(value));
}

function failParse(parser, error) {
	if (!parser.error) parser.error = error;
	return NaN;
}

function domainError(name, argument) {
	return { domainError: true, name, argument };
}

function clampUnit(value) {
	return Math.max(-1, Math.min(1, value));
}

// FANUC's default ranges have no negative angles: -30 is 330.
function unsignAngle(degrees, signed) {
	return signed || degrees >= 0 ? degrees : degrees + 360;
}

function toRadians(degrees) {
	return degrees * Math.PI / 180;
}

function toDegrees(radians) {
	return radians * 180 / Math.PI;
}

function getMacroValue(macro, macroValues, macroAliases) {
	const normalizedMacro = normalizeMacro(macro);
	// #0 is always vacant; FANUC arithmetic reads a vacant value as zero.
	if (normalizedMacro === "#0") return 0;
	// A name's value is its number's: the number can be written without the name.
	const value = macroValues.get(resolveMacroAlias(normalizedMacro, macroAliases));

	if (value === null) return 0;
	return Number.isFinite(value) ? value : NaN;
}

// A null value is an empty (vacant) macro: one the program emptied, or an
// argument a macro call left out. It reads as zero. A macro with no entry is
// unknown instead.
function setMacroValue(macroValues, macro, value, macroAliases) {
	const normalizedMacro = String(macro).startsWith("#[")
		? resolveMacroReference(macro, macroValues, macroAliases) : normalizeMacro(macro);
	if (!normalizedMacro) return;
	const resolvedMacro = resolveMacroAlias(normalizedMacro, macroAliases);

	if (value === null || Number.isFinite(value)) {
		macroValues.set(resolvedMacro, value);
		return;
	}

	macroValues.delete(resolvedMacro);
}

// Whether the text is one macro, with or without brackets, that is empty.
// Arithmetic on an empty macro gives a number, so #1+0 isn't empty.
function isVacantMacro(text, macroValues, macroAliases = new Map()) {
	let trimmed = String(text).trim();
	while (trimmed.startsWith("[") && trimmed.endsWith("]")) trimmed = trimmed.slice(1, -1).trim();
	if (trimmed[0] !== "#") return false;
	const macro = resolveMacroReference(trimmed, macroValues, macroAliases);
	if (macro === "#0") return !macroValues.has("#0");
	return macro !== undefined && macroValues.get(macro) === null;
}

// On a machine whose empty macros count as zero, #0 has the value 0 and no macro
// is ever empty. Call this on the values a pass starts with.
function applyEmptyMacroRule(macroValues, emptyMacros) {
	if (emptyMacros === "zero") macroValues.set("#0", 0);
	return macroValues;
}

// What ROUND keeps in each word, for the machine's `roundInWords`, the program's units
// and whether it's a lathe (where H is a C angle); undefined for a whole number.
function getWordRounding(roundInWords, units, isLathe) {
	return roundInWords === "wholeNumber" ? undefined : WORD_ROUNDING[units === "inch" ? "inch" : "mm"][isLathe ? "lathe" : "mill"];
}

// Whether a pass's macro values hold a machine rule under this name, not a macro.
function isMachineMacroRule(name) {
	return name === SIGNED_ANGLES_KEY || name === WORD_ROUNDING_KEY;
}

// The machine's macro rules: empty macros (above), signed angles and ROUND. Call this,
// with the machine's motion options, on the values a pass starts with, and on
// values rebuilt from a snapshot.
function applyMachineMacroRules(macroValues, options = {}) {
	applyEmptyMacroRule(macroValues, options && options.emptyMacros);
	if (options && options.signedAngles === true) macroValues.set(SIGNED_ANGLES_KEY, true);
	if (options && options.wordRounding) macroValues.set(WORD_ROUNDING_KEY, options.wordRounding);
	return macroValues;
}

// What an empty macro holds: null, or 0 where empty counts as zero.
function getEmptyMacroValue(macroValues) {
	return macroValues.has("#0") ? 0 : null;
}

// The value an assignment gives: null when it empties the macro.
function evaluateAssignedValue(expression, macroValues, macroAliases) {
	return isVacantMacro(expression, macroValues, macroAliases) ? null : evaluateNumericExpression(expression, macroValues, macroAliases);
}

const LOCAL_MACRO_COUNT = 33;
const LOCAL_MACRO = /^#(?:[1-9]|[12]\d|3[0-3])$/;

function isLocalMacro(macro) {
	return LOCAL_MACRO.test(macro);
}

// System variables: the program's own modes and position (#4001-#4999 and
// #5001-#5199), and the work offsets, which a program can also write.
const SYSTEM_MACRO = /^#(?:4\d{3}|5[01]\d{2}|5(?:2[02468]|3[02])[1-8])$/;
const SYSTEM_NUMBER = /(?<![\d.])(?:4\d{3}|5[0-3]\d{2})(?![\d])/;
const OFFSET_MACRO = /^#5(?:2[02468]|3[02])[1-8]$/;

function isSystemMacro(macro) {
	return SYSTEM_MACRO.test(macro) && macro !== "#4000" && macro !== "#5000";
}

// The work offset a macro holds: { frame, axis }, with the control's axis number.
// Frame 0 is the external offset (#5201 up), 1-6 are G54 (#5221 up) to G59.
function getOffsetMacro(macro) {
	if (!OFFSET_MACRO.test(macro)) return undefined;
	const index = Number(macro.slice(1)) - 5201;
	return { frame: Math.floor(index / 20), axis: index % 20 + 1 };
}

// Cheap test for code that may read one. #[...] can compute any number.
function mayReadSystemMacros(codeLine, macroAliases) {
	if (!codeLine.includes("#")) return false;
	return codeLine.includes("#[") || namesSystemMacro(codeLine, macroAliases);
}

// The same for a whole program: whether any line has such a number at all.
function namesSystemMacro(codeLine, macroAliases) {
	return codeLine.includes("#") && (SYSTEM_NUMBER.test(codeLine) || hasSystemAlias(macroAliases));
}

const systemAliases = new WeakMap();

function hasSystemAlias(macroAliases) {
	if (!macroAliases || !macroAliases.size) return false;
	if (!systemAliases.has(macroAliases)) systemAliases.set(macroAliases, [...macroAliases.values()].some(isSystemMacro));
	return systemAliases.get(macroAliases);
}

// #1-#33, which each macro call (G65) has its own set of.
function getLocalMacros(macroValues) {
	return new Map([...macroValues].filter(([macro]) => isLocalMacro(macro)));
}

// Changes to another set of local macros. `empty` makes the others empty, as they
// are in a called macro program, instead of unknown.
function replaceLocalMacros(macroValues, locals, empty, macroAliases) {
	for (const macro of [...macroValues.keys()]) if (isLocalMacro(resolveMacroAlias(macro, macroAliases))) macroValues.delete(macro);
	if (empty) for (let number = 1; number <= LOCAL_MACRO_COUNT; number++) macroValues.set(`#${number}`, getEmptyMacroValue(macroValues));
	for (const [macro, value] of locals) setMacroValue(macroValues, macro, value, macroAliases);
}

function resolveMacroAlias(macro, macroAliases) {
	const normalizedMacro = normalizeMacro(macro);

	return macroAliases.get(normalizedMacro) || normalizedMacro;
}

function normalizeMacro(macro) {
	return String(macro).toUpperCase();
}

function makeMacroRegex(macro, options = {}) {
	const flags = options.caseSensitive ? "g" : "gi";

	return new RegExp(`${escapeRegex(macro)}(?![A-Za-z0-9_])`, flags);
}

function compareMacroNames(left, right) {
	return Number(left.slice(1)) - Number(right.slice(1));
}

function escapeRegex(text) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Macro lists such as "1-33, 100, 1001-", as [{ start, end }]. A part that isn't a
// macro number or a range is skipped, or an error with `strict`.
function parseMacroRanges(value, { strict = false } = {}) {
	if (value === undefined || value === null) return [];
	if (typeof value !== "string") {
		if (strict) throw new Error(metaText("A macro list must be text, such as 1-33, 100-199, 1001-."));
		return [];
	}
	return value.split(",").map(part => part.trim()).filter(Boolean).map(part => {
		const range = parseMacroRange(part);
		if (!range && strict) throw new Error(metaText("\"{0}\" isn't a macro number or a range. List macros as 1-33, 100-199, 1001-.", part.slice(0, 40)));
		return range;
	}).filter(Boolean);
}

function parseMacroRange(part) {
	const match = /^(?:#?\s*(\d+))?\s*(?:(-)\s*(?:#?\s*(\d+))?)?$/.exec(part);
	if (!match || (match[1] === undefined && match[3] === undefined)) return undefined;
	const start = match[1] === undefined ? 0 : Number(match[1]);
	const end = match[3] !== undefined ? Number(match[3]) : match[2] ? Infinity : start;
	return start <= end ? { start, end } : { start: end, end: start };
}

function formatMacroRanges(ranges) {
	return ranges.map(({ start, end }) => start === end ? `${start}` : `${start}-${end === Infinity ? "" : end}`).join(", ");
}

// Whether a numbered macro is in the list; undefined for a name without a number.
function isMacroInRanges(macro, ranges) {
	const match = /^#(\d+)$/.exec(macro);
	return match ? ranges.some(range => Number(match[1]) >= range.start && Number(match[1]) <= range.end) : undefined;
}

module.exports = {
	getJoinedOperatorLength,
	isVacantMacro,
	parseMacroRanges,
	formatMacroRanges,
	isMacroInRanges,
	applyEmptyMacroRule,
	applyMachineMacroRules,
	isMachineMacroRule,
	getWordRounding,
	getEmptyMacroValue,
	evaluateAssignedValue,
	isSystemMacro,
	getOffsetMacro,
	getMacroSources,
	mayReadSystemMacros,
	namesSystemMacro,
	isLocalMacro,
	getLocalMacros,
	replaceLocalMacros,
	memoizeByText,
	getDirectMacroReads,
	MACRO_REGEX,
	readMacroToken,
	readNumericValueToken,
	resolveMacroReference,
	getExpressionMacroReferences,
	buildAliasEntries,
	findNamingComments,
	setSemicolonCommentReader,
	buildMacroAliasMap,
	buildInitialMacroDefaults,
	evaluateNumericExpression,
	evaluateWordValue,
	explainNumericExpression,
	describeNumericExpressionError,
	forEachMacroRead,
	readBracketToken,
	findMacroAssignments,
	makeMacroRegex,
	normalizeMacro,
	resolveMacroAlias,
	setMacroValue
};
