// Role: provide KAIJU Sense hovers for motion words resolved by the active
// G-code profile. Keep status bar rendering in statusBar.js and macro hovers
// in macro.js.
const vscode = require("vscode");
const { localizeMetaText } = require("../MetaText");
const {
	advancePathWalk,
	estimateMotionAtLine,
	formatCompactModalNumber,
	formatNumber,
	formatTime,
	getMotionCodeForGCode,
	maskCodeLine,
	readCodeWords
} = require("../MetaMotionEngine");
const { FIXED_CODES, G_CODE_OPERATION_DEFINITIONS, getOperationLabel } = require("../MetaGCodeDialect");
const { createHoverCard, escapeHtml, getHoverStyle } = require("./hoverCard");
const { getCodeName, getSenseOptions } = require("./options");
const { getOccurrencePlace, getSenseExecution, readAfterWalk } = require("./occurrence");

const WALK_SLICE_MS = 12;

function registerKaijuSenseHover(context) {
	context.subscriptions.push(
		vscode.languages.registerHoverProvider({ language: "gcode", scheme: "*" }, {
			provideHover(document, position, token) {
				return provideKaijuSenseHover(document, position, token);
			}
		})
	);
}

function provideKaijuSenseHover(document, position, token) {
	if (document.languageId !== "gcode") {
		return undefined;
	}

	const options = getSenseOptions(document);

	if (!options.enabled) {
		return undefined;
	}
	const hovered = getCodeAtPosition(document, position, options);

	if (!hovered) {
		return undefined;
	}
	const motionCode = hovered.word.letter === "G" ? getMotionCodeForGCode(hovered.word.value, options) : undefined;

	if (!Number.isFinite(motionCode)) {
		return makeDefinitionHover(hovered, options);
	}
	const hoveredMotion = { code: motionCode, text: `G${hovered.word.raw}` };

	const reading = getSenseExecution(document, position.line);
	const { execution } = reading;
	const advance = () => advancePathWalk(document, options, "motion", execution, WALK_SLICE_MS);
	// A motion code in a block without a move is only defined.
	const render = () => makeHover(document, position, hoveredMotion, options, reading) || makeDefinitionHover(hovered, options);

	return readAfterWalk(document, token, advance, render);
}

function makeHover(document, position, hoveredMotion, options, { execution, occurrence, count, note }) {
	let estimate = estimateMotionAtLine(document, position.line, hoveredMotion, options, execution);

	if (!estimate && execution) {
		// Such as an inline IF whose move this occurrence skips.
		estimate = estimateMotionAtLine(document, position.line, hoveredMotion, options);
		note = vscode.l10n.t("Move not made; read top to bottom");
	}

	if (!estimate) {
		return undefined;
	}

	const place = getOccurrencePlace(document, position.line, position.character);
	return new vscode.Hover(renderKaijuSenseHover(estimate, options, { stepper: { place, occurrence, count }, note }));
}

// The G or M word at a position, as the engine reads the block, so compact code
// such as N10G90G1X5. is found too.
function getCodeAtPosition(document, position, options) {
	const { character } = position;
	const codes = readCodeWords(maskCodeLine(document.lineAt(position.line).text, options), options)
		.filter(({ word }) => character >= word.start && character <= word.end);
	// Between two words written together, the one that starts there.
	return codes.find(({ word }) => character < word.end) || codes[0];
}

// What a code means on this machine, and its Codex page.
function makeDefinitionHover({ word, operations, machineCommand, commandName }, options) {
	const code = `${word.letter}${word.value}`;
	const fixed = operations.length ? undefined : code === "M97" && options.m97LocalCall ? LOCAL_CALL : FIXED_CODES[code];
	const meaning = machineCommand ? commandName || getCodeName({ code }, options) || vscode.l10n.t("Machine command")
		: operations.map(operation => getCodeName({ operation, code }, options) || localizeMetaText(getOperationLabel(operation, options), vscode.l10n.bundle)).join(", ")
			|| getCodeName({ code }, options) || fixed && localizeMetaText(fixed.label, vscode.l10n.bundle);
	if (!meaning) return undefined;

	const card = createHoverCard(getHoverStyle(options.syntaxColoredHoverValues));
	card.header(card.badge(`${word.letter}${word.raw}`, word.letter === "M" ? "mcode" : "gcode"), { title: meaning });
	const definition = operations.map(operation => G_CODE_OPERATION_DEFINITIONS[operation]).concat(fixed || []).find(({ codexTopic }) => codexTopic);
	if (definition) card.line(card.codexLink(`${card.icon("book")}&nbsp;Codex`, definition.codexTopic));
	return new vscode.Hover(card.markdown());
}

const MOTION_TITLES = { 0: vscode.l10n.t("Rapid move"), 1: vscode.l10n.t("Linear feed"), 2: vscode.l10n.t("Arc"), 3: vscode.l10n.t("Arc") };
const FEED_UNITS = { perMinute: vscode.l10n.t("per min"), perRev: vscode.l10n.t("per rev"), inverseTime: vscode.l10n.t("inverse time") };
// Where the machine says M97 P calls an N number (Haas).
const LOCAL_CALL = { label: vscode.l10n.t("Local subprogram call"), codexTopic: "subprograms" };
const DIRECTION_NAMES = { CW: vscode.l10n.t("clockwise"), CCW: vscode.l10n.t("counter-clockwise") };

function renderKaijuSenseHover(estimate, options, { stepper, note }) {
	const geometry = estimate.geometry || {};
	const humanFormat = options.humanFormat;
	const card = createHoverCard(getHoverStyle(options.syntaxColoredHoverValues));
	const word = estimate.motionWord || `G${estimate.motionCode}`;

	card.header(card.badge(word, estimate.motionCode === 0 ? "rapid" : "cut"), {
		title: estimate.skip ? vscode.l10n.t("Skip move (probing)") : estimate.threading ? vscode.l10n.t("Threading") : estimate.referenceMove ? localizeMetaText(estimate.referenceMove.title, vscode.l10n.bundle) : MOTION_TITLES[estimate.motionCode],
		subtitle: estimate.referenceMove ? estimate.referenceMove.to && vscode.l10n.t("to {0}", estimate.referenceMove.to) : describeShape(estimate, geometry),
		stepper,
		note
	});
	card.warnings((estimate.warnings || []).map(text => localizeMetaText(text, vscode.l10n.bundle)));
	card.rule();
	card.table(makePositionRows(card, estimate, geometry, humanFormat));
	card.rule();
	const angles = makeAngleFacts(card, estimate, geometry, humanFormat);
	card.facts([
		...makeArcFacts(card, estimate, geometry, angles.ramp, humanFormat),
		{ icon: "symbol-ruler", label: vscode.l10n.t("Path length"), value: `<b>${card.number(formatNumber(estimate.distance, humanFormat))}</b>` },
		{ icon: "watch", label: vscode.l10n.t("Time"), value: `<b>${card.number(formatTime(estimate.timeSeconds))}</b>` },
		angles.plane,
		geometry.kind !== "arc" && angles.ramp,
		...makeCuttingFacts(card, estimate, humanFormat)
	]);

	return card.markdown();
}

function describeShape(estimate, geometry) {
	const plane = geometry.plane && [...geometry.plane.toLowerCase()].map(axis => getAxisName(estimate, axis).toUpperCase()).join("");
	return [DIRECTION_NAMES[geometry.direction] || geometry.direction, plane && vscode.l10n.t("{0} plane", plane)]
		.filter(Boolean)
		.join(" · ");
}

// Polar interpolation's second axis is programmed as C, except on a Haas.
function getAxisName(estimate, axis) {
	return estimate.polarInterpolation === true && axis === "y" ? "c" : axis;
}

// The arrow points as in Vision: a plane's first axis to the right, its second up.
const ARROWS = { "++": "↗", "+-": "↘", "-+": "↖", "--": "↙", "+": "↑", "-": "↓" };

function makeAngleFacts(card, estimate, geometry, humanFormat) {
	if (!geometry.angles) return {};
	const { turning, plane, ramp } = geometry.angles;
	const signOf = ({ travel }) => travel > 0 ? "+" : "-";
	// The selector keeps the arrow text, not an emoji.
	const arrow = angles => card.paint(`<b>${ARROWS[angles.map(signOf).join("")]}&#65038;</b>`, estimate.motionCode === 0 ? "rapid" : "cut");
	const [dimOpen, dimClose] = card.dimParts();
	const degrees = angle => card.number(formatDegrees(angle.degrees, humanFormat));
	const letter = (angle, sign = "") => {
		const axis = getAxisName(estimate, angle.axis);
		return card.paint(`${axis.toUpperCase()}${sign}`, axis);
	};
	return {
		plane: plane && {
			icon: "compass",
			label: turning && estimate.motionCode !== 0 ? vscode.l10n.t("Taper") : vscode.l10n.t("Angle"),
			value: `${arrow(plane)}&nbsp;${plane.map(angle => vscode.l10n.t("{0} {1}from{2} {3}", degrees(angle), dimOpen, dimClose, letter(angle))).join("&nbsp;&nbsp; ")}`,
			wide: true
		},
		ramp: ramp && {
			icon: "graph-line",
			label: vscode.l10n.t("Ramp"),
			value: `${arrow([ramp])}&nbsp;${degrees(ramp)} ${ramp.axis === "z" ? card.dim(ramp.travel > 0 ? vscode.l10n.t("up") : vscode.l10n.t("down")) : vscode.l10n.t("{0}toward{1} {2}", dimOpen, dimClose, letter(ramp, signOf(ramp)))}`
		}
	};
}

// Axis by axis: where the move starts, where it ends and what changes.
function makePositionRows(card, estimate, geometry, humanFormat) {
	const start = estimate.start || {};
	const end = estimate.end || {};
	const delta = geometry.delta || {};
	const heading = text => ({ html: `&nbsp;&nbsp;&nbsp;&nbsp;${card.dim(text)}`, align: "right" });
	const cell = html => ({ html: `&nbsp;&nbsp;&nbsp;&nbsp;${html}`, align: "right" });
	const [startFrame, endFrame] = estimate.startCoordinateSystem !== estimate.endCoordinateSystem
		? [estimate.startCoordinateSystem, estimate.endCoordinateSystem]
		: [];
	const value = (axis, number, format) => Number.isFinite(number) ? card.number(format(number, humanFormat), getAxisName(estimate, axis)) : card.dim(vscode.l10n.t("unknown"));
	const isZero = number => Number(formatNumber(number, humanFormat)) === 0;
	const change = (axis, number) => Number.isFinite(number) && isZero(number)
		? card.dim(card.number(formatNumber(0, humanFormat)))
		: value(axis, number, formatSignedNumber);

	// The end may be wrapped to one turn, so a C move is known by its sweep.
	const turn = geometry.kind === "rotary" ? geometry.sweepDegrees : end.c - start.c;
	const changes = { ...delta, c: turn };
	const axes = ["x", "y", "z"].filter(axis => Number.isFinite(start[axis]) || Number.isFinite(end[axis]));
	if (Number.isFinite(turn) && !isZero(turn)) axes.push("c");
	if (!axes.length) return [[card.dim(vscode.l10n.t("Position unknown"))]];

	const rows = axes.map(axis => [
		card.chip(getAxisName(estimate, axis).toUpperCase(), getAxisName(estimate, axis)),
		cell(value(axis, start[axis], formatNumber)),
		cell(value(axis, end[axis], formatNumber)),
		cell(change(axis, changes[axis]))
	]);
	return [["", heading(withFrame(vscode.l10n.t("Start"), startFrame)), heading(withFrame(vscode.l10n.t("End"), endFrame)), heading(vscode.l10n.t("Change"))], ...rows];
}

function withFrame(label, frame) {
	return frame ? `${label} ${escapeHtml(frame)}` : label;
}

function makeArcFacts(card, estimate, geometry, ramp, humanFormat) {
	if (geometry.kind !== "arc") return [];
	// A flat arc's path is the same length, apart from sampling; a helix's isn't.
	const isHelix = Number.isFinite(geometry.arcLength) && Math.abs(estimate.distance - geometry.arcLength) > geometry.arcLength * 0.005;
	return [
		Number.isFinite(geometry.radius) && { icon: "circle-large-outline", label: vscode.l10n.t("Radius"), value: card.number(`R${formatNumber(geometry.radius, humanFormat)}`, "radius") },
		Number.isFinite(geometry.sweepDegrees) && { icon: geometry.direction === "CCW" ? "discard" : "redo", label: vscode.l10n.t("Sweep"), value: card.number(formatDegrees(geometry.sweepDegrees, humanFormat)) },
		geometry.center && { icon: "target", label: vscode.l10n.t("Center"), value: formatCenter(card, estimate, geometry, humanFormat), wide: !ramp },
		ramp,
		isHelix && { icon: "circle-outline", label: vscode.l10n.t("Circle length"), value: card.number(formatNumber(geometry.arcLength, humanFormat)) }
	];
}

function makeCuttingFacts(card, estimate, humanFormat) {
	const feed = Number.isFinite(estimate.feed) && estimate.motionCode !== 0
		? `${card.number(`F${formatNumber(estimate.feed, humanFormat)}`, "feed")} ${card.dim(FEED_UNITS[estimate.feedMode])}`
		: "";
	return [
		{ icon: "dashboard", label: vscode.l10n.t("Feed"), value: feed },
		{ icon: "pulse", label: vscode.l10n.t("RPM used"), value: formatRpmRange(card, estimate) },
		{ icon: "sync", label: vscode.l10n.t("Spindle"), value: formatSpindle(card, estimate, humanFormat), wide: estimate.spindleMode === "css" }
	];
}

function formatSpindle(card, estimate, humanFormat) {
	const speed = value => card.number(`S${formatCompactModalNumber(value, humanFormat)}`, "spindle");
	if (estimate.spindleMode === "css") {
		const limit = Number.isFinite(estimate.rpmLimit)
			? ` ${card.dim(vscode.l10n.t("limit"))} ${card.number(estimate.rpmLimitWord || "G50", "gcode")} ${speed(estimate.rpmLimit)}`
			: "";
		return `${card.number(estimate.spindleModeWord || "G96", "gcode")} ${speed(estimate.cssSurfaceSpeed)}${limit}`;
	}
	return Number.isFinite(estimate.rpm) ? `${card.number(estimate.spindleModeWord || "G97", "gcode")} ${speed(estimate.rpm)}` : "";
}

// A fixed speed is already in the Spindle row.
function formatRpmRange(card, estimate) {
	if (!Number.isFinite(estimate.minRpm) || !Number.isFinite(estimate.maxRpm)) return "";
	if (estimate.spindleMode !== "css" && estimate.minRpm === estimate.rpm && estimate.maxRpm === estimate.rpm) return "";
	const [low, high] = [estimate.minRpm, estimate.maxRpm].map(rpm => `S${Math.round(rpm)}`);
	if (low === high) return card.number(low, "spindle");
	const [dimOpen, dimClose] = card.dimParts();
	return vscode.l10n.t("{0} {1}to{2} {3}", card.number(low, "spindle"), dimOpen, dimClose, card.number(high, "spindle"));
}

// In the arc's plane: along the third axis an arc has no centre.
function formatCenter(card, estimate, { center, plane }, humanFormat) {
	return [...plane.toLowerCase()]
		.filter(axis => Number.isFinite(center[axis]))
		.map(axis => {
			const name = getAxisName(estimate, axis);
			return card.number(`${name.toUpperCase()}${formatNumber(center[axis], humanFormat)}`, name);
		})
		.join(" ");
}

function formatDegrees(value, humanFormat) {
	return `${formatNumber(value, humanFormat)}°`;
}

function formatSignedNumber(value, humanFormat) {
	const formatted = formatNumber(value, humanFormat);
	return value > 0 ? `+${formatted}` : formatted;
}

module.exports = {
	registerKaijuSenseHover,
	provideKaijuSenseHover
};
