// Exercise the real December results and a subsequent update without external requests.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

async function test(browser, locale, width) {
  const ja = locale.startsWith('ja');
  const page = await browser.newPage({locale, viewport: {width, height: 850}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await page.route(/^https?:/, route => route.abort());
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth === innerWidth), locale + ' at ' + width);
  await page.goto(url + '#event/2026-12');
  const standings = page.locator('table.score');
  const ids = await standings.locator('tbody a').allTextContents();
  assert.equal(ids.length, 14);
  assert.deepEqual((await standings.locator('thead th').allTextContents()).slice(-2),
    [ja ? '勝ち点' : 'Points', 'BF']);
  assert.doesNotMatch(await standings.innerText(), /平均石差|disc difference/i);
  assert.equal(await standings.locator('tbody tr').nth(9).locator('td').last().innerText(), '0.5130');
  await fits();
  await standings.locator('a[href="#player/egrcd"]').click();
  const history = page.locator('#history');
  await history.waitFor();
  assert.equal(await page.locator('h1').innerText(), 'Egaroucid');
  assert.equal(await page.locator('#history + #machines').count(), 1);
  assert.match(await page.locator('#machines').innerText(), /i7-14700KF/);
  assert.equal(await history.locator('h2').innerText(), ja ? '大会成績' : 'Tournament results');
  assert.deepEqual(await history.locator('td div').allTextContents(), ['3 / 14','31','70','3','66','0.5097']);
  await fits();
  await history.locator('a[href="#event/2026-12"]').click();
  await standings.waitFor();
  await page.goto(url + '#players');
  const people = page.locator('.participants .player-link');
  await people.first().waitFor();
  const paths = await people.evaluateAll(links => links.map(link => link.hash));
  for (const id of ids) assert.ok(paths.includes('#player/' + id), id);
  await page.locator('.player-link[href="#player/Nikque"]').click();
  await history.waitFor();
  assert.equal(await page.locator('h1').innerText(), 'Nikque');
  assert.equal(await history.locator('a').first().getAttribute('href'), '#event/2026-12');
  await page.evaluate(() => {
    window.tournaments.push({id: '2027-03', month: '2027-03', start: '2027-03-01T17:00:00+09:00',
      results: [{name:'nikque', playerId:'Nikque', rank:1, wins:1, draws:0, losses:0}]});
  });
  await page.locator('#language').click();
  assert.deepEqual(await history.locator('a').evaluateAll(links => links.map(a => a.hash)),
    ['#event/2027-03', '#event/2026-12']);
  await fits();
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1280);
    await test(browser, 'en-US', 360);
    console.log('Results and player history OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
