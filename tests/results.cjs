// Exercise the real December results and a subsequent update without external requests.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

async function test(browser, locale, width) {
  const ja = locale.startsWith('ja');
  const page = await browser.newPage({locale, viewport: {width, height: 540}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  await page.route(/^https?:/, route => route.abort());
  const fits = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth === innerWidth), locale + ' at ' + width);
  await page.goto(url + '#event/2026-12');
  const table = page.locator('table.matchups');
  assert.ok(await table.evaluate(el => el.parentElement.scrollHeight === el.parentElement.clientHeight),
    'All rows must fit in the table wrapper even on short screens');
  assert.equal(await page.locator('table.matchups, table.score').count(), 1);
  const ids = await table.locator('tbody th a').allTextContents();
  assert.equal(ids.length, 14);
  assert.deepEqual(await table.locator('thead th').allTextContents(),
    [ja ? '順位　GGS ID' : 'Rank　GGS ID', ja ? '全体' : 'Overall', 'BF', ...ids]);
  const headingColor = await page.locator('.details th').first().evaluate(el => getComputedStyle(el).backgroundColor);
  for (const selector of ['thead th', 'tbody th', 'td.even']) {
    assert.equal(await table.locator(selector).first().evaluate(el => getComputedStyle(el).backgroundColor),
      headingColor);
  }
  assert.doesNotMatch(await table.innerText(), /平均石差|disc difference/i);
  assert.deepEqual(await table.locator('tbody th span').allTextContents(), ids.map((_,i) => String(i+1)));
  assert.equal(await table.locator('tbody tr').nth(9).locator('td').nth(1).innerText(), '0.5130');
  const overall = await table.locator('tbody td:nth-child(2)').evaluateAll(cells => cells.map(cell => ({
    counts: cell.firstChild.textContent.split('–').map(Number),
    points: parseFloat(cell.querySelector('strong').textContent),
    rate: cell.querySelector('small').textContent.split(' / ')[1],
  })));
  assert.deepEqual(overall[0], {counts:[35,68,1], points:69, rate:'66.3%'});
  const records = await table.locator('tbody tr').evaluateAll(rows => rows.map(tr =>
    [...tr.querySelectorAll('td:nth-child(n+4)')].map(cell => ({
      counts: cell.firstChild?.textContent.split('–').map(Number),
      rate: cell.querySelector('small')?.textContent,
      balance: cell.className,
    }))));
  assert.equal(records.length, 14);
  assert.deepEqual(records[0][1], {counts:[3,5,0], rate:'68.8%', balance:'positive'});
  for (const [i, row] of records.entries()) {
    const totals = [0, 0, 0];
    assert.equal(row.length, 14);
    for (const [j, cell] of row.entries()) {
      if (i === j) {
        assert.equal(cell.balance, 'self');
        continue;
      }
      const [w,d,l] = cell.counts;
      assert.equal(cell.rate, (100 * (w + d / 2) / (w+d+l)).toFixed(1) + '%');
      assert.equal(cell.balance, w === l ? 'even' : w > l ? 'positive' : 'negative');
      assert.deepEqual(records[j][i].counts, [l,d,w]);
      cell.counts.forEach((n,k) => { totals[k] += n; });
    }
    assert.deepEqual(overall[i].counts, totals);
    assert.equal(overall[i].points, totals[0] + totals[1] / 2);
    assert.equal(overall[i].rate, (100 * overall[i].points / 104).toFixed(1) + '%');
  }
  if (width < 700) {
    const first = table.locator('tbody th').first();
    const left = (await first.boundingBox()).x;
    await table.evaluate(el => { el.parentElement.scrollLeft = el.scrollWidth; });
    assert.equal((await first.boundingBox()).x, left);
    for (const selector of ['thead th','tbody tr:first-child > *']) {
      for (const index of [1,2]) {
        const cell = await table.locator(selector).nth(index).boundingBox();
        assert.ok(cell.x + cell.width <= left, 'Overall and BF must scroll away');
      }
    }
    assert.ok(await table.locator('thead th').last().evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await table.evaluate(el => { el.parentElement.scrollLeft = 0; });
  } else {
    assert.ok(await table.evaluate(el => el.parentElement.scrollWidth === el.parentElement.clientWidth));
  }
  await table.locator('a[href="#rules/ranking"]').click();
  await page.locator('#ranking').waitFor();
  assert.match(await page.locator('#ranking').innerText(), /Break Fraction/);
  await page.goto(url + '#event/2026-12');
  await table.waitFor();
  await fits();
  await table.locator('tbody a[href="#player/egrcd"]').click();
  const history = page.locator('#history');
  await history.waitFor();
  assert.equal(await page.locator('h1').innerText(), 'Egaroucid');
  assert.equal(await page.locator('#history + #machines').count(), 1);
  assert.match(await page.locator('#machines').innerText(), /i7-14700KF/);
  assert.equal(await history.locator('h2').innerText(), ja ? '大会成績' : 'Tournament results');
  const december = history.locator('tr').filter({has: page.locator('a[href="#event/2026-12"]')});
  assert.deepEqual(await history.locator('thead th').allTextContents(), ja ? ['大会名','順位'] : ['Tournament','Rank']);
  assert.deepEqual(await december.locator('th, td').allTextContents(),
    ja ? ['2026年12月大会','3位/14人'] : ['December 2026 Tournament','3 / 14']);
  await fits();
  await history.locator('a[href="#event/2026-12"]').click();
  await table.waitFor();
  await table.locator('thead a[href^="#player/"]').first().click();
  await history.waitFor();
  assert.equal(await history.locator('a[href="#event/2026-12"]').count(), 1);
  await page.goto(url + '#players');
  const people = page.locator('.participants tbody th a');
  await people.first().waitFor();
  assert.deepEqual(await page.locator('.participants thead th').allTextContents(),
    ja ? ['GGS ID','AI名','作者','国籍','使用マシン'] : ['GGS ID','Engine','Developer','Nationality','Hardware']);
  assert.ok(await page.locator('.participants tbody tr').evaluateAll(rows =>
    rows.every(row => row.cells.length === 5 && row.querySelectorAll('a[href^="#player/"]').length === 1)));
  await fits();
  const paths = await people.evaluateAll(links => links.map(link => link.hash));
  for (const id of ids) assert.ok(paths.includes('#player/' + id), id);
  await people.getByText('Nikque', {exact: true}).click();
  await history.waitFor();
  assert.equal(await history.locator('a[href="#event/2026-12"]').count(), 1);
  await page.evaluate(() => {
    window.tournaments = window.tournaments.filter(event => event.id === '2026-12');
    window.tournaments.push({id: '2027-03', month: '2027-03', start: '2027-03-01T17:00:00+09:00',
      results: [{name:'nikque', playerId:'Nikque', rank:1, wins:1, draws:0, losses:0}]});
  });
  await page.locator('#language').click();
  assert.deepEqual(await history.locator('a').evaluateAll(links => links.map(a => a.hash)),
    ['#event/2027-03', '#event/2026-12']);
  await page.evaluate(() => window.playerDirectory.push(
    {name: 'Example Engine', nationality: {ja: '日本', en: 'Japan'},
      documents: [{date: '2027-01-01', url: 'https://example.org/profile.pdf'}]},
    {ggs: 'NoData'}));
  await page.goto(url + '#players');
  const example = page.locator('.participants tr').filter({hasText: 'Example Engine'});
  assert.equal(await example.locator('td:nth-child(4) div').innerText(), ja ? 'Japan' : '日本');
  assert.equal(await page.locator('.participants a[href$="profile.pdf"]').count(), 0);
  assert.equal(await page.locator('.participants tr').filter({hasText: 'NoData'})
    .locator('td:nth-child(4) div').innerText(), '–');
  const search = page.locator('#player-search');
  await search.waitFor();
  const totalPlayers = await page.locator('.participants tbody tr').count();
  await search.fill('nikque');
  assert.deepEqual(await page.locator('.participants tbody th a').allTextContents(), ['Nikque']);
  assert.equal(await page.locator('.player-search output').innerText(), ja ? `1 of ${totalPlayers}` : `1 / ${totalPlayers}件`);
  await search.fill('egaroucid');
  assert.deepEqual(await page.locator('.participants tbody th a').allTextContents(), ['egrcd']);
  await search.fill('山名');
  assert.deepEqual(await page.locator('.participants tbody th a').allTextContents(), ['egrcd']);
  await search.fill('Takuto');
  assert.deepEqual(await page.locator('.participants tbody th a').allTextContents(), ['egrcd']);
  await search.fill('日本');
  assert.deepEqual(await page.locator('.participants tbody td a').allTextContents(), ['Example Engine']);
  await search.fill('example japan');
  assert.deepEqual(await page.locator('.participants tbody td a').allTextContents(), ['Example Engine']);
  await page.locator('#language').click();
  assert.equal(await search.inputValue(), 'example japan');
  assert.deepEqual(await page.locator('.participants tbody td a').allTextContents(), ['Example Engine']);
  await page.locator('#language').click();
  await search.fill('no-such-engine-xyz');
  assert.equal(await page.locator('.participants').count(), 0);
  assert.equal(await page.locator('.search-empty').count(), 1);
  await search.fill('');
  assert.equal(await page.locator('.participants tbody tr').count(), totalPlayers);
  assert.equal(await page.locator('.player-search output').innerText(), '');
  await fits();
  await page.locator('.participants td a[href="#player/Example%20Engine"]').click();
  await history.waitFor();
  assert.equal(await page.locator('h1').innerText(), 'Example Engine');
  const nationality = page.locator('.details tr').filter({hasText: /国籍|Nationality/});
  assert.equal(await nationality.locator('td').innerText(), ja ? 'Japan' : '日本');
  assert.equal(await page.locator('#documents a').getAttribute('href'), 'https://example.org/profile.pdf');
  await page.locator('#language').click();
  assert.equal(await nationality.locator('td').innerText(), ja ? '日本' : 'Japan');
  await page.goto(url + '#player/NoData');
  await page.locator('h1').getByText('NoData', {exact: true}).waitFor();
  assert.equal(await nationality.locator('td').innerText(), '–');
  await fits();
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome'});
  try {
    await test(browser, 'ja-JP', 1280);
    await test(browser, 'ja-JP', 360);
    await test(browser, 'en-US', 320);
    console.log('Results and player history OK');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
