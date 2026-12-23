// Role: rewrite some words of a program line and leave the rest of it as it is: its N
// number, feed, comments, other codes and the words of other axes.

// words: the line's parsed words. letters: the addresses to write again. codes: the
// motion codes among them. code: written in place of the line's own motion code;
// addCode: written when the line has none. modes: G-codes to go before it. dropCodes:
// other G-codes to leave out.
function replaceWords(text, words, { letters, codes, code, addCode, newWords, modes = [], dropCodes = [] }) {
	const isMotion = word => word.letter === "G" && codes.includes(word.value);
	const isDropped = word => word.letter === "G" && dropCodes.includes(word.value);
	const motion = words.find(isMotion);
	// Modes come before the line's own motion code, so it is written again with them.
	const own = code || (modes.length || words.some(isDropped)) && motion && text.slice(motion.start, motion.end);
	const removed = words.filter(word => letters.includes(word.letter) || own && isMotion(word) || isDropped(word));
	const written = [...modes, own || !motion && addCode, ...newWords].filter(Boolean);
	const touching = words.slice(1).filter((word, index) => word.start === words[index].end).length;
	const compact = words.length > 1 && touching * 2 > words.length - 1;
	const joined = written.join(compact ? "" : " ");
	if (!removed.length) {
		const last = words[words.length - 1];
		const at = last ? last.end : text.length;
		return `${text.slice(0, at)}${at && !compact ? " " : ""}${joined}${text.slice(at)}`;
	}
	let result = "";
	let position = 0;
	for (const word of removed) {
		const kept = text.slice(position, word.start);
		result += word === removed[0] ? kept + joined : kept.replace(/\s+$/, "");
		position = word.end;
	}
	return result + text.slice(position);
}

module.exports = { replaceWords };
