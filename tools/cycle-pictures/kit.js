// Shared look for the cycle pictures: Vision's colours, dashes, dots, arrows and grid.
const P = require('../../src/MetaPalette.js');
const C = { bg: '#111214', fg: '#d4d4d4', dim: '#9a9a9a', zero: '#6f6f6f', rapid: P.RAPID_COLOR, cut: P.CUT_COLOR, start: '#6A9955',
	Z: '#5b9df0', R: '#c98be0', Q: '#35cfc0', P: '#f28fb1', F: P.CUT_COLOR, I: '#35cfc0', J: '#8fd3f4', K: '#b9d36c', D: '#e8a87c', E: '#ffd98a', U: '#35cfc0', W: '#8fd3f4', A: '#8fd3f4', X: '#c98be0', edge: '#7d8d9c', insert: '#e6c76a', stop: '#ff5a5a', turn: '#7fd06a' };
const n = v => String(Math.round(v * 100) / 100);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
class Picture {
	constructor(w, h, title, desc) { Object.assign(this, { w, h, title, desc, out: [], defs: '', used: new Set() }); }
	add(s) { this.out.push(s); return this; }
	text(x, y, s, { size = 14, fill = C.fg, anchor = 'start', weight = 400, halo = true, opacity = 1 } = {}) {
		size = size < 16 ? Math.max(14, size + 1) : size;
		return this.add(`<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}"${opacity < 1 ? ` opacity="${opacity}"` : ''}${halo ? ` stroke="${C.bg}" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"` : ''}>${esc(s)}</text>`);
	}
	// Put something behind the moves already drawn.
	behind(s) { if (this.first === undefined) return this.add(s); this.out.splice(this.first, 0, s); this.first++; return this; }
	line(x1, y1, x2, y2, stroke, width = 1, extra = '') { return this.add(`<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`); }
	// A move as Vision draws it: rapid dashed 8,6, feed solid, arrowhead just before the end point.
	move(kind, pts, { gap = 5 } = {}) {
		this.used.add(kind); this.first ??= this.out.length;
		const col = kind === 'rapid' ? C.rapid : kind === 'hand' ? C.fg : C.cut, [a, b] = pts.slice(-2);
		const d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, tip = [b[0] - ux * gap, b[1] - uy * gap], s = 9;
		this.add(`<polyline points="${[...pts.slice(0, -1), [tip[0] - ux * s * .8, tip[1] - uy * s * .8]].map(p => p.map(n).join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="${kind === 'rapid' ? 'butt' : 'round'}"${kind === 'rapid' ? ' stroke-dasharray="8 6"' : kind === 'hand' ? ' stroke-dasharray="1 6"' : ''}/>`);
		return this.add(`<path d="M${n(tip[0])} ${n(tip[1])}L${n(tip[0] - ux * s - uy * s * .46)} ${n(tip[1] - uy * s + ux * s * .46)}L${n(tip[0] - ux * s + uy * s * .46)} ${n(tip[1] - uy * s - ux * s * .46)}Z" fill="${col}"/>`);
	}
	dot(x, y, { start = false, hollow = false, wide = 0 } = {}) {
		if (wide) this.used.add('wide');
		const f = start ? '#86c46f' : hollow ? C.bg : C.fg;
		return this.add(wide ? `<rect x="${n(x - wide / 2 - 4)}" y="${n(y - 4)}" width="${n(wide + 8)}" height="8" rx="4" fill="${f}" stroke="${hollow ? C.fg : C.bg}" stroke-width="1.5"/>`
			: `<circle cx="${n(x)}" cy="${n(y)}" r="${start ? 5.5 : 4.5}" fill="${f}" stroke="${hollow ? C.fg : C.bg}" stroke-width="1.5"/>`);
	}
	step(x, y, num, kind) {
		const col = kind === 'rapid' ? C.rapid : kind === 'feed' ? C.cut : kind === 'wait' ? C.P : C.fg;
		return this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="10.5" fill="${C.bg}" stroke="${col}" stroke-width="1.5"/>`).text(x, y + 4.7, num, { size: 13, anchor: 'middle', weight: 700, halo: false });
	}
	// The wait, called by its word in the code line, with its step number in front.
	wait(x, y, word = 'P', num) {
		this.used.add('P'); this.waitWord = word; if (num) this.step(x - 13, y, num, 'wait');
		return this.text(num ? x + 4 : x, y + 5.5, word, { fill: C.P, size: 16, weight: 700, anchor: num ? 'start' : 'middle' });
	}
	level(y, x1, x2, label, col, sub) {
		this.line(x1, y, x2, y, col, 1, 'stroke-dasharray="6 5" opacity=".6"');
		this.text(x1 - 10, y + 5, label, { fill: col, anchor: 'end', size: 15, weight: 700 });
		return sub ? this.text(x1 - 10, y + 20, sub, { fill: C.dim, anchor: 'end', size: 12 }) : this;
	}
	// A dimension: thin line, end ticks, its word beside it.
	dimV(x, y1, y2, label, col, side = 1) {
		this.line(x, y1, x, y2, col, 1.5).line(x - 5, y1, x + 5, y1, col, 1.5).line(x - 5, y2, x + 5, y2, col, 1.5);
		return this.text(x + side * 10, (y1 + y2) / 2 + 5, label, { fill: col, size: 16, weight: 700, anchor: side > 0 ? 'start' : 'end' });
	}
	dimH(y, x1, x2, label, col, dy = -8) {
		this.line(x1, y, x2, y, col, 1.5).line(x1, y - 5, x1, y + 5, col, 1.5).line(x2, y - 5, x2, y + 5, col, 1.5);
		return this.text((x1 + x2) / 2, y + dy, label, { fill: col, size: 16, weight: 700, anchor: 'middle' });
	}
	same(x1, y1, x2, y2) { return this.line(x1, y1, x2, y2, C.dim, 1, 'stroke-dasharray="2 4" opacity=".85"'); }
	compass(x, y, h, v) {
		return this.line(x, y, x + 30, y, C.fg, 1).line(x, y, x, y - 30, C.fg, 1).text(x + 35, y + 4, '+' + h, { size: 12, weight: 600 }).text(x, y - 35, '+' + v, { size: 12, weight: 600, anchor: 'middle' });
	}
	code(x, y, words) {
		return this.add(`<text x="${x}" y="${y}" font-size="18" xml:space="preserve">${words.map(([w, col]) => `<tspan fill="${col || C.fg}"${col ? ' font-weight="700"' : ''}>${esc(w)}</tspan>`).join(' ')}</text>`);
	}
	spindle(x, y, on) {
		this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="11" fill="${C.bg}" stroke="none"/>`);
		return on ? this.add(`<path d="M${n(x + 7.5)} ${n(y - 2.7)}A8 8 0 1 1 ${n(x - 2.7)} ${n(y - 7.5)}" fill="none" stroke="${C.turn}" stroke-width="2"/><path d="M${n(x + 4)} ${n(y - 9.3)}l-7.6 -2.7l2.4 7.8z" fill="${C.turn}"/>`)
			: this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="8" fill="none" stroke="${C.stop}" stroke-width="2"/><line x1="${n(x)}" y1="${n(y)}" x2="${n(x - 8)}" y2="${n(y)}" stroke="${C.stop}" stroke-width="2"/>`);
	}
	legend(y, items) {
		let x = 122;
		for (const [kind, label] of items) {
			if (kind === 'rapid' || kind === 'feed') { this.line(x, y - 5, x + 30, y - 5, kind === 'rapid' ? C.rapid : C.cut, 2.25, kind === 'rapid' ? 'stroke-dasharray="8 6"' : ''); x += 38; }
			else if (kind === 'wide') { this.dot(x + 14, y - 5, { wide: 20 }); x += 38; }
			else { this.spindle(x + 10, y - 5, kind === 'on'); x += 26; }
			this.text(x, y, label, { size: 13, fill: C.fg, halo: false }); x += label.length * 7.8 + 26;
		}
		return this;
	}
	// Everything drawn inside fn becomes one named group, so an SVG editor can pick it as a whole.
	group(name, fn, extra = '') { this.add(`<g id="${name}-${this.gid = (this.gid || 0) + 1}" ${extra}>`); fn(); return this.add('</g>'); }
	path(d, { fill = 'none', stroke = 'none', width = 1.5, dash = '', op = 1, extra = '' } = {}) {
		return this.add(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}${op < 1 ? ` opacity="${op}"` : ''} ${extra}/>`);
	}
	// A small arrowhead part-way along a long path, to show its direction.
	arrow(kind, a, b, t = .5) {
		const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, p = [a[0] + (b[0] - a[0]) * t + ux * 4.5, a[1] + (b[1] - a[1]) * t + uy * 4.5], q = 9;
		return this.path(`M${n(p[0])} ${n(p[1])}L${n(p[0] - ux * q - uy * q * .46)} ${n(p[1] - uy * q + ux * q * .46)}L${n(p[0] - ux * q + uy * q * .46)} ${n(p[1] - uy * q - ux * q * .46)}Z`, { fill: kind === 'rapid' ? C.rapid : C.cut });
	}
	// Small signs: spindle turning either way, stopped, stopped at its fixed angle, waiting, moved by hand.
	sign(kind, x, y) {
		this.used.add(kind);
		if (kind === 'P') return this.text(x, y + 5.5, 'P', { fill: C.P, size: 16, weight: 700, anchor: 'middle' });
		if (kind === 'on' || kind === 'off') return this.spindle(x, y, kind === 'on');
		if (kind === 'ccw') { this.add(`<g transform="translate(${n(2 * x)} 0) scale(-1 1)">`); this.spindle(x, y, true); return this.add('</g>'); }
		this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="11" fill="${C.bg}"/>`);
		if (kind === 'm5') return this.add(`<circle cx="${n(x)}" cy="${n(y)}" r="8" fill="none" stroke="${C.stop}" stroke-width="2"/><rect x="${n(x - 3)}" y="${n(y - 3)}" width="6" height="6" fill="${C.stop}"/>`);
		if (kind === 'wait') return this.add(`<path d="M${n(x - 3.5)} ${n(y - 6)}v12M${n(x + 3.5)} ${n(y - 6)}v12" stroke="${C.fg}" stroke-width="3"/>`);
		if (kind === 'cool') return this.add(`<path d="M${n(x)} ${n(y - 8)}c4 6 6 8 6 11a6 6 0 0 1 -12 0c0 -3 2 -5 6 -11z" fill="#4fb3e8"/>`);
		return this;
	}
	waitWidth() { return (this.waitWord || 'P').length * 9 + 14; }
	// Legend rows for whatever the picture used, wrapped to fit.
	key(y, extra = {}) {
		const words = { rapid: 'rapid', feed: 'feed', wide: 'one point, drawn wide', P: 'wait', on: 'spindle turning', ccw: 'spindle reversed', m5: 'spindle stopped', off: 'spindle stopped at its fixed angle', wait: 'program waits', hand: 'moved by hand', cool: 'coolant', cut: 'cut away', ...extra };
		const items = Object.keys(words).filter(k => this.used.has(k) && words[k]), rows = [[]]; let x = 0;
		for (const k of items) { const w = (k === 'P' ? this.waitWidth() : 'rapid feed hand wide'.includes(k) ? 38 : 26) + words[k].length * 7.8 + 24; if (x + w > this.w - 130) { rows.push([]); x = 0; } rows[rows.length - 1].push([k, words[k]]); x += w; }
		rows.forEach((r, i) => { let X = 122; const Y = y + i * 24; for (const [k, label] of r) {
			if (k === 'rapid' || k === 'feed') { this.line(X, Y - 5, X + 30, Y - 5, k === 'rapid' ? C.rapid : C.cut, 2.25, k === 'rapid' ? 'stroke-dasharray="8 6"' : ''); X += 38; }
			else if (k === 'hand') { this.line(X, Y - 5, X + 30, Y - 5, C.fg, 2.25, 'stroke-dasharray="1 6" stroke-linecap="round"'); X += 38; }
			else if (k === 'wide') { this.dot(X + 14, Y - 5, { wide: 20 }); X += 38; }
			else if (k === 'cut') { this.add(`<rect x="${X + 2}" y="${Y - 12}" width="16" height="13" fill="${C.cut}" opacity=".34"/>`); X += 26; }
			else if (k === 'P') { this.text(X, Y, this.waitWord || 'P', { fill: C.P, size: 16, weight: 700, halo: false }); X += this.waitWidth(); }
			else { this.sign(k, X + 9, Y - 5); X += 26; }
			this.text(X, Y, label, { size: 13, halo: false }); X += label.length * 7.8 + 24;
		} });
		this.h = Math.max(this.h, y + (rows.length - 1) * 24 + 16); return this;
	}
	svg() {
		const g = []; for (let x = 40; x < this.w; x += 40) g.push(`M${x} 0V${this.h}`); for (let y = 40; y < this.h; y += 40) g.push(`M0 ${y}H${this.w}`);
		return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}" role="img" aria-labelledby="t d" font-family="Consolas, 'Cascadia Mono', Menlo, monospace"><title id="t">${esc(this.title)}</title><desc id="d">${esc(this.desc)}</desc>`
			+ `<defs><linearGradient id="steel" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#434951"/><stop offset=".32" stop-color="#a9b1bc"/><stop offset=".6" stop-color="#757d88"/><stop offset="1" stop-color="#353a41"/></linearGradient><linearGradient id="part" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#36434f"/><stop offset="1" stop-color="#232b33"/></linearGradient><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff"/></linearGradient>${this.defs || ''}</defs>`
			+ `<rect width="${this.w}" height="${this.h}" rx="10" fill="${C.bg}"/><path d="${g.join('')}" stroke="#969696" stroke-opacity=".09" fill="none"/>\n${this.out.join('\n')}\n</svg>\n`;
	}
}
module.exports = { Picture, C, n };
