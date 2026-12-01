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

function getAngleBracketRanges(line) {
	line = String(line || "");
	const ranges = [];
	let start = -1;

	for (let i = 0; i < line.length; i++) {
		if (line[i] === "<" && start === -1) {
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

module.exports = {
	findBlockSemicolon,
	maskSemicolonComment,
	getCommentRanges,
	getAngleBracketRanges,
	isInsideRange,
	maskProtectedRanges
};
