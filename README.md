# Ram Setu (web)

Tap the floating **राम** stones on the gold line before they sink, and build the setu from Rameswaram to Lanka.
**Now in 3D:** a low-poly sea and sky, stones floating in from the horizon, the Setu growing toward golden Lanka (which comes closer as you build), lightning on Day 4 and a moonlit Day 5. Built with [three.js](https://threejs.org) (bundled in `src/vendor`, no CDN). Add `?flat` to the URL for the old 2D look; phones without WebGL get it automatically.

Web version of the [Android app](https://github.com/mukulbbhardwaj/ram-setu-android), built on [monke-template](https://github.com/mukulbbhardwaj/monke-template).

- **Five days of building** (Valmiki's 14 + 20 + 21 + 22 + 23 yojanas): the sky turns from sunset to storm to a starry night, stones get faster, come in pairs from Day 3 and sway from Day 4.
- **170 stones to Lanka.** Lose a stone close to it and the game tells you exactly how close you were.
- **Perfect / Good hits** on the gold line, combos with praise at 10, 25, 50, 100.
- **Home page** with the Katha (story + how to play), 10 achievements and settings (हिन्दी / English, sound effects, music, haptics, reset data).
- First-time tutorial, countdown, pause menu, game over with best and max combo.

**Controls:** tap a lane on a phone; A S D F (or J K L ; or 1 2 3 4) on a keyboard; Esc or P to pause.

```bash
node tools/serve.mjs     # play locally (the "phone" link works on your phone)
node tools/build.mjs     # dist/ram-setu-web.zip, -crazygames.zip, -youtube.zip
```

## Code

| File | What |
| --- | --- |
| `src/game.js` | Gameplay and all screens |
| `src/rs/world.js` | The five days: skies, difficulty, stone tints |
| `src/rs/scene3d.js` | The 3D world (three.js): sea, sky, stones, Setu, Lanka |
| `src/vendor/` | three.js r187 (MIT, see `three-LICENSE.txt`) |
| `src/rs/strings.js` | Every text in Hindi and English |
| `src/rs/ui.js` | Colours, text, panels, buttons, icons |
| `src/main.js`, `engine.js`, `platform.js`, `audio.js`, `fx.js` | From monke-template (don't edit; `engine.js` has one small change: `background: "transparent"` so the 3D canvas shows through) |

The font is [Poppins](https://github.com/itfoundry/Poppins) (Latin + Devanagari, SIL Open Font License, see `assets/fonts/OFL.txt`).
