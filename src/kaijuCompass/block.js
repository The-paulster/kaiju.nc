// Role: KAIJU blocks in a program: their opening comment, which holds the values they
// were written from, and whether the code still is what those values write.
const { maskCodeLine } = require("../MetaMotionEngine");

const MOST_TURNS = 400;
const MOST_HALVES = 400;
// Opening comment words, beside the two centre letters.
const KEYS = { D: "hole", R: "radius", T: "tool", A: "startAngle", TOP: "top", BOTTOM: "bottom", PITCH: "pitch", TURNS: "turns", RAMP: "ramp", STEP: "step", F: "feed" };
const FLAGS = { STRAIGHT: "arcIn", EXACT: "even", NOFLAT: "flat", CENTREFEED: "feedAtWall" };

// (KAIJU HELIX CCW X0. Y0. D30. T12. TOP0. BOTTOM-10. PITCH2. F500.)
function writeMark(state, axes) {
	const { shape, turn, fields } = state;
	const helix = shape === "helix";
	const spiral = shape === "spiral";
	const value = name => {
		const text = String(fields[name]).replace(/\s+/g, "");
		return /^[A-Za-z]/.test(text) ? `[${text}]` : text;
	};
	const words = [
		`${axes.u}${value("centreU")}`, `${axes.v}${value("centreV")}`,
		state.given === "radius" ? `R${value("radius")}` : `D${value("hole")}`, `T${value("tool")}`,
		Number(fields.startAngle) !== 0 && `A${value("startAngle")}`,
		helix && `TOP${value("top")}`, `BOTTOM${value("bottom")}`,
		helix && `${state.by.toUpperCase()}${value(state.by)}`, spiral && `STEP${value("step")}`,
		`F${value("feed")}`,
		shape !== "circle" && state.loop && `LOOP${state.loop.trim()}`,
		state.incremental && "INC",
		!spiral && !state.arcIn && "STRAIGHT", helix && !state.even && "EXACT", helix && !state.flat && "NOFLAT", !spiral && !state.feedAtWall && "CENTREFEED"
	];
	return `(KAIJU ${shape.toUpperCase()} ${turn > 0 ? "CCW" : "CW"} ${words.filter(Boolean).join(" ")})`;
}

// The state a block's opening comment describes. `complete` is false when it doesn't
// hold everything, as when it was shortened by hand.
function readMark(block, base) {
	const state = {
		fields: { ...base.fields, startAngle: "0.", top: "0.", centreU: "0.", centreV: "0." },
		given: "hole", by: "pitch", loop: "", incremental: false, arcIn: true, even: true, flat: true, feedAtWall: true
	};
	const found = new Set();
	const letters = [];
	for (const item of block.mark.toUpperCase().split(/\s+/).filter(Boolean)) {
		const [, key, value] = /^([A-Z]+)(.*)$/.exec(item) || [];
		if (!key) continue;
		if (key === "INC" && !value) state.incremental = true;
		else if (FLAGS[key] && !value) state[FLAGS[key]] = false;
		else if (key === "LOOP") state.loop = value;
		else if (/^[XYZ]$/.test(key) && letters.length < 2) {
			state.fields[letters.length ? "centreV" : "centreU"] = value;
			letters.push(key);
			found.add(letters.length > 1 ? "centreV" : "centreU");
		} else if (KEYS[key]) {
			state.fields[KEYS[key]] = value;
			found.add(KEYS[key]);
			if (key === "R") state.given = "radius";
			if (["PITCH", "TURNS", "RAMP"].includes(key)) state.by = KEYS[key];
		}
	}
	state.plane = { XY: "xy", ZX: "xz", YZ: "yz" }[letters.join("")] || "xy";
	const needed = ["centreU", "centreV", "tool", "bottom", "feed", state.given, ...(block.shape === "helix" ? ["top", state.by] : block.shape === "spiral" ? ["step"] : [])];
	state.complete = needed.every(name => found.has(name));
	return state;
}

// Whether two programs' lines say the same, however they are numbered and spaced.
function matches(expected, actual, options) {
	const normalise = lines => lines
		.map(line => maskCodeLine(line, options).toUpperCase().replace(/^\s*\/?\s*N\d+/, "").replace(/[\s;]/g, "").replace(/\d+\.?\d*|\.\d+/g, number => String(Number(number))))
		.filter(Boolean).join("\n");
	return normalise(expected) === normalise(actual);
}

module.exports = { MOST_TURNS, MOST_HALVES, writeMark, readMark, matches };
