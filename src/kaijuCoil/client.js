// Role: the script of the Coil page. It is put into the page as it is (see page.js),
// so it uses nothing from outside itself. It shows the model the extension sends and
// reports what the user does; it works nothing out about the code.
function runCoilPage() {
	const vscode = acquireVsCodeApi();
	const $ = id => document.getElementById(id);
	const DEGREES = Math.PI / 180;
	const ICONS = {
		circle: "<circle cx='9' cy='9' r='6.5'/>",
		arc: "<path d='M3 14A11 11 0 0 1 14 3'/>",
		helix: "<path d='M3 3.5c0 3.5 12 3 12 5M3 8.5c0 3.5 12 3 12 5M3 13.5c0 2 5 3 8 2'/>",
		spiral: "<path d='M9 9c0-2 3-2 3 .5C12 13 6 13 6 9c0-5 9-5 9 .5C15 15 9 16 5 14'/>"
	};
	let model;
	let built = "";
	let hot = "";
	let hotPart = "";
	let tool;
	let playing = 0;
	let view = {};
	let dragging;
	// One change at a time; while the extension answers, only the newest one waits.
	let waiting = false;
	let next;

	function post(message) { vscode.postMessage(message); }
	function send(message) {
		if (waiting) { next = message; return; }
		waiting = true;
		post(message);
	}
	function make(tag, className, text) {
		const node = document.createElement(tag);
		if (className) node.className = className;
		if (text !== undefined) node.textContent = text;
		return node;
	}
	function escapeText(text) { return String(text).replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[char]); }
	function plain(value) { return String(Math.round(value * 1e4) / 1e4); }
	function button(text, pressed, title, action) {
		const node = make("button", "", text);
		node.type = "button";
		if (pressed !== undefined) node.setAttribute("aria-pressed", String(pressed));
		if (title) { node.title = title; node.setAttribute("aria-label", title); }
		node.addEventListener("click", action);
		return node;
	}

	window.addEventListener("message", event => {
		if (!event.data || event.data.type !== "model") return;
		model = event.data.model;
		waiting = false;
		stop();
		render();
		if (next) { const message = next; next = undefined; send(message); }
	});

	function render() {
		const off = Boolean(model.unavailable);
		$("main").hidden = off;
		$("unavailable").hidden = !off;
		if (off) { $("unavailable").textContent = model.unavailable; built = ""; return; }
		renderBar();
		// A box that is typed in has to stay, so what a value can change is updated in place.
		const key = JSON.stringify([model.shape, model.fields.map(field => field.label), model.groups.map(({ join, ...group }) => [group, join && [join.name, join.label]])]);
		if (key !== built) { built = key; buildFields(); }
		for (const { join } of model.groups) if (join) updateJoin(join);
		for (const field of model.fields) updateField(field);
		renderOptions();
		$("notes").replaceChildren(...model.notes.map((note, index) => {
			const node = make("div", "note " + note.kind, note.text);
			if (note.button) node.append(button(note.button, undefined, "", () => post({ type: "fix", index })));
			return node;
		}));
		renderCode();
		$("facts").textContent = model.facts;
		$("apply").textContent = model.applyLabel;
		$("apply").title = model.applyTitle || "";
		$("apply").disabled = !model.canApply;
		$("reset").hidden = !model.touched;
		$("play").hidden = !model.moves.length;
		draw();
	}

	// Filling a box again must not lose the keyboard's place in it.
	function keepFocus(box, fill) {
		const id = box.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
		fill();
		const again = id && box.querySelector("[data-id=\"" + id + "\"]");
		if (again) again.focus();
	}

	function renderBar() {
		keepFocus($("bar"), () => {
			$("shape").replaceChildren(...["circle", "arc", "helix", "spiral"].map(shape => {
				const node = button("", model.shape === shape, shape[0].toUpperCase() + shape.slice(1), () => post({ type: "shape", value: shape }));
				node.innerHTML = "<svg viewBox='0 0 18 18' aria-hidden='true'>" + ICONS[shape] + "</svg>";
				node.disabled = shape === "arc" && !model.canUseArc;
				node.dataset.id = shape;
				return node;
			}));
			$("turn").replaceChildren(...[[-1, model.codes.cw, "Clockwise"], [1, model.codes.ccw, "Counterclockwise"]].map(([turn, code, title]) => {
				const node = button(code, model.turn === turn, title, () => post({ type: "turn", value: turn }));
				node.dataset.id = "turn" + turn;
				return node;
			}));
			$("mode").replaceChildren(...[[false, "Abs", "Absolute"], [true, "Inc", "Incremental"]].map(([value, text, title]) => {
				const node = button(text, model.incremental === value, title, () => post({ type: "incremental", value }));
				node.dataset.id = text;
				return node;
			}));
			const plane = $("plane");
			plane.replaceChildren(...model.planes.map(([name, text]) => {
				const option = make("option", "", text);
				option.value = name;
				return option;
			}));
			plane.value = model.plane;
			plane.disabled = model.planeFixed;
		});
	}

	function buildFields() {
		keepFocus($("fields"), () => {
			const nodes = [];
			const [first, second] = model.groups;
			for (const field of model.fields) {
				if (first && field.name === "startAngle") nodes.push(makeGroup(first));
				if (second && field.name === "outAngle") nodes.push(makeGroup(second));
				nodes.push(makeField(field));
			}
			if (second && second.canAdd) nodes.push(makeGroup(second));
			$("fields").replaceChildren(...nodes);
		});
	}

	function makeGroup(group) {
		const node = make("div", "group");
		const side = make("span", "side");
		node.append(make("span", "", group.label), side);
		const pill = (text, id, title, action) => {
			const item = button(text, undefined, "", action);
			item.className = "pill";
			item.dataset.id = id;
			item.title = title;
			side.append(item);
		};
		if (group.join) {
			const { label, name } = group.join;
			pill(label, name, "", () => post({ type: "join", name }));
		}
		if (group.canAdd) pill(group.addLabel, "line", group.addLabel, () => post({ type: "line", value: true }));
		if (group.canRemove) {
			const remove = button("×", undefined, "No line out", () => post({ type: "line", value: false }));
			remove.className = "remove";
			side.append(remove);
		}
		return node;
	}

	function updateJoin({ name, on, is }) {
		const pill = $("fields").querySelector("[data-id=\"" + name + "\"]");
		pill.setAttribute("aria-pressed", String(on));
		pill.title = on ? "Held tangent. Click to let go of it." : is ? "Tangent now. Click to keep it so." : "Click to make it tangent.";
		pill.classList.toggle("is", is);
	}

	function makeField(field) {
		const node = make("div", "field");
		node.id = "d-" + field.name;
		const name = make("button", "", field.label);
		name.type = "button";
		name.tabIndex = -1;
		const input = make("input");
		input.id = "f-" + field.name;
		input.dataset.id = field.name;
		input.autocomplete = "off";
		input.spellcheck = false;
		input.setAttribute("aria-label", field.label);
		if (field.name === "loop") input.placeholder = "no macro";
		node.append(name, input, make("em"));
		name.addEventListener("click", () => { if (model.shape === "arc") post({ type: "name", name: field.name }); else input.focus(); });
		input.addEventListener("focus", () => { hot = field.name; input.select(); post({ type: "focus", name: field.name }); draw(); });
		input.addEventListener("input", () => send({ type: "input", name: field.name, text: input.value }));
		input.addEventListener("blur", () => {
			hot = "";
			// Nothing typed may be overtaken by the end of typing.
			if (next && next.type === "input") { post(next); next = undefined; }
			post({ type: "blur", name: field.name });
		});
		input.addEventListener("keydown", event => {
			if (event.key === "Enter") { input.blur(); return; }
			if (event.key !== "ArrowUp" && event.key !== "ArrowDown" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(input.value.trim())) return;
			event.preventDefault();
			// A feed is hundreds per minute, or hundredths per revolution.
			const size = Math.abs(Number(input.value));
			const feedStep = size > 0 ? Math.min(10, 10 ** (Math.floor(Math.log10(size)) - 1)) : 1;
			// As far as a drag moves them: 1 mm or .05 inch, and a tenth of it per turn.
			const length = model.inch && !/angle|sweep|ramp/i.test(field.name) ? 0.05 : 1;
			const by = field.name === "turns" ? 1 : (field.name === "feed" ? feedStep : /^(pitch|ramp|step)$/.test(field.name) ? length / 10 : length) * (event.shiftKey ? 10 : 1);
			const round = field.name === "feed" ? 1e6 : 1e4;
			const value = Math.round((Number(input.value) + (event.key === "ArrowUp" ? by : -by)) * round) / round;
			input.value = field.name === "turns" ? String(Math.max(1, value)) : String(value) + (Number.isInteger(value) ? "." : "");
			send({ type: "input", name: field.name, text: input.value });
		});
		node.addEventListener("mouseenter", () => { hot = field.name; draw(); });
		node.addEventListener("mouseleave", () => { if (document.activeElement !== input) { hot = ""; draw(); } });
		return node;
	}

	function updateField(field) {
		const node = $("d-" + field.name);
		const input = $("f-" + field.name);
		const typing = document.activeElement === input;
		if (!typing) input.value = field.text;
		node.className = "field" + (field.auto ? " auto" : "") + (field.bad ? " bad" : "");
		node.lastChild.textContent = field.value ? "=" + field.value : "";
		node.title = model.shape !== "arc" ? field.auto ? "Worked out" : "" : field.auto ? "Worked out. Click the name to hold it." : "Given. Click the name to let go of it.";
	}

	function renderOptions() {
		keepFocus($("options"), () => {
			$("options").replaceChildren(...model.options.map(([name, text, on]) => {
				const label = make("label");
				const box = make("input");
				box.type = "checkbox";
				box.checked = on;
				box.dataset.id = name;
				box.addEventListener("change", () => post({ type: "option", name, value: box.checked }));
				label.append(box, text);
				return label;
			}));
		});
	}

	// ---- The code

	function colour(text) {
		return escapeText(text).replace(/(\([^)]*\))|(#\w+)|\b(G0?0)(?![\d.])|\b(G0?[123])(?![\d.])|\b(WHILE|DO\d|END\d|FUP|ABS|COS|SIN|TAN|LT)(?![A-Z])/g,
			(match, comment, macro, rapid, feed) => "<span class='" + (comment ? "c" : macro ? "m" : rapid ? "g0" : feed ? "g1" : "k") + "'>" + match + "</span>");
	}
	function renderCode() {
		const box = $("code");
		const top = box.scrollTop;
		box.replaceChildren(...model.lines.map(line => {
			const node = make("div", "line");
			node.innerHTML = colour(line.text);
			node.dataset.part = line.part;
			if (line.part) {
				node.addEventListener("mouseenter", () => { hotPart = line.part; draw(); mark(); });
				node.addEventListener("mouseleave", () => { hotPart = ""; draw(); mark(); });
			}
			return node;
		}));
		box.hidden = !model.lines.length;
		box.scrollTop = top;
	}
	function mark() { for (const node of $("code").children) node.classList.toggle("hot", Boolean(hotPart) && node.dataset.part === hotPart); }

	// ---- The drawing: the path is always the engine's. X and Y put a point on the page.

	let X;
	let Y;
	function css(name) { return getComputedStyle(document.body).getPropertyValue(name).trim(); }
	function path(points, stroke, width, extra) {
		return "<polyline points='" + points.map(p => X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join(" ") + "' fill='none' stroke='" + stroke + "' stroke-width='" + width + "' stroke-linejoin='round' stroke-linecap='round' " + (extra || "") + "/>";
	}
	function label(x, y, text, anchor) { return "<text x='" + x + "' y='" + y + "' text-anchor='" + (anchor || "start") + "' class='label'>" + escapeText(text) + "</text>"; }
	function handle(id, x, y, className) { return "<g class='handle " + (className || "") + "' data-handle='" + id + "'><circle cx='" + x + "' cy='" + y + "' r='13' fill='transparent'/><circle class='dot' cx='" + x + "' cy='" + y + "' r='4.5'/></g>"; }
	function circle(className, x, y, radius, extra) { return "<circle class='" + className + "' cx='" + x + "' cy='" + y + "' r='" + radius + "' " + (extra || "") + "/>"; }
	function arrow(points, fill) {
		const middle = Math.max(1, Math.floor(points.length / 2));
		const [p, q] = [points[middle - 1], points[middle]];
		if (!q) return "";
		return "<path d='M-4 -4L4 0L-4 4z' fill='" + fill + "' transform='translate(" + X(q[0]) + " " + Y(q[1]) + ") rotate(" + Math.atan2(Y(q[1]) - Y(p[1]), X(q[0]) - X(p[0])) / DEGREES + ")'/>";
	}
	function cross(x, y, className) { return "<path class='" + className + "' d='M" + (x - 5) + " " + y + "h10M" + x + " " + (y - 5) + "v10'/>"; }

	function draw() {
		if (!model || model.unavailable) return;
		const box = $("draw");
		box.hidden = !model.drawing;
		const width = box.clientWidth;
		if (!model.drawing || !width) return;
		const isArc = model.shape === "arc";
		const ratio = isArc ? 0.62 : model.shape === "helix" ? 0.5 : 0.56;
		const height = Math.round(Math.min(420, Math.max(isArc ? 190 : 160, width * ratio)));
		box.style.height = height + "px";
		const out = ["<defs><pattern id='hatch' width='6' height='6' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0V6' class='hatch'/></pattern><radialGradient id='tool' cx='.35' cy='.3' r='.9'><stop offset='0' stop-color='#e8edf2' stop-opacity='.5'/><stop offset='1' stop-color='#8fa1b3' stop-opacity='.22'/></radialGradient></defs>"];
		if (isArc) drawArc(out, width, height);
		else drawTurns(out, width, height);
		const svg = $("svg");
		svg.setAttribute("viewBox", "0 0 " + width + " " + height);
		svg.innerHTML = out.join("");
	}

	function pointOn(shape, part) {
		const angle = shape.startAngle - shape.turn * Math.PI / 2 + shape.turn * shape.sweep * part;
		return [shape.centre[0] + shape.radius * Math.cos(angle), shape.centre[1] + shape.radius * Math.sin(angle)];
	}

	function drawArc(out, width, height) {
		const shape = model.drawing;
		const cut = css("--cut");
		const points = [shape.start, shape.end, shape.centre];
		for (let index = 0; index <= 12; index++) points.push(pointOn(shape, index / 12));
		const span = axis => Math.max(...points.map(p => p[axis])) - Math.min(...points.map(p => p[axis]));
		// The lines before and after are shown only as far as they need be.
		const size = Math.max(1e-3, span(0), span(1));
		const along = (from, angle, length) => [from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length];
		if (shape.hasLine) points.push(along(shape.end, shape.outAngle, Math.min(shape.outLength, size * 1.1)));
		const far = shape.lineIn === undefined ? undefined : along(shape.start, shape.lineIn, -size * 0.7);
		if (far) points.push(far);
		for (const other of shape.others) points.push(other.end, pointOn(other, 0.5));
		if (!dragging || !view.k) {
			const ends = [0, 1].map(axis => [Math.min(...points.map(p => p[axis])), Math.max(...points.map(p => p[axis]))]);
			const k = Math.min((width - 64) / Math.max(ends[0][1] - ends[0][0], 1e-3), (height - 46) / Math.max(ends[1][1] - ends[1][0], 1e-3));
			view = { k, left: width / 2 - k * (ends[0][0] + ends[0][1]) / 2, top: height / 2 + k * (ends[1][0] + ends[1][1]) / 2 };
		}
		const { k, left, top } = view;
		X = u => left + k * u;
		Y = v => top - k * v;
		view.u = x => (x - left) / k;
		view.v = y => (top - y) / k;
		const glow = { startAngle: "s", endAngle: "e", endU: "e", endV: "e", centreU: "c", centreV: "c", radius: "r", sweep: "r", outAngle: "o", outLength: "o", outU: "o", outV: "o" }[hot] || "";
		const [cx, cy] = [X(shape.centre[0]), Y(shape.centre[1])];
		const [sx, sy] = [X(shape.start[0]), Y(shape.start[1])];
		const [ex, ey] = [X(shape.end[0]), Y(shape.end[1])];
		if (far) out.push("<path class='before' d='M" + X(far[0]) + " " + Y(far[1]) + "L" + sx + " " + sy + "'/>");
		out.push("<path class='spoke" + (glow === "c" || glow === "r" ? " glow" : "") + "' d='M" + sx + " " + sy + "L" + cx + " " + cy + "L" + ex + " " + ey + "'/>", cross(cx, cy, "cross" + (glow === "c" ? " glow" : "")));
		shape.others.forEach((other, index) => {
			const line = [];
			for (let step = 0; step <= 48; step++) line.push(pointOn(other, step / 48));
			if (shape.hasLine) line.push(other.out);
			out.push("<g class='other' data-alternative='" + index + "'>" + path(line, "transparent", 14) + path(line, css("--other"), 1.6, "stroke-dasharray='2 5'") + "</g>");
		});
		for (const move of model.moves) {
			const isCurve = move.part === "arc";
			if (!isCurve && move.part !== "line") continue;
			const bold = hotPart === move.part || (isCurve ? glow === "e" : glow === "o");
			out.push(path(move.points, isCurve ? cut : css("--cut-dim"), (isCurve ? 2.6 : 1.8) + (bold ? 1.4 : 0)));
			if (isCurve) out.push(arrow(move.points, cut));
		}
		const middle = pointOn(shape, 0.5);
		if (shape.hasLine) {
			const length = Math.min(26, k * shape.outLength * 0.6);
			const up = shape.outDegrees > 0;
			out.push("<path class='spoke' d='M" + ex + " " + ey + "h" + (length + 8) + "'/><path class='angle" + (glow === "o" ? " glow" : "") + "' d='M" + (ex + length) + " " + ey + "A" + length + " " + length + " 0 0 " + (up ? 0 : 1) + " " + (ex + length * Math.cos(shape.outAngle)) + " " + (ey - length * Math.sin(shape.outAngle)) + "'/>");
			out.push(label(ex + length + 6, ey + (up ? 15 : -6), plain(Math.round(shape.outDegrees * 100) / 100) + "°"));
		}
		out.push(label((cx + X(middle[0])) / 2 + 4, (cy + Y(middle[1])) / 2 + 3, "R" + plain(Math.round(shape.radius * 1e3) / 1e3)));
		out.push(label(6, height - 6, model.axes.u + " →"), label(6, height - 21, model.axes.v + " ↑"));
		if (shape.tangentIn) out.push(circle("tangent", sx, sy, 8));
		if (shape.tangentOut) out.push(circle("tangent", ex, ey, 8));
		out.push(circle("start", sx, sy, 3.4), handle("mid", X(middle[0]), Y(middle[1])), handle("end", ex, ey, "plain"));
		const [ox, oy] = [X(shape.out[0]), Y(shape.out[1])];
		if (shape.hasLine && ox > 4 && ox < width - 4 && oy > 4 && oy < height - 4) out.push(handle("out", ox, oy, "plain"));
		if (tool) out.push(circle("tool", X(tool[0]), Y(tool[1]), 9));
	}

	function drawTurns(out, width, height) {
		const sizes = model.drawing;
		const helix = model.shape === "helix";
		const [cu, cv] = sizes.centre.map(value => Number.isFinite(value) ? value : 0);
		const hole = sizes.hole > 0 ? sizes.hole : 20;
		const cut = css("--cut");
		const shown = helix ? width * 0.5 : width;
		const k = dragging && view.k ? view.k : Math.min((shown - 26) / (hole * 1.14), (height - 16) / (hole * 1.14));
		view = { k, down: view.down, w: view.w };
		const [x0, y0] = [helix ? width * 0.26 : width / 2, height / 2];
		X = u => x0 + k * (u - cu);
		Y = v => y0 - k * (v - cv);
		view.u = x => (x - x0) / k + cu;
		view.v = y => (y0 - y) / k + cv;
		const [holeRadius, toolRadius] = [k * hole / 2, k * Math.max(0, sizes.tool || 0) / 2];
		const side = holeRadius * 1.13;
		const half = "a" + holeRadius + " " + holeRadius + " 0 1 0 ";
		const ring = "M" + (x0 - side) + " " + (y0 - side) + "h" + 2 * side + "v" + 2 * side + "h" + -2 * side + "zM" + (x0 - holeRadius) + " " + y0 + half + 2 * holeRadius + " 0" + half + -2 * holeRadius + " 0";
		out.push("<path class='stock' fill-rule='evenodd' d='" + ring + "'/><path class='hatched' fill-rule='evenodd' d='" + ring + "'/>", circle("wall" + (hot === "hole" ? " glow" : ""), x0, y0, holeRadius));
		const core = hole / 2 - sizes.tool;
		if (sizes.radius > 0) {
			if (model.shape !== "spiral") {
				out.push(circle("swath", x0, y0, k * sizes.radius, "stroke-width='" + 2 * toolRadius + "'"));
				if (core > 0) out.push(circle("core", x0, y0, k * core));
			}
			for (const move of model.moves) {
				if (!move.code || !move.part || move.part === "plunge") continue;
				const isSide = move.part === "entry" || move.part === "exit";
				out.push(path(move.points, isSide ? css("--cut-dim") : cut, (isSide ? 1.4 : 2) + (hotPart === move.part ? 1.6 : 0), hotPart && hotPart !== move.part ? "opacity='.3'" : ""));
			}
			const turn = model.moves.find(move => move.part === "flat" || move.part === "turns");
			if (turn) out.push(arrow(turn.points, cut));
			const angle = (Number.isFinite(sizes.startAngle) ? sizes.startAngle : 0) * DEGREES;
			const at = tool || [cu + sizes.radius * Math.cos(angle), cv + sizes.radius * Math.sin(angle)];
			out.push(circle("tool" + (hot === "tool" ? " glow" : ""), X(at[0]), Y(at[1]), toolRadius));
		}
		out.push(cross(x0, y0, "cross" + (/^centre/.test(hot) ? " glow" : "")), handle("hole", x0 + holeRadius * 0.64, y0 + holeRadius * 0.768), label(6, height - 6, model.axes.u + " →"), label(6, height - 21, model.axes.v + " ↑"));
		if (helix && sizes.depth < 0 && sizes.turns > 0) drawSection(out, width, height, sizes, hole, core, cu, cv);
	}

	// The helix from the front: the cut in the stock, the path, the depth per turn.
	function drawSection(out, width, height, sizes, hole, core, cu, cv) {
		const middle = width * 0.755;
		const depth = -sizes.depth;
		const top = 26;
		const down = dragging && view.down ? view.down : (height - 60) / depth;
		const k = Math.min(view.k, (width * 0.46 - 18) / (hole * 1.14));
		const across = u => middle + k * (u - cu);
		const below = w => top + (sizes.topShown - w) * down;
		const bottom = top + depth * down;
		const inner = k * hole / 2;
		const edge = inner * 1.13;
		view.down = down;
		view.w = y => (y - top) / down;
		const profile = "M" + (middle - edge) + " " + top + "H" + (middle - inner) + "V" + bottom + "H" + (middle + inner) + "V" + top + "H" + (middle + edge);
		const section = profile + "V" + (bottom + 18) + "H" + (middle - edge) + "z";
		out.push("<path class='stock' d='" + section + "'/><path class='hatched' d='" + section + "'/><path class='edge' d='" + profile + "'/>");
		if (core > 0) out.push("<rect class='core' x='" + (middle - k * core) + "' y='" + top + "' width='" + 2 * k * core + "' height='" + (bottom - top) + "'/>");
		const points = model.moves.filter(move => move.code > 1).flatMap(move => move.points);
		const part = front => {
			let line = "";
			let pen = false;
			for (const p of points) {
				if ((p[1] <= cv + 1e-6) !== front) { pen = false; continue; }
				line += (pen ? "L" : "M") + across(p[0]).toFixed(1) + " " + below(p[2]).toFixed(1);
				pen = true;
			}
			return line;
		};
		out.push("<path class='behind' d='" + part(false) + "'/><path class='front' d='" + part(true) + "'/>");
		if (tool) {
			const radius = k * sizes.tool / 2;
			const at = below(tool[2]);
			out.push("<rect class='tool' x='" + (across(tool[0]) - radius) + "' y='" + Math.min(top - 18, at) + "' width='" + 2 * radius + "' height='" + Math.max(0, at - top + 18) + "'/>");
		}
		const last = Math.abs(sizes.last - sizes.each) > 1e-6 ? " (last " + plain(sizes.last) + ")" : "";
		out.push(handle("bottom", middle, bottom), handle("pitch", middle - k * sizes.radius, Math.min(bottom, top + sizes.pitch * down)), label(middle, bottom + 17, plain(sizes.depth), "middle"), label(middle, top - 9, sizes.turns + " × " + plain(sizes.each) + last, "middle"));
	}

	// ---- Dragging

	const svg = $("svg");
	svg.addEventListener("pointerdown", event => {
		const other = event.target.closest("[data-alternative]");
		if (other) { post({ type: "alternative", index: Number(other.dataset.alternative) }); return; }
		const grip = event.target.closest("[data-handle]");
		if (!grip) return;
		event.preventDefault();
		if (document.activeElement) document.activeElement.blur();
		dragging = grip.dataset.handle;
		svg.setPointerCapture(event.pointerId);
	});
	svg.addEventListener("pointermove", event => {
		if (!dragging) return;
		const box = svg.getBoundingClientRect();
		const [x, y] = [event.clientX - box.left, event.clientY - box.top];
		send({ type: "drag", handle: dragging, u: view.u(x), v: view.v(y), w: view.w ? view.w(y) : 0, fine: event.shiftKey });
	});
	for (const name of ["pointerup", "pointercancel"]) {
		svg.addEventListener(name, () => {
			if (!dragging) return;
			dragging = undefined;
			draw();
		});
	}

	// ---- Following the tool

	function stop() {
		cancelAnimationFrame(playing);
		if (tool) hotPart = "";
		tool = undefined;
		$("play").textContent = "▶";
		$("play").setAttribute("aria-label", "Follow the tool");
	}
	function play() {
		if (tool) { stop(); draw(); mark(); return; }
		const points = model.moves.filter(move => move.code > 0 && move.part && move.part !== "plunge").flatMap(move => move.points.map(point => ({ point, part: move.part })));
		if (points.length < 2) return;
		const lengths = [0];
		for (let index = 1; index < points.length; index++) lengths.push(lengths[index - 1] + Math.hypot(...points[index].point.map((value, axis) => value - points[index - 1].point[axis])));
		const total = lengths[lengths.length - 1];
		const duration = Math.min(9000, 1800 + model.moves.length * 250);
		const began = performance.now();
		let index = 0;
		$("play").textContent = "■";
		$("play").setAttribute("aria-label", "Stop");
		const step = now => {
			const distance = Math.min(1, Math.max(0, now - began) / duration) * total;
			while (index < points.length - 2 && lengths[index + 1] < distance) index++;
			const share = (distance - lengths[index]) / (lengths[index + 1] - lengths[index] || 1);
			tool = points[index].point.map((value, axis) => value + (points[index + 1].point[axis] - value) * share);
			hotPart = points[index + 1].part;
			draw();
			mark();
			if (distance < total) playing = requestAnimationFrame(step);
			else { stop(); draw(); mark(); }
		};
		playing = requestAnimationFrame(step);
	}

	$("plane").addEventListener("change", () => post({ type: "plane", value: $("plane").value }));
	$("play").addEventListener("click", play);
	$("reset").addEventListener("click", () => post({ type: "reset" }));
	$("apply").addEventListener("click", () => post({ type: "apply" }));
	new ResizeObserver(() => draw()).observe($("main"));
	post({ type: "ready" });
}

module.exports = { runCoilPage };
