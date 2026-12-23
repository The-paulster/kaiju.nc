// Draws a hole cycle from the side: the same hole at each stage, moves side by side, levels, labels and signs.
// Heights are in mm (Z0 = part top). Moves are written "kind lane:from>to#step", for example "r-1:14>3#1 f-1:3>-6#2".
// Signs are written "kind", "kind@height" or "kind@height@across", with "#3" after the kind for a pink step circle in front ("P#3@-26.5@-78").
// kind: r rapid, f feed. lane: -1 left, 0 middle, 1 right (15 px each); "0,1:-24>-24" moves sideways. "#4@-10" puts the step number at that height.
const { Picture, C, n } = require('./kit');
const TAN = Math.tan(31 * Math.PI / 180);
module.exports = o => {
	const S = o.s || 9, topZ = o.top ?? 14, Y0 = 122, y = z => Y0 + (topZ - z) * S, bottom = o.bottom ?? -30, base = y(o.floor ?? bottom);
	const pic = new Picture(960, 584, o.title, o.desc), k = o.stages.length;
	const cx = o.cx || { 1: [510], 2: [352, 672], 3: [262, 502, 742], 4: [222, 412, 602, 792], 5: [203, 354, 505, 656, 807] }[k], half = o.half || { 1: 190, 2: 128, 3: 100, 4: 82, 5: 68 }[k], x1 = 122, x2 = o.x2 || 852;
	pic.compass(44, 74, 'X', 'Z').code(122, 50, words(o.code, o.col));
	const shape = (x, [r, z, kind = 'cone'], top = 0) => {
		const c = kind === 'cone' ? r * TAN : 0;
		if (kind === 'thru') return `M${n(x - r)} ${n(y(top))}V${n(y(bottom))}H${n(x + r)}V${n(y(top))}Z`;
		if (kind === 'v') return `M${n(x - r)} ${n(y(top))}L${x} ${n(y(z))}L${n(x + r)} ${n(y(top))}Z`;
		if (kind === 'taper') return `M${n(x - r - (z - top) * -S * .6)} ${n(y(top))}L${n(x - r)} ${n(y(z))}H${n(x + r)}L${n(x + r + (z - top) * -S * .6)} ${n(y(top))}Z`;
		return c ? `M${n(x - r)} ${n(y(top))}V${n(y(z) - c)}L${x} ${n(y(z))}L${n(x + r)} ${n(y(z) - c)}V${n(y(top))}Z` : `M${n(x - r)} ${n(y(top))}V${n(y(z))}H${n(x + r)}V${n(y(top))}Z`;
	};
	const threads = (x, r, z, d = 5.5) => { let s = ''; for (const q of [-1, 1]) for (let a = y(0) + 1; a + 9 <= y(z); a += 9) s += `M${n(x + q * r)} ${n(a)}L${n(x + q * (r + d))} ${n(a + 4.5)}L${n(x + q * r)} ${n(a + 9)}Z`; return s; };
	o.stages.forEach((s, i) => {
		const x = cx[i];
		pic.group('part', () => {
			if (s.solid !== false) pic.path(`M${x - half} ${y(0)}h${half * 2}V${n(y(bottom))}h${-half * 2}Z`, { fill: 'url(#part)' }).path(`M${x - half} ${y(0)}h${half * 2}`, { stroke: C.edge });
			for (const h of s.hole || []) pic.path(shape(x, h), { fill: C.bg, stroke: C.edge });
			for (const h of s.hole || []) pic.path(shape(x, h, .15), { fill: C.bg });
			if (s.cut) { pic.path(shape(x, s.cut), { fill: C.bg, stroke: C.edge }).path(shape(x, s.cut, .15), { fill: C.bg }); pic.path(shape(x, s.cut) + (s.was || []).map(h => shape(x, h)).join(''), { fill: C.cut, op: .34, extra: 'fill-rule="evenodd"' }); pic.used.add('cut'); }
			if (s.thread) pic.path(threads(x, s.thread[0], s.thread[1]), { fill: C.bg, stroke: C.edge, width: 1 });
			if (s.threadCut) { pic.path(threads(x, s.threadCut[0], s.threadCut[1]), { fill: C.cut, op: .75 }); pic.used.add('cut'); }
			if (s.part) s.part(pic, x, y, S);
		});
		for (const t of s.tool ? (Array.isArray(s.tool[0]) ? s.tool : [s.tool]) : []) tool(pic, x, y, t, `${i}`);
	});
	pic.group('levels', () => { for (const [z, label, col, sub] of [...(o.levels || [[topZ, 'start', 'dim', 'height'], [3, 'R', 'R'], [0, 'Z0', 'dim', 'part top'], [-24, 'Z', 'Z']]), ...(o.lv || [])]) pic.level(y(z), x1, x2, label, C[col] || C.fg, sub); });
	const dots = []; let prev;
	pic.group('moves', () => o.stages.forEach((s, i) => {
		const x = cx[i], L = a => x + a * 15; let last;
		for (const m of (s.m || '').split(' ').filter(Boolean)) {
			const q = /^([rfh])(-?[\d.]+)(?:,(-?[\d.]+))?:(-?[\d.]+)>(-?[\d.]+)(?:#(\w+)(?:@(-?[\d.]+))?(?:\/(-?\d+))?)?$/.exec(m); if (!q) throw new Error(`${o.title}: ${m}`);
			const kind = { r: 'rapid', f: 'feed', h: 'hand' }[q[1]], a = +q[2], b = q[3] === undefined ? a : +q[3], z0 = +q[4], z1 = +q[5];
			if (last && last.z === z0 && last.a !== a) { dots.push([(L(last.a) + L(a)) / 2, y(z0), { wide: Math.abs(L(last.a) - L(a)) }]); }
			else if (!last && prev && i && prev.z === z0) { pic.same(prev.x + 10, y(z0), L(a) - 10, y(z0)); dots.push([L(a), y(z0)]); }
			else dots.push([L(a), y(z0), { start: !i && !last && !s.noStart }]);
			pic.move(kind, [[L(a), y(z0)], [L(b), y(z1)]]);
			if (q[6]) { const side = q[8] !== undefined ? x + +q[8] : z0 === z1 ? (L(a) + L(b)) / 2 : (a < 0 || (a === 0 && s.left)) ? x - (s.off || 56) : x + (s.off || 53); pic.step(side, q[7] !== undefined ? y(+q[7]) : z0 === z1 ? y(z0) - 18 : (y(z0) + y(z1)) / 2, q[6], kind); }
			last = { a: b, z: z1, x: L(b) }; dots.push([L(b), y(z1)]);
		}
		if (last) prev = last;
	}));
	const wide = dots.filter(d => d[2]?.wide); pic.group('points', () => { dots.filter(d => !d[2]?.wide && !wide.some(w => w[1] === d[1] && Math.abs(w[0] - d[0]) <= w[2].wide / 2 + 1)).sort((a, b) => (a[2]?.start ? 1 : 0) - (b[2]?.start ? 1 : 0)).forEach(d => pic.dot(...d)); wide.forEach(d => pic.dot(...d)); });
	pic.group('labels', () => o.stages.forEach((s, i) => {
		const x = cx[i];
		// The wait is called by its word in the code line (o.wait).
		const long = kind => kind === 'P' ? (o.wait || 'P').length * 9 : 18, put = ({ kind, num, dx }, X, Y) => { if (num) pic.step(X + (dx ? +dx : -long(kind) / 2 - 16), Y, num, 'wait'); if (kind === 'P') pic.wait(X, Y, o.wait); else pic.sign(kind, X, Y); };
		const at = {}; for (const b of (s.signs || '').split(' ').filter(Boolean)) { const [, kind, num, dx, z, X] = /^(\w+)(?:#(\w+)(?:\/(-?\d+))?)?(?:@(-?[\d.]+)(?:@(-?[\d.]+))?)?$/.exec(b); if (X) put({ kind, num, dx }, x + +X, y(+z)); else (at[z ?? 'low'] ??= []).push({ kind, num, dx }); }
		for (const [z, list] of Object.entries(at)) {
			const wide = g => long(g.kind) + (g.num ? 27 : 0), gap = 10; let X = x - (list.reduce((a, g) => a + wide(g), 0) + gap * (list.length - 1)) / 2;
			list.forEach((g, j) => { if (z !== 'low') return put(g, x + (s.signX || 50) + j * 26, y(+z)); X += wide(g); put(g, X - long(g.kind) / 2, y(s.low ?? -24) + (s.lowGap || 27)); X += gap; });
		}
		for (const [dx, z, num, kind] of s.pins || []) pic.step(x + dx, y(z), num, kind);
		for (const d of [].concat(s.d || [])) { const [, label, z0, z1, off, key] = /^(.*):(-?[\d.]+)>(-?[\d.]+)(?:@(-?\d+))?(?:!(\w+))?$/.exec(d), X = x + +(off || 78); pic.dimV(X, y(+z0), y(+z1), label.replace(/_/g, ' '), C[key || label[0]] || C.fg, X < x ? -1 : 1); }
		for (const [z0, z1, label = 'd', side = -1, key] of s.gap || []) pic.line(x + side * 82, y(z0), x + side * 38, y(z0), C.dim, 1).line(x + side * 82, y(z1), x + side * 38, y(z1), C.dim, 1).text(x + side * 86, (y(z0) + y(z1)) / 2 + 5, label, { size: 16, weight: 700, fill: C[key] || C.fg, anchor: side < 0 ? 'end' : 'start' });
		// A word of the code line beside the move it belongs to.
		for (const [dx, z, t, key, anchor = 'start'] of s.tag || []) pic.text(x + dx, y(z) + 5.5, t, { size: 16, weight: 700, fill: C[key] || C.fg, anchor });
		for (const [dx, z, t, key, anchor = 'start'] of s.txt || []) t.split('|').forEach((q, j) => pic.text(x + dx, y(z) + 5 + j * 16, q, { size: 13, fill: C[key] || C.fg, anchor }));
		if (s.cap) s.cap.split('|').forEach((t, j) => pic.text(x, base + 21 + j * 17, t, { anchor: 'middle', size: 14, fill: C.dim, halo: false }));
	}));
	for (const [z, ...t] of o.right || [[topZ, 'G98 ends', 'up here'], [3, 'G99 ends', 'here']]) t.forEach((q, j) => pic.text(x2 + 8, y(z) + 5 + j * 15, q, { size: 13 }));
	if (o.extra) o.extra(pic, cx, y, S);
	const capRows = Math.max(...o.stages.map(s => (s.cap || '').split('|').length));
	pic.h = 0; pic.key((o.keyY || base + 52) + (capRows - 1) * 17, o.key); return pic;
};
const words = module.exports.words = (code, col = {}) => code.split(' ').filter(Boolean).map(w => { const [t, k] = w.split('|'), c = k ?? col[t[0]] ?? (/^[ZRQPF]-?[\d.]/.test(t) ? t[0] : ''); return [t.replace(/_/g, ' '), C[c] || (k === 'dim' ? C.dim : null)]; });
let id = 0;
function tool(pic, x, y, [kind, z, a = {}]) {
	const r = a.r || 31, X = x + (a.dx || 0) * 15, t = y(z) - 1, len = a.len || (kind === 'bar' ? 300 : 0), top = Math.max(a.top || 82, len ? t - len : 0), g = `t${++id}`; let d = '', more = '';
	pic.defs += `<linearGradient id="f${g}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${a.fade || .45}" stop-color="#fff"/></linearGradient><mask id="${g}"><rect x="${n(X - 130)}" y="${n(top)}" width="260" height="${n(t - top + 30)}" fill="url(#f${g})"/></mask>`;
	const flute = (step, lean, w = 4) => { let f = ''; for (let q = t - r * TAN - 6; q > top; q -= step) f += `M${n(X + r)} ${n(q)}C${n(X + r * .3)} ${n(q - lean * .2)} ${n(X - r * .3)} ${n(q - lean * .8)} ${n(X - r)} ${n(q - lean)}`; return `<path d="${f}" stroke="#15171a" stroke-width="${w}" fill="none" opacity=".55"/>`; };
	if (kind === 'drill') { d = `M${n(X - r)} ${top}V${n(t - r * TAN)}L${X} ${n(t)}L${n(X + r)} ${n(t - r * TAN)}V${top}Z`; more = flute(46, 38); }
	else if (kind === 'spot') { d = `M${n(X - r)} ${top}V${n(t - r)}L${X} ${n(t)}L${n(X + r)} ${n(t - r)}V${top}Z`; more = flute(80, 60); }
	else if (kind === 'gun') { d = `M${n(X - r)} ${top}V${n(t - r * .35)}L${n(X - r * .35)} ${n(t)}L${n(X + r)} ${n(t - r * .5)}V${top}Z`; more = `<path d="M${n(X + r * .15)} ${top}V${n(t - 4)}" stroke="#15171a" stroke-width="5" opacity=".6"/>`; }
	else if (kind === 'mill') { d = `M${n(X - r)} ${top}V${n(t)}H${n(X + r)}V${top}Z`; more = flute(40, 44); }
	else if (kind === 'ream') { d = `M${n(X - r)} ${top}V${n(t - 6)}l6 6H${n(X + r - 6)}l6 -6V${top}Z`; more = `<path d="M${n(X - r * .4)} ${top}V${n(t - 2)}M${n(X + r * .4)} ${top}V${n(t - 2)}" stroke="#15171a" stroke-width="3" opacity=".5"/>`; }
	else if (kind === 'tap' || kind === 'tmill') { const th = a.th || (kind === 'tap' ? 96 : 54), s = r * .62, p = 9, k = Math.floor(th / p); let l = '', q = ''; for (let i = 0; i < k; i++) { l += `L${n(X - r)} ${n(t - 6 - i * p)}L${n(X - r + 5)} ${n(t - 6 - i * p - p / 2)}`; q = `L${n(X + r - 5)} ${n(t - 6 - i * p - p / 2)}L${n(X + r)} ${n(t - 6 - i * p)}` + q; } const e = n(t - 6 - k * p); d = `M${n(X - r + 7)} ${n(t)}${l}L${n(X - s)} ${e}V${top}H${n(X + s)}V${e}${q}L${n(X + r - 7)} ${n(t)}Z`; more = `<path d="M${n(X)} ${e}V${n(t - 3)}" stroke="#15171a" stroke-width="6" opacity=".5"/>`; }
	else if (kind === 'bar') { const s = a.s || r * .42, q = a.side || -1; d = `M${n(X - s)} ${top}V${n(t - 3)}H${n(X + s)}V${top}Z`; more = `<path d="M${n(X)} ${n(t - 20)}H${n(X + q * (r - 14))}V${n(t - 7)}H${n(X)}Z" fill="#7d848e"/><path d="M${n(X + q * r)} ${n(t)}h${-q * 21}l${q * 4} -12h${q * 12}z" fill="${C.insert}"/>`; }
	else if (kind === 'custom') { d = a.d(X, t, top); more = a.more ? a.more(X, t, top) : ''; }
	pic.add(`<g id="tool-${g}" mask="url(#${g})" opacity="${a.op || .62}"><path d="${d}" fill="url(#steel)"/>${more}</g>`);
}
module.exports.tool = tool;
