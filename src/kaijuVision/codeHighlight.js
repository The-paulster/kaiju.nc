const grammar = require("../../syntaxes/gcode.tmLanguage.json");
const { getSyntaxColors, makeReadable } = require("../MetaPalette");

function getCodeHighlightCss(customizations) {
	const light = ":is(.vscode-light, .vscode-high-contrast-light)";
	return [...getSyntaxColors(customizations)].map(([scopes, color]) => {
		if (!/^[\w.-]+(?:\s+[\w.-]+)*$/.test(scopes)) return "";
		const selector = scopes.split(/\s+/).map(scope => `[data-gcode-scope="${scope}"]`).join(" ");
		return `${selector} { color: ${makeReadable(color, "#1e1e1e")}; }
		${light} ${selector} { color: ${makeReadable(color, "#ffffff")}; }
		.playback-context-line.current ${selector} { color: ${makeReadable(color, "#04395e")}; }
		${light} .playback-context-line.current ${selector} { color: ${makeReadable(color, "#0060c0")}; }`;
	}).join("\n\t\t");
}

// Runs in the webview. Vision renders isolated lines using the match and
// begin/end rules of its shipped grammar, including their protected regions.
function createCodeHighlighter(grammar, escapeHtml) {
	const compiled = new Map();
	function getRules(patterns) {
		if (!compiled.has(patterns)) compiled.set(patterns, compileRules(patterns));
		return compiled.get(patterns);
	}
	function compileRules(patterns) {
		return (patterns || []).flatMap(pattern => {
			if (pattern.include === "$base") return getRules(grammar.patterns);
			if (pattern.include) return compileRules([grammar.repository[pattern.include.slice(1)]]);
			if (!pattern.match && !pattern.begin) return getRules(pattern.patterns);
			return {
				scope: pattern.name,
				search: new RegExp(pattern.match || pattern.begin, "g"),
				end: pattern.end && new RegExp(pattern.end, "g"),
				beginScope: pattern.beginCaptures?.[0]?.name,
				patterns: pattern.patterns
			};
		});
	}

	const openSpan = scope => scope ? `<span data-gcode-scope="${escapeHtml(scope)}">` : "";
	const closeSpan = scope => scope ? "</span>" : "";
	const paint = (text, scope) => openSpan(scope) + escapeHtml(text) + closeSpan(scope);
	const cache = new Map();
	return line => {
		if (cache.has(line)) return cache.get(line);
		const stack = [];
		let html = "";
		let offset = 0;
		while (offset < line.length) {
			const region = stack.at(-1);
			const rules = region ? getRules(region.patterns) : getRules(grammar.patterns);
			if (region) region.end.lastIndex = offset;
			let next = region?.end.exec(line);
			let rule;
			for (const candidate of rules) {
				if (next?.index === offset) break;
				candidate.search.lastIndex = offset;
				const match = candidate.search.exec(line);
				if (!match || (next && match.index >= next.index)) continue;
				next = match;
				rule = candidate;
			}
			if (!next) break;
			html += escapeHtml(line.slice(offset, next.index));
			offset = next.index + next[0].length;
			if (!rule) {
				html += escapeHtml(next[0]) + closeSpan(stack.pop().scope);
			} else if (rule.end) {
				html += openSpan(rule.scope) + paint(next[0], rule.beginScope);
				stack.push(rule);
			} else {
				html += paint(next[0], rule.scope);
			}
		}
		html += escapeHtml(line.slice(offset));
		while (stack.length) html += closeSpan(stack.pop().scope);
		if (cache.size >= 256) cache.clear();
		cache.set(line, html);
		return html;
	};
}

module.exports = { createCodeHighlighter, getCodeHighlightCss, grammar };
