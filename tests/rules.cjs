// Local Chrome, no remote requests, using the checked-in tournaments.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function test(browser, locale, width) {
  const page = await browser.newPage({locale, viewport: {width, height: 800}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await page.route(/^https?:/, route => route.abort());
  const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
  await page.goto(url + '#rules');
  const boards = page.locator('.boards svg');
  const button = step => page.locator(`.replay [data-step="${step}"]`);
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth === innerWidth), locale + ' at ' + width);
  await fits();
  assert.equal(await page.locator('h1').innerText(), locale.startsWith('ja') ? 'ルール' : 'Rules');
  assert.match(await page.locator('main').innerText(), /BF.*Break Fraction/);
  const checkFormulas = async () => {
    const text = await page.locator('#ranking').innerText();
    assert.match(text, /BF [＝=].*(平均勝率|average opponent win rate).*÷ 2/);
    assert.match(text, /128 × (試合数|matches played)/);
    assert.match(text, /(引き分け数|draws) × 0\.5/);
    assert.doesNotMatch(text, /小数|decimal places/);
  };
  await checkFormulas();
  const checkClockFormat = async () => {
    const text = await page.locator('#clock-format').innerText();
    assert.match(text, /持ち時間の表記方法|Clock notation/);
    assert.match(text, /1:00\/0:20\/0:10/);
    assert.match(text, /15:00\/\/2:00/);
    assert.match(text, /ソフトタイムアウト|soft timeout/);
    assert.match(text, /ハードタイムアウト|hard timeout/);
  };
  await checkClockFormat();
  assert.equal(await boards.count(), 2);
  const timing = page.locator('.timing');
  const games = locale.startsWith('ja') ? ['1局目','2局目'] : ['Game 1','Game 2'];
  assert.deepEqual(await timing.locator('thead tr:last-child th').allTextContents(),
    ['● ' + games[0], '○ ' + games[1], '○ ' + games[0], '● ' + games[1]]);
  assert.doesNotMatch(await timing.locator('tbody').evaluate(el =>
    [...el.querySelectorAll('th')].map(cell => cell.textContent).join(' ')), /\d/);
  assert.deepEqual(await timing.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    [...row.querySelectorAll('strong')].map(time => time.textContent))), [
    ['1:00','1:00','1:00','1:00'],
    ['0:57','1:00','1:00','0:57'],
    ['0:57','1:00','1:00','0:52'],
    ['0:57','1:00','1:00','0:52'],
    ['0:57','0:58','0:58','0:52'],
    ['0:57','0:55','0:58','0:52'],
    ['0:57','0:55','0:58','0:52'],
  ]);
  assert.deepEqual(await page.locator('.timing tr:last-child .running').allTextContents(), ['0:57','0:52']);
  assert.doesNotMatch(await page.locator('main').innerText(), /総当たり|round robin/i);
  assert.ok(await button(-1).isDisabled());
  const counts = () => page.locator('.colors strong').allTextContents();
  assert.deepEqual(await counts(), ['6','8','6','8']);
  await button(1).click();
  const first = await counts();
  assert.deepEqual(await page.locator('.move').allTextContents(), ['● D1','● G6']);
  await button(1).click();
  await button(-1).click();
  assert.deepEqual(await counts(), first);
  await page.locator('#language').click();
  await checkFormulas();
  await checkClockFormat();
  assert.equal(await page.locator('.last-move').count(), 2);
  await fits();
  for (let ply = 2; ply <= 50; ply++) {
    await button(1).evaluate(b => b.click());
    const [a,b,c,d] = (await counts()).map(Number);
    assert.equal(a+b, 14+ply);
    assert.equal(c+d, 14+ply);
  }
  assert.deepEqual(await counts(), ['30','34','28','36']);
  assert.ok(await button(1).isDisabled());
  await button(-50).click();
  assert.equal(await page.locator('.last-move').count(), 0);
  await button(50).click();
  assert.deepEqual(await counts(), ['30','34','28','36']);
  for (const [month, clock] of [['2026-12', '3:00/0:00/0:20'], ['2027-01', '1:00/0:00/0:20']]) {
    await page.goto(url + '#event/' + month);
    const details = page.locator('.details').first();
    await details.waitFor();
    const detailsText = await details.innerText();
    assert.match(detailsText, /2局合計で最大8スレッド|8 threads per engine across both/);
    assert.equal(await details.locator('a[href="#rules/clock-format"]').innerText(), clock);
    const headings = await details.locator('th').allTextContents();
    const lang = await page.evaluate(() => document.documentElement.lang);
    const organizerIndex = headings.indexOf(lang === 'ja' ? '主催' : 'Organizer');
    const threadsIndex = headings.indexOf(lang === 'ja' ? '並列化数' : 'Thread limit');
    assert.ok(threadsIndex >= 0 && organizerIndex === threadsIndex + 1);
    if (month === '2027-01') {
      for (const stamp of ['2027-01-23 08:00 UTC', '2027-01-23 17:00 JST', '2027-01-23 09:00 CET', '2027-01-23 03:00 EST']) {
        assert.ok(detailsText.includes(stamp), 'Missing timestamp: ' + stamp);
      }
    }
    await fits();
  }
  await page.locator('.details a[href="#rules/clock-format"]').click();
  await page.locator('#clock-format').waitFor();
  assert.match(await page.locator('#clock-format').innerText(), /1:00\/0:20\/0:10/);
  await page.goto(url + '#entry');
  const contact = page.locator('main a[href$="/contact/"]');
  await contact.waitFor();
  for (const lang of locale.startsWith('ja') ? ['en', 'ja'] : ['ja', 'en']) {
    assert.equal(await contact.getAttribute('href'), 'https://nyanyan.dev/' + lang + '/contact/');
    assert.equal(await contact.getAttribute('target'), '_blank');
    assert.equal(await contact.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await page.locator('footer a[href^="https://"]').getAttribute('target'), '_blank');
    assert.equal(await page.locator('main a[href="#schedule"]').getAttribute('target'), null);
    const entryText = await page.locator('main').innerText();
    assert.match(entryText, lang === 'ja' ? /2027年1月現在/ : /January 2027/);
    assert.match(entryText, lang === 'ja' ? /過去の大会に参加したことがある方は、連絡不要/ : /already participated.*no registration message/i);
    assert.match(entryText, lang === 'ja' ? /GGSに登録されたアカウントが必要/ : /registered account is required/i);
    assert.match(entryText, lang === 'ja' ? /山名から登録方法をご案内/ : /Takuto Yamana will send instructions on how to register/i);
    assert.equal(await page.locator('main a[href^="#event/"]').count(), 0);
    assert.equal(await page.locator('main ol').count(), 1);
    await fits();
    await page.locator('#language').click();
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1080);
    await test(browser, 'en-US', 320);
    console.log('Rules and event details OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
