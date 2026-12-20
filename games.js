// Game record list, board replay viewer, GGSB-style evaluation graph, and GGF export.
'use strict';

const gameMain = document.querySelector('main');

window.tournamentGames = window.tournamentGames || {};

const gameCache = new Map();
const loadingGames = new Map();

function loadEventGames(event, callback) {
  if (!event?.gamesFile) {
    callback([]);
    return;
  }
  if (window.tournamentGames[event.id]) {
    callback(window.tournamentGames[event.id]);
    return;
  }
  if (loadingGames.has(event.id)) {
    loadingGames.get(event.id).push(callback);
    return;
  }
  loadingGames.set(event.id, [callback]);
  const script = document.createElement('script');
  script.src = event.gamesFile;
  script.onload = script.onerror = () => {
    const callbacks = loadingGames.get(event.id) || [];
    loadingGames.delete(event.id);
    script.remove();
    const list = window.tournamentGames[event.id] || [];
    for (const cb of callbacks) cb(list);
  };
  document.head.append(script);
}

function parseMoveEntry(entry) {
  const parts = String(entry).split('/');
  const coord = parts[0].toUpperCase();
  const evalVal = parts[1] !== undefined && parts[1] !== '' ? Number(parts[1]) : null;
  const timeVal = parts[2] !== undefined && parts[2] !== '' ? Number(parts[2]) : null;
  return {
    coord,
    pass: coord === 'PA' || coord === 'PASS',
    eval: Number.isFinite(evalVal) ? evalVal : null,
    time: Number.isFinite(timeVal) ? timeVal : null,
  };
}

function countDiscs(board) {
  let b = 0, w = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (board[y][x] === 'B') b++;
      else if (board[y][x] === 'W') w++;
    }
  }
  return {b, w, empty: 64 - b - w};
}

function findFlips(board, x, y, color) {
  if (board[y][x] !== '.') return [];
  const opp = color === 'B' ? 'W' : 'B';
  const all = [];
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      if (!dx && !dy) continue;
      let u = x + dx, v = y + dy;
      const line = [];
      while (u >= 0 && u < 8 && v >= 0 && v < 8 && board[v][u] === opp) {
        line.push([u, v]);
        u += dx;
        v += dy;
      }
      if (line.length && u >= 0 && u < 8 && v >= 0 && v < 8 && board[v][u] === color) {
        all.push(...line);
      }
    }
  }
  return all;
}

function hasLegalMove(board, color) {
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (findFlips(board, x, y, color).length) return true;
    }
  }
  return false;
}

function boardSignature(board) {
  return board.map(row => row.join('')).join('');
}

function buildGameStates(game) {
  const key = `${game.id}:${game.mid}:${game.ts}`;
  if (gameCache.has(key)) return gameCache.get(key);

  const init = [];
  for (let y = 0; y < 8; y++) {
    const row = [];
    for (let x = 0; x < 8; x++) {
      const ch = game.s[y * 8 + x];
      row.push(ch === 'X' || ch === '*' ? 'B' : ch === 'O' ? 'W' : '.');
    }
    init.push(row);
  }
  let turn = game.turn === 'W' ? 'W' : 'B';
  const initCounts = countDiscs(init);
  const initialEmpty = initCounts.empty;

  const states = [{
    board: init.map(r => r.slice()),
    sig: boardSignature(init),
    b: initCounts.b,
    w: initCounts.w,
    empty: initCounts.empty,
    placed: 0,
    turn,
    lastMove: null,
    lastColor: null,
    lastEval: null,
    lastTime: null,
  }];

  const evalsB = [];
  const evalsW = [];
  let board = init.map(r => r.slice());
  let placed = 0;

  for (const raw of game.m) {
    const mv = parseMoveEntry(raw);
    let mover = turn;
    if (!mv.pass) {
      const x = mv.coord.charCodeAt(0) - 65;
      const y = Number(mv.coord[1]) - 1;
      let flips = findFlips(board, x, y, mover);
      if (!flips.length) {
        const other = mover === 'B' ? 'W' : 'B';
        const otherFlips = findFlips(board, x, y, other);
        if (otherFlips.length) {
          mover = other;
          flips = otherFlips;
        }
      }
      board[y][x] = mover;
      for (const [fx, fy] of flips) board[fy][fx] = mover;
      placed++;
    }
    if (mv.eval !== null) {
      const target = mover === 'B' ? evalsB : evalsW;
      if (target.length && target[target.length - 1].placed === placed) {
        target[target.length - 1].value = mv.eval;
      } else {
        target.push({placed, value: mv.eval});
      }
    }
    const nextTurn = mover === 'B' ? 'W' : 'B';
    turn = hasLegalMove(board, nextTurn) ? nextTurn : (hasLegalMove(board, mover) ? mover : nextTurn);
    const counts = countDiscs(board);
    states.push({
      board: board.map(r => r.slice()),
      sig: boardSignature(board),
      b: counts.b,
      w: counts.w,
      empty: counts.empty,
      placed,
      turn,
      lastMove: mv.coord,
      lastColor: mover,
      lastEval: mv.eval,
      lastTime: mv.time,
    });
  }

  // Map placement count -> latest state index at that placement count
  const stateByPlaced = new Map();
  for (let i = 0; i < states.length; i++) {
    stateByPlaced.set(states[i].placed, i);
  }

  const built = {
    game,
    states,
    initialEmpty,
    maxPlaced: placed,
    evals: {B: evalsB, W: evalsW},
    stateByPlaced,
  };
  gameCache.set(key, built);
  return built;
}

function finalBlackDiff(game) {
  if (game.re != null) return game.re;
  const empty = 64 - game.fb - game.fw;
  if (game.fb > game.fw) return (game.fb + empty) - game.fw;
  if (game.fw > game.fb) return game.fb - (game.fw + empty);
  return 0;
}

function escapeGGF(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll(']', '\\]');
}

function exportGGF(game) {
  const built = buildGameStates(game);
  const rows = [];
  for (let y = 0; y < 8; y++) {
    let row = '';
    for (let x = 0; x < 8; x++) {
      const c = built.states[0].board[y][x];
      row += c === 'B' ? '*' : c === 'W' ? 'O' : '-';
    }
    rows.push(row);
  }
  const turnChar = game.turn === 'W' ? 'O' : '*';
  let out = `(;GM[Othello]PC[GGS]PB[${escapeGGF(game.b)}]PW[${escapeGGF(game.w)}]TI[00:00]TY[${escapeGGF(game.t || 's8r14')}]BO[8 ${rows.join(' ')} ${turnChar}]`;
  for (let i = 1; i < built.states.length; i++) {
    const st = built.states[i];
    const tag = st.lastColor === 'W' ? 'W' : 'B';
    let val = st.lastMove;
    if (st.lastEval !== null) {
      val += '/' + st.lastEval;
      if (st.lastTime !== null) val += '/' + st.lastTime;
    }
    out += `${tag}[${val}]`;
  }
  const diff = finalBlackDiff(game);
  out += `RE[${diff > 0 ? '+' + diff : diff}])`;
  return out;
}

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try { document.execCommand('copy'); } finally { area.remove(); }
}

function signedEval(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  return (rounded > 0 ? '+' : '') + rounded.toFixed(1);
}

function graphRange(seriesA, seriesB) {
  let maxAbs = 4;
  for (const list of [seriesA, seriesB]) {
    for (const pt of list) maxAbs = Math.max(maxAbs, Math.abs(pt.value));
  }
  return Math.ceil(maxAbs / 2) * 2;
}

function seriesForPlayerOnGame(built, playerName) {
  const color = built.game.b === playerName ? 'B' : built.game.w === playerName ? 'W' : null;
  if (!color) return [];
  return built.evals[color];
}

function combinedSeries(builtGames, playerName, officialDiffP0, isP0) {
  if (builtGames.length !== 2) return seriesForPlayerOnGame(builtGames[0], playerName);
  const s0 = seriesForPlayerOnGame(builtGames[0], playerName);
  const s1 = seriesForPlayerOnGame(builtGames[1], playerName);
  if (!s0.length || !s1.length) return [];
  const xs = new Set();
  for (const pt of s0) xs.add(pt.placed);
  for (const pt of s1) xs.add(pt.placed);
  const sorted = [...xs].sort((a, b) => a - b);
  const latestAt = (arr, x) => {
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i].placed <= x) return arr[i].value;
    return null;
  };
  const out = [];
  for (const x of sorted) {
    const v0 = latestAt(s0, x), v1 = latestAt(s1, x);
    if (v0 !== null && v1 !== null) out.push({placed: x, value: v0 + v1});
  }
  const maxP = Math.max(builtGames[0].maxPlaced, builtGames[1].maxPlaced);
  const official = officialDiffP0 * (isP0 ? 1 : -1);
  if (out.length && out[out.length - 1].placed === maxP) out[out.length - 1].value = official;
  else out.push({placed: maxP, value: official});
  return out;
}

function graphDivergence(builtGames) {
  if (builtGames.length !== 2) return -1;
  const maxCommon = Math.min(builtGames[0].maxPlaced, builtGames[1].maxPlaced);
  for (let x = 0; x <= maxCommon; x++) {
    const i0 = builtGames[0].stateByPlaced.get(x);
    const i1 = builtGames[1].stateByPlaced.get(x);
    if (i0 === undefined || i1 === undefined) continue;
    if (builtGames[0].states[i0].sig !== builtGames[1].states[i1].sig) return x;
  }
  return -1;
}

function renderBoardSVG(state, gameIndex, titleText, blackName, whiteName) {
  const files = [...'ABCDEFGH'].map((file, i) =>
    `<text x="${i * 30 + 15}" y="-6">${file}</text>`).join('');
  const ranks = state.board.map((row, i) => {
    const y = i * 30 + 15;
    const discs = row.map((color, j) => color === '.' ? '' :
      `<circle cx="${j * 30 + 15}" cy="${y}" r="12.5" fill="${color === 'W' ? 'white' : 'black'}"/>`).join('');
    return `<text x="-12" y="${y + 5}">${i + 1}</text>${discs}`;
  }).join('');
  const last = state.lastMove && state.lastMove !== 'PA' && state.lastMove !== 'PASS' ? state.lastMove : null;
  const summary = t(`黒${state.b}石、白${state.w}石`, `${state.b} black and ${state.w} white discs`);
  let moveInfo = t('開始局面', 'Start');
  if (state.lastMove) {
    const disc = state.lastColor === 'B' ? '●' : '○';
    const meta = [];
    if (state.lastEval !== null) meta.push(signedEval(state.lastEval));
    if (state.lastTime !== null) meta.push(state.lastTime.toFixed(1) + 's');
    moveInfo = `${disc} ${state.lastMove}` + (meta.length ? ` <span class="move-meta">(${meta.join(' / ')})</span>` : '');
  }
  return `<figure>
    <figcaption>${titleText}</figcaption>
    <svg viewBox="-22 -22 266 266" role="img" aria-label="${summary}">
      <defs><pattern id="gboard-${gameIndex}" width="30" height="30" patternUnits="userSpaceOnUse">
        <rect width="30" height="30" stroke="black" stroke-width="1.2" fill="#179359"/>
      </pattern></defs>
      <rect width="240" height="240" fill="url(#gboard-${gameIndex})" stroke="black" stroke-width="2"/>
      <circle cx="60" cy="60" r="3"/><circle cx="180" cy="60" r="3"/>
      <circle cx="60" cy="180" r="3"/><circle cx="180" cy="180" r="3"/>
      <g text-anchor="middle" font-size="15">${files}${ranks}</g>
      ${last ? `<circle class="last-move" cx="${(last.charCodeAt(0) - 65) * 30 + 15}" cy="${Number(last[1]) * 30 - 15}" r="5.5" fill="#ffbd32" stroke="#663f00"/>` : ''}
    </svg>
    <div class="colors">
      <span><b aria-label="${t('黒', 'Black')}"></b><span class="cname">${escapeHTML(blackName)}</span><strong>${state.b}</strong></span>
      <span><b aria-label="${t('白', 'White')}"></b><span class="cname">${escapeHTML(whiteName)}</span><strong>${state.w}</strong></span>
    </div>
    <div class="move">${moveInfo}</div>
  </figure>`;
}

// Active viewer state
const viewerState = {
  eventId: null,
  games: [],      // [builtGame0] or [builtGame0, builtGame1]
  p0: '',         // player 0 (mint / upper)
  p1: '',         // player 1 (blue / lower)
  placed: 0,      // current placement count (0..maxPlaced)
  mode: -1,       // -1: combined (when 2 games), 0: board 1, 1: board 2
  hoverPlaced: null,
  timer: null,
};

function stopViewerPlayback() {
  if (viewerState.timer) {
    clearInterval(viewerState.timer);
    viewerState.timer = null;
  }
}

function viewerMaxPlaced() {
  if (!viewerState.games.length) return 0;
  if (viewerState.games.length === 2 && viewerState.mode >= 0) {
    return viewerState.games[viewerState.mode].maxPlaced;
  }
  return Math.max(...viewerState.games.map(g => g.maxPlaced));
}

function viewerInitialEmpty() {
  if (!viewerState.games.length) return 50;
  const g = viewerState.games[viewerState.mode >= 0 ? viewerState.mode : 0];
  return g.initialEmpty;
}

function stateAtPlaced(built, placed) {
  const clamped = Math.min(built.maxPlaced, Math.max(0, placed));
  const idx = built.stateByPlaced.get(clamped);
  if (idx !== undefined) return built.states[idx];
  return built.states[built.states.length - 1];
}

function renderEvalGraphSVG() {
  const games = viewerState.games;
  if (!games.length) return '';
  const sub = games.length === 2 ? viewerState.mode : 0;
  const officialDiffP0 = games.length === 2
    ? finalBlackDiff(games[0].game) - finalBlackDiff(games[1].game)
    : finalBlackDiff(games[0].game);

  const seriesA = sub < 0
    ? combinedSeries(games, viewerState.p0, officialDiffP0, true)
    : seriesForPlayerOnGame(games[sub], viewerState.p0);
  const seriesB = sub < 0
    ? combinedSeries(games, viewerState.p1, officialDiffP0, false)
    : seriesForPlayerOnGame(games[sub], viewerState.p1);

  let range;
  if (games.length === 2 && sub >= 0) {
    range = Math.max(
      graphRange(seriesForPlayerOnGame(games[0], viewerState.p0), seriesForPlayerOnGame(games[0], viewerState.p1)),
      graphRange(seriesForPlayerOnGame(games[1], viewerState.p0), seriesForPlayerOnGame(games[1], viewerState.p1))
    );
  } else {
    range = graphRange(seriesA, seriesB);
  }

  const limit = Math.max(1, viewerInitialEmpty());
  const maxP = viewerMaxPlaced();
  const W = 680, H = 236;
  const px = 44, py = 24, pw = 500, ph = 180;
  const xFor = count => px + pw * Math.min(limit, Math.max(0, count)) / limit;
  const yFor = val => py + ph / 2 - (ph / 2) * (Math.max(-range, Math.min(range, val)) / range);

  // Grid & Y labels
  let grid = '';
  for (let j = -2; j <= 2; j++) {
    const val = (range * j) / 2;
    const y = yFor(val);
    const stroke = j === 0 ? '#9aa5ad' : '#e1e6ea';
    const sw = j === 0 ? 1.4 : 1;
    const fill = j > 0 ? '#0e6e52' : j < 0 ? '#295cb8' : '#576773';
    const txt = (val > 0 ? '+' : '') + String(val);
    grid += `<line x1="${px}" y1="${y.toFixed(1)}" x2="${px + pw}" y2="${y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}"/>`;
    grid += `<text x="${px - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="${fill}">${txt}</text>`;
  }

  // X ticks (empty squares)
  const step = limit <= 30 ? 5 : 10;
  for (let c = 0; c < limit; c += step) {
    if (c > 0 && limit - c < step / 2) continue;
    const x = xFor(c);
    grid += `<line x1="${x.toFixed(1)}" y1="${py}" x2="${x.toFixed(1)}" y2="${py + ph}" stroke="#e9eef1" stroke-width="1"/>`;
    grid += `<text x="${x.toFixed(1)}" y="${py + ph + 16}" text-anchor="middle" font-size="11" fill="#576773">${limit - c}</text>`;
  }
  grid += `<line x1="${px + pw}" y1="${py}" x2="${px + pw}" y2="${py + ph}" stroke="#cbd4da" stroke-width="1"/>`;
  grid += `<text x="${px + pw}" y="${py + ph + 16}" text-anchor="middle" font-size="11" fill="#202426" font-weight="bold">0</text>`;

  // Divergence marker in combined mode
  let divergence = '';
  if (sub < 0) {
    const split = graphDivergence(games);
    if (split >= 0) {
      const sx = xFor(split);
      const labelX = Math.min(px + pw - 70, Math.max(px + 65, sx + 4));
      divergence = `<line x1="${sx.toFixed(1)}" y1="${py - 4}" x2="${sx.toFixed(1)}" y2="${py + ph}" stroke="#c26b14" stroke-opacity="0.7" stroke-width="1.2" stroke-dasharray="3 2"/>
        <text x="${labelX.toFixed(1)}" y="${py - 8}" font-size="10.5" fill="#94520e">${t('分岐 / 空き ', 'Split / Empty ')}${limit - split}</text>`;
    }
  }

  // Blue series (player 1, negated to player 0 perspective): solid line + squares
  const bluePts = seriesB.map(pt => ({x: xFor(pt.placed), y: yFor(-pt.value)}));
  let blueSvg = '';
  if (bluePts.length > 1) {
    blueSvg += `<polyline fill="none" stroke="#428edb" stroke-width="2.4" points="${bluePts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
  }
  for (const p of bluePts) {
    blueSvg += `<rect x="${(p.x - 3.3).toFixed(1)}" y="${(p.y - 3.3).toFixed(1)}" width="6.6" height="6.6" fill="#428edb"/>`;
  }

  // Mint series (player 0): dotted line + white-outlined circles
  const mintPts = seriesA.map(pt => ({x: xFor(pt.placed), y: yFor(pt.value)}));
  let mintSvg = '';
  if (mintPts.length > 1) {
    mintSvg += `<polyline fill="none" stroke="#0e6e52" stroke-width="2.2" stroke-dasharray="2 4" stroke-linecap="round" points="${mintPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`;
  }
  for (const p of mintPts) {
    mintSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.8" fill="white"/>`;
    mintSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#0e6e52"/>`;
  }

  // Current cursor bar
  const curX = xFor(Math.min(maxP, viewerState.placed));
  const cursorLine = `<line x1="${curX.toFixed(1)}" y1="${py}" x2="${curX.toFixed(1)}" y2="${py + ph}" stroke="#192630" stroke-width="2"/>`;

  // Hover guide & tooltip
  let hoverSvg = '';
  if (viewerState.hoverPlaced !== null) {
    const hc = Math.min(maxP, Math.max(0, viewerState.hoverPlaced));
    const hx = xFor(hc);
    const valAt = (arr, sign) => {
      for (let i = arr.length - 1; i >= 0; i--) if (arr[i].placed <= hc) return signedEval(arr[i].value * sign);
      return '—';
    };
    const tipText = `${t('空き ', 'Empty ')}${limit - hc}   ${valAt(seriesA, 1)} / ${valAt(seriesB, -1)}`;
    const tipW = 166;
    const tipX = Math.min(px + pw - tipW, Math.max(px, hx - tipW / 2));
    hoverSvg = `<line x1="${hx.toFixed(1)}" y1="${py}" x2="${hx.toFixed(1)}" y2="${py + ph}" stroke="#192630" stroke-opacity="0.4" stroke-width="1.2"/>
      <rect x="${tipX.toFixed(1)}" y="${py + 4}" width="${tipW}" height="22" rx="3" fill="#202426" fill-opacity="0.9"/>
      <text x="${(tipX + tipW / 2).toFixed(1)}" y="${py + 19}" text-anchor="middle" font-size="11" fill="white">${escapeHTML(tipText)}</text>`;
  }

  // Right-side advantage indicator (GGSB style)
  const rx = px + pw + 12;
  const advSvg = `
    <rect x="${rx}" y="${py}" width="3.5" height="${ph / 2 - 4}" fill="#0e6e52"/>
    <rect x="${rx}" y="${py + ph / 2 + 4}" width="3.5" height="${ph / 2 - 4}" fill="#428edb"/>
    <text x="${rx + 12}" y="${py + 16}" font-size="12" font-weight="bold" fill="#0e6e52">↑ ${escapeHTML(viewerState.p0)}</text>
    <text x="${rx + 22}" y="${py + 31}" font-size="10.5" fill="#576773">${t('有利', 'ahead')}</text>
    <text x="${rx + 12}" y="${py + ph - 18}" font-size="12" font-weight="bold" fill="#295cb8">↓ ${escapeHTML(viewerState.p1)}</text>
    <text x="${rx + 22}" y="${py + ph - 3}" font-size="10.5" fill="#576773">${t('有利', 'ahead')}</text>`;

  const emptyNote = (!seriesA.length && !seriesB.length)
    ? `<text x="${px + pw / 2}" y="${py + ph / 2 + 5}" text-anchor="middle" font-size="13" fill="#576773">${t('評価値データがありません', 'No evaluation data')}</text>` : '';

  return `<svg class="eval-svg" viewBox="0 0 ${W} ${H}" data-px="${px}" data-pw="${pw}" data-limit="${limit}" role="img"
    aria-label="${t('評価値グラフ', 'Evaluation graph')}">
    <text x="${px}" y="${py - 8}" font-size="10.5" fill="#576773">${t('空きマス数', 'Empty squares')}</text>
    ${grid}${divergence}${blueSvg}${mintSvg}${cursorLine}${hoverSvg}${advSvg}${emptyNote}
    <rect class="plot-hit" x="${px}" y="${py}" width="${pw}" height="${ph}" fill="transparent"/>
  </svg>`;
}

function viewerCounter() {
  const maxP = viewerMaxPlaced();
  const empty = Math.max(0, viewerInitialEmpty() - Math.min(maxP, viewerState.placed));
  return t(`${viewerState.placed} / ${maxP} 手（空き ${empty}）`, `Move ${viewerState.placed} / ${maxP} (${empty} empty)`);
}

function viewerControlsHTML() {
  const maxP = viewerMaxPlaced();
  const playing = Boolean(viewerState.timer);
  const btn = (step, label, jump = false) => `<button type="button" data-gstep="${step * (jump ? maxP : 1)}"
    title="${label}" aria-label="${label}" ${viewerState.placed === (step > 0 ? maxP : 0) ? 'disabled' : ''}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
      <path transform="translate(12 12) scale(${step} 1)" d="M -5 -8 L 3 0 L -5 8 ${jump ? 'M 7 -8 V 8' : ''}"/>
    </svg></button>`;
  const playLabel = playing ? t('停止', 'Pause') : t('自動再生', 'Play');
  return btn(-1, t('開始局面', 'Start'), true) +
    btn(-1, t('1手戻る', 'Previous move')) +
    `<button type="button" class="play-toggle" title="${playLabel}" aria-label="${playLabel}">${playing ? 'Ⅱ' : '▶'}</button>` +
    `<output>${viewerCounter()}</output>` +
    btn(1, t('1手進む', 'Next move')) +
    btn(1, t('終局', 'End'), true);
}

function viewerBoardsHTML() {
  const games = viewerState.games;
  return games.map((built, idx) => {
    const st = stateAtPlaced(built, viewerState.placed);
    const title = games.length === 2
      ? `${t(`${idx + 1}局目`, `Game ${idx + 1}`)} <code>.${idx}</code>`
      : `${escapeHTML(built.game.b)} vs ${escapeHTML(built.game.w)}`;
    return renderBoardSVG(st, idx, title, built.game.b, built.game.w);
  }).join('');
}

function updateViewerDOM() {
  const boards = gameMain.querySelector('.game-viewer .boards');
  if (boards) boards.innerHTML = viewerBoardsHTML();
  const replay = gameMain.querySelector('.game-viewer .game-replay');
  if (replay) replay.innerHTML = viewerControlsHTML();
  const graphWrap = gameMain.querySelector('.game-viewer .graph-canvas');
  if (graphWrap) graphWrap.innerHTML = renderEvalGraphSVG();
  for (const btn of gameMain.querySelectorAll('.graph-mode button')) {
    const active = Number(btn.dataset.gmode) === viewerState.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function groupMatches(filtered) {
  const byId = new Map(filtered.map(g => [g.id, g]));
  const seen = new Set();
  const matches = [];
  for (const g of filtered) {
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    const partner = g.pair ? byId.get(g.pair) : null;
    if (partner && !seen.has(partner.id)) {
      seen.add(partner.id);
      const pair = [g, partner].sort((a, b) => a.mid.localeCompare(b.mid, undefined, {numeric: true}));
      matches.push(pair);
    } else {
      matches.push([g]);
    }
  }
  return matches;
}

function matchResultHTML(pair, p0, p1, perspective) {
  let s0 = 0, s1 = 0, diff = 0;
  const parts = pair.map(gm => {
    const p0Black = gm.b === p0;
    const g0 = p0Black ? gm.fb : gm.fw;
    const g1 = p0Black ? gm.fw : gm.fb;
    s0 += g0;
    s1 += g1;
    diff += p0Black ? finalBlackDiff(gm) : -finalBlackDiff(gm);
    return `${p0Black ? '●' : '○'}${g0}–${g1}`;
  });
  const detail = pair.length === 2 ? ` <small class="board-scores">(${parts.join(' / ')})</small>` : '';
  if (!perspective) {
    const winner = diff > 0 ? `${escapeHTML(p0)} ${t('勝', 'W')}`
      : diff < 0 ? `${escapeHTML(p1)} ${t('勝', 'W')}` : t('分', 'D');
    return {rowClass: '', html: `<strong>${s0}–${s1}</strong> <small>(${winner})</small>${detail}`};
  }
  const rowClass = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'even';
  const outcome = diff > 0 ? t('勝', 'W') : diff < 0 ? t('敗', 'L') : t('分', 'D');
  return {
    rowClass,
    html: `<span class="outcome ${rowClass}">${outcome}</span><strong>${s0}–${s1}</strong>${detail}`,
  };
}

function gamesListPage(event, games, playerA, playerB) {
  const filtered = games.filter(g => {
    if (playerA && playerB) {
      return (g.b === playerA && g.w === playerB) || (g.b === playerB && g.w === playerA);
    }
    if (playerA) return g.b === playerA || g.w === playerA;
    return true;
  });

  const back = `<p class="games-nav"><a href="#event/${event.id}/matchups">${t('大会結果に戻る', 'Back to results')}</a></p>`;
  if (!filtered.length) {
    return `${back}<p>${t('該当する棋譜が見つかりませんでした。', 'No matching game records found.')}</p>`;
  }

  const matches = groupMatches(filtered);
  const synchroCount = matches.filter(m => m.length === 2).length;
  const summary = synchroCount
    ? t(`${matches.length}試合（計${filtered.length}局）`, `${matches.length} matches (${filtered.length} games)`)
    : t(`${filtered.length}局`, `${filtered.length} games`);

  const perspective = playerA || null;
  const headings = t(['対局', '結果', 'GGF'], ['Match', 'Result', 'GGF']);
  const rowsHTML = matches.map(pair => {
    const p0 = perspective || pair[0].b;
    const p1 = pair[0].b === p0 ? pair[0].w : pair[0].b;
    const href = `#event/${event.id}/game/${encodeURIComponent(pair[0].id)}`;
    const label = `${escapeHTML(p0)} vs ${escapeHTML(p1)}`;
    const link = `<a href="${href}">${label}</a>`;
    const {rowClass, html: resultHTML} = matchResultHTML(pair, p0, p1, perspective);
    const resultLink = `<a class="result-link" href="${href}">${resultHTML}</a>`;
    const ggfHTML = pair.length === 2
      ? `<div class="ggf-cell">${pair.map((g, idx) =>
          `<button type="button" class="copy-ggf" data-event="${escapeHTML(event.id)}" data-game="${escapeHTML(g.id)}">${t(`盤${idx + 1}`, `Board ${idx + 1}`)}</button>`
        ).join('')}</div>`
      : `<button type="button" class="copy-ggf" data-event="${escapeHTML(event.id)}" data-game="${escapeHTML(pair[0].id)}">${t('コピー', 'Copy')}</button>`;
    const cells = [link, resultLink, ggfHTML];
    const clsAttr = rowClass ? ` class="${rowClass}"` : '';
    return `<tr${clsAttr}>${cells.map((cell, i) =>
      i === 0 ? `<th scope="row">${cell}</th>`
        : `<td><span aria-hidden="true">${headings[i]}</span><div>${cell}</div></td>`
    ).join('')}</tr>`;
  }).join('');

  return `${back}<p class="games-count">${summary}</p><table class="listing games-table">
    <thead><tr>${headings.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rowsHTML}</tbody>
  </table>`;
}

function gameViewerPage(event, games, gameId) {
  stopViewerPlayback();
  const target = games.find(g => g.id === gameId);
  if (!target) {
    return `<p class="games-nav"><a href="#event/${event.id}/matchups">${t('大会結果に戻る', 'Back to results')}</a></p>
      <p>${t('指定された棋譜が見つかりませんでした。', 'Game record not found.')}</p>`;
  }
  const partner = target.pair ? games.find(g => g.id === target.pair) : null;
  let pair = [target];
  if (partner) {
    pair = [target, partner].sort((a, b) => a.mid.localeCompare(b.mid, undefined, {numeric: true}));
  }
  const builtGames = pair.map(buildGameStates);
  viewerState.eventId = event.id;
  viewerState.games = builtGames;
  viewerState.p0 = pair[0].b;
  viewerState.p1 = pair[0].w;
  viewerState.placed = Math.max(...builtGames.map(g => g.maxPlaced));
  viewerState.mode = pair.length === 2 ? -1 : 0;
  viewerState.hoverPlaced = null;

  const listHref = `#event/${event.id}/games/${encodeURIComponent(viewerState.p0)}/${encodeURIComponent(viewerState.p1)}`;
  const modeButtons = pair.length === 2 ? `<div class="graph-mode" role="group" aria-label="${t('表示対象', 'Graph view')}">
    <button type="button" data-gmode="-1" class="active" aria-pressed="true">${t('2局合算', 'Combined')}</button>
    <button type="button" data-gmode="0" aria-pressed="false">${t('盤1', 'Board 1')}</button>
    <button type="button" data-gmode="1" aria-pressed="false">${t('盤2', 'Board 2')}</button>
  </div>` : '';

  const ggfButtons = pair.map((g, i) => {
    const label = pair.length === 2
      ? t(`${i + 1}局目のGGFをコピー`, `Copy Game ${i + 1} GGF`)
      : t('GGF形式でコピー', 'Copy GGF');
    return `<button type="button" class="copy-ggf" data-event="${escapeHTML(event.id)}" data-game="${escapeHTML(g.id)}">${label}</button>`;
  }).join('');

  return `<div class="game-viewer">
    <p class="games-nav">
      <a href="${listHref}">${t('この対戦の棋譜一覧に戻る', 'Back to matchup games')}</a>
      <a href="#event/${event.id}/matchups">${t('大会結果に戻る', 'Back to results')}</a>
    </p>
    <div class="boards ${pair.length === 1 ? 'single' : ''}">${viewerBoardsHTML()}</div>
    <div class="replay game-replay">${viewerControlsHTML()}</div>
    <section class="eval-graph" aria-label="${t('評価値グラフ', 'Evaluation graph')}">
      <div class="graph-header">
        <h2>${t('評価値グラフ', 'Evaluation graph')}</h2>
        ${modeButtons}
        <div class="graph-legend">
          <span class="legend-mint"><i aria-hidden="true"></i>${escapeHTML(viewerState.p0)}</span>
          <span class="legend-blue"><i aria-hidden="true"></i>${escapeHTML(viewerState.p1)}</span>
        </div>
      </div>
      <div class="graph-canvas">${renderEvalGraphSVG()}</div>
      <p class="graph-hint">${t('グラフ上をクリックまたはドラッグすると、その手数の局面へ移動します。', 'Click or drag on the graph to jump to that move.')}</p>
    </section>
    <div class="ggf-actions">${ggfButtons}</div>
  </div>`;
}

// Event delegation for game list, replay controls, graph scrubbing, and GGF copy
gameMain.addEventListener('click', event => {
  const copyBtn = event.target.closest('button.copy-ggf');
  if (copyBtn) {
    const list = window.tournamentGames[copyBtn.dataset.event] || [];
    const g = list.find(item => item.id === copyBtn.dataset.game);
    if (!g) return;
    const orig = copyBtn.dataset.orig || copyBtn.textContent;
    copyBtn.dataset.orig = orig;
    copyText(exportGGF(g)).then(() => {
      copyBtn.textContent = t('コピーしました', 'Copied');
      clearTimeout(copyBtn._tid);
      copyBtn._tid = setTimeout(() => { copyBtn.textContent = orig; }, 1600);
    });
    return;
  }

  const stepBtn = event.target.closest('.game-replay button[data-gstep]');
  if (stepBtn) {
    stopViewerPlayback();
    const maxP = viewerMaxPlaced();
    viewerState.placed = Math.min(maxP, Math.max(0, viewerState.placed + Number(stepBtn.dataset.gstep)));
    updateViewerDOM();
    return;
  }

  const playBtn = event.target.closest('.game-replay button.play-toggle');
  if (playBtn) {
    if (viewerState.timer) {
      stopViewerPlayback();
    } else {
      const maxP = viewerMaxPlaced();
      if (viewerState.placed >= maxP) viewerState.placed = 0;
      viewerState.timer = setInterval(() => {
        const limit = viewerMaxPlaced();
        if (viewerState.placed >= limit) {
          stopViewerPlayback();
        } else {
          viewerState.placed++;
        }
        updateViewerDOM();
      }, 650);
    }
    updateViewerDOM();
    return;
  }

  const modeBtn = event.target.closest('.graph-mode button[data-gmode]');
  if (modeBtn) {
    viewerState.mode = Number(modeBtn.dataset.gmode);
    updateViewerDOM();
  }
});

let graphDragging = false;
function graphPlacedFromPointer(svg, clientX) {
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  const svgX = (clientX - rect.left) * (vb.width / rect.width);
  const px = Number(svg.dataset.px);
  const pw = Number(svg.dataset.pw);
  const limit = Number(svg.dataset.limit);
  const ratio = Math.min(1, Math.max(0, (svgX - px) / pw));
  return Math.min(viewerMaxPlaced(), Math.round(ratio * limit));
}

gameMain.addEventListener('pointerdown', event => {
  const svg = event.target.closest('.eval-svg');
  if (!svg || !event.target.closest('.plot-hit')) return;
  graphDragging = true;
  stopViewerPlayback();
  const p = graphPlacedFromPointer(svg, event.clientX);
  viewerState.placed = p;
  viewerState.hoverPlaced = p;
  updateViewerDOM();
});

gameMain.addEventListener('pointermove', event => {
  const svg = event.target.closest('.eval-svg');
  if (!svg) return;
  const p = graphPlacedFromPointer(svg, event.clientX);
  if (graphDragging) {
    viewerState.placed = p;
  }
  if (viewerState.hoverPlaced !== p || graphDragging) {
    viewerState.hoverPlaced = p;
    updateViewerDOM();
  }
});

window.addEventListener('pointerup', () => {
  graphDragging = false;
});

gameMain.addEventListener('pointerleave', event => {
  if (event.target.closest?.('.eval-svg') && !graphDragging && viewerState.hoverPlaced !== null) {
    viewerState.hoverPlaced = null;
    updateViewerDOM();
  }
}, true);

document.addEventListener('keydown', event => {
  if (!gameMain.querySelector('.game-viewer')) return;
  if (event.target.matches('input, textarea, select')) return;
  const maxP = viewerMaxPlaced();
  if (event.key === 'ArrowLeft') {
    stopViewerPlayback();
    viewerState.placed = Math.max(0, viewerState.placed - 1);
    updateViewerDOM();
  } else if (event.key === 'ArrowRight') {
    stopViewerPlayback();
    viewerState.placed = Math.min(maxP, viewerState.placed + 1);
    updateViewerDOM();
  } else if (event.key === 'Home') {
    stopViewerPlayback();
    viewerState.placed = 0;
    updateViewerDOM();
  } else if (event.key === 'End') {
    stopViewerPlayback();
    viewerState.placed = maxP;
    updateViewerDOM();
  }
});
