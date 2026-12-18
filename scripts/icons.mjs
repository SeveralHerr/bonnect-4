// Renders the app icons in icons/ from HTML, in the Bolitaire/Bahjong/Blip 7/Bairs family look:
// one tilted cream card with a corner "B", soft circles and scan lines. On the card, a corner of a
// drop board: coral discs climbing a diagonal four in a row over stacks of gold ones.
// Run: node scripts/icons.mjs
import { chromium } from 'playwright';

// Cells of a 4x4 board corner, bottom row last: w = coral in the winning four, c = coral,
// g = gold, . = empty hole.
const BOARD = ['...w', '..wg', '.wgg', 'wggc'];

const html = (size, card) => {
  const w = size * card / 100;
  const cells = BOARD.join('').split('').map(k => `<i class="${k === '.' ? 'e' : k === 'w' ? 'k w' : k === 'c' ? 'k' : 'y'}"></i>`).join('');
  return `<!DOCTYPE html><html><head>
<link href="https://fonts.googleapis.com/css2?family=Silkscreen&display=swap" rel="stylesheet">
<style>
html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden}
body{display:grid;place-items:center;
  background:
    radial-gradient(circle at 28% 30%,#e0457b 0 22%,transparent 23%),
    radial-gradient(circle at 75% 78%,#2bb5a8 0 26%,transparent 27%),
    conic-gradient(from 40deg at 50% 50%,#6a2a6e,#1d1838,#1f4f63,#151129,#6a2a6e);}
body::after{content:"";position:fixed;inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,0,.12) 0 ${size/128}px,transparent ${size/128}px ${size/64}px)}
.c{width:${w}px;aspect-ratio:5/7;background:#f4ecd9;border:${size/64}px solid #cdbf9f;border-radius:${size/24}px;
  box-shadow:0 ${size/40}px 0 rgba(0,0,0,.45);transform:rotate(-8deg);position:relative;color:#e0457b;
  font-family:Silkscreen,monospace}
.r{position:absolute;left:9%;top:5%;font-size:${w*0.28}px;line-height:1}
.b{position:absolute;left:50%;bottom:8%;transform:translateX(-50%);width:86%;aspect-ratio:1;box-sizing:border-box;
  display:grid;grid-template-columns:repeat(4,1fr);gap:${w*0.025}px;padding:${w*0.035}px;
  background:#4a2d6e;border-radius:${w*0.07}px;box-shadow:inset 0 ${-w*0.025}px 0 #2e1b47}
.b i{border-radius:50%;background:#2a1a40;box-shadow:inset 0 ${w*0.02}px 0 rgba(0,0,0,.45)}
.b .k{background:radial-gradient(circle at 38% 32%,#ff8a7a 0 18%,#f0524f 22%);box-shadow:inset 0 ${-w*0.025}px 0 #a8302f}
.b .y{background:radial-gradient(circle at 38% 32%,#ffe08a 0 18%,#f5b82e 22%);box-shadow:inset 0 ${-w*0.025}px 0 #b27d12}
.b .w{outline:${w*0.022}px solid #fff4d6;outline-offset:${w*0.006}px}
</style></head><body><div class="c"><span class="r">B</span><div class="b">${cells}</div></div></body></html>`;
};

const out = [
  ['icons/icon-192.png', 192, 50],
  ['icons/icon-512.png', 512, 50],
  ['icons/icon-maskable-512.png', 512, 40], // fits the maskable safe zone
  ['icons/apple-touch-icon.png', 180, 50],
];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
for (const [path, size, card] of out) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent(html(size, card), { waitUntil: 'networkidle' });
  await p.screenshot({ path });
  await p.close();
  console.log(path);
}
await browser.close();
