// 2000 seeded games over both modes, both starters and every pairing of a random player and Bonnie's
// three levels, with random undos. The rules' invariants hold after every step (saves, disc counts,
// columns, the game ends at the first four, real lines, real draws), undo + re-drop lands on the same
// state, and replays are deterministic. Then the strength matches (Hard vs Easy, Medium vs Easy,
// Hard vs Medium) and Hard's think time. Prints the match results and timings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../engine.js';

const B = globalThis.Bonnect;
const GAMES = 2000;
const MATCH_GAMES = 200; // per strength pairing: Hard is the slow player, 200 keeps the run short
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

// Every run of 4+ on the board, as {player, cells}, scanned from scratch (independent of the engine).
function runs(cols) {
  const at = (c, r) => (c >= 0 && c < B.COLS && r >= 0 ? cols[c][r] : undefined), found = [];
  for (let c = 0; c < B.COLS; c++) for (let r = 0; r < cols[c].length; r++) for (const [dc, dr] of DIRS) {
    const p = cols[c][r];
    if (at(c - dc, r - dr) === p) continue; // only from the start of a run
    const cells = [];
    for (let k = 0; at(c + dc * k, r + dr * k) === p; k++) cells.push([c + dc * k, r + dr * k]);
    if (cells.length >= 4) found.push({ player: p, cells });
  }
  return found;
}

function check(st, where) {
  assert.ok(B.validState(st), `${where}: every reachable state passes validState`);
  const discs = st.cols.flat();
  assert.equal(discs.length, st.moves.length, `${where}: one disc per move`);
  assert.ok(st.cols.every(c => c.length <= B.ROWS), `${where}: no column over ${B.ROWS}`);
  for (let c = 0; c < B.COLS; c++) assert.equal(st.cols[c].length, st.moves.filter(m => m === c).length, `${where}: column ${c} matches the moves`);
  const n0 = discs.filter(p => p === 0).length, n1 = discs.length - n0, firstN = st.first ? n1 : n0;
  assert.ok(firstN - (discs.length - firstN) === discs.length % 2, `${where}: the starter has the same or one more disc`);
  assert.equal(st.turn, st.first ^ (st.moves.length % 2), `${where}: turn`);
  const lines = runs(st.cols), pd = B.pending(st);
  if (st.winner === null) {
    assert.equal(lines.length, 0, `${where}: no four on the board while the game goes on`);
    if (st.draw) assert.equal(discs.length, 42, `${where}: draw only on a full board`);
    else assert.equal(pd.type, 'drop');
  } else {
    assert.equal(st.draw, false);
    const last = st.moves[st.moves.length - 1], lastCell = [last, st.cols[last].length - 1];
    assert.equal(st.cols[last][lastCell[1]], st.winner, `${where}: the winner dropped last`);
    const through = lines.filter(l => l.cells.some(([c, r]) => c === lastCell[0] && r === lastCell[1]));
    assert.ok(through.length && through.every(l => l.player === st.winner), `${where}: a real line through the last disc`);
    assert.equal(lines.length, through.length, `${where}: every four on the board goes through the last disc (the game ended at the first one)`);
    const want = new Set(through.flatMap(l => l.cells.map(x => x.join())));
    assert.deepEqual(new Set(st.line.map(x => x.join())), want, `${where}: line = every cell of the 4+ runs`);
    assert.equal(st.line.length, want.size, `${where}: line cells once each`);
    assert.equal(pd.type, 'won');
  }
}

function choose(kind, st, rnd) {
  if (kind === 'random') { const { options } = B.pending(st); return { type: 'drop', col: options[rnd() * options.length | 0] }; }
  return B.botAction({ ...st, level: kind }, rnd);
}

// Hard games are slow, so they come up 1 game in 10; the rest are random / Easy / Medium pairings.
const FAST = [['random', 'random'], ['random', 'easy'], ['easy', 'medium'], ['medium', 'medium'], ['random', 'medium'], ['easy', 'easy']];
const SLOW = [['hard', 'random'], ['medium', 'hard'], ['hard', 'easy']];

function simulate(g) {
  const seed = 5000 + g, mode = g % 2 ? 'bot' : 'duo', first = (g >> 1) % 2, bot = (g >> 2) % 2;
  const kinds = g % 10 === 9 ? SLOW[(g / 10 | 0) % SLOW.length] : FAST[g % FAST.length];
  const opts = { mode, level: B.LEVELS[g % 3], first, bot, seed };
  let st = B.newGame(opts);
  const rnd = B.seeded(seed * 7919 + 1), actions = [];
  check(st, `game ${g} start`);
  for (let step = 0; ; step++) {
    assert.ok(step < 400, `game ${g}: never ends`);
    const pd = B.pending(st);
    if (pd.type !== 'drop') break;
    const where = `game ${g} (${kinds.join(' v ')}, ${mode}) step ${step}`;
    if (B.canUndo(st) && rnd() < 0.08) {
      const before = st;
      st = B.act(st, { type: 'undo' }).state;
      actions.push({ type: 'undo' });
      check(st, `${where} undo`);
      assert.ok(st.moves.length < before.moves.length);
      // re-drop the same columns: back to the very same state
      let redo = st;
      for (const col of before.moves.slice(st.moves.length)) redo = B.act(redo, { type: 'drop', col }).state;
      assert.deepEqual(redo, before, `${where}: undo then re-drop is the same state`);
      if (mode === 'bot') assert.notEqual(st.turn, st.bot, `${where}: bot-mode undo lands on the human's turn`);
      continue;
    }
    const a = choose(kinds[st.turn], st, rnd);
    const prev = st;
    st = B.act(st, a).state;
    actions.push(a);
    check(st, where);
    if (B.canUndo(st) && mode === 'duo') assert.deepEqual(B.act(st, { type: 'undo' }).state, prev, `${where}: undo restores the state before the drop`);
  }
  return { st, opts, actions };
}

test(`sim: ${GAMES} games, every mode and level pairing with random undos, invariants every step`, () => {
  const ends = { won: 0, draw: 0 };
  for (let g = 0; g < GAMES; g++) {
    const { st, opts, actions } = simulate(g);
    ends[st.draw ? 'draw' : 'won']++;
    if (g % 50 === 0) { // determinism: the same seed and actions land on the same state
      let r = B.newGame(opts);
      for (const a of actions) r = B.act(r, a).state;
      assert.deepEqual(r, st, `replay game ${g}`);
      assert.deepEqual(simulate(g).st, st, `rerun game ${g}`);
    }
  }
  console.log(`sim: ${ends.won} won, ${ends.draw} drawn`);
  assert.ok(ends.won > 0 && ends.won + ends.draw === GAMES);
});

// One match: `a` against `b`, alternating who starts. Returns a's score (win 1, draw 0.5) and wins.
function match(a, b, games, hardTimes) {
  let score = 0, wins = 0, draws = 0;
  for (let g = 0; g < games; g++) {
    const first = g % 2, rnd = B.seeded(90000 + g * 31);
    let st = B.newGame({ mode: 'bot', level: 'hard', first, bot: 1, seed: g });
    const kindOf = p => ((p === 0) === (g % 2 === 0) ? a : b); // a plays player 0 on even games, player 1 on odd
    while (B.pending(st).type === 'drop') {
      const kind = kindOf(st.turn), t = performance.now();
      const act = B.botAction({ ...st, level: kind }, rnd);
      if (kind === 'hard') hardTimes.push(performance.now() - t);
      st = B.act(st, act).state;
    }
    const aPlayer = g % 2 === 0 ? 0 : 1;
    if (st.draw) { score += 0.5; draws++; } else if (st.winner === aPlayer) { score += 1; wins++; }
  }
  return { score: score / games, wins: wins / games, draws: draws / games };
}

test(`strength: ${MATCH_GAMES} games per pairing, alternating starts; Hard think time`, () => {
  const hardTimes = [];
  const pct = x => `${(x * 100).toFixed(1)} %`;
  const he = match('hard', 'easy', MATCH_GAMES, hardTimes);
  const me = match('medium', 'easy', MATCH_GAMES, hardTimes);
  const hm = match('hard', 'medium', MATCH_GAMES, hardTimes);
  hardTimes.sort((x, y) => x - y);
  const median = hardTimes[hardTimes.length >> 1], p95 = hardTimes[hardTimes.length * 0.95 | 0];
  console.log(`Hard v Easy: wins ${pct(he.wins)}; Medium v Easy: wins ${pct(me.wins)}; Hard v Medium: score ${pct(hm.score)} (wins ${pct(hm.wins)}, draws ${pct(hm.draws)})`);
  console.log(`Hard think time: ${hardTimes.length} moves, median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${hardTimes[hardTimes.length - 1].toFixed(1)} ms`);
  assert.ok(he.wins >= 0.95, `Hard beats Easy ${pct(he.wins)} (want >= 95 %)`);
  assert.ok(me.wins >= 0.75, `Medium beats Easy ${pct(me.wins)} (want >= 75 %)`);
  assert.ok(hm.score >= 0.6, `Hard scores ${pct(hm.score)} v Medium (want >= 60 %)`);
  assert.ok(median <= 60, `Hard median move ${median.toFixed(1)} ms (want <= 60 ms)`);
});
