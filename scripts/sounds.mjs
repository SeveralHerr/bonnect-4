// Re-encodes the sound effects from Kenney's CC0 packs and writes them into the SND block of index.html:
// silence trimmed off both ends, a 4 ms fade-out, mono 64 kbps MP3, no tags. The game sounds come from
// several packs, so all but the Casino Audio chips are peak-normalised to -1 dBFS (SVOL then sets each
// level); the Casino chips already match each other and keep their own level.
// A name ending in _1, _2... is one take of a sound the game picks at random (smp('land')).
// CC0 only: the repo is public, so purchased audio never goes in here.
//   KENNEY=D:/sound-mcp/sounds/kenney FFMPEG=path/to/ffmpeg node scripts/sounds.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = process.env.KENNEY ?? 'D:/sound-mcp/sounds/kenney';
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const CASINO = 'Audio/Casino Audio/Audio', UI = 'Audio/Interface Sounds/Audio', DIGI = 'Audio/Digital Audio/Audio';
const JINGLE = 'Audio/Music Jingles/Audio (Retro)', PLAT = '2D assets/New Platformer Pack/Sounds';
// name -> [pack folder, file]: what each sound is for is in the comment index.html keeps above SND.
export const SOURCES = {
  land_1: [CASINO, 'chip-lay-1.ogg'], land_2: [CASINO, 'chip-lay-2.ogg'], land_3: [CASINO, 'chip-lay-3.ogg'],
  stack_1: [CASINO, 'chips-collide-1.ogg'], stack_2: [CASINO, 'chips-collide-2.ogg'], stack_3: [CASINO, 'chips-collide-3.ogg'],
  tick: [CASINO, 'chips-stack-2.ogg'],
  release_1: [CASINO, 'chips-handle-1.ogg'], release_2: [CASINO, 'chips-handle-3.ogg'],
  chip: [CASINO, 'chips-stack-1.ogg'],
  bonk: [PLAT, 'sfx_bump.ogg'], undo: [UI, 'maximize_004.ogg'],
  win: [JINGLE, 'jingles-retro_16.ogg'], draw: [JINGLE, 'jingles-retro_05.ogg'],
  ui: [UI, 'select_002.ogg'], tip: [UI, 'question_002.ogg'], start: [DIGI, 'powerUp5.ogg'],
};
const TRIM = 'silenceremove=start_periods=1:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_threshold=-60dB,afade=t=in:d=0.004,areverse';

// Gain that brings the trimmed sound's peak to -1 dBFS (ffmpeg volumedetect prints the peak on stderr).
function normalise(file) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-i', file, '-af', `${TRIM},volumedetect`, '-ac', '1', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr);
  if (!m) throw new Error(`volumedetect failed for ${file}`);
  return `,volume=${(-1 - m[1]).toFixed(1)}dB,alimiter=limit=0.95:level=false`;
}
const encode = (dir, file) => {
  const path = join(ROOT, dir, file), af = TRIM + (dir === CASINO ? '' : normalise(path));
  return execFileSync(FFMPEG, ['-v', 'error', '-i', path, '-af', af, '-ac', '1', '-ar', '44100', '-b:a', '64k',
    '-map_metadata', '-1', '-id3v2_version', '0', '-write_id3v1', '0', '-write_xing', '0', '-f', 'mp3', 'pipe:1'], { maxBuffer: 1 << 24 });
};

const lines = Object.entries(SOURCES).map(([k, [dir, f]]) => `  ${k}:'${encode(dir, f).toString('base64')}',`);
const html = readFileSync('index.html', 'utf8');
const re = /const SND=\{\r?\n[\s\S]*?\};/;
if (!re.test(html)) throw new Error('index.html has no SND block');
const eol = html.includes('\r\n') ? '\r\n' : '\n'; // keep the checkout's line endings
writeFileSync('index.html', html.replace(re, () => `const SND={${eol}${lines.join(eol)}${eol}};`));
for (const l of lines) console.log(l.slice(0, 12).trim(), Math.round(l.length * 0.75 / 1024 * 10) / 10, 'KB');
