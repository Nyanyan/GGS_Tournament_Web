// Optional browser test. Playwright and Chrome, no network, no production data writes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

async function test(browser, locale, width) {
  const page = await browser.newPage({locale, viewport: {width, height: 800}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  const event = {
    id: '2026-12', month: '2026-12', start: '2026-12-19T17:00:00+09:00',
    format: 's8r14', minutes: 3, rules: [], participants: [], results: null,
  };
  const video = 'DemoVideo01';
  let requests = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.host === 'www.youtube-nocookie.com' && url.pathname === '/embed/' + video) {
      requests++;
      return route.fulfill({contentType: 'text/html', body: '<p>Test player</p>'});
    }
    if (url.host !== 'preview.test') return route.abort();
    if (url.pathname === '/tournaments.js') {
      return route.fulfill({contentType: 'text/javascript', body:
        'window.playerDirectory=[];window.tournaments=' + JSON.stringify([event])});
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!['index.html', 'site.js', 'style.css'].includes(file)) return route.abort();
    return route.fulfill({path: path.join(root, file)});
  });
  await page.clock.install({time: new Date('2026-12-19T07:58:00Z')});
  await page.goto('https://preview.test/');
  assert.equal(await page.locator('iframe, a[href$="/video"]').count(), 0);
  event.youtube = 'https://www.youtube.com/watch?v=' + video;
  await page.clock.fastForward(31000);
  await page.click('a[href="#event/2026-12/video"]');
  const frame = page.locator('#video iframe');
  await frame.waitFor();
  await page.frameLocator('iframe').getByText('Test player').waitFor();
  assert.equal(await page.locator('#video a').getAttribute('href'), event.youtube);
  assert.equal(await frame.getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin');
  await page.click('#language');
  await page.clock.fastForward(120000);
  event.results = [{rank: 1, name: 'AI-1', wins: 2, draws: 0, losses: 0}];
  await page.clock.fastForward(31000);
  await page.waitForSelector('table.score');
  assert.equal(await page.locator('iframe').count(), 1);
  assert.equal(requests, 1, 'An update must not interrupt playback');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await page.goto('https://preview.test/#results');
  await page.waitForSelector('.listing');
  await frame.waitFor();
  assert.match(await page.locator('main').innerText(), /AI-1/);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1280);
    await test(browser, 'en-US', 360);
    console.log('Broadcast and results OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
