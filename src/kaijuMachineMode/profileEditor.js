// Role: own the editable G-code profile/keybinding-table webview. Profile
// validation and interpretation remain in MetaGCodeDialect.
const vscode = require("vscode");
const {
	G_CODE_OPERATIONS,
	G_CODE_OPERATION_DEFINITIONS,
	STANDARD_WORK_OFFSET_TARGETS,
	WORK_OFFSET_WRITE_RULES,
	getGCodeDialectProfiles,
	getGCodeDialectProfile,
	getBuiltInGCodeDialectProfiles,
	setCustomGCodeDialectProfiles,
	normalizeCustomGCodeDialectProfiles
} = require("../MetaGCodeDialect");
const { setGCodeDialect, getProfileConfigurationTarget, notifyMachineProfilesChanged } = require("../MetaMachineMode");

const { getCannedCycles, getCannedCycle } = require("../MetaCannedCycles");

const CUSTOM_PROFILES_SETTING = "customProfiles";
let profilesPanel;
let profilesPanelDocument;

function registerGCodeProfileEditor(context) {
	context.subscriptions.push(vscode.commands.registerCommand("kaijuNC.gCodeDialect.manage", async () => {
		const editor = vscode.window.activeTextEditor;
		if (!editor || editor.document.languageId !== "gcode") {
			vscode.window.showWarningMessage("Open a G-code document before editing G-code profiles.");
			return;
		}
		await showGCodeProfileEditor(editor.document);
	}));
}

function reloadConfiguredGCodeDialectProfiles(document) {
	const configured = vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", document ? document.uri : null).get(CUSTOM_PROFILES_SETTING, []);
	try {
		setCustomGCodeDialectProfiles(configured);
		return undefined;
	} catch (error) {
		// Keep independently valid controllers available when another entry is bad.
		const valid = [];
		for (const entry of Array.isArray(configured) ? configured : []) {
			try { normalizeCustomGCodeDialectProfiles([...valid, entry]); valid.push(entry); } catch {}
		}
		setCustomGCodeDialectProfiles(valid);
		return error instanceof Error ? error.message : String(error);
	}
}

async function showGCodeProfileEditor(document) {
	if (!document) return;
	profilesPanelDocument = document;
	const loadError = reloadConfiguredGCodeDialectProfiles(document);
	if (!profilesPanel) {
		profilesPanel = vscode.window.createWebviewPanel("kaijuGCodeProfiles", "KAIJU G-code Profiles", vscode.ViewColumn.Beside, { enableScripts: true });
		profilesPanel.onDidDispose(() => { profilesPanel = undefined; profilesPanelDocument = undefined; });
		profilesPanel.webview.onDidReceiveMessage(async message => {
			if (message && message.type === "openCycleCodex") {
				if (message.topic === "cannedCycles" || getCannedCycle(message.topic)) await vscode.commands.executeCommand("kaijuNC.codex", message.topic);
				return;
			}
			if (!message || !["saveGCodeProfiles", "useGCodeProfile"].includes(message.type)) return;
			const targetDocument = profilesPanelDocument;
			try {
				if (!targetDocument) throw new Error("The profile editor no longer has an associated G-code document. Reopen it and try again.");
				const profiles = normalizeCustomGCodeDialectProfiles(message.profiles);
				const config = vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", targetDocument.uri);
				const serialized = serializeProfiles(profiles);
				await config.update(CUSTOM_PROFILES_SETTING, serialized, getProfileConfigurationTarget(config, CUSTOM_PROFILES_SETTING));
				const loadError = reloadConfiguredGCodeDialectProfiles(targetDocument);
				if (loadError) throw new Error(loadError);
				const effectiveConfig = vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", targetDocument.uri);
				const effective = serializeProfiles(normalizeCustomGCodeDialectProfiles(effectiveConfig.get(CUSTOM_PROFILES_SETTING, [])));
				if (JSON.stringify(effective) !== JSON.stringify(serialized)) throw new Error("Saved profiles are overridden by another Settings layer. Review Workspace and language-specific Settings.");
				notifyMachineProfilesChanged();
				if (message.type === "useGCodeProfile") {
					const selected = getGCodeDialectProfile(message.profileId);
					await setGCodeDialect(targetDocument, selected.id);
					await renderGCodeProfileEditor(targetDocument, undefined, `Profile set to ${selected.label}.`);
				} else {
					await renderGCodeProfileEditor(targetDocument, undefined, "Profiles saved.");
				}
			} catch (error) {
				profilesPanel.webview.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
			}
		});
	} else {
		profilesPanel.reveal(vscode.ViewColumn.Beside);
	}
	await renderGCodeProfileEditor(document, loadError);
}

async function renderGCodeProfileEditor(document, loadError, notice) {
	if (!profilesPanel) return;
	const builtInIds = new Set(getBuiltInGCodeDialectProfiles().map(profile => profile.id));
	const profiles = getGCodeDialectProfiles().map(profile => Object.assign(serializeProfile(profile), { builtIn: builtInIds.has(profile.id) }));
	const current = getCurrentDialectId(document);
	const config = vscode.workspace.getConfiguration("kaijuNC.gCodeDialect", document.uri);
	const inspected = config.inspect?.(CUSTOM_PROFILES_SETTING);
	const scope = inspected?.workspaceFolderValue !== undefined ? "Workspace Folder" : inspected?.workspaceValue !== undefined ? "Workspace" : "User";
	profilesPanel.webview.html = renderGCodeProfilesHtml(profiles, current, loadError, notice, scope);
}

function getCurrentDialectId(document) {
	try {
		return require("../MetaMachineMode").getMachineModeForDocument(document).gCodeDialectId;
	} catch {
		return "fanucIso";
	}
}

function serializeProfiles(profiles) {
	return profiles.map(serializeProfile);
}

function serializeProfile(profile) {
	return {
		id: profile.id,
		label: profile.label,
		description: profile.description || "",
		bindings: {
			mill: serializeBindingTable(profile.bindings && profile.bindings.mill),
			lathe: serializeBindingTable(profile.bindings && profile.bindings.lathe)
		}
	};
}

function serializeBindingTable(table) {
	return Object.fromEntries(Object.keys(G_CODE_OPERATION_DEFINITIONS).map(operation => {
		const binding = table && table[operation];
		return [operation, binding ? {
			letter: binding.letter || "G",
			code: binding.code,
			requiredWords: [...(binding.requiredWords || [])],
			argumentWord: binding.argumentWord,
			workOffsetWrite: binding.workOffsetWrite
		} : null];
	}));
}

function renderGCodeProfilesHtml(profiles, currentProfileId, loadError, notice, scope = "User") {
	const nonce = makeWebviewNonce();
	const initialData = JSON.stringify({
		profiles, currentProfileId, operations: G_CODE_OPERATION_DEFINITIONS,
		coordinateSetting: G_CODE_OPERATIONS.COORDINATE_SETTING,
		workOffsetTargets: STANDARD_WORK_OFFSET_TARGETS, workOffsetRules: WORK_OFFSET_WRITE_RULES,
		cycles: getCannedCycles().map(({ id, label, mode, commonCode, support }) => ({ id, label, mode, commonCode, support })),
		loadError, notice
	}).replace(/</g, "\\u003c");
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>KAIJU G-code Profiles</title>
<style>
	:root { color-scheme: dark light; }
	body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); margin: 0; }
	main { display: grid; grid-template-columns: minmax(13rem, 22rem) minmax(34rem, 1fr); height: 100vh; }
	aside { border-right: 1px solid var(--vscode-panel-border); padding: 12px; overflow: auto; }
	section { min-width: 0; padding: 14px 18px; overflow: auto; }
	h1 { font-size: 1.15rem; margin: 0 0 10px; }
	h2 { font-size: 1rem; margin: 0 0 8px; }
	.binding-section { margin-top: 18px; }
	.codex-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
	.codex-link:hover { color: var(--vscode-textLink-activeForeground); text-decoration: underline; }
	.codex-reference { margin: 6px 0 10px; }
	button, input, textarea, select { font: inherit; color: inherit; background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); border-radius: 2px; }
	button { cursor: pointer; background: var(--vscode-button-secondaryBackground); padding: 5px 8px; }
	button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
	button:disabled { opacity: .55; cursor: default; }
	input, textarea { box-sizing: border-box; padding: 5px; width: 100%; }
	textarea { resize: vertical; min-height: 3.4rem; }
	.actions, .profile-actions, .tabs { display: flex; gap: 7px; flex-wrap: wrap; }
	.actions { margin: 10px 0; }
	.profile-list { display: grid; gap: 4px; }
	.profile-choice { text-align: left; width: 100%; }
	.profile-choice.selected { outline: 1px solid var(--vscode-focusBorder); background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
	.profile-choice small { display: block; opacity: .72; margin-top: 2px; }
	.field { display: grid; gap: 4px; margin: 10px 0; max-width: 44rem; }
	.field label { font-weight: 600; }
	.notice { padding: 8px; margin: 0 0 10px; border-left: 3px solid var(--vscode-editorWarning-foreground); background: color-mix(in srgb, var(--vscode-editorWarning-foreground) 10%, transparent); }
	.notice.error { border-color: var(--vscode-editorError-foreground); }
	.key-help { margin: 12px 0; color: var(--vscode-descriptionForeground); max-width: 60rem; }
	.table-wrap { overflow: auto; border: 1px solid var(--vscode-panel-border); }
	table { border-collapse: collapse; width: 100%; min-width: 44rem; }
	th, td { border-bottom: 1px solid var(--vscode-panel-border); padding: 6px 8px; text-align: left; vertical-align: middle; }
	th { position: sticky; top: 0; background: var(--vscode-editor-background); }
	td:first-child { width: 43%; }
	.binding-input { max-width: 16rem; font-family: var(--vscode-editor-font-family); }
	.offset-fields { display: grid; gap: 6px; margin-top: 6px; }
	.offset-fields input { font-family: var(--vscode-editor-font-family); }
	.operation-code { color: var(--vscode-descriptionForeground); font-family: var(--vscode-editor-font-family); font-size: .9em; }
	.hidden { display: none; }
</style>
</head>
<body>
<script nonce="${nonce}" id="profileData" type="application/json">${initialData}</script>
<main>
	<aside>
		<h1>G-code profiles</h1>
		<p>Saved in: ${["User", "Workspace", "Workspace Folder"].includes(scope) ? scope : "User"}</p>
		<div class="actions"><button id="newProfile" type="button">New</button><button id="duplicateProfile" type="button">Duplicate</button></div>
		<div id="profileList" class="profile-list"></div>
	</aside>
	<section>
		<div id="notice" class="notice hidden" role="status"></div>
		<div class="profile-actions"><h2 id="profileHeading"></h2><button id="deleteProfile" type="button">Delete</button><button id="saveProfile" class="primary" type="button" disabled>Save profiles</button><button id="useProfile" class="primary" type="button">Use for this program</button></div>
		<div class="field"><label for="profileName">Profile name</label><input id="profileName" maxlength="80" placeholder="My controller"></div>
		<div class="field"><label for="profileDescription">Description</label><textarea id="profileDescription" maxlength="240" placeholder="Optional notes about this controller."></textarea></div>
		<p class="key-help">Each row is one KAIJU function. Enter a G word such as <code>G98</code>, or an M word such as <code>M45</code> for C-axis mode. Use <code>G50 S</code> when the function reads an <code>S</code> companion word. Use <code>G10 L2 P</code> on Coordinate setting to enable work-offset writes. Leave a cell blank to unbind it. Reusing a word in this table clears its previous binding.</p>
		<div class="binding-section">
			<h2>Bindings</h2>
			<div class="tabs"><button class="mode-tab primary" data-mode="mill" type="button">Mill bindings</button><button class="mode-tab" data-mode="lathe" type="button">Lathe bindings</button></div>
			<div class="table-wrap"><table><thead><tr><th>Function</th><th>Binding</th></tr></thead><tbody id="bindingsBody"></tbody></table></div>
		</div>
		<div class="binding-section" id="cannedCyclesSection">
			<h2>Canned cycles</h2>
			<div class="tabs"><button class="cycle-mode-tab primary" data-mode="mill" type="button">Milling cycles</button><button class="cycle-mode-tab" data-mode="lathe" type="button">Lathe cycles</button></div>
			<p class="codex-reference"><a id="cycleCodex" class="codex-link" href="#">Canned cycles</a></p>
			<div class="table-wrap"><table><thead><tr><th>Cycle</th><th>Binding</th></tr></thead><tbody id="cyclesBody"></tbody></table></div>
		</div>
	</section>
</main>
<script nonce="${nonce}">
	const vscode = acquireVsCodeApi();
	const initial = JSON.parse(document.getElementById('profileData').textContent);
	const builtInProfiles = initial.profiles.filter(profile => profile.builtIn);
	let customProfiles = initial.profiles.filter(profile => !profile.builtIn).map(copy);
	let selectedId = initial.profiles.some(profile => profile.id === initial.currentProfileId) ? initial.currentProfileId : (customProfiles[0] && customProfiles[0].id || builtInProfiles[0] && builtInProfiles[0].id);
	let mode = 'mill';
	let cycleMode = 'mill';
	let sequence = 0;
	const profileList = document.getElementById('profileList');
	const bindingsBody = document.getElementById('bindingsBody');
	const cyclesBody = document.getElementById('cyclesBody');
	const notice = document.getElementById('notice');
	const profileName = document.getElementById('profileName');
	const profileDescription = document.getElementById('profileDescription');
	const deleteProfile = document.getElementById('deleteProfile');
	const heading = document.getElementById('profileHeading');
	const saveProfile = document.getElementById('saveProfile');
	const useProfile = document.getElementById('useProfile');
	let dirty = false;

	function copy(value) { return JSON.parse(JSON.stringify(value)); }
	function getSelected() { return customProfiles.find(profile => profile.id === selectedId) || builtInProfiles.find(profile => profile.id === selectedId); }
	function isCustom(profile) { return profile && !profile.builtIn; }
	function showNotice(message, error) { notice.textContent = message || ''; notice.classList.toggle('hidden', !message); notice.classList.toggle('error', Boolean(error)); }
	function markDirty() { dirty = true; saveProfile.disabled = false; }
	function makeId() { sequence += 1; return 'custom-profile-' + Date.now().toString(36) + '-' + sequence; }
	function render() {
		const selected = getSelected();
		profileList.innerHTML = [...builtInProfiles, ...customProfiles].map(profile => '<button class="profile-choice' + (profile.id === selectedId ? ' selected' : '') + '" data-profile-id="' + escapeAttribute(profile.id) + '" type="button">' + escapeHtml(profile.label) + '<small>' + (profile.builtIn ? 'Built in - duplicate to edit' : 'Custom profile') + '</small></button>').join('');
		heading.textContent = selected ? selected.label : 'No profile selected';
		profileName.value = selected ? selected.label : '';
		profileDescription.value = selected ? selected.description || '' : '';
		const editable = isCustom(selected);
		profileName.disabled = !editable;
		profileDescription.disabled = !editable;
		deleteProfile.disabled = !editable;
		saveProfile.disabled = !dirty;
		useProfile.disabled = !selected;
		for (const tab of document.querySelectorAll('.mode-tab')) tab.classList.toggle('primary', tab.dataset.mode === mode);
		for (const tab of document.querySelectorAll('.cycle-mode-tab')) tab.classList.toggle('primary', tab.dataset.mode === cycleMode);
		renderBindings(selected, editable);
		renderCycles(selected, editable);
	}
	function renderFunctionRow(operation, definition, profile, editable, bindingMode) {
		const binding = profile.bindings[bindingMode][operation];
		const letter = definition.wordLetter || 'G';
		const write = binding && binding.workOffsetWrite;
		const suffix = write ? ' L' + write.l + ' P' : binding && binding.requiredWords.length ? ' ' + binding.requiredWords.join(' ') : '';
		const value = binding ? (binding.letter || 'G') + formatCode(binding.code) + suffix : '';
		const disabled = editable ? '' : ' disabled';
		const title = operation === initial.coordinateSetting ? 'G word or G word with L value and P, such as G10 L2 P' : letter + ' word, optionally followed by one companion letter';
		return '<tr><td><strong>' + escapeHtml(definition.label || operation) + '</strong><div class="operation-code">' + escapeHtml(operation) + '</div></td><td><input class="binding-input" data-operation="' + escapeAttribute(operation) + '" value="' + escapeAttribute(value) + '" placeholder="Unbound" title="' + title + '"' + disabled + '>' + (write ? renderOffsetFields(write, disabled) : '') + '</td></tr>';
	}
	function renderOffsetFields(write, disabled) {
		const ruleOptions = Object.entries(initial.workOffsetRules).map(([key, label]) =>
			'<option value="' + escapeAttribute(key) + '"' + (write.rule === key ? ' selected' : '') + '>' + escapeHtml(label) + '</option>').join('');
		const targets = Object.entries(write.targets).map(([p, frame]) => 'P' + p + '=' + frame).join(', ');
		return '<div class="offset-fields"><label>Write rule <select data-offset-field="rule"' + disabled + '>' + ruleOptions + '</select></label>'
			+ '<label>P to work frame <input data-offset-field="targets" value="' + escapeAttribute(targets) + '"' + disabled + '></label></div>';
	}
	function renderBindings(profile, editable) {
		if (!profile) { bindingsBody.innerHTML = ''; return; }
		bindingsBody.innerHTML = Object.entries(initial.operations).filter(([operation]) => !operation.startsWith('cycle.'))
			.map(([operation, definition]) => renderFunctionRow(operation, definition, profile, editable, mode)).join('');
	}
	function renderCycles(profile, editable) {
		if (!profile) { cyclesBody.innerHTML = ''; return; }
		const cycles = initial.cycles.filter(cycle => cycle.mode === cycleMode);
		cyclesBody.innerHTML = Object.entries(initial.operations).filter(([operation, definition]) => operation.startsWith('cycle.') && !definition.cycleId)
			.map(([operation, definition]) => renderFunctionRow(operation, definition, profile, editable, cycleMode)).join('') + cycles.map(cycle => {
			const definition = initial.operations[cycle.id];
			const binding = profile.bindings[cycleMode][cycle.id];
			const input = definition ? '<input class="binding-input" data-operation="' + escapeAttribute(cycle.id) + '" value="' + (binding ? 'G' + formatCode(binding.code) + (binding.requiredWords && binding.requiredWords.length ? ' ' + binding.requiredWords.join(' ') : '') : '') + '" placeholder="Unbound"' + (editable ? '' : ' disabled') + '>' : '<span>Unavailable</span>';
			return '<tr><td><strong>' + escapeHtml(cycle.label) + '</strong><div class="operation-code">Common G' + cycle.commonCode + ' - ' + escapeHtml(cycle.support) + '</div><a class="codex-link" href="#" data-cycle-codex="' + escapeAttribute(cycle.id) + '">Codex</a></td><td>' + input + '</td></tr>';
		}).join('');
	}
	function formatCode(code) { return Number.isInteger(Number(code)) ? String(Number(code)) : String(code); }
	function parseBinding(value, operation, previous) {
		const text = String(value || '').trim();
		if (!text) return null;
		const letter = initial.operations[operation].wordLetter || 'G';
		if (operation === initial.coordinateSetting) {
			const write = /^G\\s*(\\d+(?:\\.\\d+)?)\\s+L(\\d+)\\s+P$/i.exec(text);
			if (write && Number.isSafeInteger(Number(write[2]))) {
				const defaults = previous && previous.workOffsetWrite || { rule: 'modal', targets: initial.workOffsetTargets };
				return { letter, code: Number(write[1]), requiredWords: [], workOffsetWrite: { ...defaults, l: Number(write[2]) } };
			}
			if (!/^G\\s*\\d+(?:\\.\\d+)?$/i.test(text)) throw new Error('Enter a G word or a work-offset binding such as G10 L2 P.');
		}
		const match = /^([GM])\\s*(\\d+(?:\\.\\d+)?)\\s*(?:([A-Z])\\s*)?$/i.exec(text);
		if (!match || match[1].toUpperCase() !== letter) throw new Error('Use a ' + letter + ' word or leave the cell blank.');
		const companion = match[3] ? match[3].toUpperCase() : undefined;
		return { letter, code: Number(match[2]), requiredWords: companion ? [companion] : [], argumentWord: companion };
	}
	function bindingKey(binding) { return binding ? (binding.letter || 'G') + String(binding.code) : ''; }
	function setBinding(operation, value, bindingMode) {
		const selected = getSelected();
		if (!isCustom(selected)) return;
		const binding = parseBinding(value, operation, selected.bindings[bindingMode][operation]);
		selected.bindings[bindingMode][operation] = binding;
		if (binding) {
			for (const [otherOperation, otherBinding] of Object.entries(selected.bindings[bindingMode])) {
				if (otherOperation !== operation && bindingKey(otherBinding) === bindingKey(binding)) selected.bindings[bindingMode][otherOperation] = null;
			}
		}
	}
	function parseOffsetTargets(value) {
		const targets = {};
		for (const pair of value.split(',')) {
			const match = /^P([1-9]\\d*)\\s*=\\s*(G5[4-9])$/i.exec(pair.trim());
			if (!match || !Number.isSafeInteger(Number(match[1])) || Object.hasOwn(targets, match[1])) {
				throw new Error('Use distinct P values mapped to G54 through G59, for example P1=G54, P2=G55.');
			}
			targets[match[1]] = match[2].toUpperCase();
		}
		return targets;
	}
	function escapeHtml(value) { return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
	function escapeAttribute(value) { return escapeHtml(value); }
	profileList.addEventListener('click', event => { const button = event.target.closest('[data-profile-id]'); if (!button) return; selectedId = button.dataset.profileId; showNotice(''); render(); });
	document.getElementById('newProfile').addEventListener('click', () => { const profile = { id: makeId(), label: 'New profile', description: '', bindings: { mill: {}, lathe: {} } }; customProfiles.push(profile); selectedId = profile.id; markDirty(); showNotice(''); render(); });
	document.getElementById('duplicateProfile').addEventListener('click', () => { const source = getSelected(); if (!source) return; const profile = copy(source); profile.id = makeId(); profile.label = source.label + ' copy'; delete profile.builtIn; customProfiles.push(profile); selectedId = profile.id; markDirty(); showNotice(''); render(); });
	deleteProfile.addEventListener('click', () => { const selected = getSelected(); if (!isCustom(selected)) return; customProfiles = customProfiles.filter(profile => profile.id !== selected.id); selectedId = customProfiles[0] && customProfiles[0].id || builtInProfiles[0] && builtInProfiles[0].id; markDirty(); showNotice(''); render(); });
	profileName.addEventListener('input', () => { const selected = getSelected(); if (isCustom(selected)) { selected.label = profileName.value; heading.textContent = selected.label || 'Unnamed profile'; markDirty(); } });
	profileDescription.addEventListener('input', () => { const selected = getSelected(); if (isCustom(selected)) { selected.description = profileDescription.value; markDirty(); } });
	document.getElementById('cycleCodex').addEventListener('click', event => { event.preventDefault(); vscode.postMessage({ type: 'openCycleCodex', topic: 'cannedCycles' }); });
	cyclesBody.addEventListener('click', event => { const link = event.target.closest('[data-cycle-codex]'); if (link) { event.preventDefault(); vscode.postMessage({ type: 'openCycleCodex', topic: link.dataset.cycleCodex }); } });
	for (const body of [bindingsBody, cyclesBody]) body.addEventListener('change', event => { const input = event.target.closest('.binding-input'); if (!input) return; try { setBinding(input.dataset.operation, input.value, body === cyclesBody ? cycleMode : mode); markDirty(); showNotice(''); renderBindings(getSelected(), true); renderCycles(getSelected(), true); } catch (error) { showNotice(error.message, true); input.focus(); } });
	bindingsBody.addEventListener('change', event => {
		const field = event.target.dataset.offsetField;
		const selected = getSelected();
		if (!field || !isCustom(selected)) return;
		try {
			const write = selected.bindings[mode][initial.coordinateSetting].workOffsetWrite;
			write[field] = field === 'targets' ? parseOffsetTargets(event.target.value) : event.target.value;
			markDirty();
			showNotice('');
		} catch (error) {
			showNotice(error.message, true);
			event.target.focus();
		}
	});
	for (const tab of document.querySelectorAll('.mode-tab')) tab.addEventListener('click', () => { mode = tab.dataset.mode; render(); });
	for (const tab of document.querySelectorAll('.cycle-mode-tab')) tab.addEventListener('click', () => { cycleMode = tab.dataset.mode; render(); });
	saveProfile.addEventListener('click', () => { if (dirty) vscode.postMessage({ type: 'saveGCodeProfiles', profiles: customProfiles }); });
	useProfile.addEventListener('click', () => { const selected = getSelected(); if (selected) vscode.postMessage({ type: 'useGCodeProfile', profiles: customProfiles, profileId: selected.id }); });
	window.addEventListener('message', event => { const message = event.data || {}; if (message.type === 'error') showNotice(message.message, true); });
	showNotice(initial.loadError ? 'Configured custom profiles could not be loaded: ' + initial.loadError : initial.notice || '');
	render();
</script>
</body>
</html>`;
}

function makeWebviewNonce() {
	let nonce = "";
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
	for (let index = 0; index < 32; index++) nonce += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
	return nonce;
}

module.exports = {
	CUSTOM_PROFILES_SETTING,
	registerGCodeProfileEditor,
	reloadConfiguredGCodeDialectProfiles,
	showGCodeProfileEditor,
	renderGCodeProfilesHtml
};
