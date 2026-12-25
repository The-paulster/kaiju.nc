// Role: own machine-profile webview presentation. Shared profiles, validation,
// defaults, and per-program selection belong to MetaMachineMode.
const vscode = require("vscode");
const { localizeWebviewHtml, sentence } = require("../MetaWebviewLocalization");
const { localizeMetaText } = require("../MetaText");
const path = require("path");
const { randomBytes } = require("crypto");
const { isDeepStrictEqual } = require("util");
const { G_CODE_OPERATIONS, getBuiltInGCodeDialectProfiles } = require("../MetaGCodeDialect");
const { AFTER_DEFAULTS, AFTER_NUMBER_KEYS } = require("../MetaMachineCommands");
const { getCannedCycle } = require("../MetaCannedCycles");
const { openCycleFiles, onDidChangeCycleFiles } = require("./cycleFiles");
const { getBindingTableData, BINDING_TABLE_STYLES, renderBindingTablePanes, bindingTableClient } = require("./bindingTable");
const {
	getMachineProfiles, getDefaultMachineProfileId, getMachineModeForDocument, normalizeMachineProfiles,
	saveMachineProfiles, setCurrentMachine, BUILT_IN_MACHINE_IDS, isBuiltInMachineId, onDidChangeMachineMode
} = require("../MetaMachineMode");

// The rows of the rotary axes table: [field, label, its control].
const getRotaryFields = () => [
	["letter", vscode.l10n.t("Letter"), '<select><option value="">None</option><option>A</option><option>B</option><option>C</option></select>'],
	["carries", vscode.l10n.t("Turns"), '<select><option value="table">The table</option><option value="head">The head</option></select>'],
	["axis", vscode.l10n.t("Turns around"), '<select><option>X</option><option>Y</option><option>Z</option><option value="other" disabled>Another direction</option></select>'],
	["positive", vscode.l10n.t("Positive direction"), '<select><option value="leftHanded">Clockwise</option><option value="rightHanded">Counter-clockwise</option></select>'],
	["pivotX", vscode.l10n.t("Centre X"), '<input>'], ["pivotY", vscode.l10n.t("Centre Y"), '<input>'], ["pivotZ", vscode.l10n.t("Centre Z"), '<input>'],
	["min", vscode.l10n.t("Lowest angle"), '<input placeholder="No limit">'], ["max", vscode.l10n.t("Highest angle"), '<input placeholder="No limit">'],
	["rapidRate", vscode.l10n.t("Rapid (degrees/min)"), '<input min="0" placeholder="Not known">']
];

const MACHINE_PROFILE_STRINGS = Object.freeze([
	"Scaling steps (G51)", "Not set: read as 0.00001, with a note", "0.00001: P200000 is twice the size", "0.001: P2000 is twice the size", "The factor itself: P2 is twice the size (Haas)",
	"What P2000 means in G51 X0. Y0. P2000. A P with a decimal point is always the factor itself.",
	"G0 path", "Straight: all axes arrive together", "Dogleg: each axis at its own rapid rate",
	"Rotary axes (mill)", "Setting", "Axis 1", "Axis 2", "The table", "The head", "Another direction", "Clockwise", "Counter-clockwise",
	"No limit", "Not known",
	"With these, Vision draws the tool going around the part as the table or head turns, and tilted planes (G53.1) can be worked out. Axis 1 is the one nearest the part on a table, or nearest the tool on a head. The centre is a point the axis turns around, in machine coordinates (G53). Leave the letter empty if the machine doesn’t have the axis.",
	"The positive direction is seen from the axis’s + end. Most tables turn clockwise, so that the tool goes counter-clockwise around the part.",
	"Machines",
	"New",
	"Duplicate",
	"Delete",
	"Delete machine",
	"Cancel",
	"Name",
	"Copy settings from",
	"Create",
	"Save machines",
	"Every program is checked, drawn and timed as the current machine",
	"Use this machine",
	"Machine name",
	"Description",
	"Profile settings",
	"Machine",
	"Safety",
	"Timing",
	"Offsets",
	"Controls",
	"Cycles",
	"Identity",
	"Short name",
	"Control",
	"Source",
	"Where these settings came from, e.g. the machine's programming manual",
	"General",
	"Machine type",
	"Automatic",
	"Lathe (Diameter)",
	"Lathe (Radius)",
	"Built-in codes",
	"A ; in the middle of a line",
	"Ends the block (FANUC, Haas)",
	"Starts a comment (LinuxCNC, Mach)",
	"Requires semicolons",
	"Add ; when formatting",
	"Requires % delimiters",
	"Add % at the start and end when formatting",
	"Empty macros",
	"Not the same as 0 (usual)",
	"Same as 0",
	"Usable macros",
	"Not checked",
	"Subprogram numbers",
	"M98 P31000 runs O31000",
	"M98 P31000 runs O1000 three times (FANUC)",
	"M97 P21 calls N21 in this program (Haas)",
	"None",
	"Browse…",
	"CSS surface-speed units",
	"By G20/G21",
	"Maximum spindle RPM",
	"C-axis",
	"Coordinates after a move",
	"Wrap angle to 0–360°",
	"Continuous angle (can exceed 360°)",
	"Reset on disengagement",
	"Reset C to zero",
	"Absolute C travel",
	"Use programmed angle",
	"Shortest route",
	"Positive direction",
	"Negative direction",
	"Rotary feed interpretation",
	"Scaled degrees contribute to feed",
	"Physical swept distance",
	"Linear-axis distance only",
	"Tailstock and machine commands",
	"Codes that aren't moves",
	"Turret position after a code",
	"Code",
	"Unchanged",
	"Startup modes",
	"Feed mode",
	"Machine type default",
	"Feed per minute",
	"Feed per revolution",
	"Arc plane",
	"X-Y on a mill, X-Z on a lathe",
	"Distance mode",
	"Absolute",
	"Incremental",
	"Spindle mode",
	"Fixed RPM",
	"Constant surface speed",
	"Tool change position",
	"Check Z in",
	"Active work coordinates",
	"Machine coordinates (G53)",
	"Minimum Z",
	"No minimum",
	"Maximum Z",
	"No maximum",
	"Feed and spindle limits",
	"Maximum cutting feed",
	"Cutting feed units",
	"Spindle warning RPM",
	"Require a programmed RPM limit while running in constant surface speed",
	"Spindle stopped on a cutting move",
	"Mill spindle",
	"Lathe main spindle",
	"Live tool",
	"Motion & tool timing",
	"G0 rapid rate",
	"Rapid rate units",
	"Program units per minute (as the program)",
	"X rapid rate",
	"Use G0 rapid rate",
	"Y rapid rate",
	"Z rapid rate",
	"C rapid rate (degrees/min)",
	"Unknown",
	"Tool change (seconds)",
	"Extra station (seconds)",
	"Turret station count",
	"Turret indexing",
	"Increasing station numbers",
	"Decreasing station numbers",
	"Custom M-code timings",
	"Add M code",
	"Shared work reference shift",
	"Reference positions (G30)",
	"Position",
	"Not set",
	"Default work offsets",
	"Frame",
	"C (degrees)",
	"Cycle parameters",
	"G83 peck clearance",
	"G73 chip-break retract",
	"Search by name or code, e.g. G92 or thread",
	"Lathe",
	"Function",
	"The code this machine uses; empty means not on this machine",
	"What Sense calls this code on this machine; empty keeps the name shown in grey",
	"The FANUC / ISO default, for comparison",
	"Default",
	"Simulated",
	"Reset",
	"Write rule",
	"P to work frame",
	"Shown in the bottom bar, so you always know which machine you're on. Leave it empty to show the full name.",
	"FANUC and Haas end the block at ;. LinuxCNC and Mach treat the rest of the line as a comment.",
	"An empty macro: #100=#0, or an argument left out of a G65 call. The usual rule is that EQ and NE tell it from 0, and X#100 is ignored.",
	"The macros programs on this machine can use, such as 1-33, 100-199, 500-999, 1001-. Alert warns about any other. Include the system variables you use; 1001- is 1001 and up. Leave it empty for no check.",
	"Only matters for M98 P numbers of five digits or more, without an L.",
	"Searched when a called program isn't in the program's file or folder: for example, stand-ins for probing macros that are in the control. Keep them apart from your programs, so one isn't loaded over the real macro. A relative path is from the workspace folder.",
	"The unit of G96 S. By G20/G21: ft/min in an inch program, otherwise m/min.",
	"From C350 to C10, the programmed route is -340 degrees; the shortest route is +20 degrees. Incremental H and G91 moves keep their commanded travel. These rules apply to lathe C motion outside polar interpolation.",
	"Disengagement uses the machine's C-axis mode-off binding.",
	"Optional, for one listed G-code that leaves the turret somewhere else, such as one that fetches the tailstock. KAIJU draws no move for it; the next move starts from here. X, Y and Z are machine positions (G53); U, V and W shift X, Y and Z from where they were. Leave a box empty to keep that axis. A letter takes the value from that word on the block instead: V beside X uses the block's V as X. The number is used when the block doesn't have that word.",
	"Used until the program commands another mode. Feed and spindle values still come from the program.",
	"Active work coordinates measures Z in the offset in use at each tool change. G54 to G59 always measures in that offset, whichever is in use. When Z was reached in another offset, KAIJU needs both Z offsets, from the Offsets tab or the program, or it skips that tool change.",
	"Enter the limits in program units. Leave either bound blank to check only the other bound.",
	"Use KAIJU Quick Toggles → Safety Alerts to pause or resume these checks.",
	"The unit you entered the rapid rates in. mm/min or in/min are converted for G20 (inch) and G21 (mm) programs.",
	"Base time for a tool change, including a move to an adjacent turret station.",
	"Added for each indexing step beyond an adjacent move. A three-step move adds twice this value to the base time.",
	"A station count enables wrap-around indexing: on a 12-station turret, 12 to 1 is adjacent in the increasing direction. Zero keeps the existing station-number difference estimate.",
	"Add an M code and the seconds it takes, such as M05 or M86. Each executed occurrence contributes to Chronoblade's Other time.",
	"Use this when all tools are touched off to the same reference and the work origin in Vision needs to match that reference on the machine. Enter signed values in machine units, with X in the profile’s radius or diameter convention. If the G54 Z offset is −220 and the shared touch-off puts work Z0 at machine Z+100, enter +320 for Z. This shift applies to G54–G59. G53 uses machine coordinates.",
	"Where G30 sends each axis, in machine coordinates (G53): P2 (or no P), P3 and P4. They are parameters on the control. X follows the profile’s radius or diameter convention. Leave an axis empty if you don’t know it: KAIJU then doesn’t draw the move there, and the axis is unknown until the program moves it again. G28 goes to machine zero.",
	"Frame origins relative to G53 machine zero. X/Y/Z use machine units and the selected radius/diameter convention; C uses degrees. Vision and Chronoblade use these unless this program has saved offset overrides. Offsets shift coordinates; selecting another frame does not itself move the tool.",
	"How far above the last bottom a G83 peck rapids back to before feeding again (a FANUC parameter, in program units). Typical values are 0.5 to 1 mm.",
	"Built in",
	"Current machine",
	"This program",
	"Feed follows the physical swept path, including rotation at the changing radius and simultaneous linear motion.",
	"M code",
	"Duration in seconds",
	"Remove",
	"Enter a name of up to 80 characters.",
	"Shared work reference shift needs finite X, Y, and Z values.",
	"Each work offset needs finite X/Y/Z/C values.",
	"Each profile needs a name and valid non-negative timings.",
	"Check the station count, axis rates, and angular feed scale.",
	"Minimum Z must be at or below maximum Z. Feed and RPM limits must be positive or blank.",
	"Saving…",
	"Enter a G word, or a work-offset write such as G10 L2 P.",
	"Use distinct P values mapped to G54 through G59, for example P1=G54, P2=G55.",
	"Choose one of the listed write rules.",
	"G10 write rule changed.",
	"G10 P map changed.",
	"Undo",
	"Undone.",
	"Reset to the FANUC / ISO defaults.",
	"KAIJU Machines",
	"Mill",
	"Subprogram folder",
	"Each degree counts as 1 mm, combined with X/Y/Z travel, as on FANUC and Mitsubishi. For C on a lathe, and A, B and C on a mill.",
	"Each degree counts as this many mm, combined with X/Y/Z travel. On a Haas mill it is the diameter in Setting 34 or 79 × 3.1416 / 360.",
	"Feed follows X/Y/Z travel only. A move that only turns has unknown time under this rule.",
	"Open its files",
	"Tool offsets",
	"Wear L",
	"Nose radius",
	"Letter carrying the tool nose radius",
	"Tip direction",
	"Letter carrying the tool tip direction",
	"The tool offset L is a whole number such as 10, or empty if not known.",
	"The wear L is a whole number such as 11, or empty if none.",
	"Use one letter other than G, M, N, O, P or L.",
	"Nose radius and tip direction need different letters.",
	"The wear L must differ from the tool offset L.",
	"G10 tool offset write changed.",
	"G10 tool offset write turned off.",
	"Other cycles. Type your machine's code to use one.",
	"Machines saved.",
	"A field",
	"Signed angles",
	"ASIN gives -90 to 90 and ATAN -180 to 180 (FANUC NAT)",
	"ROUND in a position",
	"X[ROUND[12.3456]] is X12.346 (FANUC, Haas)",
	"X[ROUND[12.3456]] is X12 (Mitsubishi, LinuxCNC)",
	"G53 without G0 or G1",
	"Always moves at rapid (FANUC)",
	"Uses the G0 or G1 that is on (Mitsubishi, LinuxCNC)",
	"1 degree counts as 1 mm (FANUC, Mitsubishi)",
	"Units per degree",
	"Group",
	"+ Add code",
	"Name:",
	"Group:",
	"KAIJU notes it and moves on. A move on the same line still runs.",
	"what the code does, shown when you hover it and in Vision, Chronoblade and Alert.",
	"A code already set on the Controls or Cycles tab can't be added here.",
	" with the changes made on this machine.",
	". Choose the previous set again before saving to get changed codes back.",
	sentence("This code takes {0} s in cycle time. Change it on the Timing tab.", "seconds"),
	sentence("Delete {0} and its codes, offsets and timings? Save machines makes it permanent.", "selected().label"),
	sentence("Now using the {0} codes{1}", "(builtInCodes(selected())?.label || '')", "(ownCodes.has(codesKey(selected())) ? ' with the changes made on this machine.' : '. Choose the previous set again before saving to get changed codes back.')"),
	sentence("Each name or group under codes that aren't moves needs its code ({0}).", "unnamed.label"),
	sentence("Each custom timing needs an M code and non-negative seconds ({0}).", "profile.label"),
	sentence("Duplicate custom timing for {0} ({1}).", "code", "profile.label"),
	sentence("Unavailable: {0}", "id"),
	sentence("L{0} already writes tool offsets. Use another L, or change the tool offset L below.", "write[2]"),
	sentence("Type a {0} code such as {1}{2}, or leave the cell empty.", "letter", "letter", "(letter === \"M\" ? \"98\" : \"68\")"),
	sentence("L{0} already writes work offsets. Use another L.", "l"),
	sentence("{0} uses the built-in bindings. Add or choose your own machine to change them.", "machine.label"),
	sentence("{0}'s codes are unavailable. Choose its built-in codes on the Machine tab, or change a code to start from {1} (shown here).", "machine.label", "codes.label"),
	sentence("Using the built-in {0} bindings. Changing a code gives {1} its own.", "codes.label", "machine.label"),
	sentence("{0} has its own bindings, based on {1}.", "machine.label", "codes.label"),
	sentence("Nothing matches “{0}”.", "escapeHtml(search)"),
	sentence("{0} moved from {1} to {2}.", "formatBinding(binding)", "cleared.join(\", \")", "labelOf(operation, mode)"),
	sentence(" This cleared {0}.", "cleared.join(\", \")"),
	sentence(" This cleared {0} on the {1} tab.", "cleared.join(\", \")", "(pane === \"cycles\" ? \"Controls\" : \"Cycles\")"),
	"FANUC parameter 6004 bit 0 (NAT). Off, the FANUC default: ASIN[-0.5] is 330 and ATAN[-1]/[-1] is 225. On: -30 and -135.",
	"Only for ROUND right inside a word, such as X[ROUND[#1]]. #2=ROUND[#1] is a whole number on every control.",
	"How fast G53 Z0. moves after a G1, with no G0 on its own line. A Mitsubishi can also be set up to always move it at rapid.",
	"Zero leaves the machine limit unspecified. Estimates use the lower of this limit and the program's maximum spindle speed clamp (G50 S on a lathe).",
	"Codes your machine builder added, such as door or tailstock commands. Copy them from this machine's manual: the same code can mean something different on another machine.",
	"the other words on its line belong to that code. They move no axis and don't change the tool, speed, feed or mode.",
	"Rapid rates are in the units chosen here. Zero leaves rapid time unknown.",
	"X/Y/Z rates are for physical axis travel, in the same units. With axis rates, the longest moving-axis time sets the rapid estimate. Acceleration is not included.",
	"How far a G73 peck, or a lathe’s G83 or G87, backs off to break the chip (a FANUC parameter, in program units).",
	"Thread pull-out",
	"How early a G92 thread, or a Haas G76, starts to pull out, in leads: 1 is one lead before the end. FANUC parameter 5130 counts it in tenths, so 10 there is 1 here. On a Haas it’s Setting 95.",
	"Smallest thread cut",
	"The least a G76 pass cuts when the program doesn’t say, in program units. 0 is no limit. FANUC parameter 5140, or Setting 99 on a Haas.",
	"Feed follows the physical swept path, including rotation at the changing radius and simultaneous linear motion. On a mill the radius is not known, so the time is unknown.",
	"Open door",
	"Door",
	"Search controls",
	"Search cycles",
	"Reset controls to defaults",
	"Reset cycles to defaults"
]);

function registerMachineProfileEditor(context) {
	const panels = new Map();
	const isProgram = document => Boolean(document) && document.languageId === "gcode";
	let lastProgram;
	const noteProgram = editor => { if (isProgram(editor?.document)) lastProgram = editor.document; };
	noteProgram(vscode.window.activeTextEditor);
	// No program is active while another page is, such as KAIJU Settings.
	const findProgram = () => {
		noteProgram(vscode.window.activeTextEditor);
		const open = (vscode.workspace.textDocuments || []).filter(isProgram);
		return isProgram(vscode.window.activeTextEditor?.document) || open.includes(lastProgram) ? lastProgram : open[0];
	};
	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(noteProgram),
		onDidChangeMachineMode(() => { for (const { refresh } of panels.values()) refresh(); }),
		onDidChangeCycleFiles(() => {
			const { operations, cycles } = getBindingTableData();
			for (const { panel } of panels.values()) void panel.webview.postMessage({ type: "cycles", operations, cycles });
		})
	);
	context.subscriptions.push(vscode.commands.registerCommand("kaijuNC.machineProfiles.manage", (options = {}) => {
		const document = options.document || findProgram();
		if (!isProgram(document)) {
			vscode.window.showWarningMessage(vscode.l10n.t("Open a G-code document before editing machine profiles."));
			return;
		}
		const key = document.uri.toString();
		if (panels.has(key)) {
			const { panel, refresh } = panels.get(key); panel.reveal(vscode.ViewColumn.Beside);
			refresh();
			if (["safety", "timing", "controls"].includes(options.tab)) void panel.webview.postMessage({ type: "showTab", tab: options.tab });
			return;
		}
		let profiles;
		try { profiles = getMachineProfiles(document); }
		catch (error) {
			const openSettings = vscode.l10n.t("Open Settings");
			void vscode.window.showErrorMessage(vscode.l10n.t("{0} Repair the custom machine profiles in Settings.", localizeMetaText(error.message, vscode.l10n.bundle)), openSettings).then(choice => {
				if (choice === openSettings) return vscode.commands.executeCommand("workbench.action.openSettings", "kaijuNC.machineProfiles.customProfiles");
			});
			return;
		}
		const mode = getMachineModeForDocument(document);
		// A packaged example's own machine isn't one of the user's to edit.
		const currentMachineId = () => getMachineModeForDocument(document).exampleMachine
			? getDefaultMachineProfileId(document) : getMachineModeForDocument(document).machineProfile.id;
		const getScope = key => {
			const inspected = vscode.workspace.getConfiguration("kaijuNC.machineProfiles", document.uri).inspect?.(key);
			return inspected?.workspaceFolderValue !== undefined ? "Workspace Folder" : inspected?.workspaceValue !== undefined ? "Workspace" : "User";
		};
		const panel = vscode.window.createWebviewPanel("kaijuMachineProfiles", vscode.l10n.t("KAIJU Machines"), vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
		// KAIJU's own machines go by the same name here as in the bottom bar. They are never saved.
		const nameBuiltIn = profile => isBuiltInMachineId(profile.id)
			? { ...profile, label: localizeMetaText(profile.label, vscode.l10n.bundle), description: localizeMetaText(profile.description, vscode.l10n.bundle) } : profile;
		const getMachines = () => ({ profiles: getMachineProfiles(document).map(nameBuiltIn), defaultId: getDefaultMachineProfileId(document), currentId: currentMachineId() });
		let busy = false, shown = JSON.stringify(getMachines());
		// Machines also change elsewhere: another page, the picker, an import or Settings.
		const refresh = () => {
			if (busy) return;
			let machines;
			try { machines = getMachines(); } catch { return; } // Saving says which machine can't be read.
			if (JSON.stringify(machines) === shown) return;
			shown = JSON.stringify(machines);
			void panel.webview.postMessage({ type: "machines", ...machines });
		};
		panels.set(key, { panel, refresh });
		context.subscriptions.push(panel);
		panel.onDidDispose(() => panels.delete(key));
		panel.webview.html = renderMachineProfilesHtml({ profiles: profiles.map(nameBuiltIn), dialects: getBuiltInGCodeDialectProfiles().map(({ id, label }) => ({ id, label })),
			defaultId: getDefaultMachineProfileId(document), currentId: currentMachineId(), tab: options.tab, scope: getScope("customProfiles"),
			notice: mode.exampleMachine ? vscode.l10n.t("This KAIJU example brings its own machine, {0}. Changes here are to your machines, not the example's.", mode.machineProfile.label) : undefined,
			bindings: getBindingTableData() });
		panel.webview.onDidReceiveMessage(async message => {
			if (message && message.type === "openCodex") {
				// Allowlisted topics only, never arbitrary paths.
				const cycle = getCannedCycle(message.topic);
				if (cycle && cycle.file) await openCycleFiles(cycle.file);
				else if (message.topic === "cannedCycles" || cycle) await vscode.commands.executeCommand("kaijuNC.codex", message.topic);
				return;
			}
			if (message && message.type === "newCycle") {
				await vscode.commands.executeCommand("kaijuNC.cycle.new");
				return;
			}
			if (message && message.type === "browseFolder") {
				const folder = await browseSubprogramFolder(document, message.folder);
				if (folder) await panel.webview.postMessage({ type: "folder", id: message.id, folder });
				return;
			}
			if (!message || !["save", "use", "default"].includes(message.type) || busy) return;
			busy = true;
			try {
				if (![...BUILT_IN_MACHINE_IDS, ...(Array.isArray(message.profiles) ? message.profiles.map(profile => profile && profile.id) : [])].includes(message.selectedId)) throw new Error(vscode.l10n.t("Select an existing machine profile."));
				const currentId = getDefaultMachineProfileId(document);
				const own = list => list.filter(profile => profile && !isBuiltInMachineId(profile.id));
				const read = list => normalizeMachineProfiles(own(list), { validateGCodeProfiles: false });
				const stored = own(getMachineProfiles(document));
				// The page says which list it started from once that isn't the one it opened with.
				const { machines, changedTwice } = mergeMachines(stored, read(message.loaded || profiles), read(message.profiles));
				const deletedCurrent = stored.some(profile => profile.id === currentId) && !machines.some(profile => profile.id === currentId);
				await saveMachineProfiles(document, machines);
				let notice = vscode.l10n.t("Machines saved.");
				if (deletedCurrent && message.type === "save") {
					await setCurrentMachine(document, "generic");
					notice = vscode.l10n.t("Machines saved. The current machine was deleted, so Generic Machine is now current.");
				}
				// One current machine for every program ("I'm on this machine").
				if (message.type === "use" || message.type === "default") {
					const selected = await setCurrentMachine(document, message.selectedId);
					notice = getScope("defaultProfile") === "User"
						? selected ? vscode.l10n.t("{0} is now the current machine for every program.", localizeMetaText(selected.label, vscode.l10n.bundle)) : vscode.l10n.t("This machine is now the current machine for every program.")
						: selected ? vscode.l10n.t("{0} is now the current machine for every program in this workspace.", localizeMetaText(selected.label, vscode.l10n.bundle)) : vscode.l10n.t("This machine is now the current machine for every program in this workspace.");
				}
				if (changedTwice.length) notice += vscode.l10n.t(" Also changed somewhere else meanwhile: {0}. Check that both changes fit together.", changedTwice.join(", "));
				const saved = getMachines();
				shown = JSON.stringify(saved);
				await panel.webview.postMessage({ type: "saved", notice, ...saved });
			} catch (error) {
				await panel.webview.postMessage({ type: "error", notice: localizeMetaText(error instanceof Error ? error.message : String(error), vscode.l10n.bundle) });
			} finally {
				busy = false;
				refresh();
			}
		});
	}));
}

// Puts what the page changed into the machines as they are stored now, which can differ
// from the list the page started from. A field the page didn't change keeps its stored
// value. changedTwice names the machines changed both here and elsewhere.
function mergeMachines(stored, started, page) {
	const find = (list, id) => list.find(machine => machine.id === id);
	const differences = (left, right) => [...new Set([...Object.keys(left), ...Object.keys(right)])].filter(key => !isDeepStrictEqual(left[key], right[key]));
	const machines = [], changedTwice = [];
	for (const machine of stored) {
		const before = find(started, machine.id), after = find(page, machine.id);
		if (!before) machines.push(after || machine);
		if (!before || !after) continue;
		const changed = differences(before, after);
		// Exporting raises the revision without changing a setting.
		if (changed.length && differences(before, machine).some(key => key !== "revision")) changedTwice.push(after.label);
		// Bindings are differences from the built-in codes, so the two go together.
		if (changed.includes("gCodeDialectId") || changed.includes("bindings")) changed.push("gCodeDialectId", "bindings");
		machines.push({ ...machine, ...Object.fromEntries(changed.map(key => [key, after[key]])) });
	}
	for (const machine of page) {
		if (!find(stored, machine.id) && !isDeepStrictEqual(find(started, machine.id), machine)) machines.push(machine);
	}
	return { machines, changedTwice };
}

// The chosen folder's path, or undefined.
async function browseSubprogramFolder(document, current) {
	const folder = typeof current === "string" && path.isAbsolute(current.trim()) ? vscode.Uri.file(current.trim())
		: document.uri.scheme === "file" ? vscode.Uri.file(path.dirname(document.uri.fsPath)) : undefined;
	const picked = await vscode.window.showOpenDialog({
		title: vscode.l10n.t("Subprogram folder"), openLabel: vscode.l10n.t("Use this folder"), defaultUri: folder,
		canSelectFiles: false, canSelectFolders: true, canSelectMany: false
	});
	return picked && picked[0] ? picked[0].fsPath : undefined;
}

function renderMachineProfilesHtml(data) {
	const nonce = randomBytes(18).toString("base64");
	const { program, ...profileData } = data;
	if (!profileData.bindings) profileData.bindings = getBindingTableData();
	profileData.builtInIds = BUILT_IN_MACHINE_IDS;
	const initial = JSON.stringify(profileData).replace(/</g, "\\u003c");
	const savedIn = data.scope === "Workspace Folder"
		? vscode.l10n.t("Saved in: Workspace Folder")
		: data.scope === "Workspace" ? vscode.l10n.t("Saved in: Workspace") : vscode.l10n.t("Saved in: User");
	const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>KAIJU Machines</title><style>
:root { color-scheme: light dark; }
body { margin:0; font-family:var(--vscode-font-family); color:var(--vscode-foreground); background:var(--vscode-editor-background); }
main { display:grid; grid-template-columns:220px minmax(0,1fr); min-height:100vh; }
aside { padding:12px; border-right:1px solid var(--vscode-panel-border); }
section { padding:14px 18px; max-width:820px; min-width:0; }
h1 { font-size:1.1rem; margin:0 0 10px; } h2 { font-size:1rem; margin:18px 0 8px; }
button,input,select,textarea { font:inherit; color:var(--vscode-input-foreground); background:var(--vscode-input-background); border:1px solid var(--vscode-input-border); border-radius:2px; padding:5px 7px; }
button { cursor:pointer; background:var(--vscode-button-secondaryBackground); color:var(--vscode-button-secondaryForeground); }
button.primary { background:var(--vscode-button-background); color:var(--vscode-button-foreground); }
button:disabled { opacity:.5; cursor:default; } input,select,textarea { width:100%; box-sizing:border-box; }
input[type=checkbox] { width:auto; } textarea { resize:vertical; }
.actions { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px; }
.choice { display:block; width:100%; text-align:left; margin:4px 0; overflow:hidden; text-overflow:ellipsis; }
.choice.selected { outline:1px solid var(--vscode-focusBorder); }
.choice small { display:block; color:var(--vscode-descriptionForeground); margin-top:3px; }
.field { display:grid; grid-template-columns:190px minmax(0,1fr); gap:10px; align-items:center; margin:8px 0; }
.pairs { display:grid; grid-template-columns:1fr 1fr; gap:0 16px; } .pairs .field { grid-template-columns:90px minmax(0,1fr); }
.folder { display:flex; gap:8px; } .folder input { flex:1; min-width:0; }
.help { color:var(--vscode-descriptionForeground); font-size:.92em; line-height:1.5; }
.tabs { display:flex; flex-wrap:wrap; gap:4px 3px; margin:22px 0 14px; border-bottom:3px solid var(--vscode-button-background); }
.tabs button { padding:9px 17px; font-size:1.12em; font-weight:600; color:var(--vscode-foreground); background:color-mix(in srgb, var(--vscode-foreground) 13%, transparent); border:1px solid var(--vscode-contrastBorder, transparent); border-bottom:0; border-radius:6px 6px 0 0; }
.tabs button:hover { background:color-mix(in srgb, var(--vscode-foreground) 24%, transparent); }
.tabs button.primary { color:var(--vscode-button-foreground); background:var(--vscode-button-background); }
.command-row { display:grid; grid-template-columns:minmax(70px,100px) minmax(100px,1fr) minmax(80px,150px) minmax(0,auto) auto; gap:8px; margin:6px 0; align-items:center; }
.command-header { margin-bottom:0; color:var(--vscode-descriptionForeground); font-size:.92em; }
.code-name { color:var(--vscode-descriptionForeground); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
button.code-link { background:none; border:0; padding:0 2px; color:var(--vscode-textLink-foreground); white-space:nowrap; }
button.code-link:hover { text-decoration:underline; }
.timing-row { display:grid; grid-template-columns:minmax(70px,120px) minmax(80px,150px) minmax(0,1fr) auto; gap:8px; margin:6px 0; align-items:center; }
#notice { margin:8px 0; } #notice.error { color:var(--vscode-errorForeground); }
#createForm, #deleteForm { padding:8px; border:1px solid var(--vscode-panel-border); margin:8px 0; }
#createForm label { display:block; margin:6px 0; } [hidden] { display:none!important; }
${BINDING_TABLE_STYLES}
@media(max-width:650px) { main { grid-template-columns:1fr; } aside { border-right:0; border-bottom:1px solid var(--vscode-panel-border); } .field { grid-template-columns:1fr; gap:4px; } }
</style></head><body>
<script nonce="${nonce}" type="application/json" id="profileData">${initial}</script>
<main><aside><h1>Machines</h1><p>${savedIn}</p><div class="actions"><button id="newProfile">New</button><button id="copyProfile">Duplicate</button><button id="deleteProfile">Delete</button></div>
<div id="deleteForm" hidden><p id="deleteText"></p><div class="actions"><button id="confirmDelete" class="primary">Delete machine</button><button id="cancelDelete">Cancel</button></div></div>
<div id="createForm" hidden><label for="newName">Name</label><input id="newName" maxlength="80"><label for="copyFrom">Copy settings from</label><select id="copyFrom"></select><div class="actions"><button id="createProfile" class="primary">Create</button><button id="cancelCreate">Cancel</button></div></div>
<div id="profileList"></div></aside>
<section><h1 id="heading"></h1>
<div class="actions"><button id="save" class="primary" disabled>Save machines</button><button id="use" class="primary" title="Every program is checked, drawn and timed as the current machine">Use this machine</button></div>
<div id="notice" role="status" aria-live="polite"></div>
<form id="fields">
<div class="field"><label for="label">Machine name</label><input id="label" maxlength="80" required></div>
<div class="field"><label for="description">Description</label><textarea id="description" maxlength="240" rows="2"></textarea></div>
<div class="tabs" role="tablist" aria-label="Profile settings"><button id="machineTab" type="button" role="tab" aria-controls="machinePane" aria-selected="true" class="primary">Machine</button><button id="safetyTab" type="button" role="tab" aria-controls="safetyPane" aria-selected="false">Safety</button><button id="timingTab" type="button" role="tab" aria-controls="timingPane" aria-selected="false">Timing</button><button id="offsetsTab" type="button" role="tab" aria-controls="offsetsPane" aria-selected="false">Offsets</button><button id="controlsTab" type="button" role="tab" aria-controls="controlsPane" aria-selected="false">Controls</button><button id="cyclesTab" type="button" role="tab" aria-controls="cyclesPane" aria-selected="false">Cycles</button></div>
<div id="machinePane" role="tabpanel" aria-labelledby="machineTab">
<h2>Identity</h2>
<div class="field"><label for="shortName">Short name</label><input id="shortName" maxlength="24" placeholder="Lathe 3"></div>
<p class="help">Shown in the bottom bar, so you always know which machine you're on. Leave it empty to show the full name.</p>
<div class="field"><label for="control">Control</label><input id="control" maxlength="80" placeholder="FANUC 0i-TF Plus"></div>
<div class="field"><label for="source">Source</label><input id="source" maxlength="300" placeholder="Where these settings came from, e.g. the machine's programming manual"></div>
<h2>General</h2>
<div class="field"><label for="machineMode">Machine type</label><select id="machineMode"><option value="auto">Automatic</option><option value="mill">Mill</option><option value="latheDiameter">Lathe (Diameter)</option><option value="latheRadius">Lathe (Radius)</option></select></div>
<div class="field"><label for="gCodeDialectId">Built-in codes</label><select id="gCodeDialectId"></select></div>
<div class="field"><label for="semicolonMode">A ; in the middle of a line</label><select id="semicolonMode" title="FANUC and Haas end the block at ;. LinuxCNC and Mach treat the rest of the line as a comment."><option value="endOfBlock">Ends the block (FANUC, Haas)</option><option value="comment">Starts a comment (LinuxCNC, Mach)</option></select></div>
<div class="field"><label for="requiresSemicolons">Requires semicolons</label><div><input id="requiresSemicolons" type="checkbox"> <label for="requiresSemicolons">Add ; when formatting</label></div></div>
<div class="field"><label for="requiresPercentDelimiters">Requires % delimiters</label><div><input id="requiresPercentDelimiters" type="checkbox"> <label for="requiresPercentDelimiters">Add % at the start and end when formatting</label></div></div>
<div class="field"><label for="emptyMacros">Empty macros</label><select id="emptyMacros" title="An empty macro: #100=#0, or an argument left out of a G65 call. The usual rule is that EQ and NE tell it from 0, and X#100 is ignored."><option value="empty">Not the same as 0 (usual)</option><option value="zero">Same as 0</option></select></div>
<div class="field"><label for="signedAngles">Signed angles</label><div><input id="signedAngles" type="checkbox" title="FANUC parameter 6004 bit 0 (NAT). Off, the FANUC default: ASIN[-0.5] is 330 and ATAN[-1]/[-1] is 225. On: -30 and -135."> <label for="signedAngles">ASIN gives -90 to 90 and ATAN -180 to 180 (FANUC NAT)</label></div></div>
<div class="field"><label for="roundInWords">ROUND in a position</label><select id="roundInWords" title="Only for ROUND right inside a word, such as X[ROUND[#1]]. #2=ROUND[#1] is a whole number on every control."><option value="inputStep">X[ROUND[12.3456]] is X12.346 (FANUC, Haas)</option><option value="wholeNumber">X[ROUND[12.3456]] is X12 (Mitsubishi, LinuxCNC)</option></select></div>
<div class="field"><label for="usableMacros">Usable macros</label><input id="usableMacros" maxlength="1000" placeholder="Not checked" aria-describedby="usableMacrosHelp"></div>
<p id="usableMacrosHelp" class="help">The macros programs on this machine can use, such as 1-33, 100-199, 500-999, 1001-. Alert warns about any other. Include the system variables you use; 1001- is 1001 and up. Leave it empty for no check.</p>
<div class="field"><label for="subprogramNumbers">Subprogram numbers</label><select id="subprogramNumbers" title="Only matters for M98 P numbers of five digits or more, without an L."><option value="program">M98 P31000 runs O31000</option><option value="repeatsFirst">M98 P31000 runs O1000 three times (FANUC)</option></select></div>
<div class="field"><label for="m97LocalCall">M97</label><div><input id="m97LocalCall" type="checkbox"> <label for="m97LocalCall">M97 P21 calls N21 in this program (Haas)</label></div></div>
<div class="field"><label for="subprogramFolder">Subprogram folder</label><div class="folder"><input id="subprogramFolder" maxlength="500" placeholder="None" aria-describedby="subprogramFolderHelp"><button id="browseFolder" type="button">Browse…</button></div></div>
<p id="subprogramFolderHelp" class="help">Searched when a called program isn't in the program's file or folder: for example, stand-ins for probing macros that are in the control. Keep them apart from your programs, so one isn't loaded over the real macro. A relative path is from the workspace folder.</p>
<div class="field"><label for="g53Motion">G53 without G0 or G1</label><select id="g53Motion" title="How fast G53 Z0. moves after a G1, with no G0 on its own line. A Mitsubishi can also be set up to always move it at rapid."><option value="rapid">Always moves at rapid (FANUC)</option><option value="modal">Uses the G0 or G1 that is on (Mitsubishi, LinuxCNC)</option></select></div>
<div class="field"><label for="scalingSteps">Scaling steps (G51)</label><select id="scalingSteps" title="What P2000 means in G51 X0. Y0. P2000. A P with a decimal point is always the factor itself."><option value="unset">Not set: read as 0.00001, with a note</option><option value="hundredThousandth">0.00001: P200000 is twice the size</option><option value="thousandth">0.001: P2000 is twice the size</option><option value="factor">The factor itself: P2 is twice the size (Haas)</option></select></div>
<div class="field"><label for="cssSurfaceSpeedUnit">CSS surface-speed units</label><select id="cssSurfaceSpeedUnit" title="The unit of G96 S. By G20/G21: ft/min in an inch program, otherwise m/min."><option value="program">By G20/G21</option><option value="mPerMin">m/min</option><option value="sfm">ft/min</option></select></div>
<div class="field"><label for="maxSpindleRpm">Maximum spindle RPM</label><input id="maxSpindleRpm" type="number" min="0" step="any" required></div>
<p class="help">Zero leaves the machine limit unspecified. Estimates use the lower of this limit and the program's maximum spindle speed clamp (G50 S on a lathe).</p>
<h2>C-axis</h2>
<div class="field"><label for="cAxisCoordinates">Coordinates after a move</label><select id="cAxisCoordinates"><option value="wrapped">Wrap angle to 0–360°</option><option value="continuous">Continuous angle (can exceed 360°)</option></select></div>
<div class="field"><label for="cAxisResetOnDisable">Reset on disengagement</label><div><input id="cAxisResetOnDisable" type="checkbox"> <label for="cAxisResetOnDisable">Reset C to zero</label></div></div>
<div class="field"><label for="cAxisTravel">Absolute C travel</label><select id="cAxisTravel"><option value="direct">Use programmed angle</option><option value="shortest">Shortest route</option><option value="positive">Positive direction</option><option value="negative">Negative direction</option></select></div>
<p class="help">From C350 to C10, the programmed route is -340 degrees; the shortest route is +20 degrees. Incremental H and G91 moves keep their commanded travel. These rules apply to lathe C motion outside polar interpolation.</p>
<div class="field"><label for="rotaryFeedRule">Rotary feed interpretation</label><select id="rotaryFeedRule"><option value="degrees">1 degree counts as 1 mm (FANUC, Mitsubishi)</option><option value="scaledDegrees">Scaled degrees contribute to feed</option><option value="physical">Physical swept distance</option><option value="linearOnly">Linear-axis distance only</option></select></div>
<div class="field"><label for="rotaryFeedScale">Units per degree</label><input id="rotaryFeedScale" type="number" min="0" step="any" required></div>
<p id="rotaryFeedHelp" class="help"></p>
<p class="help">Disengagement uses the machine's C-axis mode-off binding.</p>
<div id="rotaryAxesFields">
<h2>Rotary axes (mill)</h2>
<p id="rotaryAxesHelp" class="help">With these, Vision draws the tool going around the part as the table or head turns, and tilted planes (G53.1) can be worked out. Axis 1 is the one nearest the part on a table, or nearest the tool on a head. The centre is a point the axis turns around, in machine coordinates (G53). Leave the letter empty if the machine doesn’t have the axis.</p>
<table><thead><tr><th>Setting</th><th>Axis 1</th><th>Axis 2</th></tr></thead><tbody>
${getRotaryFields().map(([field, label, input]) => `<tr><th>${label}</th>${[0, 1].map(index => `<td>${input.replace("<select", `<select id="rotary-${index}-${field}" aria-label="${vscode.l10n.t("Rotary axis {0}: {1}", index + 1, label)}" aria-describedby="rotaryAxesHelp"`).replace("<input", `<input id="rotary-${index}-${field}" aria-label="${vscode.l10n.t("Rotary axis {0}: {1}", index + 1, label)}" aria-describedby="rotaryAxesHelp" type="number" step="any"`)}</td>`).join("")}</tr>`).join("\n")}
</tbody></table>
<p class="help">The positive direction is seen from the axis’s + end. Most tables turn clockwise, so that the tool goes counter-clockwise around the part.</p>
</div>
<h2>Tailstock and machine commands</h2>
<h3 id="nonMotionCodesHeading">Codes that aren't moves</h3>
<div id="commandHeader" class="command-row command-header" aria-hidden="true"><span>Code</span><span>Name</span><span>Group</span><span></span><span></span></div>
<div id="commandRows" role="group" aria-labelledby="nonMotionCodesHeading" aria-describedby="nonMotionCodesHelp"></div><button id="addCommand" type="button">+ Add code</button>
<div id="nonMotionCodesHelp" class="help"><p>Codes your machine builder added, such as door or tailstock commands. Copy them from this machine's manual: the same code can mean something different on another machine.</p>
<ul>
<li><b>M-code:</b> KAIJU notes it and moves on. A move on the same line still runs.</li>
<li><b>G-code:</b> the other words on its line belong to that code. They move no axis and don't change the tool, speed, feed or mode.</li>
<li><b>Name:</b> what the code does, shown when you hover it and in Vision, Chronoblade and Alert.</li>
<li>${vscode.l10n.t("{0} codes that switch each other, such as M80 {1} and M81 {2} in group {3}. The Sense bar shows the last one used. Leave it empty for a code that just does one thing.", `<b>${vscode.l10n.t("Group:")}</b>`, `<i>${vscode.l10n.t("Open door")}</i>`, `<i>${vscode.l10n.t("Close door")}</i>`, `<i>${vscode.l10n.t("Door")}</i>`)}</li>
</ul>
<p>A code already set on the Controls or Cycles tab can't be added here.</p></div>
<h3>Turret position after a code</h3>
<div class="field"><label for="afterCode">Code</label><input id="afterCode" maxlength="20" placeholder="None" aria-describedby="afterCodeHelp"></div>
<div class="pairs">${["X", "Y", "Z", "U", "V", "W"].map(axis => `<div class="field"><label for="after${axis}">${axis}</label><input id="after${axis}" type="number" step="any" placeholder="Unchanged"></div>
<div class="field"><label for="after${axis}Word">${vscode.l10n.t("{0} from word", axis)}</label><input id="after${axis}Word" maxlength="1" placeholder="None"></div>`).join("\n")}</div>
<p id="afterCodeHelp" class="help">Optional, for one listed G-code that leaves the turret somewhere else, such as one that fetches the tailstock. KAIJU draws no move for it; the next move starts from here. X, Y and Z are machine positions (G53); U, V and W shift X, Y and Z from where they were. Leave a box empty to keep that axis. A letter takes the value from that word on the block instead: V beside X uses the block's V as X. The number is used when the block doesn't have that word.</p>
<h2>Startup modes</h2>
<div class="field"><label for="startupFeedMode">Feed mode</label><select id="startupFeedMode"><option value="machine">Machine type default</option><option value="perMinute">Feed per minute</option><option value="perRev">Feed per revolution</option></select></div>
<div class="field"><label for="startupPlane">Arc plane</label><select id="startupPlane"><option value="xy">X-Y on a mill, X-Z on a lathe</option><option value="xz">X-Z</option><option value="yz">Y-Z</option></select></div>
<div class="field"><label for="startupDistanceMode">Distance mode</label><select id="startupDistanceMode"><option value="absolute">Absolute</option><option value="incremental">Incremental</option></select></div>
<div class="field"><label for="startupSpindleMode">Spindle mode</label><select id="startupSpindleMode"><option value="fixed">Fixed RPM</option><option value="css">Constant surface speed</option></select></div>
<p class="help">Used until the program commands another mode. Feed and spindle values still come from the program.</p>
</div>
<div id="safetyPane" role="tabpanel" aria-labelledby="safetyTab" hidden>
<h2>Tool change position</h2>
<div class="field"><label for="toolChangeZFrame">Check Z in</label><select id="toolChangeZFrame" aria-describedby="toolChangeZFrameHelp"><option value="work">Active work coordinates</option>${['G54','G55','G56','G57','G58','G59'].map(code => `<option value="${code}">${code}</option>`).join('')}<option value="machine">Machine coordinates (G53)</option></select></div>
<p id="toolChangeZFrameHelp" class="help">Active work coordinates measures Z in the offset in use at each tool change. G54 to G59 always measures in that offset, whichever is in use. When Z was reached in another offset, KAIJU needs both Z offsets, from the Offsets tab or the program, or it skips that tool change.</p>
<div class="field"><label for="toolChangeZ">Minimum Z</label><input id="toolChangeZ" type="number" step="any" placeholder="No minimum" aria-describedby="toolChangeZHelp"></div>
<div class="field"><label for="toolChangeMaxZ">Maximum Z</label><input id="toolChangeMaxZ" type="number" step="any" placeholder="No maximum" aria-describedby="toolChangeZHelp"></div>
<p id="toolChangeZHelp" class="help">Enter the limits in program units. Leave either bound blank to check only the other bound.</p>
<h2>Feed and spindle limits</h2>
<div class="field"><label for="maxCuttingFeed">Maximum cutting feed</label><input id="maxCuttingFeed" type="number" step="any" placeholder="Not checked"></div>
<div class="field"><label for="cuttingFeedUnits">Cutting feed units</label><select id="cuttingFeedUnits"><option value="mm">mm/min</option><option value="inch">in/min</option></select></div>
<div class="field"><label for="spindleWarningRpm">Spindle warning RPM</label><input id="spindleWarningRpm" type="number" step="any" placeholder="Not checked"></div>
<label id="requireCssLimitField"><input id="requireCssLimit" type="checkbox"> Require a programmed RPM limit while running in constant surface speed</label>
<h2>Spindle stopped on a cutting move</h2>
<div id="warnMillSpindleStoppedField"><label><input id="warnMillSpindleStopped" type="checkbox"> Mill spindle</label></div>
<div id="warnLatheSpindleStoppedField"><label><input id="warnLatheSpindleStopped" type="checkbox"> Lathe main spindle</label></div>
<div id="warnLiveToolStoppedField"><label><input id="warnLiveToolStopped" type="checkbox"> Live tool</label></div>
<p class="help">Use KAIJU Quick Toggles → Safety Alerts to pause or resume these checks.</p>
</div>
<div id="timingPane" role="tabpanel" aria-labelledby="timingTab" hidden>
<h2>Motion &amp; tool timing</h2>
<div class="field"><label for="rapidRate">G0 rapid rate</label><input id="rapidRate" type="number" min="0" step="any" required></div>
<div class="field"><label for="rapidRateUnits">Rapid rate units</label><select id="rapidRateUnits" title="The unit you entered the rapid rates in. mm/min or in/min are converted for G20 (inch) and G21 (mm) programs."><option value="program">Program units per minute (as the program)</option><option value="mm">mm/min</option><option value="inch">in/min</option></select></div>
<p class="help">Rapid rates are in the units chosen here. Zero leaves rapid time unknown.</p>
<div class="field"><label for="rapidPath">G0 path</label><select id="rapidPath"><option value="straight">Straight: all axes arrive together</option><option value="independent">Dogleg: each axis at its own rapid rate</option></select></div>
<div class="field"><label for="rapidX">X rapid rate</label><input id="rapidX" type="number" min="0" step="any" placeholder="Use G0 rapid rate"></div>
<div class="field"><label for="rapidY">Y rapid rate</label><input id="rapidY" type="number" min="0" step="any" placeholder="Use G0 rapid rate"></div>
<div class="field"><label for="rapidZ">Z rapid rate</label><input id="rapidZ" type="number" min="0" step="any" placeholder="Use G0 rapid rate"></div>
<div class="field"><label for="rapidC">C rapid rate (degrees/min)</label><input id="rapidC" type="number" min="0" step="any" placeholder="Unknown"></div>
<p class="help">X/Y/Z rates are for physical axis travel, in the same units. With axis rates, the longest moving-axis time sets the rapid estimate. Acceleration is not included.</p>
<div class="field"><label for="toolChangeSeconds">Tool change (seconds)</label><input id="toolChangeSeconds" type="number" min="0" step="any" aria-describedby="toolChangeHelp" required></div>
<p id="toolChangeHelp" class="help">Base time for a tool change, including a move to an adjacent turret station.</p>
<div class="field"><label for="extraStationSeconds">Extra station (seconds)</label><input id="extraStationSeconds" type="number" min="0" step="any" aria-describedby="extraStationHelp" required></div>
<p id="extraStationHelp" class="help">Added for each indexing step beyond an adjacent move. A three-step move adds twice this value to the base time.</p>
<div class="field"><label for="turretStationCount">Turret station count</label><input id="turretStationCount" type="number" min="0" step="1" required></div>
<div class="field"><label for="turretIndexing">Turret indexing</label><select id="turretIndexing"><option value="shortest">Shortest route</option><option value="increasing">Increasing station numbers</option><option value="decreasing">Decreasing station numbers</option></select></div>
<p class="help">A station count enables wrap-around indexing: on a 12-station turret, 12 to 1 is adjacent in the increasing direction. Zero keeps the existing station-number difference estimate.</p>
<h2>Custom M-code timings</h2>
<p class="help">Add an M code and the seconds it takes, such as M05 or M86. Each executed occurrence contributes to Chronoblade's Other time.</p>
<div id="customTimes"></div><button id="addTiming" type="button">Add M code</button>
</div>
<div id="offsetsPane" role="tabpanel" aria-labelledby="offsetsTab" hidden>
<h2>Shared work reference shift</h2>
<p id="workReferenceShiftHelp" class="help">Use this when all tools are touched off to the same reference and the work origin in Vision needs to match that reference on the machine. Enter signed values in machine units, with X in the profile’s radius or diameter convention. If the G54 Z offset is −220 and the shared touch-off puts work Z0 at machine Z+100, enter +320 for Z. This shift applies to G54–G59. G53 uses machine coordinates.</p>
${['X','Y','Z'].map(axis => `<div class="field"><label for="workShift${axis}">${vscode.l10n.t("{0} shift", axis)}</label><input id="workShift${axis}" type="number" step="any" required aria-describedby="workReferenceShiftHelp"></div>`).join('')}
<h2>Reference positions (G30)</h2>
<p id="referencePositionsHelp" class="help">Where G30 sends each axis, in machine coordinates (G53): P2 (or no P), P3 and P4. They are parameters on the control. X follows the profile’s radius or diameter convention. Leave an axis empty if you don’t know it: KAIJU then doesn’t draw the move there, and the axis is unknown until the program moves it again. G28 goes to machine zero.</p>
<table><thead><tr><th>Position</th><th>X</th><th>Y</th><th>Z</th></tr></thead><tbody>
${[2,3,4].map(number => `<tr><th>P${number}</th>${['x','y','z'].map(axis => `<td><input id="reference-${number}-${axis}" aria-label="${vscode.l10n.t("Reference position {0} {1}", number, axis.toUpperCase())}" aria-describedby="referencePositionsHelp" type="number" step="any" placeholder="Not set"></td>`).join('')}</tr>`).join('')}
</tbody></table>
<h2>Default work offsets</h2>
<p class="help">Frame origins relative to G53 machine zero. X/Y/Z use machine units and the selected radius/diameter convention; C uses degrees. Vision and Chronoblade use these unless this program has saved offset overrides. Offsets shift coordinates; selecting another frame does not itself move the tool.</p>
<table><thead><tr><th>Frame</th><th>X</th><th>Y</th><th>Z</th><th>C (degrees)</th></tr></thead><tbody>
${['G54','G55','G56','G57','G58','G59'].map(code => `<tr><th>${code}</th>${['x','y','z','c'].map(axis => `<td><input id="offset-${code}-${axis}" aria-label="${vscode.l10n.t("{0} {1} offset", code, axis.toUpperCase())}" type="number" step="any" required></td>`).join('')}</tr>`).join('')}
</tbody></table>
</div>
${renderBindingTablePanes({ beforeCycles: `<h2>Cycle parameters</h2>
<div class="field"><label for="peckClearance">G83 peck clearance</label><input id="peckClearance" type="number" min="0" step="any" required></div>
<p class="help">How far above the last bottom a G83 peck rapids back to before feeding again (a FANUC parameter, in program units). Typical values are 0.5 to 1 mm.</p>
<div class="field"><label for="chipBreakRetract">G73 chip-break retract</label><input id="chipBreakRetract" type="number" min="0" step="any" required></div>
<p class="help">How far a G73 peck, or a lathe’s G83 or G87, backs off to break the chip (a FANUC parameter, in program units).</p>
<div id="threadFields"><div class="field"><label for="threadPullOut">Thread pull-out</label><input id="threadPullOut" type="number" min="0" step="any" required></div>
<p class="help">How early a G92 thread, or a Haas G76, starts to pull out, in leads: 1 is one lead before the end. FANUC parameter 5130 counts it in tenths, so 10 there is 1 here. On a Haas it’s Setting 95.</p>
<div class="field"><label for="threadSmallestCut">Smallest thread cut</label><input id="threadSmallestCut" type="number" min="0" step="any" required></div>
<p class="help">The least a G76 pass cuts when the program doesn’t say, in program units. 0 is no limit. FANUC parameter 5140, or Setting 99 on a Haas.</p></div>` })}
</form></section></main>
<script nonce="${nonce}">
const api = acquireVsCodeApi();
const initial = JSON.parse(document.getElementById('profileData').textContent);
const byId = id => document.getElementById(id);
const copy = value => JSON.parse(JSON.stringify(value));
let profiles = copy(initial.profiles), selectedId = initial.currentId, defaultId = initial.defaultId, currentId = initial.currentId;
let dirty = false, busy = false;
// The list the page started from, once it isn't the one it opened with.
let loaded;
const keys = ['label','shortName','control','source','description','peckClearance','chipBreakRetract','threadPullOut','threadSmallestCut','toolChangeZ','toolChangeMaxZ','toolChangeZFrame','maxCuttingFeed','cuttingFeedUnits','spindleWarningRpm','requireCssLimit','warnMillSpindleStopped','warnLatheSpindleStopped','warnLiveToolStopped',${Object.keys(AFTER_DEFAULTS).map(key => `'${key}'`).join(",")},'semicolonMode','emptyMacros','signedAngles','roundInWords','g53Motion','scalingSteps','rapidPath','usableMacros','subprogramNumbers','m97LocalCall','subprogramFolder','rapidRateUnits','machineMode','gCodeDialectId','rapidRate','toolChangeSeconds','extraStationSeconds','cAxisCoordinates','cAxisResetOnDisable','requiresSemicolons','requiresPercentDelimiters','cssSurfaceSpeedUnit','maxSpindleRpm','cAxisTravel','rotaryFeedRule','rotaryFeedScale','startupFeedMode','startupPlane','startupDistanceMode','startupSpindleMode','turretStationCount','turretIndexing','rapidX','rapidY','rapidZ','rapidC'];
const axisKeys = { rapidX: 'x', rapidY: 'y', rapidZ: 'z', rapidC: 'c' };
const shiftKeys = { workShiftX: 'x', workShiftY: 'y', workShiftZ: 'z' };
keys.push(...Object.keys(shiftKeys));
const offsetKeys = {};
for (const code of ['G54','G55','G56','G57','G58','G59']) for (const axis of ['x','y','z','c']) { const id = 'offset-' + code + '-' + axis; offsetKeys[id] = { code, axis }; keys.push(id); }
const referenceKeys = {};
for (const number of [2,3,4]) for (const axis of ['x','y','z']) { const id = 'reference-' + number + '-' + axis; referenceKeys[id] = { number, axis }; keys.push(id); }
// Two rotary axes: a field is one of its own, or a place in its axis or centre.
const rotaryKeys = {};
for (const index of [0,1]) for (const field of ['letter','carries','axis','positive','pivotX','pivotY','pivotZ','min','max','rapidRate']) { const id = 'rotary-' + index + '-' + field; rotaryKeys[id] = { index, field }; keys.push(id); }
const rotaryDirections = { X: [1,0,0], Y: [0,1,0], Z: [0,0,1] };
const pivotFields = { pivotX: 0, pivotY: 1, pivotZ: 2 };
function readRotary(profile, {index, field}) {
 const axis = profile.rotaryAxes?.[index]; if (!axis || !axis.letter) return '';
 if (field === 'axis') return Object.keys(rotaryDirections).find(name => String(rotaryDirections[name]) === String(axis.axis)) || 'other';
 return field in pivotFields ? axis.pivot?.[pivotFields[field]] ?? 0 : axis[field] ?? '';
}
function writeRotary(profile, {index, field}, value) {
 const axes = copy(profile.rotaryAxes || []); while (axes.length <= index) axes.push({ letter: '' });
 const axis = axes[index];
 if (field === 'letter') {
  // A new axis starts as the usual one with its letter.
  if (value) axes[index] = axis.letter ? { ...axis, letter: value } : { letter: value, carries: 'table', axis: rotaryDirections[{ A: 'X', B: 'Y', C: 'Z' }[value]], positive: 'leftHanded', pivot: [0,0,0] };
  else axes[index] = { letter: '' };
 }
 else if (!axis.letter) return;
 else if (field === 'axis') { if (rotaryDirections[value]) axis.axis = rotaryDirections[value]; }
 else if (field in pivotFields) axis.pivot = [0,1,2].map(place => place === pivotFields[field] ? (value === '' ? 0 : Number(value)) : axis.pivot?.[place] ?? 0);
 else if (field === 'min' || field === 'max' || field === 'rapidRate') { if (value === '') delete axis[field]; else axis[field] = Number(value); }
 else axis[field] = value;
 while (axes.length && !axes[axes.length - 1].letter) axes.pop();
 profile.rotaryAxes = axes;
}
function showRotary() {
 for (const id of Object.keys(rotaryKeys)) { byId(id).value = readRotary(selected(), rotaryKeys[id]); if (rotaryKeys[id].field !== 'letter') byId(id).disabled = busy || builtIn(selected().id) || !selected().rotaryAxes?.[rotaryKeys[id].index]?.letter; }
}
const checkboxes = new Set(['cAxisResetOnDisable','requiresSemicolons','requiresPercentDelimiters','m97LocalCall','signedAngles','requireCssLimit','warnMillSpindleStopped','warnLatheSpindleStopped','warnLiveToolStopped']);
const numeric = new Set(['rapidRate','toolChangeSeconds','extraStationSeconds','maxSpindleRpm','rotaryFeedScale','turretStationCount','peckClearance','chipBreakRetract','threadPullOut','threadSmallestCut']);
// Numbers that may be empty.
const optionalNumeric = new Set(['toolChangeZ','toolChangeMaxZ','maxCuttingFeed','spindleWarningRpm',${AFTER_NUMBER_KEYS.map(key => `'${key}'`).join(",")}]);
const timingDrafts = new Map();
const selected = () => profiles.find(profile => profile.id === selectedId) || profiles[0];
// Generic Machine, Generic Mill and Generic Lathe: read-only, never saved.
const builtIn = id => initial.builtInIds.includes(id);
function option(select, value, label) { const node = document.createElement('option'); node.value = value; node.textContent = label; select.append(node); }
function notice(text, error) { byId('notice').textContent = text || ''; byId('notice').classList.toggle('error', !!error); }
function controls() {
 byId('save').disabled = !dirty || busy;
 byId('use').disabled = busy || (selectedId === defaultId && !dirty);
 for (const id of ['newProfile','copyProfile','createProfile','cancelCreate','confirmDelete','cancelDelete']) byId(id).disabled = busy;
 byId('deleteProfile').disabled = busy || builtIn(selected().id);
 for (const key of keys) byId(key).disabled = busy || builtIn(selected().id);
 showRotary();
 byId('addTiming').disabled = byId('browseFolder').disabled = byId('addCommand').disabled = busy || builtIn(selected().id);
 for (const row of byId('commandRows').children) for (const field of row.children) field.disabled = busy || builtIn(selected().id);
 for (const row of byId('customTimes').children) for (const field of row.children) field.disabled = busy || builtIn(selected().id);
}
function list() {
 byId('profileList').replaceChildren();
 for (const profile of profiles) {
  const button = document.createElement('button'); button.type = 'button'; button.className = 'choice' + (profile.id === selectedId ? ' selected' : '');
  button.textContent = profile.label; button.title = profile.label; button.disabled = busy;
  const small = document.createElement('small');
  small.textContent = [builtIn(profile.id) ? 'Built in' : '', profile.id === defaultId ? 'Current machine' : '', profile.id === currentId && currentId !== defaultId ? 'This program' : '', profile.shortName ? '“' + profile.shortName + '”' : ''].filter(Boolean).join(' · ');
  button.append(small); button.onclick = () => { selectedId = profile.id; render(); }; byId('profileList').append(button);
 }
}
function render() {
 const profile = selected(); selectedId = profile.id;
 byId('deleteForm').hidden = true;
 byId('heading').textContent = profile.label;
 for (const key of keys) {
  if (offsetKeys[key]) { const {code, axis} = offsetKeys[key]; byId(key).value = profile.workOffsets?.[code]?.[axis] ?? 0; }
  else if (shiftKeys[key]) byId(key).value = profile.workReferenceShift?.[shiftKeys[key]] ?? 0;
  else if (referenceKeys[key]) { const {number, axis} = referenceKeys[key]; byId(key).value = profile.referencePositions?.[number]?.[axis] ?? ''; }
  else if (rotaryKeys[key]) byId(key).value = readRotary(profile, rotaryKeys[key]);
  else if (checkboxes.has(key)) byId(key).checked = profile[key] === true;
  else byId(key).value = axisKeys[key] ? (profile.rapidRates && profile.rapidRates[axisKeys[key]]) ?? '' : profile[key] ?? '';
 }
 feedHelp();
 safetyFields();
 renderTimes(); renderCommands(); list(); controls();
 if (typeof bindingTable !== 'undefined') bindingTable.render();
}
function safetyFields() {
 const profile = selected();
 const lathe = getCodes(profile).bindings?.lathe;
 byId('warnMillSpindleStoppedField').hidden = profile.machineMode.startsWith('lathe');
 byId('warnLatheSpindleStoppedField').hidden = profile.machineMode === 'mill';
 byId('threadFields').hidden = profile.machineMode === 'mill';
 byId('rotaryAxesFields').hidden = profile.machineMode.startsWith('lathe');
 byId('requireCssLimitField').hidden = profile.machineMode === 'mill' || !lathe?.['${G_CODE_OPERATIONS.SPINDLE_CSS}'];
 byId('warnLiveToolStoppedField').hidden = profile.machineMode === 'mill' || !(lathe?.['liveTool.clockwise'] || lathe?.['liveTool.counterclockwise']);
}
function feedHelp() {
 const help = {
  degrees: 'Each degree counts as 1 mm, combined with X/Y/Z travel, as on FANUC and Mitsubishi. For C on a lathe, and A, B and C on a mill.',
  scaledDegrees: 'Each degree counts as this many mm, combined with X/Y/Z travel. On a Haas mill it is the diameter in Setting 34 or 79 × 3.1416 / 360.',
  physical: 'Feed follows the physical swept path, including rotation at the changing radius and simultaneous linear motion. On a mill the radius is not known, so the time is unknown.',
  linearOnly: 'Feed follows X/Y/Z travel only. A move that only turns has unknown time under this rule.'
 };
 byId('rotaryFeedHelp').textContent = help[selected().rotaryFeedRule] || help.degrees;
 byId('rotaryFeedScale').parentElement.hidden = selected().rotaryFeedRule !== 'scaledDegrees';
}
function setTab(tab) {
 for (const name of ['machine','safety','timing','offsets','controls','cycles']) {
  byId(name + 'Pane').hidden = name !== tab;
  byId(name + 'Tab').setAttribute('aria-selected', String(name === tab));
  byId(name + 'Tab').classList.toggle('primary', name === tab);
 }
}
byId('machineTab').onclick = () => setTab('machine');
byId('safetyTab').onclick = () => setTab('safety');
byId('timingTab').onclick = () => setTab('timing');
byId('offsetsTab').onclick = () => setTab('offsets');
byId('controlsTab').onclick = () => setTab('controls');
byId('cyclesTab').onclick = () => setTab('cycles');
// Each machine's own codes, edited in the Controls and Cycles tabs. Drafts are
// kept per built-in set, so switching the set back restores them.
const ownCodes = new Map();
const codesKey = machine => machine.id + '|' + machine.gCodeDialectId;
const builtInCodes = machine => initial.bindings.builtIns.find(codes => codes.id === machine.gCodeDialectId);
profiles.forEach(readOwnCodes);
function readOwnCodes(machine) {
 ownCodes.delete(codesKey(machine));
 if (machine.bindings && builtInCodes(machine)) addOwnCodes(machine, machine.bindings);
}
function addOwnCodes(machine, changes) {
 const base = builtInCodes(machine), bindings = copy(base.bindings);
 for (const mode of ['mill','lathe']) Object.assign(bindings[mode], copy(changes?.[mode] || {}));
 const codes = { label: base.label, builtIn: false, bindings };
 ownCodes.set(codesKey(machine), codes);
 return codes;
}
function getCodes(machine, forEdit) {
 const base = builtInCodes(machine);
 if (!base && !forEdit) return { ...initial.bindings.builtIns[0], unavailable: true };
 if (!base) { machine.gCodeDialectId = initial.bindings.builtIns[0].id; byId('gCodeDialectId').value = machine.gCodeDialectId; }
 return ownCodes.get(codesKey(machine)) || (forEdit ? addOwnCodes(machine) : base);
}
const bindingTable = (${bindingTableClient.toString()})({
 data: initial.bindings,
 getMachine: () => selected(),
 getCodes,
 isLocked: () => busy,
 isBuiltIn: id => builtIn(id),
 markDirty: () => { markDirty(); safetyFields(); },
 openCodex: topic => api.postMessage({ type: 'openCodex', topic }),
 newCycle: () => api.postMessage({ type: 'newCycle' })
});
function draftTimes(profile) {
 if (!timingDrafts.has(profile.id)) timingDrafts.set(profile.id, Object.entries(profile.customTimes || {}).map(([code, seconds]) => ({ code, seconds })));
 return timingDrafts.get(profile.id);
}
function markDirty() { clearSaved(); dirty = true; controls(); }
// The first edit after a save: "Machines saved." is no longer the whole story.
function clearSaved() { if (!dirty) notice(''); }
function renderTimes() {
 byId('customTimes').replaceChildren();
 draftTimes(selected()).forEach((entry, index) => {
  const row = document.createElement('div'); row.className = 'timing-row';
  const code = document.createElement('input'); code.value = entry.code; code.placeholder = 'M05'; code.setAttribute('aria-label', 'M code');
  const seconds = document.createElement('input'); seconds.type = 'number'; seconds.min = '0'; seconds.step = 'any'; seconds.value = entry.seconds; seconds.setAttribute('aria-label', 'Duration in seconds');
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove';
  const name = document.createElement('span'); name.className = 'code-name';
  code.addEventListener('input', () => { entry.code = code.value; refreshCodeLinks(); markDirty(); });
  seconds.addEventListener('input', () => { entry.seconds = seconds.value === '' ? null : Number(seconds.value); refreshCodeLinks(); markDirty(); });
  remove.onclick = () => { draftTimes(selected()).splice(index, 1); renderTimes(); markDirty(); };
  row.append(code, seconds, name, remove); byId('customTimes').append(row);
 }); refreshCodeLinks();
}
// The machine's own codes, one row each: the code, an optional name and an
// optional group. The rows are written back to the machine on every change.
const commandDrafts = new Map();
function draftCommands(profile) {
 if (!commandDrafts.has(profile.id)) {
  const labels = profile.nonMotionCodeLabels || {};
  commandDrafts.set(profile.id, String(profile.nonMotionCodes || '').split(/[\\s,;]+/).filter(Boolean)
   .map(code => ({ code, name: labels[code]?.name || '', group: labels[code]?.group || '' })));
 }
 return commandDrafts.get(profile.id);
}
function syncCommands(profile) {
 const rows = draftCommands(profile).filter(entry => entry.code.trim());
 profile.nonMotionCodes = rows.map(entry => entry.code.trim()).join(', ');
 const labels = {};
 for (const entry of rows) if (entry.name.trim() || entry.group.trim()) labels[entry.code.trim()] = { name: entry.name.trim(), group: entry.group.trim() };
 profile.nonMotionCodeLabels = labels;
}
function renderCommands() {
 const drafts = draftCommands(selected());
 byId('commandHeader').hidden = !drafts.length;
 byId('commandRows').replaceChildren();
 drafts.forEach((entry, index) => {
  const row = document.createElement('div'); row.className = 'command-row';
  const field = (key, placeholder, label, maxLength) => {
   const input = document.createElement('input'); input.value = entry[key]; input.placeholder = placeholder; input.maxLength = maxLength; input.setAttribute('aria-label', label);
   input.addEventListener('input', () => { entry[key] = input.value; syncCommands(selected()); refreshCodeLinks(); markDirty(); });
   return input;
  };
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×'; remove.title = 'Remove'; remove.setAttribute('aria-label', 'Remove ' + (entry.code || 'code'));
  remove.onclick = () => { draftCommands(selected()).splice(index, 1); syncCommands(selected()); renderCommands(); markDirty(); };
  const timed = document.createElement('button'); timed.type = 'button'; timed.className = 'code-link'; timed.onclick = () => setTab('timing');
  row.append(field('code', 'M80', 'Code', 12), field('name', 'Open door', 'Name', 60), field('group', 'Door', 'Group', 30), timed, remove);
  byId('commandRows').append(row);
 }); refreshCodeLinks();
}
// The two lists point at each other: a timed code's name on the Timing tab, and
// a listed code's time beside its row. Each value is still entered in one place.
const codeKey = text => { const match = /^([GM])0*(\\d+(?:\\.\\d+)?)$/i.exec(String(text || '').trim()); return match ? match[1].toUpperCase() + Number(match[2]) : ''; };
function refreshCodeLinks() {
 const profile = selected();
 const names = {};
 for (const entry of draftCommands(profile)) if (codeKey(entry.code) && entry.name.trim()) names[codeKey(entry.code)] = entry.name.trim();
 const times = {};
 for (const entry of draftTimes(profile)) if (codeKey(entry.code) && typeof entry.seconds === 'number' && Number.isFinite(entry.seconds) && entry.seconds >= 0) times[codeKey(entry.code)] = entry.seconds;
 draftTimes(profile).forEach((entry, index) => {
  const name = byId('customTimes').children[index]?.children[2]; if (!name) return;
  name.textContent = names[codeKey(entry.code)] || ''; name.title = name.textContent;
 });
 draftCommands(profile).forEach((entry, index) => {
  const timed = byId('commandRows').children[index]?.children[3]; if (!timed) return;
  const seconds = times[codeKey(entry.code)];
  timed.hidden = seconds === undefined;
  timed.textContent = seconds === undefined ? '' : seconds + ' s on Timing';
  timed.title = seconds === undefined ? '' : 'This code takes ' + seconds + ' s in cycle time. Change it on the Timing tab.';
 });
}
byId('addCommand').onclick = () => {
 draftCommands(selected()).push({ code: '', name: '', group: '' }); renderCommands(); markDirty();
 byId('commandRows').lastElementChild?.firstElementChild?.focus();
};
byId('browseFolder').onclick = () => api.postMessage({ type: 'browseFolder', id: selectedId, folder: byId('subprogramFolder').value });
byId('addTiming').onclick = () => { draftTimes(selected()).push({ code: '', seconds: 0 }); renderTimes(); markDirty(); };
function openCreate(duplicate) {
 byId('copyFrom').replaceChildren(); for (const profile of profiles) option(byId('copyFrom'), profile.id, profile.label);
 byId('copyFrom').value = duplicate ? selectedId : 'generic';
 byId('newName').value = duplicate ? selected().label + ' copy' : '';
 byId('createForm').hidden = false; byId('newName').focus();
}
byId('newProfile').onclick = () => openCreate(false);
byId('copyProfile').onclick = () => openCreate(true);
byId('deleteProfile').onclick = () => {
 if (busy || builtIn(selected().id)) return;
 byId('createForm').hidden = true;
 byId('deleteText').textContent = 'Delete ' + selected().label + ' and its codes, offsets and timings? Save machines makes it permanent.'
  + (selectedId === defaultId ? ' It is the current machine, so Generic Machine becomes current.' : '');
 byId('deleteForm').hidden = false; byId('cancelDelete').focus();
};
byId('cancelDelete').onclick = () => { byId('deleteForm').hidden = true; };
byId('confirmDelete').onclick = () => {
 const machine = selected(); if (busy || builtIn(machine.id)) return;
 profiles.splice(profiles.indexOf(machine), 1);
 selectedId = 'generic'; dirty = true; render();
 notice(machine.label + ' will be deleted when you save. Close this page without saving to keep it.');
};
byId('cancelCreate').onclick = () => { byId('createForm').hidden = true; };
byId('createProfile').onclick = () => {
 const label = byId('newName').value.trim(); if (!label || label.length > 80) { notice('Enter a name of up to 80 characters.', true); return; }
 const source = profiles.find(profile => profile.id === byId('copyFrom').value); if (!source) return;
 const profile = copy(source);
 // These say which machine the source is, not how it is set up.
 for (const key of ['shortName','checked','revision']) delete profile[key];
 profile.id = 'machine-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8); profile.label = label;
 timingDrafts.set(profile.id, copy(draftTimes(source)));
 const sourceCodes = ownCodes.get(codesKey(source)); if (sourceCodes) ownCodes.set(codesKey(profile), copy(sourceCodes));
 profiles.push(profile); selectedId = profile.id; dirty = true; byId('createForm').hidden = true; notice(''); render();
};
for (const key of keys) byId(key).addEventListener('input', () => {
 if (builtIn(selected().id) || busy) return;
 clearSaved();
 if (offsetKeys[key]) { const {code, axis} = offsetKeys[key]; selected().workOffsets = { ...selected().workOffsets, [code]: { ...selected().workOffsets?.[code], [axis]: byId(key).value === '' ? null : Number(byId(key).value) } }; }
 else if (shiftKeys[key]) selected().workReferenceShift = { ...selected().workReferenceShift, [shiftKeys[key]]: byId(key).value === '' ? null : Number(byId(key).value) };
 else if (referenceKeys[key]) { const {number, axis} = referenceKeys[key]; selected().referencePositions = { ...selected().referencePositions, [number]: { ...selected().referencePositions?.[number], [axis]: byId(key).value === '' ? null : Number(byId(key).value) } }; }
 else if (rotaryKeys[key]) writeRotary(selected(), rotaryKeys[key], byId(key).value);
 else if (axisKeys[key]) { selected().rapidRates = { ...selected().rapidRates, [axisKeys[key]]: byId(key).value === '' ? null : Number(byId(key).value) }; }
 else selected()[key] = checkboxes.has(key) ? byId(key).checked : numeric.has(key) || optionalNumeric.has(key) ? (byId(key).value === '' ? null : Number(byId(key).value)) : byId(key).value;
 if (key === 'rotaryFeedRule') feedHelp();
 if (key === 'machineMode' || key === 'gCodeDialectId') safetyFields();
 if (key === 'gCodeDialectId') notice('Now using the ' + (builtInCodes(selected())?.label || '') + ' codes' + (ownCodes.has(codesKey(selected())) ? ' with the changes made on this machine.' : '. Choose the previous set again before saving to get changed codes back.'));
 if (key === 'gCodeDialectId' || key === 'machineMode' || key === 'label') bindingTable.render();
 dirty = true; byId('heading').textContent = selected().label; list(); controls();
});
function send(type) {
 if (busy) return;
 if (profiles.some(profile => Object.values(profile.workReferenceShift || {}).some(shift => !Number.isFinite(shift)))) { setTab('offsets'); notice('Shared work reference shift needs finite X, Y, and Z values.', true); return; }
 if (profiles.some(profile => Object.values(profile.workOffsets || {}).some(offset => ['x','y','z','c'].some(axis => offset[axis] !== undefined && (typeof offset[axis] !== 'number' || !Number.isFinite(offset[axis])))))) { setTab('offsets'); notice('Each work offset needs finite X/Y/Z/C values.', true); return; }
 if (profiles.some(profile => !profile.label.trim() || [...numeric].some(key => typeof profile[key] !== 'number' || !Number.isFinite(profile[key]) || profile[key] < 0))) { notice('Each profile needs a name and valid non-negative timings.', true); return; }
 if (profiles.some(profile => !Number.isSafeInteger(profile.turretStationCount) || (profile.rotaryFeedRule === 'scaledDegrees' && profile.rotaryFeedScale <= 0) || Object.values(profile.rapidRates || {}).some(rate => rate !== null && (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0)))) { notice('Check the station count, axis rates, and angular feed scale.', true); return; }
 const unnamed = profiles.find(profile => !builtIn(profile.id) && draftCommands(profile).some(entry => !entry.code.trim() && (entry.name.trim() || entry.group.trim())));
 if (unnamed) { selectedId = unnamed.id; render(); setTab('machine'); notice("Each name or group under codes that aren't moves needs its code (" + unnamed.label + ").", true); return; }
 const output = [];
 for (const profile of profiles.filter(profile => !builtIn(profile.id))) {
  const customTimes = {};
  for (const entry of draftTimes(profile)) {
   const match = /^M0*([0-9]+)$/i.exec(entry.code.trim());
   if (!match || !Number.isSafeInteger(Number(match[1])) || typeof entry.seconds !== 'number' || !Number.isFinite(entry.seconds) || entry.seconds < 0) { setTab('timing'); notice('Each custom timing needs an M code and non-negative seconds (' + profile.label + ').', true); return; }
   const code = 'M' + Number(match[1]);
   if (Object.prototype.hasOwnProperty.call(customTimes, code)) { setTab('timing'); notice('Duplicate custom timing for ' + code + ' (' + profile.label + ').', true); return; }
   customTimes[code] = entry.seconds;
  }
  output.push({ ...profile, bindings: builtInCodes(profile) ? ownCodes.get(codesKey(profile))?.bindings : profile.bindings, requiresSemicolons: profile.requiresSemicolons === true, requiresPercentDelimiters: profile.requiresPercentDelimiters === true, customTimes });
 }
 const invalidSafety = profiles.find(profile => profile.toolChangeZ != null && profile.toolChangeMaxZ != null && profile.toolChangeZ > profile.toolChangeMaxZ
  || [profile.maxCuttingFeed, profile.spindleWarningRpm].some(value => value != null && !(value > 0)));
 if (invalidSafety) {
  selectedId = invalidSafety.id; render(); setTab('safety');
  notice('Minimum Z must be at or below maximum Z. Feed and RPM limits must be positive or blank.', true);
  return;
 }
 if (!byId('fields').reportValidity()) {
  // The browser can't point at a field on a tab that isn't open.
  const field = byId('fields').querySelector(':invalid'), pane = field.closest('[role=tabpanel]');
  if (pane) setTab(pane.id.replace('Pane', ''));
  notice((field.getAttribute('aria-label') || field.labels?.[0]?.textContent || 'A field') + ': ' + field.validationMessage, true);
  byId('fields').reportValidity();
  return;
 }
 busy = true; notice('Saving…'); controls(); list();
 api.postMessage({ type, profiles: output, loaded, selectedId });
}
// Shows the machines as they are now. Unsaved edits stay, beside machines added since.
function takeOver(message) {
 defaultId = message.defaultId; currentId = message.currentId;
 const started = loaded || initial.profiles;
 const added = (message.profiles || []).filter(machine => !started.some(known => known.id === machine.id));
 if (dirty) {
  loaded = [...started, ...added];
  for (const machine of copy(added)) if (!profiles.some(known => known.id === machine.id)) { profiles.push(machine); readOwnCodes(machine); }
 } else if (message.profiles) {
  loaded = message.profiles;
  profiles = copy(loaded); profiles.forEach(readOwnCodes);
  timingDrafts.clear(); commandDrafts.clear();
 }
 offerUnavailableCodes();
}
byId('save').onclick = () => send('save'); byId('use').onclick = () => send('use');
byId('fields').onsubmit = event => event.preventDefault();
window.addEventListener('message', event => {
 const message = event.data;
 if (message && message.type === 'showTab' && ['safety','timing','controls'].includes(message.tab)) { setTab(message.tab); return; }
 if (message && message.type === 'folder') {
  const machine = profiles.find(profile => profile.id === message.id);
  if (!machine || builtIn(machine.id) || busy) return;
  machine.subprogramFolder = message.folder; markDirty(); render();
  return;
 }
 if (message && message.type === 'cycles') {
  Object.assign(initial.bindings, { operations: message.operations, cycles: message.cycles }); bindingTable.render();
  return;
 }
 if (message && message.type === 'machines') {
  takeOver(message);
  if (dirty) { controls(); list(); } else { bindingTable.clearNotices(); render(); }
  return;
 }
 if (!message || !['saved','error'].includes(message.type)) return;
 busy = false; if (message.type === 'saved') { dirty = false; takeOver(message); render(); }
 notice(message.notice, message.type === 'error'); controls(); list();
});
for (const dialect of initial.dialects) option(byId('gCodeDialectId'), dialect.id, dialect.label);
const offeredCodes = new Set(initial.dialects.map(dialect => dialect.id));
function offerUnavailableCodes() {
 for (const { gCodeDialectId: id } of profiles) if (!offeredCodes.has(id)) { offeredCodes.add(id); option(byId('gCodeDialectId'), id, 'Unavailable: ' + id); }
}
offerUnavailableCodes();
render();
setTab(['safety','timing','offsets','controls','cycles'].includes(initial.tab) ? initial.tab : 'machine');
if (initial.notice) notice(initial.notice);
// Handlers are attached: automation (and anything else) can interact now.
document.body.setAttribute('data-ready', 'true');
</script></body></html>`;
	return localizeWebviewHtml(html, MACHINE_PROFILE_STRINGS, vscode.l10n.bundle);
}

module.exports = { registerMachineProfileEditor, renderMachineProfilesHtml };
