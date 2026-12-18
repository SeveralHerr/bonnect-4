// Serves dist/ under /bonnect-4/ like GitHub Pages and checks the installable app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let browser, server, base;

before(async () => {
  execFileSync('node', ['scripts/build.mjs']);
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!path.startsWith('/bonnect-4/')) { res.writeHead(404).end(); return; }
    let file = normalize(join('dist', path.slice('/bonnect-4/'.length) || 'index.html'));
    if (!(file === 'dist' || file.startsWith('dist' + sep))) { res.writeHead(403).end(); return; }
    let body;
    try { body = await readFile(file); }
    catch { res.writeHead(404, { 'content-type': 'text/html' }).end('<!DOCTYPE html><title>404</title>Not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  });
  await new Promise(r => server.listen(0, 'localhost', r));
  base = `http://localhost:${server.address().port}/bonnect-4/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => { await browser.close(); server.close(); });

test('Chrome sees the game as an installable app', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Test contexts are incognito, which Chrome never installs from; anything else is a real problem.
  assert.deepEqual(installabilityErrors.filter(e => e.errorId !== 'in-incognito'), []);
  const { url } = await cdp.send('Page.getAppManifest');
  assert.ok(url.endsWith('/bonnect-4/manifest.webmanifest'));
  await ctx.close();
});

test('the game loads offline once it has been opened', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload();
  assert.equal(await page.title(), 'Bonnect 4');
  await page.waitForFunction(() => !!window.__bonnect);
  await page.evaluate(() => window.__bonnect.newGame({ mode: 'duo', seed: 7 }));
  const s = await page.evaluate(() => window.__bonnect.state());
  assert.equal(s.cols.length, 7, 'seven columns');
  assert.ok(s.cols.every(c => c.length === 0), 'an empty board');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a 404 elsewhere on the site never replaces the offline game', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const miss = await page.goto(base + 'no-such-page');
  assert.equal(miss.status(), 404);
  // The 404 was the last page fetched online; offline, the game must still come back.
  await ctx.setOffline(true);
  await page.goto(base);
  assert.equal(await page.title(), 'Bonnect 4');
  await page.waitForFunction(() => !!window.__bonnect);
  await ctx.close();
});

test('a whole game runs under the Content Security Policy with no violations', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready); // the worker registers under worker-src
  await page.waitForFunction(() => !!window.__bonnect);
  await page.click('#playBtn'); // starts the audio engine
  await page.evaluate(() => window.__bonnect.newGame({ mode: 'duo', first: 0, seed: 3 }));
  // Player 1 stacks four in column 0 while player 2 drops beside it, with an undo on the way,
  // waiting for each animation.
  const actions = [0, 1, 0, 1, 'undo', 1, 0, 1, 0].map(c => c === 'undo' ? { type: 'undo' } : { type: 'drop', col: c });
  for (const a of actions) {
    await page.waitForFunction(() => !window.__bonnect.busy);
    await page.evaluate(a => window.__bonnect.act(a), a);
  }
  await page.waitForFunction(() => !window.__bonnect.busy);
  assert.equal(await page.evaluate(() => window.Bonnect.pending(window.__bonnect.state()).type), 'won');
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(await page.evaluate(() => window.__csp), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the Content Security Policy blocks injected inline handlers', async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForFunction(() => !!window.__bonnect);
  const blocked = await page.evaluate(() => new Promise(resolve => {
    document.addEventListener('securitypolicyviolation', e => { if (e.violatedDirective.startsWith('script-src')) resolve(true); });
    const d = document.createElement('div');
    d.innerHTML = '<img src="data:," onerror="window.__pwned = 1">';
    document.body.append(d);
    setTimeout(() => resolve(false), 2000);
  }));
  assert.equal(await page.evaluate(() => window.__pwned), undefined, 'the injected handler did not run');
  assert.ok(blocked, 'the browser reported the blocked handler');
  await ctx.close();
});

test('security: the service worker caches only ok font files, never an error or an opaque copy', async () => {
  const ctx = await browser.newContext();
  await ctx.route(/fonts\.gstatic\.com/, r => {
    const ok = r.request().url().endsWith('/good.woff2');
    r.fulfill({ status: ok ? 200 : 404, headers: { 'access-control-allow-origin': '*', 'content-type': ok ? 'font/woff2' : 'text/html' }, body: ok ? 'font' : 'nope' });
  });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => {
    // the page's CSP allows font loads from gstatic (not fetch), so load them as a font face would
    for (const f of ['good', 'bad']) await new FontFace('T' + f, `url(https://fonts.gstatic.com/s/x/${f}.woff2)`).load().catch(() => {});
    await new Promise(r => setTimeout(r, 300));
    const out = {};
    for (const f of ['good', 'bad']) out[f] = !!(await caches.match(`https://fonts.gstatic.com/s/x/${f}.woff2`));
    return out;
  });
  assert.deepEqual(cached, { good: true, bad: false });
  await ctx.close();
});
