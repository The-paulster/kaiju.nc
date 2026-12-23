const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
function setup() {
 configurationValues.clear(); dialect.setCustomGCodeDialectProfiles([]);
 const saved = new Map();
 const context = { subscriptions: [], workspaceState: {
  get(key, fallback) { return saved.get(key) ?? fallback; }, async update(key,value) { saved.set(key,value); }
 } }; machine.initializeMachineMode(context); return context;
}
const profile = () => ({...machine.GENERIC_MACHINE_PROFILE, id:"shop", label:"Shop lathe", machineMode:"latheRadius", rapidRate:30000});

test("invalid unrelated profiles leave the selected machine intact; invalid or removed selections block analysis", async () => {
 setup(); const document = makeDocument("G0 X0.\nG1 X20. F100.");
 configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile()]);
 await machine.setMachineProfile(document,"shop");
 configurationValues.set("kaijuNC.machineProfiles.customProfiles", [profile(), {...profile(),id:"broken",rapidRate:-1}]);
 assert.equal(machine.getMachineModeForDocument(document).profileError, undefined);
 assert.equal(machine.getMachineModeForDocument(document).profile.id,"latheRadius");
 assert.equal(machine.getMachineModeForDocument(document).machineSettings.rapidRate,30000);
 for (const entries of [[{...profile(),rapidRate:-1}], []]) {
  configurationValues.set("kaijuNC.machineProfiles.customProfiles",entries);
  assert.match(machine.getMachineModeForDocument(document).profileError,/shop.*unavailable/);
  const vision = motion.analyzeVisionRange(document,undefined,getVisionOptions(document));
  const time = motion.analyzeChronobladeRange(document,undefined,getChronobladeOptions(document));
  assert.deepEqual(vision.rows,[]); assert.ok(vision.profileError);
  assert.deepEqual(time.rows,[]); assert.equal(Number.isNaN(time.summary.totalTimeSeconds),true);
  assert.deepEqual(motion.getModalStateAtLine(document,1,getVisionOptions(document)).modalGroups,[]);
 }
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[profile()]);
 assert.equal(machine.getMachineModeForDocument(document).profileError,undefined);
 assert.ok(motion.analyzeVisionRange(document,undefined,getVisionOptions(document)).rows.length);
});

test("a machine naming codes that don't exist stays unavailable without FANUC substitution and recovers",async()=>{
 setup(); const document=makeDocument("G0 X0.\nG1 X20. F100.");
 for (const bindings of [undefined, {mill:{"motion.linear":{code:101}}}]) {
  configurationValues.set("kaijuNC.machineProfiles.customProfiles",[{...profile(),gCodeDialectId:"controller",bindings}]);
  await machine.setMachineProfile(document,"shop");
  const state=machine.getMachineModeForDocument(document);
  assert.match(state.profileError,/controller.*unavailable/);
  assert.equal(state.gCodeDialectId,"controller");
  assert.deepEqual(dialect.resolveGCodeOperations(motion.parseWords("G1 X20."),getVisionOptions(document)),[]);
 }
 await assert.rejects(machine.setGCodeDialect(document,"controller"),/unavailable/);
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[profile()]);
 assert.equal(machine.getMachineModeForDocument(document).profileError,undefined);
});

test("bad codes on one machine block only that machine",async()=>{
 setup(); const document=makeDocument("G0 X0.\nG1 X20. F100.");
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[profile()]);
 await machine.setMachineProfile(document,"shop");
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[profile(),{...profile(),id:"bad",bindings:{lathe:{unknownOperation:{code:123}}}}]);
 assert.equal(machine.getMachineModeForDocument(document).profileError,undefined);
 configurationValues.set("kaijuNC.machineProfiles.defaultProfile","bad");
 assert.match(machine.getMachineModeForDocument(makeDocument("G0 X0.",{uri:"other.nc"})).profileError,/bad.*unavailable.*Unknown canonical/);
});


test("machine saves with codes use each Settings scope and reject shadowed success", async()=>{
 const original=vscode.workspace.getConfiguration, targets=vscode.ConfigurationTarget;
 vscode.ConfigurationTarget={Global:1,Workspace:2,WorkspaceFolder:3};
 try {
  for(const scope of [1,2,3]) {
   setup(); const writes=[], layers={1:[],2:undefined,3:undefined}; layers[scope]=[]; let shadow=false;
   vscode.workspace.getConfiguration=section=> section!=="kaijuNC.machineProfiles" ? original(section) : {
    get(key,fallback){if(key!=="customProfiles")return fallback;return shadow?[]:layers[3]??layers[2]??layers[1];},
    inspect(){return {globalValue:layers[1],workspaceValue:layers[2],workspaceFolderValue:layers[3]};},
    async update(key,value,target){writes.push(target);layers[target]=value;}
   };
   const doc=makeDocument("G0 X1."), own=[{...profile(),bindings:{lathe:{"feed.perMinute":{code:198}}}}];
   await machine.saveMachineProfiles(doc,own);
   assert.deepEqual(writes,[scope]);
   assert.equal(machine.getMachineCodes(machine.getMachineProfiles(doc).find(item=>!machine.isBuiltInMachineId(item.id))).bindings.lathe["feed.perMinute"].code,198);
   shadow=true; await assert.rejects(machine.saveMachineProfiles(doc,own),/overridden/);
  }
 }finally{vscode.workspace.getConfiguration=original;vscode.ConfigurationTarget=targets;setup();}
});

test("a machine saved in a workspace becomes current there, not in User settings", async()=>{
 const original=vscode.workspace.getConfiguration, targets=vscode.ConfigurationTarget;
 vscode.ConfigurationTarget={Global:1,Workspace:2,WorkspaceFolder:3};
 try {
  for (const [scope,own,id,expected] of [[1,{},"shop",1],[2,{},"shop",2],[3,{},"shop",3],[2,{},"generic",1],[1,{2:"generic"},"shop",2],[3,{2:"generic"},"shop",3]]) {
   setup(); const layers={customProfiles:{[scope]:[profile()]},defaultProfile:{...own}}; let written;
   vscode.workspace.getConfiguration=section=> section!=="kaijuNC.machineProfiles" ? original(section) : {
    get(key,fallback){const values=layers[key]||{};return values[3]??values[2]??values[1]??fallback;},
    inspect(key){const values=layers[key]||{};return {globalValue:values[1],workspaceValue:values[2],workspaceFolderValue:values[3]};},
    async update(key,value,target){written=[key,target];layers[key][target]=value;}
   };
   await machine.setCurrentMachine(makeDocument("G0 X1."),id);
   assert.deepEqual(written,["defaultProfile",expected]);
   assert.equal(machine.getCurrentMachineId(makeDocument("G0 X1.")),id);
  }
 }finally{vscode.workspace.getConfiguration=original;vscode.ConfigurationTarget=targets;setup();}
});

test("Vision retains draft offsets across profile refresh and labels their source",async()=>{
 const context=setup();const document=makeDocument("G0 X10.");
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[profile()]);await machine.setMachineProfile(document,"shop");
 const path=require("node:path"),fs=require("node:fs"),Module=require("node:module");
 const filename=path.resolve(__dirname,"../src/kaijuVision/webview.js");const mod=new Module(filename,module);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));
 mod._compile(fs.readFileSync(filename,"utf8")+`\nmodule.exports={init(c,s){visionContext=c;visionState=s;},refresh:resetVisionPlaneForMachineMode,state:()=>visionState};`,filename);
 mod.exports.init(context,{documentUriText:document.uri.toString(),mode:"whole",playbackLocked:true,options:{...getVisionOptions(document),offsetsDirty:true,workOffsets:{G54:{x:123,y:0,z:0,c:0}}}});
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[{...profile(),workOffsets:{G54:{x:999}}}]);
 await mod.exports.refresh(document);
 assert.equal(mod.exports.state().options.workOffsets.G54.x,123);
 assert.equal(mod.exports.state().options.offsetsDirty,true);
 assert.equal(getVisionOptions(document).workOffsetsSource,"machine");
 await machine.saveDocumentWorkOffsets(document,{G54:{x:123}});
 assert.equal(getVisionOptions(document).workOffsetsSource,"program");
 await machine.saveDocumentWorkOffsets(document,undefined);
 assert.equal(getVisionOptions(document).workOffsetsSource,"machine");
 assert.equal(getVisionOptions(document).workOffsets.G54.x,999);
});
