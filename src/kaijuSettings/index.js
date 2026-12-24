// Role: the KAIJU Settings page, a friendlier front door to KAIJU's settings.
// Every setting still lives in VS Code's Settings (so settings.json, scopes and
// Settings Sync keep working); this page explains each one with plain words,
// live examples from the real code, and pictures. Feature behaviour stays in
// the owning modules.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const { localizeWebviewHtml, sentence } = require("../MetaWebviewLocalization");
const { makeWebviewNonce, escapeScriptJson } = require("../MetaWebviewSecurity");
const { getMachineProfileState, setCurrentMachine } = require("../MetaMachineMode");
const { getGCodeDialectProfiles } = require("../MetaGCodeDialect");
const { GROUPS, GUIDE, groupFor } = require("./guide");
const { settingsPictures } = require("./pictures");
const palette = require("../MetaPalette");
const { formatDocumentText, getFormattingOptions } = require("../kaijuReconstructor/formatter");
const { formatHumanNumber, getHumanFormatOptions } = require("../MetaHumanFormat");
const packageJson = require("../../package.json");

const SETTINGS_PAGE_STRINGS = Object.freeze([
	"KAIJU Settings",
	"Search settings, e.g. arc, decimal, rapid",
	"Search settings",
	"Show",
	"All",
	"Core",
	"Changed",
	"Choose machine…",
	"Edit machines…",
	"Setting groups",
	"(empty)",
	"none",
	"Edit in settings.json",
	"VS Code description",
	"Using the default",
	"Reset to default",
	"Before",
	"After",
	"No settings match. Try another word, or show All.",
	"rapid",
	"cut",
	"chord",
	"Toolpath preview: a dashed rapid and a cut, with end points, a start point and a label",
	"G00 (Rapid)",
	"G90 (Absolute)",
	"Bottom bar preview: modal codes on the left, the current machine on the right",
	"An arc over a chord: the radius must reach at least half the chord, within the tolerance",
	sentence("Default: {0}", "escapeHtml(formatValue(setting.default))"),
	sentence("half the chord may exceed R by up to {0}", "tolerance")
]);

const FORMAT_SAMPLE = "G0 X10 Z2\nG1 Z-2.5 F.2\nT1 M6\nG43 H1 Z50\nG81 X5 Y5 Z-10 R2 F100 K3";
const NUMBER_SAMPLES = [12.5, 0.1, 3.14159, 100];
let panel;

function registerKaijuSettings(context) {
	context.subscriptions.push(
		vscode.commands.registerCommand("kaijuNC.settings", async focusKey => {
			await showSettingsPage(typeof focusKey === "string" ? focusKey : undefined);
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (panel && event.affectsConfiguration("kaijuNC")) void panel.webview.postMessage({ type: "data", data: getPageData() });
		})
	);
}

function getScopeDocument() {
	const editor = vscode.window.activeTextEditor;
	return editor && editor.document && editor.document.languageId === "gcode" ? editor.document : undefined;
}

// The settings' words as VS Code shows them: package.json holds %keys%, filled
// from package.nls.json and, in another display language, from that
// language's package.nls.<language>.json where it has the key.
let localizedConfiguration;
function readNls(name) {
	try { return require(`../../${name}`); } catch { return {}; }
}
function getLocalizedConfiguration() {
	if (localizedConfiguration) return localizedConfiguration;
	const language = (vscode.env && vscode.env.language) || "en";
	const nls = { ...readNls("package.nls.json"), ...(language === "en" ? {} : readNls(`package.nls.${language}.json`)) };
	const fill = value => {
		if (typeof value === "string") {
			const match = /^%(.+)%$/.exec(value);
			const entry = match && nls[match[1]];
			return entry === undefined || entry === null ? value : typeof entry === "string" ? entry : entry.message;
		}
		if (Array.isArray(value)) return value.map(fill);
		if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item)]));
		return value;
	};
	localizedConfiguration = fill(packageJson.contributes.configuration || []);
	return localizedConfiguration;
}

function getSettingSchemas() {
	const schemas = [];
	for (const section of getLocalizedConfiguration()) {
		for (const [key, schema] of Object.entries(section.properties || {})) schemas.push({ key, section: section.title, schema });
	}
	return schemas;
}

function plainText(text) {
	return String(text || "").replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]*)\*\*/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
}

function titleFromKey(key) {
	const last = key.split(".").filter(part => part !== "enabled").pop() || key;
	const words = last.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
	return words.charAt(0).toUpperCase() + words.slice(1);
}

// Settings whose choices are the machines and bindings that exist right now,
// shown by name instead of as an ID to type.
function getDynamicChoices(document) {
	return {
		"kaijuNC.machineProfiles.defaultProfile": getMachineProfileState(document).profiles.map(machine => ({ value: machine.id, label: localizeMetaText(machine.label, vscode.l10n.bundle) })),
		"kaijuNC.gCodeDialect.defaultProfile": getGCodeDialectProfiles().map(profile => ({ value: profile.id, label: profile.label }))
	};
}

function getPageData() {
	const document = getScopeDocument();
	const config = vscode.workspace.getConfiguration(undefined, document && document.uri);
	const dynamicChoices = getDynamicChoices(document);
	const settings = getSettingSchemas().map(({ key, section, schema }) => {
		const guide = GUIDE[key] || {};
		const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
		const inspected = typeof config.inspect === "function" ? config.inspect(key) : undefined;
		const scope = inspected && inspected.workspaceFolderValue !== undefined ? vscode.l10n.t("Workspace folder")
			: inspected && inspected.workspaceValue !== undefined ? vscode.l10n.t("Workspace")
				: inspected && inspected.globalValue !== undefined ? vscode.l10n.t("User") : undefined;
		const description = plainText(schema.markdownDescription || schema.description);
		return {
			key,
			section,
			group: groupFor(key),
			title: guide.title || titleFromKey(key),
			summary: guide.summary || description,
			details: guide.summary && description && description !== guide.summary ? description : "",
			type,
			enum: schema.enum,
			enumLabels: schema.enumItemLabels || schema.enumDescriptions,
			minimum: schema.minimum,
			maximum: schema.maximum,
			default: schema.default,
			value: config.get(key, schema.default),
			choices: withCurrentChoice(dynamicChoices[key], config.get(key, schema.default)),
			scope,
			core: Boolean(guide.core),
			example: guide.example,
			picture: guide.picture,
			editable: ["boolean", "number", "integer", "string"].includes(type)
		};
	});
	return { groups: GROUPS, settings, examples: getLiveExamples(document) };
}

// A saved value that no longer exists stays visible, marked, rather than vanishing.
function withCurrentChoice(choices, value) {
	if (!choices) return undefined;
	return choices.some(choice => choice.value === value) ? choices : [...choices, { value, label: vscode.l10n.t("{0} (not found)", value) }];
}

// Group-level examples produced by the real formatter and number formatter.
function getLiveExamples(document) {
	const examples = {};
	try {
		const sampleDocument = document || { uri: { toString: () => "kaiju-settings-sample.nc" }, languageId: "gcode", lineCount: 0, lineAt() { return { text: "" }; }, version: 1 };
		const options = getFormattingOptions(sampleDocument, { machineMode: "mill", gCodeDialectId: "fanucIso" });
		examples.format = { title: vscode.l10n.t("Live example: Format Document with your settings (on a mill)"), before: FORMAT_SAMPLE, after: formatDocumentText(FORMAT_SAMPLE, options) };
	} catch (error) {
		examples.format = { title: vscode.l10n.t("Live example"), before: FORMAT_SAMPLE, after: vscode.l10n.t("Couldn't format the sample: {0}", error.message) };
	}
	const humanFormat = getHumanFormatOptions(document);
	examples.display = {
		title: vscode.l10n.t("Live example: how KAIJU shows numbers with your settings"),
		before: NUMBER_SAMPLES.join("   "),
		after: NUMBER_SAMPLES.map(number => formatHumanNumber(number, humanFormat)).join("   ")
	};
	return examples;
}

// Never trust the page: only known, editable settings with valid values.
function validateUpdate(key, value, document = getScopeDocument()) {
	const found = getSettingSchemas().find(entry => entry.key === key);
	if (!found) throw new Error(vscode.l10n.t("That isn't a KAIJU setting."));
	const schema = found.schema;
	const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
	if (type === "boolean") {
		if (typeof value !== "boolean") throw new Error(vscode.l10n.t("Choose on or off."));
		return value;
	}
	if (type === "number" || type === "integer") {
		const number = Number(value);
		if (value === "" || value === null || !Number.isFinite(number)) throw new Error(vscode.l10n.t("Enter a number."));
		if (type === "integer" && !Number.isInteger(number)) throw new Error(vscode.l10n.t("Enter a whole number."));
		if (schema.minimum !== undefined && number < schema.minimum) throw new Error(vscode.l10n.t("The smallest allowed value is {0}.", schema.minimum));
		if (schema.maximum !== undefined && number > schema.maximum) throw new Error(vscode.l10n.t("The largest allowed value is {0}.", schema.maximum));
		return number;
	}
	if (type === "string") {
		if (typeof value !== "string" || value.length > 500) throw new Error(vscode.l10n.t("Enter some text (up to 500 characters)."));
		if (schema.enum && !schema.enum.includes(value)) throw new Error(vscode.l10n.t("Choose one of the listed options."));
		const choices = getDynamicChoices(document)[key];
		if (choices && !choices.some(choice => choice.value === value)) throw new Error(vscode.l10n.t("Choose one of the listed options."));
		return value;
	}
	throw new Error(vscode.l10n.t("Edit this setting in settings.json."));
}

function getUpdateTarget(config, key) {
	const inspected = typeof config.inspect === "function" ? config.inspect(key) : undefined;
	if (inspected && inspected.workspaceFolderValue !== undefined) return vscode.ConfigurationTarget.WorkspaceFolder;
	if (inspected && inspected.workspaceValue !== undefined) return vscode.ConfigurationTarget.Workspace;
	return vscode.ConfigurationTarget.Global;
}

async function handleMessage(message) {
	if (!message || typeof message !== "object") return;
	const document = getScopeDocument();
	const config = vscode.workspace.getConfiguration(undefined, document && document.uri);
	try {
		if (message.type === "update") {
			const value = validateUpdate(message.key, message.value, document);
			// Same path as the bottom-bar picker, so every program follows the choice.
			if (message.key === "kaijuNC.machineProfiles.defaultProfile") await setCurrentMachine(document, value);
			else await config.update(message.key, value, getUpdateTarget(config, message.key));
		} else if (message.type === "reset") {
			if (!getSettingSchemas().some(entry => entry.key === message.key)) throw new Error(vscode.l10n.t("That isn't a KAIJU setting."));
			await config.update(message.key, undefined, getUpdateTarget(config, message.key));
		} else if (message.type === "openJson") {
			if (getSettingSchemas().some(entry => entry.key === message.key)) await vscode.commands.executeCommand("workbench.action.openSettings", message.key);
		} else if (message.type === "command" && ["kaijuNC.machine.select", "kaijuNC.machineProfiles.manage", "kaijuNC.codex"].includes(message.command)) {
			await vscode.commands.executeCommand(message.command);
		}
	} catch (error) {
		void panel?.webview.postMessage({ type: "error", key: message.key, message: error instanceof Error ? error.message : String(error) });
	}
}

async function showSettingsPage(focusKey) {
	if (panel) {
		panel.reveal(vscode.ViewColumn.Active);
	} else {
		const data = getPageData();
		panel = vscode.window.createWebviewPanel("kaijuSettings", vscode.l10n.t("KAIJU Settings"), vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
		panel.onDidDispose(() => { panel = undefined; });
		panel.webview.onDidReceiveMessage(handleMessage);
		panel.webview.html = renderSettingsHtml(data, focusKey);
		return;
	}
	void panel.webview.postMessage({ type: "data", data: getPageData(), focusKey });
}

function renderSettingsHtml(data, focusKey) {
	const nonce = makeWebviewNonce();
	const initial = escapeScriptJson({ data, focusKey });
	const settingDefaults = escapeScriptJson(Object.fromEntries(getSettingSchemas().map(({ key, schema }) => [key, schema.default])));
	const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; img-src data:; script-src 'nonce-${nonce}';">
<title>KAIJU Settings</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; }
body { margin:0; font-family:var(--vscode-font-family); color:var(--vscode-foreground); background:var(--vscode-editor-background); line-height:1.45; }
header.top { position:sticky; top:0; z-index:2; background:var(--vscode-editor-background); border-bottom:1px solid var(--vscode-panel-border); padding:12px 20px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
header.top h1 { font-size:1.15rem; margin:0 12px 0 0; }
input, select, button { font:inherit; color:var(--vscode-input-foreground); background:var(--vscode-input-background); border:1px solid var(--vscode-input-border, transparent); border-radius:3px; padding:4px 7px; }
button { cursor:pointer; background:var(--vscode-button-secondaryBackground); color:var(--vscode-button-secondaryForeground); }
button.primary, .filters button.active { background:var(--vscode-button-background); color:var(--vscode-button-foreground); }
#search { min-width:240px; flex:1; max-width:420px; }
.layout { display:grid; grid-template-columns:200px minmax(0,1fr); }
nav { position:sticky; top:58px; align-self:start; padding:14px 10px 14px 20px; max-height:calc(100vh - 70px); overflow:auto; }
nav a { display:block; color:var(--vscode-foreground); text-decoration:none; padding:4px 8px; border-radius:3px; opacity:.85; }
nav a:hover { background:var(--vscode-list-hoverBackground); opacity:1; }
nav a .count { float:right; opacity:.6; font-size:.85em; }
main { padding:6px 24px 60px; max-width:1100px; }
section.group > h2 { font-size:1.05rem; margin:26px 0 2px; }
section.group > p.intro { margin:0 0 12px; color:var(--vscode-descriptionForeground); }
.example { border:1px solid var(--vscode-panel-border); border-radius:6px; padding:10px 12px; margin:0 0 14px; background:var(--vscode-textCodeBlock-background, transparent); }
.example h4 { margin:0 0 6px; font-size:.9rem; }
.example .pair { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.example pre { margin:0; white-space:pre-wrap; font-family:var(--vscode-editor-font-family, monospace); font-size:.9em; }
.example .label { font-size:.8em; color:var(--vscode-descriptionForeground); text-transform:uppercase; letter-spacing:.04em; margin-bottom:2px; }
article.setting { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:6px 18px; padding:12px 14px; margin:8px 0; border:1px solid var(--vscode-panel-border); border-radius:6px; }
article.setting.changed { border-left:3px solid var(--vscode-charts-orange, #d18616); }
article.setting.flash { outline:2px solid var(--vscode-focusBorder); }
article h3 { margin:0; font-size:.98rem; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.badge { font-size:.72rem; font-weight:600; padding:1px 7px; border-radius:9px; border:1px solid var(--vscode-panel-border); color:var(--vscode-descriptionForeground); }
.badge.core { border-color:var(--vscode-button-background); color:var(--vscode-textLink-foreground); }
.key { font-family:var(--vscode-editor-font-family, monospace); font-size:.78rem; color:var(--vscode-descriptionForeground); }
.summary { margin:4px 0 0; }
.details { margin:4px 0 0; color:var(--vscode-descriptionForeground); font-size:.9em; }
.details summary { cursor:pointer; width:max-content; }
.details summary:focus-visible { outline:1px solid var(--vscode-focusBorder); outline-offset:2px; }
.details p { margin:4px 0 0; }
pre.setting-example { margin:8px 0 0; padding:6px 9px; border-radius:4px; background:var(--vscode-textCodeBlock-background, rgba(127,127,127,.12)); white-space:pre-wrap; font-family:var(--vscode-editor-font-family, monospace); font-size:.88em; }
.control { grid-column:2; grid-row:1 / span 2; display:flex; flex-direction:column; align-items:flex-end; gap:6px; min-width:170px; }
.control select, .control input[type=text], .control input[type=number] { width:190px; }
.switch { position:relative; display:inline-block; width:42px; height:22px; }
.switch input { opacity:0; width:0; height:0; }
.switch span { position:absolute; inset:0; border-radius:22px; background:var(--vscode-input-background); border:1px solid var(--vscode-input-border, var(--vscode-panel-border)); transition:.15s; }
.switch span::after { content:""; position:absolute; width:16px; height:16px; left:2px; top:2px; border-radius:50%; background:var(--vscode-foreground); opacity:.7; transition:.15s; }
.switch input:checked + span { background:var(--vscode-button-background); }
.switch input:checked + span::after { transform:translateX(20px); opacity:1; background:var(--vscode-button-foreground); }
.switch input:focus-visible + span { outline:1px solid var(--vscode-focusBorder); }
.meta { grid-column:1 / span 2; display:flex; gap:12px; align-items:center; flex-wrap:wrap; font-size:.82em; color:var(--vscode-descriptionForeground); }
.meta button { font-size:.95em; padding:1px 8px; }
.picture { grid-column:1 / span 2; margin-top:6px; color:var(--vscode-foreground); overflow:auto; }
.picture svg { max-width:100%; height:auto; border-radius:4px; }
.error { color:var(--vscode-errorForeground); font-size:.85em; }
.empty { margin:40px 0; color:var(--vscode-descriptionForeground); }
@media(max-width:760px) { .layout { grid-template-columns:1fr; } nav { display:none; } article.setting { grid-template-columns:1fr; } .control { grid-column:1; grid-row:auto; align-items:flex-start; } .example .pair { grid-template-columns:1fr; } }
</style></head><body>
<header class="top"><h1>KAIJU Settings</h1>
<input id="search" type="search" placeholder="Search settings, e.g. arc, decimal, rapid" aria-label="Search settings">
<span class="filters" role="group" aria-label="Show"><button type="button" data-filter="all" class="active">All</button> <button type="button" data-filter="core">Core</button> <button type="button" data-filter="changed">Changed</button></span>
<button type="button" data-command="kaijuNC.machine.select">Choose machine…</button>
<button type="button" data-command="kaijuNC.machineProfiles.manage">Edit machines…</button>
</header>
<div class="layout"><nav id="nav" aria-label="Setting groups"></nav><main id="main"></main></div>
<script nonce="${nonce}" type="application/json" id="pageData">${initial}</script>
<script nonce="${nonce}">
const pictures = (${settingsPictures.toString()})(${settingDefaults}, ${escapeScriptJson(palette)});
(${settingsClient.toString()})(pictures);
</script></body></html>`;
	return localizeWebviewHtml(html, SETTINGS_PAGE_STRINGS, vscode.l10n.bundle);
}

// Client: runs in the webview.
function settingsClient(pictures) {
	const api = acquireVsCodeApi();
	const initial = JSON.parse(document.getElementById("pageData").textContent);
	let data = initial.data;
	let filter = "all", search = "";
	const errors = {};
	const escapeHtml = text => String(text == null ? "" : text).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
	const values = () => Object.fromEntries(data.settings.map(setting => [setting.key, setting.value]));
	const isChanged = setting => JSON.stringify(setting.value) !== JSON.stringify(setting.default);
	const formatValue = value => value === undefined ? "—" : typeof value === "string" ? (value === "" ? "(empty)" : value) : Array.isArray(value) ? (value.length ? value.length + " entries" : "none") : value && typeof value === "object" ? (Object.keys(value).length ? Object.keys(value).length + " entries" : "none") : String(value);
	function matches(setting) {
		if (filter === "core" && !setting.core) return false;
		if (filter === "changed" && !isChanged(setting)) return false;
		if (!search) return true;
		return [setting.title, setting.summary, setting.details, setting.key, setting.example].join(" ").toLowerCase().includes(search);
	}
	function control(setting) {
		const id = "control-" + setting.key.replace(/\./g, "-");
		const label = " aria-label=\"" + escapeHtml(setting.title) + "\"";
		if (!setting.editable) return "<button type=\"button\" data-json=\"" + escapeHtml(setting.key) + "\">Edit in settings.json</button>";
		if (setting.type === "boolean") {
			return "<label class=\"switch\"><input type=\"checkbox\" id=\"" + id + "\" data-key=\"" + escapeHtml(setting.key) + "\"" + (setting.value ? " checked" : "") + label + "><span></span></label>";
		}
		if (setting.choices) {
			return "<select id=\"" + id + "\" data-key=\"" + escapeHtml(setting.key) + "\"" + label + ">" + setting.choices.map(choice =>
				"<option value=\"" + escapeHtml(choice.value) + "\"" + (choice.value === setting.value ? " selected" : "") + ">" + escapeHtml(choice.label) + "</option>").join("") + "</select>";
		}
		if (setting.enum) {
			return "<select id=\"" + id + "\" data-key=\"" + escapeHtml(setting.key) + "\"" + label + ">" + setting.enum.map((option, index) =>
				"<option value=\"" + escapeHtml(option) + "\"" + (option === setting.value ? " selected" : "") + ">" + escapeHtml(option) + (setting.enumLabels && setting.enumLabels[index] ? " — " + escapeHtml(setting.enumLabels[index]).slice(0, 60) : "") + "</option>").join("") + "</select>";
		}
		if (setting.type === "number" || setting.type === "integer") {
			return "<input type=\"number\" id=\"" + id + "\" data-key=\"" + escapeHtml(setting.key) + "\" value=\"" + escapeHtml(setting.value) + "\""
				+ (setting.minimum !== undefined ? " min=\"" + setting.minimum + "\"" : "") + (setting.maximum !== undefined ? " max=\"" + setting.maximum + "\"" : "")
				+ " step=\"" + (setting.type === "integer" ? "1" : "any") + "\"" + label + ">";
		}
		return "<input type=\"text\" id=\"" + id + "\" data-key=\"" + escapeHtml(setting.key) + "\" value=\"" + escapeHtml(setting.value) + "\"" + label + ">";
	}
	function picture(setting) {
		if (!setting.picture || !pictures[setting.picture]) return "";
		return "<div class=\"picture\" data-picture=\"" + escapeHtml(setting.picture) + "\" data-picture-key=\"" + escapeHtml(setting.key) + "\">" + pictures[setting.picture](values(), setting.key) + "</div>";
	}
	function card(setting) {
		const changed = isChanged(setting);
		return "<article class=\"setting" + (changed ? " changed" : "") + "\" id=\"setting-" + escapeHtml(setting.key) + "\">"
			+ "<div><h3>" + escapeHtml(setting.title) + (setting.core ? "<span class=\"badge core\">Core</span>" : "") + "<span class=\"key\">" + escapeHtml(setting.key.replace(/^kaijuNC\./, "")) + "</span></h3>"
			+ "<p class=\"summary\">" + escapeHtml(setting.summary) + "</p>"
			+ (setting.details ? "<details class=\"details\"><summary>VS Code description</summary><p>" + escapeHtml(setting.details) + "</p></details>" : "")
			+ (setting.example ? "<pre class=\"setting-example\">" + escapeHtml(setting.example) + "</pre>" : "") + "</div>"
			+ "<div class=\"control\">" + control(setting) + (errors[setting.key] ? "<span class=\"error\" role=\"alert\">" + escapeHtml(errors[setting.key]) + "</span>" : "") + "</div>"
			+ picture(setting)
			+ "<div class=\"meta\"><span>Default: " + escapeHtml(formatValue(setting.default)) + "</span>"
			+ (setting.scope ? "<span>Set in: " + escapeHtml(setting.scope) + "</span>" : "<span>Using the default</span>")
			+ (changed && setting.scope ? "<button type=\"button\" data-reset=\"" + escapeHtml(setting.key) + "\">Reset to default</button>" : "") + "</div>"
			+ "</article>";
	}
	function exampleBox(example) {
		if (!example) return "";
		return "<div class=\"example\"><h4>" + escapeHtml(example.title) + "</h4><div class=\"pair\"><div><div class=\"label\">Before</div><pre>" + escapeHtml(example.before)
			+ "</pre></div><div><div class=\"label\">After</div><pre>" + escapeHtml(example.after) + "</pre></div></div></div>";
	}
	function render() {
		const main = document.getElementById("main");
		const nav = document.getElementById("nav");
		const scroll = window.scrollY;
		let html = "", navHtml = "";
		for (const group of data.groups) {
			const settings = data.settings.filter(setting => setting.group === group.id && matches(setting))
				.sort((left, right) => Number(right.core) - Number(left.core));
			if (!settings.length) continue;
			navHtml += "<a href=\"#group-" + group.id + "\">" + escapeHtml(group.title) + "<span class=\"count\">" + settings.length + "</span></a>";
			html += "<section class=\"group\" id=\"group-" + group.id + "\"><h2>" + escapeHtml(group.title) + "</h2><p class=\"intro\">" + escapeHtml(group.intro) + "</p>"
				+ exampleBox(data.examples[group.id]) + settings.map(card).join("") + "</section>";
		}
		html = html || "<p class=\"empty\">No settings match. Try another word, or show All.</p>";
		const focused = document.activeElement;
		if (focused && focused !== main && main.contains(focused)) {
			const next = document.createElement("main");
			next.innerHTML = html;
			const { id } = focused.closest("article.setting") || {};
			redrawAround(main, next, focused);
			const control = document.activeElement !== focused && id && document.getElementById(id)?.querySelector(".control input, .control select, .control button");
			if (control) control.focus({ preventScroll: true });
		} else {
			main.innerHTML = html;
		}
		nav.innerHTML = navHtml;
		window.scrollTo(0, scroll);
	}
	// Replaces everything except the control that has the focus. Taking a field out while
	// it's being edited would save half of what was typed and lose the rest.
	function redrawAround(node, next, focused) {
		if (node === focused) return updateControl(node, next);
		node.className = next.className;
		const kept = [...node.children].find(child => child.contains(focused)), index = [...node.children].indexOf(kept);
		const match = [...next.children].find((child, at) => kept.id ? child.id === kept.id : at === index && child.tagName === kept.tagName);
		const siblings = [...next.childNodes], place = siblings.indexOf(match);
		if (!match) return node.replaceChildren(...siblings);
		for (const child of [...node.childNodes]) if (child !== kept) child.remove();
		kept.before(...siblings.slice(0, place));
		kept.after(...siblings.slice(place + 1));
		redrawAround(kept, match, focused);
	}
	// Shows the saved value, unless the field holds text that isn't saved yet.
	function updateControl(node, next) {
		if (node.type === "checkbox") node.checked = next.checked;
		else if (node.tagName === "SELECT") {
			if (node.innerHTML !== next.innerHTML) node.innerHTML = next.innerHTML;
			node.value = next.value;
		} else if (node.tagName === "INPUT") {
			const unedited = node.value === node.defaultValue;
			if (unedited && node.value !== next.value) node.value = next.value;
			if ((unedited || node.value === next.value) && node.defaultValue !== next.defaultValue) node.defaultValue = next.defaultValue;
		}
	}
	function redrawPictures(liveValues) {
		for (const node of document.querySelectorAll("[data-picture]")) {
			const draw = pictures[node.getAttribute("data-picture")];
			if (draw) node.innerHTML = draw(liveValues, node.getAttribute("data-picture-key"));
		}
	}
	function send(key, value) {
		delete errors[key];
		api.postMessage({ type: "update", key, value });
	}
	document.getElementById("main").addEventListener("change", event => {
		const target = event.target;
		const key = target.getAttribute && target.getAttribute("data-key");
		if (!key) return;
		const setting = data.settings.find(entry => entry.key === key);
		if (!setting) return;
		if (setting.type === "boolean") send(key, target.checked);
		else if (setting.type === "number" || setting.type === "integer") send(key, target.value === "" ? "" : Number(target.value));
		else send(key, target.value);
	});
	// Pictures follow the value while you type, before it's saved.
	document.getElementById("main").addEventListener("input", event => {
		const target = event.target;
		const key = target.getAttribute && target.getAttribute("data-key");
		if (!key || target.type !== "number") return;
		const live = values();
		live[key] = Number(target.value);
		redrawPictures(live);
	});
	document.addEventListener("click", event => {
		const target = event.target.closest ? event.target.closest("button") : undefined;
		if (!target) return;
		if (target.getAttribute("data-reset")) {
			delete errors[target.getAttribute("data-reset")];
			api.postMessage({ type: "reset", key: target.getAttribute("data-reset") });
		}
		else if (target.getAttribute("data-json")) api.postMessage({ type: "openJson", key: target.getAttribute("data-json") });
		else if (target.getAttribute("data-command")) api.postMessage({ type: "command", command: target.getAttribute("data-command") });
		else if (target.getAttribute("data-filter")) {
			filter = target.getAttribute("data-filter");
			for (const button of document.querySelectorAll("[data-filter]")) button.classList.toggle("active", button === target);
			render();
		}
	});
	document.getElementById("search").addEventListener("input", event => {
		search = String(event.target.value || "").trim().toLowerCase();
		render();
	});
	function focusSetting(key) {
		const node = key && document.getElementById("setting-" + key);
		if (!node) return;
		node.scrollIntoView({ block: "center" });
		node.classList.add("flash");
		setTimeout(() => node.classList.remove("flash"), 1600);
	}
	window.addEventListener("message", event => {
		const message = event.data || {};
		if (message.type === "data") {
			data = message.data;
			render();
			focusSetting(message.focusKey);
		} else if (message.type === "error" && message.key) {
			errors[message.key] = message.message;
			render();
		}
	});
	render();
	focusSetting(initial.focusKey);
	document.body.setAttribute("data-ready", "true");
}

module.exports = { registerKaijuSettings, renderSettingsHtml, getPageData, validateUpdate, settingsClient };
