# KAIJU.NC Module Dependencies

This chart shows local CommonJS dependencies in `src/`.
External modules such as `vscode` and Node built-ins such as `path` are omitted.

```mermaid
flowchart TD
	extension[extension.js]

	extension --> reconFormatter[kaijuReconstructor/formatter.js]
	extension --> reconCommand[kaijuReconstructor/command.js]
	extension --> sense[kaijuSense/index.js]
	extension --> alias[kaijuAlias/index.js]
	extension --> orphan[kaijuOrphanKiller/index.js]
	extension --> alert[kaijuAlert/diagnostics.js]
	extension --> chronoblade[kaijuChronoblade/webview.js]
	extension --> vision[kaijuVision/webview.js]
	extension --> decomposition[kaijuDecomposition/index.js]
	extension --> machineFeature[kaijuMachineMode/index.js]
	extension --> traceFeature[kaijuTrace/index.js]
	extension --> trace
	extension --> nMap[kaijuNMap/index.js]
	nMap --> trace
	nMap --> reportSource[MetaReportSource.js]
	nMap --> nMapModel[kaijuNMap/model.js]
	nMap --> nMapPage[kaijuNMap/page.js]
	nMapModel --> trace
	nMapModel --> programSections
	nMapModel --> tool
	nMapPage --> webviewSecurity
	extension --> coil[kaijuCoil/index.js]
	coil --> trace
	coil --> motion
	coil --> machine
	coil --> macro
	coil --> senseOccurrence
	coil --> coilReader[kaijuCoil/reader.js]
	coil --> coilSession[kaijuCoil/session.js]
	coil --> coilPage[kaijuCoil/page.js]
	coilPage --> coilClient[kaijuCoil/client.js]
	coilPage --> webviewSecurity
	coilSession --> coilReader
	coilSession --> coilArc[kaijuCoil/arc.js]
	coilSession --> coilTerms[kaijuCoil/terms.js]
	coilSession --> coilFormulas[kaijuCoil/formulas.js]
	coilSession --> coilCode[kaijuCoil/code.js]
	coilSession --> coilBlock[kaijuCoil/block.js]
	coilSession --> coilLines[kaijuCoil/lines.js]
	coilSession --> coilPlace[kaijuCoil/place.js]
	coilSession --> coilView[kaijuCoil/view.js]
	coilPlace --> motion
	coilPlace --> coilReader
	coilPlace --> coilCode
	coilPlace --> coilSources
	coilPlace --> coilTerms
	coilView --> coilReader
	coilView --> coilCode
	coilView --> coilBlock
	coilView --> coilPlace
	coilView --> coilTerms
	coilView --> macro
	coilReader --> trace
	coilReader --> motion
	coilReader --> dialect
	coilReader --> macro
	coilReader --> macroInspection
	coilReader --> machine
	coilReader --> reconFormatter
	coilReader --> senseOccurrence
	coilReader --> coilArc
	coilReader --> coilCode
	coilReader --> coilSources[kaijuCoil/sources.js]
	coilSources --> trace
	coilSources --> motion
	coilSources --> coilCode
	coilSources --> coilTerms
	coilCode --> coilTerms
	coilFormulas --> coilTerms
	coilBlock --> motion
	extension --> rangefinder[kaijuRangefinder/index.js]
	extension --> warpaint[kaijuWarpaint/index.js]
	extension --> quickToggles[kaijuQuickToggles/index.js]
	extension --> codex[kaijuCodex/index.js]
	extension --> fileSettings[kaijuFileSettings/index.js]
	extension --> settingsPage[kaijuSettings/index.js]
	settingsPage --> reconFormatter
	settingsPage --> humanFormat[MetaHumanFormat.js]
	settingsPage --> machine
	settingsPage --> dialect
	settingsPage --> webviewSecurity
	fileSettings --> machine
	fileSettings --> chronoblade
	fileSettings --> vision
	fileSettings --> orphan
	fileSettings --> alias
	fileSettings --> aliasOptions
	fileSettings --> senseOptions
	fileSettings --> alertOptions
	fileSettings --> reconOptions
	fileSettings --> decompositionOptions

	reconCommand --> reconFormatter
	reconCommand --> reconOptions[kaijuReconstructor/options.js]
	reconCommand --> reconComments[kaijuReconstructor/commentToggle.js]
	reconComments --> text
	reconOptions --> reconFormatter
	reconFormatter --> text[MetaTextRanges.js]
	reconFormatter --> machine[MetaMachineMode.js]
	reconFormatter --> motion
	reconFormatter --> dialect
	reconFormatter --> subprograms

	sense --> senseMacro[kaijuSense/macro.js]
	sense --> senseLabels[kaijuSense/nLabels.js]
	sense --> senseCalls[kaijuSense/calls.js]
	senseCalls --> subprograms
	sense --> senseHover[kaijuSense/hover.js]
	sense --> senseStatus[kaijuSense/statusBar.js]
	sense --> senseFork[kaijuSense/fork.js]
	sense --> senseMacroHistory[kaijuSense/macroHistory.js]
	sense --> senseOccurrence
	sense --> senseStickySections[kaijuSense/stickySections.js]
	senseStickySections --> programSections[MetaProgramSections.js]
	senseStickySections --> senseOptions
	programSections --> trace
	programSections --> tool
	programSections --> text
	senseMacro --> text[MetaTextRanges.js]
	senseMacro --> macro[MetaMacroEngine.js]
	senseMacro --> machine
	senseMacro --> subprograms
	senseLabels --> subprograms
	senseLabels --> machine
	senseFork --> senseLabels
	senseFork --> text
	senseHover --> motion[MetaMotionEngine.js]
	senseHover --> dialect
	senseStatus --> motion
	senseStatus --> dialect
	senseStatus --> machine
	senseStatus --> trace
	senseStatus --> senseOccurrence[kaijuSense/occurrence.js]
	senseHover --> senseOccurrence
	senseMacroHistory --> senseOccurrence
	senseMacroHistory --> trace
	senseOccurrence --> trace
	senseStatus --> senseOptions[kaijuSense/options.js]
	senseOptions --> machine
	senseHover --> senseOptions
	senseHover --> senseHoverCard[kaijuSense/hoverCard.js]
	senseMacro --> senseOptions
	senseMacro --> senseHoverCard
	senseMacro --> trace
	senseMacro --> motion
	senseMacro --> senseOccurrence
	senseLabels --> senseOptions
	senseLabels --> senseHoverCard
	senseHoverCard --> senseOccurrence
	senseStatus --> senseHoverCard
	senseFork --> text
	senseMacroHistory --> trace
	senseMacroHistory --> macro

	alert --> text
	alert --> machine
	alert --> motion
	alert --> trace
	alert --> dialect
	alert --> alertOptions[kaijuAlert/options.js]
	alert --> macroInspection[MetaMacroInspection.js]
	alert --> subprograms
	alert --> macro
	alert --> orphanOptions[kaijuOrphanKiller/options.js]
	alert --> alertState[kaijuAlert/state.js]
	alert --> alias
	alert --> aliasOptions
	alertOptions --> alertState
	alertOptions --> motion
	alertOptions --> machine
	quickToggles --> alertOptions
	quickToggles --> alertState

	alias --> text
	alias --> macro
	alias --> aliasOptions[kaijuAlias/options.js]
	alias --> machine

	orphan --> macroInspection
	orphan --> motion
	orphan --> orphanOptions[kaijuOrphanKiller/options.js]
	orphan --> machine
	orphanOptions --> macroInspection
	macroInspection --> macro
	macroInspection --> text
	macroInspection --> subprograms

	rangefinder --> tool[MetaToolModel.js]
	rangefinder --> subprograms
	warpaint --> tool
	warpaint --> warpaintOptions[kaijuWarpaint/options.js]

	chronoblade --> motion
	chronoblade --> trace[MetaExecutionTrace.js]
	chronoblade --> chronobladeOptions[kaijuChronoblade/options.js]
	chronoblade --> machine
	chronobladeOptions --> machine

	vision --> dialect
	vision --> motion
	vision --> trace
	vision --> decomposition
	vision --> visionOptions[kaijuVision/options.js]
	vision --> visionLink[kaijuVision/link.js]
	vision --> senseOccurrence
	visionLink --> reportSource
	visionLink --> senseOccurrence
	visionLink --> programSections
	vision --> visionPlayback[kaijuVision/playback.js]
	visionPlayback --> visionOptions
	visionPlayback --> visionLink
	visionPlayback --> machine
	visionPlayback --> motion
	vision --> machine
	vision --> macro
	vision --> text
	vision --> subprograms
	visionOptions --> machine

	decomposition --> text
	decomposition --> macro
	decomposition --> trace
	decomposition --> motion
	decomposition --> machine
	decomposition --> reconFormatter
	decomposition --> decompositionOptions[kaijuDecomposition/options.js]

	traceFeature --> traceStatus[kaijuTrace/statusBar.js]
	traceStatus --> trace

	machineFeature --> machine
	machineFeature --> dialect
	machineFeature --> machineProfileEditor[kaijuMachineMode/machineProfileEditor.js]
	machineFeature --> machinePicker[kaijuMachineMode/machinePicker.js]
	machineFeature --> cycleFiles[kaijuMachineMode/cycleFiles.js]
	machineProfileEditor --> cycleFiles
	cycleFiles --> machinePicker
	cycleFiles --> machine
	cycleFiles --> dialect
	cycleFiles --> canned
	cycleFiles --> cycleCards
	cycleFiles --> cycleMacro[MetaCycleMacro.js]
	cycleMacro --> trace
	cycleMacro --> motion
	cycleMacro --> macro
	cycleMacro --> dialect
	cycleMacro --> cycleCards
	machineProfileEditor --> bindingTable[kaijuMachineMode/bindingTable.js]
	bindingTable --> dialect
	bindingTable --> canned
	machinePicker --> machine
	machinePicker --> presets[MetaMachinePresets/index.js]
	machine --> presets
	machineProfileEditor --> machine
	machineProfileEditor --> dialect
	machineProfileEditor --> canned
	machineFeature --> alias
	machineFeature --> aliasOptions[kaijuAlias/options.js]

	motion --> text
	motion --> macro
	motion --> tool
	motion --> humanFormat[MetaHumanFormat.js]
	motion --> modalDefs[MetaModalDefs.json]
	motion --> dialect[MetaGCodeDialect.js]
	machine --> dialect
	machine --> text
	chronoblade --> webviewSecurity[MetaWebviewSecurity.js]
	vision --> webviewSecurity
	chronoblade --> reportSource[MetaReportSource.js]
	vision --> reportSource
	orphan --> webviewSecurity
	senseMacroHistory --> webviewSecurity
	chronoblade --> webviewL10n[MetaWebviewLocalization.js]
	vision --> webviewL10n
	orphan --> webviewL10n
	senseMacroHistory --> webviewL10n
	nMapPage --> webviewL10n
	coilPage --> webviewL10n
	settingsPage --> webviewL10n
	machineProfileEditor --> webviewL10n
	fileSettings --> webviewL10n
	motion --> metaText[MetaText.js]
	dialect --> metaText
	canned --> metaText
	trace --> metaText
	macro --> metaText
	machine --> metaText
	subprograms --> metaText
	senseStatus --> metaText
	senseHover --> metaText
	alert --> metaText
	vision --> metaText
	chronoblade --> metaText
	coilView --> metaText
	machineFeature --> metaText
	machinePicker --> metaText
	bindingTable --> metaText
	settingsPage --> metaText
	cycleFiles --> metaText
	nMapModel --> metaText
	traceStatus --> metaText
	machineProfileEditor --> metaText
	machineCommands --> metaText
	cycleMacro --> metaText
	trace --> text
	trace --> macro
	trace --> machine
	trace --> subprograms[MetaSubprograms.js]
	trace --> motion
	subprograms --> dialect
	subprograms --> machine
	subprograms --> macro
	subprograms --> text
	macro --> text
	tool --> macro
	tool --> text
	tool --> machineCommands[MetaMachineCommands.js]
	motion --> machineCommands
	machine --> machineCommands
	motion --> machineUnits[MetaMachineUnits.js]
	machine --> machineUnits
	chronoblade --> machineUnits
	machine --> macro
	machineProfileEditor --> machineCommands
	alert --> machineCommands
	machineCommands --> macro
	machineCommands --> dialect
	machineCommands --> modalDefs
	programSections --> machine
	rangefinder --> machine
	warpaint --> machine
	motion --> canned[MetaCannedCycles/index.js]
	motion --> cycleCommon[MetaCannedCycles/mill/common.js]
	dialect --> canned
	codex --> canned
	canned --> drilling[MetaCannedCycles/mill/drilling.js]
	drilling --> cycleCommon
	canned --> spotDrilling[MetaCannedCycles/mill/spotDrilling.js]
	canned --> peckDrilling[MetaCannedCycles/mill/peckDrilling.js]
	canned --> highSpeedPeck[MetaCannedCycles/mill/highSpeedPeck.js]
	canned --> leftTapping[MetaCannedCycles/mill/leftTapping.js]
	canned --> tapping[MetaCannedCycles/mill/tapping.js]
	canned --> fineBoring[MetaCannedCycles/mill/fineBoring.js]
	canned --> feedBoring[MetaCannedCycles/mill/feedBoring.js]
	canned --> stopBoring[MetaCannedCycles/mill/stopBoring.js]
	canned --> backBoring[MetaCannedCycles/mill/backBoring.js]
	canned --> manualBoring[MetaCannedCycles/mill/manualBoring.js]
	canned --> dwellBoring[MetaCannedCycles/mill/dwellBoring.js]
	canned --> millRecognised[MetaCannedCycles/mill/recognised.js]
	canned --> cycleCards[MetaCannedCycles/cards.js]
	cycleCards --> cycleCommon
	cycleCards --> latheCards[MetaCannedCycles/lathe/cards.js]
	latheCards --> cycleCommon
	motion --> latheCards
	motion --> latheShape[MetaCannedCycles/lathe/shape.js]
	spotDrilling --> cycleCommon
	peckDrilling --> cycleCommon
	highSpeedPeck --> cycleCommon
	leftTapping --> cycleCommon
	tapping --> cycleCommon
	fineBoring --> cycleCommon
	feedBoring --> cycleCommon
	stopBoring --> cycleCommon
	backBoring --> cycleCommon
	manualBoring --> cycleCommon
	dwellBoring --> cycleCommon

	%% shared defaults, palette and display format
	alertOptions --> settingDefaults[MetaSettingDefaults.js]
	aliasOptions --> settingDefaults
	chronobladeOptions --> settingDefaults
	chronobladeOptions --> humanFormat
	machineFeature --> settingDefaults
	orphanOptions --> settingDefaults
	reconFormatter --> settingDefaults
	senseLabels --> settingDefaults
	senseOptions --> settingDefaults
	senseOptions --> humanFormat
	settingsPage --> palette[MetaPalette.js]
	visionOptions --> settingDefaults
	visionOptions --> humanFormat
	vision --> palette
	chronoblade --> palette
	senseStatus --> palette
	warpaintOptions --> settingDefaults
	decompositionOptions --> settingDefaults
	machine --> settingDefaults
	trace --> settingDefaults
	motion --> settingDefaults
	macroInspection --> settingDefaults
	humanFormat --> settingDefaults
```

## Layered View

```mermaid
flowchart LR
	entry[Extension entrypoint] --> features[Kaiju feature folders]
	features --> meta[Root Meta modules]
	meta --> utility[Shared parsing helpers]

	entryModules["extension.js"]
	featureModules["kaijuSense/<br/>kaijuAlert/<br/>kaijuReconstructor/<br/>kaijuChronoblade/<br/>kaijuVision/<br/>kaijuDecomposition/<br/>kaijuMachineMode/<br/>kaijuTrace/<br/>kaijuNMap/<br/>kaijuCoil/<br/>kaijuRangefinder/<br/>kaijuAlias/<br/>kaijuOrphanKiller/<br/>kaijuWarpaint/<br/>kaijuQuickToggles/<br/>kaijuCodex/"]
	metaModules["MetaMotionEngine.js<br/>MetaMotionTransforms.js<br/>MetaKinematics.js<br/>MetaExecutionTrace.js<br/>MetaMachineMode.js<br/>MetaGCodeDialect.js<br/>MetaCannedCycles/<br/>MetaCycleMacro.js<br/>MetaMacroEngine.js<br/>MetaToolModel.js<br/>MetaProgramSections.js<br/>MetaHumanFormat.js<br/>MetaWebviewSecurity.js<br/>MetaWebviewLocalization.js<br/>MetaText.js<br/>MetaReportSource.js<br/>MetaModalDefs.json"]
	utilityModules["MetaTextRanges.js"]

	entry --> entryModules
	features --> featureModules
	meta --> metaModules
	utility --> utilityModules
```

## Notes

- `extension.js` wires feature folders and root meta modules together.
- Feature folders own commands, hovers, webviews, diagnostics, status bars, and their `options.js` files.
- `kaijuCodex/` maps an optional feature topic to a packaged user-facing Markdown page; it does not render or interpret feature data.
- Root `Meta...` modules are shared infrastructure, not user-facing feature surfaces.
- `MetaMotionEngine.js` is the shared motion/modal interpreter for Sense, Vision, and Chronoblade.
- `MetaGCodeDialect.js` maps profile-specific G-code patterns to stable shared
  motion/modal operations before `MetaMotionEngine.js` applies them. Every
  profile exposes independent mill and lathe keybinding tables with explicit
  unbound operation slots. `kaijuMachineMode/bindingTable.js` edits a machine's
  own codes; `MetaMachineMode.js` stores them in the machine and Meta validates
  and exposes the compiled tables to all consumers.
- `MetaExecutionTrace.js` owns execution-order data and shared Trace-output mapping for Vision.
- `kaijuDecomposition` formats `MetaExecutionTrace` occurrences; it does not
  execute a second control-flow pass.
- `MetaHumanFormat.js` formats raw numbers for human-facing UI only; it must not be used as a calculation step.
- `MetaMacroEngine.js` centralizes macro alias parsing and macro expression/value resolution for expression-aware features.
- `MetaToolModel.js` owns tool colors and tool ranges; Sense and Rangefinder consume it.
- `MetaTextRanges.js` is the low-level comment/angle-bracket helper used across features.
- `MetaWebviewSecurity.js` supplies the random CSP nonce and the `<script>`-safe
  JSON embedding every KAIJU webview uses; the webviews themselves stay in their features.
- `MetaWebviewLocalization.js` and `MetaText.js` translate webview pages and the text
  Meta modules write. Both are pure and depend on nothing. Other text is translated in
  each feature with `vscode.l10n.t`.
- `MetaReportSource.js` binds Vision, Chronoblade and N Map to the program they were opened on.
- `MetaMachineMode.js` owns shared profile state; `kaijuMachineMode/` owns its
  commands, notifications, and right-side status presentation.
  It checks a mill's rotary axes with `MetaKinematics.js` and takes the names of the `G51`
  steps from `MetaMotionTransforms.js`; neither depends on it.
