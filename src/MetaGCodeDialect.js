// Role: map controller-specific G/M words to stable KAIJU motion/modal
// operations. Keep calculation and modal state updates in MetaMotionEngine.
const { createHash } = require("crypto");
const { getCycleOperationDefinitions, getDefaultCycleBindings, setShopCycles, getShopCyclesVersion, keepMissingCycle } = require("./MetaCannedCycles");
const { metaText } = require("./MetaText");
const G_CODE_OPERATIONS = Object.freeze({
	MOTION_RAPID: "motion.rapid",
	MOTION_LINEAR: "motion.linear",
	MOTION_ARC_CW: "motion.arcClockwise",
	MOTION_ARC_CCW: "motion.arcCounterclockwise",
	MOTION_SKIP: "motion.skip",
	MOTION_THREADING: "motion.threading",
	DISTANCE_ABSOLUTE: "distance.absolute",
	DISTANCE_INCREMENTAL: "distance.incremental",
	ARC_CENTER_ABSOLUTE: "arc.centerAbsolute",
	ARC_CENTER_INCREMENTAL: "arc.centerIncremental",
	UNITS_INCH: "units.inch",
	UNITS_METRIC: "units.metric",
	FEED_PER_MINUTE: "feed.perMinute",
	FEED_PER_REVOLUTION: "feed.perRevolution",
	FEED_INVERSE_TIME: "feed.inverseTime",
	PLANE_XY: "plane.xy",
	PLANE_XZ: "plane.xz",
	PLANE_YZ: "plane.yz",
	SPINDLE_CSS: "spindle.constantSurfaceSpeed",
	SPINDLE_FIXED_RPM: "spindle.fixedRpm",
	SPINDLE_RPM_LIMIT: "spindle.rpmLimit",
	SPINDLE_CLOCKWISE: "spindle.clockwise",
	SPINDLE_COUNTERCLOCKWISE: "spindle.counterclockwise",
	SPINDLE_STOP: "spindle.stop",
	SPINDLE_ORIENT: "spindle.orient",
	LIVE_TOOL_CLOCKWISE: "liveTool.clockwise",
	LIVE_TOOL_COUNTERCLOCKWISE: "liveTool.counterclockwise",
	LIVE_TOOL_STOP: "liveTool.stop",
	COOLANT_MIST: "coolant.mist",
	COOLANT_FLOOD: "coolant.flood",
	COOLANT_OFF: "coolant.off",
	COMPENSATION_OFF: "compensation.off",
	COMPENSATION_LEFT: "compensation.left",
	COMPENSATION_RIGHT: "compensation.right",
	COMPENSATION_LEFT_DYNAMIC: "compensation.leftDynamic",
	COMPENSATION_RIGHT_DYNAMIC: "compensation.rightDynamic",
	COMPENSATION_AUTOMATIC: "compensation.automatic",
	TOOL_LENGTH_PLUS: "toolLength.plus",
	TOOL_LENGTH_MINUS: "toolLength.minus",
	TOOL_LENGTH_DYNAMIC: "toolLength.dynamic",
	TOOL_LENGTH_ADDITIONAL: "toolLength.additional",
	TOOL_CENTRE_POINT_1: "toolLength.centrePoint1",
	TOOL_CENTRE_POINT_2: "toolLength.centrePoint2",
	TOOL_LENGTH_OFF: "toolLength.off",
	PATH_EXACT_STOP: "path.exactStop",
	PATH_HIGH_ACCURACY: "path.highAccuracy",
	PATH_CORNER_OVERRIDE: "path.cornerOverride",
	PATH_TAPPING: "path.tapping",
	PATH_CUTTING: "path.cutting",
	CYCLE_CANCEL: "cycle.cancel",
	CYCLE_RETURN_INITIAL: "cycle.returnInitial",
	CYCLE_RETURN_R: "cycle.returnR",
	POLAR_INTERPOLATION_ENABLE: "interpolation.polarEnable",
	POLAR_INTERPOLATION_DISABLE: "interpolation.polarDisable",
	CYLINDRICAL_INTERPOLATION: "interpolation.cylindrical",
	C_AXIS_ENABLE: "spindle.cAxisEnable",
	C_AXIS_DISABLE: "spindle.cAxisDisable",
	DWELL: "motion.dwell",
	MACHINE_COORDINATE: "coordinate.machine",
	REFERENCE_RETURN: "motion.referenceReturn",
	REFERENCE_RETURN_OTHER: "motion.referenceReturnOther",
	RETURN_FROM_REFERENCE: "motion.returnFromReference",
	REFERENCE_CHECK: "motion.referenceCheck",
	LOCAL_COORDINATE_SHIFT: "coordinate.localShift",
	POSITION_SET: "coordinate.positionSet",
	ROTATION_ON: "transform.rotationOn",
	ROTATION_OFF: "transform.rotationOff",
	TILTED_PLANE_ON: "transform.tiltedPlaneOn",
	TILTED_PLANE_COMPOSE: "transform.tiltedPlaneCompose",
	TOOL_AXIS_TO_PLANE: "transform.tiltedPlane.toolAxis",
	TOOL_AXIS_KEEPING_TIP: "transform.tiltedPlane.toolAxisKeepingTip",
	SCALING_ON: "transform.scalingOn",
	SCALING_OFF: "transform.scalingOff",
	MIRROR_ON: "transform.mirrorOn",
	MIRROR_OFF: "transform.mirrorOff",
	POLAR_COORDINATES_ON: "transform.polarCoordinatesOn",
	POLAR_COORDINATES_OFF: "transform.polarCoordinatesOff",
	SUBPROGRAM_CALL: "program.subprogramCall",
	MACRO_CALL: "program.macroCall",
	MODAL_MACRO_CALL: "program.modalMacroCall",
	BLOCK_MACRO_CALL: "program.blockMacroCall",
	MODAL_MACRO_CANCEL: "program.modalMacroCancel",
	COORDINATE_SETTING: "coordinate.setting",
	WORK_COORDINATE_1: "coordinate.work1",
	WORK_COORDINATE_2: "coordinate.work2",
	WORK_COORDINATE_3: "coordinate.work3",
	WORK_COORDINATE_4: "coordinate.work4",
	WORK_COORDINATE_5: "coordinate.work5",
	WORK_COORDINATE_6: "coordinate.work6",
	WORK_COORDINATE_EXTENDED: "coordinate.extended",
	WORK_COORDINATE_EXTENDED_OTHER: "coordinate.extendedOther"
});
// Fixed except for the user's own canned cycles (setCustomCycles).
const G_CODE_OPERATION_DEFINITIONS = {
	...getCycleOperationDefinitions(),
	[G_CODE_OPERATIONS.MOTION_RAPID]: operationDefinition({ motionCode: 0, statusGroup: "motion", label: metaText("Rapid positioning"), shortLabel: metaText("Rapid") }),
	[G_CODE_OPERATIONS.MOTION_LINEAR]: operationDefinition({ motionCode: 1, statusGroup: "motion", label: metaText("Linear interpolation"), shortLabel: metaText("Linear") }),
	[G_CODE_OPERATIONS.MOTION_ARC_CW]: operationDefinition({ motionCode: 2, statusGroup: "motion", label: metaText("Circular interpolation CW"), shortLabel: metaText("CW arc") }),
	[G_CODE_OPERATIONS.MOTION_ARC_CCW]: operationDefinition({ motionCode: 3, statusGroup: "motion", label: metaText("Circular interpolation CCW"), shortLabel: metaText("CCW arc") }),
	// A straight feed move whose F is the lead, per revolution in any feed mode.
	[G_CODE_OPERATIONS.MOTION_THREADING]: operationDefinition({ motionCode: 1, statusGroup: "motion", label: metaText("Thread cutting"), shortLabel: metaText("Threading") }),
	// A feed move for its own block only, which a probe can stop early.
	[G_CODE_OPERATIONS.MOTION_SKIP]: operationDefinition({ motionCode: 1, oneBlock: true, label: metaText("Skip function (probing)"), support: metaText("Drawn to its touch or end"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.DISTANCE_ABSOLUTE]: operationDefinition({ statusGroup: "distanceMode", label: metaText("Absolute programming"), shortLabel: metaText("Absolute") }),
	[G_CODE_OPERATIONS.DISTANCE_INCREMENTAL]: operationDefinition({ statusGroup: "distanceMode", label: metaText("Incremental programming"), shortLabel: metaText("Incremental") }),
	// G90.1/G91.1 on LinuxCNC and Mach: whether I/J/K name the arc centre itself
	// or its offset from the start point. FANUC tables leave them unbound.
	[G_CODE_OPERATIONS.ARC_CENTER_ABSOLUTE]: operationDefinition({ statusGroup: "arcCenterMode", label: metaText("Absolute arc centres (I/J/K)"), shortLabel: metaText("Arc IJK abs") }),
	[G_CODE_OPERATIONS.ARC_CENTER_INCREMENTAL]: operationDefinition({ statusGroup: "arcCenterMode", label: metaText("Incremental arc centres (I/J/K)"), shortLabel: metaText("Arc IJK inc") }),
	[G_CODE_OPERATIONS.UNITS_INCH]: operationDefinition({ statusGroup: "units", label: metaText("Inch input"), shortLabel: metaText("Inch"), programUnits: "inch" }),
	[G_CODE_OPERATIONS.UNITS_METRIC]: operationDefinition({ statusGroup: "units", label: metaText("Metric input"), shortLabel: metaText("Metric"), programUnits: "mm" }),
	[G_CODE_OPERATIONS.FEED_PER_MINUTE]: operationDefinition({ statusGroup: "feedMode", label: metaText("Feed per minute"), shortLabel: metaText("Feed/min") }),
	[G_CODE_OPERATIONS.FEED_PER_REVOLUTION]: operationDefinition({ statusGroup: "feedMode", label: metaText("Feed per revolution"), shortLabel: metaText("Feed/rev") }),
	[G_CODE_OPERATIONS.FEED_INVERSE_TIME]: operationDefinition({ statusGroup: "feedMode", label: metaText("Inverse time feed"), shortLabel: metaText("Inverse time") }),
	[G_CODE_OPERATIONS.CYCLE_RETURN_INITIAL]: operationDefinition({ statusGroup: "cannedCycleReturn", label: metaText("Return to initial plane"), shortLabel: metaText("Initial plane"), codexTopic: "cannedCycles" }),
	[G_CODE_OPERATIONS.CYCLE_RETURN_R]: operationDefinition({ statusGroup: "cannedCycleReturn", label: metaText("Return to R plane"), shortLabel: metaText("R plane"), codexTopic: "cannedCycles" }),
	[G_CODE_OPERATIONS.PLANE_XY]: operationDefinition({ statusGroup: "plane", label: metaText("XY plane selection"), shortLabel: metaText("XY plane") }),
	[G_CODE_OPERATIONS.PLANE_XZ]: operationDefinition({ statusGroup: "plane", label: metaText("XZ plane selection"), shortLabel: metaText("XZ plane") }),
	[G_CODE_OPERATIONS.PLANE_YZ]: operationDefinition({ statusGroup: "plane", label: metaText("YZ plane selection"), shortLabel: metaText("YZ plane") }),
	[G_CODE_OPERATIONS.CYCLE_CANCEL]: operationDefinition({ statusGroup: "cycle", statusOff: true, label: metaText("Canned cycle cancel"), shortLabel: metaText("Cycle cancel"), codexTopic: "cannedCycles" }),
	[G_CODE_OPERATIONS.SPINDLE_CSS]: operationDefinition({ statusGroup: "spindleSpeedMode", label: metaText("Constant surface speed"), shortLabel: metaText("CSS") }),
	[G_CODE_OPERATIONS.SPINDLE_FIXED_RPM]: operationDefinition({ statusGroup: "spindleSpeedMode", label: metaText("Fixed spindle speed (CSS cancel)"), shortLabel: metaText("Fixed RPM") }),
	// The clamp is its S value, so a code entered without the S reads it too.
	[G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT]: operationDefinition({ argumentWord: "S", statusGroup: "speedLimit", label: metaText("Maximum spindle speed clamp"), shortLabel: metaText("Max RPM"), sharesCodeWith: G_CODE_OPERATIONS.POSITION_SET }),
	[G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE]: operationDefinition({ statusGroup: "polarInterpolation", label: metaText("Polar coordinate interpolation on"), shortLabel: metaText("Polar interp. on") }),
	[G_CODE_OPERATIONS.POLAR_INTERPOLATION_DISABLE]: operationDefinition({ statusGroup: "polarInterpolation", statusOff: true, label: metaText("Polar coordinate interpolation off"), shortLabel: metaText("Polar interp. off") }),
	// C is the cylinder's radius, and C0 turns it off.
	[G_CODE_OPERATIONS.CYLINDRICAL_INTERPOLATION]: operationDefinition({ mode: "lathe", statusGroup: "cylindricalInterpolation", statusWord: "C", statusOffAtZero: true, label: metaText("Cylindrical interpolation (C = radius, C0 = off; on a Haas, R or Q)"), shortLabel: metaText("Cyl. interp."), nonMotion: true, codexTopic: "millTurn" }),
	[G_CODE_OPERATIONS.C_AXIS_ENABLE]: operationDefinition({ wordLetter: "M", statusGroup: "cAxisMode", label: metaText("C-axis mode on"), shortLabel: metaText("C-axis on") }),
	[G_CODE_OPERATIONS.C_AXIS_DISABLE]: operationDefinition({ wordLetter: "M", statusGroup: "cAxisMode", statusOff: true, label: metaText("C-axis mode off"), shortLabel: metaText("C-axis off") }),
	[G_CODE_OPERATIONS.SPINDLE_CLOCKWISE]: operationDefinition({ wordLetter: "M", statusGroup: "spindleDirection", label: metaText("Spindle on, CW"), shortLabel: metaText("Spindle CW") }),
	[G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE]: operationDefinition({ wordLetter: "M", statusGroup: "spindleDirection", label: metaText("Spindle on, CCW"), shortLabel: metaText("Spindle CCW") }),
	[G_CODE_OPERATIONS.SPINDLE_STOP]: operationDefinition({ wordLetter: "M", statusGroup: "spindleDirection", label: metaText("Spindle stop") }),
	[G_CODE_OPERATIONS.SPINDLE_ORIENT]: operationDefinition({ wordLetter: "M", statusGroup: "spindleDirection", label: metaText("Spindle orientation"), shortLabel: metaText("Spindle orient") }),
	// With no live tool stop of its own, the spindle stop stops the live tool too.
	[G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE]: operationDefinition({ mode: "lathe", wordLetter: "M", statusGroup: "liveTool", label: metaText("Live tool on, CW"), shortLabel: metaText("Live tool CW"), codexTopic: "millTurn" }),
	[G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE]: operationDefinition({ mode: "lathe", wordLetter: "M", statusGroup: "liveTool", label: metaText("Live tool on, CCW"), shortLabel: metaText("Live tool CCW"), codexTopic: "millTurn" }),
	[G_CODE_OPERATIONS.LIVE_TOOL_STOP]: operationDefinition({ mode: "lathe", wordLetter: "M", statusGroup: "liveTool", statusOff: true, label: metaText("Live tool stop"), codexTopic: "millTurn" }),
	[G_CODE_OPERATIONS.COOLANT_MIST]: operationDefinition({ wordLetter: "M", statusGroup: "coolant", label: metaText("Mist coolant on"), shortLabel: metaText("Mist") }),
	[G_CODE_OPERATIONS.COOLANT_FLOOD]: operationDefinition({ wordLetter: "M", statusGroup: "coolant", label: metaText("Flood coolant on"), shortLabel: metaText("Flood") }),
	[G_CODE_OPERATIONS.COOLANT_OFF]: operationDefinition({ wordLetter: "M", statusGroup: "coolant", label: metaText("Coolant off") }),
	// The path is drawn as programmed under every one of these.
	[G_CODE_OPERATIONS.COMPENSATION_OFF]: operationDefinition({ statusGroup: "cutterCompensation", compensation: "off", label: metaText("Cutter radius compensation cancel"), shortLabel: metaText("CRC off"), latheLabel: metaText("Tool nose radius compensation cancel"), latheShortLabel: metaText("TNRC off") }),
	[G_CODE_OPERATIONS.COMPENSATION_LEFT]: operationDefinition({ statusGroup: "cutterCompensation", compensation: "on", label: metaText("Cutter radius compensation left"), shortLabel: metaText("CRC left"), latheLabel: metaText("Tool nose radius compensation left"), latheShortLabel: metaText("TNRC left"), support: metaText("Noted, not applied") }),
	[G_CODE_OPERATIONS.COMPENSATION_RIGHT]: operationDefinition({ statusGroup: "cutterCompensation", compensation: "on", label: metaText("Cutter radius compensation right"), shortLabel: metaText("CRC right"), latheLabel: metaText("Tool nose radius compensation right"), latheShortLabel: metaText("TNRC right"), support: metaText("Noted, not applied") }),
	// G41.1/G42.1 on LinuxCNC. On FANUC they are normal direction control.
	[G_CODE_OPERATIONS.COMPENSATION_LEFT_DYNAMIC]: operationDefinition({ statusGroup: "cutterCompensation", compensation: "on", label: metaText("Dynamic cutter radius compensation left"), shortLabel: metaText("Dyn. CRC left"), support: metaText("Noted, not applied") }),
	[G_CODE_OPERATIONS.COMPENSATION_RIGHT_DYNAMIC]: operationDefinition({ statusGroup: "cutterCompensation", compensation: "on", label: metaText("Dynamic cutter radius compensation right"), shortLabel: metaText("Dyn. CRC right"), support: metaText("Noted, not applied") }),
	[G_CODE_OPERATIONS.COMPENSATION_AUTOMATIC]: operationDefinition({ mode: "lathe", statusGroup: "cutterCompensation", compensation: "on", label: metaText("Automatic tool nose radius compensation"), shortLabel: metaText("Auto TNRC"), support: metaText("Noted, not applied") }),
	[G_CODE_OPERATIONS.TOOL_LENGTH_PLUS]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Tool length compensation +"), shortLabel: metaText("TLC +") }),
	[G_CODE_OPERATIONS.TOOL_LENGTH_MINUS]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Tool length compensation -"), shortLabel: metaText("TLC -") }),
	[G_CODE_OPERATIONS.TOOL_LENGTH_DYNAMIC]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Tool length compensation in tool axis direction"), shortLabel: metaText("TLC tool axis") }),
	[G_CODE_OPERATIONS.TOOL_LENGTH_ADDITIONAL]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Additional tool length offset"), shortLabel: metaText("Add. TLC") }),
	[G_CODE_OPERATIONS.TOOL_CENTRE_POINT_1]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Tool centre point control, type 1"), shortLabel: metaText("TCP type 1") }),
	[G_CODE_OPERATIONS.TOOL_CENTRE_POINT_2]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "on", label: metaText("Tool centre point control, type 2"), shortLabel: metaText("TCP type 2") }),
	[G_CODE_OPERATIONS.TOOL_LENGTH_OFF]: operationDefinition({ statusGroup: "toolLengthCompensation", toolLength: "off", label: metaText("Tool length compensation cancel"), shortLabel: metaText("TLC off") }),
	[G_CODE_OPERATIONS.PATH_EXACT_STOP]: operationDefinition({ statusGroup: "pathControl", label: metaText("Exact stop mode"), shortLabel: metaText("Exact stop") }),
	[G_CODE_OPERATIONS.PATH_HIGH_ACCURACY]: operationDefinition({ statusGroup: "pathControl", label: metaText("High-accuracy control"), shortLabel: metaText("Hi-accuracy") }),
	[G_CODE_OPERATIONS.PATH_CORNER_OVERRIDE]: operationDefinition({ statusGroup: "pathControl", label: metaText("Automatic corner override"), shortLabel: metaText("Corner override") }),
	[G_CODE_OPERATIONS.PATH_TAPPING]: operationDefinition({ statusGroup: "pathControl", label: metaText("Tapping mode") }),
	[G_CODE_OPERATIONS.PATH_CUTTING]: operationDefinition({ statusGroup: "pathControl", label: metaText("Cutting mode") }),
	[G_CODE_OPERATIONS.DWELL]: operationDefinition({ label: metaText("Dwell") }),
	[G_CODE_OPERATIONS.MACHINE_COORDINATE]: operationDefinition({ label: metaText("Machine coordinate system selection (one block)") }),
	[G_CODE_OPERATIONS.REFERENCE_RETURN]: operationDefinition({ label: metaText("Reference position return (via intermediate point)"), codexTopic: "machineMode" }),
	[G_CODE_OPERATIONS.REFERENCE_RETURN_OTHER]: operationDefinition({ label: metaText("2nd, 3rd or 4th reference position return (via intermediate point)"), codexTopic: "machineMode" }),
	[G_CODE_OPERATIONS.RETURN_FROM_REFERENCE]: operationDefinition({ label: metaText("Return from reference position (via intermediate point)"), codexTopic: "machineMode" }),
	[G_CODE_OPERATIONS.REFERENCE_CHECK]: operationDefinition({ label: metaText("Reference position return check"), support: metaText("Drawn, not checked"), codexTopic: "machineMode" }),
	// Non-motion blocks. G52/G92 shift the work frames; the transforms and calls
	// are recognised but not simulated yet, and moves made while a transform is
	// on are reported as drawn without it.
	[G_CODE_OPERATIONS.LOCAL_COORDINATE_SHIFT]: operationDefinition({ label: metaText("Local coordinate system setting"), nonMotion: true }),
	// Only a block with an axis word: the same code with S alone is the maximum spindle speed clamp.
	[G_CODE_OPERATIONS.POSITION_SET]: operationDefinition({ label: metaText("Coordinate system setting (current position)"), nonMotion: true, needsAxisWord: "XYZABCUVWH", sharesCodeWith: G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT, codexTopic: "machineMode" }),
	[G_CODE_OPERATIONS.ROTATION_ON]: operationDefinition({ statusGroup: "rotation", label: metaText("Coordinate system rotation on"), shortLabel: metaText("Rotation on"), nonMotion: true, transform: "rotation", transformOn: true }),
	[G_CODE_OPERATIONS.ROTATION_OFF]: operationDefinition({ statusGroup: "rotation", statusOff: true, label: metaText("Coordinate system rotation off"), shortLabel: metaText("Rotation off"), transform: "rotation", transformOn: false }),
	// Turned off by the code that turns rotation off.
	[G_CODE_OPERATIONS.TILTED_PLANE_ON]: operationDefinition({ statusGroup: "rotation", label: metaText("Tilted working plane on"), shortLabel: metaText("Tilted plane"), nonMotion: true, transform: "tiltedPlane", transformOn: true }),
	[G_CODE_OPERATIONS.TILTED_PLANE_COMPOSE]: operationDefinition({ statusGroup: "rotation", label: metaText("Tilted working plane compose"), shortLabel: metaText("Tilted plane"), nonMotion: true, transform: "tiltedPlane", transformOn: true }),
	[G_CODE_OPERATIONS.TOOL_AXIS_TO_PLANE]: operationDefinition({ label: metaText("Tool axis direction control"), shortLabel: metaText("Tool axis"), nonMotion: true }),
	[G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP]: operationDefinition({ label: metaText("Tool axis direction control (keeping tip)"), shortLabel: metaText("Tool axis TCP"), nonMotion: true }),
	[G_CODE_OPERATIONS.SCALING_ON]: operationDefinition({ statusGroup: "scaling", label: metaText("Scaling on"), nonMotion: true, transform: "scaling", transformOn: true }),
	[G_CODE_OPERATIONS.SCALING_OFF]: operationDefinition({ statusGroup: "scaling", statusOff: true, label: metaText("Scaling off"), transform: "scaling", transformOn: false }),
	[G_CODE_OPERATIONS.MIRROR_ON]: operationDefinition({ statusGroup: "mirror", label: metaText("Programmable mirror image on"), shortLabel: metaText("Mirror on"), nonMotion: true, transform: "mirror", transformOn: true }),
	[G_CODE_OPERATIONS.MIRROR_OFF]: operationDefinition({ statusGroup: "mirror", statusOff: true, label: metaText("Programmable mirror image off"), shortLabel: metaText("Mirror off"), nonMotion: true, transform: "mirror", transformOn: false }),
	[G_CODE_OPERATIONS.POLAR_COORDINATES_ON]: operationDefinition({ statusGroup: "polarCoordinates", label: metaText("Polar coordinate command on"), shortLabel: metaText("Polar coords on"), nonMotion: true, transform: "polarCoordinates", transformOn: true }),
	[G_CODE_OPERATIONS.POLAR_COORDINATES_OFF]: operationDefinition({ statusGroup: "polarCoordinates", statusOff: true, label: metaText("Polar coordinate command off"), shortLabel: metaText("Polar coords off"), transform: "polarCoordinates", transformOn: false }),
	[G_CODE_OPERATIONS.SUBPROGRAM_CALL]: operationDefinition({ wordLetter: "M", label: metaText("Subprogram call"), nonMotion: true, notSimulated: "call", support: metaText("Followed in Trace"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.MACRO_CALL]: operationDefinition({ label: metaText("Macro call"), nonMotion: true, notSimulated: "call", support: metaText("Followed in Trace"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.MODAL_MACRO_CALL]: operationDefinition({ statusGroup: "modalMacro", label: metaText("Modal macro call (after each move)"), shortLabel: metaText("Modal call (moves)"), nonMotion: true, notSimulated: "call", support: metaText("Followed in Trace"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.BLOCK_MACRO_CALL]: operationDefinition({ statusGroup: "modalMacro", label: metaText("Modal macro call (each block)"), shortLabel: metaText("Modal call (blocks)"), nonMotion: true, notSimulated: "call", support: metaText("Followed in Trace"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.MODAL_MACRO_CANCEL]: operationDefinition({ statusGroup: "modalMacro", statusOff: true, label: metaText("Modal macro call cancel"), shortLabel: metaText("Modal call off"), support: metaText("Followed in Trace"), codexTopic: "subprograms" }),
	[G_CODE_OPERATIONS.COORDINATE_SETTING]: operationDefinition({ label: metaText("Programmable data input (offsets)"), codexTopic: "machineMode" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_1]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 1"), shortLabel: metaText("WCS 1"), coordinateSystem: "G54" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_2]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 2"), shortLabel: metaText("WCS 2"), coordinateSystem: "G55" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_3]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 3"), shortLabel: metaText("WCS 3"), coordinateSystem: "G56" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_4]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 4"), shortLabel: metaText("WCS 4"), coordinateSystem: "G57" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_5]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 5"), shortLabel: metaText("WCS 5"), coordinateSystem: "G58" }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_6]: operationDefinition({ statusGroup: "coordinateSystem", label: metaText("Work coordinate system 6"), shortLabel: metaText("WCS 6"), coordinateSystem: "G59" }),
	// Which frame P means isn't known here, so positions in it aren't either.
	[G_CODE_OPERATIONS.WORK_COORDINATE_EXTENDED]: operationDefinition({ statusGroup: "coordinateSystem", statusWord: "P", label: metaText("Additional work coordinate system"), shortLabel: metaText("Add. WCS"), extendedWorkOffset: true }),
	[G_CODE_OPERATIONS.WORK_COORDINATE_EXTENDED_OTHER]: operationDefinition({ statusGroup: "coordinateSystem", statusWord: "P", label: metaText("Additional work coordinate system (Haas)"), shortLabel: metaText("Add. WCS"), extendedWorkOffset: true })
};

// The user's own canned cycles, from their card files. Replaces the ones before.
function setCustomCycles(entries, problems) {
	setShopCycles(entries, problems);
	refreshCycleOperations();
}

function refreshCycleOperations() {
	const current = getCycleOperationDefinitions();
	for (const operation of Object.keys(G_CODE_OPERATION_DEFINITIONS)) {
		if (G_CODE_OPERATION_DEFINITIONS[operation].cycleId && !current[operation]) delete G_CODE_OPERATION_DEFINITIONS[operation];
	}
	Object.assign(G_CODE_OPERATION_DEFINITIONS, current);
}
const resolutionCache = new WeakMap();

function operationDefinition(value = {}) {
	return Object.freeze(Object.assign({}, value));
}

const STANDARD_WORK_OFFSET_TARGETS = Object.freeze({
	1: "G54", 2: "G55", 3: "G56", 4: "G57", 5: "G58", 6: "G59"
});
const WORK_OFFSET_WRITE_RULES = Object.freeze({
	modal: metaText("Follow distance mode"),
	absolute: metaText("Always replace"),
	latheAddresses: metaText("X/Z replace, U/W add")
});
const COMMON_BINDINGS = Object.freeze({
	[G_CODE_OPERATIONS.MOTION_RAPID]: binding(0),
	[G_CODE_OPERATIONS.MOTION_LINEAR]: binding(1),
	[G_CODE_OPERATIONS.MOTION_ARC_CW]: binding(2),
	[G_CODE_OPERATIONS.MOTION_ARC_CCW]: binding(3),
	[G_CODE_OPERATIONS.DWELL]: binding(4),
	[G_CODE_OPERATIONS.COORDINATE_SETTING]: binding(10, { workOffsetWrite: { l: 2, rule: "modal" } }),
	[G_CODE_OPERATIONS.UNITS_INCH]: binding(20),
	[G_CODE_OPERATIONS.UNITS_METRIC]: binding(21),
	[G_CODE_OPERATIONS.COMPENSATION_OFF]: binding(40),
	[G_CODE_OPERATIONS.COMPENSATION_LEFT]: binding(41),
	[G_CODE_OPERATIONS.COMPENSATION_RIGHT]: binding(42),
	[G_CODE_OPERATIONS.TOOL_LENGTH_PLUS]: binding(43),
	[G_CODE_OPERATIONS.TOOL_LENGTH_MINUS]: binding(44),
	[G_CODE_OPERATIONS.TOOL_LENGTH_DYNAMIC]: binding(43.1),
	[G_CODE_OPERATIONS.TOOL_LENGTH_ADDITIONAL]: binding(43.2),
	[G_CODE_OPERATIONS.TOOL_CENTRE_POINT_1]: binding(43.4),
	[G_CODE_OPERATIONS.TOOL_CENTRE_POINT_2]: binding(43.5),
	[G_CODE_OPERATIONS.TOOL_LENGTH_OFF]: binding(49),
	[G_CODE_OPERATIONS.PATH_EXACT_STOP]: binding(61),
	[G_CODE_OPERATIONS.PATH_HIGH_ACCURACY]: binding(61.1),
	[G_CODE_OPERATIONS.PATH_CORNER_OVERRIDE]: binding(62),
	[G_CODE_OPERATIONS.PATH_TAPPING]: binding(63),
	[G_CODE_OPERATIONS.PATH_CUTTING]: binding(64),
	[G_CODE_OPERATIONS.SPINDLE_CLOCKWISE]: binding(3, { letter: "M" }),
	[G_CODE_OPERATIONS.SPINDLE_COUNTERCLOCKWISE]: binding(4, { letter: "M" }),
	[G_CODE_OPERATIONS.SPINDLE_STOP]: binding(5, { letter: "M" }),
	[G_CODE_OPERATIONS.SPINDLE_ORIENT]: binding(19, { letter: "M" }),
	[G_CODE_OPERATIONS.COOLANT_MIST]: binding(7, { letter: "M" }),
	[G_CODE_OPERATIONS.COOLANT_FLOOD]: binding(8, { letter: "M" }),
	[G_CODE_OPERATIONS.COOLANT_OFF]: binding(9, { letter: "M" }),
	[G_CODE_OPERATIONS.PLANE_XY]: binding(17),
	[G_CODE_OPERATIONS.PLANE_XZ]: binding(18),
	[G_CODE_OPERATIONS.PLANE_YZ]: binding(19),
	[G_CODE_OPERATIONS.MACHINE_COORDINATE]: binding(53),
	[G_CODE_OPERATIONS.REFERENCE_CHECK]: binding(27),
	[G_CODE_OPERATIONS.REFERENCE_RETURN]: binding(28),
	[G_CODE_OPERATIONS.RETURN_FROM_REFERENCE]: binding(29),
	[G_CODE_OPERATIONS.REFERENCE_RETURN_OTHER]: binding(30),
	[G_CODE_OPERATIONS.MOTION_SKIP]: binding(31),
	[G_CODE_OPERATIONS.LOCAL_COORDINATE_SHIFT]: binding(52),
	[G_CODE_OPERATIONS.SUBPROGRAM_CALL]: binding(98, { letter: "M" }),
	[G_CODE_OPERATIONS.MACRO_CALL]: binding(65),
	[G_CODE_OPERATIONS.MODAL_MACRO_CALL]: binding(66),
	[G_CODE_OPERATIONS.BLOCK_MACRO_CALL]: binding(66.1),
	[G_CODE_OPERATIONS.MODAL_MACRO_CANCEL]: binding(67),
	[G_CODE_OPERATIONS.WORK_COORDINATE_1]: binding(54),
	[G_CODE_OPERATIONS.WORK_COORDINATE_2]: binding(55),
	[G_CODE_OPERATIONS.WORK_COORDINATE_3]: binding(56),
	[G_CODE_OPERATIONS.WORK_COORDINATE_4]: binding(57),
	[G_CODE_OPERATIONS.WORK_COORDINATE_5]: binding(58),
	[G_CODE_OPERATIONS.WORK_COORDINATE_6]: binding(59),
	[G_CODE_OPERATIONS.WORK_COORDINATE_EXTENDED]: binding(54.1),
	[G_CODE_OPERATIONS.WORK_COORDINATE_EXTENDED_OTHER]: binding(154),
	[G_CODE_OPERATIONS.CYCLE_CANCEL]: binding(80),
	[G_CODE_OPERATIONS.FEED_INVERSE_TIME]: binding(93),
	[G_CODE_OPERATIONS.SPINDLE_CSS]: binding(96),
	[G_CODE_OPERATIONS.SPINDLE_FIXED_RPM]: binding(97)
});
// On FANUC lathes (G-code system A) G92 is the threading cycle and G50 is both
// coordinate system setting and the maximum spindle speed clamp, so the lathe
// table has its own row.
const MILL_COMMON_BINDINGS = Object.freeze({
	[G_CODE_OPERATIONS.MOTION_THREADING]: binding(33),
	[G_CODE_OPERATIONS.POSITION_SET]: binding(92),
	[G_CODE_OPERATIONS.ROTATION_ON]: binding(68),
	[G_CODE_OPERATIONS.ROTATION_OFF]: binding(69),
	[G_CODE_OPERATIONS.TILTED_PLANE_ON]: binding(68.2),
	[G_CODE_OPERATIONS.TILTED_PLANE_COMPOSE]: binding(68.4),
	[G_CODE_OPERATIONS.TOOL_AXIS_TO_PLANE]: binding(53.1),
	[G_CODE_OPERATIONS.TOOL_AXIS_KEEPING_TIP]: binding(53.6),
	[G_CODE_OPERATIONS.SCALING_ON]: binding(51),
	[G_CODE_OPERATIONS.SCALING_OFF]: binding(50),
	[G_CODE_OPERATIONS.MIRROR_ON]: binding(51.1),
	[G_CODE_OPERATIONS.MIRROR_OFF]: binding(50.1),
	[G_CODE_OPERATIONS.POLAR_COORDINATES_ON]: binding(16),
	[G_CODE_OPERATIONS.POLAR_COORDINATES_OFF]: binding(15)
});
const LATHE_COMMON_BINDINGS = Object.freeze({
	[G_CODE_OPERATIONS.COMPENSATION_AUTOMATIC]: binding(46),
	[G_CODE_OPERATIONS.CYLINDRICAL_INTERPOLATION]: binding(7.1),
	[G_CODE_OPERATIONS.MOTION_THREADING]: binding(32),
	[G_CODE_OPERATIONS.POSITION_SET]: binding(50),
	[G_CODE_OPERATIONS.SPINDLE_RPM_LIMIT]: binding(50, { requiredWords: ["S"], argumentWord: "S" })
});

const BUILT_IN_G_CODE_DIALECT_PROFILES = Object.freeze({
	fanucIso: makeProfile({
		id: "fanucIso",
		cycleDefaults: true,
		label: "FANUC / ISO",
		description: "Mill G94/G95 feed modes, lathe G98/G99 feed modes, mill G98/G99 canned-cycle return modes, lathe G12.1/G13.1 polar interpolation, and lathe M45/M46 C-axis mode.",
		bindings: {
			mill: {
				[G_CODE_OPERATIONS.DISTANCE_ABSOLUTE]: binding(90),
				[G_CODE_OPERATIONS.DISTANCE_INCREMENTAL]: binding(91),
				[G_CODE_OPERATIONS.FEED_PER_MINUTE]: binding(94),
				[G_CODE_OPERATIONS.FEED_PER_REVOLUTION]: binding(95),
				[G_CODE_OPERATIONS.CYCLE_RETURN_INITIAL]: binding(98),
				[G_CODE_OPERATIONS.CYCLE_RETURN_R]: binding(99)
			},
			lathe: {
				[G_CODE_OPERATIONS.DISTANCE_ABSOLUTE]: binding(90),
				[G_CODE_OPERATIONS.DISTANCE_INCREMENTAL]: binding(91),
				[G_CODE_OPERATIONS.FEED_PER_MINUTE]: binding(98),
				[G_CODE_OPERATIONS.FEED_PER_REVOLUTION]: binding(99),
				[G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE]: binding(12.1),
				[G_CODE_OPERATIONS.POLAR_INTERPOLATION_DISABLE]: binding(13.1),
				[G_CODE_OPERATIONS.C_AXIS_ENABLE]: binding(45, { letter: "M" }),
				[G_CODE_OPERATIONS.C_AXIS_DISABLE]: binding(46, { letter: "M" })
			}
		}
	}),
	dmgMori: makeProfile({
		id: "dmgMori",
		cycleDefaults: true,
		label: "DMG MORI",
		description: "DMG MORI turning G98/G99 feed modes with ISO mill feed/canned-cycle return modes, lathe G12.1/G13.1 polar interpolation, lathe M45/M46 C-axis mode, and M13/M14 live tool.",
		bindings: {
			mill: {
				[G_CODE_OPERATIONS.DISTANCE_ABSOLUTE]: binding(90),
				[G_CODE_OPERATIONS.DISTANCE_INCREMENTAL]: binding(91),
				[G_CODE_OPERATIONS.FEED_PER_MINUTE]: binding(94),
				[G_CODE_OPERATIONS.FEED_PER_REVOLUTION]: binding(95),
				[G_CODE_OPERATIONS.CYCLE_RETURN_INITIAL]: binding(98),
				[G_CODE_OPERATIONS.CYCLE_RETURN_R]: binding(99)
			},
			lathe: {
				[G_CODE_OPERATIONS.COORDINATE_SETTING]: binding(10, { workOffsetWrite: { l: 2, rule: "latheAddresses" }, toolOffsetWrite: { l: 10, wearL: 11, radius: "R", direction: "Q" } }),
				[G_CODE_OPERATIONS.LIVE_TOOL_CLOCKWISE]: binding(13, { letter: "M" }),
				[G_CODE_OPERATIONS.LIVE_TOOL_COUNTERCLOCKWISE]: binding(14, { letter: "M" }),
				[G_CODE_OPERATIONS.FEED_PER_MINUTE]: binding(98),
				[G_CODE_OPERATIONS.FEED_PER_REVOLUTION]: binding(99),
				[G_CODE_OPERATIONS.POLAR_INTERPOLATION_ENABLE]: binding(12.1),
				[G_CODE_OPERATIONS.POLAR_INTERPOLATION_DISABLE]: binding(13.1),
				[G_CODE_OPERATIONS.C_AXIS_ENABLE]: binding(45, { letter: "M" }),
				[G_CODE_OPERATIONS.C_AXIS_DISABLE]: binding(46, { letter: "M" })
			}
		}
	})
});

validateProfiles(BUILT_IN_G_CODE_DIALECT_PROFILES);
let customGCodeDialectProfiles = Object.freeze({});
// Compiled machine codes. IDs name their content, so machines in different
// folders can't overwrite each other and an ID never changes meaning.
const machineCodesByKey = new Map();
const machineCodesById = new Map();

function binding(code, options = {}) {
	const numericCode = Number(code);
	const letter = String(options.letter || "G").toUpperCase();
	if (!["G", "M"].includes(letter) || !Number.isFinite(numericCode)) throw new Error(`Invalid G/M-code binding: ${letter}${code}`);
	const requiredWords = Array.isArray(options.requiredWords) ? options.requiredWords.map(normalizeLetter).sort() : [];
	const argumentWord = options.argumentWord ? normalizeLetter(options.argumentWord) : undefined;
	if (argumentWord && !requiredWords.includes(argumentWord)) {
		throw new Error(`Binding ${letter}${numericCode} selects ${argumentWord}, but does not require it.`);
	}
	return Object.freeze({
		letter,
		code: numericCode,
		requiredWords: Object.freeze(requiredWords),
		argumentWord,
		...(options.workOffsetWrite === undefined ? {} : { workOffsetWrite: normalizeWorkOffsetWrite(options.workOffsetWrite) }),
		...(options.toolOffsetWrite === undefined ? {} : { toolOffsetWrite: normalizeToolOffsetWrite(options.toolOffsetWrite, options.workOffsetWrite) })
	});
}

// G10 tool offset data, such as G10 L10 P5 R0.8 Q3: the L value, an optional L
// for wear offsets in the same layout, and the letters that carry the nose radius
// and the tip direction. Read and reported, never applied.
function normalizeToolOffsetWrite(write, workOffsetWrite) {
	const letterOk = letter => typeof letter === "string" && /^[A-Z]$/i.test(letter) && !"GMNOPL".includes(letter.toUpperCase());
	if (!write || !Number.isSafeInteger(write.l) || write.l < 0 || !letterOk(write.radius) || !letterOk(write.direction)
		|| write.radius.toUpperCase() === write.direction.toUpperCase()) {
		throw new Error("Tool-offset writes need a nonnegative integer L value and two different letters for radius and direction (not G, M, N, O, P or L).");
	}
	if (write.wearL !== undefined && (!Number.isSafeInteger(write.wearL) || write.wearL < 0 || write.wearL === write.l)) {
		throw new Error("A tool-offset wear L is a nonnegative integer different from the tool-offset L.");
	}
	if (workOffsetWrite && [write.l, write.wearL].includes(workOffsetWrite.l)) throw new Error("Tool-offset and work-offset writes need different L values.");
	return Object.freeze({ l: write.l, ...(write.wearL === undefined ? {} : { wearL: write.wearL }), radius: write.radius.toUpperCase(), direction: write.direction.toUpperCase() });
}

function normalizeWorkOffsetWrite(write) {
	if (!write || !Number.isSafeInteger(write.l) || write.l < 0 || typeof write.rule !== "string" || !Object.hasOwn(WORK_OFFSET_WRITE_RULES, write.rule)) {
		throw new Error("Work-offset writes need a nonnegative integer L value and a valid write rule.");
	}
	const targets = write.targets === undefined ? STANDARD_WORK_OFFSET_TARGETS : write.targets;
	if (!targets || typeof targets !== "object" || Array.isArray(targets) || !Object.keys(targets).length) {
		throw new Error("Work-offset writes need a P-to-work-frame map.");
	}
	for (const [parameter, frame] of Object.entries(targets)) {
		if (!/^[1-9]\d*$/.test(parameter) || !Number.isSafeInteger(Number(parameter)) || typeof frame !== "string" || !/^G5[4-9]$/.test(frame)) {
			throw new Error("Work-offset writes map positive integer P values to G54 through G59.");
		}
	}
	return Object.freeze({ l: write.l, rule: write.rule, targets: Object.freeze({ ...targets }) });
}

function makeBindingTable(...sources) {
	const table = Object.fromEntries(Object.keys(G_CODE_OPERATION_DEFINITIONS).map(operation => [operation, null]));

	for (const source of sources) {
		for (const [operation, candidate] of Object.entries(source || {})) {
			if (!Object.prototype.hasOwnProperty.call(G_CODE_OPERATION_DEFINITIONS, operation)) {
				throw new Error(`Unknown canonical G-code operation: ${operation}`);
			}

			if (candidate === null) {
				table[operation] = null;
				continue;
			}
			if ((candidate.letter || "G") !== (G_CODE_OPERATION_DEFINITIONS[operation].wordLetter || "G")) {
				throw new Error(`${operation} requires a ${(G_CODE_OPERATION_DEFINITIONS[operation].wordLetter || "G")} word.`);
			}
			if ((candidate.workOffsetWrite || candidate.toolOffsetWrite) && (operation !== G_CODE_OPERATIONS.COORDINATE_SETTING || candidate.requiredWords.length)) {
				throw new Error("Work- and tool-offset writes belong on the coordinate-setting binding without companion-word requirements.");
			}

			const triggerKey = getBindingTriggerKey(candidate);
			for (const [ownedOperation, ownedBinding] of Object.entries(table)) {
				if (ownedOperation !== operation && ownedBinding && getBindingTriggerKey(ownedBinding) === triggerKey && !mayShareCode(ownedOperation, operation)) {
					table[ownedOperation] = null;
				}
			}
			table[operation] = candidate;
		}
	}

	return Object.freeze(table);
}

function makeCycleBindings(mode) {
	return Object.fromEntries(Object.entries(getDefaultCycleBindings(mode)).map(([id, value]) => [id, binding(value.code)]));
}

function makeProfile(profile) {
	for (const mode of ["mill", "lathe"]) {
		for (const [operation, value] of Object.entries(profile.bindings[mode] || {})) {
			const definition = G_CODE_OPERATION_DEFINITIONS[operation];
			if (value && definition && definition.mode && definition.mode !== mode) throw new Error(`${operation} requires ${definition.mode} mode.`);
		}
	}
	return Object.freeze({
		id: profile.id,
		label: profile.label,
		description: profile.description,
		schemaVersion: 3,
		bindings: Object.freeze({
			mill: makeBindingTable(COMMON_BINDINGS, MILL_COMMON_BINDINGS, profile.cycleDefaults ? makeCycleBindings("mill") : {}, profile.bindings.mill),
			lathe: makeBindingTable(COMMON_BINDINGS, LATHE_COMMON_BINDINGS, profile.cycleDefaults ? makeCycleBindings("lathe") : {}, profile.bindings.lathe)
		})
	});
}

function getGCodeDialectProfile(profileId) {
	if (!profileId) return BUILT_IN_G_CODE_DIALECT_PROFILES.fanucIso;
	return machineCodesById.get(profileId) || customGCodeDialectProfiles[profileId] || BUILT_IN_G_CODE_DIALECT_PROFILES[profileId]
		|| { id: profileId, label: `Unavailable: ${profileId}`, unavailable: true, bindings: { mill: {}, lathe: {} } };
}

function getGCodeDialectProfiles() {
	return [...Object.values(BUILT_IN_G_CODE_DIALECT_PROFILES), ...Object.values(customGCodeDialectProfiles)];
}

function getBuiltInGCodeDialectProfiles() {
	return Object.values(BUILT_IN_G_CODE_DIALECT_PROFILES);
}

function setCustomGCodeDialectProfiles(rawProfiles) {
	const normalized = normalizeCustomGCodeDialectProfiles(rawProfiles);
	customGCodeDialectProfiles = Object.freeze(Object.fromEntries(normalized.map(profile => [profile.id, profile])));
	return getGCodeDialectProfiles();
}

// A machine's own codes are its differences from a built-in set: a missing
// operation keeps the built-in code and null means "not on this machine".
// Returns { overrides, profile }, or undefined when nothing differs.
function compileMachineCodes(baseId, rawBindings, label) {
	if (rawBindings === undefined || rawBindings === null) return undefined;
	const base = BUILT_IN_G_CODE_DIALECT_PROFILES[baseId];
	if (!base) throw new Error(`The built-in codes "${baseId}" are unavailable.`);
	if (typeof rawBindings !== "object" || Array.isArray(rawBindings) || Object.keys(rawBindings).some(mode => !["mill", "lathe"].includes(mode))) {
		throw new Error("A machine's codes need mill and lathe tables.");
	}
	const key = JSON.stringify([baseId, label, rawBindings]);
	if (machineCodesByKey.has(key)) return machineCodesByKey.get(key);
	const overrides = {};
	const bindings = {};
	for (const mode of ["mill", "lathe"]) {
		const source = rawBindings[mode];
		if (source !== undefined && (!source || typeof source !== "object" || Array.isArray(source))) throw new Error(`A machine's ${mode} codes must be a table.`);
		const normalized = normalizeBindingSource(source);
		for (const [operation, value] of Object.entries(normalized)) {
			const required = G_CODE_OPERATION_DEFINITIONS[operation].mode;
			if (value && required && required !== mode) throw new Error(`${operation} requires ${required} mode.`);
		}
		const changed = Object.fromEntries(Object.entries(normalized).filter(([operation, value]) => JSON.stringify(value) !== JSON.stringify(base.bindings[mode][operation])));
		bindings[mode] = makeBindingTable(base.bindings[mode], changed);
		// Includes codes another function took, so the differences stand alone.
		const differences = Object.entries(bindings[mode]).filter(([operation, value]) => JSON.stringify(value) !== JSON.stringify(base.bindings[mode][operation]));
		if (differences.length) overrides[mode] = JSON.parse(JSON.stringify(Object.fromEntries(differences)));
	}
	let compiled;
	if (Object.keys(overrides).length) {
		const id = `machine-codes-${createHash("sha256").update(JSON.stringify([baseId, label, overrides])).digest("hex").slice(0, 24)}`;
		const profile = machineCodesById.get(id) || Object.freeze({ id, label: `${label} codes`, description: "", schemaVersion: 3, bindings: Object.freeze(bindings) });
		machineCodesById.set(id, profile);
		compiled = Object.freeze({ overrides, profile });
	}
	machineCodesByKey.set(key, compiled);
	return compiled;
}

function normalizeCustomGCodeDialectProfiles(rawProfiles) {
	if (!Array.isArray(rawProfiles)) return [];
	const ids = new Set();
	const labels = new Set();
	return rawProfiles.map((rawProfile, index) => {
		const label = String(rawProfile && rawProfile.label || rawProfile && rawProfile.name || "").trim();
		const id = normalizeProfileId(rawProfile && rawProfile.id || label);
		if (!label) throw new Error(`Custom G-code profile ${index + 1} needs a name.`);
		if (!id) throw new Error(`Custom G-code profile ${index + 1} needs a valid name.`);
		if (BUILT_IN_G_CODE_DIALECT_PROFILES[id]) throw new Error(`${label} uses a built-in profile ID.`);
		if (ids.has(id)) throw new Error(`Custom G-code profile ID ${id} is duplicated.`);
		if (labels.has(label.toLowerCase())) throw new Error(`Custom G-code profile name ${label} is duplicated.`);
		ids.add(id);
		labels.add(label.toLowerCase());
		return makeProfile({
			cycleDefaults: true,
			id,
			label,
			description: String(rawProfile && rawProfile.description || "").trim(),
			bindings: {
				mill: normalizeBindingSource(rawProfile && rawProfile.bindings && rawProfile.bindings.mill),
				lathe: normalizeBindingSource(rawProfile && rawProfile.bindings && rawProfile.bindings.lathe)
			}
		});
	});
}

function normalizeBindingSource(source) {
	const normalized = {};
	for (const [operation, candidate] of Object.entries(source || {})) {
		// A cycle whose files aren't here keeps its code, so its blocks can say so.
		if (!Object.hasOwn(G_CODE_OPERATION_DEFINITIONS, operation) && keepMissingCycle(operation)) refreshCycleOperations();
		if (!Object.prototype.hasOwnProperty.call(G_CODE_OPERATION_DEFINITIONS, operation)) {
			throw new Error(`Unknown canonical G-code operation: ${operation}`);
		}
		const { argumentWord } = G_CODE_OPERATION_DEFINITIONS[operation];
		const options = argumentWord && candidate && !candidate.argumentWord
			? { ...candidate, argumentWord, requiredWords: [...new Set([].concat(candidate.requiredWords || [], argumentWord))] } : candidate || {};
		normalized[operation] = candidate === null ? null : binding(options.code, options);
	}
	return normalized;
}

function normalizeProfileId(value) {
	return String(value || "").trim().replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function getPreferredGCodeBinding(operation, options = {}) {
	const profile = getGCodeDialectProfile(options.gCodeDialectId);
	const mode = options.machineMode === "mill" ? "mill" : "lathe";
	const candidate = profile.bindings[mode][operation];
	return candidate ? Object.freeze({ operation, ...candidate }) : undefined;
}

// M codes KAIJU reads the same on every machine, for display: they have no row in
// the binding tables.
const FIXED_CODES = Object.freeze({
	M0: Object.freeze({ label: metaText("Program stop") }),
	M1: Object.freeze({ label: metaText("Optional stop") }),
	M2: Object.freeze({ label: metaText("Program end") }),
	M6: Object.freeze({ label: metaText("Tool change") }),
	M30: Object.freeze({ label: metaText("Program end and rewind") }),
	M99: Object.freeze({ label: metaText("Subprogram return"), codexTopic: "subprograms" })
});

const CODE_NAME_LENGTH = 60;

// A machine's own names for its codes, by operation. A name that can't be used is
// left out: it's only a label.
function normalizeCodeNames(source) {
	const names = {};
	for (const [operation, value] of Object.entries(source && typeof source === "object" ? source : {})) {
		const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, CODE_NAME_LENGTH) : "";
		if (name && Object.hasOwn(G_CODE_OPERATION_DEFINITIONS, operation)) names[operation] = name;
	}
	return names;
}

// KAIJU's name for an operation, on a mill or a lathe.
function getOperationLabel(operation, options = {}) {
	const definition = G_CODE_OPERATION_DEFINITIONS[operation] || {};
	return (options.machineMode !== "mill" && definition.latheLabel) || definition.label || "";
}

// The same name, short enough for a status bar. Falls back to the full name.
function getOperationShortLabel(operation, options = {}) {
	const definition = G_CODE_OPERATION_DEFINITIONS[operation] || {};
	return (options.machineMode !== "mill" && (definition.latheShortLabel || definition.latheLabel))
		|| definition.shortLabel || definition.label || "";
}

function getGCodeWordForOperation(operation, options = {}, formatOptions = {}) {
	const candidate = getPreferredGCodeBinding(operation, options);
	return candidate ? formatGCodeBinding(candidate, formatOptions) : undefined;
}

function formatGCodeBinding(candidate, options = {}) {
	if (!candidate || !Number.isFinite(candidate.code)) return undefined;
	let code = String(Number(candidate.code));
	if (options.padSingleDigit === true && Number.isInteger(candidate.code) && candidate.code >= 0 && candidate.code < 10) {
		code = code.padStart(2, "0");
	}
	return `${candidate.letter || "G"}${code}`;
}

const NO_OPERATIONS = Object.freeze([]);

function resolveGCodeOperations(words, options = {}) {
	if (!words || !words.length || !words.some(word => word.letter === "G" || word.letter === "M")) return NO_OPERATIONS;
	const profile = getGCodeDialectProfile(options.gCodeDialectId);
	const mode = options.machineMode === "mill" ? "mill" : "lathe";
	const cacheKey = profile.bindings[mode];
	const cached = words && resolutionCache.get(words);
	if (cached && cached.has(cacheKey)) return cached.get(cacheKey);
	const matches = [];
	const bindingIndex = getBindingIndex(profile.bindings[mode]);

	for (const word of words || []) {
		if ((word.letter !== "G" && word.letter !== "M") || !Number.isFinite(word.value)) continue;

		for (const [operation, candidate] of bindingIndex.get(makeBindingKey(word.letter, word.value)) || []) {
			if (!candidate.requiredWords.every(letter => hasFiniteWord(words, letter))) continue;
			const { needsAxisWord } = G_CODE_OPERATION_DEFINITIONS[operation];
			if (needsAxisWord && !words.some(item => needsAxisWord.includes(item.letter))) continue;

			const argument = candidate.argumentWord ? lastFiniteWord(words, candidate.argumentWord) : undefined;
			matches.push({
				operation,
				code: candidate.code,
				word,
				argumentWord: candidate.argumentWord,
				argument: argument && argument.value
			});
		}
	}

	const resolved = Object.freeze(dropOverriddenCycles(matches));
	if (words && typeof words === "object") {
		const byProfile = cached || new Map();
		byProfile.set(cacheKey, resolved);
		if (!cached) resolutionCache.set(words, byProfile);
	}
	return resolved;
}

// G90 G0 X40.: the last code of a group counts, and a single turning pass shares
// the motion codes' group.
function dropOverriddenCycles(matches) {
	const isTurning = ({ operation }) => G_CODE_OPERATION_DEFINITIONS[operation].isPass;
	if (!matches.some(isTurning)) return matches;
	const isMotion = ({ operation }) => Number.isFinite(G_CODE_OPERATION_DEFINITIONS[operation].motionCode) && !G_CODE_OPERATION_DEFINITIONS[operation].oneBlock;
	const last = matches.findLast(match => isTurning(match) || isMotion(match));
	return matches.filter(match => match === last || !(isTurning(match) || isMotion(match)));
}

// For a copy of a block that differs only in macro-computed values its matches
// don't depend on (see MetaMotionEngine.createMotionCheck).
function copyResolvedOperations(from, to) {
	const resolved = resolutionCache.get(from);
	if (resolved) resolutionCache.set(to, resolved);
}

// Binding tables are replaced, never mutated, when a profile changes, so an
// index keyed by table identity stays valid for that table's lifetime.
const bindingIndexes = new WeakMap();

// The second number FANUC gives these: G107 is G7.1, G112 is G12.1 and G113 is G13.1.
const SAME_CODES = Object.freeze({ "G7.1": "G107", "G12.1": "G112", "G13.1": "G113" });

function getBindingIndex(table) {
	let index = bindingIndexes.get(table);
	if (index) return index;
	index = new Map();
	for (const [operation, candidate] of Object.entries(table || {})) {
		if (!candidate || !Number.isFinite(Number(candidate.code))) continue;
		const key = makeBindingKey(candidate.letter || "G", candidate.code);
		if (!index.has(key)) index.set(key, []);
		index.get(key).push([operation, candidate]);
	}
	for (const [key, other] of Object.entries(SAME_CODES)) {
		if (index.has(key) && !index.has(other)) index.set(other, index.get(key));
	}
	if (table && typeof table === "object") bindingIndexes.set(table, index);
	return index;
}

function makeBindingKey(letter, code) {
	return `${letter}${Math.round(Number(code) * 1e6) / 1e6}`;
}

function hasGCodeOperation(words, operation, options) {
	return resolveGCodeOperations(words, options).some(match => match.operation === operation);
}

// Whether the machine's tables say what a G code does.
function isGCodeBound(value, options = {}) {
	const { bindings } = getGCodeDialectProfile(options.gCodeDialectId);
	return getBindingIndex(bindings[options.machineMode === "mill" ? "mill" : "lathe"]).has(makeBindingKey("G", value));
}

function hasFiniteWord(words, letter) {
	return Boolean(lastFiniteWord(words, letter));
}

function lastFiniteWord(words, letter) {
	for (let index = words.length - 1; index >= 0; index--) {
		if (words[index].letter === letter && Number.isFinite(words[index].value)) return words[index];
	}

	return undefined;
}

function normalizeLetter(value) {
	const letter = String(value || "").trim().toUpperCase();
	if (!/^[A-Z]$/.test(letter)) throw new Error(`Invalid G-code companion word: ${value}`);
	return letter;
}

function getBindingTriggerKey(candidate) {
	// A block can contain every companion word, so different companion
	// requirements on the same G/M word would still be ambiguous at runtime.
	return `${candidate.letter || "G"}${candidate.code}`;
}

// Two operations one code can mean, told apart by the block's other words.
function mayShareCode(first, second) {
	return G_CODE_OPERATION_DEFINITIONS[first].sharesCodeWith === second;
}

function validateProfiles(profiles) {
	for (const profile of Object.values(profiles)) {
		if (!profile.id || profile.schemaVersion !== 3 || !profile.bindings) {
			throw new Error("Invalid G-code dialect profile.");
		}

		for (const mode of ["mill", "lathe"]) {
			if (!profile.bindings[mode] || Array.isArray(profile.bindings[mode])) {
				throw new Error(`Invalid ${profile.label} ${mode} bindings.`);
			}
			const owners = new Map();
			for (const operation of Object.keys(G_CODE_OPERATION_DEFINITIONS)) {
				if (!Object.prototype.hasOwnProperty.call(profile.bindings[mode], operation)) {
					throw new Error(`Missing ${profile.label} ${mode} binding slot for ${operation}.`);
				}
				const candidate = profile.bindings[mode][operation];
				if (candidate === null) continue;
				const key = getBindingTriggerKey(candidate);
				const previous = owners.get(key);
				if (previous && previous !== operation && !mayShareCode(previous, operation)) {
					throw new Error(`Conflicting ${profile.label} ${mode} binding for G${candidate.code}: ${previous} / ${operation}`);
				}
				owners.set(key, operation);
			}
		}
	}
}

module.exports = {
	setCustomCycles,
	getCustomCyclesVersion: getShopCyclesVersion,
	FIXED_CODES,
	CODE_NAME_LENGTH,
	normalizeCodeNames,
	STANDARD_WORK_OFFSET_TARGETS,
	WORK_OFFSET_WRITE_RULES,
	G_CODE_OPERATIONS,
	G_CODE_OPERATION_DEFINITIONS,
	G_CODE_DIALECT_PROFILES: BUILT_IN_G_CODE_DIALECT_PROFILES,
	getBuiltInGCodeDialectProfiles,
	compileMachineCodes,
	setCustomGCodeDialectProfiles,
	normalizeCustomGCodeDialectProfiles,
	createGCodeBinding: binding,
	createGCodeBindingTable: makeBindingTable,
	getGCodeDialectProfile,
	getGCodeDialectProfiles,
	getPreferredGCodeBinding,
	getOperationLabel,
	getOperationShortLabel,
	getGCodeWordForOperation,
	formatGCodeBinding,
	copyResolvedOperations,
	resolveGCodeOperations,
	hasGCodeOperation,
	isGCodeBound
};
