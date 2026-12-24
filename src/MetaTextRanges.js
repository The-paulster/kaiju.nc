// Role: provide shared protected-text range helpers for comments and angle
// brackets. Keep feature-specific parsing decisions in the owning KAIJU modules.
function getCommentRanges(line) {
	line = String(line || "");
	const ranges = [];
	let start = -1;

	for (let i = 0; i < line.length; i++) {
		if (line[i] === "(" && start === -1) {
			start = i;
		} else if (line[i] === ")" && start !== -1) {
			ranges.push({ start, end: i });
			start = -1;
		}
	}

	return ranges;
}

// Not from a "<" in one comment to a ">" in another. A "(" inside <...> is text.
function getAngleBracketRanges(line) {
	line = String(line || "");
	const ranges = [];
	if (!line.includes("<")) return ranges;
	let start = -1;

	for (let i = 0; i < line.length; i++) {
		if (line[i] === "(" && start === -1 && line.includes(")", i)) {
			i = line.indexOf(")", i);
		} else if (line[i] === "<" && start === -1) {
			start = i;
		} else if (line[i] === ">" && start !== -1) {
			ranges.push({ start, end: i });
			start = -1;
		}
	}

	return ranges;
}

function isInsideRange(index, ranges) {
	return ranges.some(range => index >= range.start && index <= range.end);
}

function maskProtectedRanges(line) {
	const text = String(line || "");
	// Most program lines have no comment or angle-bracket text to mask.
	if (text.indexOf("(") === -1 && text.indexOf("<") === -1) return text;
	const characters = text.split("");

	for (const range of [...getCommentRanges(text), ...getAngleBracketRanges(text)]) {
		for (let index = range.start; index <= range.end; index++) {
			characters[index] = " ";
		}
	}

	return characters.join("");
}

// The value a comment ends in, as (TOUCH {5.}) or (TOUCH [@5.]), from the last
// comment that has one: { text, start, end, commentEnd }, or undefined.
function findCommentValue(line) {
	const text = String(line || "");
	if (text.indexOf("{") === -1 && text.indexOf("[@") === -1) return undefined;
	for (const range of getCommentRanges(text).reverse()) {
		const match = /(?:(\{)([^{}]*)\}|(\[@)(.*)\])\s*$/.exec(text.slice(range.start + 1, range.end));
		if (!match) continue;
		const value = match[2] ?? match[4];
		const start = range.start + 1 + match.index + (match[1] || match[3]).length;
		return { text: value, start, end: start + value.length, commentEnd: range.end };
	}
	return undefined;
}

// The index of the first ";" outside comments and angle-bracket text, or -1.
function findBlockSemicolon(line) {
	const masked = maskProtectedRanges(line);
	return masked.indexOf(";");
}

// On controls where ";" starts a comment (LinuxCNC, Mach), everything after it
// is masked like a parenthesis comment. Offsets are preserved.
function maskSemicolonComment(line) {
	const text = String(line || "");
	const index = findBlockSemicolon(text);
	return index === -1 ? text : text.slice(0, index) + " ".repeat(text.length - index);
}

// With the block delete switch on, a block starting with "/" (or "/1" to "/9",
// optionally after its N label) is ignored up to its end. The text is masked so
// offsets are preserved; an N label before the slash stays. Pass text whose
// comments are already masked.
function maskDeletedBlock(codeLine) {
	const text = String(codeLine || "");
	const match = text.match(/^(\s*(?:N\d+\s*)?)\/[1-9]?(?!\d)[^;]*/i);
	return match ? match[1] + " ".repeat(match[0].length - match[1].length) + text.slice(match[0].length) : text;
}

module.exports = {
	findCommentValue,
	maskDeletedBlock,
	findBlockSemicolon,
	maskSemicolonComment,
	getCommentRanges,
	getAngleBracketRanges,
	isInsideRange,
	maskProtectedRanges
};
