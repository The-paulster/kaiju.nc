// Inspect the actual Chromium webview inside the isolated VS Code instance.
// No additional browser download is needed: Playwright attaches to Electron.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function retry(check, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    try { return await check(); } catch (error) { lastError = error; }
    await pause(100);
  } while (Date.now() < deadline);
  throw new Error(`${label}: ${lastError?.message}`, { cause: lastError });
}

// Chromium sometimes never delivers a synthesized click to a webview, although
// Playwright reports success. Resend only a click whose target saw no event:
// a page that receives a click and ignores it must still fail its check.
async function click(locator) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const target = await locator.elementHandle();
    await target.evaluate(element => {
      element.kaijuClicked = false;
      element.addEventListener('click', () => { element.kaijuClicked = true; }, { capture: true, once: true });
    });
    await locator.click();
    for (let wait = 0; wait < 10; wait++) {
      // A click that re-renders the report destroys the page it landed on.
      const received = await target.evaluate(element => element.kaijuClicked).catch(() => true);
      if (received) return;
      await pause(100);
    }
    console.log('Resending a click the webview never received');
  }
  throw new Error('The webview never received the click');
}

async function visionFrame(browser) {
  return retry(async () => {
    for (const page of browser.contexts().flatMap(context => context.pages())) {
      for (const frame of page.frames()) {
        try { if (await frame.locator('#vision-data').count()) return frame; } catch { /* A previous webview may be detaching. */ }
      }
    }
    throw new Error('Vision webview frame has not loaded: ' + JSON.stringify(browser.contexts().flatMap(context => context.pages()).map(page => ({ url: page.url(), frames: page.frames().map(frame => frame.url()) }))));
  }, 'Locate real Vision frame', 25000);
}

async function checkDecimalQSyntax(browser, artifactDirectory) {
  const page = browser.contexts().flatMap(context => context.pages())
    .find(candidate => candidate.url().startsWith('vscode-file:'));
  assert.ok(page, 'VS Code workbench is available');
  const line = page.locator('.view-lines .view-line').filter({ hasText: 'G83' });
  const word = line.getByText('Q5.000', { exact: true });
  await retry(async () => {
    assert.equal(await word.count(), 1, 'Q5.000 renders as one token');
    assert.equal(await word.evaluate(element => getComputedStyle(element).color), 'rgb(206, 145, 120)');
  }, 'Decimal Q word uses the Q syntax color');
  await line.screenshot({ path: path.join(artifactDirectory, 'decimal-q.png') });
  console.log('PASS decimal Q word: VS Code colors the complete Q5.000 token');
}

async function checkVision(browser, request, artifactDirectory) {
  let frame = await visionFrame(browser);
  if (request.programmedWorkOffsets) return checkProgrammedWorkOffsets(browser, frame, request, artifactDirectory);
  await frame.locator('#plane').selectOption('xy');
  if (request.retainedCAxis) return checkRetainedCAxis(browser, frame, request, artifactDirectory);
  await retry(async () => {
    const rows = await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent).rows.filter(row => row.type === 'motion').map(row => ({
      lineNumber: row.lineNumber, executionIndex: row.executionIndex,
      motionCode: row.motionCode, tool: row.tool || null, end: row.end, points: row.points
    })));
    assert.equal(rows.length, request.motions, 'Command sends all expected Trace motion occurrences');
    assert.deepEqual(rows, request.motionRows, 'Displayed geometry, tools and source/execution links match reviewed analysis');
    assert.ok((await frame.locator('#visionTableBody tr').count()) > 0, 'Motion table renders rows');
  }, `${request.file}: render table`);
  // Redraw and read pixels in the same browser task: WebGL's default back buffer
  // can be cleared after presentation, making an unrelated later read blank.
  const raster = await frame.evaluate(() => {
    renderFrame();
    const canvas = document.getElementById('vision-canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return { webgl: false };
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let colored = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] && (pixels[i] || pixels[i + 1] || pixels[i + 2])) colored++;
    return { webgl: true, error: gl.getError(), colored, width: canvas.width, height: canvas.height };
  });
  assert.equal(raster.webgl, true, 'Actual WebGL2 renderer initialized');
  assert.equal(raster.error, 0, 'Actual shaders and drawing produce no GL error');
  assert.ok(raster.colored > 0, 'Real path canvas contains painted pixels');
  await frame.locator('#viewer').screenshot({ path: path.join(artifactDirectory, request.file + '.png') });
  await click(frame.locator('#dualViewToggle'));
  await retry(async () => assert.ok(await frame.locator('#vision-canvas-secondary').isVisible()), 'Dual View paints a second canvas');
  await click(frame.locator('#playbackToggle'));
  await retry(async () => {
    frame = await visionFrame(browser);
    assert.equal(await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent).playback?.autoStart), true);
  }, 'Playback loads a real frozen Trace');
  const motions = await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent).rows.filter(row => row.type === 'motion'));
  for (const row of [motions[0], motions[Math.floor(motions.length / 2)], motions.at(-1), motions[0]]) {
    await frame.locator('#playbackScrubber').evaluate((input, value) => {
      input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true }));
    }, row.executionIndex + 1);
    await retry(async () => {
      assert.match(await frame.locator('#playbackPosition').textContent(), new RegExp(`Event ${row.executionIndex + 1} /`));
      const position = await frame.evaluate(() => getCurrentPlaybackPosition(getProjectedPlaneData(getPrimaryPlaneKey(), planes[getPrimaryPlaneKey()])));
      for (const axis of ['x', 'y', 'z', 'c']) if (Number.isFinite(row.end[axis])) assert.equal(position[axis], row.end[axis]);
      assert.ok((await frame.locator('#playbackPositionReadout').textContent()).trim().length > 0);
    }, 'Real playback seeks to the expected position');
  }
  console.log(`PASS ${request.file}: real WebGL pixels, Dual View and forward/reverse playback`);
}

async function checkProgrammedWorkOffsets(browser, frame, request, artifactDirectory) {
  await frame.locator('#plane').selectOption('xz');
  await click(frame.locator('#offsetsToggle'));
  assert.match(await frame.locator('#workReferenceShift').innerText(), /X10 Y-20 Z320/);
  await click(frame.locator('#offsetsToggle'));
  await click(frame.locator('#viewToggle'));
  await frame.locator('#zeroLines').check();
  await click(frame.locator('#viewToggle'));
  await retry(async () => {
    assert.equal(await frame.locator('line[data-zero-frame="G54"][y1="-100"][y2="-100"]').count(), 1);
    assert.equal(await frame.locator('line[data-zero-frame="G53"][y1="0"][y2="0"]').count(), 1);
  }, 'Vision projects both starting origins in machine coordinates');
  await click(frame.locator('#motionTableToggle'));
  await retry(async () => {
    const table = frame.locator('#visionTableWrap');
    assert.ok(await table.isVisible());
    const text = await table.textContent();
    assert.match(text, /G10 L2 P1 writes G54/);
    assert.match(text, /P0 common shift is unsupported/);
    const firstMove = table.locator('tbody tr').first();
    assert.match(await firstMove.locator('td').nth(5).innerText(), /Z0\.000/);
    assert.match(await firstMove.locator('td').nth(6).innerText(), /Z0\.000/);
    assert.ok(await frame.getByText('Work-offset warning', { exact: true }).isVisible());
  }, 'Vision renders the work-offset write in the motion table');
  const stopHover = await frame.evaluate(() => {
    const stop = data.rows.find(row => row.markerKind === 'programEnd');
    return makePointHoverHtml(stop.position, stop);
  });
  assert.match(stopHover, /G53/);
  assert.match(stopHover, /Z-250\.000/);
  await frame.locator('#visionTableWrap').screenshot({ path: path.join(artifactDirectory, request.file + '-table.png') });
  await click(frame.locator('#playbackToggle'));
  let rows;
  await retry(async () => {
    frame = await visionFrame(browser);
    const data = await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent));
    assert.equal(data.playback?.autoStart, true);
    rows = data.rows.filter(row => [2, 3, 4, 7].includes(row.lineNumber));
    assert.deepEqual(rows.map(row => row.type), ['motion', 'event', 'motion', 'event']);
    assert.deepEqual(rows[0].points.at(-1), { x: 20, y: -20, z: 120 });
    assert.deepEqual(rows[1].point, rows[0].points.at(-1));
    assert.deepEqual(rows[2].points[0], rows[1].point);
    assert.deepEqual(rows[2].points.at(-1), { x: 30, y: -20, z: 130 });
    assert.deepEqual(data.rows.find(row => row.lineNumber === 6).points.at(-1), { x: 0, y: 0, z: -250 });
    assert.equal(rows[3].coordinateSystem, 'G53');
  }, 'Vision shows the work-offset write between the two moves');
  for (const [row, z] of [[rows[0], 20], [rows[1], -10], [rows[2], 0], [rows[3], -250], [rows[1], -10], [rows[0], 20]]) {
    await frame.locator('#playbackScrubber').evaluate((input, value) => {
      input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true }));
    }, row.executionIndex + 1);
    await retry(async () => {
      assert.match(await frame.locator('#playbackPosition').textContent(), new RegExp(`Event ${row.executionIndex + 1} /`));
      const location = await frame.evaluate(() => getPlaybackLocation(getProjectedPlaneData(getPrimaryPlaneKey(), planes[getPrimaryPlaneKey()])));
      assert.equal(location.position.z, z);
      assert.ok(location.point);
    }, 'Vision restores the correct work coordinates on each seek');
  }
  console.log('PASS programmed work offsets: real Vision table, path placement and forward/reverse playback');
}

async function checkRetainedCAxis(browser, frame, request, artifactDirectory) {
  const close = (actual, expected) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`);
  // Independent expectations: X40 diameter is radius 20. C90 lies on +Y;
  // turning lies on +X while its stored C remains 90. SVG Y points downward.
  await retry(async () => {
    const rows = await frame.evaluate(() => {
      const projected = getProjectedPlaneData(getPrimaryPlaneKey(), planes[getPrimaryPlaneKey()]);
      return projected.rows.filter(row => [6, 9].includes(row.lineNumber))
        .map(row => ({ lineNumber: row.lineNumber, end: row.end, projectedPoints: row.projectedPoints }));
    });
    assert.equal(rows.length, 2);
    const turning = rows.find(row => row.lineNumber === 6);
    assert.equal(turning.end.c, 90);
    for (const point of turning.projectedPoints) { close(point.x, 20); close(point.y, 0); }
    const engaged = rows.find(row => row.lineNumber === 9);
    for (const point of engaged.projectedPoints) { close(point.x, 0); close(point.y, -20); }
    assert.equal(await frame.locator('#vision-svg .position-reset').count(), 2);
    const connector = await frame.locator('#vision-svg .position-reset').first().evaluate(line => ({
      x1: Number(line.getAttribute('x1')), y1: Number(line.getAttribute('y1')),
      x2: Number(line.getAttribute('x2')), y2: Number(line.getAttribute('y2')),
      dash: getComputedStyle(line).strokeDasharray, opacity: getComputedStyle(line).strokeOpacity,
      title: line.textContent
    }));
    close(connector.x1, 0); close(connector.y1, -20); close(connector.x2, 20); close(connector.y2, 0);
    assert.match(connector.dash, /^2(?:px)?,\s*4(?:px)?$/);
    close(Number(connector.opacity), 0.75);
    assert.match(connector.title, /C-axis cancellation:.*no tool motion/);
  }, 'Retained C uses the C0 turning plane and faint dotted connector');
  await click(frame.locator('#playbackToggle'));
  await retry(async () => {
    frame = await visionFrame(browser);
    assert.equal(await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent).playback?.autoStart), true);
  }, 'Retained-C playback loads');
  const entries = await frame.evaluate(() => JSON.parse(document.getElementById('vision-data').textContent).playback.entries);
  // Include mode-only blocks, the turning move, an intervening stop, and reverse seeks.
  for (const line of [3, 4, 5, 6, 7, 8, 4, 3]) {
    const entry = entries.find(entry => entry.lineNumber === line);
    assert.ok(entry, `Trace includes fixture line ${line + 1}`);
    await frame.locator('#playbackScrubber').evaluate((input, value) => {
      input.value = String(value); input.dispatchEvent(new Event('input', { bubbles: true }));
    }, entry.executionIndex + 1);
    await retry(async () => {
      const location = await frame.evaluate(() => getPlaybackLocation(getProjectedPlaneData(getPrimaryPlaneKey(), planes[getPrimaryPlaneKey()])));
      const turning = line >= 4 && line <= 6;
      assert.equal(location.position.c, 90, 'Controller C remains retained');
      close(location.point.x, turning ? 20 : 0); close(location.point.y, turning ? 0 : -20);
      const readout = await frame.locator('#playbackPositionReadout .axis-c').textContent();
      assert.match(readout, /C\s+90\.000/);
      if (turning) assert.match(readout, /\(Lathe mode; retained\)/);
      else assert.doesNotMatch(readout, /Lathe mode/);
      assert.equal(await frame.locator('#vision-svg .position-reset').count(), line >= 7 ? 2 : line >= 4 ? 1 : 0,
        'Connectors follow playback cursor, including reverse seeks');
    }, `Retained-C playback at fixture line ${line + 1}`);
    if (line === 5) await frame.locator('#viewer').screenshot({ path: path.join(artifactDirectory, request.file + '.png') });
  }
  console.log(`PASS ${request.file}: C0 turning plane, retained-C readout, dotted connectors and reverse playback`);
}

async function openTab(frame, name) {
  const tab = frame.locator('#' + name + 'Tab');
  await click(tab);
  assert.equal(await tab.getAttribute('aria-selected'), 'true', 'The ' + name + ' tab opens');
}

async function checkProfileUI(browser, request, artifacts) {
  if (['unavailable', 'scope', 'sharedWorkShift'].includes(request.phase)) {
    // VS Code can briefly keep an old webview frame next to the live one:
    // use the newest attached frame whose page script has finished.
    const frame = await retry(async () => {
      const candidates = [];
      for (const page of browser.contexts().flatMap(context => context.pages())) for (const frame of page.frames()) {
        try {
          if (frame.isDetached()) continue;
          if (request.phase === 'unavailable' ? await frame.locator('#openProfiles').count()
            : await frame.locator('#newProfile').count() && await frame.locator('body[data-ready="true"]').count()) candidates.push(frame);
        } catch {}
      }
      if (candidates.length) return candidates.at(-1);
      throw new Error('Profile panel not ready');
    }, 'Locate profile panel');
    const text = await frame.locator('body').innerText();
    assert.match(text, request.phase === 'unavailable' ? /Machine unavailable/ : /Saved in: Workspace/);
    if (request.phase === 'sharedWorkShift') {
      await openTab(frame, 'offsets');
      assert.match(await frame.locator('#workReferenceShiftHelp').innerText(), /shared touch-off puts work Z0 at machine Z\+100/);
      for (const [axis, value] of [['X', '10'], ['Y', '-20'], ['Z', '320']]) {
        await frame.locator('#workShift' + axis).fill(value);
      }
      await frame.locator('#reference-2-z').fill('-20');
      await click(frame.locator('#save'));
      await retry(async () => assert.match(await frame.locator('#notice').innerText(), /Machines saved/), 'Save the shared work reference shift');
      // The keybinding table lives on the machine page.
      await openTab(frame, 'controls');
      assert.equal(await frame.locator('#controlsBody input[data-operation="motion.referenceReturn"]').inputValue(), 'G28');
      await openTab(frame, 'cycles');
      assert.match(await frame.locator('#cyclesBody').innerText(), /Drilling - FANUC/);
      await frame.locator('body').screenshot({path:path.join(artifacts, 'profile-cycles.png')});
      await openTab(frame, 'machine');
    }
    await frame.locator('body').screenshot({path:path.join(artifacts, `profile-${request.phase}.png`)});
    return;
  }
  let frame = await visionFrame(browser);
  const input = '[data-offset-code="G54"] [data-offset-axis="x"]';
  if (request.phase === 'draft') {
    await click(frame.locator('#offsetsToggle'));
    await frame.locator(input).fill('123');
    // Input notification protects even an edit which has not been committed by blur.
  }
  if (request.phase === 'apply') await click(frame.locator('#saveOffsets'));
  if (request.phase === 'reset') await click(frame.locator('#resetOffsets'));
  await retry(async () => {
    frame = await visionFrame(browser);
    assert.equal(Number(await frame.locator(input).inputValue()), request.phase === 'reset' ? 999 : 123);
    const source = await frame.locator('#offsetSource').textContent();
    assert.match(source, request.phase === 'apply' ? /Using program overrides/ : request.phase === 'reset' ? /Using machine defaults/ : /Preview.*not applied/);
  }, 'Offset source and retained draft');
  await retry(async () => {
    frame = await visionFrame(browser);
    await frame.locator('#offsetPanel').screenshot({path:path.join(artifacts, `profile-offsets-${request.phase}.png`)});
  }, 'Capture refreshed offsets panel');
}

// The KAIJU Settings page: renders every group, filters, and draws pictures.
async function checkSettingsPage(browser, artifacts) {
  const frame = await retry(async () => {
    for (const page of browser.contexts().flatMap(context => context.pages())) for (const candidate of page.frames()) {
      try { if (await candidate.locator('#search').count() && await candidate.locator('h1', { hasText: 'KAIJU Settings' }).count()) return candidate; } catch {}
    }
    throw new Error('Settings page not ready');
  }, 'Locate KAIJU Settings');
  await frame.locator('body[data-ready="true"]').waitFor({ timeout: 15000 });
  const text = await frame.locator('#main').innerText();
  for (const heading of ['Machine', 'Alerts', 'Trace', 'Vision']) assert.match(text, new RegExp(heading));
  assert.match(text, /Live example: Format Document with your settings/);
  assert.ok(await frame.locator('[data-picture="pathStyle"] svg').count() > 0, 'Vision pictures are drawn');
  await frame.locator('body').screenshot({ path: path.join(artifacts, 'settings-page.png') });
  await click(frame.locator('[data-filter="core"]'));
  assert.match(await frame.locator('#main').innerText(), /Impossible arcs/);
  assert.doesNotMatch(await frame.locator('#main').innerText(), /Merge nearby points/);
  await frame.locator('body').screenshot({ path: path.join(artifacts, 'settings-core.png') });
}

function monitorWebviews(endpoint, workspace) {
  let stopped = false, browser;
  const task = (async () => {
    const requestFile = path.join(workspace, '.webview-request.json');
    let previousId;
    const artifacts = path.join(workspace, 'screenshots');
    fs.mkdirSync(artifacts, { recursive: true });
    while (!stopped) {
      if (fs.existsSync(requestFile)) {
        const request = JSON.parse(fs.readFileSync(requestFile, 'utf8'));
        if (request.id !== previousId) {
          previousId = request.id;
          let error;
          try {
            browser ||= await retry(() => chromium.connectOverCDP(endpoint, { timeout: 2000 }), 'Connect to isolated VS Code');
            if (request.type === 'profileUI') await checkProfileUI(browser, request, artifacts);
            else if (request.type === 'settingsPage') await checkSettingsPage(browser, artifacts);
            else if (request.type === 'decimalQSyntax') await checkDecimalQSyntax(browser, artifacts);
            else if (request.type !== 'connect') await checkVision(browser, request, artifacts);
          } catch (failure) {
            error = failure.stack || String(failure);
            if (browser) {
              for (const page of browser.contexts().flatMap(context => context.pages())) {
                await page.screenshot({ path: path.join(artifacts, 'failure-workbench.png') }).catch(() => {});
              }
            }
          }
          const resultFile = path.join(workspace, `.webview-result-${request.id}.json`);
          fs.writeFileSync(resultFile + '.tmp', JSON.stringify({ error }));
          fs.renameSync(resultFile + '.tmp', resultFile);
        }
      }
      await pause(50);
    }
  })();
  return async () => { stopped = true; await task; if (browser?.isConnected()) await browser.close(); };
}

module.exports = { monitorWebviews };
