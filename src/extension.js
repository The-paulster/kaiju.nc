// Role: extension activation wiring only. Register feature modules here, but keep
// feature behavior inside the owning KAIJU module files.
const { registerFormatter } = require("./kaijuReconstructor/formatter");
const { registerFormatCommand } = require("./kaijuReconstructor/command");
const { registerKaijuSense } = require("./kaijuSense");
const { registerKaijuAlias } = require("./kaijuAlias");
const { registerOrphanKiller } = require("./kaijuOrphanKiller");
const { registerDiagnostics } = require("./kaijuAlert/diagnostics");
const { registerChronobladeWebview } = require("./kaijuChronoblade/webview");
const { registerKaijuVisionWebview } = require("./kaijuVision/webview");
const { registerKaijuDecomposition } = require("./kaijuDecomposition");
const { registerKaijuMachineMode } = require("./kaijuMachineMode");
const { registerExecutionTrace } = require("./MetaExecutionTrace");
const { registerKaijuNMap } = require("./kaijuNMap");
const { registerKaijuCompass } = require("./kaijuCompass");
const { registerKaijuTrace } = require("./kaijuTrace");
const { registerKaijuRangefinder } = require("./kaijuRangefinder");
const { registerKaijuWarpaint } = require("./kaijuWarpaint");
const { registerKaijuQuickToggles } = require("./kaijuQuickToggles");
const { registerKaijuCodex } = require("./kaijuCodex");
const { registerFileSettings } = require("./kaijuFileSettings");
const { registerKaijuSettings } = require("./kaijuSettings");

function activate(context) {
	// Machine Mode first: it loads saved machine selections that Alert, Sense
	// and the formatter read as soon as they register.
	registerKaijuMachineMode(context);
	registerFormatter(context);
	registerFormatCommand(context);
	registerKaijuSense(context);
	registerKaijuAlias(context);
	registerOrphanKiller(context);
	registerDiagnostics(context);
	registerChronobladeWebview(context);
	registerKaijuVisionWebview(context);
	registerKaijuDecomposition(context);
	registerExecutionTrace(context);
	registerKaijuTrace(context);
	registerKaijuNMap(context);
	registerKaijuCompass(context);
	registerKaijuRangefinder(context);
	registerKaijuWarpaint(context);
	registerKaijuQuickToggles(context);
	registerKaijuCodex(context);
	registerFileSettings(context);
	registerKaijuSettings(context);
}

function deactivate() {}

module.exports = {
	activate,
	deactivate
};
