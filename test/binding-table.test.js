const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers");
const { compileMachineCodes } = require("../src/MetaGCodeDialect");
const { getBindingTableData, bindingTableClient } = require("../src/kaijuMachineMode/bindingTable");

// A small DOM double: panes capture listeners, bodies capture rendered rows.
function makeDom() {
	const elements = new Map();
	const element = () => ({
		attributes: {}, listeners: {}, parts: {}, children: [], hidden: false, disabled: false, textContent: "", innerHTML: "",
		classList: { toggle() {} },
		getAttribute(name) { return this.attributes[name] ?? null; },
		setAttribute(name, value) { this.attributes[name] = String(value); },
		hasAttribute(name) { return name in this.attributes; },
		addEventListener(type, listener) { this.listeners[type] = listener; },
		querySelector(selector) { return this.parts[selector] || (this.parts[selector] = element()); },
		querySelectorAll() { return []; },
		append(child) { this.children.push(child); }
	});
	global.document = {
		getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
		createElement: element
	};
	return { get: id => global.document.getElementById(id), element };
}

function setupTable(machine, customs = []) {
	const dom = makeDom();
	const data = getBindingTableData();
	const codeProfiles = JSON.parse(JSON.stringify(customs));
	const events = { dirty: 0, codex: [] };
	const getCodes = (target, forEdit) => {
		let codes = codeProfiles.find(profile => profile.id === target.gCodeDialectId) || data.builtIns.find(profile => profile.id === target.gCodeDialectId);
		if (forEdit && codes.builtIn) {
			codes = { ...JSON.parse(JSON.stringify(codes)), id: `${target.id}-codes`, label: `${target.label} codes`, builtIn: false };
			codeProfiles.push(codes);
			target.gCodeDialectId = codes.id;
		}
		return codes;
	};
	const table = bindingTableClient({
		data, getMachine: () => machine, getCodes, isLocked: () => false, isBuiltIn: id => ["generic", "genericMill", "genericLathe"].includes(id),
		markDirty: () => { events.dirty++; }, openCodex: topic => events.codex.push(topic)
	});
	table.render();
	const change = (pane, operation, mode, value) => dom.get(`${pane}Pane`).listeners.change({
		target: { closest: () => ({ value, getAttribute: name => ({ "data-operation": operation, "data-mode": mode })[name] }) }
	});
	const click = (pane, attributes) => dom.get(`${pane}Pane`).listeners.click({
		preventDefault() {}, target: { getAttribute: name => attributes[name] ?? null, hasAttribute: name => name in attributes }
	});
	return { dom, table, codeProfiles, events, change, click, machine };
}

const millMachine = () => ({ id: "vf2", label: "VF-2", machineMode: "mill", gCodeDialectId: "fanucIso" });

test("the controls tab lists the machine's codes against the FANUC / ISO defaults", () => {
	const { dom } = setupTable(millMachine());
	const rows = dom.get("controlsBody").innerHTML;
	assert.match(rows, /Reference position return[\s\S]*?value="G28"/);
	assert.match(rows, /Coordinate system rotation on[\s\S]*?value="G68"/);
	assert.doesNotMatch(rows, /data-operation="cycle\./, "cycles live in their own tab");
	assert.match(dom.get("cyclesBody").innerHTML, /data-operation="cycle.mill.fanuc.drilling"[^>]*value="G81"/);
	assert.doesNotMatch(dom.get("cyclesBody").innerHTML, /cycle.lathe/, "a mill shows mill cycles only");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-source]").textContent, /built-in FANUC \/ ISO bindings/);
});

test("the first edit gives a machine its own bindings; taking a code moves it, with undo", () => {
	const { dom, codeProfiles, events, change, click, machine } = setupTable(millMachine());
	change("controls", "transform.rotationOn", "mill", "G92");
	assert.equal(machine.gCodeDialectId, "vf2-codes", "a built-in profile is never edited in place");
	const codes = codeProfiles[0];
	assert.equal(codes.bindings.mill["transform.rotationOn"].code, 92);
	assert.equal(codes.bindings.mill["coordinate.positionSet"], null, "G92 moved away from Coordinate system setting");
	const notice = dom.get("controlsPane").querySelector("[data-binding-notice]");
	assert.match(notice.textContent, /G92 moved from Coordinate system setting \(current position\) to Coordinate system rotation on/);
	assert.equal(notice.children[0].textContent, "Undo");
	assert.ok(events.dirty > 0);
	click("controls", { "data-undo": "1" });
	assert.equal(codes.bindings.mill["coordinate.positionSet"].code, 92);
	assert.equal(codes.bindings.mill["transform.rotationOn"].code, 68);
	assert.match(dom.get("controlsBody").innerHTML, /Coordinate system setting[\s\S]*?value="G92"/);
});

test("changed rows are marked and can be reset; a bad code is explained", () => {
	const { dom, codeProfiles, change, click } = setupTable(millMachine());
	change("cycles", "cycle.mill.fanuc.backBoring", "mill", "G77");
	assert.match(dom.get("cyclesBody").innerHTML, /<tr class="changed">[\s\S]*?Back boring[\s\S]*?data-reset="cycle.mill.fanuc.backBoring"/);
	click("cycles", { "data-reset": "cycle.mill.fanuc.backBoring", "data-mode": "mill" });
	assert.equal(codeProfiles[0].bindings.mill["cycle.mill.fanuc.backBoring"].code, 87);
	change("controls", "program.subprogramCall", "mill", "G98");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /Type a M code/);
	change("controls", "transform.rotationOn", "mill", "");
	assert.equal(codeProfiles[0].bindings.mill["transform.rotationOn"], null, "an empty cell means not on this machine");
	assert.match(dom.get("controlsBody").innerHTML, /placeholder="not on this machine"/);
});

test("search, mill/lathe tabs for an automatic machine, and Codex links", () => {
	const { dom, events, click, table } = setupTable({ id: "any", label: "Any", machineMode: "auto", gCodeDialectId: "fanucIso" });
	dom.get("controlsPane").querySelector("[data-binding-search]").listeners.input({ target: { value: "rotation" } });
	const rows = dom.get("controlsBody").innerHTML;
	assert.match(rows, /Coordinate system rotation on/);
	assert.doesNotMatch(rows, /Reference position return/);
	assert.equal(dom.get("cyclesPane").querySelector("[data-binding-modes]").hidden, false, "Automatic machines can switch tables");
	click("cycles", { "data-binding-mode": "lathe" });
	assert.match(dom.get("cyclesBody").innerHTML, /data-operation="cycle.lathe.fanuc.threadingTwoBlock"[^>]*value="G76"/);
	assert.match(dom.get("cyclesBody").innerHTML, /support-badge recognised">Recognised/);
	click("cycles", { "data-codex": "cycle.lathe.fanuc.threadingTwoBlock" });
	assert.deepEqual(events.codex, ["cycle.lathe.fanuc.threadingTwoBlock"]);
	assert.equal(typeof table.parseBinding, "function");
});

test("a name beside a code is the machine's, and leaves its codes alone", () => {
	const { dom, codeProfiles, events, machine, change, table } = setupTable(millMachine());
	const rename = (operation, value) => dom.get("controlsPane").listeners.change({ target: { value, getAttribute: name => name === "data-code-name" ? operation : null } });
	assert.match(dom.get("controlsBody").innerHTML, /data-code-name="spindle\.clockwise" maxlength="60" value="" placeholder="Spindle on, CW"/);
	rename("spindle.clockwise", "  Main spindle forward ");
	rename("motion.rapid", "A");
	rename("motion.rapid", " ");
	assert.deepEqual(machine.codeNames, { "spindle.clockwise": "Main spindle forward" });
	assert.equal(events.dirty, 3);
	assert.deepEqual([machine.gCodeDialectId, codeProfiles.length], ["fanucIso", 0], "a name isn't a changed code");
	table.render();
	assert.match(dom.get("controlsBody").innerHTML, /<tr class=""><td><div class="fn-name">Spindle on, CW<\/div>[\s\S]*?data-code-name="spindle\.clockwise"[^>]*value="Main spindle forward"/);
	dom.get("controlsPane").querySelector("[data-binding-search]").listeners.input({ target: { value: "forward" } });
	assert.match(dom.get("controlsBody").innerHTML, /Spindle on, CW/);
	assert.doesNotMatch(dom.get("controlsBody").innerHTML, /Spindle on, CCW/);
	change("controls", "spindle.clockwise", "mill", "M203");
	assert.equal(machine.codeNames["spindle.clockwise"], "Main spindle forward", "it stays with the function");
	const lathe = setupTable({ id: "nlx", label: "NLX", machineMode: "latheDiameter", gCodeDialectId: "fanucIso" });
	assert.match(lathe.dom.get("controlsBody").innerHTML, /Tool nose radius compensation left/);
});

test("Generic Machine's bindings are read-only", () => {
	const { dom } = setupTable({ id: "generic", label: "Generic Machine", machineMode: "auto", gCodeDialectId: "fanucIso" });
	assert.match(dom.get("controlsBody").innerHTML, /value="G28" placeholder="not on this machine" disabled/);
	assert.match(dom.get("controlsPane").querySelector("[data-binding-source]").textContent, /Add or choose your own machine/);
});

test("the G10 P map and write rule are edited under the coordinate-setting row", () => {
	const { dom, codeProfiles, events, machine } = setupTable(millMachine());
	const rows = dom.get("controlsBody").innerHTML;
	assert.match(rows, /value="G10 L2 P"[\s\S]*?<tr class="binding-detail">/, "the detail row follows the G10 row");
	assert.match(rows, /data-offset-field="targets" data-mode="mill" value="P1=G54, P2=G55, P3=G56, P4=G57, P5=G58, P6=G59"/);
	assert.match(rows, /<option value="modal" selected>Follow distance mode<\/option>/);
	const offsetChange = (field, value) => dom.get("controlsPane").listeners.change({
		target: { value, getAttribute: name => ({ "data-offset-field": field, "data-mode": "mill" })[name] ?? null }
	});
	offsetChange("targets", "P1=G54, P2=G59");
	assert.equal(machine.gCodeDialectId, "vf2-codes", "editing the map gives the machine its own copy");
	assert.deepEqual(codeProfiles[0].bindings.mill["coordinate.setting"].workOffsetWrite.targets, { 1: "G54", 2: "G59" });
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /P map changed/);
	offsetChange("rule", "absolute");
	assert.equal(codeProfiles[0].bindings.mill["coordinate.setting"].workOffsetWrite.rule, "absolute");
	offsetChange("targets", "P1=G54, P1=G55");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /distinct P values/);
	assert.deepEqual(codeProfiles[0].bindings.mill["coordinate.setting"].workOffsetWrite.targets, { 1: "G54", 2: "G59" }, "a bad map changes nothing");
	assert.ok(events.dirty >= 2);
});

test("the G10 tool offset write is edited under the coordinate-setting row and kept when the code changes", () => {
	const { dom, codeProfiles, change, machine } = setupTable({ id: "nlx", label: "NLX", machineMode: "latheDiameter", gCodeDialectId: "dmgMori" });
	const rows = () => dom.get("controlsBody").innerHTML;
	assert.match(rows(), /data-tool-field="l" data-mode="lathe" value="10"[\s\S]*?data-tool-field="wearL" data-mode="lathe" value="11"[\s\S]*?data-tool-field="radius" data-mode="lathe" value="R"[\s\S]*?data-tool-field="direction" data-mode="lathe" value="Q"/);
	const toolChange = (field, value) => dom.get("controlsPane").listeners.change({
		target: { value, getAttribute: name => ({ "data-tool-field": field, "data-mode": "lathe" })[name] ?? null }
	});
	const write = () => codeProfiles[0].bindings.lathe["coordinate.setting"].toolOffsetWrite;
	toolChange("wearL", "");
	assert.equal(machine.gCodeDialectId, "nlx-codes");
	assert.deepEqual(write(), { l: 10, radius: "R", direction: "Q" }, "emptying Wear L drops only the wear form");
	toolChange("wearL", "13");
	assert.equal(write().wearL, 13);
	toolChange("wearL", "10");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /wear L must differ/);
	toolChange("wearL", "");
	toolChange("l", "11");
	assert.deepEqual(write(), { l: 11, radius: "R", direction: "Q" });
	toolChange("direction", "R");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /different letters/);
	toolChange("l", "2");
	assert.match(dom.get("controlsPane").querySelector("[data-binding-notice]").textContent, /already writes work offsets/);
	assert.deepEqual(write(), { l: 11, radius: "R", direction: "Q" }, "a bad value changes nothing");
	change("controls", "coordinate.setting", "lathe", "G10 L3 P");
	assert.deepEqual(write(), { l: 11, radius: "R", direction: "Q" }, "changing the work offset L keeps it");
	assert.deepEqual(compileMachineCodes("dmgMori", { lathe: codeProfiles[0].bindings.lathe }, "NLX").profile.bindings.lathe["coordinate.setting"].toolOffsetWrite, { l: 11, radius: "R", direction: "Q" });
	toolChange("l", "");
	assert.equal(write(), undefined);
	assert.match(rows(), /data-tool-field="l" data-mode="lathe" value="" placeholder="not known"/);
	toolChange("radius", "R");
	assert.deepEqual(write(), { l: 10, radius: "R", direction: "Q" }, "a letter with no L starts at L10");
});

test("the maximum spindle speed clamp and coordinate system setting can have one code; another function takes it from both", () => {
	const { dom, codeProfiles, change } = setupTable({ id: "lathe", label: "Lathe", machineMode: "latheDiameter", gCodeDialectId: "fanucIso" });
	assert.match(dom.get("controlsBody").innerHTML, /Coordinate system setting[\s\S]*?value="G50"/);
	change("controls", "coordinate.positionSet", "lathe", "G92");
	change("controls", "spindle.rpmLimit", "lathe", "G92 S");
	const codes = codeProfiles[0].bindings.lathe;
	const both = table => [table["coordinate.positionSet"], table["spindle.rpmLimit"]].map(binding => binding && binding.code);
	assert.deepEqual(both(codes), [92, 92]);
	assert.deepEqual(both(compileMachineCodes("fanucIso", { lathe: codes }, "Lathe").profile.bindings.lathe), [92, 92]);
	change("controls", "motion.dwell", "lathe", "G92");
	assert.deepEqual(both(codes), [null, null]);
});
