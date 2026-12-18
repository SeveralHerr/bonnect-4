// Checks the sound effects embedded in index.html (Kenney CC0, built by scripts/sounds.mjs): the keys,
// that every one decodes in Chromium at a sensible length, and that the game wires each one up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const html = readFileSync('index.html', 'utf8');
const block = html.match(/const SND=\{([\s\S]*?)\r?\n\};/);
const SND = Object.fromEntries([...(block?.[1] ?? '').matchAll(/(\w+):'([A-Za-z0-9+/=]+)'/g)].map(m => [m[1], m[2]]));
const group = k => k.replace(/_\d+$/, ''); // land_2 is a take of land
const GROUPS = [...new Set(Object.keys(SND).map(group))].sort();
const SVOL = Object.fromEntries([...html.match(/const SVOL=\{([^}]*)\}/)[1].matchAll(/(\w+):(\.?\d[\d.]*)/g)].map(m => [m[1], +m[2]]));
const USED = [...new Set([...html.matchAll(/smp\('(\w+)'/g)].map(m => m[1]))].sort();

let browser, site;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); site = await serve(); });
after(async () => { await browser.close(); site.close(); });

test('every sound is embedded, with several takes of the most-heard one, a disc landing', () => {
  assert.deepEqual(GROUPS, ['bonk', 'chip', 'draw', 'land', 'release', 'stack', 'start', 'tick', 'tip', 'ui', 'undo', 'win']);
  assert.ok(Object.keys(SND).filter(k => group(k) === 'land').length >= 3, 'land needs 3 takes');
  assert.ok(Object.keys(SND).filter(k => group(k) === 'stack').length >= 3, 'stack needs 3 takes');
});

test('the embedded sounds are the ones scripts/sounds.mjs builds, all from CC0 Kenney packs', () => {
  const src = readFileSync('scripts/sounds.mjs', 'utf8');
  const sources = src.match(/export const SOURCES = \{([\s\S]*?)\};/)[1];
  assert.deepEqual([...sources.matchAll(/(\w+): \[/g)].map(m => m[1]).sort(), Object.keys(SND).sort());
  assert.match(src, /'D:\/sound-mcp\/sounds\/kenney'/, 'only the Kenney (CC0) folder of the library');
  const packs = Object.fromEntries([...src.matchAll(/\b([A-Z0-9]+) = '([^']+)'/g)].map(m => [m[1], m[2]]));
  const used = [...sources.matchAll(/\[(\w+), '[^']+\.ogg'\]/g)];
  assert.equal(used.length, Object.keys(SND).length);
  for (const [, dir] of used) assert.match(packs[dir] ?? '', /^(Audio|2D assets)\//, `${dir} is a Kenney pack folder`);
});

test('every sound the code plays exists and has a volume, and no embedded sound goes unplayed', () => {
  for (const k of USED) {
    assert.ok(GROUPS.includes(k), `smp('${k}') has no sound`);
    assert.ok(SVOL[k] > 0 && SVOL[k] <= 1, `smp('${k}') has no volume`);
  }
  assert.deepEqual(GROUPS.filter(k => !USED.includes(k)), [], 'embedded but never played');
  assert.deepEqual(Object.keys(SVOL).filter(k => !GROUPS.includes(k)), [], 'a volume for a sound that is not there');
});

test('every sound decodes in Chromium and is a short effect (0.03 s to 3.5 s)', async () => {
  const page = await browser.newPage();
  const res = await page.evaluate(async snd => {
    const C = new OfflineAudioContext(1, 44100, 44100), out = {};
    for (const [k, b64] of Object.entries(snd)) {
      try { out[k] = (await C.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer)).duration; }
      catch (e) { out[k] = String(e); }
    }
    return out;
  }, SND);
  await page.close();
  for (const [k, d] of Object.entries(res)) assert.ok(typeof d === 'number' && d > 0.03 && d < 3.5, `${k}: ${d}`);
  assert.equal(Object.keys(res).length, Object.keys(SND).length);
  for (const k of ['land', 'stack', 'tick', 'bonk', 'ui']) for (const [kk, d] of Object.entries(res)) if (group(kk) === k) assert.ok(d < 1, `${kk} is a short knock (${d})`);
});

test('every game event the screen animates has a sound effect, and no synth stands in', () => {
  const sfx = html.match(/const sfx=\{([\s\S]*?)\n\};/)[1];
  for (const k of ['land', 'tick', 'release', 'bonk', 'undo', 'win', 'draw', 'tip', 'ui', 'start', 'chip'])
    assert.match(sfx, new RegExp(`\\b${k}\\(`), `sfx.${k} is missing`);
  assert.doesNotMatch(sfx, /\b(tone|noise)\(/, 'sound effects are samples; the synth is for the music');
  for (const m of html.matchAll(/sfx\.(\w+)\(/g)) assert.match(sfx, new RegExp(`\\b${m[1]}\\(`), `sfx.${m[1]} is not defined`);
});

test('in game, all sounds decode; a drop clacks, a disc on a disc clacks higher, a full column bonks, undo whooshes', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('bonnect-4-v1', JSON.stringify({ seen: { drop: 1, undo: 1, win: 1 } }));
    window.__snd = { decoded: 0, played: [] };
    const names = new WeakMap(); // decoded effects, not the music's noise buffer
    let n = 0;
    const dec = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (b, ok, bad) {
      const i = n++;
      return dec.call(this, b, d => { window.__snd.decoded++; names.set(d, i); ok?.(d); }, bad);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { if (names.has(this.buffer)) window.__snd.played.push([names.get(this.buffer), this.playbackRate.value]); return start.apply(this, a); };
  });
  await page.goto(site.url);
  await page.click('#playBtn');
  await page.waitForFunction(n => window.__snd.decoded === n, Object.keys(SND).length, { timeout: 15000 });
  const keys = Object.keys(SND).map(group); // decode order = SND order
  const playedSince = async n => (await page.evaluate(() => window.__snd.played)).slice(n).map(([i, r]) => [keys[i], r]);
  const idle = () => page.waitForFunction(() => !window.__bonnect.busy, null, { timeout: 10000 });
  await idle();
  let n = (await page.evaluate(() => window.__snd.played)).length;
  await page.click('#hit .col[data-c="3"]');
  await idle();
  let p = await playedSince(n);
  assert.ok(p.some(([k]) => k === 'land'), `a landing clack (${JSON.stringify(p)})`);
  assert.ok(!p.some(([k]) => k === 'stack'), 'nothing under the first disc');
  n += p.length;
  await page.click('#hit .col[data-c="3"]');
  await idle();
  p = await playedSince(n);
  assert.ok(p.some(([k]) => k === 'stack'), 'a disc landing on a disc');
  for (let k = 0; k < 4; k++) { await page.click('#hit .col[data-c="3"]'); await idle(); }
  n = (await page.evaluate(() => window.__snd.played)).length;
  await page.click('#hit .col[data-c="3"]');
  await page.waitForTimeout(200);
  assert.ok((await playedSince(n)).some(([k]) => k === 'bonk'), 'a full column bonks');
  n = (await page.evaluate(() => window.__snd.played)).length;
  await page.click('#undoBtn');
  await idle();
  assert.ok((await playedSince(n)).some(([k]) => k === 'undo'), 'undo whooshes');
  n = (await page.evaluate(() => window.__snd.played)).length;
  await page.click('#newBtn');
  await page.click('#yesBtn');
  await idle();
  assert.ok((await playedSince(n)).some(([k]) => k === 'release'), 'the discs rattle out at a new game');
  assert.deepEqual(errors, []);
  await ctx.close();
});
