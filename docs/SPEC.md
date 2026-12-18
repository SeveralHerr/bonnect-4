# Bonnect 4: spec and contract

Bonnect 4 is a two-player drop-the-disc, four-in-a-row game (plays like Connect 4) in one HTML file, on
the same base and look as Bolitaire (`../Bolitaire`), Bahjong (`../bahjong`), Blip 7 (`../blip-7`) and
Bairs (`../bairs`): pixel/CRT look, `Jersey 10` + `Silkscreen` fonts, chunky buttons with a drop edge,
animated background, synth soundtrack, Kenney CC0 sounds, PWA (install, offline), saved game, Options
with music/sound volume, full screen and Install app. The owner plays it **with their kids on a phone**:
phone portrait is the primary screen.

## Owner decisions (binding, 2026-12-18 interview)

- Game: classic Connect 4 (7 columns x 6 rows, drop discs, first to four in a row wins). Name
  **Bonnect 4**. Repo `SeveralHerr/bonnect-4` (public, existed empty), branch `main`.
- Players: **pass-and-play** (two people on one phone) **plus a bot mode** with Easy / Medium / Hard,
  so a kid can practise alone.
- Kid extras: **Undo last drop** (house rule, labelled in How to play) and **player names + colours**
  (remembered, with a running score between players across games).
- Sounds: new SFX from the local `sound` MCP, **CC0 only** (public repo, sounds embedded). **Music
  style stays the same** as the siblings (Bahjong/Bairs synth soundtrack, its own key is fine).
- Tests: sibling setup: `node --test` engine + sim, Playwright play / layout / options / sounds / app in
  Chromium, independent rules reviewer with a fuzzer. Not TDD-first. Gate: `npm test`.
- Ship: full sibling setup (CI, GitHub Pages, release, screenshots workflow, PWA, CSP build), pushed
  to `main` (push granted in-session by the owner). Budget: 3 h total, 45 min polish.
- Reuse (standing owner rule): copy sibling blocks literally, then adapt. Never re-invent.
- Real-game fidelity, calm like the siblings: show only what is on a real board. **No hints, no threat
  highlights, no "best move", no win odds.** Showing the winning four after a win is fine (you see it on
  a real board).

## Orchestrator judgement decisions

- Template: Bairs HEAD (newest sibling: split release workflow, sw font caching, `tests/serve.mjs`,
  one-shot `screens.mjs`) for infra; Bahjong/Blip 7 for anything Bairs lacks.
- Rules source: Hasbro's Connect 4 instructions (two players, alternate turns, drop one disc into any
  non-full column, it falls to the lowest empty space, four of your colour in a row horizontally,
  vertically or diagonally wins, a full board with no four is a draw). Short and well known; the rules
  reviewer checks the engine against them.
- Our own look: discs and board drawn in code (CSS/SVG), board frame in the sibling purple/teal
  palette, not Hasbro's blue. Default colours Coral (red) and Gold (yellow); six colours to pick from,
  two players can't share one.
- Who goes first: Hasbro says "decide who goes first". House: the starter alternates each game of a
  match (game 1 = player 1). Labelled.
- Undo (house): takes back the last drop while the game is still in progress. In bot mode one undo
  takes back the bot's reply and your drop (back to your turn). No undo after a win/draw. Unlimited
  (back to an empty board).
- Bot ("Bonnie"): Easy = random column, takes an immediate win half the time; Medium = takes a win,
  blocks an immediate loss, avoids dropping under an opponent's winning cell, else centre-weighted
  random; Hard = negamax with alpha-beta to depth 7, centre-first ordering, seeded tie-break. Bot moves
  only through `botAction`, with a short UI "thinking" pause (~450 ms) so a kid can follow.
- Match score (wins per player per name pair) lives in the page (separate localStorage key), not the
  engine. Reset in Options.
- Names: typed by the player, max 12 chars, rendered with `textContent` only. Defaults "Player 1",
  "Player 2", bot is "Bonnie".
- Validation Loop: one `index.html`, so the 3 polish rounds run in one lane, in sequence.

## Rules (the engine must implement exactly this)

1. Board: 7 columns x 6 rows, empty. Two players, 0 and 1. `first` moves first.
2. On your turn, choose a column that is not full; your disc falls to the lowest empty row of it.
3. After a drop, if that disc is part of a line of 4 or more of your discs (horizontal, vertical, or
   either diagonal), you win and the game ends.
4. Otherwise, if all 42 spaces are filled, the game is a draw.
5. Otherwise the other player's turn.
6. House: undo (see above).

## Engine contract (`engine.js`, UMD: `root.Bonnect = {...}`, also `module.exports`)

Pure, deterministic from a seed, no DOM. State is plain JSON (saved to localStorage as-is).

```js
Bonnect.COLS = 7; Bonnect.ROWS = 6;
Bonnect.LEVELS          // ['easy','medium','hard']
Bonnect.seeded(seed)    // PRNG () => [0,1), mulberry32, same as the siblings'
Bonnect.newGame({mode='duo'|'bot', level='medium', first=0, bot=1, seed=1, moves?}) -> state
                        // moves = test seam: replay these columns from an empty board
                        // bot = which player the bot is (bot mode only)
Bonnect.pending(state)  // {type:'drop', player, options:[non-full cols]}
                        // | {type:'won', player, line:[[col,row],...]}   (every cell in a 4+ run
                        //                                                  through the last disc)
                        // | {type:'draw'}
Bonnect.act(state, action) -> {state, events}
                        // action: {type:'drop', col} | {type:'undo'}
                        // never mutates input; throws on illegal (full col, bad col, act after end,
                        // undo with nothing to undo, a human drop on the bot's turn is NOT checked:
                        // the page decides who acts)
Bonnect.canUndo(state)  // boolean (in progress and something to take back; bot mode: a human move)
Bonnect.botAction(state, rnd) -> {type:'drop', col}   // for the player to move, at state.level
Bonnect.validState(save) -> boolean    // page resumes a save only if this passes
```

State: `{v:1, mode, level, first, bot, seed, cols:[[p,...] x7] (bottom-up, length <= 6),
moves:[col...], turn, winner:null|0|1, draw:false, line:[]}`.
Row 0 is the bottom. `turn` = player to move (equals `first` xor moves.length%2).

Events (UI animates in order, each self-describing):
`drop{col, row, player}`, `win{player, line}`, `draw{}`, `undo{col, row, player}` (one per disc taken
back, newest first).

Sim gate (`tests/sim.test.mjs`): 2000 games over every mode/level pairing plus random players and
random undos: every step `validState`, disc count = moves.length, player counts differ by <= 1 and
match `first`, no column over 6, game ends at the first four (no line exists before the winning move),
a win has a real 4+ line through the last disc, draw only with 42 discs and no line, undo then
re-drop gives the same state, determinism (same seed + actions = same state). Strength: Hard beats
Easy >= 95 %, Medium beats Easy >= 75 %, Hard scores >= 60 % vs Medium (draw = half). Hard move
<= 60 ms median in Node (phone headroom).

## As built (engine lane, ceeac22)

- `line` lists the dropped disc first, then every cell of each 4+ run through it, each once.
- After a win/draw `turn` stays `first ^ moves.length%2`. `bot` and `level` are stored in duo mode too.
- Bot-mode undo takes back the human's last drop plus the bot replies after it; Bonnie's opening drop
  is never taken back alone (`canUndo` false until the human has dropped).
- validState replays `moves` with the same options and needs an exact match (24 tampered saves tested).
- Hard: negamax alpha-beta depth 7, flat Int8Array board, window-of-four heuristic; median 5.9 ms,
  max ~60 ms in Node. Strength (200 games/pairing): Hard vs Easy 100 %, Medium vs Easy 97.5 %, Hard vs
  Medium 99.3 %. Hard is near-unbeatable for kids; Easy and Medium are the kid levels.

Follow-up d3044e6: Hard prefers a blocking column on ties, centre-first when every move loses;
`act` stores column -0 as 0.

## As built (UI lane, 8f115a5 + f6c3962)

- Save key `bonnect-4-v1` = `{S, G, prefs, seen}` (`G` = this game's names + colours); match score in
  `bonnect-4-score`, keyed per mode + name pair. Test hook `window.__bonnect`.
- Sounds: Kenney Casino Audio, New Platformer Pack, Interface Sounds, Music Jingles (Retro), Digital
  Audio (all CC0), re-embedded by `npm run sounds`. Music: sibling synth style in E minor.
- Columns are 40 px (not 44) on 320 px portrait and 667x375 landscape; 44+ at 360 px and up.

## Teaching and feel (Impress the User)

- First-time tips (short, one at a time): first drop, first undo, first win.
- How to play (title + Options): the real rules, the classic name ("Connect 4", also "Four in a Row"),
  house parts labelled (undo, alternating starter, match score).
- Title: mode (2 Players / vs Bonnie + level), names and colour pickers (remembered), Play / Resume.
- Juice on the discs: hover/drag ghost disc above the column (phone: touch-and-slide across columns,
  release to drop), drop with gravity + bounce + squash, landing clack, column-full shake + bonk,
  winning four pulse + rise, confetti in the winner's colour, discs fall out the bottom at a new game
  (the board-release feel), undo lifts the disc back up out of the top.
- Turn cue: the player's name in gold with a pulsing disc marker in their colour (no seat panels).
- QoL: resume saved game, remembered mode/level/names/colours, match score, keyboard (1-7 or arrows
  + Space/Enter, U undo, N new game, Esc menu), big tap targets (whole column is the target),
  haptics on drop where supported, rematch button that swaps the starter.

## Files and owners (fan-out lanes, disjoint)

- Engine lane: `engine.js`, `tests/engine.test.mjs`, `tests/sim.test.mjs`.
- UI lane: `index.html`, `scripts/sounds.mjs`, `tests/play.test.mjs`, `tests/layout.test.mjs`,
  `tests/options.test.mjs`, `tests/sounds.test.mjs`.
- Meta lane: `package.json`, `package-lock.json`, `sw.js`, `manifest.webmanifest`, `.gitignore`,
  `scripts/build.mjs|icons.mjs|screens.mjs`, `.github/workflows/*`, `icons/*`, `README.md`,
  `tests/app.test.mjs`, `tests/build.test.mjs`, `tests/serve.mjs`.
- Orchestrator: `docs/SPEC.md`, `CLAUDE.md`, commits of content-only lanes.
