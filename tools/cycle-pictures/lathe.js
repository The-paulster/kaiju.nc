// Half-section lathe view: Z to the right, X up from the center line, in mm (X as a radius).
const { Top, board, rad } = require('./top'), { C, n } = require('./kit');
let id = 0;
// A holder that fades out toward the top, behind the moves.
const tool = (p, y0, y1, op, s, turn = '') => { const g = `l${++id}`; p.defs += `<linearGradient id="f${g}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#fff"/></linearGradient><mask id="${g}" maskUnits="userSpaceOnUse" x="0" y="${n(y0)}" width="960" height="${n(y1 - y0 + 4)}"><rect x="0" y="${n(y0)}" width="960" height="${n(y1 - y0 + 4)}" fill="url(#f${g})"/></mask>`; p.behind(`<g id="tool-${g}" opacity="${op}"${turn}><g mask="url(#${g})">${s}</g></g>`); };
class Lathe extends Top {
	constructor(p, x = 760, y = 470, s = 8) { super(p, x, y, s); }
	stock(z0, z1, r, chuck = true, poly) { if (chuck) { const [x, y] = this.at([z0, 0]), h = (r + 5) * this.s; this.p.path(`M${n(x - 34)} ${n(y)}V${n(y - h)}H${n(x)}V${n(y - (r - 6) * this.s)}H${n(x + 26)}V${n(y - h)}`, {}).path(`M${n(x - 40)} ${n(y)}V${n(y - h)}H${n(x - 4)}V${n(y)}Z`, { fill: '#1b2026', stroke: C.edge, op: .9 }).path(`M${n(x - 4)} ${n(y - r * this.s - 3)}h34v-26h-34z`, { fill: '#1b2026', stroke: C.edge, op: .9 }); } return this.solid(poly || [[z0, 0], [z0, r], [z1, r], [z1, 0]]); }
	axis(z0, z1, label = 'center line') { this.line([z0, 0], [z1, 0], C.dim, 1, '14 4 3 4'); if (label) this.text([z1, 0], label, { fill: C.dim, size: 12, anchor: 'end' }, 0, 16); return this; }
	// Turning insert with its nose at (z, x). dir 1 cuts toward the chuck from outside, -1 is mirrored in X for boring.
	insert(q, op = .8, a = 1, L = 6, turn = 0) { const [x, y] = this.at(q), k = L * this.s / 8, f = (u, v) => `${n(x + u * k)} ${n(y - a * v * k)}`; tool(this.p, y - 34 * k, y, op, `<path d="M${f(3.5, 3)}L${f(17, 4)}L${f(17, 34)}L${f(5, 34)}L${f(5, 14)}Z" fill="url(#steel)"/><path d="M${f(0, 0)}L${f(9, .8)}L${f(9.8, 9.8)}L${f(.8, 9)}Z" fill="${C.insert}"/>`, turn ? ` transform="rotate(${turn} ${n(x)} ${n(y)})"` : ''); return this; }
	// Grooving blade: its left corner at (z, x), width w.
	blade(q, w, op = .8, h = 15) { const [x, y] = this.at(q), W = w * this.s, H = h * this.s; tool(this.p, y - H, y, op, `<path d="M${n(x + W * .12)} ${n(y - 5)}V${n(y - H)}H${n(x + W * .88)}V${n(y - 5)}Z" fill="url(#steel)"/><path d="M${n(x)} ${n(y)}H${n(x + W)}L${n(x + W * .9)} ${n(y - Math.min(14, H))}H${n(x + W * .1)}Z" fill="${C.insert}"/>`); return this; }
	vee(q, op = .8, L = 2.2, h = 16) { const [x, y] = this.at(q), k = L * this.s; tool(this.p, y - h * this.s, y, op, `<path d="M${n(x - k * .8)} ${n(y - k * 1.5)}V${n(y - h * this.s)}H${n(x + k * .8)}V${n(y - k * 1.5)}Z" fill="url(#steel)"/><path d="M${n(x)} ${n(y)}L${n(x + k)} ${n(y - k * 1.73)}H${n(x - k)}Z" fill="${C.insert}"/>`); return this; }
	// Thread teeth on an outside diameter, from z0 to z1, on a straight line from r0 to r1.
	screw(z0, z1, r0, r1, pitch, h, cut) { const k = Math.round(Math.abs(z0 - z1) / pitch), s = z1 < z0 ? -1 : 1, r = i => r0 + (r1 - r0) * i / k; let d = ''; for (let i = 0; i < k; i++) d += this.d([[z0 + s * i * pitch, r(i) + .05], [z0 + s * (i + .5) * pitch, r(i + .5) - h], [z0 + s * (i + 1) * pitch, r(i + 1) + .05]]); this.p.path(d, { fill: C.bg, stroke: C.edge, width: 1 }); if (cut) { this.p.used.add('cut'); this.p.path(d, { fill: C.cut, op: .7 }); } return this; }
	dia(z, x, label, col, off = 26) { const [X, Y] = this.at([z, x]), [, Y0] = this.at([z, 0]); this.p.line(X, Y, X + off, Y, col, 1, 'opacity=".5"').line(X + off, Y, X + off, Y0, col, 1.5).line(X + off - 5, Y, X + off + 5, Y, col, 1.5); this.p.text(X + off + 9, (Y + Y0) / 2 + 5, label, { fill: col, size: 16, weight: 700 }); return this; }
}
// First Z, coming from the right, where a profile (right to left) reaches radius x.
const zAt = (P, x) => { for (let i = 1; i < P.length; i++) if (P[i][1] >= x) { const [a, b] = [P[i - 1], P[i]]; return b[1] === a[1] ? b[0] : a[0] + (b[0] - a[0]) * (x - a[1]) / (b[1] - a[1]); } return P[P.length - 1][0]; };
const sheet = o => { const p = board({ compass: ['Z', 'X'], ...o }); return p; };
module.exports = { Lathe, zAt, sheet, rad };
