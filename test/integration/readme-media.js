// Record every README image from the real extension in disposable VS Code
// profiles. `node test/integration/readme-media.js [all|<group>|<scene>]`.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const fixture = name => path.join(__dirname, 'fixtures', name);
const showcase = path.join(root, 'examples/07-showcase.nc');
const grooveBlock = 'G03 X#112 Y0.000 I#112 J0.000';

// Scenes in one group share a VS Code run, and so its machine and layout.
const scenes = [
  { id: 'scrub', group: 'vision', program: showcase, output: 'vision_demo.webp', fps: 12 },
  { id: 'playback', group: 'vision', program: fixture('vision-3d-demo.nc'), output: 'vision_3d_playback.webp', fps: 20 },
  { id: 'macros', group: 'macros', program: showcase, output: 'macrohunter_demo.webp', fps: 10 },
  { id: 'sense', group: 'lathe', machine: 'lathe', program: fixture('sense-demo.nc'), outputs: ['kaiju_sense_example.png', 'kaiju_sense_example_2.png'] },
  { id: 'lathe', group: 'lathe', machine: 'lathe', program: fixture('sense-demo.nc'), output: 'kaiju_vision_example.png' },
  { id: 'complex', group: 'complex', program: fixture('petal-demo.nc'), output: 'Complex_vision_example.png' },
  { id: 'nmap', group: 'nmap', program: fixture('nmap-demo.nc'), output: 'nmap_example.png', height: 1000 },
  { id: 'coil', group: 'coil', program: showcase, output: 'coil_example.png', height: 860 },
  { id: 'format', group: 'format', program: fixture('reconstructor-demo.nc'), output: 'reconstructor_before_after.png', width: 1500 },
  { id: 'syntax', group: 'syntax', program: fixture('syntax-demo.nc'), output: 'highlight_example.png', height: 1260 }
];
const senseShots = [
  { line: 'G01 X30.000 Z#101 F0.120', word: 'G01', text: /Path length/, output: 'kaiju_sense_example.png' },
  { line: 'G00 X#120 M09', word: '#120', text: /APPROACH OD/, output: 'kaiju_sense_example_2.png' }
];
const machines = {
  mill: { id: 'readme-mill', label: 'Demo Mill', machineMode: 'mill' },
  lathe: { id: 'readme-lathe', label: 'Demo Lathe', machineMode: 'latheDiameter' }
};
const WIDTH = 1180;
const HEIGHT = 675;
const sceneOutputs = scene => scene.outputs || [scene.output];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function selectGroups(id = 'all') {
  const groups = [...new Set(scenes.map(scene => scene.group))];
  if (id === 'all') return groups.map(group => scenes.filter(scene => scene.group === group));
  const chosen = scenes.filter(scene => scene.group === id || scene.id === id);
  return chosen.length ? [chosen] : [];
}

async function waitFor(check, description, timeout = 25000, signal) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    signal?.throwIfAborted();
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(75);
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + description, { cause: lastError });
}

// ---------------------------------------------------------------------------
// Extension host side. A marker file hands each step to the browser and back.

const lineOf = (document, text) => {
  const line = document.getText().split(/\r?\n/).findIndex(source => source.includes(text));
  assert.ok(line >= 0, 'Find "' + text + '" in ' + path.basename(document.uri.fsPath));
  return line;
};

const prepare = {
  async vision(vscode) {
    await vscode.commands.executeCommand('kaijuNC.vision');
    await vscode.commands.executeCommand('workbench.action.focusSecondEditorGroup');
    await vscode.commands.executeCommand('workbench.action.joinAllGroups');
  },
  async top(vscode, document) {
    const editor = await vscode.window.showTextDocument(document);
    const top = new vscode.Position(0, 0);
    editor.selection = new vscode.Selection(top, top);
    editor.revealRange(new vscode.Range(top, top), vscode.TextEditorRevealType.AtTop);
  },
  async macros(vscode, document) {
    await vscode.commands.executeCommand('kaijuNC.macroHistory');
    const editor = await vscode.window.showTextDocument(document);
    const line = lineOf(document, grooveBlock);
    const position = new vscode.Position(line, document.lineAt(line).text.indexOf('#112') + 1);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
    await waitFor(async () => {
      const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', document.uri, position);
      return hovers.some(hover => hover.contents.some(part => part.value?.includes('Open in Macro Hunter')));
    }, 'the Sense hover backed by the passive Trace');
  },
  async nmap(vscode) {
    await vscode.commands.executeCommand('kaijuNC.nMap');
    await vscode.commands.executeCommand('workbench.action.focusSecondEditorGroup');
    await vscode.commands.executeCommand('workbench.action.joinAllGroups');
  },
  async coil(vscode, document) {
    // A new shape goes on the blank line between the grooves and the spot drill.
    const editor = await vscode.window.showTextDocument(document);
    const line = lineOf(document, 'N300 (') - 1;
    const position = new vscode.Position(line, 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
    await vscode.commands.executeCommand('kaijuNC.coil');
  }
};
prepare.playback = prepare.scrub = prepare.lathe = prepare.complex = prepare.vision;
prepare.sense = prepare.format = prepare.syntax = prepare.top;

// Steps the browser asks for once it has captured the first state.
const followUp = {
  async macros(vscode, document, marker) {
    await marker('macros.motion');
    const editor = await vscode.window.showTextDocument(document);
    const line = lineOf(document, grooveBlock);
    const position = new vscode.Position(line, document.lineAt(line).text.indexOf('G03') + 1);
    editor.selection = new vscode.Selection(position, position);
    await vscode.commands.executeCommand('editor.action.hideHover');
    await vscode.commands.executeCommand('editor.action.showHover', { focus: 'noAutoFocus' });
  },
  async format(vscode, document, marker, captureDirectory) {
    await marker('format.go');
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand('editor.action.formatDocument');
    assert.match(document.getText(), /G01 X0\.000 Z-20\.000 F0\.180/, 'Reconstructor formatted the demo');
    await prepare.top(vscode, document);
    fs.writeFileSync(path.join(captureDirectory, 'format.formatted'), '');
  }
};

// Called by the VS Code extension host.
exports.run = async () => {
  const vscode = require('vscode');
  const captureDirectory = process.env.KAIJU_CAPTURE_DIR;
  const cancelled = () => fs.existsSync(path.join(captureDirectory, 'stop'));
  const marker = async (name, timeout = 35000) => {
    await waitFor(() => cancelled() || fs.existsSync(path.join(captureDirectory, name)), name, timeout);
    if (cancelled()) throw new Error('Capture cancelled');
  };
  await marker('connected', 25000);
  await vscode.commands.executeCommand('workbench.action.closeSidebar');
  await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
  const group = selectGroups(process.env.KAIJU_CAPTURE_SCENE)[0];
  for (const { id, program } of group) {
    if (cancelled()) return;
    const document = await vscode.workspace.openTextDocument(path.join(captureDirectory, 'workspace', path.basename(program)));
    await vscode.window.showTextDocument(document);
    await prepare[id](vscode, document);
    await vscode.commands.executeCommand('notifications.clearAll');
    fs.writeFileSync(path.join(captureDirectory, id + '.ready'), '');
    if (followUp[id]) await followUp[id](vscode, document, marker, captureDirectory);
    await marker(id + '.done', 65000);
    for (const label of ['KAIJU Vision', 'KAIJU N Map']) {
      const tab = vscode.window.tabGroups.all.flatMap(tabs => tabs.tabs).find(candidate => candidate.label === label);
      if (tab) await vscode.window.tabGroups.close(tab);
    }
  }
};

// ---------------------------------------------------------------------------
// Browser side.

async function visionFrame(page, playbackOpen = false) {
  return waitFor(async () => {
    for (const frame of page.frames()) {
      const selector = playbackOpen ? '#playbackPanel.open' : '#vision-data';
      if (await frame.locator(selector).count() && await frame.locator('#viewer').isVisible()) return frame;
    }
  }, playbackOpen ? 'the Vision playback panel' : 'the Vision report');
}

async function webviewFrame(page, selector, description) {
  return waitFor(async () => {
    for (const frame of page.frames()) {
      if (await frame.locator(selector).count() && await frame.locator(selector).first().isVisible()) return frame;
    }
  }, description);
}

async function click(frame, id) {
  await frame.locator('#' + id).evaluate(button => button.click());
}

async function traceReady(page) {
  // Without the passive Trace a card notes that it read top to bottom.
  await waitFor(() => page.locator('.statusbar-item').filter({ hasText: 'KAIJU Trace: ready' }).isVisible(), 'the passive Trace');
}

const sourceLine = (page, text) => page.locator('.view-lines .view-line').filter({
  hasText: new RegExp('^\\s*' + text.replace(/[.#[\]+]/g, '\\$&').replaceAll(' ', '\\s+') + '\\s*$')
});

async function hoverWord(page, line, word) {
  // Monaco can split a G-code word across syntax spans. Locate a character
  // in the rendered line so the hover works with either tokenization.
  const point = await line.evaluate((node, text) => {
    const start = node.textContent.indexOf(text);
    if (start < 0) throw new Error('Word is missing from the source line: ' + text);
    let offset = start + 1;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
      if (offset < part.length) {
        const range = new Range();
        range.setStart(part, offset);
        range.setEnd(part, offset + 1);
        const { x, y, width, height } = range.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      }
      offset -= part.length;
    }
    throw new Error('Word is outside the rendered line: ' + text);
  }, word, { timeout: 5000 });
  await page.mouse.move(point.x, point.y);
}

async function widenSidebar(page, by) {
  const sidebarPart = page.locator('.part.sidebar');
  const sidebar = await sidebarPart.boundingBox();
  assert.ok(sidebar, 'The sidebar is visible');
  const sash = await page.locator('.monaco-sash.vertical').evaluateAll((nodes, sidebarEdge) => {
    for (const node of nodes) {
      const { x, y, width, height } = node.getBoundingClientRect();
      if (height > 200 && Math.abs(x + width / 2 - sidebarEdge) < 8) return { x: x + width / 2, y: y + height / 2 };
    }
  }, sidebar.x + sidebar.width);
  if (!sash) return;
  await page.mouse.move(sash.x, sash.y);
  await page.mouse.down();
  await page.mouse.move(sash.x + by, sash.y, { steps: 6 });
  await page.mouse.up();
}

// The sidebar and the editor together, as one picture.
async function sidebarAndEditor(page) {
  const sidebar = await page.locator('.part.sidebar').boundingBox();
  const editor = await page.locator('.part.editor').boundingBox();
  assert.ok(sidebar && editor, 'Capture both the sidebar and the editor');
  return {
    x: Math.ceil(sidebar.x), y: Math.ceil(editor.y),
    width: Math.floor(editor.x + editor.width - sidebar.x) - 1,
    height: Math.floor(editor.height) - 1
  };
}

async function frameBox(frame) {
  const area = await (await frame.frameElement()).boundingBox();
  assert.ok(area, 'The webview is visible');
  return { x: Math.ceil(area.x), y: Math.ceil(area.y), width: Math.floor(area.width) - 1, height: Math.floor(area.height) - 1 };
}

async function editorText(page) {
  const box = await page.locator('.part.editor .monaco-editor').first().boundingBox();
  assert.ok(box, 'The editor is visible');
  return { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.width) - 1, height: Math.floor(box.height) - 1 };
}

// How far the program's text reaches; line elements themselves span the editor.
async function textExtent(page) {
  return page.locator('.view-lines').evaluate(node => {
    const editor = node.closest('.monaco-editor').getBoundingClientRect();
    const rows = [...node.querySelectorAll('.view-line')].filter(row => row.textContent.trim());
    const right = Math.max(...rows.flatMap(row => [...row.querySelectorAll('span span')].map(span => span.getBoundingClientRect().right)));
    const bottom = Math.max(...rows.map(row => row.getBoundingClientRect().bottom));
    return { width: Math.ceil(right - editor.left) + 24, height: Math.ceil(bottom - editor.top) + 8 };
  });
}

async function recordMacros(page, directory) {
  const hunter = await webviewFrame(page, '#occurrence', 'Macro Hunter');
  await waitFor(async () => await hunter.locator('#occurrence option').count() === 3, 'the three Macro Hunter occurrences');
  const filesPane = page.locator('.part.sidebar .pane-header[aria-expanded="true"]').filter({ hasText: /^workspace$/i });
  if (await filesPane.isVisible()) await filesPane.click();
  await widenSidebar(page, 75);
  const clip = await sidebarAndEditor(page);
  const frames = [];
  const takeFrame = async hold => {
    const file = path.join(directory, 'macros-' + frames.length + '.png');
    // Capture the fully visible tooltip as soon as VS Code renders it.
    await page.screenshot({ path: file, clip, animations: 'disabled', timeout: 5000 });
    frames.push({ file, hold });
  };
  const macroRow = hunter.locator('tr').filter({ has: hunter.locator('[data-macro="#112"]') });
  const macroHover = page.locator('.monaco-hover:visible').filter({ hasText: /FIRST TOOL CENTRE RADIUS/i });
  await hoverWord(page, sourceLine(page, grooveBlock), '#112');
  for (const [index, radius] of [6, 9, 12].entries()) {
    const count = macroHover.getByTitle('Occurrence ' + (index + 1) + ' of 3. Open in Macro Hunter');
    await waitFor(async () => await count.isVisible()
      && await hunter.locator('#occurrence').inputValue() === String(index)
      && Number(await macroRow.locator('td.value-column').first().textContent()) === radius, 'both views on pass ' + (index + 1));
    const resolved = await macroHover.locator('tr').filter({ hasText: 'Resolved' }).textContent({ timeout: 2000 });
    assert.match(resolved, new RegExp('\\b' + radius + '\\b'));
    await takeFrame(index === 0 ? 1.8 : 1.5);
    if (index < 2) {
      const next = macroHover.getByTitle('Next occurrence');
      await next.evaluate(link => {
        const { x, y, width, height } = link.getBoundingClientRect();
        const ring = document.createElement('div');
        ring.id = 'capture-pointer';
        ring.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;border:2px solid #7cd7ff;border-radius:50%;width:24px;height:24px;transform:translate(-50%,-50%)';
        ring.style.left = (x + width / 2) + 'px';
        ring.style.top = (y + height / 2) + 'px';
        document.body.append(ring);
      });
      await takeFrame(0.3);
      await next.evaluate(link => link.click());
      await page.locator('#capture-pointer').evaluate(ring => ring.remove());
    }
  }

  fs.writeFileSync(path.join(directory, 'macros.motion'), '');
  const motionHover = page.locator('.monaco-hover:visible').filter({ hasText: /\bG0?3\b/ });
  await waitFor(async () => await motionHover.getByTitle('Occurrence 3 of 3. Open in Macro Hunter').isVisible(),
    'the Sense arc hover on the same pass');
  assert.match(await motionHover.textContent({ timeout: 2000 }), /Radius\s*R12\b/);
  await takeFrame(2);
  return { frames };
}

// Crop each Sense card with a little of the code around it.
async function recordSense(page, directory) {
  const editor = await page.locator('.part.editor').boundingBox();
  assert.ok(editor, 'The editor is visible');
  await traceReady(page);
  for (const { line, word, text, output } of senseShots) {
    await page.mouse.move(editor.x + editor.width - 20, editor.y + editor.height - 20);
    await waitFor(async () => !await page.locator('.monaco-hover:visible').count(), 'the previous hover to close', 5000).catch(() => {});
    await hoverWord(page, sourceLine(page, line), word);
    const hover = page.locator('.monaco-resizable-hover:visible').filter({ hasText: text });
    await waitFor(async () => await hover.count() === 1 && await hover.isVisible(), 'the Sense card for ' + word);
    await sleep(400);
    const box = await hover.boundingBox();
    const margin = 22;
    const x = Math.max(Math.ceil(editor.x), Math.floor(box.x - margin));
    const y = Math.max(Math.ceil(editor.y), Math.floor(box.y - margin));
    const clip = {
      x, y,
      width: Math.min(Math.floor(editor.x + editor.width), Math.ceil(box.x + box.width + margin)) - x,
      height: Math.min(Math.floor(editor.y + editor.height), Math.ceil(box.y + box.height + margin)) - y
    };
    await page.screenshot({ path: path.join(directory, output), clip, animations: 'disabled', timeout: 5000 });
  }
}

async function setReportOptions(page, frame, { plane, labels = false, endpoints = false, dual = false, toolColors = true }) {
  await frame.locator('#plane').selectOption(plane);
  for (const [option, checked] of [['toolColors', toolColors], ['labels', labels], ['endpoints', endpoints]]) {
    await frame.locator('#' + option).evaluate((input, value) => {
      if (input.checked !== value) input.click();
    }, checked);
  }
  if (dual) {
    if (!await frame.locator('#live').isChecked()) {
      await click(frame, 'live');
      await waitFor(() => frame.isDetached(), 'the Live report refresh');
      frame = await visionFrame(page);
    }
    if (!await frame.locator('#secondaryViewer').isVisible()) await click(frame, 'dualViewToggle');
    await frame.locator('#sharedAxis').selectOption('xHorizontal');
  }
  await click(frame, 'fit');
  return frame;
}

async function renderOrbitFrame(frame, milliseconds = 0) {
  await frame.evaluate(interval => {
    // Sample Vision's 1× playback at the frame interval. Capture and
    // encoding latency must not change what the viewer sees at that time.
    if (interval && playback?.playing) {
      advancePlayback(playback.frameTime + interval);
      cancelAnimationFrame(playback.frame);
    }
    // Orbit around the mill's Z axis. The cosine eases the turn and brings
    // the camera back to the opening angle for a clean loop.
    const elapsed = playback?.progress?.elapsed ?? 0;
    const duration = playback ? getPlaybackSteps().total : 1;
    const angle = -(25 * Math.PI / 180) * Math.cos(2 * Math.PI * elapsed / duration);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const turn = ({ x, y, z }) => ({ x: x * cos - y * sin, y: x * sin + y * cos, z });
    const base = planes.iso_pn;
    isoCamera = makeIsoCamera(turn(base.right), turn(base.up));
    planes.iso_free = makeFreePlane();
    projectedPlaneCache.delete('iso_free');
    if (isoCorner !== 'free') {
      isoCorner = 'free';
      updateIsoControl();
      saveViewport();
    }
    // Render the tool marker as well as the path while the camera moves.
    renderFrame();
  }, milliseconds);
}

// Record real Vision frames with the cadence of the seeks or the 1× playback.
async function recordVision(page, directory, { id, fps }, cdp) {
  let frame = await visionFrame(page);
  frame = await setReportOptions(page, frame, id === 'scrub' ? { plane: 'xy', dual: true } : { plane: 'iso' });
  assert.equal(await frame.locator('#visionTooltip').evaluate(element => getComputedStyle(element).backgroundColor),
    'rgb(10, 10, 10)', 'Vision renders the dark tooltip default');
  const clip = await frameBox(frame);
  assert.ok(clip.width >= 900, 'Vision report is too narrow for recording: ' + JSON.stringify(clip));
  const frames = [];
  const takeFrame = async (hold) => {
    const file = path.join(directory, id + '-' + frames.length + '.png');
    if (id === 'playback') {
      const { data } = await cdp.send('Page.captureScreenshot', { clip: { ...clip, scale: 1 }, optimizeForSpeed: true });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    } else {
      await page.screenshot({ path: file, clip, timeout: 5000 });
    }
    frames.push({ file, hold });
  };

  if (id === 'playback') await renderOrbitFrame(frame);
  await takeFrame(0.9);
  await click(frame, 'playbackToggle');
  frame = await visionFrame(page, true);

  if (id === 'scrub') {
    const last = Number(await frame.locator('#playbackScrubber').getAttribute('max'));
    assert.ok(last > 20, 'The showcase should have enough playback events to scrub');
    assert.ok(await frame.locator('#live').isChecked(), 'Live is enabled in the scrubbing demo');
    assert.ok(await frame.locator('#secondaryViewer').isVisible(), 'Both projections are visible');
    // Send the range input events a drag would send. The ring shows the
    // position of the drag because Chromium screenshots omit the pointer.
    await frame.evaluate(() => {
      const ring = document.createElement('span');
      ring.id = 'capture-pointer';
      ring.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;border:2px solid #fff;background:#007acc40;box-shadow:0 0 3px #000;border-radius:50%;width:16px;height:16px;transform:translate(-50%,-50%)';
      document.body.append(ring);
    });
    for (const [from, to, steps] of [[1, last, 46], [last, Math.round(last * 0.58), 15], [Math.round(last * 0.58), last, 16]]) {
      for (let step = 0; step <= steps; step++) {
        const event = Math.round(from + (to - from) * step / steps);
        await frame.locator('#playbackScrubber').evaluate((input, value) => {
          input.value = String(value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          const track = input.getBoundingClientRect();
          const ring = document.getElementById('capture-pointer');
          ring.style.left = (track.left + 7 + (track.width - 14) * (value - 1) / (Number(input.max) - 1)) + 'px';
          ring.style.top = (track.top + track.height / 2) + 'px';
        }, event);
        await takeFrame(step === steps ? 0.35 : 0.075);
      }
    }
    assert.match(await frame.locator('#playbackPosition').textContent(), new RegExp('Event ' + last + ' / ' + last));
  } else {
    await frame.locator('#playbackSpeed').selectOption('1');
    assert.equal(await frame.locator('#plane').inputValue(), 'iso');
    const timing = await frame.evaluate(() => {
      const steps = getPlaybackSteps();
      return { total: steps.total, untimed: steps.untimed, end: getPlaybackEnd() };
    });
    assert.equal(timing.untimed, 0, 'Every 3D demo move should have a known time');
    assert.ok(timing.total >= 5 && timing.total <= 18, 'Keep the 1× demo within 5–18 seconds. Got ' + timing.total.toFixed(1) + ' seconds.');

    await frame.evaluate(() => {
      document.getElementById('playbackPlay').click();
      cancelAnimationFrame(playback.frame);
    });
    const playButton = frame.locator('#playbackPlay');
    assert.equal(await playButton.textContent(), 'Pause');
    const samples = Math.ceil(timing.total * fps);
    for (let sample = 0; sample <= samples; sample++) {
      await renderOrbitFrame(frame, sample === 0 ? 0 : 1000 / fps);
      await takeFrame(sample === samples ? 1.1 : 1 / fps);
    }
    assert.equal(await playButton.textContent(), 'Play', 'Playback finished at its 1× duration');
    assert.equal(Number(await frame.locator('#playbackScrubber').inputValue()), timing.end + 1);
    console.log('Recorded ' + timing.total.toFixed(1) + ' seconds of 1× playback.');
  }
  return { frames };
}

// A lathe profile in its own Z-X plane, labelled, from the Sense fixture.
async function captureLathe(page, directory, scene) {
  let frame = await visionFrame(page);
  await click(frame, 'offsetsToggle');
  // Begin at the tool-change position in sense-demo.nc.
  await frame.locator('#offsetPanel').evaluate(panel => {
    panel.querySelector('[data-start-axis="x"]').value = '44';
    panel.querySelector('[data-start-axis="z"]').value = '14';
  });
  await click(frame, 'saveOffsets');
  await waitFor(() => frame.isDetached(), 'the lathe report with its start position');
  frame = await visionFrame(page);
  await click(frame, 'offsetsToggle');
  frame = await setReportOptions(page, frame, { plane: 'zx', labels: true, endpoints: true, toolColors: false });
  await sleep(500);
  await page.screenshot({ path: path.join(directory, scene.output), clip: await frameBox(frame), timeout: 5000 });
}

// A dense program from above, each tool in its own color.
async function captureComplex(page, directory, scene) {
  const frame = await setReportOptions(page, await visionFrame(page), { plane: 'xy' });
  // Fit also shows the travel to the tool changes, which leaves the part tiny. Fill the
  // view with the cuts instead.
  await frame.evaluate(() => {
    const plane = planes.xy;
    const { fitBounds, fitHeight } = viewStateByKey.get('primary');
    const points = data.rows.filter(row => row.type === 'motion' && row.motionCode > 0).flatMap(row => [row.start, row.end]).map(point => project(point, plane));
    const [left, right] = [Math.min(...points.map(point => point.x)), Math.max(...points.map(point => point.x))];
    const [top, bottom] = [Math.min(...points.map(point => point.y)), Math.max(...points.map(point => point.y))];
    const { width, height } = viewer.getBoundingClientRect();
    setProjectedPan(plane, { x: (left + right) / 2 - fitBounds.minX - fitBounds.width / 2, y: (top + bottom) / 2 - fitBounds.minY - fitBounds.height / 2 });
    setZoom(fitHeight / (1.08 * Math.max(bottom - top, (right - left) * height / width)));
  });
  await sleep(1500);
  await page.screenshot({ path: path.join(directory, scene.output), clip: await frameBox(frame), timeout: 15000 });
}

async function captureNMap(page, directory, scene) {
  const frame = await webviewFrame(page, '#map', 'N Map');
  await waitFor(async () => /ran 3×/.test(await frame.locator('#map').textContent()), 'N Map run counts', 20000);
  await sleep(600);
  // Stop below the last block rather than at the bottom of the tab.
  const box = await frameBox(frame);
  const bottom = await frame.locator('#map').evaluate(node => Math.max(...[...node.querySelectorAll('*')].map(child => child.getBoundingClientRect().bottom)));
  await page.screenshot({ path: path.join(directory, scene.output), clip: { ...box, height: Math.min(box.height, Math.ceil(bottom) + 24) }, timeout: 5000 });
}

async function captureCoil(page, directory, scene) {
  const frame = await webviewFrame(page, '#shape', 'Coil');
  await waitFor(async () => await frame.locator('#shape [data-id="helix"]').count(), 'the Coil shape buttons');
  await frame.locator('#shape [data-id="helix"]').evaluate(button => button.click());
  await waitFor(async () => await frame.locator('#shape [data-id="helix"][aria-pressed="true"], #shape [data-id="helix"].on, #shape [data-id="helix"].active').count()
    || await frame.locator('#code').evaluate(node => /G0?[23]/.test(node.textContent)), 'the helix and its code');
  await widenSidebar(page, 120);
  await sleep(800);
  // The page and enough of the program to show where the helix goes.
  const clip = await sidebarAndEditor(page);
  const sidebar = await page.locator('.part.sidebar').boundingBox();
  await page.screenshot({ path: path.join(directory, scene.output), clip: { ...clip, width: Math.min(clip.width, Math.ceil(sidebar.width) + 470) }, timeout: 5000 });
}

async function captureSyntax(page, directory, scene) {
  await traceReady(page);
  await sleep(500);
  const clip = await editorText(page);
  const text = await textExtent(page);
  await page.screenshot({ path: path.join(directory, scene.output), clip: { ...clip, width: Math.min(clip.width, text.width), height: Math.min(clip.height, text.height) }, timeout: 5000 });
}

// Before and after Reconstructor, side by side with an arrow between them.
async function captureFormat(page, directory, scene) {
  const shot = async () => (await page.screenshot({ clip: await editorText(page), timeout: 5000 })).toString('base64');
  const lines = await page.locator('.view-lines .view-line').count();
  assert.ok(lines > 10, 'The demo program is on screen');
  await sleep(500);
  const crop = await textExtent(page);
  const before = await shot();
  fs.writeFileSync(path.join(directory, 'format.go'), '');
  await waitFor(() => fs.existsSync(path.join(directory, 'format.formatted')), 'the formatted demo');
  await sleep(700);
  const after = await shot();
  const formatted = await textExtent(page);
  crop.width = Math.max(crop.width, formatted.width);
  crop.height = Math.max(crop.height, formatted.height);
  // Lay both captures out on a page of the workbench itself, then remove it.
  await page.evaluate(({ before, after, crop }) => {
    const board = document.createElement('div');
    board.id = 'capture-board';
    board.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;display:flex;align-items:center;justify-content:flex-start;gap:0;padding:16px;box-sizing:border-box';
    const pane = (data, label) => {
      const box = document.createElement('div');
      box.style.cssText = 'display:flex;flex-direction:column;gap:8px';
      const title = document.createElement('div');
      title.textContent = label;
      title.style.cssText = 'font:600 15px system-ui,sans-serif;color:#9aa4ad;letter-spacing:.06em';
      const view = document.createElement('div');
      view.style.cssText = 'overflow:hidden;width:' + crop.width + 'px;height:' + crop.height + 'px;border:1px solid #2a2a2a;border-radius:6px';
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      image.style.cssText = 'display:block';
      view.append(image);
      box.append(title, view);
      return box;
    };
    const arrow = document.createElement('div');
    // The workbench only takes Trusted Types HTML, so build the arrow node by node.
    const SVG = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(SVG, 'svg');
    for (const [name, value] of [['width', 96], ['height', 40], ['viewBox', '0 0 96 40']]) svg.setAttribute(name, value);
    for (const d of ['M8 20H78', 'M66 6L86 20L66 34']) {
      const stroke = document.createElementNS(SVG, 'path');
      for (const [name, value] of [['d', d], ['fill', 'none'], ['stroke', '#4fc1ff'], ['stroke-width', 5], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) stroke.setAttribute(name, value);
      svg.append(stroke);
    }
    arrow.append(svg);
    arrow.style.cssText = 'padding:28px 18px 0';
    board.append(pane(before, 'BEFORE'), arrow, pane(after, 'AFTER  ·  KAIJU RECONSTRUCTOR'));
    document.body.append(board);
    return Promise.all([...board.querySelectorAll('img')].map(image => image.decode()));
  }, { before, after, crop });
  const board = page.locator('#capture-board');
  const box = await board.evaluate(node => {
    const items = [...node.children].map(child => child.getBoundingClientRect());
    return { x: 0, y: Math.min(...items.map(item => item.top)) - 16, width: Math.max(...items.map(item => item.right)) + 16, height: Math.max(...items.map(item => item.bottom)) - Math.min(...items.map(item => item.top)) + 32 };
  });
  await page.screenshot({ path: path.join(directory, scene.output), clip: { x: box.x, y: Math.max(0, box.y), width: Math.ceil(box.width), height: Math.ceil(box.height) }, timeout: 5000 });
  await board.evaluate(node => node.remove());
}

const capture = {
  playback: recordVision, scrub: recordVision, macros: recordMacros, sense: recordSense,
  lathe: captureLathe, complex: captureComplex, nmap: captureNMap, coil: captureCoil, format: captureFormat, syntax: captureSyntax
};

// Animated WebP: full colour, and a third of the size of the same clip as a GIF.
function encodeAnimation(directory, frames, { output, fps }) {
  const manifest = path.join(directory, output + '.ffconcat');
  const lines = ['ffconcat version 1.0'];
  for (const frame of frames) {
    lines.push("file '" + path.basename(frame.file) + "'", 'option framerate 100', 'duration ' + frame.hold.toFixed(3));
  }
  lines.push("file '" + path.basename(frames.at(-1).file) + "'", 'option framerate 100');
  fs.writeFileSync(manifest, lines.join('\n') + '\n');
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-safe', '0', '-f', 'concat', '-i', manifest,
    '-vf', 'fps=' + fps + ',scale=1000:-2:flags=lanczos',
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '80', '-compression_level', '6', '-loop', '0',
    path.join(directory, output)
  ], { stdio: 'inherit' });
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

function captureTheme() {
  const installed = path.join(os.homedir(), '.vscode', 'extensions');
  const index = path.join(installed, 'extensions.json');
  if (fs.existsSync(index)) {
    const id = 'chadbaileyvh.oled-pure-black---vscode';
    const theme = JSON.parse(fs.readFileSync(index, 'utf8')).find(entry =>
      entry.identifier.id.toLowerCase() === id);
    if (theme?.relativeLocation) {
      const extension = path.join(installed, theme.relativeLocation);
      if (fs.existsSync(path.join(extension, 'package.json'))) {
        return { name: 'Dark+ Pure Black (OLED)', extension, classPrefix: id.replace('.', '-') + '-' };
      }
    }
  }
  return {
    name: 'Default Dark Modern',
    colors: {
      'editor.background': '#000000',
      'editorGutter.background': '#000000',
      'editorGroupHeader.noTabsBackground': '#000000',
      'sideBar.background': '#000000',
      'sideBarSectionHeader.background': '#000000'
    }
  };
}

async function recordGroup(group, theme) {
  const { runTests } = require('@vscode/test-electron');
  const { chromium } = require('playwright-core');
  const machine = machines[group[0].machine || 'mill'];
  const height = Math.max(HEIGHT, ...group.map(scene => scene.height || 0));
  const width = Math.max(WIDTH, ...group.map(scene => scene.width || 0));
  const port = await unusedPort();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiju-readme-media-'));
  const profile = path.join(directory, 'profile');
  const workspace = path.join(directory, 'workspace');
  const extensions = path.join(directory, 'extensions');
  fs.mkdirSync(path.join(profile, 'User'), { recursive: true });
  fs.mkdirSync(workspace);
  fs.writeFileSync(path.join(profile, 'User/settings.json'), JSON.stringify({
    'workbench.startupEditor': 'none',
    'workbench.colorTheme': theme.name,
    // Sense draws on VS Code's own hover, so the recordings darken it to match Vision.
    'workbench.colorCustomizations': { ...theme.colors, 'editorHoverWidget.background': '#0A0A0A' },
    'workbench.activityBar.location': 'hidden',
    'workbench.editor.showTabs': 'none',
    'explorer.openEditors.visible': 0,
    'editor.minimap.enabled': false,
    'editor.hover.delay': 180,
    'editor.fontSize': 16,
    'editor.defaultFormatter': 'PaulCGilesLawson.kaiju-nc',
    'telemetry.telemetryLevel': 'off',
    'git.enabled': false,
    'kaijuNC.machineProfiles.defaultProfile': machine.id,
    'kaijuNC.machineProfiles.customProfiles': Object.values(machines).map(entry => ({
      ...entry,
      gCodeDialectId: 'fanucIso',
      rapidRate: 10000,
      toolChangeSeconds: 0.5,
      extraStationSeconds: 0,
      cAxisCoordinates: 'wrapped',
      cAxisResetOnDisable: false
    })),
    'kaijuNC.vision.lineThickness': 1.65
  }));
  for (const { program } of group) fs.copyFileSync(program, path.join(workspace, path.basename(program)));

  let browser;
  const connection = new AbortController();
  const host = runTests({
    version: process.env.KAIJU_VSCODE_VERSION || 'stable',
    cachePath: path.join(root, '.vscode-test'),
    vscodeExecutablePath: process.env.KAIJU_VSCODE_EXECUTABLE || undefined,
    extensionDevelopmentPath: theme.extension ? [root, theme.extension] : root,
    extensionTestsPath: __filename,
    extensionTestsEnv: {
      KAIJU_CAPTURE_DIR: directory,
      KAIJU_CAPTURE_SCENE: group[0].group === group.at(-1).group && group.length > 1 ? group[0].group : group[0].id,
      ELECTRON_RUN_AS_NODE: undefined
    },
    launchArgs: [
      workspace, '--user-data-dir=' + profile, '--extensions-dir=' + extensions,
      '--remote-debugging-port=' + port, '--remote-debugging-address=127.0.0.1',
      '--window-size=' + width + ',' + height,
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : [])
    ]
  });

  try {
    browser = await Promise.race([
      waitFor(() => chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 900 }), 'VS Code’s loopback connection', 180000, connection.signal),
      host.then(() => { throw new Error('The VS Code host exited before capture started'); })
    ]);
    const page = await waitFor(() => browser.contexts().flatMap(context => context.pages())
      .find(candidate => candidate.url().startsWith('vscode-file:')), 'the VS Code workbench');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await waitFor(() => page.locator('.monaco-workbench').evaluate((workbench, prefix) => {
      const loaded = !prefix || [...workbench.classList].some(name => name.toLowerCase().startsWith(prefix));
      return loaded && getComputedStyle(workbench).getPropertyValue('--vscode-editor-background').trim() === '#000000'
        && getComputedStyle(workbench).getPropertyValue('--vscode-editorHoverWidget-background').trim().toLowerCase() === '#0a0a0a';
    }, theme.classPrefix, { timeout: 1000 }), theme.name + ' with the dark hover to become the capture theme');
    fs.writeFileSync(path.join(directory, 'connected'), '');

    for (const scene of group) {
      await waitFor(() => fs.existsSync(path.join(directory, scene.id + '.ready')), scene.id + ' to open', 45000);
      console.log('Capturing ' + scene.id);
      const result = await capture[scene.id](page, directory, scene, cdp);
      fs.writeFileSync(path.join(directory, scene.id + '.done'), '');
      if (result?.frames) encodeAnimation(directory, result.frames, scene);
    }
    await host;
    for (const output of group.flatMap(sceneOutputs)) {
      fs.copyFileSync(path.join(directory, output), path.join(root, 'examples', output));
      console.log('Updated examples/' + output);
    }
  } finally {
    connection.abort();
    fs.writeFileSync(path.join(directory, 'stop'), '');
    if (browser) await browser.close();
    await host.catch(() => {});
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

async function main() {
  const [sceneId, ...extraArgs] = process.argv.slice(2);
  const groups = selectGroups(sceneId);
  const names = [...new Set(scenes.flatMap(scene => [scene.group, scene.id]))].join('|');
  assert.ok(groups.length && !extraArgs.length, 'Usage: npm run docs:media -- [all|' + names + ']');
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  const theme = captureTheme();
  console.log('Recording with ' + theme.name);
  for (const group of groups) await recordGroup(group, theme);
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
