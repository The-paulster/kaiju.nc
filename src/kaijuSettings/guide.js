// Role: plain-language explanations, examples and pictures for the KAIJU
// Settings page. Every setting comes from package.json; this guide only adds
// help. Examples are produced by the real code (formatter, number formatter),
// so they always match what KAIJU does.

const vscode = require("vscode");

// Groups in page order, each with a one-line purpose.
const GROUPS = [
	{ id: "machine", title: vscode.l10n.t("Machine"), intro: vscode.l10n.t("Which machine every program is checked, drawn and timed as. Machines themselves are edited on the machine page.") },
	{ id: "alerts", title: vscode.l10n.t("Alerts"), intro: vscode.l10n.t("Squiggles and notes in the editor. Turn off the ones you don't want; each one explains itself when you hover over it.") },
	{ id: "format", title: vscode.l10n.t("Reconstructor (Format Document)"), intro: vscode.l10n.t("How Format Document tidies a program. The example under each option is the real formatter running on a sample.") },
	{ id: "trace", title: "Trace", intro: vscode.l10n.t("How KAIJU follows loops, jumps and macro values to work out what really runs.") },
	{ id: "vision", title: "Vision", intro: vscode.l10n.t("How toolpaths are drawn. Pictures update as you change a value.") },
	{ id: "chronoblade", title: "Chronoblade", intro: vscode.l10n.t("The cycle-time report.") },
	{ id: "sense", title: "Sense", intro: vscode.l10n.t("Hovers, N-label links and the modal status in the bottom bar.") },
	{ id: "display", title: vscode.l10n.t("Numbers and colours"), intro: vscode.l10n.t("How numbers and the bottom-bar items look everywhere in KAIJU.") },
	{ id: "macros", title: vscode.l10n.t("Macros, Alias and Orphan Killer"), intro: vscode.l10n.t("Named macros and the report of macros that are used but never set.") },
	{ id: "other", title: vscode.l10n.t("Other"), intro: vscode.l10n.t("Everything else.") }
];

const GROUP_FOR_PREFIX = [
	["machineProfiles.", "machine"], ["gCodeDialect.", "machine"], ["chronoblade.machineMode", "machine"],
	["alerts.", "alerts"], ["syntax.unresolvedGotos", "alerts"],
	["format.", "format"], ["trace.", "trace"], ["decomposition.", "trace"],
	["vision.", "vision"], ["chronoblade.", "chronoblade"], ["sense.", "sense"],
	["display.", "display"], ["syntax.toolDecorations", "display"],
	["alias.", "macros"], ["orphanKiller.", "macros"]
];

function groupFor(key) {
	const short = key.replace(/^kaijuNC\./, "");
	const match = GROUP_FOR_PREFIX.find(([prefix]) => short.startsWith(prefix));
	return match ? match[1] : "other";
}

// Core settings are the ones most people change; they're listed first and
// marked. Everything else is still here, explained.
const GUIDE = {
	"kaijuNC.machineProfiles.defaultProfile": {
		title: vscode.l10n.t("Current machine"), core: true,
		summary: vscode.l10n.t("The machine every program is checked, drawn and timed as. It's shown in the bottom bar; click it there to switch."),
		example: vscode.l10n.t("Bottom bar: \"Lathe 3 · Lathe Ø\". Generic Machine works out mill or lathe from each program.")
	},
	"kaijuNC.machineProfiles.customProfiles": {
		title: vscode.l10n.t("Your machines"),
		summary: vscode.l10n.t("The machines you've added, with their settings, offsets and timings. Add and edit them on the machine page (Edit machines…) and share them as machine files; edit the JSON only if you know you need to.")
	},
	"kaijuNC.gCodeDialect.defaultProfile": {
		title: vscode.l10n.t("Bindings for Generic Machine"),
		summary: vscode.l10n.t("Which G-code table KAIJU uses while the current machine is Generic Machine. Your own machines carry their own bindings.")
	},
	"kaijuNC.machineProfiles.shopFolder": {
		title: vscode.l10n.t("Shop machines folder"),
		summary: vscode.l10n.t("A workspace folder where your shop keeps shared machine files (*.kaiju-machine.json). Everything in it appears under Shop machines when you choose a machine. Your own canned cycles go there too."),
		example: ".kaiju/machines/Doosan-Lynx-2600.kaiju-machine.json"
	},
	"kaijuNC.alerts.illegalArcs.enabled": {
		title: vscode.l10n.t("Impossible arcs"), core: true,
		summary: vscode.l10n.t("Flags a G2/G3 that the control would refuse: an R too small for the distance, or I/J/K that put the start and end at different distances from the centre."),
		example: vscode.l10n.t("G2 X20. Y0. R5.   →  Illegal arc: chord 20 is longer than diameter 10 allowed by R5."),
		picture: "arcTolerance"
	},
	"kaijuNC.alerts.illegalArcs.tolerance": {
		title: vscode.l10n.t("Arc tolerance"),
		summary: vscode.l10n.t("How far an arc's geometry may be off before it counts as impossible, in millimetres (converted in G20 inch programs). CAM output rounds coordinates, so a tiny mismatch is normal; Vision also draws an R arc a hair short of a semicircle as the semicircle within this tolerance."),
		picture: "arcTolerance"
	},
	"kaijuNC.alerts.rapidFeed.enabled": {
		title: vscode.l10n.t("Feed on a rapid"), core: true,
		summary: vscode.l10n.t("Cautions when an F word sits on a block that is actually a rapid, which usually means a G0 was meant to be a G1. Also notes blocks with two motion codes (the control uses the last)."),
		example: vscode.l10n.t("G00 X20. F100.   →  Feed rate on a rapid block.\nG0 G1 X10. F100. →  The control uses the last one, G1.")
	},
	"kaijuNC.alerts.duplicateAddresses.enabled": {
		title: vscode.l10n.t("Address used twice"),
		summary: vscode.l10n.t("Cautions when an axis, arc, feed or spindle letter appears twice in one block. KAIJU uses the last one, but many controls stop with an alarm, so it's usually a typo or a bad edit."),
		example: vscode.l10n.t("G01 X10. X20. F100.   →  X appears twice in this block (X10. and X20.).")
	},
	"kaijuNC.alerts.missingFeed.enabled": {
		title: vscode.l10n.t("Feed move with no feed"), core: true,
		summary: vscode.l10n.t("Cautions on the first G01/G02/G03 or canned cycle that runs before any F word (or with F0), following the program's jumps, loops and branches. The control has no feed for it, and Chronoblade can't time it. Subprograms ending in M99 are skipped, since the caller sets their feed."),
		example: vscode.l10n.t("G00 X0 Y0 Z2.\nG01 Z-1.   →  Feed move before any feed rate is set.")
	},
	"kaijuNC.alerts.stoppedFeed.enabled": {
		title: vscode.l10n.t("Feed per revolution, spindle stopped"), core: true,
		summary: vscode.l10n.t("Cautions when a move in feed per revolution (G99 on most lathes) or a thread cut runs with its spindle stopped. With no revolutions to feed by, the axis just waits, often without an alarm. A move in feed per minute, such as a bar pull, isn't marked."),
		example: vscode.l10n.t("M05\nG99 G01 Z-20. F0.2   →  Feed per revolution with the lathe main spindle stopped.")
	},
	"kaijuNC.alerts.safety.enabled": {
		title: vscode.l10n.t("Safety alerts"), core: true,
		summary: vscode.l10n.t("Turns the checks configured in Machine Profile → Safety on or off together. You can also switch them from KAIJU Quick Toggles."),
		example: vscode.l10n.t("(Minimum tool change Z is 100)\nG00 Z2.\nT0202   →  Tool change at Z2, below this machine's lowest tool change Z of 100.")
	},
	"kaijuNC.alerts.usableMacros.enabled": {
		title: vscode.l10n.t("Macro this machine can't use"),
		summary: vscode.l10n.t("Warns when a program sets or reads a macro outside the machine's usable macros. Enter those on the machine page's Machine tab; until then nothing is checked."),
		example: vscode.l10n.t("(Usable macros: 1-33, 100-199, 500-999, 1001-)\n#250=1.   →  #250 isn't in the usable macros of your machine.")
	},
	"kaijuNC.alerts.notSimulated.enabled": {
		title: vscode.l10n.t("Recognised but not simulated"), core: true,
		summary: vscode.l10n.t("A gentle note on blocks KAIJU knows but doesn't draw or time yet, such as G68 rotation, a cycle it has no moves for or a ,R/,C corner that can't be applied, and a warning on a G65 call whose program can't be found, so a Vision path or Chronoblade time is never mistaken for complete."),
		example: vscode.l10n.t("G68 X0. Y0. R45.   →  ⓘ recognised, but not applied yet.")
	},
	"kaijuNC.alerts.unboundGCodes.enabled": {
		title: vscode.l10n.t("Codes not on this machine"),
		summary: vscode.l10n.t("Warns about any G code the current machine's bindings don't include. Useful once your machine's bindings are set up; noisy before that."),
		example: vscode.l10n.t("G68 on a machine with rotation unbound  →  G68 is not listed in the Mill bindings.")
	},
	"kaijuNC.alerts.orphanAlerts.enabled": {
		title: vscode.l10n.t("Macros used but never set"), core: true,
		summary: vscode.l10n.t("Cautions at the first use of a macro that nothing in the file assigns or names. It may come from a calling program, so you can turn this off per file with Quick Toggles."),
		example: vscode.l10n.t("G01 Z#199   →  #199 is used without an assignment or an Alias declaration in this file.")
	},
	"kaijuNC.alerts.unmatchedLoops.enabled": {
		title: vscode.l10n.t("Unmatched WHILE / IF blocks"), core: true,
		summary: vscode.l10n.t("Flags a WHILE without its END, an END without its WHILE, and IF / ELSE / ENDIF blocks that don't pair up, even when written without spaces (N5WHILE[#1LT3]DO1)."),
		example: vscode.l10n.t("WHILE [#1 LT 3] DO1 … (no END1)   →  WHILE DO1 has no matching END1.")
	},
	"kaijuNC.alerts.duplicateSequenceNumbers.enabled": { title: vscode.l10n.t("Duplicate N numbers"), summary: vscode.l10n.t("Flags an N number used twice, which makes GOTO targets ambiguous."), example: vscode.l10n.t("N100 …\nN100 …   →  Duplicate sequence number \"N100\".") },
	"kaijuNC.alerts.sequenceNumberOrder.enabled": { title: vscode.l10n.t("N numbers out of order"), summary: vscode.l10n.t("Flags an N number lower than the one before it. Off by Quick Toggles if your programs number freely."), example: vscode.l10n.t("N100 … N90 …   →  N90 is out of order.") },
	"kaijuNC.alerts.adjacentOperators.enabled": { title: vscode.l10n.t("Doubled operators"), summary: vscode.l10n.t("Flags two maths operators in a row, a common typo in macro expressions."), example: vscode.l10n.t("#1=#2*-+3   →  Adjacent operators.") },
	"kaijuNC.alerts.nonAscii.enabled": { title: vscode.l10n.t("Non-ASCII characters"), summary: vscode.l10n.t("Flags characters many controls can't read, such as smart quotes or degree signs pasted from documents."), example: vscode.l10n.t("(DEPTH 5°)   →  Non-ASCII character.") },
	"kaijuNC.alerts.multipleCommentParenthesisWarnings.enabled": { title: vscode.l10n.t("Nested comment brackets"), summary: vscode.l10n.t("Flags a ( inside a comment, which some controls treat as the end of the comment.") },
	"kaijuNC.alerts.mixedAliasMode.enabled": { title: vscode.l10n.t("Mixed named and numbered macros"), summary: vscode.l10n.t("Warns when a file mixes Alias names (#DEPTH) with the numbered macros they stand for (#100).") },
	"kaijuNC.alerts.undefinedAliases.enabled": { title: vscode.l10n.t("Unknown macro names"), summary: vscode.l10n.t("Warns about a #NAME that no Alias comment defines. Checked a moment after you stop typing, so half-typed names don't flash.") },
	"kaijuNC.syntax.unresolvedGotos.enabled": { title: vscode.l10n.t("GOTO and M98 targets that don't exist"), core: true, summary: vscode.l10n.t("Flags a GOTO whose N number isn't in the file, including a computed one such as GOTO[#1*100] when Trace reaches it. Also flags an M98 call Trace reaches whose program or N number can't be found. Both stop Trace."), example: vscode.l10n.t("IF [#1 LT 0] GOTO999   →  GOTO target \"999\" has no matching N label.") },
	"kaijuNC.format.decimalPlaces": {
		title: vscode.l10n.t("Decimal places"), core: true,
		summary: vscode.l10n.t("How many decimal places Format Document writes for axis, arc and feed values. Values that already have more places are never rounded away."),
		formatExample: true
	},
	"kaijuNC.format.addMissingDecimal": {
		title: vscode.l10n.t("Add missing decimal points"), core: true,
		summary: vscode.l10n.t("Adds a decimal point to whole numbers on axis, arc and feed words. On many FANUC controls X10 means 0.010 mm, not 10 mm. Repeat counts such as K3 in a drilling cycle stay whole."),
		formatExample: true
	},
	"kaijuNC.format.decimalAddressLetters": { title: vscode.l10n.t("Letters that get decimals"), summary: vscode.l10n.t("Which address letters Format Document gives decimal points. H on a tool-length line and K repeat counts are always left whole."), formatExample: true },
	"kaijuNC.format.normalizeToolCodes": { title: vscode.l10n.t("Tidy tool numbers"), summary: vscode.l10n.t("Pads tool calls to the usual digits: T1 becomes T01 on a mill, T606 becomes T0606 on a lathe."), formatExample: true },
	"kaijuNC.format.autoSemicolon": { title: vscode.l10n.t("End blocks with ;"), summary: vscode.l10n.t("Adds ; to the end of each block for controls that expect it. A machine's own setting overrides this."), formatExample: true },
	"kaijuNC.format.leadingWhitespace": { title: vscode.l10n.t("Indentation"), summary: vscode.l10n.t("Keep indentation as written, keep tabs only, or normalise it."), formatExample: true },
	"kaijuNC.format.enabled": { title: vscode.l10n.t("Format Document"), summary: vscode.l10n.t("Lets VS Code's Format Document command use KAIJU's formatter for G-code files.") },
	"kaijuNC.trace.maxExecutionSteps": {
		title: vscode.l10n.t("Step limit"), core: true,
		summary: vscode.l10n.t("How many executed lines Trace, Vision, Chronoblade, Decomposition and Macro Hunter follow before a safety stop. One step is one executed line, so a 100,000-line program needs at least 100,000 steps. Loops that can never end are stopped early whatever this is."),
		example: vscode.l10n.t("Default 1,000,000. Raise it for very long programs; KAIJU traces about 100,000 lines in well under a second.")
	},
	"kaijuNC.machineProfiles.blockDelete": {
		title: vscode.l10n.t("Block delete switch"), core: true,
		summary: vscode.l10n.t("Like the switch on the control. On skips every block that starts with / (or /1 to /9) in Trace, Vision, Chronoblade, Decomposition and Sense. Off runs them."),
		example: vscode.l10n.t("/G01 X10. F100.   →  Off: runs.   On: skipped.")
	},
	"kaijuNC.trace.debounceMs": { title: vscode.l10n.t("Wait after typing"), summary: vscode.l10n.t("How long KAIJU waits after you stop typing before re-tracing the program in the background.") },
	"kaijuNC.trace.comparisonTolerance": { title: vscode.l10n.t("Comparison tolerance"), summary: vscode.l10n.t("How close two values must be for EQ to count as equal in IF and WHILE conditions, so 0.1+0.2 EQ 0.3 is true, as on a control.") },
	"kaijuNC.vision.renderer": { title: vscode.l10n.t("Drawing engine"), core: true, summary: vscode.l10n.t("WebGL is fastest for big programs. Canvas is a fallback for computers where WebGL misbehaves.") },
	"kaijuNC.vision.lineThickness": { title: vscode.l10n.t("Line thickness"), core: true, summary: vscode.l10n.t("How thick toolpath lines are drawn."), picture: "pathStyle" },
	"kaijuNC.vision.arrowSize": { title: vscode.l10n.t("Arrow size"), summary: vscode.l10n.t("Size of the direction arrows on toolpaths."), picture: "pathStyle" },
	"kaijuNC.vision.endpointSize": { title: vscode.l10n.t("End-point size"), summary: vscode.l10n.t("Size of the dots at the end of each move."), picture: "pathStyle" },
	"kaijuNC.vision.startPointSize": { title: vscode.l10n.t("Start-point size"), summary: vscode.l10n.t("Size of the green dot where the program starts."), picture: "pathStyle" },
	"kaijuNC.vision.labelFontSize": { title: vscode.l10n.t("Label size"), summary: vscode.l10n.t("Text size of line and coordinate labels."), picture: "pathStyle" },
	"kaijuNC.vision.xyOrientation": { title: vscode.l10n.t("XY view orientation"), summary: vscode.l10n.t("Which way X and Y point when looking at the XY plane."), picture: "orientation" },
	"kaijuNC.vision.xzOrientation": { title: vscode.l10n.t("XZ view orientation"), summary: vscode.l10n.t("Which way Z and X point in the turning plane. The usual lathe view is Z to the right, X up."), picture: "orientation" },
	"kaijuNC.vision.zyOrientation": { title: vscode.l10n.t("ZY view orientation"), summary: vscode.l10n.t("Which way Z and Y point when looking at the ZY plane."), picture: "orientation" },
	"kaijuNC.vision.samples": { title: vscode.l10n.t("Arc smoothness"), summary: vscode.l10n.t("How many points a full circle is drawn with. Higher is smoother and slower.") },
	"kaijuNC.vision.plane": { title: vscode.l10n.t("Starting view"), summary: vscode.l10n.t("Which plane Vision opens on. Auto picks the machine type's usual view.") },
	"kaijuNC.vision.pointMergeDistance": { title: vscode.l10n.t("Merge nearby points"), summary: vscode.l10n.t("End points closer than this (in screen pixels) share one marker, so dense CAM paths stay readable.") },
	"kaijuNC.vision.trimLabelTrailingZeros": { title: vscode.l10n.t("Short labels"), summary: vscode.l10n.t("Writes X10 instead of X10.000 in labels.") },
	"kaijuNC.chronoblade.hideZeroTimeLabels": { title: vscode.l10n.t("Hide zero-time labels"), summary: vscode.l10n.t("Hides report labels whose time is zero.") },
	"kaijuNC.chronoblade.significantFiguresOnly": { title: vscode.l10n.t("Significant figures only"), summary: vscode.l10n.t("Shows times without trailing zeros.") },
	"kaijuNC.sense.enabled": { title: "Sense", core: true, summary: vscode.l10n.t("Hovers over moves and macros, N-label links and the modal status on the left of the bottom bar.") },
	"kaijuNC.sense.stickySections.enabled": {
		title: vscode.l10n.t("Sticky tool and N code"), core: true,
		summary: vscode.l10n.t("Keeps the tool and N code you're in pinned at the top of the editor while you scroll, which helps in long CAM programs. It uses VS Code's own Sticky Scroll, so that must be on too (it is by default). Outline and Ctrl+Shift+O list them either way."),
		example: vscode.l10n.t("T0202 (FINISH TURN)\nN200 (PROFILE)   ← stay in view while the moves scroll under them")
	},
	"kaijuNC.sense.statusBarVerbose": { title: vscode.l10n.t("Explain modal codes"), summary: vscode.l10n.t("Shows \"G00 (Rapid)\" instead of just \"G00\" in the bottom bar."), picture: "statusBar" },
	"kaijuNC.sense.syntaxColoredHoverValues": { title: vscode.l10n.t("Colour tooltips"), summary: vscode.l10n.t("Colours X, Y, Z, F, S and codes in Sense tooltips like the editor does. Off keeps the same layout in plain text.") },
	"kaijuNC.sense.statusBarSyntaxColors": { title: vscode.l10n.t("Colour modal codes"), summary: vscode.l10n.t("Colours the modal codes in the bottom bar like the editor does."), picture: "statusBar" },
	"kaijuNC.display.statusBarModeColors": { title: vscode.l10n.t("Colour the machine item"), summary: vscode.l10n.t("Colours the machine name in the bottom bar by machine type (mill or lathe)."), picture: "statusBar" },
	"kaijuNC.display.minimumDecimalPlaces": { title: vscode.l10n.t("Minimum decimals shown"), summary: vscode.l10n.t("The fewest decimal places KAIJU shows in reports and hovers."), numberExample: true },
	"kaijuNC.display.maximumDecimalPlaces": { title: vscode.l10n.t("Maximum decimals shown"), summary: vscode.l10n.t("The most decimal places KAIJU shows. Set it above the minimum to show extra places only when a value has them."), numberExample: true },
	"kaijuNC.orphanKiller.ignoredMacros": { title: vscode.l10n.t("Macros to ignore"), summary: vscode.l10n.t("Macros the orphan report never lists, such as system variables. Ranges and lists are allowed."), example: vscode.l10n.t("1001-   ignores #1001 and above\n100-199, 500   ignores #100–#199 and #500") },
	"kaijuNC.alias.caseSensitive": { title: vscode.l10n.t("Case-sensitive names"), summary: vscode.l10n.t("Treats #Depth and #DEPTH as different names.") }
};

module.exports = { GROUPS, GUIDE, groupFor };
