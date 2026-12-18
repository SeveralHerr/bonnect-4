// Plays the game in a browser with real clicks: a pass-and-play win with the winning four shown and the
// match score kept, a rematch that swaps the starter, a draw, Bonnie taking her turn, undo in both
// modes, a full column, aiming by sliding along the top, the keyboard, resuming after a reload, the
// remembered title choices, and saves or names tampered with by another page on the shared origin.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

let URL, site, browser; // served over http: see serve.mjs
const KEY = 'bonnect-4-v1';
const SEEN = { drop: 1, undo: 1, win: 1 };
// A whole game with no four in a row: the 42nd disc fills the board (a draw).
const DRAW = [2, 4, 5, 1, 6, 2, 4, 4, 5, 0, 5, 3, 2, 2, 4, 5, 4, 6, 5, 1, 2, 0, 2, 5, 4, 0, 3, 3, 3, 6, 6, 6, 1, 6, 0, 0, 0, 3, 1, 3, 1, 1];

before(async () => { site = await serve(); URL = site.url; browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); });
after(async () => { await browser.close(); site.close(); });

async function open({ width = 1280, height = 800, mobile = false, saved } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // no first-time tips, so the tests don't wait on them; seeded only while no save exists, so a reload
  // keeps what the test saved
  await page.addInitScript(([k, v]) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); },
    [KEY, JSON.stringify(saved || { seen: SEEN })]);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__bonnect);
  return { ctx, page, errors };
}
const state = page => page.evaluate(() => window.__bonnect.state());
const idle = page => page.waitForFunction(() => !window.__bonnect.busy, null, { timeout: 10000 });
const text = (page, sel) => page.locator(sel).textContent();
const col = c => `#hit .col[data-c="${c}"]`;
async function drop(page, c) { await idle(page); await page.click(col(c)); await idle(page); }
const discs = page => page.locator('#discs .disc').count();

test('Play starts a pass-and-play board: two players, an empty 7x6 board, nothing a real player would not see', async () => {
  const { ctx, page, errors } = await open();
  assert.ok(await page.locator('#title').isVisible());
  assert.ok(await page.locator('#contBtn').isHidden(), 'nothing to resume yet');
  assert.ok(await page.locator('#app').evaluate(e => e.classList.contains('fresh')), 'no empty players behind the first title');
  assert.match(await page.locator('#modeSeg [data-mode="duo"]').getAttribute('class'), /\bon\b/, '2 Players is the default');
  await page.click('#playBtn');
  assert.ok(await page.locator('#title').isHidden());
  const s = await state(page);
  assert.equal(s.mode, 'duo');
  assert.equal(s.first, 0);
  assert.equal(s.moves.length, 0);
  assert.equal(await page.locator('#face path').nth(1).getAttribute('d').then(d => (d.match(/a/g) || []).length), 84, '42 round holes');
  assert.equal(await page.locator('#hit .col').count(), 7);
  assert.equal(await text(page, '#pl0 .nm'), 'Player 1');
  assert.equal(await text(page, '#pl1 .nm'), 'Player 2');
  assert.ok(await page.locator('#pl0').evaluate(e => e.classList.contains('on')), 'player 1 has the turn cue');
  assert.ok(await page.locator('#undoBtn').isDisabled(), 'nothing to undo yet');
  assert.equal(await page.locator('.box, .seat, .panel:visible').count(), 0, 'no seat panels on the table');
  assert.doesNotMatch(await page.locator('#app').innerText(), /%|hint|odds|best move|threat/i);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('real clicks: four up a column wins, the four glow, the score counts and Rematch swaps the starter', async () => {
  const { ctx, page, errors } = await open({ saved: { seen: SEEN, prefs: { names: ['Ana', 'Ben'], colors: [2, 4] } } });
  await page.click('#playBtn');
  assert.equal(await text(page, '#gameN'), 'Game 1');
  assert.equal(await text(page, '#modeT'), '2 Players');
  for (const c of [0, 1, 0, 1, 0, 1]) await drop(page, c);
  assert.equal(await discs(page), 6);
  assert.ok(await page.locator('#pl0').evaluate(e => e.classList.contains('on')));
  assert.match(await text(page, '#say'), /Ana/);
  await drop(page, 0);
  const s = await state(page);
  assert.equal(s.winner, 0);
  assert.equal(await page.locator('#rings .ring').count(), 4, 'the winning four are ringed');
  assert.equal(await page.locator('#discs .disc.win').count(), 4);
  assert.ok(await page.locator('#discs .disc.win').first().evaluate(e => e.getAnimations().some(a => !a.animationName)), 'the winning four hop');
  assert.match(await text(page, '#say'), /Ana wins!/);
  assert.equal(await text(page, '#pl0 .sc b'), '1');
  assert.equal(await text(page, '#pl0 .sc'), '1 win');
  assert.match(await text(page, '#newBtn'), /Rematch/);
  assert.ok(await page.locator('#undoBtn').isDisabled(), 'no undo after a win');
  // a click on the finished board does nothing
  await page.click(col(3));
  assert.equal((await state(page)).moves.length, 7);
  await page.click('#newBtn');
  await idle(page);
  const r = await state(page);
  assert.equal(r.moves.length, 0);
  assert.equal(r.first, 1, 'the rematch starts with Ben');
  assert.equal(await discs(page), 0, 'the discs fell out of the board');
  assert.ok(await page.locator('#pl1').evaluate(e => e.classList.contains('on')));
  assert.equal(await text(page, '#pl0 .sc b'), '1', 'the score is kept across games');
  assert.equal(await text(page, '#gameN'), 'Game 2', 'the header box counts the games of the match');
  assert.equal(await page.locator('#askOv').isHidden(), true, 'no "are you sure" after a finished game');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the 42nd disc fills the board: a draw, no winner, nobody scores', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#playBtn');
  await page.evaluate(m => window.__bonnect.newGame({ mode: 'duo', first: 0, moves: m }), DRAW.slice(0, 41));
  assert.equal(await discs(page), 41);
  await drop(page, DRAW[41]);
  const s = await state(page);
  assert.equal(s.draw, true);
  assert.equal(s.winner, null);
  assert.match(await text(page, '#say'), /draw/i);
  assert.equal(await text(page, '#pl0 .sc b'), '0');
  assert.equal(await text(page, '#pl1 .sc b'), '0');
  assert.match(await text(page, '#newBtn'), /Rematch/);
  await page.click('#newBtn');
  await idle(page);
  assert.equal(await text(page, '#gameN'), 'Game 2', 'a draw still counts as a game of the match');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('vs Bonnie: she answers each drop after a short think, and one undo takes back her move and yours', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#modeSeg [data-mode="bot"]');
  assert.ok(await page.locator('#name1').isHidden(), 'Bonnie needs no name box');
  await page.click('#levelSeg [data-level="easy"]');
  await page.click('#playBtn');
  assert.equal(await text(page, '#pl1 .nm'), 'Bonnie');
  await page.click(col(3));
  // while she thinks the board takes no drops
  await page.waitForFunction(() => /Bonnie is thinking/.test(document.getElementById('say').textContent));
  await page.click(col(2), { force: true });
  await page.waitForFunction(() => window.__bonnect.state().moves.length === 2 && !window.__bonnect.busy, null, { timeout: 5000 });
  let s = await state(page);
  assert.equal(s.mode, 'bot');
  assert.equal(s.level, 'easy');
  assert.equal(s.turn, 0, 'back to you');
  assert.equal(s.moves[0], 3, 'the click during her think was ignored');
  assert.ok(await page.locator('#undoBtn').isEnabled());
  await page.click('#undoBtn');
  await idle(page);
  s = await state(page);
  assert.equal(s.moves.length, 0, 'both discs are taken back');
  assert.equal(await discs(page), 0);
  assert.ok(await page.locator('#undoBtn').isDisabled());
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Bonnie starts the rematch after you win the first game', async () => {
  const { ctx, page, errors } = await open({ saved: { seen: SEEN, prefs: { mode: 'bot', level: 'easy' } } });
  await page.click('#playBtn');
  // win quickly through the test seam: three of yours down column 0 against Bonnie's column 6
  await page.evaluate(() => window.__bonnect.newGame({ mode: 'bot', level: 'easy', first: 0, moves: [0, 6, 0, 6, 0, 6] }));
  await drop(page, 0);
  assert.equal((await state(page)).winner, 0);
  await page.click('#newBtn');
  await page.waitForFunction(() => window.__bonnect.state().moves.length === 1 && !window.__bonnect.busy, null, { timeout: 5000 });
  const s = await state(page);
  assert.equal(s.first, 1);
  assert.equal(s.turn, 0);
  assert.ok(await page.locator('#undoBtn').isDisabled(), "her opening move can't be taken back alone");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('pass-and-play undo takes back one disc at a time, lifting it out of the board', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#playBtn');
  await drop(page, 3);
  await drop(page, 3);
  assert.equal(await discs(page), 2);
  await page.click('#undoBtn');
  await idle(page);
  let s = await state(page);
  assert.deepEqual(s.moves, [3]);
  assert.equal(s.turn, 1, "player 2's turn again");
  assert.equal(await discs(page), 1);
  await page.keyboard.press('u');
  await idle(page);
  s = await state(page);
  assert.deepEqual(s.moves, []);
  assert.equal(await discs(page), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a full column shakes and says so, and takes no disc', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#playBtn');
  for (let k = 0; k < 6; k++) await drop(page, 5);
  await page.click(col(5));
  await page.waitForTimeout(100);
  assert.equal((await state(page)).moves.length, 6);
  assert.match(await text(page, '#say'), /full/i);
  await drop(page, 4);
  assert.equal((await state(page)).moves.length, 7, 'another column still works');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('slide along the top to aim, let go to drop: the disc follows the pointer', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#playBtn');
  const box = c => page.locator(col(c)).boundingBox();
  const a = await box(1), b = await box(5);
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  assert.ok(await page.locator('#ghost.on').count(), 'the aimed disc shows');
  await page.mouse.move(b.x + b.width / 2, b.y + 20, { steps: 8 });
  await page.waitForTimeout(250);
  const g = await page.locator('#ghost').boundingBox();
  assert.ok(Math.abs(g.x + g.width / 2 - (b.x + b.width / 2)) < b.width / 2, 'the disc is over column 6');
  await page.mouse.up();
  await idle(page);
  assert.deepEqual((await state(page)).moves, [5]);
  // slide off the side of the board and let go: no drop
  const c = await box(2);
  await page.mouse.move(c.x + c.width / 2, c.y + 20);
  await page.mouse.down();
  await page.mouse.move(2, c.y + 20, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.deepEqual((await state(page)).moves, [5], 'sliding off cancels');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the keyboard: 1-7 drop, arrows aim and Space drops, N asks before throwing a game away', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#playBtn');
  await page.keyboard.press('4');
  await idle(page);
  await page.keyboard.press('ArrowRight'); // aims on from the last column played
  await page.keyboard.press('Space');
  await idle(page);
  assert.deepEqual((await state(page)).moves, [3, 4]);
  await page.keyboard.press('n');
  assert.ok(await page.locator('#askOv').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#askOv').isHidden());
  assert.equal((await state(page)).moves.length, 2);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#title').isVisible(), 'Esc opens the menu');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#title').isHidden(), 'and Esc goes back to the game');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a game in progress is resumed after a reload, with its names, colours and score', async () => {
  const { ctx, page, errors } = await open({ saved: { seen: SEEN, prefs: { names: ['Mia', 'Dad'], colors: [3, 5] } } });
  await page.click('#playBtn');
  for (const c of [2, 3, 2]) await drop(page, c);
  await page.reload();
  await page.waitForFunction(() => !!window.__bonnect);
  assert.ok(await page.locator('#contBtn').isVisible(), 'Resume is offered');
  assert.equal(await text(page, '#contBtn'), 'Resume');
  await page.click('#contBtn');
  const s = await state(page);
  assert.deepEqual(s.moves, [2, 3, 2]);
  assert.equal(await discs(page), 3);
  assert.equal(await text(page, '#pl0 .nm'), 'Mia');
  assert.deepEqual((await page.evaluate(() => window.__bonnect.game())).colors, [3, 5]);
  assert.ok(await page.locator('#pl1').evaluate(e => e.classList.contains('on')));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the title remembers mode, level, names and colours', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#modeSeg [data-mode="bot"]');
  await page.click('#levelSeg [data-level="hard"]');
  await page.fill('#name0', 'Zoe');
  await page.click('#sw0');
  await page.reload();
  await page.waitForFunction(() => !!window.__bonnect);
  const p = await page.evaluate(() => window.__bonnect.prefs);
  assert.equal(p.mode, 'bot');
  assert.equal(p.level, 'hard');
  assert.equal(p.names[0], 'Zoe');
  assert.deepEqual(p.colors, [2, 1], 'Coral moved on past Gold (player 2) to Blue');
  assert.equal(await page.locator('#name0').inputValue(), 'Zoe');
  assert.match(await page.locator('#levelSeg [data-level="hard"]').getAttribute('class'), /\bon\b/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('two players can never share a colour', async () => {
  const { ctx, page, errors } = await open();
  const got = new Set();
  for (let k = 0; k < 12; k++) {
    await page.click(k % 3 ? '#sw0' : '#sw1');
    const c = (await page.evaluate(() => window.__bonnect.prefs)).colors;
    assert.notEqual(c[0], c[1], `step ${k}: ${c}`);
    got.add(c[0]);
  }
  assert.ok(got.size >= 5, 'player 1 can reach every free colour');
  await page.click('#playBtn');
  const [a, b] = await page.$$eval('#pl0 .mk, #pl1 .mk', es => es.map(e => getComputedStyle(e).getPropertyValue('--dc')));
  assert.notEqual(a, b);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('names are shown as plain text, never as markup', async () => {
  const evil = '<img src=x onerror=window.__pwned=1>';
  const { ctx, page, errors } = await open();
  await page.fill('#name0', evil);
  assert.equal((await page.locator('#name0').inputValue()).length, 12, 'twelve characters at most');
  await page.click('#playBtn');
  assert.equal(await text(page, '#pl0 .nm'), evil.slice(0, 12));
  assert.deepEqual(errors, []);
  await ctx.close();
  // the full payload in a save another page wrote: cut to 12 characters, shown as text
  const S = { v: 1, mode: 'duo', level: 'medium', first: 0, bot: 1, seed: 1, cols: [[], [], [], [], [], [], []], moves: [], turn: 0, winner: null, draw: false, line: [] };
  const o = await open({ saved: { S, G: { names: [evil, '<b>x</b>'], colors: [0, 1] }, prefs: { names: [evil, evil] }, seen: {} } });
  await o.page.click('#contBtn');
  await drop(o.page, 3);
  await o.page.waitForTimeout(800); // the first-drop tip names nobody, but let it show
  assert.equal(await o.page.locator('#app img, #say img, #banner img, #tip img').count(), 0);
  assert.equal(await text(o.page, '#pl0 .nm'), evil.slice(0, 12));
  assert.equal(await text(o.page, '#pl1 .nm'), '<b>x</b>');
  assert.match(await text(o.page, '#say'), /<b>x<\/b>/);
  assert.equal(await o.page.evaluate(() => window.__pwned), undefined);
  assert.equal((await o.page.evaluate(() => window.__bonnect.prefs)).names[0], evil.slice(0, 12));
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
});

test('a tampered save is never resumed: impossible boards, bad names, colours or prefs start fresh', async () => {
  const good = { v: 1, mode: 'duo', level: 'medium', first: 0, bot: 1, seed: 1, cols: [[0], [], [], [], [], [], []], moves: [0], turn: 1, winner: null, draw: false, line: [] };
  const G = { names: ['A', 'B'], colors: [0, 1] };
  const bad = [
    { S: { ...good, cols: [[0, 0], [], [], [], [], [], []] }, G }, // two discs, one move
    { S: { ...good, winner: 0 }, G }, // a winner with no four
    { S: { ...good, turn: 0 }, G },
    { S: { ...good, moves: [9] }, G },
    { S: good, G: { names: ['A', 'B'], colors: [1, 1] } }, // a shared colour
    { S: good, G: { names: ['', 'B'], colors: [0, 1] } },
    { S: good, G: '<script>' },
    { S: 'nope', G },
  ];
  for (const d of bad) {
    const { ctx, page, errors } = await open({ saved: { ...d, seen: SEEN, prefs: { mv: 'x', sv: 1e9, mode: '<b>', level: 'god', names: 7, colors: [9, 9] } } });
    assert.ok(await page.locator('#contBtn').isHidden(), `not resumed: ${JSON.stringify(d).slice(0, 90)}`);
    assert.deepEqual(await page.evaluate(() => window.__bonnect.prefs), { mv: 80, sv: 80, mode: 'duo', level: 'medium', names: ['', ''], colors: [0, 1] });
    await page.click('#playBtn');
    assert.equal((await state(page)).moves.length, 0);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('How to play names the classic game and labels the house rules', async () => {
  const { ctx, page, errors } = await open();
  await page.click('#helpBtn');
  const t = await text(page, '#helpBody');
  assert.match(t, /Connect 4/);
  assert.match(t, /Four in a Row/);
  assert.match(t, /7 columns wide and 6 rows high/);
  assert.match(t, /draw/);
  assert.ok(await page.locator('#helpBody .house').count() >= 3, 'undo, the alternating starter and the score are labelled house rules');
  assert.equal(await page.locator('#gal figure').count(), 3, 'across, up and slanted');
  await page.click('#helpDone');
  assert.ok(await page.locator('#helpOv').isHidden());
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the colour discs on the title wiggle until the first tap, and carry a cycle badge', async () => {
  const { ctx, page, errors } = await open();
  assert.equal(await page.locator('#sw0 .cyc, #sw1 .cyc').count(), 2);
  assert.ok(await page.locator('#sw0').evaluate(e => e.classList.contains('wig')));
  await page.click('#sw0');
  assert.ok(!(await page.locator('#sw1').evaluate(e => e.classList.contains('wig'))), 'one tap shows the trick for both');
  await page.reload();
  await page.waitForFunction(() => !!window.__bonnect);
  assert.ok(!(await page.locator('#sw0').evaluate(e => e.classList.contains('wig'))), 'remembered');
  assert.ok(await page.locator('#stage').evaluate(e => getComputedStyle(e).opacity === '0'), 'no empty board peeks out under the first title');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('on a phone the disc in hand rests above its player\'s corner, and the waiting player steps back', async () => {
  const { ctx, page, errors } = await open({ width: 390, height: 844, mobile: true });
  await page.click('#playBtn');
  await idle(page);
  const ghostCol = () => page.evaluate(() => { const g = document.querySelector('#ghost'), cs = [...document.querySelectorAll('#hit .col')].map(e => e.getBoundingClientRect()); const d = g.firstElementChild.getBoundingClientRect(), x = d.x + d.width / 2; return g.classList.contains('on') ? cs.findIndex(r => x >= r.left && x < r.right) : -1; });
  assert.equal(await ghostCol(), 0, 'player 1\'s disc waits on the left, under their name');
  assert.equal(await page.locator('#hit .col.hl').count(), 0, 'a resting disc lights up no column (never a hint)');
  assert.ok(await page.locator('#pl1').evaluate(e => e.classList.contains('wait')));
  await page.locator(col(3)).tap();
  await idle(page);
  await page.waitForTimeout(150);
  assert.equal(await ghostCol(), 6, 'then player 2\'s on the right');
  assert.ok(await page.locator('#pl1 .nm').evaluate(e => e.classList.contains('bump')), 'the name hops when the turn passes');
  assert.ok(await page.locator('#pl0').evaluate(e => e.classList.contains('wait')));
  assert.deepEqual(errors, []);
  await ctx.close();
});

async function openWithScore(raw) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(([k, v, sc]) => { localStorage.setItem(k, v); localStorage.setItem('bonnect-4-score', sc); }, [KEY, JSON.stringify({ seen: SEEN }), raw]);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__bonnect);
  return { ctx, page, errors };
}

test('security: a "__proto__" score key never becomes the score map\'s prototype', async () => {
  // written before the page loads (a reload would save over it on the way out)
  const { ctx, page, errors } = await openWithScore('{"__proto__":[5,7],"constructor":[1,1]}');
  assert.match(await page.evaluate(() => window.__bonnect.scoreProto()), /^(null|object)$/);
  await page.click('#playBtn');
  assert.equal(await text(page, '#pl0 .sc b'), '0');
  assert.equal(await text(page, '#pl1 .sc b'), '0');
  assert.deepEqual(Object.keys(await page.evaluate(() => window.__bonnect.score)), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('security: names lose bidi-override and zero-width characters and are cut at 12 characters, never mid-emoji', async () => {
  const name = 'Ab\u202Ecd\u200Bef\u2066ghijk\u{1F600}xyz'; // 11 visible letters, then an emoji as the 12th
  const S = { v: 1, mode: 'duo', level: 'medium', first: 0, bot: 1, seed: 1, cols: [[], [], [], [], [], [], []], moves: [], turn: 0, winner: null, draw: false, line: [] };
  const { ctx, page, errors } = await open({ saved: { S, G: { names: [name, 'Dad'], colors: [0, 1] }, prefs: { names: [name, ''] }, seen: SEEN } });
  await page.click('#contBtn');
  const shown = await text(page, '#pl0 .nm');
  assert.equal(shown, 'Abcdefghijk\u{1F600}');
  assert.doesNotMatch(shown, /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/);
  assert.equal((await page.evaluate(() => window.__bonnect.prefs)).names[0], 'Abcdefghijk\u{1F600}');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('security: the score keeps at most 60 pairs and drops the one played longest ago', async () => {
  const old = {};
  for (let i = 0; i < 60; i++) old[JSON.stringify(['duo', 'Old' + i, 'Kid'])] = [1, 0];
  const { ctx, page, errors } = await openWithScore(JSON.stringify(old));
  assert.equal(Object.keys(await page.evaluate(() => window.__bonnect.score)).length, 60, 'all 60 loaded');
  await page.evaluate(() => window.__bonnect.newGame({ mode: 'duo', first: 0, moves: [0, 1, 0, 1, 0, 1] }));
  await drop(page, 0);
  const sc = await page.evaluate(() => JSON.parse(localStorage.getItem('bonnect-4-score')));
  const keys = Object.keys(sc);
  assert.equal(keys.length, 60);
  assert.ok(keys.includes(JSON.stringify(['duo', 'Player 1', 'Player 2'])), 'the newest pair is kept');
  assert.ok(!keys.includes(JSON.stringify(['duo', 'Old0', 'Kid'])), 'the oldest pair is dropped');
  assert.ok(keys.includes(JSON.stringify(['duo', 'Old59', 'Kid'])));
  assert.deepEqual(errors, []);
  await ctx.close();
});
