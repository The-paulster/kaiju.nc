// Role: the look of every KAIJU Sense tooltip: header, blocks, rows, badges and
// colours. It only presents what the sibling modules hand it. Keep analysis in
// Meta and wording in the tooltip's own module.
//
// VS Code keeps only a little HTML in a hover. On a <span> the style must be
// exactly `color:…;background-color:…;display:inline-block;border-radius:…;`, less
// any part but in that order, or it is dropped; tables have no CSS, so cells are
// spaced with &nbsp;.
const vscode = require("vscode");
const packageJson = require("../../package.json");
const { HUNTER_COMMAND, SELECT_COMMAND } = require("./occurrence");

const CODEX_COMMAND = "kaijuNC.codex";

// Each tooltip colour is an editor syntax colour, so X looks the same in both.
const SYNTAX_SCOPES = Object.freeze({
	rapid: "keyword.motion.rapid.gcode",
	cut: "keyword.motion.cut.gcode",
	gcode: "keyword.control.gcode",
	mcode: "keyword.control.mcode.gcode",
	logic: "keyword.control.logic.gcode",
	macro: "variable.parameter.gcode",
	label: "entity.block.number.gcode",
	x: "support.axis.x.gcode",
	y: "support.axis.y.gcode",
	z: "support.axis.z.gcode",
	c: "support.axis.c.gcode",
	feed: "support.feed.f.gcode",
	spindle: "support.code.s.gcode",
	radius: "support.radius.r.gcode"
});

const THEME_COLORS = Object.freeze({
	dim: "var(--vscode-descriptionForeground)",
	disabled: "var(--vscode-disabledForeground)",
	warning: "var(--vscode-editorWarning-foreground)",
	info: "var(--vscode-editorInfo-foreground)",
	increased: "var(--vscode-charts-green)",
	decreased: "var(--vscode-charts-red)"
});

const DARK_HOVER_BACKGROUND = "#202020";
const LIGHT_HOVER_BACKGROUND = "#f8f8f8";
const MINIMUM_CONTRAST = 4.5;
const CHIP_BACKGROUND_ALPHA = "2b";
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

// The colours for a card, read once so many cards can share them.
function getHoverStyle(colored) {
	const background = isLightTheme() ? LIGHT_HOVER_BACKGROUND : DARK_HOVER_BACKGROUND;
	const colors = colored ? getSyntaxColors(background) : {};
	return {
		getColor: key => HEX_COLOR.test(key)
			? colored ? makeReadable(key, background) : undefined
			: colors[key]
	};
}

// Each method adds one block, top to bottom. VS Code caps a hover near 250 px
// high, so what must be seen goes first. A colour is a name from the lists above
// or #rrggbb.
function createHoverCard({ getColor }) {
	const blocks = [];
	const commands = new Set();

	const paint = (html, key) => {
		const color = THEME_COLORS[key] || getColor(key);
		return color ? `<span style="color:${color};">${html}</span>` : html;
	};
	const badge = (text, key) => {
		const color = getColor(key);
		const style = color
			? `color:${getTextColorOn(color)};background-color:${color};border-radius:4px;`
			: "background-color:var(--vscode-badge-background);border-radius:4px;";
		const label = color ? escapeHtml(text) : `<span style="color:var(--vscode-badge-foreground);">${escapeHtml(text)}</span>`;
		return `<span style="${style}">&nbsp;<b>${label}</b>&nbsp;</span>`;
	};
	const chip = (text, key) => {
		const color = THEME_COLORS[key] || getColor(key);
		const background = HEX_COLOR.test(color)
			? `${color}${CHIP_BACKGROUND_ALPHA}`
			: "var(--vscode-textCodeBlock-background)";
		return `<span style="${color ? `color:${color};` : ""}background-color:${background};border-radius:3px;">&nbsp;${escapeHtml(text)}&nbsp;</span>`;
	};
	// Centred in `width` digits: a digit is as wide as two of the text's own spaces.
	const number = (text, key, width = 0) => {
		const space = "&nbsp;".repeat(Math.max(0, width - text.length));
		return `${space}${paint(`<samp>${escapeHtml(text)}</samp>`, key)}${space}`;
	};
	// VS Code decodes the arguments twice, so a "%" (as in a file name) is escaped.
	const link = (html, command, argument, title) => {
		commands.add(command);
		const query = encodeURIComponent(JSON.stringify([argument]).replace(/%/g, "\\u0025"));
		return `<a href="command:${command}?${query}" title="${escapeHtml(title)}">${html}</a>`;
	};

	const softBox = (html, display = "") => `<span style="background-color:var(--vscode-toolbar-hoverBackground);${display}border-radius:4px;">${html}</span>`;
	// Lines in one soft box.
	const box = lines => softBox(lines.map(html => `&nbsp;${html}&nbsp;`).join("<br>"), "display:inline-block;");
	// In the numbers' font, so that it's centred on a number beside it. That font's
	// spaces are all a digit wide, hence the small ones.
	const button = html => {
		const space = `${"<small>".repeat(3)}&nbsp;${"</small>".repeat(3)}`;
		return `<samp>${softBox(`${space}${html}${space}`)}</samp>`;
	};

	// The same width at every occurrence, so the arrows stay under the mouse.
	const renderStepper = ({ place, occurrence, count }) => {
		const arrow = (name, index, title) => index >= 0 && index < count
			? card.occurrenceLink(button(card.icon(name)), place, index, title)
			: button(card.icon(name, "disabled"));
		const position = number(`${occurrence + 1}/${count}`, undefined, `${count}/${count}`.length);
		const description = vscode.l10n.t("Occurrence {0} of {1}. Open in Macro Hunter", occurrence + 1, count);
		return [
			arrow("chevron-left", occurrence - 1, vscode.l10n.t("Previous occurrence")),
			link(position, HUNTER_COMMAND, place, description),
			arrow("chevron-right", occurrence + 1, vscode.l10n.t("Next occurrence"))
		].join("&nbsp;");
	};

	const card = {
		paint,
		badge,
		chip,
		number,
		box,
		dim: html => paint(html, "dim"),
		icon: (name, key) => paint(`<span class="codicon codicon-${name}"></span>`, key),
		label: (icon, text) => `${card.icon(icon, "dim")}&nbsp;&nbsp;${card.dim(escapeHtml(text))}&nbsp;&nbsp;`,

		// Chooses occurrence `index` of the place { uri, version, line, character }.
		// Without a character the tooltip refreshes by itself.
		occurrenceLink: (html, place, index, title) => link(html, SELECT_COMMAND, { ...place, occurrence: index }, title),

		// What card.dim puts before and after its text, for a sentence whose word order changes
		// with the language.
		dimParts: () => card.dim("{0}").split("{0}"),
		codexLink: (html, topic) => link(html, CODEX_COMMAND, topic, vscode.l10n.t("Open the Codex page")),

		// A badge, then what it is, how it is, which occurrence it is of a line
		// that runs more than once ({ place, occurrence, count }), and a note.
		header(badgeHtml, { title, subtitle, stepper, note } = {}) {
			const parts = [
				badgeHtml,
				title && `<b>${escapeHtml(title)}</b>`,
				subtitle && card.dim(escapeHtml(subtitle)),
				stepper && stepper.count > 1 && renderStepper(stepper),
				note && `${card.icon("info", "info")}&nbsp;${card.paint(escapeHtml(note), "info")}`
			].filter(Boolean).join("&nbsp; ");
			const product = `&nbsp;&nbsp;&nbsp;&nbsp;${card.dim("<small>KAIJU&nbsp;Sense</small>")}`;
			blocks.push(`<table width="100%"><tr>${renderCell(parts)}${renderCell({ html: product, align: "right" })}</tr></table>`);
			return card;
		},

		line(html) {
			return card.table([[html]]);
		},

		rule() {
			blocks.push("<hr>");
			return card;
		},

		// Rows of cells: { html, align, colspan }. A string is a left-aligned cell.
		table(rows) {
			if (!rows.length) return card;
			blocks.push(`<table>${rows.map(cells => `<tr>${cells.map(renderCell).join("")}</tr>`).join("")}</table>`);
			return card;
		},

		// Labelled values, two to a row. A wide one has a row to itself; one
		// without a value is left out.
		facts(facts) {
			const rows = [];
			for (const fact of facts.filter(candidate => candidate && candidate.value)) {
				const last = rows[rows.length - 1];
				if (!fact.wide && last && last.length === 1 && !last[0].wide) last.push(fact);
				else rows.push([fact]);
			}
			return card.table(rows.map(row => row.flatMap((fact, index) => [
				`${index ? "&nbsp;&nbsp;&nbsp;&nbsp;" : ""}${card.label(fact.icon, fact.label)}`,
				{ html: fact.value, colspan: row.length === 1 ? 3 : undefined }
			])));
		},

		warnings(texts) {
			return card.table(texts.map(text => [`${card.icon("warning", "warning")}&nbsp;&nbsp;`, paint(escapeHtml(text), "warning")]));
		},

		// Source text, coloured by the editor's own G-code grammar.
		code(text) {
			return card.line(makeCodeFence(text));
		},

		markdown() {
			const md = new vscode.MarkdownString();
			md.supportHtml = true;
			if (commands.size) md.isTrusted = { enabledCommands: [...commands] };
			md.appendMarkdown(blocks.join("\n"));
			return md;
		}
	};
	return card;
}

function renderCell(cell) {
	const { html, align, colspan } = typeof cell === "string" ? { html: cell } : cell;
	return `<td${align ? ` align="${align}"` : ""}${colspan ? ` colspan="${colspan}"` : ""}>${html}</td>`;
}

// Markdown inside a table cell: the blank lines end and resume the HTML.
function makeCodeFence(text) {
	const code = String(text).replace(/[\r\n]+/g, " ").trim();
	const longestRun = Math.max(2, ...(code.match(/`+/g) || []).map(run => run.length));
	const fence = "`".repeat(longestRun + 1);
	return `\n\n${fence}gcode\n${code}\n${fence}\n\n`;
}

function escapeHtml(text) {
	return String(text).replace(/[&<>"'$]/g, character => `&#${character.charCodeAt(0)};`).replace(/\s*[\r\n]+\s*/g, " ");
}

// Syntax colours from settings, adjusted to stay readable on the hover.
function getSyntaxColors(background) {
	const defaults = packageJson.contributes.configurationDefaults["editor.tokenColorCustomizations"];
	const current = vscode.workspace.getConfiguration("editor").get("tokenColorCustomizations");
	const byScope = new Map();
	for (const rules of [defaults, current]) {
		for (const rule of rules && Array.isArray(rules.textMateRules) ? rules.textMateRules : []) {
			const foreground = rule && rule.settings && rule.settings.foreground;
			const color = toHexColor(foreground);
			if (!color) continue;
			for (const scope of [].concat(rule.scope || []).flatMap(text => String(text).split(","))) {
				byScope.set(scope.trim(), color);
			}
		}
	}
	return Object.fromEntries(Object.entries(SYNTAX_SCOPES)
		.filter(([, scope]) => byScope.has(scope))
		.map(([key, scope]) => [key, makeReadable(byScope.get(scope), background)]));
}

// Settings also allow #rgb and an alpha channel.
function toHexColor(text) {
	const match = /^#(?:([0-9a-f]{3})[0-9a-f]?|([0-9a-f]{6})(?:[0-9a-f]{2})?)$/i.exec(text || "");
	if (!match) return undefined;
	return `#${match[2] || match[1].replace(/./g, "$&$&")}`.toLowerCase();
}

function isLightTheme() {
	const theme = vscode.window.activeColorTheme;
	const kinds = vscode.ColorThemeKind || {};
	return Boolean(theme) && (theme.kind === kinds.Light || theme.kind === kinds.HighContrastLight);
}

// The syntax colours are chosen for a dark editor. Shift one towards the text
// end of the theme only as far as it needs to be read, so it keeps its hue.
function makeReadable(color, background) {
	const target = getLuminance(background) > 0.5 ? [0, 0, 0] : [255, 255, 255];
	const from = parseColor(color);
	for (let amount = 0; amount <= 1; amount += 0.05) {
		const mixed = formatColor(from.map((channel, index) => channel + (target[index] - channel) * amount));
		if (getContrast(mixed, background) >= MINIMUM_CONTRAST) return mixed;
	}
	return formatColor(target);
}

function getTextColorOn(background) {
	return getContrast("#ffffff", background) >= getContrast("#1a1a1a", background) ? "#ffffff" : "#1a1a1a";
}

function getContrast(first, second) {
	const [dark, light] = [getLuminance(first), getLuminance(second)].sort((a, b) => a - b);
	return (light + 0.05) / (dark + 0.05);
}

function getLuminance(color) {
	const [red, green, blue] = parseColor(color).map(channel => {
		const value = channel / 255;
		return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function parseColor(color) {
	return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
}

function formatColor(channels) {
	return `#${channels.map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

module.exports = {
	createHoverCard,
	escapeHtml,
	getContrast,
	getHoverStyle,
	makeCodeFence,
	makeReadable
};
