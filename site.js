'use strict';

const main = document.querySelector('main');
const header = document.querySelector('header');
const footer = document.querySelector('footer');
let language = /^ja(?:-|$)/i.test(navigator.language) ? 'ja' : 'en';
const t = (ja, en) => language === 'ja' ? ja : en;
const escapeHTML = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const localized = value => typeof value === 'object' ? value[language] || value.en || value.ja : value;
const copy = value => escapeHTML(localized(value));

function profileLink(documentPath) {
  if (!documentPath) return '';
  const path = localized(documentPath);
  if (!/^(https:\/\/|[\w.-]+\/)/i.test(path)) return '';
  return `<a href="${escapeHTML(path)}">${t('アピール文書', 'Engine profile')}</a>`;
}

const siteName = () => t('GGS オセロAI大会', 'GGS Othello AI Tournament');
const labels = () => ({
  home: t('ホーム', 'Home'), schedule: t('大会案内', 'Schedule'), results: t('大会結果', 'Results'),
  rules: t('基本ルール', 'Rules'), players: t('参加者', 'Participants'), entry: t('参加方法', 'How to enter'),
});

function renderFrame(active) {
  const links = Object.entries(labels()).map(([key, label]) =>
    `<a href="#${key}" ${key === active ? 'aria-current="page"' : ''}>${label}</a>`).join('');
  header.innerHTML = `
    <button id="menu" aria-controls="nav" aria-expanded="false">${t('メニュー', 'Menu')}</button>
    <nav id="nav" aria-label="${t('メインメニュー', 'Main menu')}">${links}</nav>
    <button id="language" lang="${t('en','ja')}">${t('English', '日本語')}</button>`;
  footer.innerHTML = `
    ${t('オセロ・Othelloは株式会社メガハウスの登録商標です。<br>', '')}
    TM &amp; © Othello,Co. and MegaHouse<br>
    © <a href="https://nyanyan.dev/${language}/">Takuto Yamana</a>`;

  header.querySelector('#language').onclick = () => {
    language = t('en', 'ja');
    render(true);
    header.querySelector('#language').focus({preventScroll: true});
  };
  const menu = header.querySelector('#menu');
  header.classList.remove('open');
  menu.onclick = () => {
    const expanded = header.classList.toggle('open');
    menu.setAttribute('aria-expanded', expanded);
    menu.textContent = expanded ? t('閉じる', 'Close') : t('メニュー', 'Menu');
  };
}

function eventName(event) {
  if (event.name) return copy(event.name);
  const month = new Date(event.month + '-01T00:00:00Z');
  return t(`${month.getUTCFullYear()}年${month.getUTCMonth()+1}月大会`,
    month.toLocaleDateString('en-GB', {year: 'numeric', month: 'long', timeZone: 'UTC'}) + ' Tournament');
}

function dateTime(iso) {
  if (!iso) return t('未定', 'TBA');
  const date = new Date(iso);
  const display = date.toLocaleString(t('ja-JP','en-GB'), {
    timeZone: t('Asia/Tokyo', 'UTC'), month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return `<time datetime="${escapeHTML(iso)}">${display} ${t('JST','UTC')}</time>`;
}

function phase(event) {
  if (event.results?.length) return 'finished';
  if (Date.parse(event.start) <= Date.now()) return 'pending';
  if (Date.parse(event.deadline) <= Date.now()) return 'closed';
  return event.form ? 'open' : 'planned';
}
function status(event) {
  return {
    finished: t('開催終了', 'Finished'),
    pending: t('結果待ち', 'Results pending'),
    closed: t('受付終了', 'Entries closed'),
    open: t('参加受付中', 'Entries open'),
    planned: t('受付前', 'Not yet open'),
  }[phase(event)];
}
function eventLink(event) {
  const organizer = event.external
    ? `<br><small>${t('主催　', 'Organizer ')}${copy(event.external.organizer)}</small>` : '';
  return `<a href="#event/${event.id}">${eventName(event)}</a>${organizer}`;
}

function timeControl(event) {
  const base = t(`各${event.minutes}分`, `${event.minutes} min per player`);
  return base + (event.extraSeconds ? t(`＋追加時間${event.extraSeconds}秒`, ` + ${event.extraSeconds} sec extra time`) : '');
}

function registration(event) {
  if (event.external) return `<a href="#event/${event.id}/entry">${t('参加方法', 'How to enter')}</a>`;
  if (phase(event) !== 'open') return status(event);
  return `<a href="${copy(event.form)}">${t('Googleフォームで申し込む', 'Enter via Google Forms')}</a>`;
}

// On narrow screens each record gets its own visible column labels.
function listing(headings, rows) {
  return `<table class="listing">
    <thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((cell, i) =>
      i === 0 ? `<th scope="row">${cell}</th>`
        : `<td><span aria-hidden="true">${headings[i]}</span><div>${cell}</div></td>`
    ).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

function upcoming(events) {
  if (!events.length) return `<p>${t('次回の開催日は未定です。','The next date has yet to be announced.')}</p>`;
  const headings = t(['大会名', '開催日時', '対戦方式', '持ち時間', '参加者', '参加申込'],
    ['Tournament', 'Date and time', 'Format', 'Time control', 'Entries', 'Registration']);
  return listing(headings, events.map(event => [
    eventLink(event),
    dateTime(event.start),
    copy(event.format) + (event.tentative ? t('（予定）', ' (provisional)') : ''),
    timeControl(event),
    event.participants.length ? `<a href="#event/${event.id}/players">${event.participants.length}</a>`
      : t('未発表', 'TBA'),
    registration(event),
  ]));
}

function archive(events) {
  const previous = `<p><a href="https://hcyrano.github.io/GGS-Tournaments/#/archive/2026">${t(
    '2026年の大会結果', '2026 results')}</a>${t('（HCyranoさんのサイト）',' on HCyrano’s GGS Tournaments site')}</p>`;
  if (!events.length) return previous;
  const headings = t(['大会名','開催日時','参加数','優勝'], ['Tournament','Date and time','Engines','Winner']);
  return listing(headings, events.map(event => [
    eventLink(event), dateTime(event.start), event.results?.length || event.participants.length || '–',
    phase(event) === 'pending' ? status(event)
      : event.results.filter(r => r.rank === 1).map(r => copy(r.name)).join(' / '),
  ])) + previous;
}

// Example after d3 c3 b3 d2 e6 f5 f3 b2 c4 f6, not a tournament record.
function positionExample() {
  const position = [
    '........', '.W.W....', '.BWW.B..', '..BWB...',
    '...BWW..', '....BW..', '........', '........',
  ];
  const files = [...'ABCDEFGH'].map((file, i) =>
    `<text x="${i * 30 + 15}" y="-6">${file}</text>`).join('');
  const ranks = position.map((row, i) => {
    const y = i * 30 + 15;
    const discs = [...row].map((color, j) => color === '.' ? '' :
      `<circle cx="${j * 30 + 15}" cy="${y}" r="12.5" fill="${color === 'W' ? 'white' : 'black'}"/>`).join('');
    return `<text x="-12" y="${y + 5}">${i + 1}</text>${discs}`;
  }).join('');
  return `<figure>
    <svg viewBox="-22 -22 266 266" role="img" aria-label="${t('黒6石、白8石の盤面','Six black and eight white discs')}">
      <defs><pattern id="square" width="30" height="30" patternUnits="userSpaceOnUse">
        <rect width="30" height="30" stroke="black" stroke-width="1.2" fill="#179359"/>
      </pattern></defs>
      <rect width="240" height="240" fill="url(#square)" stroke="black" stroke-width="2"/>
      <circle cx="60" cy="60" r="3"/><circle cx="180" cy="60" r="3"/>
      <circle cx="60" cy="180" r="3"/><circle cx="180" cy="180" r="3"/>
      <g text-anchor="middle" font-size="15">${files}${ranks}</g>
    </svg>
    <figcaption>${t('開始局面の例（s8r14）', 'Example start (s8r14)')}</figcaption>
  </figure>`;
}

function synchro() {
  return `<h2>${t('シンクロ戦のルール','How paired games work')}</h2>
    <div class="example">
      ${positionExample()}
      <div>
        <p>${t('GGSのシンクロ戦では、同じ局面から黒と白を入れ替えて2局を同時に打ちます。たとえば、対局形式が「s8r14」なら、8×8の盤に14石をランダムに配置して始めます。',
          'In a GGS synchro match, two engines play both colors simultaneously from the same starting position. In the s8r14 format, the 8×8 board starts with 14 randomly placed discs.')}</p>
        <p>${t('2局の石数を合計し、多い方が勝ちです。合計が同じなら引き分けです。',
          'The engine with more discs across both games wins the match. Equal totals mean a draw.')}</p>
        <table class="score" aria-label="${t('石数の計算例','Example disc totals')}">
          <thead><tr>${t(['AI', '1局目', '2局目', '合計'], ['Engine','Game 1','Game 2','Total'])
            .map(col => `<th scope="col">${col}</th>`).join('')}</tr></thead>
          <tbody>
            <tr><th scope="row">A</th><td>● 30</td><td>○ 36</td><td>66</td></tr>
            <tr><th scope="row">B</th><td>○ 34</td><td>● 28</td><td>62</td></tr>
          </tbody>
        </table>
        <p>${t('この例では、どちらのAIも白番で勝ちましたが、合計で4石多く取ったAの勝ちです。',
          'Both engines won as White. A wins the match by four discs.')}</p>
      </div>
    </div>`;
}

function schedule(next) {
  return upcoming(next) + (next.length ? `<p>${t(
    '大会名を選ぶと開催要項を確認できます。お申し込みの手順は<a href="#entry">参加方法</a>をご覧ください。',
    'Select a tournament for its rules and details. See <a href="#entry">how to enter</a> for registration instructions.'
  )}</p>` : '');
}

function resultsPage(next, past) {
  const notice = !past.length && next.length
    ? `<p>${t(`${eventName(next[0])}の結果は終了後に掲載します。`,
      `Results for the ${eventName(next[0])} will be posted after the event.`)}</p>` : '';
  return notice + archive(past);
}

function home(next, past) {
  const ggs = '<a href="https://skatgame.net/mburo/ggs/">GGS (Generic Game Server)</a>';
  return `<h1 class="site-title">${siteName()}</h1>
    <p class="about">${t(`${ggs} で開催するオセロAIのオンライン大会です。`,
      `An online tournament for Othello engines on ${ggs}.`)}</p>
    <h2>${t('今後の大会', 'Upcoming tournaments')}</h2>
    ${schedule(next)}
    <h2>${labels().results}</h2>
    ${resultsPage(next, past)}`;
}

function overview(event) {
  const rows = [
    [t('開催日時', 'Date and time'), dateTime(event.start)],
    [t('対戦方式', 'Format'), copy(event.format)],
    [t('持ち時間', 'Time control'), timeControl(event)],
    ...event.rules.map(([name, value]) => [copy(name), copy(value)]),
  ];
  if (event.external) rows.unshift([t('主催', 'Organizer'),
    `<a href="${copy(event.external.url)}">${copy(event.external.organizer)}</a>`]);
  if (event.ggsId) rows.push([t('GGS大会ID', 'GGS tournament ID'), copy(event.ggsId)]);
  if (event.youtube) rows.push([t('大会配信', 'Broadcast'),
    `<a href="${copy(event.youtube)}">${t('YouTubeで見る', 'Watch on YouTube')}</a>`]);
  const heading = !event.tentative ? t('開催要項', 'Event details')
    : ['finished', 'pending'].includes(phase(event)) ? t('告知時の開催要項', 'Originally announced details')
    : t('開催要項（予定）', 'Event details (provisional)');
  return `<h2>${heading}</h2>
    <table class="details"><tbody>${rows.map(([label, value]) =>
      `<tr><th scope="row">${label}</th><td>${value}</td></tr>`).join('')}</tbody></table>
    ${event.notice ? `<p>${copy(event.notice)}</p>` : ''}
    <p><a href="#rules">${t('基本ルール', 'General rules')}</a></p>`;
}

function standings(event) {
  const columns = t(['順位','AI名','勝','分','敗','勝点'], ['Rank','Engine','W','D','L','Points']);
  const showAverage = event.results.some(row => row.average != null);
  if (showAverage) columns.splice(-1, 0, t('平均石差', 'Avg. disc difference'));
  const difference = value => value == null ? '–' : (value > 0 ? '+' : '') + value.toFixed(2);
  return `<h2>${labels().results}</h2><div class="table-wrap"><table class="score">
    <thead><tr>${columns.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>
    <tbody>${event.results.map(({rank, name, wins, draws, losses, points, average}) =>
      `<tr><td>${rank}</td><th scope="row">${copy(name)}</th><td>${wins}</td><td>${draws}</td>
      <td>${losses}</td>${showAverage ? `<td>${difference(average)}</td>` : ''}
      <td>${points ?? wins + draws / 2}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

function participants(event) {
  if (!event.participants.length && event.results?.length) {
    return `<ul>${event.results.map(row => `<li>${copy(row.name)}</li>`).join('')}</ul>`;
  }
  if (!event.participants.length) return `<p>${t('参加者とアピール文書は、集まり次第ここに掲載します。',
    'The list of entrants and their engine profiles will appear here as we receive them.')}</p>`;
  return event.participants.map(p => `<article class="player">
    <h3>${copy(p.name)}</h3>
    ${p.author ? `<span>${copy(p.author)}</span>` : ''}
    ${p.profile ? `<p>${copy(p.profile)}</p>` : ''}
    ${profileLink(p.document)}
  </article>`).join('');
}

function entryInfo(event) {
  if (event.external) {
    const { instructions, command, url } = event.external;
    return `<p>${copy(instructions)}</p>
      ${command ? `<p><code>${copy(command)}</code></p>` : ''}
      <p><a href="${copy(url)}">${t('主催者の大会サイト', 'Organizer’s tournament site')}</a></p>`;
  }
  const deadline = event.deadline ? `<p>${t('申込締切　', 'Entry deadline　')}${dateTime(event.deadline)}</p>` : '';
  const message = phase(event) === 'planned'
    ? t('受付開始後、ここに参加申込用のGoogleフォームを掲載します。', 'The Google Form will appear here when registration opens.')
    : registration(event);
  return deadline + `<p>${message}</p>`;
}

function eventPage(event) {
  const state = phase(event);
  const result = state === 'finished' ? standings(event)
    : state === 'pending' ? `<p>${status(event)}</p>` : '';
  const entry = ['finished','pending'].includes(state) ? '' :
    `<section id="registration"><h2>${labels().entry}</h2>${entryInfo(event)}
     ${event.external ? '' : `<p><a href="#entry">${t('参加手順', 'Entry instructions')}</a></p>`}</section>`;
  return result + overview(event) + entry + `
    <section id="entrants">
      <h2>${t('参加者・アピール文書','Participants and profiles')}</h2>
      ${participants(event)}
    </section>`;
}

function rulesPage() {
  return `<p>${t('これまでの大会で採用したルールです。持ち時間、開始時の石数、総当たりの回数、使用できるスレッド数は、各大会の開催要項をご確認ください。',
    'These rules describe past tournaments. Check each event for its time control, starting disc count, number of round robins and thread limit.')}</p>
    ${synchro()}
    <h2>${t('総当たり戦と順位', 'Round robin and scoring')}</h2>
    <p>${t('総当たり戦では、すべての相手と対戦します。シンクロ戦では2局を1試合として、勝ちで1点、引き分けで0.5点、負けで0点を加算します。合計勝点の多い順に順位を決めます。',
      'Each engine plays every other engine. Each pair of games counts as one match. A win earns 1 point, a draw earns 0.5 and a loss earns 0. Standings are based on total points.')}</p>
    <p><a href="#schedule">${labels().schedule}</a></p>`;
}

function entryPage(next) {
  if (!next.length) return upcoming(next);
  const instructions = `<ol>
    <li>${t('<a href="#schedule">大会案内</a>から、参加したい大会の開催日時とルールを確認してください。',
      'Check the date and rules of your chosen event in the <a href="#schedule">schedule</a>.')}</li>
    <li>${t('受付期間中に、このページのGoogleフォームから主催者の山名琢翔にお申し込みください。',
      'When registration opens, use the Google Form on this page to send your entry to the organizer, Takuto Yamana.')}</li>
    <li>${t('大会当日までに、ご自身のオセロAIを<a href="https://skatgame.net/mburo/ggs/">GGS</a>に接続し、対局できることを確認してください。',
      'Before the event, test that your engine can connect to <a href="https://skatgame.net/mburo/ggs/">GGS</a> and play a game.')}</li>
  </ol>`;
  return next.map(e => `<h2>${eventLink(e)}</h2>${e.external ? '' : instructions}${entryInfo(e)}`).join('');
}

function render(keepPosition = false) {
  const route = location.hash.slice(1) || 'home';
  const ordered = [...tournaments].sort((a,b) => (a.start || a.month).localeCompare(b.start || b.month));
  const past = ordered.filter(e => ['finished','pending'].includes(phase(e))).reverse();
  const next = ordered.filter(e => !past.includes(e));
  const event = ordered.find(e => ['', '/players', '/entry'].some(s => route === 'event/' + e.id + s));
  const isHome = route === 'home';
  const active = event ? (past.includes(event) ? 'results' : 'schedule') : route;
  const title = event ? eventName(event) : labels()[route] || t('ページが見つかりません','Page not found');
  document.documentElement.lang = language;
  renderFrame(active);

  if (isHome) main.innerHTML = home(next, past);
  else {
    let body = '';
    if (event) body = eventPage(event);
    if (route === 'schedule') body = schedule(next);
    if (route === 'results') body = resultsPage(next, past);
    if (route === 'entry') body = entryPage(next);
    if (route === 'rules') body = rulesPage();
    if (route === 'players') body = [...next,...past].map(e =>
      `<h2>${eventLink(e)}</h2>${participants(e)}`).join('');
    main.innerHTML = `<h1>${title}</h1>${body}`;
  }
  document.title = isHome ? siteName() : main.querySelector('h1').textContent + ' | ' + siteName();
  if (!keepPosition) {
    main.focus({preventScroll: true});
    if (event && route.endsWith('/players')) document.getElementById('entrants').scrollIntoView();
    else if (event && route.endsWith('/entry')) document.getElementById('registration')?.scrollIntoView();
    else window.scrollTo(0,0);
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && header.classList.contains('open')) {
    header.querySelector('#menu').click();
    header.querySelector('#menu').focus();
  }
});
header.addEventListener('click', e => {
  if (e.target.closest('a') && header.classList.contains('open')) header.querySelector('#menu').click();
});
window.addEventListener('hashchange', () => render());

// Recheck registration when an open tab crosses a deadline or start time.
let phases = tournaments.map(phase);
function refreshPhases() {
  const current = tournaments.map(phase);
  if (current.some((value, i) => value !== phases[i])) render(true);
  phases = current;
}
window.addEventListener('pageshow', refreshPhases);
document.addEventListener('visibilitychange', refreshPhases);
// file:// cannot fetch JSON. Reload the generated script while the local preview is visible.
let loadingFeed = false;
function refreshLocalFeed() {
  if (location.protocol !== 'file:' || document.hidden || loadingFeed) return;
  loadingFeed = true;
  const previous = JSON.stringify(tournaments);
  const script = document.createElement('script');
  script.src = 'tournaments.js?local=' + Date.now();
  script.onload = script.onerror = () => {
    loadingFeed = false;
    script.remove();
    if (previous !== JSON.stringify(tournaments)) {
      phases = tournaments.map(phase);
      render(true);
    }
  };
  document.head.append(script);
}
document.addEventListener('visibilitychange', refreshLocalFeed);
setInterval(() => { refreshPhases(); refreshLocalFeed(); }, 15000);
render();
