// The rules, without a browser: gravity, four in a row in all four directions, lines of five and
// crossing lines, the draw, illegal moves, the house undo (two players and vs Bonnie), no mutation,
// saves, and Bonnie's levels (Easy, Medium, Hard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../engine.js';

const B = globalThis.Bonnect;

// Applies actions in order; returns the last state and every event.
function play(state, ...actions) {
  const events = [];
  for (const a of actions) { const r = B.act(state, a); state = r.state; events.push(...r.events); }
  return { state, events };
}
const drop = col => ({ type: 'drop', col }), UNDO = { type: 'undo' };
const game = (moves, opts = {}) => B.newGame({ ...opts, moves });
const cells = line => line.map(x => x.join()).sort();
// A full board with no four (found by a seeded search, kept literally).
const DRAW = [2, 3, 4, 2, 0, 1, 5, 0, 2, 0, 0, 1, 6, 4, 1, 2, 3, 0, 5, 6, 6, 1, 0, 6, 3, 1, 6, 4, 1, 6, 3, 4, 4, 4, 2, 3, 3, 2, 5, 5, 5, 5];

test('a new game is an empty 7 x 6 board, the starter to move', () => {
  const st = B.newGame();
  assert.equal(B.COLS, 7); assert.equal(B.ROWS, 6);
  assert.deepEqual(B.LEVELS, ['easy', 'medium', 'hard']);
  assert.deepEqual(st, { v: 1, mode: 'duo', level: 'medium', first: 0, bot: 1, seed: 1, cols: [[], [], [], [], [], [], []], moves: [], turn: 0, winner: null, draw: false, line: [] });
  assert.deepEqual(B.pending(st), { type: 'drop', player: 0, options: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(B.newGame({ first: 1 }).turn, 1);
  assert.equal(B.newGame({ mode: 'bot', level: 'hard', bot: 0, seed: 7 }).level, 'hard');
  assert.deepEqual(JSON.parse(JSON.stringify(st)), st, 'plain JSON');
});

test('options are validated', () => {
  assert.throws(() => B.newGame({ mode: 'solo' }), /mode/);
  assert.throws(() => B.newGame({ level: 'toString' }), /level/);
  assert.throws(() => B.newGame({ first: 2 }), /first/);
  assert.throws(() => B.newGame({ bot: '1' }), /bot/);
  assert.throws(() => B.newGame({ moves: 'abc' }), /moves/);
  assert.throws(() => B.newGame({ moves: [0, 0, 0, 0, 0, 0, 0] }), /full/);
});

test('discs fall to the lowest empty row and players alternate', () => {
  const { state, events } = play(B.newGame(), drop(3), drop(3), drop(4));
  assert.deepEqual(state.cols[3], [0, 1]);
  assert.deepEqual(state.cols[4], [0]);
  assert.deepEqual(state.moves, [3, 3, 4]);
  assert.equal(state.turn, 1);
  assert.deepEqual(events, [
    { type: 'drop', col: 3, row: 0, player: 0 },
    { type: 'drop', col: 3, row: 1, player: 1 },
    { type: 'drop', col: 4, row: 0, player: 0 },
  ]);
  assert.equal(game([], { first: 1 }).turn, 1);
  assert.deepEqual(game([5], { first: 1 }).cols[5], [1]);
});

test('four in a row wins in all four directions', () => {
  const cases = {
    across: { moves: [0, 0, 1, 1, 2, 2, 3], line: [[3, 0], [2, 0], [1, 0], [0, 0]] },
    up: { moves: [0, 1, 0, 1, 0, 1, 0], line: [[0, 3], [0, 2], [0, 1], [0, 0]] },
    'diagonal up-right': { moves: [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3], line: [[3, 3], [2, 2], [1, 1], [0, 0]] },
    'diagonal down-right': { moves: [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3], line: [[3, 3], [4, 2], [5, 1], [6, 0]] },
  };
  for (const [name, { moves, line }] of Object.entries(cases)) {
    const before = game(moves.slice(0, -1));
    assert.equal(B.pending(before).type, 'drop', `${name}: not over before the last drop`);
    const { state, events } = play(before, drop(moves[moves.length - 1]));
    assert.equal(state.winner, 0, name);
    assert.deepEqual(state.line[0], line[0], `${name}: the dropped disc first`);
    assert.deepEqual(cells(state.line), cells(line), name);
    assert.deepEqual(B.pending(state), { type: 'won', player: 0, line: state.line }, name);
    assert.deepEqual(events[1], { type: 'win', player: 0, line: state.line }, name);
  }
  const p1 = game([6, 0, 6, 1, 5, 2, 6, 3]); // player 1 wins too
  assert.equal(p1.winner, 1);
});

test('a line of five returns all five cells, crossing lines return every cell', () => {
  const five = game([0, 0, 1, 1, 3, 3, 4, 6, 2]);
  assert.equal(five.winner, 0);
  assert.deepEqual(cells(five.line), cells([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]));
  const cross = game([2, 3, 6, 3, 3, 3, 4, 2, 3, 3, 5, 5, 0, 6, 1, 5, 1, 6, 5, 1, 4, 5, 0, 1, 0, 2, 4, 6, 6, 6, 5, 2, 1, 0]);
  assert.equal(cross.winner, 1);
  assert.deepEqual(cross.line[0], [0, 3]);
  assert.deepEqual(cells(cross.line), cells([[0, 3], [1, 3], [2, 3], [3, 3], [1, 2], [2, 1], [3, 0]]), 'across and diagonal through the last disc');
  assert.equal(new Set(cells(cross.line)).size, 7, 'each cell once');
});

test('a full board with no four is a draw', () => {
  const before = game(DRAW.slice(0, -1));
  assert.equal(B.pending(before).type, 'drop');
  const { state, events } = play(before, drop(DRAW[41]));
  assert.equal(state.draw, true);
  assert.equal(state.winner, null);
  assert.deepEqual(B.pending(state), { type: 'draw' });
  assert.deepEqual(events[1], { type: 'draw' });
  assert.ok(state.cols.every(c => c.length === 6));
});

test('illegal moves throw: full column, no such column, unknown action, act after the end', () => {
  const full = game([0, 0, 0, 0, 0, 0]);
  assert.deepEqual(B.pending(full).options, [1, 2, 3, 4, 5, 6]);
  assert.throws(() => B.act(full, drop(0)), /full/);
  for (const col of [-1, 7, 1.5, '3', null, undefined]) assert.throws(() => B.act(B.newGame(), drop(col)), /column/, String(col));
  assert.throws(() => B.act(B.newGame(), { type: 'flip' }), /unknown/);
  assert.throws(() => B.act(B.newGame(), null), /unknown/);
  const won = game([0, 0, 1, 1, 2, 2, 3]);
  assert.throws(() => B.act(won, drop(5)), /over/);
  assert.throws(() => B.act(won, UNDO), /over/);
  assert.throws(() => B.act(game(DRAW), drop(0)), /over/);
  assert.throws(() => B.act(B.newGame(), UNDO), /nothing to undo/);
  assert.throws(() => B.botAction(won, B.seeded(1)), /over/);
});

test('undo, two players: takes back the last drop, back to an empty board', () => {
  let st = game([3, 4, 3]);
  assert.equal(B.canUndo(st), true);
  const r = B.act(st, UNDO);
  assert.deepEqual(r.events, [{ type: 'undo', col: 3, row: 1, player: 0 }]);
  assert.deepEqual(r.state, game([3, 4]));
  st = play(r.state, UNDO, UNDO).state;
  assert.deepEqual(st, B.newGame());
  assert.equal(B.canUndo(st), false);
  assert.equal(B.canUndo(game([0, 0, 1, 1, 2, 2, 3])), false, 'no undo after a win');
  assert.equal(B.canUndo(game(DRAW)), false, 'no undo after a draw');
});

test('undo vs Bonnie: the reply and your drop go together, back to your turn', () => {
  const bot = { mode: 'bot', bot: 1, first: 0 };
  const st = game([3, 4, 2, 2], bot);
  const r = B.act(st, UNDO);
  assert.deepEqual(r.events, [{ type: 'undo', col: 2, row: 1, player: 1 }, { type: 'undo', col: 2, row: 0, player: 0 }], 'newest first');
  assert.deepEqual(r.state, game([3, 4], bot));
  assert.equal(r.state.turn, 0);
  // before Bonnie replies, undo takes back just your drop
  assert.deepEqual(B.act(game([3, 4, 2], bot), UNDO).state, game([3, 4], bot));
  // Bonnie starts: her opening drop is never taken back alone
  const bf = { mode: 'bot', bot: 1, first: 1 };
  assert.equal(B.canUndo(game([3], bf)), false);
  assert.throws(() => B.act(game([3], bf), UNDO), /nothing/);
  assert.equal(B.canUndo(game([3, 2], bf)), true);
  assert.deepEqual(B.act(game([3, 2, 4], bf), UNDO).state, game([3], bf));
  // Bonnie as player 0
  assert.deepEqual(B.act(game([3, 2, 4], { mode: 'bot', bot: 0, first: 0 }), UNDO).state, game([3], { mode: 'bot', bot: 0, first: 0 }));
});

test('act never changes its input', () => {
  for (const [st, a] of [[game([3, 3, 4]), drop(5)], [game([3, 3, 4]), UNDO], [game([0, 0, 1, 1, 2, 2]), drop(3)], [game([3, 4, 2, 2], { mode: 'bot' }), UNDO]]) {
    const snap = JSON.stringify(st);
    const r = B.act(st, a);
    assert.equal(JSON.stringify(st), snap);
    assert.notEqual(r.state.cols, st.cols);
    assert.ok(r.state.cols.every((c, i) => c !== st.cols[i]));
  }
  const st = game([3]), snap = JSON.stringify(st);
  B.pending(st).options.push(9); B.botAction({ ...st, level: 'hard' }, B.seeded(1)); B.canUndo(st);
  assert.equal(JSON.stringify(st), snap);
});

test('saves: real states pass, tampered ones do not', () => {
  const real = [B.newGame(), game([3, 3, 4]), game([0, 0, 1, 1, 2, 2, 3]), game(DRAW), game([3, 2], { mode: 'bot', level: 'hard', first: 1, bot: 0, seed: 99 })];
  for (const st of real) assert.ok(B.validState(JSON.parse(JSON.stringify(st))), JSON.stringify(st.moves));
  const base = game([3, 3, 4]);
  const tamper = fn => { const s = JSON.parse(JSON.stringify(base)); fn(s); return s; };
  const bad = {
    null: null, string: 'x', array: [], 'version 2': tamper(s => { s.v = 2; }),
    'disc colour swapped': tamper(s => { s.cols[3][1] = 0; }),
    'disc that was never dropped': tamper(s => { s.cols[6].push(1); }),
    'disc floating': tamper(s => { s.cols[4] = [null, 0]; }),
    'non-integer move': tamper(s => { s.moves[0] = 3.5; }),
    'string move': tamper(s => { s.moves[0] = '3'; }),
    'column 7': tamper(s => { s.moves.push(7); s.cols.push([1]); }),
    'eight columns': tamper(s => { s.cols.push([]); }),
    'column over 6': tamper(s => { s.moves = [0, 0, 0, 0, 0, 0, 0]; s.cols[0] = [0, 1, 0, 1, 0, 1, 0]; }),
    'wrong turn': tamper(s => { s.turn = 0; }),
    'turn 2': tamper(s => { s.turn = 2; }),
    'fake winner': tamper(s => { s.winner = 0; s.line = [[3, 0], [3, 1], [4, 0], [3, 2]]; }),
    'fake draw': tamper(s => { s.draw = true; }),
    'fake line': tamper(s => { s.line = [[0, 0]]; }),
    'extra key': tamper(s => { s.hack = '<img src=x onerror=alert(1)>'; }),
    'missing key': tamper(s => { delete s.line; }),
    'bad mode': tamper(s => { s.mode = 'online'; }),
    'bad level': tamper(s => { s.level = '__proto__'; }),
    'first string': tamper(s => { s.first = '0'; }),
    'bot 2': tamper(s => { s.bot = 2; }),
    'negative seed': tamper(s => { s.seed = -1; }),
    'seed string': tamper(s => { s.seed = '1'; }),
    'cols an object': tamper(s => { s.cols = { 0: [] }; }),
    'too many moves': tamper(s => { s.moves = new Array(43).fill(0); }),
  };
  for (const [name, s] of Object.entries(bad)) assert.equal(B.validState(s), false, name);
  const won = JSON.parse(JSON.stringify(game([0, 0, 1, 1, 2, 2, 3])));
  won.winner = 1;
  assert.equal(B.validState(won), false, 'wrong winner');
  const notWon = JSON.parse(JSON.stringify(game([0, 0, 1, 1, 2, 2, 3])));
  notWon.winner = null; notWon.line = []; notWon.turn = 1;
  assert.equal(B.validState(notWon), false, 'a won game passed off as in progress');
});

test('seeded random numbers are the siblings\' mulberry32', () => {
  const a = B.seeded(42), b = B.seeded(42);
  const xs = Array.from({ length: 5 }, a);
  assert.deepEqual(xs, Array.from({ length: 5 }, b));
  assert.ok(xs.every(x => x >= 0 && x < 1));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, B.seeded(43)));
});

// Player 0 has three across the bottom (0, 1, 2); col 3 wins. Player 1 to move in `threat`.
const WIN_AT_3 = [0, 0, 1, 1, 2, 6]; // player 0 to move, wins at 3
const THREAT = [0, 6, 1, 6, 2];      // player 1 to move, must block 3
const at = (moves, level, opts = {}) => game(moves, { mode: 'bot', level, ...opts });

test('Easy: a random column, takes a win about half the time', () => {
  let took = 0;
  for (let s = 0; s < 400; s++) if (B.botAction(at(WIN_AT_3, 'easy'), B.seeded(s)).col === 3) took++;
  assert.ok(took > 400 * (0.5 + 0.5 / 7) * 0.8 && took < 400 * (0.5 + 0.5 / 7) * 1.2, `took the win ${took}/400`);
  const seen = new Set();
  for (let s = 0; s < 200; s++) seen.add(B.botAction(at([], 'easy'), B.seeded(s)).col);
  assert.equal(seen.size, 7, 'any column');
  assert.deepEqual(B.botAction(at([3], 'easy'), B.seeded(5)), B.botAction(at([3], 'easy'), B.seeded(5)), 'seeded');
});

test('Medium: takes a win, blocks a loss, never drops under your winning cell', () => {
  for (let s = 0; s < 50; s++) {
    assert.equal(B.botAction(at(WIN_AT_3, 'medium'), B.seeded(s)).col, 3, 'takes the win');
    assert.equal(B.botAction(at(THREAT, 'medium'), B.seeded(s)).col, 3, 'blocks');
  }
  // player 0 would win at (3, 1) (row 1 across 0..2); player 1 to move must not fill (3, 0) under it.
  // Bottom: 1 0 1 _ _ _ 1, row 1: 0 0 0 _ _ _ _.
  const under = [1, 0, 0, 2, 1, 6, 2];
  const st = at(under, 'medium');
  assert.equal(st.turn, 1);
  assert.equal(B.pending(st).type, 'drop');
  for (let s = 0; s < 100; s++) assert.notEqual(B.botAction(st, B.seeded(s)).col, 3, `seed ${s} dropped under the winning cell`);
  const centre = Array.from({ length: 700 }, (_, s) => B.botAction(at([], 'medium'), B.seeded(s)).col);
  assert.ok(centre.filter(c => c === 3).length > centre.filter(c => c === 0).length * 2, 'centre-weighted');
});

test('Hard: wins now, blocks, finds a forced win in two, stops yours', () => {
  for (let s = 0; s < 10; s++) {
    assert.equal(B.botAction(at(WIN_AT_3, 'hard'), B.seeded(s)).col, 3, 'takes the win');
    assert.equal(B.botAction(at(THREAT, 'hard'), B.seeded(s)).col, 3, 'blocks');
  }
  // player 0 holds the bottom of columns 2 and 3 with 1 and 4 open: dropping 1 or 4 makes an open
  // three, two winning cells, a forced win
  const forced = [3, 3, 2, 2];
  for (let s = 0; s < 10; s++) {
    const col = B.botAction(at(forced, 'hard'), B.seeded(s)).col;
    assert.ok(col === 1 || col === 4, `forced win: played ${col}`);
    let st = play(at(forced, 'hard'), drop(col)).state;
    for (const reply of B.pending(st).options) {
      const after = play(st, drop(reply)).state;
      if (after.winner !== null) continue;
      const win = play(after, B.botAction(after, B.seeded(s))).state;
      assert.equal(win.winner, 0, `reply ${reply}: Hard finishes the four`);
    }
  }
  // the other way round: player 1 to move must stop the open three (play 1 or 4)
  for (let s = 0; s < 10; s++) {
    const col = B.botAction(at([3, 6, 2], 'hard'), B.seeded(s)).col;
    assert.ok(col === 1 || col === 4, `stops the open three: played ${col}`);
  }
  const ties = new Set(Array.from({ length: 40 }, (_, s) => B.botAction(at(forced, 'hard'), B.seeded(s)).col));
  assert.deepEqual([...ties].sort(), [1, 4], 'seeded tie-break between equal moves');
});

test('Hard in a lost position: blocks the open four, else delays the loss', () => {
  // every move loses at once (blocking at 2 fills the cell under the next four), so block anyway
  const lost = at([0, 4, 3, 0, 5, 6, 5, 2, 6, 1, 0, 1, 6, 3, 1, 0, 4, 6, 6, 1, 4, 6], 'hard');
  for (let s = 0; s < 20; s++) assert.equal(B.botAction(lost, B.seeded(s)).col, 2, `seed ${s}`);
  // a loss is forced, but 4 loses at once while 0 and 6 hold on longer
  const slow = at([4, 0, 3, 6, 6, 2, 3, 4, 3, 3, 3, 3, 1, 2, 1, 1, 2, 1, 2, 5, 2, 2, 0, 4, 5, 5, 1, 1, 5, 5, 5], 'hard');
  for (let s = 0; s < 20; s++) assert.notEqual(B.botAction(slow, B.seeded(s)).col, 4, `seed ${s}`);
});

test('column -0 is column 0', () => {
  const r = B.act(B.newGame(), drop(-0));
  assert.ok(Object.is(r.state.moves[0], 0) && Object.is(r.events[0].col, 0));
  assert.deepEqual(r, B.act(B.newGame(), drop(0)));
});
