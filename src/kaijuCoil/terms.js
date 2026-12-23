// Role: numbers and macro expressions as Coil writes them. Whatever was typed goes
// out as typed; sums and products of it stay short. Macro values come from the caller.

// A term is a plain number { value }, or a macro expression { base, level, factor, plus,
// value }: base * factor + plus, with the numbers kept apart so that halves of halves
// read /4 and numbers add up. Levels of `base`: 2 an atom such as #501 or [..], 1 a
// product, 0 a sum.
const MACRO_ATOM = "#(?:\\d+|[A-Za-z_]\\w*)";
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;
const NEGATIVE_ATOM = new RegExp(`^-(${MACRO_ATOM}|\\[.*\\])$`);
const ATOM = new RegExp(`^${MACRO_ATOM}$`);
const FUNCTIONS = { COS: Math.cos, SIN: Math.sin, TAN: Math.tan };

const num = value => ({ value });
const isNum = term => term.base === undefined;

// `value` is the base's own value.
function symbol(base, value, level = 2, factor = 1) {
	return { base, level, factor, plus: 0, value: value * factor };
}

// `evaluate` gives a typed text's present value.
function typed(text, evaluate) {
	const trimmed = String(text).trim();
	if (NUMBER.test(trimmed)) return num(Number(trimmed));
	const negative = NEGATIVE_ATOM.exec(trimmed);
	if (negative && (ATOM.test(negative[1]) || isOneBracket(negative[1]))) return symbol(negative[1], evaluate(negative[1]), 2, -1);
	const isAtom = ATOM.test(trimmed) || isOneBracket(trimmed);
	return symbol(isAtom ? trimmed : `[${trimmed}]`, evaluate(trimmed), 2);
}

// "[#1]/[#2]" starts and ends with brackets but isn't one atom.
function isOneBracket(text) {
	if (!text.startsWith("[") || !text.endsWith("]")) return false;
	let depth = 0;
	for (let index = 0; index < text.length; index++) {
		if (text[index] === "[") depth++;
		else if (text[index] === "]" && --depth === 0 && index < text.length - 1) return false;
	}
	return depth === 0;
}

function formatNumber(value, places = 3) {
	if (!Number.isFinite(value)) return "?";
	const text = value.toFixed(places).replace(/(\.\d*?)0+$/, "$1");
	return text === "-0." ? "0." : text;
}

// Feeds go from F2000. down to F0.0005 per revolution, so small ones keep three digits.
const MOST_FEED_PLACES = 6;
const formatFeed = (value, places) => formatNumber(value, Math.min(MOST_FEED_PLACES, Math.max(places, 2 - Math.floor(Math.log10(Math.abs(value))))));
const formatTypedFeed = value => formatNumber(value, MOST_FEED_PLACES);

// Factors keep more digits than positions: they get multiplied.
function precise(value) {
	const text = String(Math.round(value * 1e6) / 1e6);
	return text.includes(".") ? text : `${text}.`;
}

const showBase = (term, level) => term.level < level ? `[${term.base}]` : term.base;

// base * factor without its sign: [text, level].
function showSize(term) {
	if (isNum(term)) return [precise(Math.abs(term.value)), 2];
	const size = Math.abs(term.factor);
	if (Math.abs(size - 1) < 1e-12) return [term.base, term.level];
	const base = showBase(term, 1);
	for (let bottom = 1; bottom <= 400; bottom++) {
		const top = Math.round(size * bottom);
		if (top < 1 || Math.abs(size * bottom - top) > 1e-9) continue;
		return [base + (top === 1 ? "" : `*${top}.`) + (bottom === 1 ? "" : `/${bottom}.`), 1];
	}
	return [`${base}*${precise(size)}`, 1];
}

const isNegative = term => isNum(term) ? term.value < 0 : term.factor < 0;
const hasPlus = term => !isNum(term) && Math.abs(term.plus) > 5e-10;
const sizeOf = term => (term.value - term.plus) / term.factor;

// The whole term: [text, level], a sum as "10.+#1/2.".
function showAll(term) {
	const [text, level] = showSize(term);
	const minus = isNegative(term);
	if (!hasPlus(term)) return minus ? [`-${level < 1 ? `[${text}]` : text}`, 0] : [text, level];
	return [`${term.plus < 0 ? "-" : ""}${precise(Math.abs(term.plus))}${minus ? "-" : "+"}${minus && level < 1 ? `[${text}]` : text}`, 0];
}

function show(term, level = 0) {
	const [text, own] = showAll(term);
	return own < level ? `[${text}]` : text;
}

// A sum as one thing to multiply or divide.
const asFactor = term => hasPlus(term) ? symbol(showAll(term)[0], term.value, 0) : term;

function scale(term, by) {
	if (isNum(term)) return num(term.value * by);
	return Math.abs(term.factor * by) < 1e-12 ? num(term.plus * by) : { ...term, factor: term.factor * by, plus: term.plus * by, value: term.value * by };
}

function add(a, b) {
	if (isNum(a) && isNum(b)) return num(a.value + b.value);
	if (isNum(b)) return { ...a, plus: a.plus + b.value, value: a.value + b.value };
	if (isNum(a)) return add(b, a);
	const plus = a.plus + b.plus;
	if (a.base === b.base) return Math.abs(a.factor + b.factor) < 1e-12 ? num(plus) : { ...a, factor: a.factor + b.factor, plus, value: a.value + b.value };
	const [first, second] = [a, b].map(term => ({ ...term, plus: 0, value: term.value - term.plus }));
	const minus = isNegative(second);
	const base = `${show(first)}${minus ? "-" : "+"}${show(minus ? scale(second, -1) : second, minus ? 1 : 0)}`;
	return { ...symbol(base, first.value + second.value, 0), plus, value: a.value + b.value };
}

const subtract = (a, b) => add(a, scale(b, -1));

function multiply(a, b) {
	if (isNum(b)) return scale(a, b.value);
	if (isNum(a)) return scale(b, a.value);
	const [x, y] = [asFactor(a), asFactor(b)];
	return symbol(`${showBase(x, 1)}*${showBase(y, 1)}`, sizeOf(x) * sizeOf(y), 1, x.factor * y.factor);
}

function divide(a, b) {
	if (isNum(b)) return scale(a, 1 / b.value);
	const y = asFactor(b);
	if (isNum(a)) {
		const top = a.value / y.factor;
		return symbol(`${precise(Math.abs(top))}/${showBase(y, 2)}`, Math.abs(top) / sizeOf(y), 1, Math.sign(top) || 1);
	}
	const x = asFactor(a);
	return symbol(`${showBase(x, 1)}/${showBase(y, 2)}`, sizeOf(x) / sizeOf(y), 1, x.factor / y.factor);
}

// COS, SIN or TAN, in degrees as on the control.
function call(name, term) {
	const value = FUNCTIONS[name](term.value * Math.PI / 180);
	return isNum(term) ? num(Math.abs(value) < 1e-12 ? 0 : value) : symbol(`${name}[${show(term)}]`, value);
}

// The feed's word: as typed, or a worked-out one with at least `places`.
const feedWord = (term, places) => isNum(term) ? `F${places === undefined ? formatTypedFeed(term.value) : formatFeed(term.value, places)}` : word("F", term);

// A word such as X-12.5 or X[#501/2.].
function word(letter, term, places) {
	if (isNum(term)) return letter + formatNumber(term.value, places);
	if (hasPlus(term)) return `${letter}[${showAll({ ...term, plus: Math.round(term.plus * 1e6) / 1e6 })[0]}]`;
	const [text, level] = showSize(term);
	return `${letter}${isNegative(term) ? "-" : ""}${level === 2 ? text : `[${text}]`}`;
}

module.exports = { num, isNum, symbol, typed, formatNumber, formatFeed, formatTypedFeed, precise, show, scale, add, subtract, multiply, divide, call, word, feedWord };
