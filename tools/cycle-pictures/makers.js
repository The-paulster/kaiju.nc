// Who makes each control, which manual was read, and where each cycle is described in it.
// pages.json lists the manual page of every code, by the page number in the PDF file.
const pages = require('./pages.json');
const D = {
	fm: ['FANUC', 'fanuc-mill', 'FANUC 0i-F mill manual, B-64604EN-2/01', p => `p. ${p - 14}`], fl: ['FANUC lathe', 'fanuc-lathe', 'FANUC 0i-F lathe manual, B-64604EN-1/01', p => `p. ${p - 14}`], fg: ['FANUC MANUAL GUIDE i', 'fanuc-manual-guide-i', 'FANUC MANUAL GUIDE i manual, B-63874EN/05', p => `p. ${p - 22}`],
	hm: ['Haas', 'haas-mill', 'Haas mill operator\'s manual, NGC, 2022', p => `p. ${p - 22}`], hl: ['Haas lathe', 'haas-lathe', 'Haas lathe operator\'s manual, NGC, 2022', p => `p. ${p - 22}`],
	mm: ['Mitsubishi', 'mitsubishi-mill', 'Mitsubishi M800/M80 mill manual, IB-1501277-T', p => `p. ${p - 19}`], ml: ['Mitsubishi lathe', 'mitsubishi-lathe', 'Mitsubishi M800/M80 lathe manual, IB-1501275-U', p => `p. ${p - 19}`],
	mz: ['Mazak', 'mazak', 'Mazak Mazatrol Matrix EIA/ISO manual, H740PB0030E', p => `p. 14-${p - 259}`],
	sc: ['Siemens', 'siemens-cycles', 'Siemens Cycles manual, 11/2006', p => `Cycles, p. ${p}`], sj: ['Siemens', 'siemens-job-planning', 'Siemens Job Planning manual, 03/2013', p => `Job Planning, p. ${p}`], si: ['Siemens, ISO mode', 'siemens-iso-milling', 'Siemens ISO Milling manual, 04/2007', p => `PDF p. ${p}`],
	ht: ['Heidenhain', 'heidenhain-tnc640', 'Heidenhain TNC 640 cycles manual, 10/2022', p => `p. ${p}`], hp: ['Heidenhain CNC PILOT', 'heidenhain-cnc-pilot', 'Heidenhain CNC PILOT 640 manual, 12/2019', p => `p. ${p}`],
	hu: ['Hurco', 'hurco', 'Hurco WinMax mill manual, 704-0116-501', p => `PDF p. ${p}`], sm: ['Syntec', 'syntec-mill', 'Syntec mill programming manual 8.20', p => `PDF p. ${p}`], sl: ['Syntec lathe', 'syntec-lathe', 'Syntec lathe programming guide', p => `PDF p. ${p}`],
	cm: ['Centroid', 'centroid-mill', 'Centroid mill G and M codes', p => `PDF p. ${p}`], cl: ['Centroid lathe', 'centroid-lathe', 'Centroid lathe G and M codes', p => `PDF p. ${p}`],
	m4: ['Mach4', 'mach4-mill', 'Mach4 mill G-code manual', p => `PDF p. ${p}`], m4l: ['Mach4 lathe', 'mach4-lathe', 'Mach4 lathe G-code manual', p => `PDF p. ${p}`],
	lc: ['LinuxCNC', 'linuxcnc', 'LinuxCNC G-code reference', () => 'web page'], to: ['Tormach', 'tormach', 'Tormach canned cycles page', () => 'web page'], gr: ['grblHAL', 'grblhal', 'grblHAL wiki', () => 'web page'], ma: ['MASSO', 'masso', 'MASSO G-code list', () => 'web page'],
	an: ['Anilam', 'anilam', 'Anilam 6000i manual, 627785-21', p => `p. 5-${p - 85}`], nu: ['NUM', 'num', 'NUM 1020/1040/1050/1060 M manual, 938821/2', p => `PDF p. ${p}`], fa: ['Fagor 8055', 'fagor-8055', 'Fagor 8055 M examples manual, Ref. 0112', p => `PDF p. ${p}`],
	ro: ['Roland', 'roland', 'Roland MDX-40A NC code reference', p => `PDF p. ${p}`], bk: ['Beckhoff', 'beckhoff', 'Beckhoff TF5293 milling cycles', p => `PDF p. ${p}`], em: ['EMCO (FANUC 31i trainer)', 'emco-fanuc31i-turn', 'EMCO WinNC for FANUC 31i Turn', p => `PDF p. ${p}`],
	ol: ['Okuma lathe', 'okuma-lathe-list', 'Okuma lathe code list on another site', () => 'code list only'], om: ['Okuma', 'okuma-mill-list', 'Okuma mill code list on another site', () => 'code list only'],
	ng: ['NUM Flexium+ grinder', 'num-grinding', 'NUM Flexium+ Cylindrical Grinding manual, M00049EN-01', p => `p. ${p}`], nf2: ['NUM Flexium+ surface grinder', 'num-surface-grinding', 'NUM Flexium+ Surface Grinding manual, M00050EN-00', p => `p. ${p}`],
	sg: ['Siemens 802D sl grinder', 'siemens-grinding', 'Siemens 802D sl Cylindrical Grinding manual, 11/2012', p => `p. ${p}`], h7: ['Heidenhain TNC7', 'heidenhain-tnc7', 'Heidenhain TNC7 machining cycles manual, 09/2024', p => `p. ${p}`],
	ft: ['Fagor 8055 lathe', 'fagor-8055t', 'Fagor 8055 T programming manual, soft V01.3x', p => `p. ${p}`], nx: ['NUM Flexium', 'num-flexium', 'NUM Flexium programming manual, M00018EN-03', p => `p. ${p}`], np: ['NUM 1020/1040/1060', 'num-polygon', 'NUM Polygon Cutting manual, 938952/0', p => `p. ${p}`],
	fp: ['Fagor 8055', 'fagor-8055m', 'Fagor 8055 M/EN programming manual, Ref. 1402', p => `p. ${p}`], so: ['Siemens ONE', 'siemens-one', 'SINUMERIK ONE NC programming manual, 07/2025', p => `p. ${p}`], hs: ['Haas lathe, older', 'haas-sl', 'Haas SL-Series lathe operator\'s manual, June 2005', p => `p. ${p}`],
	h3: ['Heidenhain, older', 'heidenhain-tnc320', 'Heidenhain TNC 320 cycles manual, 12/2011', p => `p. ${p}`], h4: ['Heidenhain, older', 'heidenhain-tnc426', 'Heidenhain TNC 426/430 manual, 331 644-22', p => `p. ${p}`], ac: ['Acu-Rite', 'acurite', 'Acu-Rite 3500i user\'s manual', p => `p. ${p}`], cx: ['Centroid', 'centroid-operator', 'Centroid M-Series operator\'s manual, 10/2016', p => `p. ${p}`],
	nh: ['NUMgear', 'num-hobbing', 'NUMgear Hobbing manual, M00048EN-00', p => `p. ${p}`], ns: ['NUMgear', 'num-shaping', 'NUMgear Shaping manual, M00063EN-00', p => `p. ${p}`], nt: ['NUMgear', 'num-threaded-wheel', 'NUMgear TWG manual, M00058EN-00', p => `p. ${p}`], nf: ['NUM, NUMAFORM', 'numaform', 'NUMAFORM programming manual, 938678/A', p => `p. ${p}`],
	ot: ['Siemens Operate', 'siemens-operate-turning', 'SINUMERIK Operate Turning overview, 12/2021', p => `p. ${p}`],
	mc: ['MachMotion centerless grinder', 'machmotion-centerless', 'MachMotion 2000 series centerless grinder manual', () => 'web page'],
};
const get = k => D[k] || (() => { throw new Error(`unknown maker ${k}`); })();
exports.name = k => get(k)[0];
exports.ref = (k, codes, page) => {
	const [, folder, doc, label] = get(k), first = codes.split(/[;,/ ]+/)[0], pdf = pages[folder]?.[first], plain = label(0);
	if (plain === 'web page' || plain === 'code list only') return { doc, page: plain };
	return { doc, page: page ? `${plain.replace(/p\. .*$/, '')}p. ${page}` : pdf ? label(pdf) : '' };
};
exports.manuals = () => ['# Manuals behind the pictures', '', 'The pictures are KAIJU\'s own drawings. The moves and words come from these manuals. Web links and details are in [the source list](../../../documentation/canned-cycle-sources.md).', '', '| Control | Manual |', '| --- | --- |', ...Object.values(D).map(d => `| ${d[0]} | ${d[2]} |`), '', '"p." is the page number printed in the manual. "PDF p." is the page in the PDF file, for manuals whose printed numbers restart or weren\'t clear.', '', 'Siemens has two manuals here. Cycles (11/2006) describes the moves; Job Planning (03/2013) only lists the words of newer cycles.', '', 'The CNC PILOT manual describes its cycles by name. Their G numbers come from its code list on p. 771.', '', 'Where a code isn\'t in a table, it wasn\'t found in the manual read. The control may still have it.', ''].join('\n');
