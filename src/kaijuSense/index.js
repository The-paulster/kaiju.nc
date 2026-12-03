// Role: register all KAIJU Sense editor features. Keep individual feature
// behavior in the sibling Sense modules.
const { registerKaijuSenseMacro } = require("./macro");
const { registerKaijuSenseTool } = require("./tool");
const { registerKaijuSenseNLabels } = require("./nLabels");
const { registerKaijuSenseCalls } = require("./calls");
const { registerKaijuSenseHover } = require("./hover");
const { registerKaijuSenseStatusBar } = require("./statusBar");
const { registerKaijuSenseFork } = require("./fork");
const { registerKaijuSenseMacroHistory } = require("./macroHistory");
const { registerKaijuSenseStickySections } = require("./stickySections");
const { registerKaijuSenseOccurrence } = require("./occurrence");

function registerKaijuSense(context) {
	registerKaijuSenseMacro(context);
	registerKaijuSenseTool(context);
	registerKaijuSenseNLabels(context);
	registerKaijuSenseCalls(context);
	registerKaijuSenseHover(context);
	registerKaijuSenseStatusBar(context);
	registerKaijuSenseFork(context);
	registerKaijuSenseMacroHistory(context);
	registerKaijuSenseStickySections(context);
	registerKaijuSenseOccurrence(context);
}

module.exports = {
	registerKaijuSense,
	registerKaijuSenseMacro,
	registerKaijuSenseTool,
	registerKaijuSenseNLabels,
	registerKaijuSenseHover,
	registerKaijuSenseStatusBar,
	registerKaijuSenseFork,
	registerKaijuSenseMacroHistory
};
