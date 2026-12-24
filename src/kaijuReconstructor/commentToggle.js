// Role: comment code lines out and back in, for the Toggle Comment command. A comment
// ends at the first ")" and on its own line, so every line gets its own pair and the
// comments it already has move behind it.
const { findBlockSemicolon, getCommentRanges, maskProtectedRanges } = require("../MetaTextRanges");

// Starts a line commented out here. The mark keeps notes, and code that was already
// commented out, from becoming live when the lines around them are restored.
const MARK = "(/ ";
const MARKED_LINE = /^(\s*)(;?\s*)\(\/ ([^)]*)\)/;
// A comment written by hand that holds only words: (G1 X5. F100.)
const CODE_COMMENT = /^(\s*)(;?\s*)\((\/?\d?\s*(?:[A-Z]\s*[-+]?(?:\d+\.?\d*|\.\d+|#\d+|\[[^()[\]]*\])\s*)+)\)/i;

// With any live code in the lines, comments it all out; otherwise restores what is
// commented out. Notes and blank lines stay as they are.
function toggleLineComments(lines, { semicolonMode } = {}) {
	const isLive = line => {
		const code = maskProtectedRanges(line);
		const semicolon = semicolonMode === "comment" ? findBlockSemicolon(line) : -1;
		return /[^\s;%]/.test(semicolon === -1 ? code : code.slice(0, semicolon));
	};
	if (lines.some(isLive)) {
		return lines.map(line => isLive(line) ? commentOut(line, semicolonMode) : line.replace(MARKED_LINE, `$1$2${MARK}/ $3)`));
	}
	const pattern = lines.some(line => MARKED_LINE.test(line)) ? MARKED_LINE : CODE_COMMENT;
	return lines.map(line => line.replace(pattern, (match, indent, semicolon, code) => code.startsWith("/ ")
		? `${indent}${semicolon}${MARK}${code.slice(2)})`
		: `${indent}${code}${semicolon.trim()}`));
}

function commentOut(line, semicolonMode) {
	const semicolon = semicolonMode === "comment" ? findBlockSemicolon(line) : -1;
	const body = semicolon === -1 ? line : line.slice(0, semicolon);
	const code = [];
	const comments = [];
	let cursor = 0;
	for (const range of getCommentRanges(body)) {
		code.push(body.slice(cursor, range.start).trim());
		comments.push(body.slice(range.start, range.end + 1));
		cursor = range.end + 1;
	}
	code.push(body.slice(cursor).trim());

	// A stray ")" would end the comment early, and "/ " would read as the mark.
	const text = code.filter(Boolean).join(" ").replace(/\)/g, "").replace(/^\/\s+/, "/");
	const [, words, endOfBlock] = text.match(/^(.*?)\s*(;?)$/);
	const tail = semicolon === -1 ? [] : [line.slice(semicolon)];
	return line.match(/^\s*/)[0] + [`${MARK}${words})${endOfBlock}`, ...comments, ...tail].join(" ");
}

module.exports = {
	toggleLineComments
};
