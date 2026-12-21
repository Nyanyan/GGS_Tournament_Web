// Exercise tournament game record list, interactive viewer, GGSB evaluation graph and GGF copy.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

async function test(browser, locale, width) {
  const ja = locale.startsWith('ja');
  const page = await browser.newPage({locale, viewport: {width, height: 700}});
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await page.route(/^https?:/, route => route.abort());
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async text => { window.__copied.push(text); }
      },
      configurable: true,
    });
  });
  const fits = async (label = '') => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth === innerWidth), `${locale} at ${width} ${label}`);

  // 1. Open December 2026 tournament and click Overall cell for egrcd
  await page.goto(url + '#event/2026-12');
  const table = page.locator('table.matchups');
  await table.waitFor();
  const egrcdRow = table.locator('tbody tr').filter({has: page.locator('th a[href="#player/egrcd"]')});
  await egrcdRow.locator('td:nth-child(2) a.cell-link').click();
  await page.locator('.games-table').waitFor();
  assert.equal(await page.evaluate(() => location.hash), '#event/2026-12/games/egrcd');
  const egrcdRows = await page.locator('.games-table tbody tr').count();
  assert.equal(egrcdRows, 104);
  const posBg = await page.locator('.games-table tbody tr.positive td').first().evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(posBg, 'rgb(215, 241, 223)');
  const negBg = await page.locator('.games-table tbody tr.negative td').first().evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(negBg, 'rgb(251, 224, 223)');
  await fits('games-list-overall');

  // 2. Test GGF copy from list
  const firstCopy = page.locator('.games-table .copy-ggf').first();
  await firstCopy.click();
  await page.waitForFunction(() => window.__copied.length === 1);
  const listGgf = await page.evaluate(() => window.__copied[0]);
  assert.match(listGgf, /^\(;GM\[Othello\]PC\[GGS\]PB\[.+?\]PW\[.+?\]TI\[.+?\]TY\[s8r14\]BO\[8 /);
  assert.match(listGgf, /RE\[[+-]?\d+\]\)$/);

  // 3. Navigate back to results and click head-to-head cell egrcd vs virtuost
  await page.locator('.games-nav a[href="#event/2026-12/matchups"]').click();
  await table.waitFor();
  const h2hLink = egrcdRow.locator('a.cell-link[href="#event/2026-12/games/egrcd/virtuost"]');
  await h2hLink.click();
  await page.locator('.games-table').waitFor();
  assert.equal(await page.evaluate(() => location.hash), '#event/2026-12/games/egrcd/virtuost');
  const h2hRows = await page.locator('.games-table tbody tr').count();
  assert.equal(h2hRows, 8);
  assert.equal(await page.locator('.games-table tbody tr').first().locator('.copy-ggf').count(), 2);
  const allNames = await page.locator('.games-table tbody tr').allInnerTexts();
  for (const rowText of allNames) {
    assert.match(rowText, /egrcd/);
    assert.match(rowText, /virtuost/);
  }
  await fits('games-list-h2h');

  // 4. Open a synchro game viewer from the list
  await page.locator('.games-table tbody tr a.result-link').first().click();
  await page.locator('.game-viewer').waitFor();
  assert.equal(await page.locator('.game-viewer .boards figure').count(), 2);
  await fits('game-viewer-initial');

  // 5. Verify replay controls & keyboard navigation (opens at final position)
  const replayBtnBoxes = await page.locator('.game-replay button').evaluateAll(els =>
    els.map(el => { const r = el.getBoundingClientRect(); return {y: r.top, bottom: r.bottom}; }));
  assert.equal(replayBtnBoxes.length, 5);
  for (const box of replayBtnBoxes) {
    assert.ok(Math.abs(box.y - replayBtnBoxes[0].y) < 2, `Replay buttons wrapped at width ${width}`);
  }
  const outputBox = await page.locator('.game-replay output').boundingBox();
  if (width <= 560) {
    assert.ok(outputBox.y >= replayBtnBoxes[0].bottom - 1, `Counter should sit cleanly below buttons at width ${width}`);
  } else {
    assert.ok(Math.abs(outputBox.y + outputBox.height / 2 - (replayBtnBoxes[0].y + (replayBtnBoxes[0].bottom - replayBtnBoxes[0].y) / 2)) < 4,
      `Counter should stay inline with buttons at width ${width}`);
  }
  const counter = page.locator('.game-replay output');
  const readPlaced = async () => {
    const txt = await counter.innerText();
    const m = txt.match(/(\d+)\s*\/\s*(\d+)/);
    assert.ok(m, 'Unexpected counter text: ' + txt);
    return [Number(m[1]), Number(m[2])];
  };
  const [initPlaced, maxMoves] = await readPlaced();
  assert.equal(initPlaced, maxMoves);
  assert.ok(maxMoves >= 40, 'Expected at least 40 moves, got ' + maxMoves);

  await page.locator(`.game-replay button[data-gstep="-${maxMoves}"]`).click();
  assert.deepEqual(await readPlaced(), [0, maxMoves]);
  await page.locator('.game-replay button[data-gstep="1"]').click();
  assert.deepEqual(await readPlaced(), [1, maxMoves]);
  await page.locator(`.game-replay button[data-gstep="${maxMoves}"]`).click();
  assert.deepEqual(await readPlaced(), [maxMoves, maxMoves]);
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await readPlaced(), [maxMoves - 1, maxMoves]);
  await page.keyboard.press('ArrowRight');
  assert.deepEqual(await readPlaced(), [maxMoves, maxMoves]);

  // 6. Verify GGSB evaluation graph rendering, mode switching, and click scrubbing
  const svg = page.locator('.eval-graph svg.eval-svg');
  await svg.waitFor();
  assert.ok(await svg.locator('polyline').count() >= 1, 'Expected evaluation polylines');
  assert.ok(await svg.locator('circle, rect').count() >= 4, 'Expected evaluation markers');

  // Click middle of graph plot area
  const hit = svg.locator('.plot-hit');
  await hit.scrollIntoViewIfNeeded();
  const hitBox = await hit.boundingBox();
  assert.ok(hitBox && hitBox.width > 50, 'Plot hit area must be visible');
  await hit.click();
  const [midPlaced] = await readPlaced();
  assert.ok(midPlaced > 5 && midPlaced < maxMoves - 5, 'Graph click should jump near middle: ' + midPlaced);

  // Switch graph modes (Board 1 -> Board 2 -> Combined)
  await page.locator('.graph-mode button[data-gmode="0"]').click();
  assert.equal(await page.locator('.graph-mode button[data-gmode="0"]').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.locator('.eval-graph svg.eval-svg polyline').count() >= 1);
  await page.locator('.graph-mode button[data-gmode="1"]').click();
  assert.equal(await page.locator('.graph-mode button[data-gmode="1"]').getAttribute('aria-pressed'), 'true');
  await page.locator('.graph-mode button[data-gmode="-1"]').click();
  assert.equal(await page.locator('.graph-mode button[data-gmode="-1"]').getAttribute('aria-pressed'), 'true');

  // 7. Copy GGF from viewer
  const viewerCopyBtns = page.locator('.ggf-actions .copy-ggf');
  assert.equal(await viewerCopyBtns.count(), 2);
  await viewerCopyBtns.first().click();
  await page.waitForFunction(() => window.__copied.length === 2);
  const viewerGgf = await page.evaluate(() => window.__copied[1]);
  assert.match(viewerGgf, /^\(;GM\[Othello\]PC\[GGS\]PB\[.+?\]PW\[.+?\]/);
  assert.match(viewerGgf, /\b[BW]\[[A-H][1-8]/);

  // 8. Language toggle preserves viewer and fits viewport
  const beforeTitle = await page.locator('.eval-graph h2').innerText();
  assert.equal(beforeTitle, ja ? '評価値グラフ' : 'Evaluation graph');
  await page.locator('#language').click();
  const afterTitle = await page.locator('.eval-graph h2').innerText();
  assert.equal(afterTitle, ja ? 'Evaluation graph' : '評価値グラフ');
  await fits('game-viewer-after-lang-toggle');

  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1280);
    await test(browser, 'ja-JP', 360);
    await test(browser, 'en-US', 320);
    console.log('Games list, viewer, graph and GGF OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
