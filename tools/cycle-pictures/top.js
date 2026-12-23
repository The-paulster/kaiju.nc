// Draws from above (X right, Y up), in mm. A Top is one panel on a picture; a picture can hold several, or a side view next to one.
const { Picture, C, n } = require('./kit'), { words } = require('./holes'), rad = a => a * Math.PI / 180;
const arc = (x, y, r, a0, a1) => { const k = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 5)); return Array.from({ length: k + 1 }, (_, i) => { const a = rad(a0 + (a1 - a0) * i / k); return [x + r * Math.cos(a), y + r * Math.sin(a)]; }); };
const circle = (x, y, r, a0 = 0, dir = 1) => arc(x, y, r, a0, a0 + 360 * dir);
// A rectangle with rounded corners, counterclockwise from the middle of its right side.
const rrect = (x0, y0, x1, y1, r = 0) => { const m = (y0 + y1) / 2, c = (x, y, a) => r > 0 ? arc(x, y, r, a, a + 90) : [[x, y]]; const q = [[x1, m], ...c(x1 - r, y1 - r, 0), ...c(x0 + r, y1 - r, 90), ...c(x0 + r, y0 + r, 180), ...c(x1 - r, y0 + r, 270), [x1, m]]; return q.filter((v, i) => !i || Math.hypot(v[0] - q[i - 1][0], v[1] - q[i - 1][1]) > 1e-6); };
const board = (o) => { const p = new Picture(960, o.h || 600, o.title, o.desc); p.code(122, 50, words(o.code, o.col)); if (o.compass !== false) p.compass(44, 74, ...(o.compass || ['X', 'Y'])); return p; };
let id = 0;
class Top {
	constructor(p, x, y, s) { Object.assign(this, { p, x, y, s }); }
	at([a, b]) { return [this.x + a * this.s, this.y - b * this.s]; }
	d(pts, close = true) { return pts.map((q, i) => (i ? 'L' : 'M') + this.at(q).map(n).join(' ')).join('') + (close ? 'Z' : ''); }
	plate(x0, y0, x1, y1, r = 0) { return this.solid(rrect(x0, y0, x1, y1, r)); }
	solid(pts) { this.p.path(this.d(pts), { fill: 'url(#part)', stroke: C.edge }); return this; }
	open(pts, more = []) { this.p.path([pts, ...more].map(q => this.d(q)).join(''), { fill: C.bg, stroke: C.edge, extra: 'fill-rule="evenodd"' }); return this; }
	cut(pts, more = [], op = .3) { this.p.used.add('cut'); this.p.path([pts, ...more].map(q => this.d(q)).join(''), { fill: C.cut, op, extra: 'fill-rule="evenodd"' }); return this; }
	outline(pts, { dash = '', col = C.edge, close = true, width = 1.5, op = 1 } = {}) { this.p.path(this.d(pts, close), { stroke: col, dash, width, op }); return this; }
	// What a cutter of radius r sweeps along a path; clip keeps it inside a shape.
	swath(pts, r, op = .2, clip) { this.p.used.add('cut'); let x = ''; if (clip) { const k = `w${++id}`; this.p.defs += `<clipPath id="${k}"><path d="${this.d(clip)}"/></clipPath>`; x = `clip-path="url(#${k})"`; } this.p.path(this.d(pts, false), { stroke: C.cut, width: 2 * r * this.s, op, extra: `stroke-linejoin="round" stroke-linecap="round" ${x}` }); return this; }
	len(pts) { return pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0); }
	along(pts, t) { let need = this.len(pts) * t; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (need <= l || i === pts.length - 1) { const f = l ? need / l : 0, u = [(pts[i][0] - pts[i - 1][0]) / (l || 1), (pts[i][1] - pts[i - 1][1]) / (l || 1)]; return { q: [pts[i - 1][0] + u[0] * l * f, pts[i - 1][1] + u[1] * l * f], u }; } need -= l; } }
	// kind r or f. step: number; t: where along the path it sits; off: px to its left; arrows: extra arrowheads at these places.
	move(k, pts, { step, t = .5, off = 18, arrows = [], gap } = {}) {
		pts = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-6); const kind = k === 'r' ? 'rapid' : 'feed', a = this.p; a.move(kind, pts.map(q => this.at(q)), gap === undefined ? {} : { gap });
		for (const w of arrows) { const { q, u } = this.along(pts, w), P = this.at(q); a.arrow(kind, [P[0] - u[0], P[1] + u[1]], [P[0] + u[0], P[1] - u[1]]); }
		if (step) { const { q, u } = this.along(pts, t), P = this.at(q); a.step(P[0] - u[1] * off, P[1] - u[0] * off, step, kind); } return this;
	}
	dot(q, o) { this.p.dot(...this.at(q), o); return this; }
	cutter(q, r, op = .55) { const [x, y] = this.at(q), R = r * this.s; this.p.add(`<g opacity="${op}"><circle cx="${n(x)}" cy="${n(y)}" r="${n(R)}" fill="url(#steel)" stroke="${C.bg}"/><path d="M${n(x - R * .8)} ${n(y - R * .2)}Q${n(x)} ${n(y - R * .1)} ${n(x + R * .8)} ${n(y + R * .2)}M${n(x + R * .2)} ${n(y - R * .8)}Q${n(x + R * .1)} ${n(y)} ${n(x - R * .2)} ${n(y + R * .8)}" fill="none" stroke="#15171a" stroke-width="3" opacity=".5"/></g>`); return this; }
	hole(q, r, cut = true) { const [x, y] = this.at(q); this.p.add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * this.s)}" fill="${C.bg}" stroke="${C.edge}" stroke-width="1.5"/>`); if (cut) { this.p.used.add('cut'); this.p.add(`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * this.s)}" fill="${C.cut}" opacity=".3"/>`); } return this; }
	text(q, s, o = {}, dx = 0, dy = 0) { const [x, y] = this.at(q); this.p.text(x + dx, y + dy + 5, s, { anchor: 'middle', ...o }); return this; }
	line(a, b, col = C.dim, w = 1, dash = '') { this.p.line(...this.at(a), ...this.at(b), col, w, dash ? `stroke-dasharray="${dash}"` : ''); return this; }
	// Dimensions: along a line, out to a radius, and between two angles.
	dim(a, b, label, col = C.fg, off = 0, tx = 0, ty = 0) {
		const [x1, y1] = this.at(a), [x2, y2] = this.at(b), d = Math.hypot(x2 - x1, y2 - y1), u = [(x2 - x1) / d, (y2 - y1) / d], w = [-u[1] * off, u[0] * off], A = [x1 + w[0], y1 + w[1]], B = [x2 + w[0], y2 + w[1]];
		if (off) this.p.line(x1, y1, A[0] + w[0] / Math.abs(off) * 5, A[1] + w[1] / Math.abs(off) * 5, col, 1, 'opacity=".5"').line(x2, y2, B[0] + w[0] / Math.abs(off) * 5, B[1] + w[1] / Math.abs(off) * 5, col, 1, 'opacity=".5"');
		this.p.line(...A, ...B, col, 1.5); for (const q of [A, B]) this.p.line(q[0] - u[1] * 5, q[1] + u[0] * 5, q[0] + u[1] * 5, q[1] - u[0] * 5, col, 1.5);
		const s = off < 0 ? -1 : 1, H = Math.abs(u[0]) > .7; this.p.text((A[0] + B[0]) / 2 + (H ? 0 : -u[1] * s * 10) + tx, (A[1] + B[1]) / 2 + (H ? (u[0] * s > 0 ? 18 : -9) : 5) + ty, label, { fill: col, size: 16, weight: 700, anchor: H ? 'middle' : -u[1] * s > 0 ? 'start' : 'end' }); return this;
	}
	radius(c, r, a, label, col = C.fg, t = .55, dx = 0, dy = -9) { const e = [c[0] + r * Math.cos(rad(a)), c[1] + r * Math.sin(rad(a))]; this.line(c, e, col, 1.5); return this.text([c[0] + (e[0] - c[0]) * t, c[1] + (e[1] - c[1]) * t], label, { fill: col, size: 16, weight: 700 }, dx, dy); }
	angle(c, r, a0, a1, label, col = C.fg, ta, tr = 14) { const q = arc(...c, r, a0, a1); this.p.path(this.d(q, false), { stroke: col }); const e = this.at(q[q.length - 1]), f = this.at(q[q.length - 2]), d = Math.hypot(e[0] - f[0], e[1] - f[1]), u = [(e[0] - f[0]) / d, (e[1] - f[1]) / d]; this.p.path(`M${n(e[0])} ${n(e[1])}L${n(e[0] - u[0] * 8 - u[1] * 3.5)} ${n(e[1] - u[1] * 8 + u[0] * 3.5)}L${n(e[0] - u[0] * 8 + u[1] * 3.5)} ${n(e[1] - u[1] * 8 - u[0] * 3.5)}Z`, { fill: col }); const m = rad(ta ?? (a0 + a1) / 2); return this.text([c[0] + (r + tr / this.s) * Math.cos(m), c[1] + (r + tr / this.s) * Math.sin(m)], label, { fill: col, size: 16, weight: 700 }); }
	cross(q, col = C.dim, k = 7) { const [x, y] = this.at(q); this.p.line(x - k, y, x + k, y, col, 1.5).line(x, y - k, x, y + k, col, 1.5); return this; }
}
// Side-view helpers for a panel whose Y is really Z.
Object.assign(Top.prototype, {
	// A helix seen from the side: the half nearer you is bright, the far half is dim.
	helix(r, z0, z1, pitch, { a0 = 0, dir = -1, x = 0, step, side = 1, kind = 'f', at = .5 } = {}) {
		const turns = (z0 - z1) / pitch, N = Math.max(2, Math.round(Math.abs(turns) * 36)), P = i => { const a = rad(a0 + dir * 360 * Math.abs(turns) * i / N); return [x + r * Math.cos(a), z0 + (z1 - z0) * i / N, Math.sin(a) <= 1e-6]; };
		const col = kind === 'f' ? C.cut : C.rapid; let run = [P(0)]; const out = [];
		for (let i = 1; i <= N; i++) { const q = P(i); run.push(q); const front = P(i - .5 > 0 ? i - .5 : 0)[2]; if (i === N || P(i + .5)[2] !== front) { out.push([front, run]); run = [q]; } }
		this.p.used.add(kind === 'f' ? 'feed' : 'rapid'); for (const f of [false, true]) for (const [front, q] of out) if (front === f) this.p.path(this.d(q, false), { stroke: col, width: 2.25, op: front ? 1 : .32 });
		const e = this.at(P(N)), b = this.at(P(N - 1.5)); this.p.arrow(kind === 'f' ? 'feed' : 'rapid', b, e, 1); if (step) this.p.step(this.x + (x + side * r) * this.s + side * 22, this.at([0, z0 + (z1 - z0) * at])[1], step, kind === 'f' ? 'feed' : 'rapid'); return this;
	},
	// Thread teeth on both walls of a bore (out = 1) or on a stud (out = -1).
	thread(r, z0, z1, pitch, h, cut, out = 1, x = 0) { let d = ''; const k = Math.round((z0 - z1) / pitch); for (const q of [-1, 1]) for (let i = 0; i < k; i++) d += this.d([[x + q * r, z0 - i * pitch], [x + q * (r + out * h), z0 - (i + .5) * pitch], [x + q * r, z0 - (i + 1) * pitch]]); this.p.path(d, { fill: C.bg, stroke: C.edge, width: 1 }); if (cut) { this.p.used.add('cut'); this.p.path(d, { fill: C.cut, op: .7 }); } return this; },
	mill(q, r, kind = 'mill', a = {}) { require('./holes').tool(this.p, this.x + q[0] * this.s, z => this.y - z * this.s, [kind, q[1], { r: r * this.s, ...a }]); return this; },
	level(z, x0, x1, label, col, left = false) { const [X0, Y] = this.at([x0, z]), [X1] = this.at([x1, z]); this.p.line(X0, Y, X1, Y, col, 1, 'stroke-dasharray="6 5" opacity=".6"').text(left ? X0 - 8 : X1 + 8, Y + 5, label, { fill: col, weight: 700, size: 15, anchor: left ? 'end' : 'start' }); return this; },
	title(x, y, s) { this.p.text(this.x + x * this.s, this.y - y * this.s, s, { anchor: 'middle', size: 14, fill: C.dim, halo: false }); return this; },
});
module.exports = { Top, board, arc, circle, rrect, rad };
