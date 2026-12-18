// Takes the README screenshot, docs/desktop.jpg (the Screenshots workflow runs it and pushes the
// result to the screenshots branch): a two-player (pass-and-play) game a few drops in on a desktop,
// on a player's turn, with no tip covering the board. Needs Playwright's Chromium.
//   npm run screens
// Drives the game through its test hooks: window.__bonnect.newGame({mode, first, seed}), .state(),
// .act(action) and .busy (true while a disc falls).
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const URL = pathToFileURL(resolve('index.html')).href;
// Seven drops (columns 0-6) from an empty board: a middle stack and a diagonal starting, no four yet,
// player 2 to move.
const SHOT = { file: 'desktop.jpg', width: 1280, height: 800, seed: 4, moves: [3, 3, 4, 2, 2, 4, 5] };
// Every first-time tip, marked as seen so none covers the board.
const TIPS = ['drop', 'undo', 'win'];
const KEY = 'bonnect-4-v1';

await mkdir('docs', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ctx = await browser.newContext({ viewport: { width: SHOT.width, height: SHOT.height }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.addInitScript(({ tips, key }) => {
  if (!sessionStorage.seeded) {
    const seen = Object.fromEntries(tips.map(k => [k, 1]));
    localStorage.setItem(key, JSON.stringify({ S: null, prefs: { mv: 80, sv: 80, mode: 'duo' }, seen }));
    sessionStorage.seeded = 1;
  }
}, { tips: TIPS, key: KEY });
await page.goto(URL);
await page.evaluate(() => document.fonts.ready);
await page.waitForFunction(() => !!window.__bonnect);
await page.evaluate(({ seed }) => window.__bonnect.newGame({ mode: 'duo', first: 0, seed }), SHOT);

for (const col of SHOT.moves) {
  await page.waitForFunction(() => !window.__bonnect.busy);
  await page.evaluate(col => window.__bonnect.act({ type: 'drop', col }), col);
  await page.waitForTimeout(120);
}
await page.waitForFunction(() => !window.__bonnect.busy);
const p = await page.evaluate(() => window.Bonnect.pending(window.__bonnect.state()));
if (p.type !== 'drop') throw new Error(`the shot must be mid-game, got ${p.type}`);
await page.waitForTimeout(1300); // let the last bounce and the turn cue settle
await page.screenshot({ path: `docs/${SHOT.file}`, type: 'jpeg', quality: 86 });
console.log(`docs/${SHOT.file}`);
await browser.close();
