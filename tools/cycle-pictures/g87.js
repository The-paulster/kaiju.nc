const { Picture, C, n } = require('./kit');
module.exports = () => {
const pic = new Picture(960, 640, 'Back boring (G87)', 'With the spindle stopped, the bar shifts by Q and rapids down through the hole to R below the part. It shifts back, starts, and feeds up to Z, then stops, shifts by Q and leaves the way it came.');
const s = 5.6, y = z => 152 + (14 - z) * s, cx = [262, 520, 778], half = 22 * s * .93, H = 12 * s, B = 18 * s, q = 7 * s, sh = 4.5 * s, Zt = -12, Rl = -27;
pic.compass(44, 74, 'X', 'Z').code(122, 50, [['G98'], ['G87'], ['X0.'], ['Y0.'], ['Z-12.', C.Z], ['R-27.', C.R], ['Q7.', C.Q], ['P500', C.P], ['F60.', C.F]]);
const x1 = 122, x2 = 896;
const part = (x, bored) => {
	for (const d of [-1, 1]) {
		const b = bored ? `M${x + d * half} ${n(y(0))}H${n(x + d * H)}V${n(y(Zt))}H${n(x + d * B)}V${n(y(-20))}H${n(x + d * half)}Z` : `M${n(x + d * half)} ${n(y(0))}H${n(x + d * H)}V${n(y(-20))}H${n(x + d * half)}Z`;
		pic.add(`<path d="${b}" fill="url(#part)"/>`);
		pic.add(`<path d="${bored ? `M${n(x + d * half)} ${n(y(0))}H${n(x + d * H)}V${n(y(Zt))}H${n(x + d * B)}V${n(y(-20))}H${n(x + d * half)}` : `M${n(x + d * half)} ${n(y(0))}H${n(x + d * H)}V${n(y(-20))}H${n(x + d * half)}`}" fill="none" stroke="#7d8d9c" stroke-width="1.5"/>`);
		if (!bored) pic.add(`<path d="M${n(x + d * H)} ${n(y(Zt))}H${n(x + d * B)}V${n(y(-20))}" fill="none" stroke="#7d8d9c" stroke-dasharray="3 4" opacity=".8"/>`);
	}
};
let id = 0;
const bar = (x, z, opacity) => {
	const k = id++, top = 80, yb = y(z) + 20, tx = x - 18 * s;
	pic.defs = (pic.defs || '') + `<mask id="b${k}"><rect x="${n(x - 120)}" y="${top}" width="180" height="${n(yb - top + 4)}" fill="url(#fade${k})"/></mask><linearGradient id="fade${k}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".35" stop-color="#fff"/></linearGradient>`;
	pic.add(`<g mask="url(#b${k})" opacity="${opacity}"><path d="M${n(x - sh)} ${top}V${n(y(z) + 3)}H${n(x - sh - 53)}V${n(y(z) + 15)}H${n(x - sh)}V${n(yb)}H${n(x + sh)}V${top}Z" fill="url(#steel)"/><path d="M${n(tx)} ${n(y(z))}h24l-5 13h-13z" fill="#e6c76a"/></g>`);
};
part(cx[0], false); part(cx[1], true); part(cx[2], true);
for (const d of [-1, 1]) pic.add(`<rect x="${n(cx[1] + (d < 0 ? -B : H))}" y="${n(y(Zt))}" width="${n(B - H)}" height="${n(y(-20) - y(Zt))}" fill="${C.cut}" opacity=".22"/>`);
bar(cx[0] + q, Rl, .8); bar(cx[1], Zt, .8); bar(cx[2] + q, Zt, .8);
pic.level(y(14), x1, x2, 'start', C.dim, 'height').level(y(0), x1, x2, 'Z0', C.dim, 'part top').level(y(Zt), x1, x2, 'Z', C.Z).level(y(Rl), x1, x2, 'R', C.R, 'below part');
// Frame 1: stop, shift, down through the hole.
let x = cx[0];
pic.move('rapid', [[x, y(14)], [x + q, y(14)]]).move('rapid', [[x + q, y(14)], [x + q, y(Rl)]]);
pic.dot(x, y(14), { start: true }).dot(x + q, y(14)).dot(x + q, y(Rl)).spindle(x - 20, y(14), false);
pic.step(x - 44, y(14), 1).step(x + q + 22, y(14) - 14, 2, 'rapid').step(x + q + 20, y(6), 3, 'rapid');
// Frame 2: back to centre, start, cut upward.
x = cx[1];
pic.move('rapid', [[x + q, y(Rl)], [x, y(Rl)]]).move('feed', [[x, y(Rl)], [x, y(Zt)]]);
pic.dot(x + q, y(Rl)).dot(x, y(Rl)).dot(x, y(Zt)).spindle(x - 20, y(Rl), true);
pic.step(x + q + 20, y(Rl), 4, 'rapid').step(x + 20, y(-19.5), 5, 'feed');
// Frame 3: stop, shift, out, back to centre.
x = cx[2];
pic.move('rapid', [[x, y(Zt)], [x + q, y(Zt)]]).move('rapid', [[x + q, y(Zt)], [x + q, y(14)]]).move('rapid', [[x + q, y(14)], [x, y(14)]]);
pic.dot(x, y(Zt)).dot(x + q, y(Zt)).dot(x + q, y(14)).dot(x, y(14)).spindle(x - 20, y(Zt) - 12, false).text(x - 38, y(Zt) - 7, 'P', { fill: C.P, size: 16, weight: 700, anchor: 'end' }).spindle(x - 20, y(14), true);
pic.step(x + q + 22, y(Zt) + 6, 6, 'rapid').step(x + q + 20, y(6), 7, 'rapid');
// The same three moments from above.
const ty = 486, k = 2.55;
cx.forEach((X, i) => {
	const c = X, off = i === 1 ? 0 : 7 * k, bx = c + off;
	pic.add(`<rect x="${n(c - half)}" y="${ty - 56}" width="${n(half * 2)}" height="112" fill="url(#part)" opacity=".85"/><path d="M${n(c - half)} ${ty - 56}h${n(half * 2)}v112h${n(-half * 2)}z" fill="none" stroke="#7d8d9c" stroke-opacity=".5"/>`);
	pic.add(`<circle cx="${c}" cy="${ty}" r="${n(12 * k)}" fill="${C.bg}" stroke="#7d8d9c" stroke-width="1.5"/>`);
	if (i) pic.add(`<circle cx="${c}" cy="${ty}" r="${n(18 * k)}" fill="${i === 1 ? C.cut : 'none'}" fill-opacity=".16" stroke="${i === 1 ? C.cut : '#7d8d9c'}" stroke-width="1.5" stroke-dasharray="${i === 1 ? '' : '3 4'}"/>`);
	pic.add(`<path d="M${n(bx - 18 * k)} ${ty}l9 -6v12z" fill="#e6c76a"/><rect x="${n(bx - 18 * k + 8)}" y="${ty - 3.5}" width="${n(18 * k - 8)}" height="7" fill="#7d848e"/><circle cx="${n(bx)}" cy="${ty}" r="${n(4.5 * k)}" fill="url(#steel)" stroke="${C.bg}"/>`);
	pic.add(`<circle cx="${c}" cy="${ty}" r="2.5" fill="${C.fg}"/>`);
	if (i !== 1) pic.line(c, ty, c, ty + 46, C.Q, 1, 'opacity=".7"').line(bx, ty, bx, ty + 46, C.Q, 1, 'opacity=".7"').line(c, ty + 42, bx, ty + 42, C.Q, 1.5).text(bx + 9, ty + 48, 'Q', { fill: C.Q, size: 16, weight: 700 });
	else pic.add(`<path d="M${n(c + 54)} ${ty - 14}A56 56 0 0 1 ${n(c + 54)} ${ty + 14}" fill="none" stroke="${C.turn}" stroke-width="2"/><path d="M${n(c + 49)} ${ty + 22}l1 -11l9 5z" fill="${C.turn}"/>`);
	pic.text(c, ty + 78, ['in, off to one side', 'back to center, cut upward', 'out, off to one side'][i], { anchor: 'middle', size: 14, fill: C.dim, halo: false });
});
pic.text(x1 - 10, ty - 2, 'from', { anchor: 'end', size: 13, fill: C.dim }).text(x1 - 10, ty + 14, 'above', { anchor: 'end', size: 13, fill: C.dim });
pic.legend(620, [['rapid', 'rapid'], ['feed', 'feed'], ['off', 'spindle stopped at its fixed angle'], ['on', 'spindle turning']]);
return pic;
};
