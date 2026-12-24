const vscode = require("vscode");
const { localizeWebviewHtml, sentence } = require("../MetaWebviewLocalization");
// Role: the N map's page: lays out the blocks and arrows of a map built by
// model.js. It calculates positions only; every count comes with the map.
const { makeWebviewNonce } = require("../MetaWebviewSecurity");

const WEBVIEW_STRINGS = Object.freeze([
	"KAIJU N Map",
	"N Map",
	"jump forward",
	"loop back",
	"not taken",
	"Only what ran",
	"This program has been closed. Open it and run KAIJU N Map again.",
	"Waiting for Trace: nothing is counted yet.",
	"always",
	"skipped, not found",
	"not reached or taken",
	"not run",
	"not reached",
	"never ran",
	"Alarm",
	"Program end",
	"There are no N codes to map in this program.",
	"Trace stopped at ",
	"Stopped loop: ",
	" (jumps back at ",
	" doesn't exist",
	" pass",
	" passes",
	"about ",
	sentence("{0} Code after it may not have been reached.", "map.cutShort.message"),
	sentence("Read as 0, because the program doesn't set them: {0}.", "map.assumed.join(\", \")"),
	sentence("System variables KAIJU doesn't know, read as empty: {0}.", "map.assumedEmpty.join(\", \")"),
	sentence("{0} N numbers that aren't jumped to, commented or a tool change are left out.", "number(map.hiddenLabels)"),
	sentence("ran {0}", "times(block.runs, block.open)"),
	sentence("Entered {0} from outside its loop: {1}{2} runs each time", "times(block.perEntry.entries)", "(Number.isInteger(block.perEntry.each) ? \"\" : \"about \")", "number(Math.round(block.perEntry.each * 10) / 10)"),
	sentence("line {0}", "(line + 1)"),
	sentence("lines {0}–{1}", "(block.line + 1)", "(block.endLine + 1)"),
	"stopped loop",
	sentence("if {0}, ", "row.condition"),
	sentence("if {0}", "row.condition"),
	sentence("from GOTO {0}", "row.computed")
]);

function renderNMapHtml(nonce = makeWebviewNonce()) {
	const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>KAIJU N Map</title><style>
	body { margin: 0; padding: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px var(--vscode-font-family); --forward: var(--vscode-charts-blue, #3794ff); --back: var(--vscode-charts-orange, #d18616); --plain: var(--vscode-descriptionForeground, #999); --loop: var(--vscode-editorError-foreground, #f14c4c); }
	header { position: sticky; top: 0; z-index: 2; background: var(--vscode-editor-background); border-bottom: 1px solid var(--vscode-panel-border); padding: 8px 14px; }
	.bar { display: flex; gap: 6px 16px; align-items: center; flex-wrap: wrap; } .bar b { font-size: 14px; } .key { display: inline-flex; gap: 6px; align-items: center; color: var(--vscode-descriptionForeground); } .key i { width: 22px; border-top: 2px solid; }
	label { display: inline-flex; gap: 5px; align-items: center; cursor: pointer; }
	.note { margin-top: 6px; color: var(--vscode-descriptionForeground); } .warning { color: var(--vscode-editorWarning-foreground); } button.link { font: inherit; color: var(--vscode-textLink-foreground); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
	#scroll { overflow-x: auto; } #map { position: relative; margin: 18px auto; } svg { position: absolute; left: 0; top: 0; pointer-events: none; overflow: visible; }
	.block { position: absolute; box-sizing: border-box; border: 1px solid var(--vscode-panel-border); border-left: 4px solid var(--tool, var(--vscode-panel-border)); border-radius: 5px; background: var(--vscode-sideBar-background); padding: 7px 10px; cursor: pointer; }
	.block:hover, .block:focus-visible { border-color: var(--vscode-focusBorder); border-left-color: var(--tool, var(--vscode-focusBorder)); outline: none; } .block.unrun { border-style: dashed; } .block.unrun > .head, .block.unrun > .sub { opacity: .6; } .block.in-loop { border-color: var(--loop); box-shadow: 0 0 0 1px var(--loop); } .block.here { box-shadow: 0 0 0 2px var(--vscode-focusBorder); }
	.head { display: flex; gap: 8px; align-items: baseline; } .name { font-weight: 700; font-size: 14px; } .comment { flex: 1; overflow-wrap: anywhere; } .runs { font-size: 11px; white-space: nowrap; padding: 1px 7px; border-radius: 9px; color: var(--vscode-badge-foreground); background: var(--vscode-badge-background); } .sub { margin-top: 2px; font-size: 11px; color: var(--vscode-descriptionForeground); }
	.row { display: flex; gap: 8px; margin-top: 5px; padding: 3px 7px; border-radius: 4px; background: var(--vscode-editor-inactiveSelectionBackground); font: 12px var(--vscode-editor-font-family); cursor: pointer; } .row:hover, .row:focus-visible { background: var(--vscode-list-hoverBackground); outline: 1px solid var(--vscode-focusBorder); } .row.in-loop { box-shadow: inset 3px 0 0 var(--loop); background: color-mix(in srgb, var(--loop) 16%, var(--vscode-editor-inactiveSelectionBackground)); } .row .why { flex: 1; overflow-wrap: anywhere; } .row .why, .row .times { color: var(--vscode-descriptionForeground); } .row .times { white-space: nowrap; } .missing { color: var(--vscode-errorForeground); } .loop-key { display: none; } body.has-loop .loop-key { display: inline-flex; }
	.dim { opacity: .13; } body.updating #map { opacity: .6; }
	</style></head><body><header><div class="bar"><b>N Map</b><span id="file"></span><span class="key"><i style="border-color: var(--forward)"></i>jump forward</span><span class="key"><i style="border-color: var(--back)"></i>loop back</span><span class="key loop-key"><i style="border-color: var(--loop)"></i>stopped loop</span><span class="key"><i style="border-top-style: dashed; border-color: var(--plain)"></i>not taken</span><label><input type="checkbox" id="ran"> Only what ran</label></div><div id="notes"></div></header><div id="scroll"><main id="map"></main></div><script nonce="${nonce}">
	const vscode = acquireVsCodeApi(), SVG = "http://www.w3.org/2000/svg", WIDTH = 370, GAP = 30, LANE = 18, MARGIN = 24;
	const mapElement = document.getElementById("map"), notes = document.getElementById("notes"), ran = document.getElementById("ran");
	let state, caretLine;
	const saved = vscode.getState() || {}; ran.checked = saved.ran === true;
	ran.addEventListener("change", () => { vscode.setState({ ran: ran.checked }); draw(); });
	window.addEventListener("message", event => {
		const message = event.data;
		if (message.type === "map") { state = message; document.body.classList.remove("updating"); document.getElementById("file").textContent = message.file; draw(); }
		else if (message.type === "updating") document.body.classList.add("updating");
		else if (message.type === "caret") { caretLine = message.line; markCaret(true); }
		else if (message.type === "closed") { document.body.classList.add("updating"); notes.replaceChildren(note("This program has been closed. Open it and run KAIJU N Map again.", "warning")); }
	});
	vscode.postMessage({ type: "ready" });

	function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
	function svgElement(tag, attributes) { const node = document.createElementNS(SVG, tag); for (const name of Object.keys(attributes)) node.setAttribute(name, attributes[name]); return node; }
	function number(value, open) { return value.toLocaleString("en-US") + (open ? "+" : ""); }
	function times(value, open) { return number(value, open) + "×"; }
	function go(line) { vscode.postMessage({ type: "go", line, version: state.version }); }
	function activate(node, line, label) {
		node.tabIndex = 0; node.setAttribute("role", "button"); node.setAttribute("aria-label", label + ", go to line " + (line + 1));
		node.addEventListener("click", event => { event.stopPropagation(); go(line); });
		node.addEventListener("keydown", event => { if (event.key !== "Enter" && event.key !== " ") return; event.preventDefault(); event.stopPropagation(); go(line); });
	}
	function lineLink(line, label) { const link = element("button", "link", label || ("line " + (line + 1))); link.addEventListener("click", () => { go(line); const block = state && state.map.blocks.find(item => line >= item.line && line <= item.endLine); const node = block && mapElement.querySelector('.block[data-id="' + block.id + '"]'); if (node) node.scrollIntoView({ block: "center" }); }); return link; }
	function note(text, className, line) { const node = element("div", "note " + (className || "")); if (line === undefined) node.textContent = text; else node.append("Trace stopped at ", lineLink(line), ": " + text); return node; }
	function loopNote(loop) {
		const node = element("div", "note warning");
		node.append("Stopped loop: ");
		const blocks = loop.blocks || [];
		blocks.forEach((block, index) => { if (index) node.append(" → "); node.append(lineLink(block.line, block.name)); });
		if (blocks.length) node.append(" → " + blocks[0].name + " ↻");
		node.append(" (jumps back at ", lineLink(loop.back), " → ", lineLink(loop.top), ").");
		return node;
	}

	function drawNotes(map) {
		const list = [];
		document.body.classList.toggle("has-loop", Boolean(map.cutShort && map.cutShort.loop));
		if (!map.traced) list.push(note("Waiting for Trace: nothing is counted yet."));
		if (map.cutShort) {
			list.push(note(map.cutShort.message + " Code after it may not have been reached.", "warning", map.cutShort.line));
			if (map.cutShort.loop) list.push(loopNote(map.cutShort.loop));
		}
		if (map.assumed.length) list.push(note("Read as 0, because the program doesn't set them: " + map.assumed.join(", ") + "."));
		if (map.assumedEmpty.length) list.push(note("System variables KAIJU doesn't know, read as empty: " + map.assumedEmpty.join(", ") + "."));
		if (map.hiddenLabels) list.push(note(number(map.hiddenLabels) + " N numbers that aren't jumped to, commented or a tool change are left out."));
		notes.replaceChildren(...list);
	}

	function rowText(row) {
		if (row.kind === "goto") {
			if (row.computed) return ["→ " + (row.names.join(", ") || "?"), (row.condition ? "if " + row.condition + ", " : "") + "from GOTO " + row.computed];
			return ["→ " + row.target + (row.missing ? " doesn't exist" : ""), row.condition ? "if " + row.condition : "always"];
		}
		if (row.kind === "call") return ["⇄ " + (row.names.join(", ") || row.target), "call"];
		if (row.kind === "while") return [row.condition ? "↻ WHILE" : "↻ DO", row.condition];
		return [row.kind === "end" ? "↩ " + row.text : "⤵ " + row.text, ""];
	}

	function makeRow(row, map) {
		const node = element("div", "row" + (row.inStopLoop ? " in-loop" : "")), [title, why] = rowText(row);
		node.append(element("span", row.missing ? "missing" : "", title), element("span", "why", why));
		const count = !map.traced ? "" : row.kind === "while" ? number(row.count, row.open) + (row.count === 1 ? " pass" : " passes") : row.count ? times(row.count, row.open) : row.skipped ? "skipped, not found" : map.cutShort ? "not reached or taken" : row.kind === "call" ? "not run" : "not taken";
		node.append(element("span", "times", count));
		activate(node, row.line, title);
		return node;
	}

	function makeBlock(block, map) {
		const node = element("div", "block" + (map.traced && !block.runs ? " unrun" : "") + (block.inStopLoop ? " in-loop" : ""));
		if (block.color) node.style.setProperty("--tool", block.color);
		const head = element("div", "head");
		head.append(element("span", "name", block.name), element("span", "comment", block.comment));
		if (map.traced) {
			const runs = element("span", "runs", block.runs ? "ran " + times(block.runs, block.open) : map.cutShort ? "not reached" : "never ran");
			if (block.perEntry) runs.title = "Entered " + times(block.perEntry.entries) + " from outside its loop: " + (Number.isInteger(block.perEntry.each) ? "" : "about ") + number(Math.round(block.perEntry.each * 10) / 10) + " runs each time";
			head.append(runs);
		}
		const ends = block.ends.map(kind => kind === "alarm" ? "Alarm" : "Program end");
		node.append(head, element("div", "sub", [...block.tools, "lines " + (block.line + 1) + "–" + (block.endLine + 1), ...ends].join("  ·  ")));
		activate(node, block.line, block.name + " " + block.comment);
		node.addEventListener("mouseenter", () => focusBlock(block.id)); node.addEventListener("mouseleave", () => focusBlock());
		return node;
	}

	function draw() {
		if (!state) return;
		const map = state.map;
		drawNotes(map);
		const onlyRan = ran.checked && map.traced, blocks = map.blocks.filter(block => !onlyRan || block.runs);
		if (!blocks.length) { mapElement.style.cssText = "padding: 0 14px"; mapElement.replaceChildren(element("p", "", "There are no N codes to map in this program.")); return; }
		mapElement.style.cssText = "";
		const placed = new Map();
		for (const block of blocks) {
			const node = makeBlock(block, map), rows = new Map();
			for (const row of block.rows) if (!onlyRan || row.count) { const rowNode = makeRow(row, map); node.append(rowNode); rows.set(row, rowNode); }
			node.style.width = WIDTH + "px"; node.dataset.id = block.id; placed.set(block.id, { block, node, rows, index: placed.size });
		}
		// Measure everything in one go, then place.
		mapElement.replaceChildren(...[...placed.values()].map(item => item.node));
		for (const item of placed.values()) { item.height = item.node.offsetHeight; item.rowY = new Map([...item.rows].map(([row, node]) => [row, node.offsetTop + node.offsetHeight / 2])); }
		let top = 0;
		for (const item of placed.values()) { item.top = top; top += item.height + GAP; }
		const arrows = [];
		for (const item of placed.values()) for (const [row, offset] of item.rowY) for (const edge of row.edges) {
			const target = placed.get(edge.to);
			if (target && !(onlyRan && !edge.count)) arrows.push({ from: item, to: target, y1: item.top + offset, count: edge.count, back: target.index <= item.index, inStopLoop: Boolean(edge.inStopLoop) });
		}
		const lanes = { true: assignLanes(arrows.filter(arrow => arrow.back)), false: assignLanes(arrows.filter(arrow => !arrow.back)) };
		const left = MARGIN + lanes.true * LANE + MARGIN, width = left + WIDTH + MARGIN + lanes.false * LANE + MARGIN;
		for (const item of placed.values()) { item.node.style.left = left + "px"; item.node.style.top = item.top + "px"; }
		mapElement.style.width = width + "px"; mapElement.style.height = top + "px";
		mapElement.append(drawArrows(placed, arrows, left, width, top));
		markCaret(false);
	}

	// Shortest arrows innermost; arrows in one lane never overlap.
	function assignLanes(arrows) {
		const arrivals = new Map(), lanes = [];
		for (const arrow of arrows) { const index = arrivals.get(arrow.to) || 0; arrivals.set(arrow.to, index + 1); arrow.y2 = arrow.to.top + Math.min(12 + index * 8, Math.max(12, arrow.to.height - 8)); }
		arrows.sort((a, b) => Math.abs(a.y1 - a.y2) - Math.abs(b.y1 - b.y2));
		for (const arrow of arrows) {
			const low = Math.min(arrow.y1, arrow.y2) - 6, high = Math.max(arrow.y1, arrow.y2) + 6;
			let lane = lanes.findIndex(spans => spans.every(([from, to]) => high <= from || low >= to));
			if (lane < 0) lane = lanes.push([]) - 1;
			lanes[lane].push([low, high]); arrow.lane = lane;
		}
		return lanes.length;
	}

	function drawArrows(placed, arrows, left, width, height) {
		const svg = svgElement("svg", { width, height, "aria-hidden": "true" }), defs = svgElement("defs", {});
		const colors = { forward: "var(--forward)", back: "var(--back)", plain: "var(--plain)", loop: "var(--loop)" };
		for (const name of Object.keys(colors)) { const marker = svgElement("marker", { id: "head-" + name, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 8, markerHeight: 8, markerUnits: "userSpaceOnUse", orient: "auto" }), tip = svgElement("path", { d: "M0 0L8 4L0 8z" }); tip.style.fill = colors[name]; marker.append(tip); defs.append(marker); }
		svg.append(defs);
		const add = (d, name, strokeWidth, dashed, from, to) => { const path = svgElement("path", { d, fill: "none", "stroke-width": strokeWidth, "marker-end": "url(#head-" + name + ")" }); path.style.stroke = colors[name]; if (dashed) path.setAttribute("stroke-dasharray", "5 4"); path.dataset.from = from; path.dataset.to = to; svg.append(path); };
		for (const item of placed.values()) {
			const next = item.block.next && placed.get(item.block.next.to);
			if (next && next.index === item.index + 1 && item.block.next.count) add("M" + (left + WIDTH / 2) + " " + (item.top + item.height) + "V" + (next.top - 1), item.block.next.inStopLoop ? "loop" : "plain", item.block.next.inStopLoop ? 2.5 : 1.5, false, item.block.id, next.block.id);
		}
		for (const arrow of [...arrows.filter(item => !item.inStopLoop), ...arrows.filter(item => item.inStopLoop)]) {
			const side = arrow.back ? -1 : 1, edge = arrow.back ? left : left + WIDTH, x = edge + side * (MARGIN + arrow.lane * LANE), turn = arrow.y2 > arrow.y1 ? 1 : -1, radius = Math.min(7, Math.abs(arrow.y2 - arrow.y1) / 2);
			const d = "M" + edge + " " + arrow.y1 + "H" + (x - side * radius) + "Q" + x + " " + arrow.y1 + " " + x + " " + (arrow.y1 + turn * radius) + "V" + (arrow.y2 - turn * radius) + "Q" + x + " " + arrow.y2 + " " + (x - side * radius) + " " + arrow.y2 + "H" + (edge + side);
			const name = arrow.inStopLoop ? "loop" : state.map.traced && !arrow.count ? "plain" : arrow.back ? "back" : "forward";
			add(d, name, arrow.inStopLoop ? 2.5 : arrow.count ? 1.5 + Math.min(2, Math.log2(arrow.count) * .5) : 1.2, state.map.traced && !arrow.count && !arrow.inStopLoop, arrow.from.block.id, arrow.to.block.id);
		}
		return svg;
	}

	function focusBlock(id) {
		const near = new Set([String(id)]);
		for (const path of mapElement.querySelectorAll("path[data-from]")) { const shown = id === undefined || path.dataset.from === String(id) || path.dataset.to === String(id); path.classList.toggle("dim", !shown); if (shown) { near.add(path.dataset.from); near.add(path.dataset.to); } }
		for (const node of mapElement.querySelectorAll(".block")) node.classList.toggle("dim", id !== undefined && !near.has(node.dataset.id));
	}

	function markCaret(scroll) {
		if (!state || caretLine === undefined) return;
		const block = state.map.blocks.find(item => caretLine >= item.line && caretLine <= item.endLine);
		for (const node of mapElement.querySelectorAll(".block")) { const here = Boolean(block) && node.dataset.id === String(block.id); node.classList.toggle("here", here); if (here && scroll) node.scrollIntoView({ block: "nearest" }); }
	}
	</script></body></html>`;
	return localizeWebviewHtml(html, WEBVIEW_STRINGS, vscode.l10n.bundle);
}

module.exports = { renderNMapHtml };
