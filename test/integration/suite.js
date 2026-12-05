const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const contracts = require('../example-contracts');

async function eventually(check, label) {
  const deadline = Date.now() + 60000;
  let lastError;
  do {
    try { return check(); } catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < deadline);
  throw new Error(`${label}: ${lastError.message}`, { cause: lastError });
}

function tabs() { return vscode.window.tabGroups.all.flatMap(group => group.tabs); }

let requestId = 0;
async function browserCheck(request) {
  const id = ++requestId;
  const requestFile = path.join(process.env.KAIJU_TEST_WORKSPACE, '.webview-request.json');
  fs.writeFileSync(requestFile + '.tmp', JSON.stringify({ id, ...request }));
  fs.renameSync(requestFile + '.tmp', requestFile);
  const resultFile = path.join(process.env.KAIJU_TEST_WORKSPACE, `.webview-result-${id}.json`);
  const result = await eventually(() => {
    assert.ok(fs.existsSync(resultFile), 'Browser checks completed');
    return JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  }, `${request.file || 'Startup'}: real browser checks`);
  assert.ok(!result.error, result.error);
}
async function openReport(document, command, title, item) {
  const editor = await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
  editor.selection = new vscode.Selection(0, 0, 0, 0);
  await vscode.commands.executeCommand(command);
  const tab = await eventually(() => {
    const tab = tabs().find(tab => tab.label === title && tab.input instanceof vscode.TabInputWebview);
    assert.ok(tab, `${command} creates a real Webview tab`);
    return tab;
  }, command);
  if (command === 'kaijuNC.vision') {
    await vscode.commands.executeCommand('notifications.clearAll');
    await browserCheck({ file: item.file, motions: item.motions, motionRows: item.motionRows,
      retainedCAxis: item.retainedCAxis, programmedWorkOffsets: item.programmedWorkOffsets });
  }
  assert.equal(await vscode.window.tabGroups.close(tab, true), true, `Close ${title}`);
  await eventually(() => assert.ok(!tabs().includes(tab)), `Dispose ${title}`);
}

async function run() {
  const manifest = require('../../package.json');
  const extension = vscode.extensions.getExtension(`${manifest.publisher}.${manifest.name}`);
  assert.ok(extension, 'Development extension is loaded');
  await extension.activate();
  assert.ok(extension.isActive, 'Real extension activation completed');
  // Attach Chromium automation before creating webviews so no iframe lifecycle
  // events are missed during the initial DevTools connection.
  await browserCheck({ type: 'connect' });
  contracts.assertInventory();
  const commands = await vscode.commands.getCommands(true);
  // Give report screenshots useful space in this disposable test window.
  for (const command of ['workbench.action.closeSidebar', 'workbench.action.closeAuxiliaryBar']) {
    if (commands.includes(command)) await vscode.commands.executeCommand(command);
  }
  // Every command the extension contributes is registered by activation.
  const contributedCommands = require('../../package.json').contributes.commands.map(entry => entry.command);
  const missingCommands = contributedCommands.filter(command => !commands.includes(command));
  assert.deepEqual(missingCommands, [], 'every contributed command is registered during activation');
  const qSyntaxPath = path.join(process.env.KAIJU_TEST_WORKSPACE, 'decimal-q.nc');
  fs.writeFileSync(qSyntaxPath, 'G83 Z[#183] R-3.000 Q5.000 F100.000\nG80\n');
  const qSyntaxDocument = await vscode.workspace.openTextDocument(qSyntaxPath);
  await vscode.window.showTextDocument(qSyntaxDocument, vscode.ViewColumn.One);
  await browserCheck({ type: 'decimalQSyntax' });
  await vscode.commands.executeCommand('workbench.action.closeActiveEditor');

  const callPath = path.join(process.env.KAIJU_TEST_WORKSPACE, 'call-main.nc');
  const calledPath = path.join(process.env.KAIJU_TEST_WORKSPACE, 'O8123.nc');
  fs.writeFileSync(callPath, 'O1\nM98 P8123\nM98 H20\nM30\nN20\nM99\n');
  fs.writeFileSync(calledPath, '%\nO8123\nM99\n');
  const callDocument = await vscode.workspace.openTextDocument(callPath);
  const goTo = async line => (await vscode.commands.executeCommand('vscode.executeDefinitionProvider', callDocument.uri, new vscode.Position(line, 5)))
    .map(link => [path.basename((link.targetUri || link.uri).fsPath), (link.targetRange || link.range).start.line]);
  assert.deepEqual(await goTo(1), [['O8123.nc', 1]], 'Ctrl+Click on M98 goes to the program in the folder');
  assert.deepEqual(await goTo(2), [['call-main.nc', 4]], 'and to an N block');
  console.log('PASS call navigation: M98 goes to another file and to an N block');
  fs.rmSync(callPath);
  fs.rmSync(calledPath);

  const machine = require('../../src/MetaMachineMode');
  const offsetFile = 'programmed-work-offsets.nc';
  const offsetPath = path.join(process.env.KAIJU_TEST_WORKSPACE, offsetFile);
  const offsetSource = 'G90 G54 G0 X0. Y0. Z0.\nG0 X10. Z20.\nG10 L2 P1 Z-190.\nG0 X20. Z0.\nG10 L2 P0 Z100.\nG53 G0 X0. Y0. Z-250.\nM30\n';
  fs.writeFileSync(offsetPath, offsetSource);
  const offsetDocument = await vscode.workspace.openTextDocument(vscode.Uri.file(offsetPath));
  await vscode.window.showTextDocument(offsetDocument, vscode.ViewColumn.One);
  await vscode.workspace.getConfiguration('kaijuNC.machineProfiles', offsetDocument.uri).update('customProfiles', [{
    ...machine.GENERIC_MACHINE_PROFILE, id: 'ci-work-shift', label: 'CI shared work shift',
    machineMode: 'mill', gCodeDialectId: 'dmgMori',
    workOffsets: { G54: { z: -220, showZeroLines: true } }
  }], vscode.ConfigurationTarget.Workspace);
  await machine.setMachineProfile(offsetDocument, 'ci-work-shift');
  await vscode.commands.executeCommand('kaijuNC.machineProfiles.manage');
  await browserCheck({ type: 'profileUI', phase: 'sharedWorkShift' });
  assert.deepEqual(machine.getMachineModeForDocument(offsetDocument).motionOptions.workReferenceShift, { x: 10, y: -20, z: 320 });
  assert.deepEqual(machine.getMachineModeForDocument(offsetDocument).motionOptions.referencePositions, { 2: { z: -20 } });
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await openReport(offsetDocument, 'kaijuNC.vision', 'KAIJU Vision', { file: offsetFile, programmedWorkOffsets: true });
  assert.equal(machine.getDocumentWorkOffsets(offsetDocument), undefined);
  assert.equal(offsetDocument.getText(), offsetSource);
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');

  for (const item of contracts.cases) {
    // An example with its own machine has it only in the packaged folder.
    const filename = path.join(item.ownMachine ? contracts.examplesDirectory : process.env.KAIJU_TEST_WORKSPACE, item.file);
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filename));
    assert.equal(document.languageId, 'gcode', 'Packaged language registration recognizes .nc');
    await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
    await contracts.configureExample(document, item);
    await eventually(() => contracts.assertDiagnostics(document, item,
      vscode.languages.getDiagnostics(document.uri).filter(diagnostic => diagnostic.source === 'Kaiju Alert')), `${item.file}: registered Alert results`);
    const analysis = contracts.analyzeExample(document, item);
    const motionRows = analysis.vision.rows.filter(row => row.type === 'motion').map(row => ({
      lineNumber: row.lineNumber, executionIndex: row.executionIndex,
      motionCode: row.motionCode, tool: row.tool || null, end: row.end, points: row.points
    }));
    await openReport(document, 'kaijuNC.vision', 'KAIJU Vision', { ...item, motionRows });
    await openReport(document, 'kaijuNC.chronoblade', 'KAIJU Chronoblade');
    await openReport(document, 'kaijuNC.orphanKiller', 'KAIJU Orphan Killer');
    assert.equal(document.isDirty, false, 'Inspection commands do not edit the example');
    assert.equal(document.getText(), fs.readFileSync(filename, 'utf8'), 'Example source preserved');
    console.log(`PASS ${item.file}: real diagnostics, reviewed analysis and three report commands`);
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  }
  // Exercise the orphan caution and file toggle through the real extension host.
  const orphanFile = path.join(process.env.KAIJU_TEST_WORKSPACE, 'orphan-alert.nc');
  fs.writeFileSync(orphanFile, [
    '(----------operator setup----------)',
    '(#100 = input start thickness)',
    '(#101 = input start diameter)',
    'G01 X#100 Y#input_start_diameter Z#199',
    'G01 X#199',
    'M30',
    ''
  ].join('\n'));
  const orphanDocument = await vscode.workspace.openTextDocument(vscode.Uri.file(orphanFile));
  await vscode.window.showTextDocument(orphanDocument, vscode.ViewColumn.One);
  const orphanCautions = () => vscode.languages.getDiagnostics(orphanDocument.uri).filter(item => item.code === 'orphanMacro');
  await eventually(() => {
    const warnings = orphanCautions();
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].severity, vscode.DiagnosticSeverity.Warning);
    assert.equal(orphanDocument.getText(warnings[0].range), '#199');
    assert.match(warnings[0].message, /Turn off via KAIJU Quick Toggles > Orphan alerts/);
  }, 'Orphan first-use yellow caution');
  await vscode.commands.executeCommand('kaijuNC.quickToggle.orphanAlertsOn');
  await eventually(() => assert.equal(orphanCautions().length, 0), 'Orphan file toggle off');
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await vscode.window.showTextDocument(orphanDocument, vscode.ViewColumn.One);
  await eventually(() => assert.equal(orphanCautions().length, 0), 'Orphan file override retained after reopening');
  await vscode.commands.executeCommand('kaijuNC.quickToggle.orphanAlertsOff');
  await eventually(() => assert.equal(orphanCautions().length, 1), 'Orphan file toggle on');
  assert.equal(orphanDocument.isDirty, false);
  console.log('PASS orphan alerts: real yellow diagnostic, quiet file toggle, reopen and restore');
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  // This fixture and its machine settings live only in the disposable workspace.
  const fixture = 'retained-c-axis.nc';
  const filename = path.join(process.env.KAIJU_TEST_WORKSPACE, fixture);
  const source = 'G18\nG0 X40.000 Z20.000\nM45\nG0 C90.000\nM46\nG98 G1 Z10.000 F100.000\nM0\nM45\nG1 Z0.000\nM30\n';
  fs.writeFileSync(filename, source);
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filename));
  await vscode.workspace.getConfiguration('kaijuNC.machineProfiles', document.uri).update('customProfiles', [{
    ...machine.GENERIC_MACHINE_PROFILE, id: 'ci-retained-c', label: 'CI retained C',
    machineMode: 'latheDiameter', cAxisResetOnDisable: false
  }], vscode.ConfigurationTarget.Workspace);
  await machine.setMachineProfile(document, 'ci-retained-c');
  await openReport(document, 'kaijuNC.vision', 'KAIJU Vision', { file: fixture, retainedCAxis: true });
  assert.equal(document.isDirty, false);
  assert.equal(document.getText(), source, 'Retained-C inspection preserves fixture source');
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  // Profile refresh must retain an unapplied draft, while Apply and Reset expose
  // the saved source. All mutations remain in this disposable workspace.
  await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
  await vscode.commands.executeCommand('kaijuNC.vision');
  await browserCheck({type:'profileUI',phase:'draft'});
  const updated = {...machine.GENERIC_MACHINE_PROFILE,id:'ci-retained-c',label:'CI retained C',machineMode:'latheDiameter',workOffsets:{G54:{x:999}}};
  await machine.saveMachineProfiles(document,[updated]);
  await browserCheck({type:'profileUI',phase:'preserved'});
  await browserCheck({type:'profileUI',phase:'apply'});
  assert.equal(machine.getDocumentWorkOffsets(document).G54.x,123);
  await browserCheck({type:'profileUI',phase:'reset'});
  assert.equal(machine.getDocumentWorkOffsets(document),undefined);
  await vscode.workspace.getConfiguration('kaijuNC.machineProfiles',document.uri).update('customProfiles',[{...updated,gCodeDialectId:'removed-controller'}],vscode.ConfigurationTarget.Workspace);
  await browserCheck({type:'profileUI',phase:'unavailable'});
  await eventually(()=>assert.ok(vscode.languages.getDiagnostics(document.uri).some(item=>item.code==='profileUnavailable')),'Unavailable profile diagnostic');
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await vscode.window.showTextDocument(document,vscode.ViewColumn.One);
  await vscode.commands.executeCommand('kaijuNC.machineProfiles.manage');
  await browserCheck({type:'profileUI',phase:'scope'});
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
  await vscode.commands.executeCommand('kaijuNC.settings');
  await browserCheck({ type: 'settingsPage' });
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  console.log('PASS KAIJU Settings: groups, live examples, pictures and the Core filter');
  console.log(`PASS all ${contracts.cases.length} example programs, profile UI and retained-C regression in VS Code ${vscode.version}`);
}

module.exports = { run };
