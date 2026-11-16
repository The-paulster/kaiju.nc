const test = require("node:test");
const assert = require("node:assert/strict");
const { makeDocument, configurationValues, vscode } = require("./helpers");
const machine = require("../src/MetaMachineMode");
const dialect = require("../src/MetaGCodeDialect");
const motion = require("../src/MetaMotionEngine");
const { getVisionOptions } = require("../src/kaijuVision/options");
const { getChronobladeOptions } = require("../src/kaijuChronoblade/options");
const editor = require("../src/kaijuMachineMode/profileEditor");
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

test("removed controller stays unavailable without FANUC substitution and recovers when restored",async()=>{
 setup(); const document=makeDocument("G0 X0.\nG1 X20. F100.");
 dialect.setCustomGCodeDialectProfiles([{id:"controller",label:"Controller",bindings:{mill:{},lathe:{}}}]);
 configurationValues.set("kaijuNC.machineProfiles.customProfiles",[{...profile(),gCodeDialectId:"controller"}]);
 await machine.setMachineProfile(document,"shop");
 dialect.setCustomGCodeDialectProfiles([]);
 const state=machine.getMachineModeForDocument(document);
 assert.match(state.profileError,/controller.*unavailable/);
 assert.equal(state.gCodeDialectId,"controller");
 assert.deepEqual(dialect.resolveGCodeOperations(motion.parseWords("G1 X20."),getVisionOptions(document)),[]);
 await assert.rejects(machine.setGCodeDialect(document,"controller"),/unavailable/);
 dialect.setCustomGCodeDialectProfiles([{id:"controller",label:"Controller",bindings:{mill:{},lathe:{}}}]);
 assert.equal(machine.getMachineModeForDocument(document).profileError,undefined);
});

test("one invalid controller does not remove independently valid controllers",()=>{
 setup();
 const good={id:"valid-controller",label:"Valid",bindings:{mill:{},lathe:{}}};
 configurationValues.set("kaijuNC.gCodeDialect.customProfiles",[good,{id:"bad",label:"Bad",bindings:{mill:{unknownOperation:{code:123}},lathe:{}}}]);
 assert.match(editor.reloadConfiguredGCodeDialectProfiles(makeDocument("G0 X1.")),/Unknown canonical/);
 assert.equal(dialect.getGCodeDialectProfile("valid-controller").label,"Valid");
 assert.equal(dialect.getGCodeDialectProfile("bad").unavailable,true);
});

test("G-code saves preserve User, Workspace and Folder scopes, reread effective settings and reject shadowed success", async()=>{
 const original=vscode.workspace.getConfiguration;
 const targets=vscode.ConfigurationTarget;
 vscode.ConfigurationTarget={Global:1,Workspace:2,WorkspaceFolder:3};
 try {
  for(const scope of [1,2,3]) {
   setup(); let handler, disposePanel; const messages=[],writes=[];
   const layers={1:[],2:undefined,3:undefined}; layers[scope]=[];
   let shadow=false;
   vscode.workspace.getConfiguration=(section)=> section!=="kaijuNC.gCodeDialect" ? original(section) : {
    get(key,fallback){if(key!=="customProfiles")return fallback;return shadow?[]:layers[3]??layers[2]??layers[1];},
    inspect(){return {globalValue:layers[1],workspaceValue:layers[2],workspaceFolderValue:layers[3]};},
    async update(key,value,target){writes.push(target);layers[target]=value;}
   };
   const panel={webview:{html:"",onDidReceiveMessage(fn){handler=fn;},async postMessage(m){messages.push(m);}},onDidDispose(fn){disposePanel=fn;},reveal(){}};
   vscode.window.createWebviewPanel=()=>panel; vscode.ViewColumn={Beside:2};
   const doc=makeDocument("G0 X1."); await editor.showGCodeProfileEditor(doc);
   const profiles=[{id:"saved",label:"Saved controller",bindings:{mill:{},lathe:{}}}];
   await handler({type:"saveGCodeProfiles",profiles});
   assert.deepEqual(writes,[scope]); assert.match(panel.webview.html,/Profiles saved/);
   assert.match(panel.webview.html,new RegExp("Saved in: "+({1:"User",2:"Workspace",3:"Workspace Folder"}[scope])));
   assert.equal(dialect.getGCodeDialectProfile("saved").unavailable,undefined);
   shadow=true;await handler({type:"saveGCodeProfiles",profiles});
   assert.equal(messages.at(-1).type,"error");assert.match(messages.at(-1).message,/overridden/);
   disposePanel();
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
