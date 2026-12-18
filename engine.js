// Bonnect 4's rules (classic Connect 4: 7 columns x 6 rows, drop a disc, first to four in a row wins),
// the house undo, and Bonnie the bot (Easy, Medium, Hard). No page code here, so the tests can run it
// in Node. It is a plain script: the page loads it with <script src>, the build inlines it, the tests
// import it.
//
// State is plain JSON (saved to localStorage as-is) and `act` never changes its input.
// Columns are bottom-up: cols[c][0] is the bottom disc of column c. `moves` is the whole game, so a
// state can always be rebuilt from its options + moves (that is how validState checks a save).
(function (root) {
'use strict';

const COLS = 7, ROWS = 6, CELLS = COLS * ROWS;
const LEVELS = ['easy', 'medium', 'hard'];
const MODES = ['duo', 'bot'];
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]]; // across, up, both diagonals
const CENTRE_FIRST = [3, 2, 4, 1, 5, 0, 6];

/* ---------- random numbers ---------- */
// A small seeded random number generator (mulberry32), the same as Bahjong's, Blip 7's and Bairs'.
function seeded(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (list, rnd) => list[rnd() * list.length | 0];

/* ---------- lines ---------- */
// Every cell of every run of 4+ of `p` through (c, r), each cell once, the dropped disc first.
const at = (cols, c, r) => (c >= 0 && c < COLS && r >= 0 ? cols[c][r] : undefined);
function lineThrough(cols, c, r) {
  const p = cols[c][r], line = [[c, r]];
  for (const [dc, dr] of DIRS) {
    const run = [];
    for (const s of [1, -1]) for (let k = 1; at(cols, c + dc * k * s, r + dr * k * s) === p; k++) run.push([c + dc * k * s, r + dr * k * s]);
    if (run.length >= 3) line.push(...run);
  }
  return line.length > 1 ? line : [];
}

/* ---------- a new game ----------
   Test seam: `moves` replays those columns from an empty board (each must be legal). */
function newGame({ mode = 'duo', level = 'medium', first = 0, bot = 1, seed = 1, moves = [] } = {}) {
  if (!MODES.includes(mode)) throw new Error(`Unknown mode ${JSON.stringify(mode)}`);
  if (!LEVELS.includes(level)) throw new Error(`Unknown level ${JSON.stringify(level)}`);
  if (first !== 0 && first !== 1) throw new Error('first must be 0 or 1');
  if (bot !== 0 && bot !== 1) throw new Error('bot must be 0 or 1');
  if (!Array.isArray(moves) || moves.length > CELLS) throw new Error('moves must be a list of columns');
  let st = { v: 1, mode, level, first, bot, seed: seed >>> 0, cols: Array.from({ length: COLS }, () => []), moves: [], turn: first, winner: null, draw: false, line: [] };
  for (const col of moves) st = act(st, { type: 'drop', col }).state;
  return st;
}

/* ---------- the public moves ---------- */
const moverOf = (st, i) => st.first ^ (i & 1);
const over = st => st.winner !== null || st.draw;

function pending(st) {
  if (st.winner !== null) return { type: 'won', player: st.winner, line: st.line.map(x => x.slice()) };
  if (st.draw) return { type: 'draw' };
  const options = [];
  for (let c = 0; c < COLS; c++) if (st.cols[c].length < ROWS) options.push(c);
  return { type: 'drop', player: st.turn, options };
}

// Undo takes back drops while the game is in progress. Bot mode: back to the human's turn, so the
// bot's reply and the human's drop go together (a bot opening move is never taken back alone).
function undoCount(st) {
  if (over(st) || !st.moves.length) return 0;
  if (st.mode !== 'bot') return 1;
  let n = 0;
  while (n < st.moves.length && moverOf(st, st.moves.length - 1 - n) === st.bot) n++;
  return n < st.moves.length ? n + 1 : 0;
}
const canUndo = st => undoCount(st) > 0;

function act(state, action) {
  const type = action && action.type;
  const illegal = why => { throw new Error(`Illegal action ${JSON.stringify(action)}: ${why}`); };
  if (type !== 'drop' && type !== 'undo') illegal('unknown action');
  if (over(state)) illegal('the game is over');
  const st = { ...state, cols: state.cols.map(c => c.slice()), moves: state.moves.slice(), line: [] }, ev = []; // a copy: never change the input
  if (type === 'undo') {
    const n = undoCount(state);
    if (!n) illegal('nothing to undo');
    for (let k = 0; k < n; k++) {
      const col = st.moves.pop(), player = st.cols[col].pop();
      ev.push({ type: 'undo', col, row: st.cols[col].length, player });
    }
    st.turn = moverOf(st, st.moves.length);
    return { state: st, events: ev };
  }
  const col = action.col === 0 ? 0 : action.col; // -0 is column 0 (and saved as 0)
  if (!Number.isInteger(col) || col < 0 || col >= COLS) illegal('no such column');
  if (st.cols[col].length >= ROWS) illegal('that column is full');
  const player = st.turn, row = st.cols[col].length;
  st.cols[col].push(player); st.moves.push(col);
  ev.push({ type: 'drop', col, row, player });
  const line = lineThrough(st.cols, col, row);
  if (line.length) {
    st.winner = player; st.line = line;
    ev.push({ type: 'win', player, line: line.map(x => x.slice()) });
  } else if (st.moves.length === CELLS) {
    st.draw = true;
    ev.push({ type: 'draw' });
  }
  st.turn = player ^ 1; // after a win or draw: the player who would have moved next
  return { state: st, events: ev };
}

/* ---------- Bonnie, the bot ----------
   A flat search board: g[c * ROWS + r] = 0 empty, 1 / 2 = player 0 / 1; h[c] = discs in column c. */
function wins(g, h, c, me) { // would `me` (1|2) dropping in column c make four?
  const r = h[c];
  for (const [dc, dr] of DIRS) {
    let n = 1;
    for (const s of [1, -1]) for (let k = 1; k < 4; k++) {
      const x = c + dc * k * s, y = r + dr * k * s;
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS || g[x * ROWS + y] !== me) break;
      n++;
    }
    if (n >= 4) return true;
  }
  return false;
}
function board(st) {
  const g = new Int8Array(CELLS), h = new Int8Array(COLS);
  st.cols.forEach((col, c) => { h[c] = col.length; col.forEach((p, r) => { g[c * ROWS + r] = p + 1; }); });
  return { g, h };
}
const winningCols = (g, h, me) => CENTRE_FIRST.filter(c => h[c] < ROWS && wins(g, h, c, me));

// Every window of four cells, as flat indexes (69 of them), for the Hard leaf score.
const WINDOWS = [];
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) for (const [dc, dr] of DIRS) {
  const ec = c + dc * 3, er = r + dr * 3;
  if (ec < COLS && er >= 0 && er < ROWS) WINDOWS.push([0, 1, 2, 3].map(k => (c + dc * k) * ROWS + r + dr * k));
}
function score(g, me) { // leaf: open threes and twos, plus the centre column
  const you = 3 - me;
  let s = 0;
  for (const w of WINDOWS) {
    let m = 0, y = 0;
    for (const i of w) { if (g[i] === me) m++; else if (g[i] === you) y++; }
    if (m && !y) s += m === 3 ? 5 : m === 2 ? 2 : 0;
    else if (y && !m) s -= y === 3 ? 5 : y === 2 ? 2 : 0;
  }
  for (let r = 0; r < ROWS; r++) { const v = g[3 * ROWS + r]; if (v === me) s += 3; else if (v === you) s -= 3; }
  return s;
}
const WIN = 100000;
function negamax(g, h, me, depth, alpha, beta, filled) {
  for (const c of CENTRE_FIRST) if (h[c] < ROWS && wins(g, h, c, me)) return WIN + depth; // sooner wins score higher
  if (filled === CELLS) return 0;
  if (depth === 0) return score(g, me);
  let best = -Infinity;
  for (const c of CENTRE_FIRST) {
    if (h[c] >= ROWS) continue;
    g[c * ROWS + h[c]] = me; h[c]++;
    const v = -negamax(g, h, 3 - me, depth - 1, -beta, -alpha, filled + 1);
    h[c]--; g[c * ROWS + h[c]] = 0;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
const HARD_DEPTH = 7;
function hardCol(st, rnd) {
  const { g, h } = board(st), me = st.turn + 1, filled = st.moves.length;
  const now = winningCols(g, h, me);
  if (now.length) return pick(now, rnd);
  let best = -Infinity, ties = [];
  for (const c of CENTRE_FIRST) {
    if (h[c] >= ROWS) continue;
    g[c * ROWS + h[c]] = me; h[c]++;
    // window just below the best so far: a tie comes back exact, a worse move is cut early
    const v = -negamax(g, h, 3 - me, HARD_DEPTH - 1, -Infinity, -(best - 1), filled + 1);
    h[c]--; g[c * ROWS + h[c]] = 0;
    if (v > best) { best = v; ties = [c]; } else if (v === best) ties.push(c);
  }
  // Ties: block the opponent's open four first, so a lost position still looks like a fight. Scores
  // already prefer the longest-surviving move (a later loss scores higher). When every tie loses,
  // play centre-first instead of at random; otherwise the seeded tie-break keeps Bonnie varied.
  const blocks = ties.filter(c => wins(g, h, c, 3 - me));
  if (blocks.length) ties = blocks;
  return best <= -WIN ? ties[0] : pick(ties, rnd);
}
const WEIGHTS = [1, 2, 3, 4, 3, 2, 1];
function mediumCol(st, options, rnd) {
  const { g, h } = board(st), me = st.turn + 1, you = 3 - me;
  const win = winningCols(g, h, me);
  if (win.length) return pick(win, rnd);
  const block = winningCols(g, h, you);
  if (block.length) return pick(block, rnd);
  // never drop under the opponent's winning cell (it would hand them the space above)
  const safe = options.filter(c => {
    if (h[c] + 1 >= ROWS) return true;
    g[c * ROWS + h[c]] = me; h[c]++;
    const bad = wins(g, h, c, you);
    h[c]--; g[c * ROWS + h[c]] = 0;
    return !bad;
  });
  const list = safe.length ? safe : options;
  let total = 0;
  for (const c of list) total += WEIGHTS[c];
  let x = rnd() * total;
  for (const c of list) { x -= WEIGHTS[c]; if (x < 0) return c; }
  return list[list.length - 1];
}
function easyCol(st, options, rnd) {
  const { g, h } = board(st);
  const win = winningCols(g, h, st.turn + 1);
  if (win.length && rnd() < 0.5) return pick(win, rnd);
  return pick(options, rnd);
}
// The drop Bonnie makes for the player to move, at state.level. `rnd` is a seeded() function.
function botAction(st, rnd = Math.random) {
  const pd = pending(st);
  if (pd.type !== 'drop') throw new Error('The game is over');
  const col = st.level === 'hard' ? hardCol(st, rnd) : st.level === 'medium' ? mediumCol(st, pd.options, rnd) : easyCol(st, pd.options, rnd);
  return { type: 'drop', col };
}

/* ---------- saved games ----------
   A save comes back from localStorage, which any page on the shared github.io origin can write:
   the page only resumes a state that passes this check, otherwise it starts a new game. The check
   replays `moves` from a new game with the same options and needs the very same state back. */
function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
}
function validState(st) {
  try {
    if (!st || typeof st !== 'object' || Array.isArray(st) || st.v !== 1) return false;
    if (!Number.isInteger(st.seed) || st.seed < 0 || st.seed > 0xFFFFFFFF) return false;
    if (!Array.isArray(st.moves) || st.moves.length > CELLS || !st.moves.every(c => Number.isInteger(c) && c >= 0 && c < COLS)) return false;
    const fresh = newGame({ mode: st.mode, level: st.level, first: st.first, bot: st.bot, seed: st.seed, moves: st.moves });
    return same(fresh, st);
  } catch { return false; }
}

const api = { COLS, ROWS, LEVELS, seeded, newGame, pending, act, canUndo, botAction, validState };
root.Bonnect = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
