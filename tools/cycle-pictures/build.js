// Writes every picture and page of codex/canned-cycles/library: node tools/cycle-pictures/build.js [part of an id to build only those].
// An SVG or page you changed by hand is kept; run with --force to write it again from the source here.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
// --out <folder> writes there instead and leaves the Codex alone, to look at a change first.
const root = path.join(__dirname, '..', '..'), args = process.argv.slice(2), preview = args.includes('--out') ? args.splice(args.indexOf('--out'), 2)[1] : '', out = preview || path.join(root, 'codex', 'canned-cycles', 'library'), force = args.includes('--force') || !!preview, only = args.filter(a => !a.startsWith('--'));
const M = require('./makers'), state = path.join(__dirname, 'built.json'), built = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {};
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12), kept = [], warn = [];
const GROUPS = { holes: 'Holes', threads: 'Milled threads', patterns: 'Hole patterns', milling: 'Pockets, slots, faces and outlines', turning: 'Turning and grooving', threading: 'Threads on a lathe', grinding: 'Grinding' };
// Git may check files out with Windows line ends; that isn't a change.
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const write = (file, text) => { const f = path.join(out, file), was = fs.existsSync(f) ? read(f) : null; if (was !== null && !force && built[file] && hash(was) !== built[file]) { kept.push(file); return; } if (was !== text) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); } built[file] = hash(text); };
// KAIJU's own cycles that each picture shows (kaiju.json), linked both ways.
const shown = Object.entries(require('./kaiju.json')), cycles = new Map(require('../../src/MetaCannedCycles').CANNED_CYCLES.map(c => [c.id, c])), { getCycleCodexPage } = require('./pagePaths');
const inKaiju = (group, id) => shown.filter(([, pictures]) => pictures.includes(`${group}/${id}`)).map(([cycle]) => cycles.get(cycle)).map(c => `[${c.label}](../../${getCycleCodexPage(c.id).replace('canned-cycles/', '')}) \`G${c.commonCode}\``);
// Pages that say why KAIJU can't draw a control's cycle yet, with the pictures of it and the code each has there.
const unsupported = Object.entries(require('./unsupported.json')), codexText = file => read(path.join(root, 'codex', 'canned-cycles', file)), titleOf = file => codexText(file).split('\n')[0].slice(2);
const notInKaiju = style => unsupported.filter(([, pictures]) => pictures[style]).map(([file, pictures]) => `[${titleOf(`${file}.md`)}](../../${file}.md) \`${pictures[style]}\``);
const all = fs.readdirSync(path.join(__dirname, 'cycles')).filter(f => f.endsWith('.js')).sort().flatMap(f => require('./cycles/' + f));
const row = (e, m) => { const [head, detail = ''] = m.split('|'), [key, ...rest] = head.split(' '), text = rest.join(' '), [codes, page] = text.split('@'), r = M.ref(key, codes, page); if (!r.page) warn.push(`${e.id}: no page for ${head}`); return { name: M.name(key), code: codes === '-' ? '' : codes.split('; ').map(c => /^[A-Z]*\d|^[A-Z][a-zA-Z]+\d*$|^\d/.test(c) ? `\`${c}\`` : c).join(', '), detail, page: r.page, doc: r.doc }; };
const page = e => {
	const rows = e.makers.map(m => row(e, m)), det = rows.some(r => r.detail), t = [`# ${e.title}`, '', '[All pictures](../README.md) | [Canned cycle Codex](../../README.md)', '', `![${e.desc}](${e.id}.svg)`, ''];
	if (e.cap) t.push(`*${e.cap}*`, '');
	if (e.steps?.length) t.push(...e.steps.map((s, i) => `${i + 1}. ${s}`), ''); if (e.lead) t.push(e.lead, ''); if (e.ways) t.push(...e.ways.map(s => `- ${s}`), ''); if (e.text) t.push(...[].concat(e.text).flatMap(x => [x, '']));
	const own = inKaiju(e.dir, e.id); if (own.length) t.push(`**In KAIJU:** ${own.join(', ')}`, '');
	const missing = notInKaiju(`${e.dir}/${e.id}`); if (missing.length) t.push(`**Not supported in KAIJU yet, and why:** ${missing.join(', ')}`, '');
	t.push('## Known to use this style', '', `| Control | Code |${det ? ` ${e.head || 'Details'} |` : ''} Where it's described |`, `| --- | --- |${det ? ' --- |' : ''} --- |`, ...rows.map(r => `| ${r.name} | ${r.code} |${det ? ` ${r.detail} |` : ''} ${r.page} |`), '');
	if (e.close) t.push(`**Close, but a variation of its own:** ${e.close}`, ''); if (e.unsure) t.push(`**Not shown as fact:** ${e.unsure}`, '');
	t.push(`Drawn by KAIJU ${e.from || 'from the description in'} ${e.src || `${rows[0].doc}, ${rows[0].page.replace(/^(Cycles|Job Planning), /, '')}`}. [All manuals](../manuals.md)`, ''); return t.join('\n');
};
const seen = new Set(); let count = 0;
for (const e of all) {
	if (seen.has(e.id)) warn.push(`${e.id} twice`); seen.add(e.id);
	if (only.length && !only.some(a => e.id.includes(a) || e.dir === a)) continue;
	try { const pic = e.draw(e); write(`${e.dir}/${e.id}.svg`, typeof pic === 'string' ? pic : pic.svg()); write(`${e.dir}/${e.id}.md`, page(e)); count++; } catch (x) { warn.push(`${e.id}: ${x.stack.split('\n').slice(0, 3).join(' ')}`); }
}
write('README.md', ['# Canned cycles, drawn by KAIJU', '', '[Canned cycle Codex](../README.md) | [KAIJU Codex](../../README.md)', '', `${all.length} styles of canned cycle, each with a picture, its steps and the makers known to use it. The moves come from the makers' [manuals](manuals.md); the drawings are KAIJU's own. A page here says how a control works, not that KAIJU simulates it: the pages under **In KAIJU** say that.`, '', ...Object.entries(GROUPS).flatMap(([d, name]) => { const l = all.filter(e => e.dir === d); return l.length ? [`## ${name}`, '', ...l.map(e => `- [${e.title}](${d}/${e.id}.md)`), ''] : []; })].join('\n'));
write('manuals.md', M.manuals());
// Each cycle's own page shows the first of its pictures, unless it links them itself (a page for several cycles). The copy sits beside the page, because VS Code's
// preview loads pictures only from there.
if (!preview) {
	const pages = [...shown.map(([cycle, pictures]) => [getCycleCodexPage(cycle).replace('canned-cycles/', ''), pictures]), ...unsupported.map(([file, pictures]) => [`${file}.md`, Object.keys(pictures)])];
	for (const [file, pictures] of pages) {
		if (!/\*\*(?:Picture|Steps) and makers:\*\* /.test(codexText(file))) continue;
		const styles = pictures.map(p => all.find(e => `${e.dir}/${e.id}` === p)), image = `${styles[0].id}.svg`, f = path.join(out, '..', file), was = read(f);
		write(`../${path.posix.dirname(file)}/${image}`, read(path.join(out, `${pictures[0]}.svg`)));
		const text = was.replace(/(?:!\[[^\]]*\]\([^)]*\.svg\)\n\n)?\*\*(?:Picture|Steps) and makers:\*\* .*/, () => `![${styles[0].desc}](${image})\n\n**Steps and makers:** ${styles.map((e, i) => `[${e.title}](../../library/${pictures[i]}.md)`).join(', ')}`);
		if (!text.includes(`(${image})`)) warn.push(`${file}: no line for its picture`); else if (text !== was) fs.writeFileSync(f, text);
	}
	write('../make-your-own.svg', require('./own')().svg());
}
if (!preview) fs.writeFileSync(path.join(__dirname, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Canned cycles, drawn by KAIJU</title><style>body{background:#0b0c0d;color:#d4d4d4;font:15px/1.5 Consolas,Menlo,monospace;margin:0;padding:24px}h1{font-size:22px;margin:0 0 12px}h2{font-size:17px;margin:32px 0 12px;color:#9a9a9a}input{background:#111214;color:#d4d4d4;border:1px solid #444;border-radius:6px;padding:8px 12px;font:inherit;width:min(460px,90%)}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:18px}a{color:inherit;text-decoration:none;display:block}a:hover{color:#ffd500}img{width:100%;display:block;margin-bottom:6px}small{color:#9a9a9a;display:block}</style><h1>Canned cycles, drawn by KAIJU</h1><input id="q" placeholder="Find a code, a maker or a word" autofocus>${Object.entries(GROUPS).map(([d, name]) => { const l = all.filter(e => e.dir === d); return l.length ? `<section><h2>${name} (${l.length})</h2><div class="g">${l.map(e => { const who = [...new Set(e.makers.map(m => M.name(m.split(' ')[0])))].join(', '), codes = e.makers.map(m => m.split('|')[0].split(' ').slice(1).join(' ').split('@')[0]).join(' '); return `<a href="../../codex/canned-cycles/library/${d}/${e.id}.svg" data-t="${`${e.title} ${who} ${codes}`.toLowerCase().replace(/"/g, '')}"><img loading="lazy" src="../../codex/canned-cycles/library/${d}/${e.id}.svg" alt=""><b>${e.title}</b><small>${who}</small></a>`; }).join('\n')}</div></section>` : ''; }).join('\n')}<script>const q=document.getElementById('q');q.oninput=()=>{const w=q.value.toLowerCase().split(/\\s+/).filter(Boolean);document.querySelectorAll('section').forEach(s=>{let any=0;s.querySelectorAll('a').forEach(a=>{const ok=w.every(x=>a.dataset.t.includes(x));a.hidden=!ok;a.style.display=ok?'':'none';any+=ok});s.style.display=any?'':'none'})}</script>\n`);
if (!preview) fs.writeFileSync(state, JSON.stringify(built, null, '\t') + '\n');
console.log(`${count} built, ${all.length} in all${kept.length ? `; kept your edited ${kept.join(', ')}` : ''}`); if (warn.length) console.log(warn.join('\n'));
