const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers");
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
		data, getMachine: () => machine, getCodes, isLocked: () => false,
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
	assert.match(rows, /Reference return[\s\S]*?value="G28"/);
	assert.match(rows, /Coordinate rotation on[\s\S]*?value="G68"/);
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
	assert.equal(codes.bindings.mill["coordinate.positionSet"], null, "G92 moved away from Position set");
	const notice = dom.get("controlsPane").querySelector("[data-binding-notice]");
	assert.match(notice.textContent, /G92 moved from Position set \(coordinate system setting\) to Coordinate rotation on/);
	assert.equal(notice.children[0].textContent, "Undo");
	assert.ok(events.dirty > 0);
	click("controls", { "data-undo": "1" });
	assert.equal(codes.bindings.mill["coordinate.positionSet"].code, 92);
	assert.equal(codes.bindings.mill["transform.rotationOn"].code, 68);
	assert.match(dom.get("controlsBody").innerHTML, /Position set[\s\S]*?value="G92"/);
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
	assert.match(rows, /Coordinate rotation on/);
	assert.doesNotMatch(rows, /Reference return/);
	assert.equal(dom.get("cyclesPane").querySelector("[data-binding-modes]").hidden, false, "Automatic machines can switch tables");
	click("cycles", { "data-binding-mode": "lathe" });
	assert.match(dom.get("cyclesBody").innerHTML, /data-operation="cycle.lathe.fanuc.threadingTwoBlock"[^>]*value="G76"/);
	assert.match(dom.get("cyclesBody").innerHTML, /support-badge recognised">Recognised/);
	click("cycles", { "data-codex": "cycle.lathe.fanuc.threadingTwoBlock" });
	assert.deepEqual(events.codex, ["cycle.lathe.fanuc.threadingTwoBlock"]);
	assert.equal(typeof table.parseBinding, "function");
});

test("Generic Machine's bindings are read-only", () => {
	const { dom } = setupTable({ id: "generic", label: "Generic Machine", machineMode: "auto", gCodeDialectId: "fanucIso" });
	assert.match(dom.get("controlsBody").innerHTML, /value="G28" placeholder="not on this machine" disabled/);
	assert.match(dom.get("controlsPane").querySelector("[data-binding-source]").textContent, /Add or choose your own machine/);
});
