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

const siteName = () => t('GGS オセロAI大会', 'GGS Othello AI Tournament');
const labels = () => ({
  home: t('ホーム', 'Home'), schedule: t('大会案内', 'Schedule'), results: t('大会結果', 'Results'),
  rules: t('ルール', 'Rules'), players: t('参加者', 'Participants'), entry: t('参加方法', 'How to enter'),
});

function markExternalLinks(root) {
  for (const link of root.querySelectorAll('a[href^="http://"], a[href^="https://"]')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}

function renderFrame(active) {
  const names = labels();
  const links = ['home', 'results', 'rules', 'players', 'entry'].map(key =>
    `<a href="#${key}" ${key === active ? 'aria-current="page"' : ''}>${names[key]}</a>`).join('');
  header.innerHTML = `
    <button id="menu" aria-controls="nav" aria-expanded="false">${t('メニュー', 'Menu')}</button>
    <nav id="nav" aria-label="${t('メインメニュー', 'Main menu')}">${links}</nav>
    <button id="language" lang="${t('en','ja')}">${t('English', '日本語')}</button>`;
  footer.innerHTML = `
    ${t('オセロ・Othelloは株式会社メガハウスの登録商標です。<br>', '')}
    TM &amp; © Othello,Co. and MegaHouse<br>
    © <a href="https://nyanyan.dev/${language}/">Takuto Yamana</a>`;

  markExternalLinks(footer);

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

// Use each city's offset at the instant of the event, including DST transitions.
const startZones = [
  ['UTC', '協定世界時', 'Coordinated Universal Time', 'UTC'],
  ['Asia/Tokyo', '日本時間', 'Japan Standard Time', 'JST'],
  ['Europe/Paris', 'パリ時間', 'Paris', {'GMT+1': 'CET', 'GMT+2': 'CEST'}],
  ['America/New_York', 'ニューヨーク時間', 'New York', {'GMT-5': 'EST', 'GMT-4': 'EDT'}],
].map(([timeZone, ja, en, label]) => ({
  ja, en, label,
  formatter: new Intl.DateTimeFormat('en-US', {
    timeZone, timeZoneName: 'shortOffset', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }),
}));

function startTimes(iso) {
  if (!iso) return t('未定', 'TBA');
  const date = new Date(iso);
  const times = startZones.map(({ja, en, label, formatter}) => {
    const parts = Object.fromEntries(formatter.formatToParts(date).map(({type, value}) => [type, value]));
    const {year, month, day, hour, minute, timeZoneName} = parts;
    const zone = typeof label === 'string' ? label : label[timeZoneName] || timeZoneName;
    const display = `${year}-${month}-${day} ${hour}:${minute} ${zone}`;
    const time = `<time datetime="${escapeHTML(iso)}" title="${t(ja, en)}">${display}</time>`;
    return language === 'ja' && zone === 'JST' ? `<strong>${time}</strong>` : time;
  });
  return `<div class="start-times">${times.join('')}</div>`;
}

function dateTime(iso) {
  const date = new Date(iso);
  const display = date.toLocaleString(t('ja-JP','en-GB'), {
    timeZone: t('Asia/Tokyo', 'UTC'), month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return `<time datetime="${escapeHTML(iso)}">${display} ${t('JST','UTC')}</time>`;
}

function homeStart(iso) {
  if (!iso) return t('未定', 'TBA');
  const time = dateTime(iso);
  return language === 'ja' ? `<strong>${time}</strong>` : time;
}

function phase(event) {
  if (event.results?.length) return 'finished';
  if (Date.parse(event.start) <= Date.now()) return 'ongoing';
  if (Date.parse(event.deadline) <= Date.now()) return 'closed';
  return event.form ? 'open' : 'planned';
}
function status(event) {
  return {
    finished: t('開催終了', 'Finished'),
    ongoing: t('開催中', 'In progress'),
    closed: t('受付終了', 'Entries closed'),
    open: t('参加受付中', 'Entries open'),
    planned: t('受付前', 'Not yet open'),
  }[phase(event)];
}
function eventLink(event) {
  const organizer = event.external
    ? `<br><small>${t('主催　', 'Organizer ')}${copy(event.external.organizer)}</small>` : '';
  const video = event.youtube ? `<br><small><a href="#event/${event.id}/video">${t('配信を見る', 'Watch broadcast')}</a></small>` : '';
  return `<a href="#event/${event.id}">${eventName(event)}</a>${organizer}${video}`;
}

function eventFormat(event) {
  return copy(event.format).replace(/\d+(?:ラウンド| rounds?\b)/g, '<span class="nowrap">$&</span>');
}

function formatClockPart(totalSeconds) {
  const secs = Math.round(totalSeconds);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function timeControl(event) {
  const ini = formatClockPart(event.minutes * 60);
  const inc = formatClockPart(event.incrementSeconds || 0);
  const ext = formatClockPart(event.extraSeconds || 0);
  return `<a class="nowrap" href="#rules/clock-format">${ini}/${inc}/${ext}</a>`;
}

function registration(event) {
  if (event.external) return '–';
  if (phase(event) !== 'open') return status(event);
  return `<a href="${copy(event.form)}">${t('参加を申し込む', 'Register')}</a>`;
}

// On narrow screens each record gets its own visible column labels.
function listing(headings, rows, extraClass = '') {
  return `<table class="listing ${extraClass}">
    <thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((cell, i) =>
      i === 0 ? `<th scope="row">${cell}</th>`
        : `<td><span aria-hidden="true">${headings[i]}</span><div>${cell}</div></td>`
    ).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

function eventList(events, formatStart = startTimes) {
  if (!events.length) return `<p>${t('次回の開催日は未定です。','The next date has yet to be announced.')}</p>`;
  const headings = t(['大会名', '開催日時', '対戦方式', '持ち時間'],
    ['Tournament', 'Date and time', 'Format', 'Time control']);
  const showRegistration = events.some(event => event.form && phase(event) !== 'ongoing');
  if (showRegistration) headings.push(t('参加申込', 'Registration'));
  return listing(headings, events.map(event => [
    eventLink(event),
    formatStart(event.start),
    eventFormat(event) + (event.tentative ? t('<span class="nowrap">（予定）</span>', ' (provisional)') : ''),
    timeControl(event),
    ...(showRegistration ? [registration(event)] : []),
  ]));
}

function archive(events, formatStart = startTimes, includePrevious = true) {
  const previous = includePrevious ? `<p><a href="https://hcyrano.github.io/GGS-Tournaments/#/archive/2026">${t(
    '2026年の大会結果', '2026 results')}</a>${t('（HCyranoさんのサイト）',' on HCyrano’s GGS Tournaments site')}</p>` : '';
  if (!events.length) return previous || `<p>${t('大会結果はまだありません。', 'No tournament results yet.')}</p>`;
  const headings = t(['大会名','開催日時','参加数','優勝'], ['Tournament','Date and time','Engines','Winner']);
  return listing(headings, events.map(event => [
    eventLink(event), formatStart(event.start), event.results.length,
    event.results.filter(r => r.rank === 1).map(resultLink).join(' / '),
  ])) + previous;
}

// Example after d3 c3 b3 d2 e6 f5 f3 b2 c4 f6, not a tournament record.
const examples = [
  'D1 E3 F2 B5 G4 F4 G6 A2 A3 F1 E2 C2 G5 D6 C6 D7 E1 H5 C5 G2 H4 B4 A5 B6 H1 H6 C1 G3 C7 B1 E8 D8 A1 A7 B7 G1 C8 F7 E7 A8 H2 A4 H3 F8 A6 G7 H8 B8 G8 H7',
  'G6 B4 D1 E3 E2 F1 C2 G4 F2 G2 H1 F4 A2 F7 H3 B5 B6 A1 E1 H7 G3 G1 G7 A6 G5 E7 C5 G8 E8 D7 B1 A7 H8 A3 A4 A5 H5 D6 C7 D8 C6 H4 H2 C1 B8 F8 H6 C8 B7 A8',
].map(line => line.split(' '));
const lastPly = examples[0].length;
let demoPly = 0;
const playerName = id => t('プレイヤー', 'Player ') + id;

// Both samples have 50 legal placements and no passes.
function replayExample(game, ply) {
  const board = [
    '........', '.W.W....', '.BWW.B..', '..BWB...',
    '...BWW..', '....BW..', '........', '........',
  ].map(row => [...row]);
  for (let i = 0; i < ply; i++) {
    const move = examples[game][i];
    const x = move.charCodeAt(0) - 65, y = Number(move[1]) - 1;
    const color = i % 2 ? 'W' : 'B';
    board[y][x] = color;
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      if (!dx && !dy) continue;
      let u = x + dx, v = y + dy;
      const flips = [];
      while (board[v]?.[u] === (color === 'W' ? 'B' : 'W')) {
        flips.push([u,v]);
        u += dx;
        v += dy;
      }
      if (board[v]?.[u] === color) {
        for (const [col, row] of flips) board[row][col] = color;
      }
    }
  }
  return board;
}

function positionExample(game, black, white) {
  const position = replayExample(game, demoPly);
  const last = examples[game][demoPly - 1];
  const count = color => position.flat().filter(disc => disc === color).length;
  const summary = t(`黒${count('B')}石、白${count('W')}石`, `${count('B')} black and ${count('W')} white discs`);
  const files = [...'ABCDEFGH'].map((file, i) =>
    `<text x="${i * 30 + 15}" y="-6">${file}</text>`).join('');
  const ranks = position.map((row, i) => {
    const y = i * 30 + 15;
    const discs = [...row].map((color, j) => color === '.' ? '' :
      `<circle cx="${j * 30 + 15}" cy="${y}" r="12.5" fill="${color === 'W' ? 'white' : 'black'}"/>`).join('');
    return `<text x="-12" y="${y + 5}">${i + 1}</text>${discs}`;
  }).join('');
  return `<figure>
    <figcaption>${t(`${game + 1}局目`, `Game ${game + 1}`)} <code>.${game}</code></figcaption>
    <svg viewBox="-22 -22 266 266" role="img" aria-label="${summary}">
      <defs><pattern id="square-${game}" width="30" height="30" patternUnits="userSpaceOnUse">
        <rect width="30" height="30" stroke="black" stroke-width="1.2" fill="#179359"/>
      </pattern></defs>
      <rect width="240" height="240" fill="url(#square-${game})" stroke="black" stroke-width="2"/>
      <circle cx="60" cy="60" r="3"/><circle cx="180" cy="60" r="3"/>
      <circle cx="60" cy="180" r="3"/><circle cx="180" cy="180" r="3"/>
      <g text-anchor="middle" font-size="15">${files}${ranks}</g>
      ${last ? `<circle class="last-move" cx="${(last.charCodeAt(0)-65)*30+15}" cy="${Number(last[1])*30-15}" r="5.5" fill="#ffbd32" stroke="#663f00"/>` : ''}
    </svg>
    <div class="colors">${[black,white].map((id, i) =>
      `<span><b aria-label="${i ? t('白','White') : t('黒','Black')}"></b>${playerName(id)}
        <strong>${count(i ? 'W' : 'B')}</strong></span>`).join('')}</div>
    <div class="move">${last ? `${demoPly % 2 ? '●' : '○'} ${last}` : t('開始局面','Start')}</div>
  </figure>`;
}

function demoBoards() {
  return positionExample(0, 'A', 'B') + positionExample(1, 'B', 'A');
}

function demoCounter() {
  return t(`${demoPly} / ${lastPly} 手`, `Move ${demoPly} / ${lastPly}`);
}

function demoControls() {
  const button = (direction, label, jump = false) => `<button type="button" data-step="${direction * (jump ? lastPly : 1)}"
    title="${label}" aria-label="${label}" ${demoPly === (direction > 0 ? lastPly : 0) ? 'disabled' : ''}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
      <path transform="translate(12 12) scale(${direction} 1)" d="M -5 -8 L 3 0 L -5 8 ${jump ? 'M 7 -8 V 8' : ''}"/>
    </svg></button>`;
  return button(-1, t('開始局面', 'Start'), true) + button(-1, t('1手戻る', 'Previous move')) +
    `<output>${demoCounter()}</output>` +
    button(1, t('1手進む', 'Next move')) + button(1, t('終局', 'End'), true);
}

main.addEventListener('click', event => {
  const button = event.target.closest('.replay button');
  if (!button) return;
  demoPly = Math.min(lastPly, Math.max(0, demoPly + Number(button.dataset.step)));
  main.querySelector('.boards').innerHTML = demoBoards();
  const controls = button.parentElement;
  controls.querySelector('output').value = demoCounter();
  for (const item of controls.querySelectorAll('button')) {
    item.disabled = demoPly === (Number(item.dataset.step) > 0 ? lastPly : 0);
  }
  if (button.disabled) controls.querySelector(`[data-step="${demoPly ? -1 : 1}"]`).focus({preventScroll: true});
});

function synchro() {
  return `<h2>${t('シンクロ戦', 'Synchro matches')}</h2>
    <p>${t('シンクロ戦では、同じ局面から先手と後手を入れ替えて2局を同時に打ちます。',
      'In a synchro match, two engines play two games at the same time from the same position, with colors reversed.')}</p>
    <p>${t('下の例の「s8r14」は「synchro 8x8 random 14 discs」の略です。8×8の盤に14石をランダムに配置して始めます。',
      'The format in this example, s8r14, stands for “synchro 8x8 random 14 discs”. Both games start with the same 14 randomly placed discs on an 8×8 board.')}</p>
    <div class="demo">
      <div class="boards">${demoBoards()}</div>
      <div class="replay">${demoControls()}</div>
    </div>
    <p>${t('矢印ボタンで2局が同時に進む様子を体験できます。',
      'Use the arrow buttons to see both games progress together.')}</p>
    <p>${t('最初の手は、1局目でプレイヤーAが、2局目でプレイヤーBが黒番として打ちます。<strong>両者が着手を終えるまで、相手がどこに打ったかはわかりません。</strong>両方の手がそろうと、GGSが相手の手を通知し、今度はそれぞれが白番の局で打ちます。',
      'Player A plays Black in Game 1 while Player B plays Black in Game 2. <strong>Neither player sees the other’s move until both have moved.</strong> GGS then reveals the moves, and each player plays White in the other game.')}</p>`;
}

function synchroFlow() {
  const labels = t({start:'開始', run:'思考中', wait:'待機中', resume:'再開'},
    {start:'Start', run:'Thinking', wait:'Waiting', resume:'Resume'});
  const clock = (time, state) => {
    const running = state && state !== 'wait';
    return `<td><strong class="${running ? 'running' : 'paused'}">${time}</strong>${state ? `<span>${labels[state]}</span>` : ''}</td>`;
  };
  const send = (time, move) =>
    `<td><strong class="paused">${time}</strong><b>${move} ${t('送信', 'sent')}</b></td>`;
  const row = (a1, a2, action, b1, b2, direction) =>
    `<tr class="${direction}">${a1}${a2}<th scope="row">${action}</th>${b1}${b2}</tr>`;
  const headings = (black, white) => [black, white].map((disc, i) =>
    `<th scope="col"><span>${disc}</span> ${t(`${i+1}局目`, `Game ${i+1}`)}</th>`).join('');
  const first = t('先着の手を保留', 'Hold first move');
  const ready = t('両方の手がそろう', 'Both moves in');
  const reveal = t('相手の手を通知', 'Reveal moves');
  return `<h2>${t('着手の送信と残り時間', 'Move timing and remaining time')}</h2>
    <p>${t('各プレイヤーの持ち時間は、1局目と2局目で別々に計ります。GGSが着手を受け付けた時点で、その手の消費時間が確定します。<strong>相手の着手を待つ間は、自分のどちらの持ち時間も消費されません。</strong>',
      'You have a separate clock for each game. Your clock stops as soon as GGS accepts your move in that game. <strong>You don’t lose time in either game while you wait for your opponent to move.</strong>')}</p>
    <p>${t('上の例の最初の2手を、各局1分、加算なし、通信遅延なしで追ってみます。各列を上から下に読むと、どの局で誰の持ち時間が減るかがわかります。',
      'Follow the first two moves with one minute per player per game, no increment and no network delay. Read down each column to see who’s on the clock in each game.')}</p>
    <table class="timing">
      <caption>${t('計時中の残り時間を太字で表示しています。','A time in bold means that clock is running.')}</caption>
      <colgroup span="2"></colgroup><colgroup class="server"></colgroup><colgroup span="2"></colgroup>
      <thead>
        <tr><th scope="colgroup" colspan="2">${playerName('A')}</th>
          <th scope="col" rowspan="2">GGS</th>
          <th scope="colgroup" colspan="2">${playerName('B')}</th></tr>
        <tr>${headings('●','○')}${headings('○','●')}</tr>
      </thead>
      <tbody>
        ${row(clock('1:00','start'), clock('1:00'), t('黒番開始','Black to move'), clock('1:00'), clock('1:00','start'), 'release')}
        ${row(send('0:57','D1'), clock('1:00'), first, clock('1:00'), clock('0:57','run'), 'from-a')}
        ${row(clock('0:57','wait'), clock('1:00'), ready, clock('1:00'), send('0:52','G6'), 'from-b')}
        ${row(clock('0:57'), clock('1:00','start'), reveal, clock('1:00','start'), clock('0:52'), 'release')}
        ${row(clock('0:57'), clock('0:58','run'), first, send('0:58','E3'), clock('0:52'), 'from-b')}
        ${row(clock('0:57'), send('0:55','B4'), ready, clock('0:58','wait'), clock('0:52'), 'from-a')}
        ${row(clock('0:57','resume'), clock('0:55'), reveal, clock('0:58'), clock('0:52','resume'), 'release')}
      </tbody>
    </table>
    <p>${t('プレイヤーAは3秒でD1を送り、5秒待ちます。1局目の残り時間は57秒のままです。8秒の時点でプレイヤーBがG6を送ると、両者は白番の局に移り、各60秒から考え始めます。',
      'Player A plays D1 after 3 seconds and waits 5 seconds, still with 57 seconds left in Game 1. When Player B plays G6 after 8 seconds, both players switch to White, each with a full minute on the clock.')}</p>
    <p>${t('次はプレイヤーBが先にE3を送り、3秒待ちます。開始から13秒後にプレイヤーAがB4を送ると、両者とも再び黒番です。プレイヤーAは残り57秒、プレイヤーBは残り52秒から再開します。',
      'Player B plays E3 first and waits 3 seconds. Player A plays B4 13 seconds into the match. It’s now Black’s turn in both games, with 57 seconds left for Player A and 52 for Player B.')}</p>
    <p>${t('パスも1手として扱います。一方の局が終わると、残りの局では着手のたびに相手の計時が始まります。',
      'A pass counts as a move. Once one game ends, each move in the remaining game starts the opponent’s clock.')}</p>
    <p class="source"><a href="https://skatgame.net/mburo/ggs/">${t('GGS公開ソース（2026年12月版）', 'GGS source code (December 2026)')}</a>
      <code>Game::clock</code> / <code>Game::play</code> / <code>GAME_Clock::stop</code> / <code>Match::play</code></p>`;
}

function scoring() {
  return `<h2>${t('勝ち点', 'Match points')}</h2>
    <p>${t('シンクロ戦では2局で1試合です。2局の合計石数が多い方が勝ち、同じなら引き分けです。<strong>勝ちは1点、引き分けは0.5点、負けは0点</strong>です。',
      'The two games count as one match. The engine with more discs in total wins. Equal totals mean a draw. A <strong>win earns 1 point, a draw 0.5 and a loss 0</strong>.')}</p>
    <p>${t('空きマスを残して終局した場合は、その局で石の多い方に空きマスの数を加えます。',
      'If a game ends with empty squares, they count towards the total of the player with more discs in that game.')}</p>
    <table class="score example-score">
      <caption>${t('上の対局例の結果', 'Result of the example games above')}</caption>
      <thead><tr>${t(['AI', '1局目', '2局目', '合計', '勝ち点'], ['Engine','Game 1','Game 2','Total','Points'])
        .map(col => `<th scope="col">${col}</th>`).join('')}</tr></thead>
      <tbody>
        <tr><th scope="row">${playerName('A')}</th><td>● 30</td><td>○ 36</td><td>66</td><td>1</td></tr>
        <tr><th scope="row">${playerName('B')}</th><td>○ 34</td><td>● 28</td><td>62</td><td>0</td></tr>
      </tbody>
    </table>`;
}

function rankingRules() {
  return `<h2>${t('順位の決め方', 'Ranking and tiebreaks')}</h2>
    <p>${t('勝ち点の多い順に順位を決めます。同点なら、BF（Break Fraction）が高い方が上位です。',
      'Engines are ranked by points. The higher BF (Break Fraction) breaks a tie.')}</p>
    <div class="formulas">
      <strong>${t('BF ＝（獲得石率 ＋ 相手の平均勝率）÷ 2',
        'BF = (your disc share + average opponent win rate) ÷ 2')}</strong>
      <div>${t('獲得石率 ＝ 総獲得石数 ÷（128 × 試合数）',
        'Disc share = total discs won ÷ (128 × matches played)')}</div>
      <div>${t('勝率 ＝（勝数 ＋ 引き分け数 × 0.5）÷ 試合数',
        'Win rate = (wins + draws × 0.5) ÷ matches played')}</div>
    </div>
    <p>${t('1試合は2局で計128石です。対戦相手の最終勝率は、同じ相手でも対戦した回数分だけ平均に含めます。不戦勝は勝ち点に1点を加え、BFと勝率の計算からは除きます。',
      'Each match has 128 discs across two games. Count each opponent’s final win rate once per match against them. A bye earns one point and is excluded from BF and win rate.')}</p>`;
}

function schedule(next, formatStart) {
  return eventList(next, formatStart) + (next.length ? `<p>${t(
    '大会名を選ぶと開催要項を確認できます。申し込みと事前の準備については<a href="#entry">参加方法</a>をご覧ください。',
    'Select a tournament for its rules and details. See <a href="#entry">how to enter</a> for contact details and setup instructions.'
  )}</p>` : '');
}

function ggsb() {
  return `<section id="ggsb">
    <h2>${t('GGSBで大会を観戦する', 'Watch the tournament with GGSB')}</h2>
    <div class="ggsb-intro">
      <div>
        <p>${t('GGSBは、GGSに接続してオセロの対局や観戦ができるWindows向けアプリです。シンクロ戦では、2つの盤面を並べて着手や残り時間を追えます。',
          'GGSB is a Windows app for playing and watching Othello on GGS. In a synchro match, you can follow the moves and clocks on both boards side by side.')}</p>
        <p>${t('GGSに接続したら、ロビーの対局一覧から見たい試合を選び、「観戦する」を押してください。未登録のアカウントでも観戦できます。',
          'Connect to GGS, find a match in the lobby and click “Watch”. You can watch with an unregistered account.')}</p>
        <p><a href="https://github.com/Nyanyan/GGSB/releases">${t('GGSBをダウンロード（GitHub）', 'Download GGSB from GitHub')}</a></p>
      </div>
      <a href="assets/ggsb-arena.png" aria-label="${t('GGSBの観戦画面を原寸で見る', 'View the GGSB screenshot at full size')}">
        <img src="assets/ggsb-arena.png" width="1524" height="1000" loading="lazy"
          alt="${t('GGSBでシンクロ戦の2局を並べて観戦するデモ画面', 'GGSB demo showing both boards of a synchro match side by side')}">
      </a>
    </div>
  </section>`;
}

function home(ongoing, next, past) {
  const ggs = '<a href="https://skatgame.net/mburo/ggs/">GGS (Generic Game Server)</a>';
  return `<h1 class="site-title">${siteName()}</h1>
    <p class="about">${t(`${ggs} で開催するオセロAIのオンライン大会です。`,
      `An online tournament for Othello engines on ${ggs}.`)}</p>
    ${ongoing.length ? `<h2>${t('開催中', 'In progress')}</h2>${eventList(ongoing, homeStart)}` : ''}
    <h2>${t('今後の大会', 'Upcoming tournaments')}</h2>
    ${schedule(next, homeStart)}
    <h2>${t('最新の大会結果', 'Latest results')}</h2>
    ${archive(past.slice(0, 1), homeStart, false)}
    <p><a href="#results">${t('大会結果一覧を見る', 'View all results')}</a></p>
    ${ggsb()}`;
}

function overview(event) {
  const threads = event.threads ?? 8;
  const rows = [
    [t('開催日時', 'Date and time'), startTimes(event.start)],
    [t('対戦方式', 'Format'), eventFormat(event)],
    [t('持ち時間', 'Time control'), timeControl(event)],
    [t('並列化数', 'Thread limit'), t(
      `各AIにつき、シンクロ戦の2局合計で<span class="nowrap">最大${threads}スレッド</span>`,
      `Up to ${threads} ${threads === 1 ? 'thread' : 'threads'} per engine across both synchro games combined`)],
    [t('主催', 'Organizer'), event.external
      ? `${copy(event.external.organizer)}　<a class="nowrap" href="${copy(event.external.url)}">${t('主催者の大会サイト', 'Tournament site')}</a>`
      : t('山名琢翔', 'Takuto Yamana')],
    ...event.rules.map(([name, value]) => [copy(name), copy(value)]),
  ];
  if (event.ggsId) rows.push([t('GGS大会ID', 'GGS tournament ID'), copy(event.ggsId)]);
  const heading = !event.tentative ? t('開催要項', 'Event details')
    : ['finished', 'ongoing'].includes(phase(event)) ? t('告知時の開催要項', 'Originally announced details')
    : t('開催要項（予定）', 'Event details (provisional)');
  return `<h2>${heading}</h2>
    <table class="details"><tbody>${rows.map(([label, value]) =>
      `<tr><th scope="row">${label}</th><td>${value}</td></tr>`).join('')}</tbody></table>
    ${event.notice ? `<p>${copy(event.notice)}</p>` : ''}
    <p><a href="#rules">${labels().rules}</a></p>`;
}

function resultPath(row) {
  return 'player/' + encodeURIComponent(row.playerId || row.name);
}

function resultLink(row) {
  return `<a href="#${resultPath(row)}">${copy(row.name)}</a>`;
}

const points = row => row.points ?? row.wins + row.draws / 2;
const bf = row => row.bf == null ? '–' : row.bf.toFixed(4);

function recordCell(record, overall = false, href = null) {
  if (!record) return '<td>–</td>';
  const {wins, draws, losses, byes = 0} = record;
  const playedWins = wins - byes;
  const played = playedWins + draws + losses;
  const rate = played ? (100 * (playedWins + draws / 2) / played).toFixed(1) + '%' : '–';
  const balance = playedWins > losses ? 'positive' : playedWins < losses ? 'negative' : 'even';
  const score = overall ? `<strong>${points(record)}${t('点', ' pts')}</strong> / ` : '';
  const summary = `${wins}–${draws}–${losses}`;
  const head = href ? `<a class="cell-link" href="${href}">${summary}</a>` : summary;
  return `<td class="${balance}">${head}<small>${score}${rate}</small></td>`;
}

function standings(event) {
  const players = event.results;
  const opponents = event.matchups?.length ? players : [];
  const records = new Map(players.map(p => [p.name, new Map()]));
  for (const match of event.matchups || []) {
    const {a, b, wins, draws, losses} = match;
    records.get(a).set(b, match);
    records.get(b).set(a, {wins: losses, draws, losses: wins});
  }
  const byes = players.some(row => row.byes) ? t('不戦勝は全体の勝数と勝ち点に含め、勝率からは除きます。',
    ' Byes count towards wins and points, but are excluded from win rates.') : '';
  const hasGames = Boolean(event.gamesFile);
  const gamesHint = hasGames ? t('全体や対戦成績のマスを選ぶと棋譜一覧を表示します。',
    ' Select an overall or head-to-head cell to browse game records.') : '';
  const title = labels().results;
  return `<section id="matchups">
    <h2>${title}</h2>
    <p>${t('上段は左のAIから見た勝・分・敗、下段は勝率です。全体の欄には勝ち点も表示します。',
      'Each row shows wins, draws and losses above the win rate. The overall column also shows points.')}${byes}${gamesHint}</p>
    <div class="key"><span class="positive">${t('勝ち越し', 'Winning record')}</span>
      <span class="even">${t('五分', 'Even')}</span>
      <span class="negative">${t('負け越し', 'Losing record')}</span></div>
    <div class="table-wrap" role="region" aria-label="${title}" tabindex="0">
      <table class="matchups">
        <thead><tr><th scope="col">${t('順位', 'Rank')}　GGS ID</th>
          <th scope="col">${t('全体', 'Overall')}</th>
          <th scope="col"><a href="#rules/ranking" title="Break Fraction">BF</a></th>
          ${opponents.map(p => `<th scope="col">${resultLink(p)}</th>`).join('')}
        </tr></thead>
        <tbody>${players.map(p => `<tr>
          <th scope="row"><span>${p.rank}</span> ${resultLink(p)}</th>
          ${recordCell(p, true, hasGames ? `#event/${event.id}/games/${encodeURIComponent(p.name)}` : null)}
          <td>${bf(p)}</td>
          ${opponents.map(q => {
            if (p === q) return '<td class="self"></td>';
            const rec = records.get(p.name).get(q.name);
            const href = hasGames && rec ? `#event/${event.id}/games/${encodeURIComponent(p.name)}/${encodeURIComponent(q.name)}` : null;
            return recordCell(rec, false, href);
          }).join('')}
        </tr>`).join('')}</tbody>
      </table>
    </div>
  </section>`;
}

function websiteLink(name, url, linkText) {
  if (!name) return '–';
  const label = copy(name);
  if (!url) return label;
  const href = copy(url);
  if (linkText) {
    const part = copy(linkText);
    const index = label.indexOf(part);
    if (index !== -1) {
      return `${label.slice(0, index)}<a href="${href}">${part}</a>${label.slice(index + part.length)}`;
    }
  }
  return `<a href="${href}">${label}</a>`;
}

function recordedDate(day) {
  const display = new Date(day).toLocaleDateString(t('ja-JP', 'en-GB'), {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  return `<time datetime="${day}">${display}</time>`;
}

function documentLink(doc) {
  return `<a href="${copy(doc.url)}">${doc.date ? recordedDate(doc.date) : t('日付不明', 'Undated')}</a>`;
}

function documentsFor(player) {
  const docs = player.documents || [];
  return player.document ? [...docs, {url: player.document}] : docs;
}

function playerPath(player) {
  const name = player.name;
  const id = player.ggs || (typeof name === 'string' ? name : name.en || name.ja);
  return 'player/' + encodeURIComponent(id);
}

function participantTable(players) {
  const columns = t(['GGS ID', 'AI名', '作者', '国籍', '使用マシン'],
    ['GGS ID', 'Engine', 'Developer', 'Nationality', 'Hardware']);
  if (!players.length) return `<p>${t('参加者はまだ登録されていません。', 'No engines registered yet.')}</p>`;
  return listing(columns, players.map(p => {
    const name = p.name ? copy(p.name) : '–';
    const link = `<a href="#${playerPath(p)}">${p.ggs ? copy(p.ggs) : name}</a>`;
    const machine = p.machines?.[0];
    return [
      p.ggs ? link : '–',
      p.ggs ? name : link,
      p.author ? copy(p.author) : '–',
      p.nationality ? copy(p.nationality) : '–',
      machine ? copy(machine.spec) : '–',
    ];
  }), 'participants');
}

let playerQuery = '';

function fieldValues(value) {
  if (!value) return [];
  return typeof value === 'object' ? Object.values(value) : [value];
}

function normalizeSearch(value) {
  return String(value).normalize('NFKC').toLowerCase();
}

function matchesPlayer(player, terms) {
  if (!terms.length) return true;
  const text = normalizeSearch([
    ...fieldValues(player.ggs),
    ...fieldValues(player.name),
    ...fieldValues(player.author),
    ...fieldValues(player.nationality),
  ].join(' '));
  return terms.every(term => text.includes(term));
}

function filterPlayers(players, query) {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  return terms.length ? players.filter(p => matchesPlayer(p, terms)) : players;
}

function playerSearchSummary(filteredCount, totalCount, query) {
  if (!query.trim()) return '';
  return t(`${filteredCount} / ${totalCount}件`, `${filteredCount} of ${totalCount}`);
}

function playersResults(players, query) {
  const filtered = filterPlayers(players, query);
  if (!players.length) return participantTable(players);
  if (!filtered.length) return `<p class="search-empty">${t('条件に一致する参加者はいません。', 'No matching participants found.')}</p>`;
  return participantTable(filtered);
}

function playersPage(players) {
  if (!players.length) return participantTable(players);
  const filtered = filterPlayers(players, playerQuery);
  const summary = playerSearchSummary(filtered.length, players.length, playerQuery);
  return `<div class="player-search" role="search">
      <label for="player-search">${t('参加者を検索', 'Search participants')}</label>
      <div class="search-controls">
        <input id="player-search" type="search" value="${escapeHTML(playerQuery)}"
          placeholder="${t('GGS ID・AI名・作者・国籍で検索', 'Search by GGS ID, engine, developer, or nationality')}"
          autocomplete="off">
        <output for="player-search" aria-live="polite">${summary}</output>
      </div>
    </div>
    <div id="player-results">${playersResults(players, playerQuery)}</div>`;
}

main.addEventListener('input', event => {
  const input = event.target.closest('#player-search');
  if (!input) return;
  playerQuery = input.value;
  const results = main.querySelector('#player-results');
  if (results) results.innerHTML = playersResults(window.playerDirectory, playerQuery);
  const output = main.querySelector('.player-search output');
  if (output) {
    const filtered = filterPlayers(window.playerDirectory, playerQuery);
    output.textContent = playerSearchSummary(filtered.length, window.playerDirectory.length, playerQuery);
  }
});

function tournamentHistory(player, past) {
  const rows = [];
  for (const event of past) {
    const row = event.results.find(r => resultPath(r) === playerPath(player));
    if (!row) continue;
    rows.push(`<tr><th scope="row"><a href="#event/${event.id}">${eventName(event)}</a></th>
      <td>${t(`${row.rank}位/${event.results.length}人`, `${row.rank} / ${event.results.length}`)}</td></tr>`);
  }
  return `<section id="history">
    <h2>${t('大会成績', 'Tournament results')}</h2>
    ${rows.length ? `<table>
      <thead><tr><th scope="col">${t('大会名', 'Tournament')}</th><th scope="col">${t('順位', 'Rank')}</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>`
      : `<p>${t('大会成績はまだありません。', 'No results yet.')}</p>`}
  </section>`;
}

function playerPage(player, past) {
  const docs = documentsFor(player);
  const machines = player.machines || [];
  const details = [
    ['GGS ID', player.ggs && copy(player.ggs)],
    [t('AI名', 'Engine'), player.name && websiteLink(player.name, player.website, player.websiteText)],
    [t('作者', 'Developer'), player.author && websiteLink(player.author, player.authorWebsite)],
    [t('国籍', 'Nationality'), player.nationality ? copy(player.nationality) : '–'],
  ].filter(([, value]) => value);
  return `<p><a href="#players">${t('参加者一覧に戻る', 'Back to participants')}</a></p>
    <table class="details"><tbody>${details.map(([key, value]) =>
      `<tr><th scope="row">${key}</th><td>${value}</td></tr>`).join('')}</tbody></table>
    ${player.profile ? `<p>${copy(player.profile)}</p>` : ''}
    ${tournamentHistory(player, past)}
    <section id="machines">
      <h2>${t('使用マシンの履歴', 'Hardware history')}</h2>
      ${machines.length ? `<table class="details"><tbody>${machines.map(m =>
        `<tr><th scope="row">${recordedDate(m.date)}</th><td>${copy(m.spec)}</td></tr>`).join('')}</tbody></table>`
        : `<p>${t('マシンの登録はまだありません。', 'No hardware recorded yet.')}</p>`}
    </section>
    <section id="documents">
      <h2>${t('アピール文書', 'Engine profiles')}</h2>
      ${docs.length ? `<ul class="documents">${docs.map(doc => `<li>${documentLink(doc)}</li>`).join('')}</ul>`
        : `<p>${t('アピール文書はまだありません。', 'No profiles submitted yet.')}</p>`}
    </section>`;
}

function entryInfo(event) {
  if (!event.form) return '';
  const deadline = event.deadline ? `<p>${t('申込締切　', 'Entry deadline　')}${dateTime(event.deadline)}</p>` : '';
  return deadline + `<p>${registration(event)}</p>`;
}

function eventPage(event) {
  const state = phase(event);
  const result = state === 'finished' ? standings(event)
    : state === 'ongoing' ? `<p>${status(event)}</p>` : '';
  const details = result + '<!--broadcast-->' + overview(event);
  if (event.external) return details;
  const entry = ['finished','ongoing'].includes(state) ? '' :
    `<section id="registration"><h2>${labels().entry}</h2>${entryInfo(event)}
     <p><a href="#entry">${t('申し込み先と大会前の準備', 'Contact details and setup instructions')}</a></p></section>`;
  return details + entry + `
    <section id="entrants">
      <h2>${labels().players}</h2>
      ${event.participants.length ? participantTable(event.participants) :
        `<p>${t('参加者は未発表です。', 'Entrants have yet to be announced.')}</p>`}
      <p><a href="#players">${t('参加者一覧', 'All participants')}</a></p>
    </section>`;
}

function clockNotation() {
  const rows = [
    [
      `<code>1:00</code><br>${t('初期持ち時間', 'Initial time')} (<code>ini</code>)`,
      t('対局開始時の持ち時間です。この例では1分です。',
        'Time on the clock at the start of the game (1 minute in this example).'),
    ],
    [
      `<code>0:20</code><br>${t('加算時間', 'Increment')} (<code>inc</code>)`,
      t('1手打つごとに持ち時間へ加えられる時間です。この例では20秒です。加算がない場合は <code>15:00//2:00</code> のように中央を空にして表すことがあります。',
        'Time added to the clock after each move (20 seconds in this example). When there is no increment, the middle field may be left blank, as in <code>15:00//2:00</code>.'),
    ],
    [
      `<code>0:10</code><br>${t('追加時間', 'Extension')} (<code>ext</code>)`,
      t('初期持ち時間を使い切ったあとに与えられる追加時間です。この例では10秒です。',
        'Extra time granted after the initial time runs out (10 seconds in this example).'),
    ],
  ];
  return `<section id="clock-format">
    <h2>${t('持ち時間の表記方法', 'Clock notation')}</h2>
    <p>${t('GGSでは、対局の持ち時間をスラッシュで区切った <code>初期持ち時間/加算時間/追加時間</code>（各項目は <code>[[HH:]MM:]SS</code> 形式）で表します。たとえば <code>1:00/0:20/0:10</code> は次のように読みます。',
      'On GGS, a game clock is written as <code>initial/increment/extension</code> separated by slashes, with each time in <code>[[HH:]MM:]SS</code> format. For example, <code>1:00/0:20/0:10</code> means:')}</p>
    <table class="details"><tbody>${rows.map(([label, value]) =>
      `<tr><th scope="row">${label}</th><td>${value}</td></tr>`).join('')}</tbody></table>
    <p>${t('オセロでは追加時間が設定されていると、初期持ち時間を使い切っても即座に終局せず、追加時間を使って最後まで打ち続けられます（ソフトタイムアウト）。ただし、先に初期持ち時間を切らした側は盤面で勝っていても最小石差の負け扱いとなり、追加時間も使い切るとその場で最大石差の敗戦（ハードタイムアウト）になります。追加時間が0のときは、初期持ち時間切れで即座にハードタイムアウトです。',
      'In Othello, when extension time is set, running out of initial time does not end the game immediately: the player enters extension time to finish the game (soft timeout), but the first player to time out cannot score better than a minimal loss even if ahead on the board. Running out of extension time (or having 0 extension time) causes a hard timeout and an immediate maximal loss.')}</p>
    <p>${t('完全な書式は <code>[ini[,[N]m1]]/[inc[,[N]m2]]/[ext[,[N]m3]]</code> です。カンマの後ろに手数 <code>m</code> を付けると手数ごとの適用を指定できます（加算時間は <code>m2</code> 手ごと、省略時は1手ごと）。<code>N</code> を付けると、初期持ち時間切れを負けにしない（<code>ini</code>）、消費時間までを上限に加算するブロンスタイン方式にする（<code>inc</code>）、残り時間を引き継がず追加時間にリセットする（<code>ext</code>）動作になります。',
      'The full syntax is <code>[ini[,[N]m1]]/[inc[,[N]m2]]/[ext[,[N]m3]]</code>. A move count <code>m</code> after a comma sets how many moves the period covers (for increment, every <code>m2</code> moves, defaulting to 1). Prefixing it with <code>N</code> disables the soft-timeout loss on initial time (<code>ini</code>), caps increment at the time spent as in a Bronstein clock (<code>inc</code>), or resets the clock to the extension time instead of adding it (<code>ext</code>).')}</p>
    <p class="source"><a href="https://skatgame.net/mburo/ggs/">${t('GGS公開ソース（2026年12月版）', 'GGS source code (December 2026)')}</a>
      <code>GAME_Clock::parse</code> / <code>GAME_Clock::update</code> / <code>GAME_Clock::print</code> / <code>Service/Othello/msg/clock</code></p>
  </section>`;
}

function rulesPage() {
  return `${synchro()}
    <h2>${t('並列化数', 'Thread limit')}</h2>
    <p>${t('各大会の開催要項にある上限は、1つのAIがシンクロ戦の2局で同時に使えるスレッド数の合計です。',
      'The limit in each tournament’s event details applies to the total number of threads one engine can use at a time across both games.')}</p>
    <p>${t('上限が8スレッドなら、<strong>2局合わせて最大8スレッド</strong>です。配分は自由です。各局に4スレッドずつでも、1局目に2スレッド、2局目に6スレッドでも構いません。',
      'With an 8-thread limit, you can use <strong>up to 8 threads across both games combined</strong>. Split them however you like, for example 4 per game, or 2 in Game 1 and 6 in Game 2.')}</p>
    ${scoring()}
    <section id="ranking">${rankingRules()}</section>
    ${synchroFlow()}
    ${clockNotation()}
    <p><a href="#schedule">${labels().schedule}</a></p>`;
}

function entryPage() {
  return `<h2>${t('参加の申し込み', 'Registration')}</h2>
  <p>${t('初めて大会に参加される方は、山名琢翔までメールでご連絡ください。（2027年1月現在）すでに過去の大会に参加したことがある方は、連絡不要です。',
    'If you are entering for the first time, please contact Takuto Yamana by email. (As of January 2027) If you have already participated in a previous tournament, no registration message is required.')}</p>
  <p><a href="https://nyanyan.dev/${language}/contact/">${t('山名琢翔の連絡先', 'Contact Takuto Yamana')}</a></p>
  <h2>${t('大会前の準備', 'Preparing for the tournament')}</h2>
  <ol>
    <li>${t('<a href="#schedule">大会案内</a>から、参加したい大会の開催日時とルールを確認してください。',
      'Check the date and rules of your chosen event in the <a href="#schedule">schedule</a>.')}</li>
    <li>${t('大会の持ち時間と並列化数の上限に合わせて、オセロAIを設定してください。',
      'Configure your engine for the tournament’s time control and thread limit.')}</li>
    <li>${t('大会当日までに、GGSに登録されたアカウントでご自身のオセロAIを<a href="https://skatgame.net/mburo/ggs/">GGS</a>に接続し、対局できることを確認してください。対戦にはGGSに登録されたアカウントが必要です。新規参加者の方には、申し込み後に山名から登録方法をご案内します。',
      'Before the event, test that your engine can connect to <a href="https://skatgame.net/mburo/ggs/">GGS</a> and play a game using a registered GGS account. A registered account is required to play matches; for new participants, Takuto Yamana will send instructions on how to register after you get in touch.')}</li>
  </ol>`;
}

// Keep the same iframe mounted when a language change or the final standings redraw the page.
function showContent(html, event) {
  const id = event?.youtube?.match(/^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)$/)?.[1];
  if (!id) {
    main.innerHTML = html;
    return;
  }
  const [before, after] = html.split('<!--broadcast-->');
  const title = eventName(event) + t('の配信', ' broadcast');
  if (main.querySelector('#video')?.dataset.id !== id) {
    // A local file has no HTTP Referer. Let the public site host the player in that case.
    const src = location.protocol === 'file:'
      ? `https://othello-tournament.nyanyan.dev/player.html#${id}`
      : `https://www.youtube-nocookie.com/embed/${id}`;
    const player = `<iframe title="${title}" src="${src}"
        referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen"
        loading="lazy" allowfullscreen></iframe>`;
    main.innerHTML = `<div></div><section id="video" data-id="${id}"><h2></h2>${player}<p></p></section><div></div>`;
  }
  const section = main.querySelector('#video');
  section.previousElementSibling.innerHTML = before;
  section.nextElementSibling.innerHTML = after;
  section.querySelector('h2').innerHTML = title;
  section.querySelector('iframe')?.setAttribute('title', section.querySelector('h2').textContent);
  section.querySelector('p').innerHTML = `<a href="${copy(event.youtube)}">${t('YouTubeで見る', 'Watch on YouTube')}</a>`;
}

function render(keepPosition = false) {
  const rulesAnchor = location.hash.match(/^#rules\/(ranking|clock-format)$/)?.[1];
  const route = rulesAnchor ? 'rules' : location.hash.slice(1) || 'home';
  const ordered = [...tournaments].sort((a,b) => Date.parse(a.start || a.month) - Date.parse(b.start || b.month));
  const ongoing = [], next = [], past = [];
  for (const item of ordered) {
    const state = phase(item);
    if (state === 'finished') past.push(item);
    else if (state === 'ongoing') ongoing.push(item);
    else next.push(item);
  }
  past.reverse();
  const gamesMatch = route.match(/^event\/([A-Za-z0-9-]+)\/games(?:\/([^/]+)(?:\/([^/]+))?)?$/);
  const gameViewMatch = route.match(/^event\/([A-Za-z0-9-]+)\/game\/([^/]+)$/);
  const gamesEvent = (gamesMatch || gameViewMatch) && ordered.find(e => e.id === (gamesMatch || gameViewMatch)[1]);
  const event = ordered.find(e => ['', '/players', '/entry', '/video', '/matchups'].some(s => route === 'event/' + e.id + s));
  if (!gameViewMatch && typeof stopViewerPlayback === 'function') stopViewerPlayback();
  const isHome = route === 'home';
  const player = route.startsWith('player/') && window.playerDirectory.find(p =>
    ['', '/history', '/documents', '/machines'].some(suffix => route === playerPath(p) + suffix));
  if (!keepPosition && route !== 'players' && !player) playerQuery = '';
  const gamesP1 = gamesMatch?.[2] ? decodeURIComponent(gamesMatch[2]) : null;
  const gamesP2 = gamesMatch?.[3] ? decodeURIComponent(gamesMatch[3]) : null;
  const gameViewId = gameViewMatch?.[2] ? decodeURIComponent(gameViewMatch[2]) : null;
  const gamesTitle = gamesEvent && gamesMatch
    ? (gamesP1 && gamesP2 ? `${eventName(gamesEvent)} — ${escapeHTML(gamesP1)} vs ${escapeHTML(gamesP2)}`
      : gamesP1 ? `${eventName(gamesEvent)} — ${escapeHTML(gamesP1)}`
      : `${eventName(gamesEvent)} — ${t('棋譜一覧', 'Game records')}`)
    : gamesEvent && gameViewMatch
      ? `${eventName(gamesEvent)} — ${t('棋譜', 'Game record')}`
      : null;
  const title = gamesTitle || (player ? copy(player.name || player.ggs)
    : event ? eventName(event) : labels()[route] || t('ページが見つかりません','Page not found'));
  document.documentElement.lang = language;
  renderFrame(player ? 'players' : route);

  if (isHome) main.innerHTML = home(ongoing, next, past);
  else {
    let body = '';
    if (gamesEvent && (gamesMatch || gameViewMatch)) {
      const loaded = window.tournamentGames?.[gamesEvent.id];
      if (!loaded && gamesEvent.gamesFile) {
        body = `<p>${t('棋譜を読み込んでいます…', 'Loading game records…')}</p>`;
        loadEventGames(gamesEvent, () => render(true));
      } else if (gamesMatch) {
        body = gamesListPage(gamesEvent, loaded || [], gamesP1, gamesP2);
      } else {
        body = gameViewerPage(gamesEvent, loaded || [], gameViewId);
      }
    }
    if (event) body = eventPage(event);
    if (route === 'schedule') body = schedule(next);
    if (route === 'results') body = archive(past) + '<!--broadcast-->';
    if (route === 'entry') body = entryPage();
    if (route === 'rules') body = rulesPage();
    if (route === 'players') body = playersPage(window.playerDirectory);
    if (player) body = playerPage(player, past);
    const broadcast = route === 'results' ? past.find(e => e.youtube) : event;
    showContent(`<h1>${title}</h1>${body}`, broadcast);
  }
  markExternalLinks(main);
  document.title = isHome ? siteName() : main.querySelector('h1').textContent + ' | ' + siteName();
  if (!keepPosition) {
    main.focus({preventScroll: true});
    const section = route.split('/')[2];
    const target = rulesAnchor ? document.getElementById(rulesAnchor)
      : player ? document.getElementById(section)
      : event && document.getElementById({players: 'entrants', entry: 'registration', video: 'video', matchups: 'matchups'}[section]);
    if (target) target.scrollIntoView();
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
// During a tournament, pick up Pages deployments without making viewers reload the player.
let loadingFeed = false;
let lastCheck = 0;
function refreshFeed() {
  if (document.hidden || loadingFeed) return;
  const now = Date.now();
  if (location.protocol !== 'file:') {
    const nearEvent = tournaments.some(e => {
      const hours = (now - Date.parse(e.start)) / 3600000;
      return !e.results?.length && hours >= -1 && hours <= 24;
    });
    if (!nearEvent || now - lastCheck < 30000) return;
  }
  lastCheck = now;
  loadingFeed = true;
  const previous = JSON.stringify([tournaments, window.playerDirectory]);
  const script = document.createElement('script');
  script.src = 'tournaments.js?v=' + Math.floor(now / 15000);
  script.onload = script.onerror = () => {
    loadingFeed = false;
    script.remove();
    if (previous !== JSON.stringify([tournaments, window.playerDirectory])) {
      phases = tournaments.map(phase);
      render(true);
    }
  };
  document.head.append(script);
}
document.addEventListener('visibilitychange', refreshFeed);
setInterval(() => { refreshPhases(); refreshFeed(); }, 15000);
render();
