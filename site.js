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
  return `<a href="${escapeHTML(path)}">${t('アピール文書', 'Engine profile')} ${icon('external')}</a>`;
}

const paths = {
  globe: '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M3 12h18"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/>',
  trophy: '<path d="M6.5 3h11v6a5.5 5.5 0 0 1-11 0zM6 5H2v1q0 5 5 5m11-6h4v1q0 5-5 5m-5 4v4m-4 2h8m-6-2h4"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5v6l4 2"/>',
  board: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 9h18M3 15h18M9 3v18m6-18v18"/>',
  book: '<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
  entry: '<rect x="5" y="4.5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1" fill="currentColor" stroke="none"/><path d="m8.5 13 2.5 2.5 4.5-5"/>',
  people: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5v2M16 4q6 3 0 8m2 3q4 1 4 6"/>',
  external: '<path d="M10 5H4v15h15v-6M14 3h7v7m0-7L10 14"/>',
  menu: '<path d="M2 5h20M2 12h20M2 19h20"/>',
  close: '<path d="M4 4l16 16M4 20 20 4"/>',
};
function icon(name) {
  return `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

const siteName = () => t('GGS オセロAI大会', 'GGS Othello AI Tournament');
const labels = () => ({
  home: t('ホーム', 'Home'), schedule: t('大会案内', 'Schedule'), results: t('大会結果', 'Results'),
  rules: t('基本ルール', 'Rules'), players: t('参加者', 'Participants'), entry: t('参加方法', 'How to enter'),
});

function renderFrame(active) {
  const nav = Object.entries(labels()).map(([key, label]) =>
    `<a href="#${key}" ${key === active ? 'aria-current="page"' : ''}>${label}</a>`).join('');
  header.innerHTML = `<div class="wrap bar">
    <a class="brand" href="#home"><img src="assets/mark.svg" alt="" width="36" height="36">GGS Tournament</a>
    <nav id="nav" aria-label="${t('メインメニュー', 'Main menu')}">${nav}</nav>
    <button id="language" lang="${t('en','ja')}">${icon('globe')}${t('English', '日本語')}</button>
    <button id="menu" aria-controls="nav" aria-expanded="false" aria-label="${t('メニュー', 'Menu')}">${icon('menu')}</button>
  </div>`;
  footer.innerHTML = `<div class="wrap foot">
    <div><a href="https://skatgame.net/mburo/ggs/">Generic Game Server ${icon('external')}</a>
    <a href="https://nyanyan.dev/${language}/" class="organizer">${t('主催　山名琢翔', 'Organizer　Takuto Yamana')}</a></div>
    <div>${t('オセロ・Othelloは株式会社メガハウスの登録商標です。<br>', '')}
    TM &amp; © Othello,Co. and MegaHouse<br>© Takuto Yamana</div>
  </div>`;
  header.querySelector('#language').onclick = () => {
    language = t('en', 'ja');
    render(true);
    header.querySelector('#language').focus({preventScroll: true});
  };
  const menu = header.querySelector('#menu');
  menu.onclick = () => {
    const expanded = header.classList.toggle('open');
    menu.setAttribute('aria-expanded', expanded);
    menu.innerHTML = icon(expanded ? 'close' : 'menu');
  };
  header.classList.remove('open');
}

function eventName(event) {
  if (event.name) return copy(event.name);
  const month = new Date(event.month + '-01T00:00:00Z');
  return t(`${month.getUTCFullYear()}年${month.getUTCMonth()+1}月大会`,
    month.toLocaleDateString('en-GB', {year: 'numeric', month: 'long', timeZone: 'UTC'}) + ' Tournament');
}

function dateTime(iso) {
  if (!iso) return t('日時未定', 'Date and time TBD');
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
    planned: t('受付前', 'Registration not yet open'),
  }[phase(event)];
}
function timeControl(event) {
  return t(`持ち時間 各${event.minutes}分`, `${event.minutes} min per player`);
}
function upcoming(events) {
  return events.length ? events.map(event => `
    <article class="next">
      <div>
        <div class="title-line"><h3><a href="#event/${event.id}">${eventName(event)}</a></h3>
          <span class="status">${status(event)}</span></div>
        <div class="facts">
          <span>${icon('calendar')}${dateTime(event.start)}</span>
          <span>${icon('clock')}${timeControl(event)}</span>
          <span>${icon('board')}${copy(event.format)}</span>
        </div>
      </div>
      <a class="button outline" href="#event/${event.id}">${t('大会詳細', 'Event details')}</a>
    </article>`).join('') : `<p>${t('次回大会の日程は決まり次第お知らせします。','The next tournament date will be announced here.')}</p>`;
}

function archive(events) {
  const rows = events.map(event => `<li><a href="#event/${event.id}">${eventName(event)}</a>
    <span>${phase(event) === 'pending' ? status(event) :
      t('優勝', 'Winner') + '　' + event.results.filter(r => r.rank === 1).map(r => copy(r.name)).join(' / ')}</span></li>`).join('');
  return `<ul class="archive">${rows}
    <li><a href="https://hcyrano.github.io/GGS-Tournaments/#/archive/2026">
      ${t('2026年の大会結果', '2026 tournament results')} ${icon('external')}</a>
      <span>HCyrano / GGS Tournaments</span></li>
    </ul>`;
}

function hero() {
  return `<section class="hero"><div class="wrap">
    <img fetchpriority="high" class="art" src="assets/board.svg" alt="">
    <div class="intro">
      <div class="eyebrow">${t('GGS OTHELLO AI TOURNAMENT','GENERIC GAME SERVER')}</div>
      <h1>${t('GGS オセロAI大会','GGS Othello AI Tournament')}</h1>
      <p>${t('世界各地のオセロAIが、対局サーバー<br>「GGS（Generic Game Server）」で競う大会です。',
        'Othello engines from around the world compete online on the Generic Game Server (GGS).')}</p>
      <div class="actions">
        <a class="button" href="#entry">${icon('entry')}${labels().entry}</a>
        <a class="button outline" href="#rules">${icon('book')}${labels().rules}</a>
      </div>
    </div>
  </div></section>`;
}

function heading(symbol, text) {
  return `<h2>${icon(symbol)}${text}</h2>`;
}
function home(next, past) {
  return hero() + `<div class="wrap listings">
    <section id="schedule">${heading('calendar', t('今後の大会', 'Upcoming tournaments'))}${upcoming(next)}</section>
    <section id="results">${heading('trophy', t('過去の大会結果', 'Past results'))}${archive(past)}</section>
  </div>`;
}

function overview(event) {
  const rules = [
    [t('対戦方式', 'Format'), copy(event.format)],
    [t('持ち時間', 'Time control'), t(`各${event.minutes}分`, `${event.minutes} min per player`)],
    ...event.rules.map(([name, value]) => [copy(name), copy(value)]),
  ];
  return `<p class="date">${icon('calendar')}${dateTime(event.start)} <span class="status">${status(event)}</span></p>
    ${event.notice ? `<p>${copy(event.notice)}</p>` : ''}
    ${heading('book', t('この大会のルール', 'Tournament rules'))}
    ${event.tentative ? `<p>${t('現在の予定です。詳細は決まり次第、このページでお知らせします。',
      'These rules are provisional. Further details will be posted here.')}</p>` : ''}
    <dl>${rules.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <a href="#rules">${t('基本ルールを読む', 'Read the general rules')}</a>`;
}

function standings(event) {
  const columns = t(['順位','AI名','勝','分','敗','勝点'], ['Rank','Engine','W','D','L','Points']);
  return heading('trophy', labels().results) + `<div class="table-wrap"><table>
    <thead><tr>${columns.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>
    <tbody>${event.results.map(({rank, name, wins, draws, losses, points}) =>
      `<tr><td>${rank}</td><th scope="row">${copy(name)}</th><td>${wins}</td><td>${draws}</td>
      <td>${losses}</td><td>${points ?? wins + draws / 2}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

function participants(event) {
  if (!event.participants.length) return `<p>${t('参加者とアピール文書は、集まり次第ここに掲載します。',
    'The list of entrants and their engine profiles will appear here as we receive them.')}</p>`;
  return event.participants.map(p => `<article class="player">
    <h3>${copy(p.name)}</h3>
    ${p.author ? `<span>${copy(p.author)}</span>` : ''}
    ${p.profile ? `<p>${copy(p.profile)}</p>` : ''}
    ${profileLink(p.document)}
  </article>`).join('');
}

function registration(event) {
  const deadline = event.deadline ? `<p>${t('申込締切　', 'Entry deadline　')}${dateTime(event.deadline)}</p>` : '';
  if (phase(event) === 'open') {
    return deadline + `<a class="button" href="${copy(event.form)}">${t('Googleフォームで申し込む', 'Enter via Google Forms')}${icon('external')}</a>`;
  }
  if (phase(event) === 'planned') {
    return deadline + `<p>${t('参加受付はまだ始まっていません。受付開始後、ここに申込フォームを掲載します。',
      'Registration has not opened yet. The entry form will appear here when it opens.')}</p>`;
  }
  return deadline + `<p>${status(event)}</p>`;
}

function eventPage(event) {
  return (phase(event) === 'finished' ? standings(event) : '') + overview(event)
    + heading('people', t('参加者・アピール文書','Participants and profiles')) + participants(event)
    + (['finished','pending'].includes(phase(event)) ? '' : heading('entry', t('参加申し込み', 'Registration')) + registration(event)
      + `<p><a href="#entry">${t('参加方法を確認する','How to enter')}</a></p>`);
}

function rulesPage() {
  return `<p>${t('自作のオセロAIを対局サーバーのGGSに接続して、ほかの参加者のAIと対戦します。下記はこれまでの大会で採用された基本ルールです。',
    'Connect your Othello engine to GGS to play against other entrants’ engines. The following describes the standard rules used in past events.')}</p>
    ${heading('board', t('開始局面とシンクロ戦', 'Starting positions and paired games'))}
    <p>${t('8×8の盤に石をランダムに配置した局面から始めます。たとえば、対局形式が「s8r14」なら、開始時の石は14個です。',
      'Games start from a random position on an 8×8 board. In the s8r14 format, for example, there are 14 discs on the board at the start.')}</p>
    <p>${t('同じ開始局面から、黒と白を入れ替えた2局を同時に打ちます。2局で獲得した石の合計が多い方が勝ち、同数なら引き分けです。',
      'Two games run simultaneously from the same position with colors reversed. The engine with more discs across both games wins the match. Equal totals mean a draw.')}</p>
    ${heading('trophy', t('総当たり戦と順位', 'Round robin and scoring'))}
    <p>${t('総当たり戦では、すべての相手と対戦します。1試合ごとに勝ちで1点、引き分けで0.5点、負けで0点を加算し、合計勝点を競います。',
      'Each engine plays every other engine. A win earns 1 point, a draw earns 0.5 and a loss earns 0. Standings are based on total points.')}</p>
    <p>${t('持ち時間、開始時の石数、総当たりの回数、使用できるスレッド数は大会ごとに異なります。各大会の詳細をご確認ください。',
      'Check the event details for time controls, starting disc count, number of round robins and thread limits.')}</p>
    <a class="button" href="#schedule">${labels().schedule}</a>`;
}

function entryPage(next) {
  return `<ol class="steps">
    <li>${t('参加したい大会の開催日時とルールを確認します。', 'Check the date and rules of the tournament you want to enter.')}</li>
    <li>${t('受付が始まったら、このページに掲載するGoogleフォームから主催者の山名琢翔にお申し込みください。',
      'When entries open, use the Google Form on this page to send your entry to the organizer, Takuto Yamana.')}</li>
    <li>${t('大会当日までに、オセロAIをGGSに接続して対局できることを確認してください。',
      'Before the event, test that your engine can connect to GGS and play a game.')}</li>
    </ol>
    <p><a href="https://skatgame.net/mburo/ggs/">${t('GGS公式サイト','GGS website')} ${icon('external')}</a></p>
    ${next.map(e => heading('entry', `<a href="#event/${e.id}">${eventName(e)}</a>`) + registration(e)).join('') || upcoming([])}`;
}

function render(keepPosition = false) {
  const route = location.hash.slice(1) || 'home';
  const ordered = [...tournaments].sort((a,b) => (a.start || a.month).localeCompare(b.start || b.month));
  const past = ordered.filter(e => ['finished','pending'].includes(phase(e))).reverse();
  const next = ordered.filter(e => !past.includes(e));
  const event = ordered.find(e => route === 'event/' + e.id);
  const isHome = ['home','schedule','results'].includes(route);
  const active = event ? (past.includes(event) ? 'results' : 'schedule') : route;
  const title = event ? eventName(event) : labels()[route] || t('ページが見つかりません','Page not found');
  document.documentElement.lang = language;
  document.title = isHome ? siteName() : title + ' | ' + siteName();
  renderFrame(active);

  if (isHome) main.innerHTML = home(next, past);
  else {
    let body = '';
    if (event) body = eventPage(event);
    if (route === 'entry') body = entryPage(next);
    if (route === 'rules') body = rulesPage();
    if (route === 'players') body = [...next,...past].map(e =>
      heading('people', `<a href="#event/${e.id}">${eventName(e)}</a>`) + participants(e)).join('');
    main.innerHTML = `<div class="wrap page"><a href="#home">${labels().home}</a>
      <h1>${title}</h1>${body}</div>`;
  }
  if (!keepPosition) {
    main.focus({preventScroll:true});
    if (isHome && route !== 'home') document.getElementById(route).scrollIntoView();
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
setInterval(refreshPhases, 15000);
render();
