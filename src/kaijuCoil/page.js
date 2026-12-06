// Role: the Coil sidebar page: its markup and styles around client.js's script.
const vscode = require("vscode");
const { localizeWebviewHtml } = require("../MetaWebviewLocalization");
const { makeWebviewNonce } = require("../MetaWebviewSecurity");
const { runCoilPage } = require("./client");

const COIL_DISPLAY_STRINGS = Object.freeze([
	"Open a G-code program to use Coil.",
	"Shape",
	"Direction",
	"Plane",
	"Distance",
	"Drawing of the toolpath",
	"Code",
	"Follow the tool",
	"Reset",
	"Insert",
	"Clockwise",
	"Counterclockwise",
	"Absolute",
	"Incremental",
	"Held tangent. Click to let go of it.",
	"Tangent now. Click to keep it so.",
	"Click to make it tangent.",
	"No line out",
	"no macro",
	"Worked out",
	"Worked out. Click the name to hold it.",
	"Given. Click the name to let go of it.",
	"Stop",
]);

function renderCoilHtml(nonce = makeWebviewNonce()) {
	const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>KAIJU Coil</title><style>
	body { margin: 0; padding: 0; color: var(--vscode-foreground); font: 13px/1.4 var(--vscode-font-family); font-variant-ligatures: none; --line: var(--vscode-panel-border, #3a3a3a); --mute: var(--vscode-descriptionForeground, #9a9a9a); --cut: #ffd500; --cut-dim: #d9a400; --rapid: #ff8800; --other: #4fc3ff; --good: #7fc97a; --warn: var(--vscode-editorWarning-foreground, #e2b340); --error: var(--vscode-errorForeground, #ff7b72); --stock: #2b2e33; --sketch: #8a8f97; }
	body.vscode-light { --cut: #a17a00; --cut-dim: #c79a1a; --rapid: #b85c00; --other: #0070c0; --good: #2e7d32; --stock: #dfe3e8; --sketch: #7a828c; }
	* { box-sizing: border-box; min-width: 0; } [hidden] { display: none !important; }
	button, select, input { font: inherit; color: inherit; } button { background: none; border: 0; padding: 0; cursor: pointer; } button:disabled { opacity: .4; cursor: default; }
	button:focus-visible, select:focus-visible, input:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 0; }
	#unavailable { padding: 12px 14px; color: var(--mute); }
	#bar { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 10px; align-items: center; justify-content: space-between; }
	.segments { display: inline-flex; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; } .segments button { height: 24px; padding: 0 7px; display: flex; align-items: center; font-size: 12px; color: var(--mute); } .segments button + button { border-left: 1px solid var(--line); } .segments button[aria-pressed=true] { background: var(--vscode-list-inactiveSelectionBackground, #37373d); color: var(--vscode-foreground); } .segments svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.6; }
	select { height: 26px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border, var(--line)); border-radius: 4px; font-size: 12px; padding: 0 2px; }
	#draw { touch-action: none; border-block: 1px solid var(--line); background: var(--vscode-editor-background); overflow: hidden; } #draw svg { display: block; width: 100%; height: 100%; }
	.label { fill: var(--mute); font-size: 12px; paint-order: stroke; stroke: var(--vscode-editor-background); stroke-width: 3px; pointer-events: none; }
	.handle { cursor: grab; } .handle .dot { fill: var(--vscode-editor-background); stroke: var(--cut); stroke-width: 1.8; } .handle.plain .dot { stroke: var(--vscode-foreground); }
	.before { fill: none; stroke: var(--sketch); stroke-width: 1.6; } .spoke { fill: none; stroke: var(--sketch); stroke-dasharray: 3 4; opacity: .8; } .angle { fill: none; stroke: var(--sketch); } .cross { fill: none; stroke: var(--vscode-foreground); } .other { cursor: pointer; } .tangent { fill: none; stroke: var(--good); stroke-width: 1.6; } .start { fill: var(--good); }
	.hatch { stroke: var(--vscode-foreground); stroke-opacity: .13; stroke-width: 1.2; } .stock { fill: var(--stock); } .hatched { fill: url(#hatch); } .wall { fill: var(--vscode-editor-background); stroke: var(--sketch); } .edge { fill: none; stroke: var(--sketch); } .swath { fill: none; stroke: var(--cut); stroke-opacity: .1; } .core { fill: var(--stock); fill-opacity: .85; stroke: var(--warn); stroke-opacity: .7; stroke-dasharray: 3 3; } .tool { fill: url(#tool); stroke: var(--sketch); } .behind { fill: none; stroke: var(--cut); stroke-opacity: .28; stroke-width: 1.3; } .front { fill: none; stroke: var(--cut); stroke-width: 2; } .glow { stroke: var(--cut); opacity: 1; }
	#fields { padding: 5px 10px 2px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px 12px; }
	.group { grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; gap: 8px; color: var(--mute); font-size: 12px; padding-top: 4px; } .group > span:first-child { white-space: nowrap; } .side { display: inline-flex; gap: 6px; align-items: center; } .pill { font-size: 12px; border: 1px solid var(--line); border-radius: 10px; padding: 0 8px; height: 20px; color: var(--mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pill.is { color: var(--good); } .pill[aria-pressed=true] { border-color: var(--good); color: var(--good); } .remove { color: var(--mute); font-size: 15px; padding: 0 2px; }
	.field { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 6px; align-items: center; height: 23px; border-bottom: 1px solid var(--line); } .field button { color: var(--mute); font-size: 12px; white-space: nowrap; text-align: left; } .field input { background: none; border: 0; padding: 0; width: 100%; text-align: right; font: 13px var(--vscode-editor-font-family); font-variant-ligatures: none; outline: none; } .field input::placeholder { color: var(--mute); opacity: .7; } .field em { font: 12px var(--vscode-editor-font-family); color: var(--other); }
	.field:focus-within { border-color: var(--cut); } .field.auto input { color: var(--mute); font-style: italic; } .field.bad { border-color: var(--error); } .field.bad input { color: var(--error); }
	#options { padding: 5px 10px; display: flex; flex-wrap: wrap; gap: 3px 12px; } #options label { display: inline-flex; gap: 5px; align-items: center; font-size: 12px; white-space: nowrap; cursor: pointer; } #options input { width: 14px; height: 14px; margin: 0; accent-color: var(--cut); }
	#notes { padding: 0 10px; min-height: 20px; font-size: 12px; display: grid; gap: 3px; align-content: start; } .note { color: var(--mute); } .note.warning { color: var(--warn); } .note.error { color: var(--error); } .note.good { color: var(--good); } .note button { margin-left: 8px; text-decoration: underline; font-size: 12px; }
	#code { margin: 6px 10px 0; max-height: 148px; overflow: auto; border: 1px solid var(--line); border-radius: 3px; padding: 3px 0; font: 12px/17px var(--vscode-editor-font-family); font-variant-ligatures: none; background: var(--vscode-editor-background); } .line { white-space: pre; padding: 0 8px; min-height: 17px; width: max-content; min-width: 100%; } .line.hot { background: color-mix(in srgb, var(--cut) 22%, transparent); } .c { color: #6a9955; } .m { color: var(--vscode-symbolIcon-variableForeground, #9cdcfe); } .g0 { color: var(--rapid); } .g1 { color: var(--cut); } .k { color: var(--vscode-symbolIcon-keywordForeground, #c586c0); }
	#foot { padding: 7px 10px 10px; display: flex; gap: 6px; align-items: center; } #facts { color: var(--mute); font-size: 12px; margin-right: auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .plain { height: 24px; border-radius: 3px; padding: 0 10px; border: 1px solid var(--line); font-size: 12px; } .primary { height: 24px; border-radius: 3px; padding: 0 12px; font-size: 12px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); } .primary:hover:enabled { background: var(--vscode-button-hoverBackground); }
	@media (max-width: 230px) { #fields { grid-template-columns: minmax(0, 1fr); } #foot { flex-wrap: wrap; } }
	</style></head><body><div id="unavailable">Open a G-code program to use Coil.</div><div id="main" hidden><div id="bar"><div class="segments" id="shape" role="group" aria-label="Shape"></div><div class="segments" id="turn" role="group" aria-label="Direction"></div><select id="plane" aria-label="Plane"></select><div class="segments" id="mode" role="group" aria-label="Distance"></div></div><div id="draw"><svg id="svg" role="img" aria-label="Drawing of the toolpath"></svg></div><div id="fields"></div><div id="options"></div><div id="notes" aria-live="polite"></div><div id="code" aria-label="Code" tabindex="0"></div><div id="foot"><span id="facts"></span><button type="button" class="plain" id="play" aria-label="Follow the tool">▶</button><button type="button" class="plain" id="reset">Reset</button><button type="button" class="primary" id="apply">Insert</button></div></div><script nonce="${nonce}">(${runCoilPage})();</script></body></html>`;
	return localizeWebviewHtml(html, COIL_DISPLAY_STRINGS, vscode.l10n.bundle);
}

module.exports = { renderCoilHtml };
