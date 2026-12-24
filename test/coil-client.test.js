// Behavioral tests for KAIJU Coil's webview client script (src/kaijuCoil/client.js)
// driven with real models from session.js in a minimal DOM test double.
const test = require("node:test");
const assert = require("node:assert/strict");
const { configurationValues, makeDocument } = require("./helpers");
const { initializeMachineMode, getMotionOptions } = require("../src/MetaMachineMode");
const { readProgram } = require("../src/kaijuCoil/reader");
const { createSession } = require("../src/kaijuCoil/session");
const { runCoilPage } = require("../src/kaijuCoil/client");

function makeElement(tag, id = "") {
	const listeners = new Map();
	const attributes = new Map();
	const classes = new Set();
	const node = {
		tagName: tag.toUpperCase(),
		id,
		hidden: false,
		disabled: false,
		checked: false,
		value: "",
		textContent: "",
		title: "",
		placeholder: "",
		scrollTop: 0,
		type: "",
		tabIndex: 0,
		style: {},
		dataset: {},
		children: [],
		parentNode: null,
		_innerHTML: "",
		get innerHTML() { return this._innerHTML; },
		set innerHTML(val) { this._innerHTML = String(val); },
		get className() { return [...classes].join(" "); },
		set className(val) {
			classes.clear();
			for (const name of String(val || "").split(/\s+/).filter(Boolean)) classes.add(name);
		},
		classList: {
			toggle(name, force) {
				if (force === undefined) { if (classes.has(name)) classes.delete(name); else classes.add(name); }
				else if (force) classes.add(name);
				else classes.delete(name);
			},
			contains: name => classes.has(name)
		},
		get lastChild() { return this.children[this.children.length - 1]; },
		append(...items) {
			for (const item of items) {
				if (typeof item === "string") {
					this.children.push({ textContent: item, parentNode: this });
				} else if (item) {
					item.parentNode = this;
					this.children.push(item);
				}
			}
		},
		replaceChildren(...items) {
			this.children = [];
			this.append(...items);
		},
		setAttribute(name, value) { attributes.set(name, String(value)); },
		getAttribute(name) { return attributes.get(name); },
		addEventListener(type, fn) {
			if (!listeners.has(type)) listeners.set(type, []);
			listeners.get(type).push(fn);
		},
		dispatch(type, event = {}) {
			for (const fn of listeners.get(type) || []) fn({ preventDefault() {}, ...event });
		},
		contains(target) {
			if (target === this) return true;
			return this.children.some(child => child && typeof child.contains === "function" && child.contains(target));
		},
		querySelector(selector) {
			const match = selector.match(/^\[data-id="(.+)"\]$/);
			if (!match) return null;
			const walk = current => {
				if (current.dataset && current.dataset.id === match[1]) return current;
				for (const child of current.children || []) {
					if (child && typeof child === "object") {
						const found = walk(child);
						if (found) return found;
					}
				}
				return null;
			};
			return walk(this);
		},
		focus() { global.document.activeElement = this; },
		blur() { if (global.document.activeElement === this) global.document.activeElement = null; },
		select() {},
		setPointerCapture() {},
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 260 })
	};
	return node;
}

function mountCoilClient() {
	const ids = ["unavailable", "main", "bar", "shape", "turn", "plane", "mode", "draw", "svg", "fields", "options", "notes", "code", "facts", "play", "reset", "apply"];
	const byId = new Map(ids.map(id => [id, makeElement(id === "svg" ? "svg" : id === "plane" ? "select" : "div", id)]));
	byId.get("draw").clientWidth = 320;
	const posted = [];
	const windowListeners = new Map();
	const rafQueue = [];
	let rafId = 1;

	const saved = {
		window: global.window,
		document: global.document,
		acquireVsCodeApi: global.acquireVsCodeApi,
		getComputedStyle: global.getComputedStyle,
		ResizeObserver: global.ResizeObserver,
		requestAnimationFrame: global.requestAnimationFrame,
		cancelAnimationFrame: global.cancelAnimationFrame
	};

	const findById = id => {
		if (byId.has(id)) return byId.get(id);
		const walk = node => {
			if (node.id === id) return node;
			for (const child of node.children || []) {
				if (child && typeof child === "object") {
					const found = walk(child);
					if (found) return found;
				}
			}
			return null;
		};
		for (const root of byId.values()) {
			const found = walk(root);
			if (found) return found;
		}
		return null;
	};

	global.document = {
		activeElement: null,
		body: makeElement("body"),
		getElementById: findById,
		createElement: tag => makeElement(tag)
	};
	global.window = {
		addEventListener: (type, fn) => {
			if (!windowListeners.has(type)) windowListeners.set(type, []);
			windowListeners.get(type).push(fn);
		}
	};
	global.acquireVsCodeApi = () => ({ postMessage: msg => posted.push(msg) });
	global.getComputedStyle = () => ({ getPropertyValue: () => "#ffd500" });
	global.ResizeObserver = class ResizeObserver { constructor(cb) { this.cb = cb; } observe() {} };
	global.requestAnimationFrame = cb => { const id = rafId++; rafQueue.push({ id, cb }); return id; };
	global.cancelAnimationFrame = id => {
		const idx = rafQueue.findIndex(item => item.id === id);
		if (idx !== -1) rafQueue.splice(idx, 1);
	};

	runCoilPage();

	return {
		byId,
		findById,
		posted,
		rafQueue,
		deliver(model) {
			for (const fn of windowListeners.get("message") || []) {
				fn({ data: { type: "model", model } });
			}
		},
		teardown() {
			for (const [key, value] of Object.entries(saved)) {
				if (value === undefined) delete global[key];
				else global[key] = value;
			}
		}
	};
}

test("a box keeps what is typed in it while the arc's tangents change", () => {
	const client = mountCoilClient();
	try {
		initializeMachineMode({ workspaceState: { get: (_, fallback) => fallback, async update() {} } });
		configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
		const doc = makeDocument("G90 G17 G21 G94\nG0 X-30. Y0. Z5.\nG1 X0. F500.\nG2 X10. Y-10. I0. J-10.\nG1 Y-40.\nM30", { uri: "coil-typing.nc" });
		const session = createSession();
		session.follow(readProgram(doc, 3, getMotionOptions(doc)));
		client.deliver(session.view());
		const findPill = () => client.byId.get("fields").querySelector("[data-id=\"tangentIn\"]");
		const showsState = () => [findPill().getAttribute("aria-pressed"), findPill().classList.contains("is")];
		assert.deepEqual(showsState(), ["true", true]);
		const box = client.findById("f-startAngle");
		box.focus();
		box.dispatch("focus");
		for (const text of ["1", "12", "12.", "12.5"]) {
			box.value = text;
			client.posted.length = 0;
			box.dispatch("input");
			assert.deepEqual(client.posted, [{ type: "input", name: "startAngle", text }]);
			session.handle(client.posted[0]);
			client.deliver(session.view());
			assert.equal(client.findById("f-startAngle"), box, "the same box");
			assert.equal(box.value, text);
			assert.deepEqual(showsState(), ["false", false]);
			assert.match(findPill().title, /Click to make it tangent/);
		}
	} finally {
		configurationValues.clear();
		client.teardown();
	}
});

test("the arrow keys go by 1 mm or .05 inch", () => {
	const client = mountCoilClient();
	try {
		initializeMachineMode({ workspaceState: { get: (_, fallback) => fallback, async update() {} } });
		configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
		for (const [unit, expected] of [
			["G21", { centreU: "2.", hole: "31.", tool: "13.", bottom: "-9.", pitch: "2.1", startAngle: "1.", feed: "21." }],
			["G20", { centreU: "1.05", hole: "1.05", tool: "0.55", bottom: "-0.45", pitch: "0.105", startAngle: "1.", feed: "21." }]
		]) {
			const doc = makeDocument(`${unit} G90 G17 G94\nG0 X1. Y1. Z.1\nG1 Z0. F20.\n\nM30`, { uri: `coil-${unit}.nc` });
			const session = createSession();
			session.follow(readProgram(doc, 3, getMotionOptions(doc)));
			for (const [name, value] of Object.entries(expected)) {
				client.deliver(session.view());
				const box = client.findById("f-" + name);
				const before = box.value;
				box.dispatch("keydown", { key: "ArrowUp" });
				assert.equal(box.value, value, `${unit} ${name}`);
				box.dispatch("keydown", { key: "ArrowDown" });
				assert.equal(Number(box.value), Number(before));
				box.dispatch("keydown", { key: "ArrowUp", shiftKey: true });
				assert.ok(Math.abs(Number(box.value) - Number(before) - 10 * (Number(value) - Number(before))) < 1e-9, "ten times as far with Shift");
			}
		}
	} finally {
		configurationValues.clear();
		client.teardown();
	}
});

test("Coil client renders circle, arc, helix, spiral, and unavailable models and handles interactions", () => {
	const client = mountCoilClient();
	try {
		assert.deepEqual(client.posted.shift(), { type: "ready" });

		// 1. Unavailable state hides main UI and shows reason.
		client.deliver({ unavailable: "Open a G-code program to use Coil." });
		assert.equal(client.byId.get("main").hidden, true);
		assert.equal(client.byId.get("unavailable").hidden, false);

		// 2. Circle model from a real session renders SVG, fields, notes, and highlighted code.
		initializeMachineMode({ workspaceState: { get: (_, fallback) => fallback, async update() {} } });
		configurationValues.set("kaijuNC.chronoblade.machineMode", "mill");
		const doc = makeDocument("G90 G17 G21 G94\nG0 X0. Y0. Z5.\nG1 Z-2. F200.\nG1 X20. Y0.\nM30", { uri: "coil-client.nc" });
		const session = createSession();
		session.follow(readProgram(doc, 3, getMotionOptions(doc)));
		client.deliver(session.view());
		assert.equal(client.byId.get("main").hidden, false);
		assert.match(client.byId.get("svg").innerHTML, /<polyline|<circle/);
		assert.ok(client.byId.get("code").children.length > 0, "rendered code lines");

		// Field input throttling queues the latest edit while awaiting extension response,
		// and blur flushes pending input before posting blur.
		const diameterInput = client.findById("f-diameter") || client.findById("f-radius");
		assert.ok(diameterInput, "size field exists");
		const fieldName = diameterInput.dataset.id;
		diameterInput.dispatch("focus");
		diameterInput.value = "12.";
		diameterInput.dispatch("input");
		diameterInput.value = "15.";
		diameterInput.dispatch("input");
		diameterInput.dispatch("blur");
		assert.ok(client.posted.some(m => m.type === "input" && m.name === fieldName && m.text === "12."));
		assert.ok(client.posted.some(m => m.type === "input" && m.name === fieldName && m.text === "15."));
		assert.ok(client.posted.some(m => m.type === "blur" && m.name === fieldName));

		// ArrowUp / ArrowDown stepping updates numeric value and posts input.
		client.deliver(session.view());
		client.posted.length = 0;
		diameterInput.value = "10.";
		diameterInput.dispatch("keydown", { key: "ArrowUp", shiftKey: false });
		assert.equal(diameterInput.value, "11.");
		assert.equal(client.posted.at(-1).type, "input");

		// Pointer drag on SVG handle posts drag coordinates.
		client.deliver(session.view());
		client.posted.length = 0;
		const svg = client.byId.get("svg");
		svg.dispatch("pointerdown", { pointerId: 1, target: { closest: sel => sel === "[data-handle]" ? { dataset: { handle: "size" } } : null } });
		svg.dispatch("pointermove", { clientX: 200, clientY: 120, shiftKey: false });
		svg.dispatch("pointerup", {});
		assert.ok(client.posted.some(m => m.type === "drag" && m.handle === "size"));

		// 3. Arc model with line out renders group pills and arc drawing.
		session.handle({ type: "shape", value: "arc" });
		session.handle({ type: "line", value: true });
		client.deliver(session.view());
		assert.match(client.byId.get("svg").innerHTML, /<polyline|<path/);

		// 4. Helix model renders side profile + top view and plays tool animation to completion.
		session.handle({ type: "shape", value: "helix" });
		client.deliver(session.view());
		assert.match(client.byId.get("svg").innerHTML, /class='behind'/);

		client.byId.get("play").dispatch("click");
		assert.equal(client.byId.get("play").textContent, "■");
		assert.ok(client.rafQueue.length > 0);
		// Step animation mid-way and then past duration to finish cleanly.
		const mid = client.rafQueue.shift();
		mid.cb(performance.now() + 100);
		assert.match(client.byId.get("svg").innerHTML, /class='tool'/);
		const end = client.rafQueue.shift();
		end.cb(performance.now() + 20000);
		assert.equal(client.byId.get("play").textContent, "▶");

		// 5. Spiral model renders cleanly and escapes HTML characters in code lines.
		session.handle({ type: "shape", value: "spiral" });
		const spiralModel = session.view();
		spiralModel.lines = [{ text: "G01 X10. (<script>alert(1)</script>)", part: "cut" }];
		client.deliver(spiralModel);
		assert.doesNotMatch(client.byId.get("code").children[0].innerHTML, /<script>/);
		assert.match(client.byId.get("code").children[0].innerHTML, /&lt;script&gt;/);

		// Reset / Apply / Plane buttons post expected messages.
		client.posted.length = 0;
		client.byId.get("reset").dispatch("click");
		client.byId.get("apply").dispatch("click");
		client.byId.get("plane").dispatch("change");
		assert.deepEqual(client.posted.map(m => m.type), ["reset", "apply", "plane"]);
	} finally {
		configurationValues.clear();
		client.teardown();
	}
});
