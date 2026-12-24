const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { makeDocument } = require('./helpers');

const source = fs.readFileSync(path.join(__dirname, '../src/kaijuVision/webview.js'), 'utf8').replace(/\r\n/g, '\n');
function load(names, globals = {}) {
  const context = vm.createContext({ ...globals });
  for (const name of names) {
    const start = source.indexOf(`\t\tfunction ${name}(`);
    assert.ok(start >= 0, name);
    vm.runInContext(source.slice(start, source.indexOf('\n\t\t}', start) + 4), context);
  }
  return context;
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('isometric projection preserves distance and pan round-trips from every corner', () => {
  const api = load(['makeIsoPlane', 'project', 'getProjectedPan', 'getWorldPanForProjectedPan'], { worldPan: { x: 0, y: 0, z: 0 } });
  for (const lathe of [false, true]) for (const below of [false, true]) for (const corner of ['pp', 'pn', 'np', 'nn']) {
    const plane = api.makeIsoPlane(corner, lathe, below);
    assert.equal(plane.toward[lathe ? 'x' : 'z'] < 0, below);
    const at = api.project({ x: 3, y: -4, z: 12 }, plane);
    near(Math.hypot(at.x, at.y, at.depth), 13);
    const up = api.project(lathe ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }, plane);
    near(up.x, 0);
    assert.ok(up.y < 0);
    const pan = api.getProjectedPan(plane, api.getWorldPanForProjectedPan(plane, { x: 7, y: -9 }));
    near(pan.x, 7);
    near(pan.y, -9);
    // Not mirrored: right x up points at the viewer.
    const { right: r, up: u, toward: t } = plane;
    near(r.y * u.z - r.z * u.y, t.x);
    near(r.z * u.x - r.x * u.z, t.y);
    near(r.x * u.y - r.y * u.x, t.z);
  }
});

test('selected corner is nearest the viewer', () => {
  const api = load(['makeIsoPlane', 'project']);
  const depth = (x, y) => api.project({ x, y, z: 0 }, api.makeIsoPlane('pn', false)).depth;
  assert.ok([[1, 1], [-1, 1], [-1, -1]].every(([x, y]) => depth(1, -1) > depth(x, y)));
});

test('an unresolved axis does not hide an isometric move', () => {
  const api = load(['makeIsoPlane', 'project']);
  const plane = api.makeIsoPlane('pn', false);
  assert.deepEqual(api.project({ x: 5, y: 2 }, plane), api.project({ x: 5, y: 2, z: 0 }, plane));
  assert.equal(api.project({}, plane), undefined);
});

test('grid spacing widens to a bounded number of lines', () => {
  const api = load(['getIsoGridStep']);
  const box = span => ({ min: { x: 0, y: 0, z: 0 }, max: { x: span, y: 1, z: 1 } });
  assert.equal(api.getIsoGridStep(box(100), 10), 10);
  assert.ok(1e6 / api.getIsoGridStep(box(1e6), 0.001) <= 80);
});

test('isometric nodes that only coincide on screen are not merged', () => {
  const api = load(['findNearbyLabelGroup', 'addLabelTargetToSpatialCells', 'makeMergeCell', 'getPointDistance']);
  const cells = new Map(), group = [];
  api.addLabelTargetToSpatialCells({ point: { x: 0, y: 0, depth: 0 } }, group, cells, 1);
  assert.equal(api.findNearbyLabelGroup({ point: { x: 0, y: 0, depth: 50 } }, cells, 1), undefined);
  assert.equal(api.findNearbyLabelGroup({ point: { x: 0, y: 0, depth: 0.5 } }, cells, 1), group);
  // Dense programs merge by screen position alone.
  assert.equal(api.findNearbyLabelGroup({ point: { x: 0, y: 0, depth: 50 } }, cells, 1, false), group);
});

test('3D camera turns SolidWorks-style: the model follows the mouse and the camera stays orthonormal', () => {
  const api = load(['makeIsoPlane', 'makeIsoCamera', 'makeFreePlane', 'beginIsoRotation', 'rotateIso', 'leaveIsoCorner', 'project'], {
    isoRevision: 0, planes: {}, projectedPlaneCache: new Map(), updateIsoControl() {}, previewIsoRotation: () => true, render() {},
    zoom: 1, zoomLabel: {}, viewStateByKey: new Map([['primary', { bounds: { width: 4, height: 3 }, fitHeight: 3 }]]), getViewScene: () => ({})
  });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  for (const lathe of [false, true]) for (const below of [false, true]) {
    Object.assign(api, { isoLathe: lathe, isoBelow: below, isoCorner: 'pn', isoCamera: undefined });
    for (const corner of ['pn', 'pn_below']) api.planes['iso_' + corner] = api.makeIsoPlane('pn', lathe, corner.endsWith('below'));
    const start = api.planes['iso_pn' + (below ? '_below' : '')];
    const near = { x: start.toward.x * 10, y: start.toward.y * 10, z: start.toward.z * 10 };
    const before = api.project(near, start);
    const state = api.beginIsoRotation({ clientX: 0, clientY: 0 });
    api.rotateIso(state, { clientX: 20, clientY: 0 });
    assert.ok(api.project(near, api.planes.iso_free).x > before.x, 'drag right: near side moves right');
    const mid = api.project(near, api.planes.iso_free);
    api.rotateIso(state, { clientX: 20, clientY: 20 });
    assert.ok(api.project(near, api.planes.iso_free).y > mid.y, 'drag down: near side moves down');
    assert.equal(api.isoCorner, 'free');
    // Tumble well past the pole; the camera never degenerates or mirrors.
    for (let step = 1; step <= 400; step++) api.rotateIso(state, { clientX: 20 + step * 3, clientY: 20 + step * 5 });
    const { right: r, up: u, toward: t } = api.isoCamera;
    for (const [a, b] of [[r, u], [u, t], [t, r]]) near0(dot(a, b));
    for (const v of [r, u, t]) near0(dot(v, v) - 1);
    near0(r.y * u.z - r.z * u.y - t.x);
    near0(r.z * u.x - r.x * u.z - t.y);
    near0(r.x * u.y - r.y * u.x - t.z);
  }
  function near0(value) { assert.ok(Math.abs(value) < 1e-9, `${value} != 0`); }
});

test('leaving a corner keeps the size on screen, and fits never crop the part', () => {
  const api = load(['makeIsoPlane', 'makeIsoCamera', 'makeFreePlane', 'leaveIsoCorner', 'project', 'getIsoBoxCentre', 'getIsoBoxBounds', 'getFreeRotationBounds', 'makeBounds', 'getFitHeight'], {
    isoRevision: 0, isoLathe: false, isoBelow: false, planes: {}, zoomLabel: {}, viewStateByKey: new Map(), updateIsoControl() {}
  });
  api.planes.iso_pn = api.makeIsoPlane('pn', false);
  for (const size of [{ x: 200, y: 30, z: 5 }, { x: 50, y: 50, z: 50 }, { x: 0.2, y: 0.15, z: 0.05 }]) for (const aspect of [0.5, 1.8]) {
    const worldBox = { min: { x: 0, y: 0, z: 0 }, max: size };
    const corner = api.getIsoBoxBounds(worldBox, api.planes.iso_pn), fitHeight = api.getFitHeight(corner, aspect);
    Object.assign(api, { zoom: 1, isoCorner: 'pn', isoCamera: api.makeIsoCamera(api.planes.iso_pn.right, api.planes.iso_pn.up), getViewScene: () => ({ worldBox }) });
    api.planes.iso_free = api.makeFreePlane();
    api.viewStateByKey.set('primary', { bounds: { width: fitHeight * aspect, height: fitHeight }, fitHeight });
    api.leaveIsoCorner();
    near(api.getFitHeight(api.getFreeRotationBounds(worldBox, api.planes.iso_free), aspect) / api.zoom, fitHeight);
    assert.ok(api.zoom >= 1, String(api.zoom));
    assert.equal(api.zoomLabel.textContent, Math.round(api.zoom * 100) + '%');
  }
});

test('a saved 3D camera is restored only when it is usable', () => {
  const api = load(['makeIsoCamera', 'readSavedIsoCamera']);
  assert.equal(api.readSavedIsoCamera(undefined), undefined);
  assert.equal(api.readSavedIsoCamera({ right: { x: 1, y: 0, z: 0 }, up: { x: 'a', y: 0, z: 1 } }), undefined);
  assert.equal(api.readSavedIsoCamera({ right: { x: 1, y: 0, z: 0 }, up: { x: 2, y: 0, z: 0 } }), undefined, 'parallel axes');
  const camera = api.readSavedIsoCamera({ right: { x: 2, y: 0, z: 0 }, up: { x: 0.1, y: 0, z: 3 } });
  assert.deepEqual([camera.toward.x, camera.toward.y, camera.toward.z], [0, -1, 0]);
});

test('Isometric can be selected but is not a configured default', () => {
  const { getVisionOptions } = require('../src/kaijuVision/options');
  const doc = makeDocument('G0 X0');
  assert.equal(getVisionOptions(doc, { plane: 'iso' }).plane, 'iso');
  assert.notEqual(getVisionOptions(doc).plane, 'iso');
});

test('WCS plane origins follow programmed offset writes, not only the panel offsets', () => {
  const { getVisionOptions } = require('../src/kaijuVision/options');
  const { analyzeVisionRange } = require('../src/MetaMotionEngine');
  const doc = makeDocument('G10 L2 P1 X-300 Y-200 Z-100\nG54 G0 X0 Y0 Z0\nG1 X10 F100\nG10 L2 P1 X5\nG1 X20\nG55 G0 X1');
  const options = Object.assign(getVisionOptions(doc), { machineMode: 'mill', xAxisMode: 'radius', gCodeDialectId: 'fanucIso',
    workOffsets: { G54: { x: 1, y: 2, z: 3, c: 0 }, G55: { x: 7, y: 8, z: 9, c: 0 } } });
  const { workFrameOrigins, rows } = analyzeVisionRange(doc, undefined, options);
  const at = code => ['x', 'y', 'z'].map(axis => workFrameOrigins[code][axis]);
  assert.deepEqual(at('G54'), [-300, -200, -100]);
  assert.deepEqual(at('G55'), [7, 8, 9]);
  const first = rows.find(row => row.type === 'motion' && row.lineNumber === 2 || row.instruction === 'G0').points.at(-1);
  assert.deepEqual(['x', 'y', 'z'].map(axis => first[axis]), [-300, -200, -100]);
});

test('a WCS grid origin prefers the programmed origin and halves diameter X', () => {
  const api = load(['getIsoGridOrigin'], { data: { options: { xAxisMode: 'diameter' },
    workFrameOrigins: { G54: { x: 40, y: 1, z: 2 } }, workFrameDisplayOffsets: { G54: { x: 0, y: 0, z: 0 }, G55: { x: 10, y: 3, z: 4 } } } });
  assert.equal(api.getIsoGridOrigin('G54').x, 20);
  assert.equal(api.getIsoGridOrigin('G55').x, 5);
});

test('dense isometric views thin overlapping markers without hiding separate endpoints', () => {
  const api = load(['findNearbyLabelGroup', 'addLabelTargetToSpatialCells', 'makeMergeCell', 'getPointDistance'],
    { makeCollapsedLabelTargets: group => group });
  const start = source.indexOf('\t\tfunction* collapseLabelTargetSteps(');
  vm.runInContext(source.slice(start, source.indexOf('\n\t\t}', start) + 4), api);
  const run = targets => {
    const steps = api.collapseLabelTargetSteps(targets, {}, {}, 3, true);
    let step;
    do { step = steps.next(); } while (!step.done);
    return step.value;
  };
  // A chain of neighbours every 1 unit, each repeated at ten depths.
  const targets = Array.from({ length: 5000 }, (_, i) => ({ point: { x: Math.floor(i / 10) + 0.5, y: 0.5, depth: i % 10 * 100 } }));
  assert.equal(run(targets).length, 500);
  const flat = targets.map(({ point }) => ({ point: { x: point.x, y: point.y } }));
  assert.equal(run(flat).length, 5000, '2D planes keep every marker');
});

test('a far home move does not widen the isometric box, but nearby rapids count', () => {
  const api = load(['makeIsoWorldBox']);
  const row = (motionCode, ...points) => ({ motionCode, points: points.map(([x, y, z]) => ({ x, y, z })) });
  const cut = row(1, [0, 0, 0], [50, 30, -10]);
  const scene = rows => ({ rows, cycles: [], toolChanges: [], events: [{ point: { x: 900, y: 0, z: 0 } }] });
  const box = api.makeIsoWorldBox(scene([cut, row(0, [50, 30, -10], [50, 30, 40]), row(0, [50, 30, 40], [800, 0, 500])]));
  assert.ok(box.max.x < 60 && box.max.z >= 40 && box.max.z < 50);
  assert.ok(api.makeIsoWorldBox(scene([row(0, [0, 0, 0], [800, 0, 500])])).max.x >= 900, 'rapid-only programs fit everything');
});

test('zero lines use the origin the program wrote', () => {
  const input = code => ({ closest: () => ({ getAttribute: () => code }) });
  const api = load(['renderZeroAxes', 'project'], {
    document: { querySelectorAll: () => [input('G54'), input('G55')] },
    data: { options: { xAxisMode: 'radius' }, workFrameOrigins: { G54: { x: -30, y: -20, z: 0 } },
      workFrameDisplayOffsets: { G54: { x: 0, y: 0, z: 0 }, G55: { x: 5, y: 6, z: 0 } } }
  });
  const markup = api.renderZeroAxes({ minX: -100, minY: -100, width: 200, height: 200 }, { h: 'x', v: 'y', hSign: 1, vSign: 1 });
  assert.match(markup, /data-zero-frame="G54" x1="-30"/);
  assert.match(markup, /data-zero-frame="G55" x1="5"/);
});
