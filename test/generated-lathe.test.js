// Generated turning programs, each move compared with a separate calculation: where it ends,
// how long its path is, and how long it takes when the spindle follows the diameter (G96).
// Times are added up here from thousands of short steps, never with KAIJU's own formulas.
const test = require("node:test");
const { makeDocument } = require("./helpers");
const { makeRandom } = require("./generated-programs");
const { checkPrograms, makeSeeds } = require("./generated-checks");
const motion = require("../src/MetaMotionEngine");

const STEPS = 4000;
const round = value => Number(value.toFixed(4));
const write = value => { const text = round(value).toFixed(4).replace(/0+$/, ""); return text === "-0." ? "0." : text; };
const show = value => Number(value).toFixed(4);

// Points are [radius, z] in millimetres. `isDiameter` programs X and U as twice the radius.
function makeLatheProgram(seed, length = 20) {
	const random = makeRandom(seed + 900001), isDiameter = seed % 3 !== 0, isDogleg = seed % 2 === 0;
	const times = isDiameter ? 2 : 1, rates = isDogleg ? { x: random.int(4, 12) * 1000, z: random.int(6, 24) * 1000 } : undefined;
	const lines = [], checks = [], say = text => lines.push(text);
	const w = { at: [round(random.between(30, 60)), round(random.between(2, 20))], isCss: false, rpm: 800, speed: 0, limit: 3000, isPerRev: true, feed: 0 };
	const rpmAt = radius => w.isCss ? Math.min(w.limit, radius > 0 ? w.speed * 1000 / (Math.PI * 2 * radius) : Infinity) : Math.min(w.limit, w.rpm);
	// The time of a cut along `place(0..1)`, a short piece at a time.
	const cut = (place, size) => {
		if (!w.isPerRev) return size / w.feed * 60;
		let seconds = 0;
		for (let i = 0; i < STEPS; i++) seconds += size / STEPS / (w.feed * rpmAt(place((i + 0.5) / STEPS)[0])) * 60;
		return seconds;
	};
	const words = (to, named) => named.map(k => random.chance(0.25) ? `${"UW"[k]}${write((to[k] - w.at[k]) * (k ? 1 : times))}` : `${"XZ"[k]}${write(to[k] * (k ? 1 : times))}`).join(" ");
	const point = () => [round(random.between(0.5, 60)), round(random.between(-60, 20))];
	const setFeed = () => { w.feed = w.isPerRev ? round(random.between(0.05, 0.4)) : random.int(50, 400); return `F${write(w.feed)}`; };
	const actions = {
		line(isRapid = random.chance(0.4)) {
			const named = random.pick([[0], [1], [0, 1], [0, 1]]), from = w.at, to = [...from];
			for (const k of named) to[k] = point()[k];
			const feed = isRapid ? "" : ` ${setFeed()}`;
			say(`G${isRapid ? 0 : 1} ${words(to, named)}${feed}`);
			const delta = [to[0] - from[0], to[1] - from[1]], size = Math.hypot(...delta);
			w.at = to;
			if (!isRapid) { checks.push({ line: lines.length, from, to, size, seconds: cut(t => [from[0] + delta[0] * t, from[1] + delta[1] * t], size) }); return; }
			if (!isDogleg) { checks.push({ line: lines.length, from, to, size, seconds: size / 10000 * 60 }); return; }
			// Each axis at its own rate: together until the first one is there.
			const [x, z] = [Math.abs(delta[0]) / rates.x, Math.abs(delta[1]) / rates.z], first = Math.min(x || z, z || x), last = Math.max(x, z);
			const bend = [from[0] + (x ? delta[0] * Math.min(1, first / x) : 0), from[1] + (z ? delta[1] * Math.min(1, first / z) : 0)];
			checks.push({ line: lines.length, from, to, bend, size: Math.hypot(bend[0] - from[0], bend[1] - from[1]) + Math.hypot(to[0] - bend[0], to[1] - bend[1]), seconds: last * 60 });
		},
		arc() {
			const from = w.at, radius = random.between(2, 25), lean = random.between(0, 2 * Math.PI), isCcw = random.chance(0.5), sweep = random.between(0.2, 5.5), byRadius = random.chance(0.4);
			if (byRadius && Math.abs(sweep - Math.PI) < 0.2) return;
			// Seen from the front with Z to the right and X up, G2 goes clockwise.
			const [i, k] = [-Math.sin(lean) * radius, -Math.cos(lean) * radius].map(round), centre = [from[0] + i, from[1] + k];
			const r = Math.hypot(i, k), start = Math.atan2(-i, -k), place = t => { const angle = start + (isCcw ? 1 : -1) * sweep * t; return [centre[0] + r * Math.sin(angle), centre[1] + r * Math.cos(angle)]; };
			const to = place(1).map(round);
			if (to[0] < 0.5 || Array.from({ length: 50 }, (_, index) => place(index / 49)[0]).some(value => value < 0.3)) return;
			say(`G${isCcw ? 3 : 2} ${words(to, [0, 1])} ${byRadius ? `R${write(sweep > Math.PI ? -r : r)}` : `I${write(i)} K${write(k)}`} ${setFeed()}`);
			w.at = to;
			checks.push({ line: lines.length, from, to, size: r * sweep, seconds: cut(place, r * sweep), middle: place(0.5) });
		},
		spindle() {
			if (random.chance(0.3)) { w.limit = random.int(8, 40) * 100; say(`G50 S${w.limit}`); }
			w.isCss = random.chance(0.6);
			if (w.isCss) w.speed = random.int(60, 300); else w.rpm = random.int(200, 3000);
			say(w.isCss ? `G96 S${w.speed} M3` : `G97 S${w.rpm} M3`);
		},
		feedMode() { w.isPerRev = !w.isPerRev; say(w.isPerRev ? "G99" : "G98"); actions.line(false); }
	};
	say("G18 G21 G99");
	say("G50 S3000");
	say("G97 S800 M3");
	say(`G0 X${write(w.at[0] * times)} Z${write(w.at[1])}`);
	const bag = ["line", "line", "line", "arc", "arc", "arc", "spindle", "feedMode"];
	for (let index = 0; index < length; index++) actions[random.pick(bag)]();
	say("M30");
	const options = { machineMode: "lathe", xAxisMode: isDiameter ? "diameter" : "radius", defaultFeedMode: "perRev", rapidRate: 10000, gCodeDialectId: "fanucIso", ...(isDogleg ? { rapidPath: "independent", rapidRates: rates } : {}) };
	return { seed, machine: `lathe, ${options.xAxisMode}${isDogleg ? ", dogleg rapids" : ""}`, text: lines.join("\n"), options, checks, times };
}

test("generated turning programs end, measure and time every move as calculated", () => {
	checkPrograms(makeSeeds(0.3), program => {
		const document = makeDocument(program.text), problems = [];
		const vision = motion.analyzeVisionRange(document, undefined, program.options).rows, times = motion.analyzeChronobladeRange(document, undefined, program.options).rows;
		const near = (check, name, actual, expected, limit) => { if (!(Math.abs(actual - expected) <= limit)) problems.push(`line ${check.line}: ${name} is ${show(actual)}, calculated ${show(expected)}`); };
		for (const check of program.checks) {
			const [drawn, timed] = [vision, times].map(rows => rows.find(row => row.lineNumber === check.line && row.type === "motion"));
			if (!drawn || !timed) { if (check.size > 1e-3) problems.push(`line ${check.line}: nothing is drawn or timed`); continue; }
			near(check, "end X", drawn.end.x, check.to[0] * program.times, 2e-3);
			near(check, "end Z", drawn.end.z, check.to[1], 2e-3);
			for (const row of [drawn, timed]) {
				near(check, "distance", row.distance, check.size, 2e-3 + check.size * 1e-4);
				near(check, "time", row.timeSeconds, check.seconds, 1e-3 + check.seconds * 1e-3);
			}
			// Points of the drawing, wherever it passes.
			const scale = Math.abs(drawn.points[0].x) > 1e-9 ? check.from[0] / drawn.points[0].x : 1 / program.times;
			for (const [name, point] of [["bend", check.bend], ["middle", check.middle]]) {
				if (!point) continue;
				const away = Math.min(...drawn.points.slice(1).map((end, index) => {
					const [a, b] = [drawn.points[index], end].map(({ x, z }) => [x * scale, z]), along = [b[0] - a[0], b[1] - a[1]], size = along[0] ** 2 + along[1] ** 2;
					const t = size ? Math.max(0, Math.min(1, ((point[0] - a[0]) * along[0] + (point[1] - a[1]) * along[1]) / size)) : 0;
					return Math.hypot(point[0] - a[0] - along[0] * t, point[1] - a[1] - along[1] * t);
				}));
				if (away > 0.02) problems.push(`line ${check.line}: misses its ${name} by ${show(away)}`);
			}
		}
		return problems;
	}, makeLatheProgram);
});
