const { makeDocument } = require('../../test/helpers'); const motion = require('../../src/MetaMotionEngine');
const { Picture, C, n } = require('./kit');
module.exports = () => {
const rows = motion.analyzeVisionRange(makeDocument('G17 G90 G94\nG0 X-10. Y0. Z14.\nG98 G83 X0. Y0. Z-24. R3. Q9. F120.'), undefined, { machineMode: 'mill', gCodeDialectId: 'fanucIso', defaultFeedMode: 'perMinute', rapidRate: 600, samples: 24, peckClearance: 2 }).rows.filter(r => r.cycleId);
const moves = rows.map(r => ({ kind: r.motionCode === 0 ? 'rapid' : 'feed', z0: r.start.z, z1: r.end.z }));
const pic = new Picture(960, 584, 'Peck drilling, full retract (G83)', 'The drill feeds down by Q, rapids back to R to clear the chips, rapids down to just above the last depth, and repeats until Z.');
const y = z => 122 + (14 - z) * 9, cx = [262, 502, 742], half = 100, hole = 33, lane = 15, bottom = -30;
pic.compass(44, 74, 'X', 'Z').code(122, 50, [['G98'], ['G83'], ['X0.'], ['Y0.'], ['Z-24.', C.Z], ['R3.', C.R], ['Q9.', C.Q], ['F120.', C.F]]);
const depths = moves.filter(m => m.kind === 'feed').map(m => m.z1), cone = hole * Math.tan(31 * Math.PI / 180);
const holeShape = (x, z, top = 0) => `M${x - hole} ${n(y(top))}V${n(y(z) - cone)}L${x} ${n(y(z))}L${x + hole} ${n(y(z) - cone)}V${n(y(top))}Z`;
pic.defs = depths.map((z, i) => `<clipPath id="h${i}"><path d="${holeShape(cx[i], z)}"/></clipPath><mask id="m${i}"><rect x="${cx[i] - 60}" y="${n(y(12))}" width="120" height="${n(y(z) - y(12) + 2)}" fill="url(#fade)"/></mask>`).join('');
depths.forEach((z, i) => {
	const x = cx[i], prev = i ? depths[i - 1] : 0;
	pic.add(`<rect x="${x - half}" y="${y(0)}" width="${half * 2}" height="${n(y(bottom) - y(0))}" fill="url(#part)"/><path d="M${x - half} ${y(0)}H${x + half}" stroke="#7d8d9c" stroke-width="1.5"/>`);
	pic.add(`<path d="${holeShape(x, z)}" fill="${C.bg}"/><path d="M${x - hole} ${y(0)}V${n(y(z) - cone)}L${x} ${n(y(z))}L${x + hole} ${n(y(z) - cone)}V${y(0)}" fill="none" stroke="#7d8d9c" stroke-width="1.5"/>`);
	// What this peck cuts.
	pic.add(`<path fill-rule="evenodd" d="${holeShape(x, z)}${i ? holeShape(x, prev) : ''}" fill="${C.cut}" opacity=".34"/>`);
	const w = hole - 2, t = y(z) - 1, c = w * Math.tan(31 * Math.PI / 180), top = y(12);
	let flutes = ''; for (let f = t - c - 6; f > top; f -= 46) flutes += `M${x + w} ${n(f)}C${x + w * .3} ${n(f - 8)} ${x - w * .3} ${n(f - 30)} ${x - w} ${n(f - 38)}`;
	pic.add(`<g mask="url(#m${i})" opacity=".62"><path d="M${x - w} ${n(top)}V${n(t - c)}L${x} ${n(t)}L${x + w} ${n(t - c)}V${n(top)}Z" fill="url(#steel)"/><path d="${flutes}" stroke="#15171a" stroke-width="4" fill="none" opacity=".55"/></g>`);
});
const x1 = 122, x2 = 852;
pic.level(y(14), x1, x2, 'start', C.dim, 'height').level(y(3), x1, x2, 'R', C.R).level(y(0), x1, x2, 'Z0', C.dim, 'part top').level(y(-24), x1, x2, 'Z', C.Z);
// The moves themselves, exactly as KAIJU's engine lists them.
let frame = 0; const L = () => cx[frame] - lane, Rr = () => cx[frame] + lane, dots = [];
moves.forEach((m, i) => {
	if (m.z0 === m.z1) { pic.move('rapid', [[cx[0] - 88, y(14)], [L(), y(14)]]); dots.push([cx[0] - 88, y(14), { start: true }], [L(), y(14)]); return; }
	const down = m.z1 < m.z0, last = i === moves.length - 1, mid = (y(m.z0) + y(m.z1)) / 2;
	pic.move(m.kind, [[down ? L() : Rr(), y(m.z0)], [down ? L() : Rr(), y(m.z1)]]);
	const side = down ? cx[frame] - 56 : cx[frame] + 53;
	if (m.kind === 'feed') pic.step(side, frame ? mid + 4 : y(-3), frame ? 5 : 2, 'feed'); else if (down) pic.step(side, frame ? y(-1.6) + (frame === 2 ? 40 : 0) : y(8.5), frame ? 4 : 1, 'rapid'); else pic.step(side, last ? y(-8) : y(-3), last ? 6 : 3, 'rapid');
	if (m.kind === 'feed') dots.push([cx[frame], y(m.z1), { wide: lane * 2 }]); else if (down && m.z1 !== 3) dots.push([L(), y(m.z1)]);
	if (!down) { if (!last) { dots.push([cx[frame], y(3), { wide: lane * 2 }]); pic.same(cx[frame] + lane + 6, y(3), cx[frame + 1] - lane - 6, y(3)); frame++; } else dots.push([cx[2], y(3), { wide: lane * 2 }], [Rr(), y(14)]); }
});
dots.forEach(d => pic.dot(...d));
// Dimensions, tied to the words in the block.
pic.dimV(cx[0] + 78, y(3), y(-6), 'Q', C.Q).dimV(cx[1] + 78, y(-6), y(-15), 'Q', C.Q).dimV(cx[2] + 78, y(-15), y(-24), 'Q', C.Q);
pic.line(cx[1] - 82, y(-6), cx[1] - 38, y(-6), C.dim, 1).line(cx[1] - 82, y(-4), cx[1] - 38, y(-4), C.dim, 1).text(cx[1] - 86, y(-5) + 5, 'd', { size: 16, weight: 700, anchor: 'end' });
pic.text(x2 + 8, y(14) + 5, 'G98 ends', { size: 13 }).text(x2 + 8, y(14) + 20, 'up here', { size: 13 }).text(x2 + 8, y(3) + 5, 'G99 ends', { size: 13 }).text(x2 + 8, y(3) + 20, 'here', { size: 13 });
['first peck', 'next peck', 'last peck'].forEach((s, i) => pic.text(cx[i], y(bottom) + 21, s, { anchor: 'middle', size: 14, fill: C.dim, halo: false }));
pic.legend(570, [['rapid', 'rapid'], ['feed', 'feed'], ['wide', 'one point, drawn wide']]);
return pic;
};
