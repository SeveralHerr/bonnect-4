// The board fits every screen: phones upright (the main screen) and sideways, a small phone, tablets and
// desktops, also with the web fonts blocked (offline, or Linux CI's wider fallback font). The board is as
// big as the room allows, every column is a comfortable tap target, discs sit in their holes, and nothing
// runs under the players, the message or the buttons. Phone landscape puts the players and buttons in
// columns beside the board.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const PORTRAIT = [[320, 568], [360, 740], [390, 844], [412, 915]];
const LANDSCAPE = [[844, 390], [667, 375]];
const BIG = [[1280, 800], [1920, 1080], [768, 1024]];
// a half-full board with a long name on each side
const MOVES = [3, 3, 2, 4, 4, 2, 5, 1, 0, 6, 6, 6, 3, 5];
let browser, site;

before(async () => { site = await serve(); browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); });
after(async () => { await browser.close(); site.close(); });

async function open(width, height, { noFonts = false, mode = 'duo' } = {}) {
  const mobile = width < 768 || height < 600;
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  if (noFonts) await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.addInitScript(m => localStorage.setItem('bonnect-4-v1', JSON.stringify({ seen: { drop: 1, undo: 1, win: 1 }, prefs: { mode: m, names: ['WWWWWWWWWWWW', 'Maximiliana'], colors: [0, 1] } })), mode);
  await page.goto(site.url);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(m => window.__bonnect.newGame({ first: 0, seed: 4, moves: m }), MOVES);
  await page.waitForTimeout(200);
  return { ctx, page, errors };
}
const rect = (page, sel) => page.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const rects = (page, sel) => page.$$eval(sel, es => es.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }));
const sideLayout = page => page.evaluate(() => matchMedia('(min-aspect-ratio:5/3) and (max-height:540px)').matches);
const apart = (a, b) => a.r <= b.x + 1 || b.r <= a.x + 1 || a.b <= b.y + 1 || b.b <= a.y + 1;
const inside = (a, o, s = 1) => a.x >= o.x - s && a.r <= o.r + s && a.y >= o.y - s && a.b <= o.b + s;

async function check(page, w, h, label) {
  const stage = await rect(page, '#stage'), board = await rect(page, '#board'), hit = await rect(page, '#hit');
  // the board and its feet, and the row above it where you aim, stay on the stage
  const feet = await rects(page, '#board .foot, #slider');
  for (const f of [board, hit, ...feet]) assert.ok(inside(f, stage), `${label}: the board spills off the stage (${JSON.stringify([f, stage])})`);
  // as big as the room allows: it fills the stage's width or its height
  assert.ok(board.w >= stage.w * 0.9 || hit.h + 0.45 * board.h / 6.5 >= stage.h * 0.9 || board.w >= 104 * 7.6 - 2, `${label}: the board is too small (${board.w}x${board.h} in ${stage.w}x${stage.h})`);
  const cols = await rects(page, '#hit .col');
  assert.equal(cols.length, 7);
  // 44 px from a 360 px phone up; the 320 px phone (7 columns in 304 px) and the 375 px-high SE turned sideways keep 40
  for (const c of cols) assert.ok(c.w >= (w < 360 || h < 380 ? 40 : 44), `${label}: a column is too narrow to tap (${c.w}px)`);
  for (let i = 1; i < 7; i++) assert.ok(Math.abs(cols[i].x - cols[i - 1].r) < 1, `${label}: the columns tile the board`);
  // every disc sits inside the board, none overlap
  const discs = await rects(page, '#discs .disc');
  assert.equal(discs.length, MOVES.length);
  for (const d of discs) assert.ok(inside(d, board), `${label}: a disc is off the board`);
  for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) assert.ok(apart(discs[i], discs[j]), `${label}: discs ${i} and ${j} overlap`);
  const footer = await rect(page, 'footer'), msg = await rect(page, '#msg'), top = await rect(page, '#top');
  const pl0 = await rect(page, '#pl0'), pl1 = await rect(page, '#pl1');
  for (const [n, o] of [['player 1', pl0], ['player 2', pl1], ['header boxes', top], ['buttons', footer], ['message', msg]]) for (const f of [board, hit, ...feet]) assert.ok(apart(f, o), `${label}: the board runs under the ${n}`);
  for (const p of [pl0, pl1]) assert.ok(apart(p, top), `${label}: a player runs under the header boxes`);
  for (const id of ['#logoB', '#gameB']) {
    const r = await rect(page, id);
    assert.ok(r.x >= 0 && r.y >= 0 && r.r <= w + 0.5 && r.b <= h + 0.5, `${label}: ${id} is on screen`);
    assert.ok(await page.locator(`${id} small`).evaluate(e => !e.offsetParent || e.scrollWidth <= e.clientWidth + 1), `${label}: ${id} label fits`);
  }
  assert.ok(msg.x >= 0 && msg.r <= w + 0.5 && msg.b <= h + 0.5, `${label}: the message is on screen`);
  assert.ok(await page.locator('#say').evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${label}: the message fits its line`);
  for (const id of ['#undoBtn', '#newBtn', '#optBtn']) {
    const r = await rect(page, id);
    assert.ok(r.x >= 0 && r.y >= 0 && r.r <= w && r.b <= h, `${label}: ${id} is on screen`);
    assert.ok(r.w >= 44 && r.h >= 44, `${label}: ${id} is a comfortable tap target (${r.w}x${r.h})`);
    assert.ok(await page.locator(id).evaluate(e => e.scrollWidth <= e.clientWidth), `${label}: ${id} label fits`);
  }
  const p0 = await rect(page, '#pl0'), p1 = await rect(page, '#pl1');
  for (const p of [p0, p1]) assert.ok(p.x >= 0 && p.y >= 0 && p.r <= w + 0.5 && p.b <= h + 0.5, `${label}: a player is on screen`);
  assert.ok(apart(p0, p1), `${label}: the two players overlap`);
  for (const id of ['#pl0', '#pl1']) assert.ok(await page.locator(`${id} .sc`).evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${label}: ${id} score fits`);
}

test('phones held upright fit the board, with every column at least 44 px wide', async () => {
  for (const [w, h] of PORTRAIT) {
    const { ctx, page, errors } = await open(w, h);
    assert.ok(!(await sideLayout(page)));
    await check(page, w, h, `${w}x${h}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('phones held sideways put the players left and the buttons right', async () => {
  for (const [w, h] of LANDSCAPE) {
    const { ctx, page, errors } = await open(w, h);
    assert.ok(await sideLayout(page));
    const table = await rect(page, '#table'), header = await rect(page, 'header'), footer = await rect(page, 'footer');
    assert.ok(header.r <= table.x + 1 && footer.x >= table.r - 1, 'players and buttons sit beside the board');
    await check(page, w, h, `${w}x${h}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('tablets and desktops fit the board', async () => {
  for (const [w, h] of BIG) {
    const { ctx, page, errors } = await open(w, h);
    await check(page, w, h, `${w}x${h}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('with no web fonts (offline, or a wider fallback font) everything still fits, title included', async () => {
  for (const [w, h] of [[320, 568], [360, 740], [390, 844], [844, 390], [1280, 800]]) for (const mode of ['duo', 'bot']) {
    const { ctx, page, errors } = await open(w, h, { noFonts: true, mode });
    assert.ok(await page.evaluate(() => ![...document.fonts].some(f => f.status === 'loaded')), 'the web fonts are really blocked');
    await check(page, w, h, `${w}x${h} ${mode} no web fonts`);
    // Linux CI's fallback is wider than Windows': a deliberately wide font must still fit the whole game screen
    const wide = await page.addStyleTag({ content: '*{font-family:Verdana,"DejaVu Sans",sans-serif !important;letter-spacing:.06em}' });
    await page.waitForTimeout(100);
    await check(page, w, h, `${w}x${h} ${mode} wide font`);
    await wide.evaluate(e => e.remove());
    await page.keyboard.press('Escape');
    const t = await rect(page, '#title .panel');
    assert.ok(t.y >= 0 && t.b <= h + 0.5, `${w}x${h} ${mode}: the title fits on screen`);
    for (const b of await page.locator('#title button:visible').all()) assert.ok(await b.evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${w}x${h} ${mode}: a title button label fits`);
    // Windows' fallback font is narrower than Linux CI's (Bairs passed here and failed in CI), so a
    // deliberately wide font makes this machine see what Linux sees.
    await page.addStyleTag({ content: '*{font-family:Verdana,"DejaVu Sans",sans-serif !important;letter-spacing:.04em}' });
    for (const b of await page.locator('#title button:visible, footer button').all()) assert.ok(await b.evaluate(e => e.scrollWidth <= e.clientWidth + 1), `${w}x${h} ${mode}: a button label fits a wide font (${await b.textContent()})`);
    const t2 = await rect(page, '#title .panel');
    assert.ok(t2.y >= 0 && t2.b <= h + 0.5, `${w}x${h} ${mode}: the title fits on screen in a wide font`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('the title fits a small phone held either way with no scrolling, in both modes', async () => {
  for (const [w, h] of [[320, 568], [360, 740], [844, 390], [667, 375]]) for (const mode of ['duo', 'bot']) {
    const { ctx, page, errors } = await open(w, h, { mode });
    await page.keyboard.press('Escape');
    const t = await rect(page, '#title .panel');
    assert.ok(t.y >= 0 && t.b <= h + 0.5 && t.x >= 0 && t.r <= w + 0.5, `${w}x${h} ${mode}: the title fits`);
    assert.ok(await page.locator('#title .panel').evaluate(e => e.scrollHeight <= e.clientHeight + 1), `${w}x${h} ${mode}: the title needs no scrolling`);
    for (const id of ['#sw0', '#sw1', '#name0', '#playBtn']) {
      const r = await rect(page, id);
      assert.ok(r.h >= 44 && r.w >= 44, `${w}x${h} ${mode}: ${id} is a comfortable tap target`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('the board follows the screen when it turns', async () => {
  const { ctx, page, errors } = await open(390, 844);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  assert.ok(await sideLayout(page));
  await check(page, 844, 390, 'turned to landscape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await check(page, 390, 844, 'turned back');
  assert.deepEqual(errors, []);
  await ctx.close();
});
