// Optional browser test. Playwright and Chrome, no network, no production data writes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');

async function checkHomeStart(page, japanese) {
  const time = page.locator('main .listing time');
  assert.equal(await time.count(), 1);
  assert.match(await time.innerText(), japanese ? /17:00 JST$/ : /08:00 UTC$/);
  assert.equal(await time.evaluate(el => getComputedStyle(el).fontWeight), japanese ? '700' : '400');
}

async function checkStartTimes(page, japanese, expected) {
  const times = page.locator('.start-times time');
  await times.first().waitFor();
  assert.deepEqual(await times.allTextContents(), expected);
  assert.deepEqual(await times.evaluateAll(els => els.map(el => getComputedStyle(el).fontWeight)),
    expected.map(value => japanese && value.endsWith(' JST') ? '700' : '400'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
}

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
    if (!['index.html', 'site.js', 'style.css', 'assets/ggsb-arena.png'].includes(file)) return route.abort();
    return route.fulfill({path: path.join(root, file)});
  });
  await page.clock.install({time: new Date('2026-12-19T07:58:00Z')});
  await page.goto('https://preview.test/');
  const headings = page.locator('main > h2');
  const ja = locale.startsWith('ja');
  const winter = ['2026-12-19 08:00 UTC', '2026-12-19 17:00 JST', '2026-12-19 09:00 CET', '2026-12-19 03:00 EST'];
  await checkHomeStart(page, ja);
  const upcoming = ja ? '今後の大会' : 'Upcoming tournaments';
  const results = ja ? '最新の大会結果' : 'Latest results';
  assert.deepEqual(await headings.allTextContents(), [upcoming, results]);
  assert.deepEqual(await page.locator('header nav a').evaluateAll(els => els.map(a => a.getAttribute('href'))),
    ['#home', '#results', '#rules', '#players', '#entry']);
  assert.equal(await page.locator('header a[href="#results"]').textContent(), ja ? '大会結果' : 'Results');
  assert.equal(await page.locator('header a[href="#rules"]').textContent(), ja ? 'ルール' : 'Rules');
  const screenshot = page.locator('#ggsb img');
  await screenshot.scrollIntoViewIfNeeded();
  await screenshot.evaluate(image => image.decode());
  assert.equal(await screenshot.evaluate(image => image.naturalWidth), 1524);
  assert.equal(await page.locator('#ggsb p a').getAttribute('href'), 'https://github.com/Nyanyan/GGSB/releases');
  assert.equal(await page.locator('.listing thead th').count(), 4);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  assert.equal(await page.locator('iframe, a[href$="/video"]').count(), 0);
  event.youtube = 'https://www.youtube.com/watch?v=' + video;
  await page.clock.fastForward(31000);
  await page.waitForSelector('a[href="#event/2026-12/video"]');
  await page.clock.fastForward(100000);
  assert.deepEqual(await headings.allTextContents(), [ja ? '開催中' : 'In progress', upcoming, results]);
  await checkHomeStart(page, ja);
  assert.equal(await page.locator('main > h2:first-of-type + table a[href="#event/2026-12"]').count(), 1);
  assert.equal(await page.locator('a[href="#event/2026-12"]').count(), 1);
  await page.click('a[href="#event/2026-12/video"]');
  const frame = page.locator('#video iframe');
  await frame.waitFor();
  await checkStartTimes(page, ja, winter);
  await page.frameLocator('iframe').getByText('Test player').waitFor();
  assert.equal(await page.locator('#video a').getAttribute('href'), event.youtube);
  assert.equal(await frame.getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin');
  await page.click('#language');
  await checkStartTimes(page, !ja, winter);
  await page.clock.fastForward(120000);
  event.results = [{rank: 1, name: 'AI-1', wins: 2, draws: 0, losses: 0}];
  await page.clock.fastForward(31000);
  await page.waitForSelector('table.matchups');
  assert.equal(await page.locator('.matchups thead th').count(), 3);
  assert.match(await page.locator('.matchups tbody').innerText(), /100\.0%/);
  assert.equal(await page.locator('iframe').count(), 1);
  assert.equal(requests, 1, 'An update must not interrupt playback');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await page.goto('https://preview.test/#results');
  await page.waitForSelector('.listing');
  await checkStartTimes(page, !ja, winter);
  assert.equal(await page.locator('#video, iframe').count(), 0);
  assert.match(await page.locator('main').innerText(), /AI-1/);
  await page.goto('https://preview.test/#home');
  await page.locator('#ggsb').waitFor();
  await checkHomeStart(page, !ja);
  assert.deepEqual(await headings.allTextContents(), ja ? ['Upcoming tournaments', 'Latest results'] : ['今後の大会', '最新の大会結果']);
  // Verify home shows only the latest 1 finished tournament while #results lists all of them.
  await page.evaluate(() => {
    const base = window.tournaments[0];
    window.tournaments = [
      {...base, id: '2026-11', month: '2026-11', start: '2026-11-21T17:00:00+09:00', results: [{rank: 1, name: 'AI-Old', wins: 2, draws: 0, losses: 0}]},
      {...base, id: '2026-12', month: '2026-12', start: '2026-12-19T17:00:00+09:00', results: [{rank: 1, name: 'AI-Latest', wins: 2, draws: 0, losses: 0}]},
    ];
  });
  await page.goto('https://preview.test/#results');
  await page.waitForSelector('.listing');
  assert.deepEqual(await page.locator('.listing tbody th > a:first-child').evaluateAll(els => els.map(a => a.getAttribute('href'))),
    ['#event/2026-12', '#event/2026-11']);
  await page.goto('https://preview.test/#home');
  await page.locator('#ggsb').waitFor();
  assert.deepEqual(await page.locator('.listing tbody th > a:first-child').evaluateAll(els => els.map(a => a.getAttribute('href'))),
    ['#event/2026-12']);
  // The US and Europe change clocks on different dates. Check both date boundaries too.
  await page.evaluate(() => {
    const future = {...window.tournaments[0], results: null, youtube: null};
    window.tournaments = [
      {...future, id: '2027-03', month: '2027-03', start: '2027-03-20T22:15:00Z'},
      {...future, id: '2027-07', month: '2027-07', start: '2027-07-01T01:30:00Z'},
      {...future, id: '2027-08', month: '2027-08', start: null},
    ];
  });
  await page.goto('https://preview.test/#schedule');
  await checkStartTimes(page, !ja, [
    '2027-03-20 22:15 UTC', '2027-03-21 07:15 JST', '2027-03-20 23:15 CET', '2027-03-20 18:15 EDT',
    '2027-07-01 01:30 UTC', '2027-07-01 10:30 JST', '2027-07-01 03:30 CEST', '2027-06-30 21:30 EDT',
  ]);
  assert.match(await page.locator('.listing tbody tr').last().innerText(), ja ? /TBA/ : /未定/);
  assert.deepEqual(errors, []);
  await page.close();
}

async function testLocalFile(browser) {
  const page = await browser.newPage({locale: 'ja-JP'});
  page.setDefaultTimeout(5000);
  const url = pathToFileURL(path.join(root, 'index.html')).href;
  const origin = 'https://othello-tournament.nyanyan.dev';
  const requests = [];
  await page.route(/^https?:/, route => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin === origin && target.pathname === '/player.html') {
      return route.fulfill({path: path.join(root, 'player.html')});
    }
    if (target.host === 'www.youtube-nocookie.com') {
      requests.push([target.pathname, request.headers().referer]);
      return route.fulfill({contentType: 'text/html', body: '<p>Test player</p>'});
    }
    return route.abort();
  });
  await page.goto(url + '#event/2026-12/video');
  await page.frameLocator('#video iframe').frameLocator('iframe').getByText('Test player').waitFor();
  const id = new URL(await page.locator('#video a').getAttribute('href')).searchParams.get('v');
  await page.click('#language');
  await page.goto(url + '#results');
  await page.locator('.listing').waitFor();
  assert.equal(await page.locator('#video, iframe').count(), 0);
  assert.deepEqual(requests, [['/embed/' + id, origin + '/']]);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1280);
    await test(browser, 'en-US', 360);
    await testLocalFile(browser);
    console.log('Broadcast and results OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
