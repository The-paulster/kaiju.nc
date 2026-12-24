// Role: the game-style keybinding table on the machine page. One row per KAIJU
// function; you type the code the machine uses. Taking a code another
// function had moves it (with Undo), a reference column shows the FANUC / ISO
// default, and rows can be reset. Editing a machine that uses a built-in
// profile gives it its own copy of the bindings. The client function is
// injected into the page as real code, never run in Node.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const {
	G_CODE_OPERATIONS,
	G_CODE_OPERATION_DEFINITIONS,
	CODE_NAME_LENGTH,
	WORK_OFFSET_WRITE_RULES,
	STANDARD_WORK_OFFSET_TARGETS,
	getBuiltInGCodeDialectProfiles
} = require("../MetaGCodeDialect");
const { getCannedCycles } = require("../MetaCannedCycles");

const REFERENCE_PROFILE_ID = "fanucIso";

function serializeBindingTable(table) {
	return Object.fromEntries(Object.keys(G_CODE_OPERATION_DEFINITIONS).map(operation => {
		const binding = table && table[operation];
		return [operation, binding ? {
			letter: binding.letter || "G",
			code: binding.code,
			requiredWords: [...(binding.requiredWords || [])],
			argumentWord: binding.argumentWord,
			workOffsetWrite: binding.workOffsetWrite,
			toolOffsetWrite: binding.toolOffsetWrite
		} : null];
	}));
}

function serializeProfile(profile, builtIn) {
	return {
		id: profile.id,
		label: profile.label,
		description: profile.description || "",
		builtIn,
		bindings: { mill: serializeBindingTable(profile.bindings.mill), lathe: serializeBindingTable(profile.bindings.lathe) }
	};
}

// Everything the client needs, as plain JSON.
function getBindingTableData() {
	return {
		referenceProfileId: REFERENCE_PROFILE_ID,
		coordinateSetting: G_CODE_OPERATIONS.COORDINATE_SETTING,
		workOffsetRules: WORK_OFFSET_WRITE_RULES,
		workOffsetTargets: STANDARD_WORK_OFFSET_TARGETS,
		operations: Object.fromEntries(Object.entries(G_CODE_OPERATION_DEFINITIONS).map(([operation, definition]) => [operation, {
			label: localizeMetaText(definition.label, vscode.l10n.bundle) || operation,
			latheLabel: localizeMetaText(definition.latheLabel, vscode.l10n.bundle),
			wordLetter: definition.wordLetter || "G",
			argumentWord: definition.argumentWord,
			cycleId: definition.cycleId,
			mode: definition.mode,
			support: definition.support,
			sharesCodeWith: definition.sharesCodeWith,
			ownFile: definition.ownFile,
			missing: Boolean(definition.missingReason)
		}])),
		codeNameLength: CODE_NAME_LENGTH,
		cycles: getCannedCycles().map(({ id, label, mode, commonCode, support }) => ({ id, label: localizeMetaText(label, vscode.l10n.bundle), mode, commonCode, support })),
		builtIns: getBuiltInGCodeDialectProfiles().map(profile => serializeProfile(profile, true))
	};
}

const BINDING_TABLE_STYLES = `
.binding-tools { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:6px 0 10px; }
.binding-tools input[type=search] { max-width:260px; }
.binding-source { color:var(--vscode-descriptionForeground); margin:4px 0 8px; }
.binding-table { width:100%; border-collapse:collapse; }
.binding-table th, .binding-table td { text-align:left; padding:5px 6px; border-bottom:1px solid var(--vscode-panel-border); vertical-align:middle; }
.binding-table th { font-weight:600; color:var(--vscode-descriptionForeground); }
.binding-table { table-layout:fixed; }
.binding-table th:nth-child(2), .binding-table td:nth-child(2) { width:7.5rem; }
.binding-table th:nth-child(3), .binding-table td:nth-child(3) { width:30%; }
.binding-table th:nth-child(4), .binding-table td:nth-child(4) { width:5.5rem; color:var(--vscode-descriptionForeground); }
.binding-table th:nth-child(5), .binding-table td:nth-child(5) { width:4.2rem; }
.fn-name { font-weight:600; overflow-wrap:anywhere; }
.fn-meta { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-top:2px; font-size:.85em; }
.binding-table tr.changed td:first-child { box-shadow: inset 3px 0 0 var(--vscode-charts-orange, #d18616); }
.binding-table input.binding-input { font-family:var(--vscode-editor-font-family, monospace); }
.binding-table input.binding-input::placeholder { font-style:italic; }
.support-badge { display:inline-block; padding:0 6px; border-radius:8px; font-size:.95em; white-space:nowrap; border:1px solid var(--vscode-panel-border); color:var(--vscode-descriptionForeground); }
.binding-table .binding-group td { padding-top:1rem; opacity:.75; }
.support-badge.recognised { border-color:#ffa24c; color:#ffa24c; }
.changed-dot { color:var(--vscode-charts-orange, #d18616); margin-left:4px; }
.binding-notice { margin:6px 0; min-height:1.4em; } .binding-notice.error { color:var(--vscode-errorForeground); }
.binding-notice button { margin-left:6px; }
.binding-mode-tabs button.primary { outline:1px solid var(--vscode-focusBorder); }
.binding-table tr.binding-detail td { border-top:0; padding-top:0; }
.offset-fields { display:flex; gap:14px; flex-wrap:wrap; align-items:center; padding:2px 0 4px 14px; color:var(--vscode-descriptionForeground); }
.offset-fields label { display:flex; gap:6px; align-items:center; }
.offset-fields input { width:17rem; font-family:var(--vscode-editor-font-family, monospace); }
.offset-fields input.tool-offset-input { width:4rem; }
`;

function renderBindingTablePanes({ beforeCycles = "" } = {}) {
	const pane = (id, title, help, before = "") => `<div id="${id}Pane" role="tabpanel" aria-labelledby="${id}Tab" hidden>
${before}<h2>${title}</h2>
<p class="help">${help}</p>
<p class="binding-source" data-binding-source></p>
<div class="binding-tools"><input type="search" data-binding-search placeholder="Search by name or code, e.g. G92 or thread" aria-label="Search ${title.toLowerCase()}">
<span class="binding-mode-tabs" data-binding-modes hidden><button type="button" data-binding-mode="mill">Mill</button><button type="button" data-binding-mode="lathe">Lathe</button></span>
<button type="button" data-binding-reset-all>Reset ${title.toLowerCase()} to defaults</button></div>
<div class="binding-notice" data-binding-notice role="status" aria-live="polite"></div>
<table class="binding-table"><thead><tr><th>Function</th><th title="The code this machine uses; empty means not on this machine">Code</th><th title="What Sense calls this code on this machine; empty keeps the name shown in grey">Name</th><th title="The FANUC / ISO default, for comparison">Default</th><th></th></tr></thead><tbody id="${id}Body"></tbody></table>
</div>`;
	return pane("controls", "Controls",
		vscode.l10n.t("Like a game's controls menu: each row is something KAIJU understands, and you type the code your machine uses for it. Leave a cell empty if your machine doesn't have it; KAIJU then treats that code as not on this machine. Taking a code from another row moves it, and you can undo. {0} is what the bottom bar and Sense hovers call the code on this machine.", `<strong>${vscode.l10n.t("Name")}</strong>`))
		+ pane("cycles", "Cycles",
			vscode.l10n.t("Canned cycles and their codes. {0} cycles are drawn and timed move by move; {1} cycles are never drawn as moves, but aren't simulated yet. Each cycle's Codex page explains what KAIJU does. Bind the code your control uses for each behaviour. If none fits, {2}: a small macro and a card that explains its words.", `<strong>${vscode.l10n.t("Simulated")}</strong>`, `<strong>${vscode.l10n.t("Recognised")}</strong>`, `<a href="#" data-new-cycle="1">${vscode.l10n.t("make your own")}</a>`), beforeCycles);
}

// Client: runs in the webview. hooks = { data, getMachine(), getCodes(machine, forEdit),
// isLocked(), isBuiltIn(id), markDirty(), openCodex(topic), newCycle() }.
function bindingTableClient(hooks) {
	const data = hooks.data;
	const state = { controls: { search: "", mode: undefined }, cycles: { search: "", mode: undefined } };
	const panes = ["controls", "cycles"];
	// Each tab's Undo: { mode, rows }, the rows its last change replaced.
	const undo = {};
	let shownCodes;
	const paneEl = name => document.getElementById(name + "Pane");
	const part = (name, selector) => paneEl(name).querySelector(selector);
	const escapeHtml = text => String(text == null ? "" : text).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
	const copy = value => JSON.parse(JSON.stringify(value));
	const formatCode = code => Number.isInteger(Number(code)) ? String(Number(code)) : String(code);
	function formatBinding(binding) {
		if (!binding) return "";
		const write = binding.workOffsetWrite;
		const suffix = write ? " L" + write.l + " P" : binding.requiredWords && binding.requiredWords.length ? " " + binding.requiredWords.join(" ") : "";
		return (binding.letter || "G") + formatCode(binding.code) + suffix;
	}
	// What a G10 row writes. Field by field, because an edit can reorder the keys.
	const writeKey = binding => {
		const { workOffsetWrite: work, toolOffsetWrite: tool } = binding || {};
		return JSON.stringify([work && [work.l, work.rule, work.targets || data.workOffsetTargets], tool && [tool.l, tool.wearL, tool.radius, tool.direction]]);
	};
	const triggerKey = binding => binding ? (binding.letter || "G") + String(Number(binding.code)) : "";
	function parseBinding(value, operation, previous) {
		const text = String(value || "").trim();
		if (!text) return null;
		const letter = data.operations[operation].wordLetter || "G";
		if (operation === data.coordinateSetting) {
			const toolWrite = previous && previous.toolOffsetWrite ? { toolOffsetWrite: previous.toolOffsetWrite } : {};
			const write = /^G\s*(\d+(?:\.\d+)?)\s+L(\d+)\s+P$/i.exec(text);
			if (write) {
				const defaults = previous && previous.workOffsetWrite || { rule: "modal", targets: data.workOffsetTargets };
				if (toolWrite.toolOffsetWrite && [toolWrite.toolOffsetWrite.l, toolWrite.toolOffsetWrite.wearL].includes(Number(write[2]))) throw new Error("L" + write[2] + " already writes tool offsets. Use another L, or change the tool offset L below.");
				return Object.assign({ letter: "G", code: Number(write[1]), requiredWords: [], workOffsetWrite: Object.assign({}, defaults, { l: Number(write[2]) }) }, toolWrite);
			}
			const plain = /^G\s*(\d+(?:\.\d+)?)$/i.exec(text);
			if (!plain) throw new Error("Enter a G word, or a work-offset write such as G10 L2 P.");
			return Object.assign({ letter: "G", code: Number(plain[1]), requiredWords: [] }, toolWrite);
		}
		const match = /^([GM])\s*(\d+(?:\.\d+)?)\s*(?:([A-Z])\s*)?$/i.exec(text);
		if (!match || match[1].toUpperCase() !== letter) throw new Error("Type a " + letter + " code such as " + letter + (letter === "M" ? "98" : "68") + ", or leave the cell empty.");
		const companion = match[3] ? match[3].toUpperCase() : data.operations[operation].argumentWord;
		return { letter, code: Number(match[2]), requiredWords: companion ? [companion] : [], argumentWord: companion };
	}
	const reference = (mode, operation) => {
		const profile = data.builtIns.find(candidate => candidate.id === data.referenceProfileId) || data.builtIns[0];
		return profile ? profile.bindings[mode][operation] || null : null;
	};
	const modesFor = machine => machine.machineMode === "mill" ? ["mill"] : machine.machineMode === "auto" ? ["mill", "lathe"] : ["lathe"];
	const labelOf = (operation, mode) => mode === "lathe" && data.operations[operation].latheLabel || data.operations[operation].label || operation;
	const isCycleRow = operation => operation.startsWith("cycle.");
	// The cycles this machine has a code for come first. A row keeps its place while its code
	// is edited.
	let cycleOrder = {};
	function readCycleOrder(machine, codes, mode) {
		const key = machine.id + "|" + mode;
		if (cycleOrder.key !== key) cycleOrder = { key, own: operationsFor("cycles", mode).filter(operation => codes.bindings[mode][operation]) };
		return cycleOrder.own;
	}
	function operationsFor(pane, mode) {
		return Object.keys(data.operations).filter(operation => {
			const definition = data.operations[operation];
			if (definition.mode && definition.mode !== mode) return false;
			return pane === "cycles" ? isCycleRow(operation) : !isCycleRow(operation);
		});
	}
	function rowHtml(operation, codes, mode, editable, search) {
		const definition = data.operations[operation];
		const binding = codes.bindings[mode][operation];
		// A cycle whose files are gone matters only while the machine has a code for it.
		if (definition.missing && !binding) return "";
		const ref = reference(mode, operation);
		const changed = triggerKey(binding) !== triggerKey(ref) || (binding && ref && ((binding.requiredWords || []).join() !== (ref.requiredWords || []).join() || writeKey(binding) !== writeKey(ref)));
		const label = labelOf(operation, mode);
		const name = (hooks.getMachine().codeNames || {})[operation] || "";
		const haystack = (label + " " + name + " " + formatBinding(binding) + " " + formatBinding(ref) + " " + operation).toLowerCase();
		if (search && !haystack.includes(search)) return "";
		const support = definition.support
			? "<span class=\"support-badge" + (definition.support === "Recognised" ? " recognised" : "") + "\">" + escapeHtml(definition.support) + "</span>" : "";
		const codex = definition.cycleId ? "<a href=\"#\" class=\"codex-link\" data-codex=\"" + escapeHtml(definition.cycleId) + "\">" + (definition.ownFile ? "Open its files" : "Codex") + "</a>" : "";
		const meta = support || codex ? "<div class=\"fn-meta\">" + support + codex + "</div>" : "";
		return "<tr class=\"" + (changed ? "changed" : "") + "\"><td><div class=\"fn-name\">" + escapeHtml(label) + "</div>" + meta + "</td>"
			+ "<td><input class=\"binding-input\" data-operation=\"" + escapeHtml(operation) + "\" data-mode=\"" + mode + "\" value=\"" + escapeHtml(formatBinding(binding)) + "\""
			+ " placeholder=\"not on this machine\"" + (editable ? "" : " disabled") + " aria-label=\"" + escapeHtml(label) + " code\"></td>"
			+ "<td><input data-code-name=\"" + escapeHtml(operation) + "\" maxlength=\"" + data.codeNameLength + "\" value=\"" + escapeHtml(name) + "\" placeholder=\"" + escapeHtml(label) + "\""
			+ (editable ? "" : " disabled") + " aria-label=\"" + escapeHtml(label) + " name\"></td>"
			+ "<td>" + escapeHtml(formatBinding(ref) || "—") + (changed ? "<span class=\"changed-dot\" title=\"Changed from the FANUC / ISO default\">●</span>" : "") + "</td>"
			+ "<td>" + (changed && editable ? "<button type=\"button\" data-reset=\"" + escapeHtml(operation) + "\" data-mode=\"" + mode + "\">Reset</button>" : "") + "</td></tr>"
			+ (operation === data.coordinateSetting && binding ? offsetDetailHtml(binding, mode, editable) : "");
	}
	// The G10 work-offset write: which P value writes which work frame, and
	// whether a write replaces the offset or adds to it.
	// Under it, the tool-offset write: an empty L means this machine's format
	// isn't known.
	function offsetDetailHtml(binding, mode, editable) {
		const disabled = editable ? "" : " disabled";
		const write = binding.workOffsetWrite;
		const tool = binding.toolOffsetWrite;
		const toolField = (field, label, value, placeholder, aria) => "<label>" + label + " <input class=\"tool-offset-input\" data-tool-field=\"" + field + "\" data-mode=\"" + mode + "\""
			+ " value=\"" + escapeHtml(value) + "\" placeholder=\"" + placeholder + "\"" + disabled + " aria-label=\"" + aria + "\"></label>";
		const toolHtml = "<div class=\"offset-fields\"><span>Tool offsets</span>"
			+ toolField("l", "L", tool ? tool.l : "", "not known", "L value of a G10 tool offset write, such as 10; empty if not known")
			+ toolField("wearL", "Wear L", tool && tool.wearL !== undefined ? tool.wearL : "", "none", "L value of the same write for wear offsets, such as 11; empty if none")
			+ toolField("radius", "Nose radius", tool ? tool.radius : "", "R", "Letter carrying the tool nose radius")
			+ toolField("direction", "Tip direction", tool ? tool.direction : "", "Q", "Letter carrying the tool tip direction") + "</div>";
		if (!write) return "<tr class=\"binding-detail\"><td colspan=\"5\">" + toolHtml + "</td></tr>";
		const rules = Object.keys(data.workOffsetRules).map(key => "<option value=\"" + escapeHtml(key) + "\"" + (write.rule === key ? " selected" : "") + ">"
			+ escapeHtml(data.workOffsetRules[key]) + "</option>").join("");
		const targets = Object.keys(write.targets || data.workOffsetTargets).map(p => "P" + p + "=" + (write.targets || data.workOffsetTargets)[p]).join(", ");
		return "<tr class=\"binding-detail\"><td colspan=\"5\"><div class=\"offset-fields\">"
			+ "<label>Write rule <select data-offset-field=\"rule\" data-mode=\"" + mode + "\"" + disabled + ">" + rules + "</select></label>"
			+ "<label>P to work frame <input data-offset-field=\"targets\" data-mode=\"" + mode + "\" value=\"" + escapeHtml(targets) + "\""
			+ disabled + " aria-label=\"P values and the work frames they write, such as P1=G54, P2=G55\"></label></div>" + toolHtml + "</td></tr>";
	}
	// One field of the tool-offset write. Emptying L turns it off; emptying Wear L
	// drops only the wear form; anything typed with no L yet starts it at L10.
	function applyToolField(pane, mode, field, value) {
		const text = String(value || "").trim().toUpperCase();
		const codes = hooks.getCodes(hooks.getMachine(), true);
		const binding = codes.bindings[mode][data.coordinateSetting];
		if (!binding) return;
		if (field === "l" && !text) {
			delete binding.toolOffsetWrite;
		} else {
			const next = Object.assign({ l: 10, radius: "R", direction: "Q" }, binding.toolOffsetWrite);
			if (field === "l") {
				if (!/^\d+$/.test(text)) throw new Error("The tool offset L is a whole number such as 10, or empty if not known.");
				next.l = Number(text);
			} else if (field === "wearL") {
				if (!text) delete next.wearL;
				else if (!/^\d+$/.test(text)) throw new Error("The wear L is a whole number such as 11, or empty if none.");
				else next.wearL = Number(text);
			} else {
				if (!/^[A-Z]$/.test(text) || "GMNOPL".includes(text)) throw new Error("Use one letter other than G, M, N, O, P or L.");
				next[field] = text;
			}
			if (next.radius === next.direction) throw new Error("Nose radius and tip direction need different letters.");
			if (next.wearL === next.l) throw new Error("The wear L must differ from the tool offset L.");
			for (const l of [next.l, next.wearL]) {
				if (binding.workOffsetWrite && binding.workOffsetWrite.l === l) throw new Error("L" + l + " already writes work offsets. Use another L.");
			}
			binding.toolOffsetWrite = next;
		}
		dropReplacedUndo(pane, mode, [data.coordinateSetting]);
		hooks.markDirty();
		render();
		noticeFor(pane, binding.toolOffsetWrite ? "G10 tool offset write changed." : "G10 tool offset write turned off.");
	}
	function parseOffsetTargets(value) {
		const targets = {};
		for (const pair of String(value || "").split(",")) {
			const match = /^P([1-9]\d*)\s*=\s*(G5[4-9])$/i.exec(pair.trim());
			if (!match || Object.prototype.hasOwnProperty.call(targets, match[1])) {
				throw new Error("Use distinct P values mapped to G54 through G59, for example P1=G54, P2=G55.");
			}
			targets[match[1]] = match[2].toUpperCase();
		}
		return targets;
	}
	function applyOffsetField(pane, mode, field, value) {
		if (field === "rule" && !Object.prototype.hasOwnProperty.call(data.workOffsetRules, value)) throw new Error("Choose one of the listed write rules.");
		const parsed = field === "targets" ? parseOffsetTargets(value) : value;
		const codes = hooks.getCodes(hooks.getMachine(), true);
		const binding = codes.bindings[mode][data.coordinateSetting];
		if (!binding || !binding.workOffsetWrite) return;
		binding.workOffsetWrite = Object.assign({}, binding.workOffsetWrite, { [field]: parsed });
		dropReplacedUndo(pane, mode, [data.coordinateSetting]);
		hooks.markDirty();
		render();
		noticeFor(pane, field === "rule" ? "G10 write rule changed." : "G10 P map changed.");
	}
	function noticeFor(pane, text, isError, undoRows) {
		undo[pane] = undoRows;
		const node = part(pane, "[data-binding-notice]");
		node.classList.toggle("error", Boolean(isError));
		node.textContent = text || "";
		if (undoRows) {
			const button = document.createElement("button");
			button.type = "button"; button.textContent = "Undo"; button.setAttribute("data-undo", "1");
			node.append(button);
		}
	}
	function render() {
		const machine = hooks.getMachine();
		const codes = hooks.getCodes(machine, false);
		// Notices are about one machine's codes.
		const shown = machine.id + "|" + machine.gCodeDialectId;
		if (shown !== shownCodes) clearNotices();
		shownCodes = shown;
		const editable = !hooks.isLocked() && !hooks.isBuiltIn(machine.id);
		for (const pane of panes) {
			const modes = modesFor(machine);
			if (!modes.includes(state[pane].mode)) state[pane].mode = modes[0];
			const modeTabs = part(pane, "[data-binding-modes]");
			modeTabs.hidden = modes.length < 2;
			for (const button of modeTabs.querySelectorAll("[data-binding-mode]")) button.classList.toggle("primary", button.getAttribute("data-binding-mode") === state[pane].mode);
			part(pane, "[data-binding-source]").textContent = hooks.isBuiltIn(machine.id)
				? machine.label + " uses the built-in bindings. Add or choose your own machine to change them."
				: codes.unavailable ? machine.label + "'s codes are unavailable. Choose its built-in codes on the Machine tab, or change a code to start from " + codes.label + " (shown here)."
				: codes.builtIn ? "Using the built-in " + codes.label + " bindings. Changing a code gives " + machine.label + " its own."
					: machine.label + " has its own bindings, based on " + codes.label + ".";
			part(pane, "[data-binding-reset-all]").disabled = !editable;
			const search = state[pane].search;
			const toRows = operations => operations.map(operation => rowHtml(operation, codes, state[pane].mode, editable, search)).join("");
			const operations = operationsFor(pane, state[pane].mode);
			const own = pane === "cycles" ? readCycleOrder(machine, codes, state[pane].mode) : operations;
			const first = toRows(operations.filter(operation => own.includes(operation)));
			const others = toRows(operations.filter(operation => !own.includes(operation)));
			const rows = first + (first && others ? "<tr class=\"binding-group\"><td colspan=\"5\">Other cycles. Type your machine's code to use one.</td></tr>" : "") + others;
			document.getElementById(pane + "Body").innerHTML = rows || "<tr><td colspan=\"5\" class=\"help\">Nothing matches “" + escapeHtml(search) + "”.</td></tr>";
		}
	}
	function clearNotices() {
		for (const pane of panes) noticeFor(pane, "");
	}
	// An edit of a row the other tab's Undo would bring back takes that Undo away.
	function dropReplacedUndo(pane, mode, operations) {
		for (const other of panes) {
			if (other !== pane && undo[other] && undo[other].mode === mode && operations.some(operation => operation in undo[other].rows)) noticeFor(other, "");
		}
	}
	// Puts rows in the machine's table. A code belongs to one function, so a row
	// elsewhere that has one of these codes is cleared. Returns the names of the cleared
	// rows, and every changed row as it was.
	function setRows(pane, mode, rows) {
		const table = hooks.getCodes(hooks.getMachine(), true).bindings[mode];
		const before = {}, cleared = [];
		for (const operation of Object.keys(rows)) {
			before[operation] = table[operation];
			table[operation] = rows[operation];
		}
		for (const [operation, binding] of Object.entries(rows)) {
			if (!binding) continue;
			for (const [other, otherBinding] of Object.entries(table)) {
				if (other in rows || triggerKey(otherBinding) !== triggerKey(binding) || data.operations[other].sharesCodeWith === operation) continue;
				before[other] = otherBinding;
				table[other] = null;
				cleared.push(labelOf(other, mode));
			}
		}
		dropReplacedUndo(pane, mode, Object.keys(before));
		hooks.markDirty();
		render();
		return { cleared, undoRows: { mode, rows: before } };
	}
	function applyBinding(pane, mode, operation, binding) {
		const { cleared, undoRows } = setRows(pane, mode, { [operation]: binding });
		if (cleared.length) noticeFor(pane, formatBinding(binding) + " moved from " + cleared.join(", ") + " to " + labelOf(operation, mode) + ".", false, undoRows);
		else noticeFor(pane, "");
	}
	for (const pane of panes) {
		const root = paneEl(pane);
		root.addEventListener("change", event => {
			const toolField = event.target && event.target.getAttribute ? event.target.getAttribute("data-tool-field") : null;
			if (toolField) {
				try {
					applyToolField(pane, event.target.getAttribute("data-mode"), toolField, event.target.value);
				} catch (error) {
					render();
					noticeFor(pane, error.message, true);
				}
				return;
			}
			const field = event.target && event.target.getAttribute ? event.target.getAttribute("data-offset-field") : null;
			if (field) {
				try {
					applyOffsetField(pane, event.target.getAttribute("data-mode"), field, event.target.value);
				} catch (error) {
					render();
					noticeFor(pane, error.message, true);
				}
				return;
			}
			const named = event.target && event.target.getAttribute ? event.target.getAttribute("data-code-name") : null;
			if (named) {
				const machine = hooks.getMachine();
				machine.codeNames = Object.assign({}, machine.codeNames, { [named]: event.target.value.trim() });
				if (!machine.codeNames[named]) delete machine.codeNames[named];
				hooks.markDirty();
				return;
			}
			const input = event.target.closest ? event.target.closest(".binding-input") : undefined;
			if (!input) return;
			const operation = input.getAttribute("data-operation");
			const mode = input.getAttribute("data-mode");
			try {
				const codes = hooks.getCodes(hooks.getMachine(), false);
				applyBinding(pane, mode, operation, parseBinding(input.value, operation, codes.bindings[mode][operation]));
			} catch (error) {
				noticeFor(pane, error.message, true);
				render();
			}
		});
		root.addEventListener("click", event => {
			const target = event.target;
			if (!target || !target.getAttribute) return;
			if (target.getAttribute("data-undo") && undo[pane]) {
				const { cleared } = setRows(pane, undo[pane].mode, undo[pane].rows);
				noticeFor(pane, "Undone." + (cleared.length ? " This cleared " + cleared.join(", ") + "." : ""));
			} else if (target.getAttribute("data-reset")) {
				const operation = target.getAttribute("data-reset");
				const mode = target.getAttribute("data-mode");
				applyBinding(pane, mode, operation, copy(reference(mode, operation)));
			} else if (target.hasAttribute && target.hasAttribute("data-binding-reset-all")) {
				const mode = state[pane].mode;
				const { cleared, undoRows } = setRows(pane, mode, Object.fromEntries(operationsFor(pane, mode).map(operation => [operation, copy(reference(mode, operation))])));
				noticeFor(pane, "Reset to the FANUC / ISO defaults." + (cleared.length ? " This cleared " + cleared.join(", ") + " on the " + (pane === "cycles" ? "Controls" : "Cycles") + " tab." : ""), false, undoRows);
			} else if (target.getAttribute("data-binding-mode")) {
				state[pane].mode = target.getAttribute("data-binding-mode");
				render();
			} else if (target.getAttribute("data-codex")) {
				event.preventDefault();
				hooks.openCodex(target.getAttribute("data-codex"));
			} else if (target.getAttribute("data-new-cycle")) {
				event.preventDefault();
				hooks.newCycle();
			}
		});
		part(pane, "[data-binding-search]").addEventListener("input", event => {
			state[pane].search = String(event.target.value || "").trim().toLowerCase();
			render();
		});
	}
	return { render, clearNotices, parseBinding, formatBinding, parseOffsetTargets };
}

module.exports = { getBindingTableData, serializeProfile, BINDING_TABLE_STYLES, renderBindingTablePanes, bindingTableClient, REFERENCE_PROFILE_ID };
