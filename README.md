# Match Three

**Status: Finished (v1.1, December 2026).** Playable on desktop and phones, installable, plays offline.

A sea-glass match-three puzzle. Swap neighbouring tiles to line up three or more of a kind. Longer lines and corners make special tiles that clear rows, blast areas or wipe out a whole colour. There are 24 levels, some with ice to break and kelp to cut, 12 treasure dives, and a 90-second Rush.

**Play:** https://zach-shirley.github.io/match-three/

![Match Three: an 8×8 board of hearts, pearls, stars, triangles and diamonds](docs/screenshot.png)

## How to play

- Swap two neighbouring tiles to make a line of 3 or more of the same kind. Drag a tile toward its neighbour, or tap one tile and then the other. A swap that makes no line bounces back.
- Keyboard: arrows move the cursor, Space picks a tile, then an arrow swaps it. H shows a hint. One also appears after 7 idle seconds.
- 4 in a line makes a line tile that clears a row or column. An L or T shape makes a bomb that clears the 3×3 around it. 5 in a line makes a rainbow: swap it with any tile to clear every tile of that kind. Specials caught in a blast go off too.
- **Levels:** reach the target score within the moves. Ice levels also need every ice square broken, by clearing the tile on top of it. From level 13, kelp ties some tiles down: a wrapped tile can't be swapped, but a match through it cuts one strand and the tile stays. Every strand must be cut. Leftover moves are worth 60 points each. Stars are for beating the target by a margin.
- **Splashes** (levels 3 to 24): every 45 tiles cleared fills one, and up to three can be saved. A splash bursts a 3×3 patch anywhere without using a move, even after the last one.
- **Stars** count the moves you have left: 12% of them for two stars, 30% for three.
- **Treasure dives** open after level 2. There's no score to reach: clear the tiles under a chest to sink it to the bottom row, and collect the tiles shown at the top. Chests never match or blow up. Stars are for finishing with moves left.
- Three unbeaten levels are open at a time, so one hard level never stops you.
- Short tips appear once each, when something first matters.
- **Rush:** score as much as you can in 90 seconds.
- Chain reactions multiply the points (up to ×6). If no move is left, the board shuffles. Esc or P pauses.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5571
npm test
npm run build      # base "/"
BASE_PATH=/play/match-three/ npm run build   # or: npx vite build --base=/play/match-three/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies, drawn on a 2D canvas. `src/engine.ts` holds the rules apart from the drawing. It finds runs, turns long runs and crossing runs into specials, sets off specials in a chain, scores, drops tiles, refills and shuffles when stuck. A move is resolved one round at a time (`step()`), so the screen can animate each clear and fall before the next one. New boards are dealt with no ready-made lines and at least one move. The tiles differ by shape as well as colour (heart, pearl, star, triangle, diamond, hexagon), so they can be told apart without colour. All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): an original marimba groove, and match notes that climb as a chain grows. The live site is built and published to GitHub Pages by `.github/workflows/pages.yml` (tests, then a build with base path `/match-three/`). `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (39 tests):
  - chests never match, survive blasts, stay put in a shuffle, sink and come up at the bottom;
  - dives are won by chests and tiles, with stars from moves left, and each one is beaten by the test player;
  - which levels are open, and hints only offer swaps that match;
  - 200 new boards start with no lines and at least one move;
  - a swap that makes no line is refused;
  - three in a row clears, scores and refills;
  - 4, 5 and a corner make a line tile, a rainbow and a bomb;
  - a line tile clears its row;
  - a rainbow swap clears a whole kind;
  - ice and level goals;
  - a greedy one-move-ahead player beats at least 9 of the 12 levels (best of 3 boards each), so the targets are reachable.
- Headless Chromium (Playwright): how-to, menu and level list at 1280×720, 390×844 and 844×390; real mouse drags making matches; a keyboard move; level 1 played to a win with the stars saved; Rush, pause and hint; the service worker registers. No console errors.
- A Haiku play-test agent played the live v1.0 with real drags, taps and keys at desktop and phone sizes, with no console errors. Fixed in v1.1 from its findings:
  - the hint (a small wobble) was nearly invisible; it is now glowing outlines with a swap arrow;
  - the level list showed "❄ Ice" instead of the target on ice levels;
  - star thresholds and how line tiles and bombs go off weren't explained; How to play now covers both.
  - One reported stall on an ice level came from the test script's move finder treating rainbow tiles as a colour; the game was right to refuse those swaps.
- Not tested: real phones and how the music sounds on phone speakers.

## Known limitations

- Fixed levels with random boards, so a level plays differently each time.
- Stars and the Rush best are stored per device (localStorage).

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Match-three is a familiar puzzle genre. This game's own pieces are the sea-glass look, the shape-coded tiles, the level set with ice, the Rush mode and the marimba music.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, art, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system.

## License

All rights reserved; source is public to read.
