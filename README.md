# Bonnect 4

[![CI](https://github.com/SeveralHerr/bonnect-4/actions/workflows/ci.yml/badge.svg)](https://github.com/SeveralHerr/bonnect-4/actions/workflows/ci.yml)

The classic drop-the-disc, four-in-a-row game for two: take turns dropping discs into a seven-column board and be the first to line up four. Play it pass-and-play on one phone, or against Bonnie the bot. It has a pixel-art, CRT-style look, a synth soundtrack and real clacky sounds. The whole game is one HTML file, built on the same base as [Bolitaire](https://github.com/SeveralHerr/bolitaire), [Bahjong](https://github.com/SeveralHerr/bahjong), [Blip 7](https://github.com/SeveralHerr/blip-7) and [Bairs](https://github.com/SeveralHerr/bairs).

**[Play Bonnect 4 in your browser](https://severalherr.github.io/bonnect-4/)**

<p>
  <img src="docs/desktop.jpg" width="848" alt="A two-player game of Bonnect 4 a few drops in: coral and gold discs stacked in the middle columns of the seven-by-six board, the two players' names and wins beside its top corners, and the BONNECT 4 and Game box above it">
</p>

## Play

The board is 7 columns wide and 6 rows tall, and starts empty.

- **A turn:** pick any column that isn't full. Your disc falls to the lowest empty space in it.
- **Four in a row** of your colour, across, up and down, or on either diagonal, wins at once.
- **A full board** with no four is a draw.

Tap or click a column to drop. On a phone you can also touch the board and slide across the columns to aim, then let go to drop. Between turns your disc waits above the board on your side, under your name, and the player waiting steps back, so it's clear whose go it is.

### Who you play

- **2 Players:** pass-and-play on one device. Type both names and pick a colour each (six to choose from; you can't both have the same one).
- **vs Bonnie:** a bot to practise against, at three levels. **Easy** plays almost at random, **Medium** takes a win and blocks yours, **Hard** looks several moves ahead.

### House rules

Everything on the board plays by the classic rules. These parts are the house's, and say so in **How to play**:

| | Classic | Bonnect 4 |
| --- | --- | --- |
| **Who starts** | Decide between you | Player 1 starts the first game, then the starter swaps every game |
| **Take-backs** | None | **Undo** takes back the last drop while the game is on (against Bonnie, it takes back her reply and your drop), as far back as you like |
| **Keeping score** | On paper, if at all | A running **match score** for each pair of names, reset in Options |

### How it plays

The board shows only what you'd see on a real one: the discs, whose turn it is, and the four that won. No hints, no highlighted threats, no "best move".

- **First-time tips:** your first drop, first undo and first win each get a short note. **Reset tips** in Options shows them again.
- **How to play** (from the title screen and Options) gives the real rules and the game's other name, Four in a Row.
- **Rematch** starts the next game straight away with the other player going first.
- The box at the top shows the mode and which **Game** of the match you're on (wins and draws both count); each player's wins sit by their name.
- On the title screen, tap a player's disc to change its colour.

**Keyboard:** **1** to **7** or the arrow keys to pick a column, Space or Enter to drop, **U** to undo, **N** for a new game, **O** for Options, **?** for How to play, **Esc** for the menu.

**Options** has volume sliders for the music and the sounds, **How to play**, **Reset tips**, **Reset score** (for the two players in this game) and a **Full screen** button in a browser tab. Names, colours, the mode and Bonnie's level are remembered between visits. Your game is saved as you play and continues when you come back.

To install it as an app, open the link and:

- **Android (Chrome):** tap the menu, then **Install app**.
- **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.

**Options** also has an **Install app** button once your browser allows it. Once installed it opens full screen and works offline. You can also download the game from the latest release and open it in a browser.

## Develop

```sh
npm ci
npm run test:rules               # rules, sim and build tests (no browser)
npx playwright install chromium
npm test                         # everything, including play, layout and app tests in Chromium
npm run build                    # writes dist/
npm run icons                    # regenerates the app icons in icons/
npm run screens                  # retakes docs/desktop.jpg (the Screenshots workflow does this too)
npm run sounds                   # re-embeds the sound effects from the local Kenney library (needs ffmpeg)
```

The rules live in `engine.js` (board, drops, four-in-a-row checks, undo and Bonnie), deterministic for a given seed. `index.html` is the game screen; the build inlines `engine.js` into it.

To make a release, bump `version` in `package.json` and push to `main` (or push a tag such as `v1.0.1`).

## Credits

Bonnect 4 plays like Connect 4 (Hasbro), the classic game also known as Four in a Row; the rules follow Hasbro's. It is not made by or connected with Hasbro. The board and discs are drawn in code for this game. The fonts are [Jersey 10](https://fonts.google.com/specimen/Jersey+10) and [Silkscreen](https://fonts.google.com/specimen/Silkscreen) from Google Fonts, under the [SIL Open Font License](https://openfontlicense.org). All sound effects are by Kenney ([kenney.nl](https://kenney.nl/assets)), from the packs Casino Audio, Interface Sounds, Digital Audio, Music Jingles (Retro) and New Platformer Pack, all released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). They're trimmed, saved as mono MP3 and embedded in `index.html` by `scripts/sounds.mjs`. The music is synthesized in the browser.
