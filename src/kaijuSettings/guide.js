// Role: plain-language explanations, examples and pictures for the KAIJU
// Settings page. Every setting comes from package.json; this guide only adds
// help. Examples are produced by the real code (formatter, number formatter),
// so they always match what KAIJU does.

// Groups in page order, each with a one-line purpose.
const GROUPS = [
	{ id: "machine", title: "Machine", intro: "Which machine every program is checked, drawn and timed as. Machines themselves are edited on the machine page." },
	{ id: "alerts", title: "Alerts", intro: "Squiggles and notes in the editor. Turn off the ones you don't want; each one explains itself when you hover over it." },
	{ id: "format", title: "Reconstructor (Format Document)", intro: "How Format Document tidies a program. The example under each option is the real formatter running on a sample." },
	{ id: "trace", title: "Trace", intro: "How KAIJU follows loops, jumps and macro values to work out what really runs." },
	{ id: "vision", title: "Vision", intro: "How toolpaths are drawn. Pictures update as you change a value." },
	{ id: "chronoblade", title: "Chronoblade", intro: "The cycle-time report." },
	{ id: "sense", title: "Sense", intro: "Hovers, N-label links and the modal status in the bottom bar." },
	{ id: "display", title: "Numbers and colours", intro: "How numbers and the bottom-bar items look everywhere in KAIJU." },
	{ id: "warpaint", title: "Warpaint", intro: "Colours each tool's section of the program in the editor." },
	{ id: "macros", title: "Macros, Alias and Orphan Killer", intro: "Named macros and the report of macros that are used but never set." },
	{ id: "other", title: "Other", intro: "Everything else." }
];

const GROUP_FOR_PREFIX = [
	["machineProfiles.", "machine"], ["gCodeDialect.", "machine"], ["chronoblade.machineMode", "machine"],
	["alerts.", "alerts"], ["syntax.unresolvedGotos", "alerts"],
	["format.", "format"], ["trace.", "trace"], ["decomposition.", "trace"],
	["vision.", "vision"], ["chronoblade.", "chronoblade"], ["sense.", "sense"],
	["display.", "display"], ["syntax.toolDecorations", "display"],
	["warpaint.", "warpaint"], ["alias.", "macros"], ["orphanKiller.", "macros"]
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
		title: "Current machine", core: true,
		summary: "The machine every program is checked, drawn and timed as. It's shown in the bottom bar; click it there to switch.",
		example: "Bottom bar: \"Lathe 3 · Lathe Ø\". Generic Machine works out mill or lathe from each program."
	},
	"kaijuNC.machineProfiles.customProfiles": {
		title: "Your machines",
		summary: "The machines you've added, with their settings, offsets and timings. Add and edit them on the machine page (Edit machines…) and share them as machine files; edit the JSON only if you know you need to."
	},
	"kaijuNC.gCodeDialect.defaultProfile": {
		title: "Bindings for Generic Machine",
		summary: "Which G-code table KAIJU uses while the current machine is Generic Machine. Your own machines carry their own bindings."
	},
	"kaijuNC.machineProfiles.shopFolder": {
		title: "Shop machines folder",
		summary: "A workspace folder where your shop keeps shared machine files (*.kaiju-machine.json). Everything in it appears under Shop machines when you choose a machine.",
		example: ".kaiju/machines/Doosan-Lynx-2600.kaiju-machine.json"
	},
	"kaijuNC.alerts.illegalArcs.enabled": {
		title: "Impossible arcs", core: true,
		summary: "Flags a G2/G3 that the control would refuse: an R too small for the distance, or I/J/K that put the start and end at different distances from the centre.",
		example: "G2 X20. Y0. R5.   →  Illegal arc: chord 20 is longer than diameter 10 allowed by R5.",
		picture: "arcTolerance"
	},
	"kaijuNC.alerts.illegalArcs.tolerance": {
		title: "Arc tolerance",
		summary: "How far an arc's geometry may be off before it counts as impossible, in millimetres (converted in G20 inch programs). CAM output rounds coordinates, so a tiny mismatch is normal; Vision also draws an R arc a hair short of a semicircle as the semicircle within this tolerance.",
		picture: "arcTolerance"
	},
	"kaijuNC.alerts.rapidFeed.enabled": {
		title: "Feed on a rapid", core: true,
		summary: "Cautions when an F word sits on a block that is actually a rapid, which usually means a G0 was meant to be a G1. Also notes blocks with two motion codes (the control uses the last).",
		example: "G00 X20. F100.   →  Feed rate on a rapid block.\nG0 G1 X10. F100. →  The control uses the last one, G1."
	},
	"kaijuNC.alerts.duplicateAddresses.enabled": {
		title: "Address used twice",
		summary: "Cautions when an axis, arc, feed or spindle letter appears twice in one block. KAIJU uses the last one, but many controls stop with an alarm, so it's usually a typo or a bad edit.",
		example: "G01 X10. X20. F100.   →  X appears twice in this block (X10. and X20.)."
	},
	"kaijuNC.alerts.missingFeed.enabled": {
		title: "Feed move with no feed", core: true,
		summary: "Cautions on the first G01/G02/G03 or canned cycle that runs before any F word (or with F0), following the program's jumps, loops and branches. The control has no feed for it, and Chronoblade can't time it. Subprograms ending in M99 are skipped, since the caller sets their feed.",
		example: "G00 X0 Y0 Z2.\nG01 Z-1.   →  Feed move before any feed rate is set."
	},
	"kaijuNC.alerts.toolChangeZ.enabled": {
		title: "Tool change too low", core: true,
		summary: "Warns when a tool change runs below the machine's lowest tool change Z, following the program's jumps, loops and branches. Set that Z on the machine page's Machine tab; until then nothing is checked. Switch it quickly from Quick Toggles.",
		example: "(Lowest tool change Z: 100)\nG00 Z2.\nT0202   →  Tool change at Z2, below this machine's lowest tool change Z of 100."
	},
	"kaijuNC.alerts.notSimulated.enabled": {
		title: "Recognised but not simulated", core: true,
		summary: "A gentle note on blocks KAIJU knows but doesn't draw or time yet, such as lathe G71/G76 cycles, G68 rotation or a ,R/,C corner that can't be applied, and a warning on a G65 call whose program can't be found, so a Vision path or Chronoblade time is never mistaken for complete.",
		example: "G71 P10 Q20 U0.5 W0.1 F0.25   →  ⓘ recognised, but not simulated yet."
	},
	"kaijuNC.alerts.unboundGCodes.enabled": {
		title: "Codes not on this machine",
		summary: "Warns about any G code the current machine's bindings don't include. Useful once your machine's bindings are set up; noisy before that.",
		example: "G68 on a machine with rotation unbound  →  G68 is not listed in the Mill bindings."
	},
	"kaijuNC.alerts.orphanAlerts.enabled": {
		title: "Macros used but never set", core: true,
		summary: "Cautions at the first use of a macro that nothing in the file assigns or names. It may come from a calling program, so you can turn this off per file with Quick Toggles.",
		example: "G01 Z#199   →  #199 is used without an assignment or an Alias declaration in this file."
	},
	"kaijuNC.alerts.unmatchedLoops.enabled": {
		title: "Unmatched WHILE / IF blocks", core: true,
		summary: "Flags a WHILE without its END, an END without its WHILE, and IF / ELSE / ENDIF blocks that don't pair up, even when written without spaces (N5WHILE[#1LT3]DO1).",
		example: "WHILE [#1 LT 3] DO1 … (no END1)   →  WHILE DO1 has no matching END1."
	},
	"kaijuNC.alerts.duplicateSequenceNumbers.enabled": { title: "Duplicate N numbers", summary: "Flags an N number used twice, which makes GOTO targets ambiguous.", example: "N100 …\nN100 …   →  Duplicate sequence number \"N100\"." },
	"kaijuNC.alerts.sequenceNumberOrder.enabled": { title: "N numbers out of order", summary: "Flags an N number lower than the one before it. Off by Quick Toggles if your programs number freely.", example: "N100 … N90 …   →  N90 is out of order." },
	"kaijuNC.alerts.adjacentOperators.enabled": { title: "Doubled operators", summary: "Flags two maths operators in a row, a common typo in macro expressions.", example: "#1=#2*-+3   →  Adjacent operators." },
	"kaijuNC.alerts.nonAscii.enabled": { title: "Non-ASCII characters", summary: "Flags characters many controls can't read, such as smart quotes or degree signs pasted from documents.", example: "(DEPTH 5°)   →  Non-ASCII character." },
	"kaijuNC.alerts.multipleCommentParenthesisWarnings.enabled": { title: "Nested comment brackets", summary: "Flags a ( inside a comment, which some controls treat as the end of the comment." },
	"kaijuNC.alerts.mixedAliasMode.enabled": { title: "Mixed named and numbered macros", summary: "Warns when a file mixes Alias names (#DEPTH) with the numbered macros they stand for (#100)." },
	"kaijuNC.alerts.undefinedAliases.enabled": { title: "Unknown macro names", summary: "Warns about a #NAME that no Alias comment defines. Checked a moment after you stop typing, so half-typed names don't flash." },
	"kaijuNC.syntax.unresolvedGotos.enabled": { title: "GOTO and M98 targets that don't exist", core: true, summary: "Flags a GOTO whose N number isn't in the file, including a computed one such as GOTO[#1*100] when Trace reaches it. Also flags an M98 call Trace reaches whose program or N number can't be found. Both stop Trace.", example: "IF [#1 LT 0] GOTO999   →  GOTO target \"999\" has no matching N label." },
	"kaijuNC.format.decimalPlaces": {
		title: "Decimal places", core: true,
		summary: "How many decimal places Format Document writes for axis, arc and feed values. Values that already have more places are never rounded away.",
		formatExample: true
	},
	"kaijuNC.format.addMissingDecimal": {
		title: "Add missing decimal points", core: true,
		summary: "Adds a decimal point to whole numbers on axis, arc and feed words. On many FANUC controls X10 means 0.010 mm, not 10 mm. Repeat counts such as K3 in a drilling cycle stay whole.",
		formatExample: true
	},
	"kaijuNC.format.decimalAddressLetters": { title: "Letters that get decimals", summary: "Which address letters Format Document gives decimal points. H on a tool-length line and K repeat counts are always left whole.", formatExample: true },
	"kaijuNC.format.normalizeToolCodes": { title: "Tidy tool numbers", summary: "Pads tool calls to the usual digits: T1 becomes T01 on a mill, T606 becomes T0606 on a lathe.", formatExample: true },
	"kaijuNC.format.autoSemicolon": { title: "End blocks with ;", summary: "Adds ; to the end of each block for controls that expect it. A machine's own setting overrides this.", formatExample: true },
	"kaijuNC.format.leadingWhitespace": { title: "Indentation", summary: "Keep indentation as written, keep tabs only, or normalise it.", formatExample: true },
	"kaijuNC.format.enabled": { title: "Format Document", summary: "Lets VS Code's Format Document command use KAIJU's formatter for G-code files." },
	"kaijuNC.trace.maxExecutionSteps": {
		title: "Step limit", core: true,
		summary: "How many executed lines Trace, Vision, Chronoblade, Decomposition and Macro Hunter follow before a safety stop. One step is one executed line, so a 100,000-line program needs at least 100,000 steps. Loops that can never end are stopped early whatever this is.",
		example: "Default 1,000,000. Raise it for very long programs; KAIJU traces about 100,000 lines in well under a second."
	},
	"kaijuNC.machineProfiles.blockDelete": {
		title: "Block delete switch", core: true,
		summary: "Like the switch on the control. On skips every block that starts with / (or /1 to /9) in Trace, Vision, Chronoblade, Decomposition and Sense. Off runs them.",
		example: "/G01 X10. F100.   →  Off: runs.   On: skipped."
	},
	"kaijuNC.trace.debounceMs": { title: "Wait after typing", summary: "How long KAIJU waits after you stop typing before re-tracing the program in the background." },
	"kaijuNC.trace.comparisonTolerance": { title: "Comparison tolerance", summary: "How close two values must be for EQ to count as equal in IF and WHILE conditions, so 0.1+0.2 EQ 0.3 is true, as on a control." },
	"kaijuNC.vision.renderer": { title: "Drawing engine", core: true, summary: "WebGL is fastest for big programs. Canvas is a fallback for computers where WebGL misbehaves." },
	"kaijuNC.vision.lineThickness": { title: "Line thickness", core: true, summary: "How thick toolpath lines are drawn.", picture: "pathStyle" },
	"kaijuNC.vision.arrowSize": { title: "Arrow size", summary: "Size of the direction arrows on toolpaths.", picture: "pathStyle" },
	"kaijuNC.vision.endpointSize": { title: "End-point size", summary: "Size of the dots at the end of each move.", picture: "pathStyle" },
	"kaijuNC.vision.startPointSize": { title: "Start-point size", summary: "Size of the green dot where the program starts.", picture: "pathStyle" },
	"kaijuNC.vision.labelFontSize": { title: "Label size", summary: "Text size of line and coordinate labels.", picture: "pathStyle" },
	"kaijuNC.vision.xyOrientation": { title: "XY view orientation", summary: "Which way X and Y point when looking at the XY plane.", picture: "orientation" },
	"kaijuNC.vision.xzOrientation": { title: "XZ view orientation", summary: "Which way Z and X point in the turning plane. The usual lathe view is Z to the right, X up.", picture: "orientation" },
	"kaijuNC.vision.zyOrientation": { title: "ZY view orientation", summary: "Which way Z and Y point when looking at the ZY plane.", picture: "orientation" },
	"kaijuNC.vision.samples": { title: "Arc smoothness", summary: "How many points a full circle is drawn with. Higher is smoother and slower." },
	"kaijuNC.vision.plane": { title: "Starting view", summary: "Which plane Vision opens on. Auto picks the machine type's usual view." },
	"kaijuNC.vision.pointMergeDistance": { title: "Merge nearby points", summary: "End points closer than this (in screen pixels) share one marker, so dense CAM paths stay readable." },
	"kaijuNC.vision.trimLabelTrailingZeros": { title: "Short labels", summary: "Writes X10 instead of X10.000 in labels." },
	"kaijuNC.chronoblade.hideZeroTimeLabels": { title: "Hide zero-time labels", summary: "Hides report labels whose time is zero." },
	"kaijuNC.chronoblade.significantFiguresOnly": { title: "Significant figures only", summary: "Shows times without trailing zeros." },
	"kaijuNC.sense.enabled": { title: "Sense", core: true, summary: "Hovers over moves and macros, N-label links and the modal status on the left of the bottom bar." },
	"kaijuNC.sense.stickySections.enabled": {
		title: "Sticky tool and N code", core: true,
		summary: "Keeps the tool and N code you're in pinned at the top of the editor while you scroll, which helps in long CAM programs. It uses VS Code's own Sticky Scroll, so that must be on too (it is by default). The same list fills Outline and Ctrl+Shift+O.",
		example: "T0202 (FINISH TURN)\nN200 (PROFILE)   ← stay in view while the moves scroll under them"
	},
	"kaijuNC.sense.statusBarVerbose": { title: "Explain modal codes", summary: "Shows \"G00 (Rapid)\" instead of just \"G00\" in the bottom bar.", picture: "statusBar" },
	"kaijuNC.sense.syntaxColoredHoverValues": { title: "Colour tooltips", summary: "Colours X, Y, Z, F, S and codes in Sense tooltips like the editor does. Off keeps the same layout in plain text." },
	"kaijuNC.sense.statusBarSyntaxColors": { title: "Colour modal codes", summary: "Colours the modal codes in the bottom bar like the editor does.", picture: "statusBar" },
	"kaijuNC.display.statusBarModeColors": { title: "Colour the machine item", summary: "Colours the machine name in the bottom bar by machine type (mill or lathe).", picture: "statusBar" },
	"kaijuNC.display.minimumDecimalPlaces": { title: "Minimum decimals shown", summary: "The fewest decimal places KAIJU shows in reports and hovers.", numberExample: true },
	"kaijuNC.display.maximumDecimalPlaces": { title: "Maximum decimals shown", summary: "The most decimal places KAIJU shows. Set it above the minimum to show extra places only when a value has them.", numberExample: true },
	"kaijuNC.warpaint.enabled": { title: "Warpaint", core: true, summary: "Tints each tool's section of the program in the editor so tool changes stand out.", picture: "warpaint" },
	"kaijuNC.warpaint.backgroundIntensity": { title: "Tint strength", summary: "How strong the section tint is. 0 is off; small values keep text easy to read.", picture: "warpaint" },
	"kaijuNC.orphanKiller.ignoredMacros": { title: "Macros to ignore", summary: "Macros the orphan report never lists, such as system variables. Ranges and lists are allowed.", example: "1001-   ignores #1001 and above\n100-199, 500   ignores #100–#199 and #500" },
	"kaijuNC.alias.caseSensitive": { title: "Case-sensitive names", summary: "Treats #Depth and #DEPTH as different names." }
};

module.exports = { GROUPS, GUIDE, groupFor };
