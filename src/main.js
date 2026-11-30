// Runs the whole game flow: loading -> menu -> play -> game over -> (ad) -> play again.
// It also owns the mute button, pausing, saves and every platform call.
// You normally never edit this file: a new game only changes config.js and game.js.
// Games that want their own menu / game-over / pause screens define drawMenu,
// drawGameOver or drawPaused in game.js (see the README); the flow and ads stay here.

import config from "./config.js";
import game from "./game.js";
import platform from "./platform.js";
import audio from "./audio.js";
import { createEngine } from "./engine.js";
import { createFx } from "./fx.js";

const canvas = document.getElementById("game");
document.title = config.title;
const engine = createEngine(canvas, config);
const { g, W, H, input } = engine;
const fx = createFx();
const UI = config.ui;

const KEY_BEST = `${config.id}:best`;
const KEY_MUTED = `${config.id}:muted`;

let state = "loading"; // loading | menu | play | paused | gameover | ad
let stateTime = 0; // seconds since the state changed
let score = 0;
let best = 0;
let runTime = 0;
let runs = 0;
let revivedThisRun = false;
let lastAdAt = performance.now();
let gameplayActive = false;
let newBest = false;
let firstFrameSent = false;
let resolveFirstFrame;
const firstFrame = new Promise((r) => (resolveFirstFrame = r));

// ---- the helpers every game gets ----------------------------------------
const images = {};
const api = {
  W,
  H,
  config,
  input,
  platform,
  get score() {
    return score;
  },
  set score(v) {
    score = v;
  },
  get best() {
    return best;
  },
  get time() {
    return runTime; // seconds since this run started
  },
  addScore(n = 1) {
    score += n;
  },
  gameOver,
  get state() {
    return state; // menu | play | paused | gameover | ad | loading
  },

  // flow, for games with their own screens
  startRun: () => startRun(),
  playAgain: () => playAgain(),
  revive: () => revive(),
  toMenu: () => toMenu(),
  pause: () => {
    if (state === "play") setState("paused");
  },
  resume: () => {
    if (state === "paused") {
      setState("play");
      startGameplay();
    }
  },
  get canRevive() {
    return canRevive();
  },

  // wipe the saved best score (for a "reset data" option)
  resetBest() {
    best = 0;
    platform.save(KEY_BEST, 0);
  },

  // per-game saves (kept separate from other games)
  save: (key, value) => platform.save(`${config.id}:${key}`, value),
  load: (key) => platform.load(`${config.id}:${key}`),

  // phones only; does nothing elsewhere
  vibrate(ms = 15) {
    try {
      navigator.vibrate?.(ms);
    } catch (e) {}
  },

  // sound
  sfx: (name, vol, rate) => audio.sfx(name, vol, rate),
  music: (name, vol) => audio.music(name, vol),
  stopMusic: () => audio.stopMusic(),
  loadSound: (name, url) => audio.load(name, url),
  get muted() {
    return audio.muted;
  },
  setMuted(v) {
    audio.setMuted(v);
    platform.save(KEY_MUTED, v ? 1 : 0);
  },
  setSfxOn: (v) => audio.setSfxOn(v),
  setMusicOn: (v) => audio.setMusicOn(v),

  // images: await api.loadImage("monke", "assets/monke.png"), then api.img.monke
  img: images,
  loadImage(name, url) {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => {
        images[name] = im;
        resolve(im);
      };
      im.onerror = () => {
        console.warn("[assets] could not load", url);
        resolve(null);
      };
      im.src = url;
    });
  },

  // juice
  shake: (a, t) => fx.shake(a, t),
  burst: (x, y, c, n, s) => fx.burst(x, y, c, n, s),
  floatText: (x, y, t, c, s) => fx.floatText(x, y, t, c, s),

  // maths
  rand: (a = 0, b = 1) => a + Math.random() * (b - a),
  randInt: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  chance: (p) => Math.random() < p,
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
  // circle vs circle and box vs box collisions
  circles: (a, b) => Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r,
  boxes: (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y,

  text(str, x, y, size = 48, color = UI.text, align = "center") {
    g.font = `bold ${size}px ${UI.font}`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.lineWidth = Math.max(4, size / 8);
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.lineJoin = "round";
    g.strokeText(str, x, y);
    g.fillStyle = color;
    g.fillText(str, x, y);
  },
};

// ---- flow -----------------------------------------------------------------
function setState(s) {
  state = s;
  stateTime = 0;
}

function startGameplay() {
  if (!gameplayActive) {
    gameplayActive = true;
    platform.gameplayStart();
  }
}
function stopGameplay() {
  if (gameplayActive) {
    gameplayActive = false;
    platform.gameplayStop();
  }
}

function startRun() {
  score = 0;
  runTime = 0;
  revivedThisRun = false;
  newBest = false;
  fx.clear();
  game.reset(api);
  setState("play");
  startGameplay();
}

function gameOver() {
  if (state !== "play") return;
  stopGameplay();
  runs++;
  platform.sendScore(score);
  if (score > best) {
    if (best > 0) platform.happytime(); // only a real new record, not the very first run
    best = score;
    newBest = true;
    platform.save(KEY_BEST, best);
  }
  setState("gameover");
}

function toMenu() {
  stopGameplay();
  fx.clear();
  game.reset(api);
  setState("menu");
}

async function playAgain() {
  const since = (performance.now() - lastAdAt) / 1000;
  if (
    platform.hasAds &&
    runs % config.interstitialEveryNRuns === 0 &&
    since >= config.minSecondsBetweenAds
  ) {
    setState("ad");
    await platform.showInterstitial();
    lastAdAt = performance.now();
  }
  startRun();
}

async function revive() {
  setState("ad");
  const ok = await platform.showRewarded("revive");
  lastAdAt = performance.now();
  if (ok) {
    revivedThisRun = true;
    game.revive(api);
    setState("paused"); // let the player get ready, a tap continues
  } else {
    setState("gameover");
    stateTime = 1; // buttons are active straight away
  }
}

const canRevive = () =>
  config.allowRevive && platform.hasAds && !revivedThisRun && typeof game.revive === "function";

// ---- pause / audio from the platform ---------------------------------------
platform.on("pause", () => {
  audio.setPaused(true);
  if (state === "play") setState("paused");
});
platform.on("resume", () => {
  audio.setPaused(false);
});
platform.on("audio", (on) => audio.setPlatformMuted(!on));
engine.onFirstInput(() => audio.unlock());

// ---- UI pieces -------------------------------------------------------------
const MUTE = { x: W - 70, y: 70, r: 42 };
const tappedAt = (x, y, w, h) =>
  input.tapped && !input._keyTap && input.x >= x && input.x <= x + w && input.y >= y && input.y <= y + h;

function drawMuteButton() {
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  g.arc(MUTE.x, MUTE.y, MUTE.r, 0, Math.PI * 2);
  g.fill();
  // little speaker icon
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(MUTE.x - 20, MUTE.y - 8);
  g.lineTo(MUTE.x - 8, MUTE.y - 8);
  g.lineTo(MUTE.x + 6, MUTE.y - 20);
  g.lineTo(MUTE.x + 6, MUTE.y + 20);
  g.lineTo(MUTE.x - 8, MUTE.y + 8);
  g.lineTo(MUTE.x - 20, MUTE.y + 8);
  g.closePath();
  g.fill();
  g.strokeStyle = "#fff";
  g.lineWidth = 4;
  if (audio.muted) {
    g.beginPath();
    g.moveTo(MUTE.x + 12, MUTE.y - 10);
    g.lineTo(MUTE.x + 26, MUTE.y + 10);
    g.moveTo(MUTE.x + 26, MUTE.y - 10);
    g.lineTo(MUTE.x + 12, MUTE.y + 10);
    g.stroke();
  } else {
    g.beginPath();
    g.arc(MUTE.x + 8, MUTE.y, 14, -0.8, 0.8);
    g.stroke();
  }
}

function handleMuteTap() {
  if (config.showMuteButton === false) return false;
  if (!input.tapped || input._keyTap) return false;
  if (Math.hypot(input.x - MUTE.x, input.y - MUTE.y) <= MUTE.r + 10) {
    audio.setMuted(!audio.muted);
    platform.save(KEY_MUTED, audio.muted ? 1 : 0);
    input.tapped = false; // this tap is used up, the game never sees it
    input.down = false;
    return true;
  }
  return false;
}

function button(label, y, primary) {
  const w = 460;
  const h = 110;
  const x = (W - w) / 2;
  g.fillStyle = primary ? UI.accent : "rgba(255,255,255,0.15)";
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, 28);
  else g.rect(x, y, w, h); // older phones
  g.fill();
  api.text(label, W / 2, y + h / 2, 44, primary ? "#000" : UI.text);
  return tappedAt(x, y, w, h);
}

// "a monke.studio game" at the bottom of the menu
function drawCredit() {
  if (config.showCredit === false) return;
  const studio = config.studio || "monke.studio";
  g.save();
  g.globalAlpha = 0.7;
  api.text(`a ${studio} game`, W / 2, H - 36, 24, "#ffffff");
  g.restore();
}

function dim() {
  g.fillStyle = UI.dim;
  g.fillRect(0, 0, W, H);
}

// ---- main loop -------------------------------------------------------------
function drawGame() {
  const [sx, sy] = fx.shakeOffset();
  g.save();
  g.translate(sx, sy);
  game.draw(g, api);
  fx.draw(g, UI.font);
  g.restore();
}

engine.start((dt) => {
  stateTime += dt;

  if (state === "loading") {
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    // studio splash while the game loads
    const studio = config.studio || "monke.studio";
    api.text(studio, W / 2, H / 2 - 20, 72, UI.accent);
    api.text("Loading…", W / 2, H / 2 + 60, 32, "rgba(255,255,255,0.6)");
    if (!firstFrameSent) {
      firstFrameSent = true;
      resolveFirstFrame();
    }
    return;
  }

  handleMuteTap();

  if (state === "play") {
    runTime += dt;
    game.update(dt, input, api);
    fx.update(dt);
    drawGame();
    if (game.hud !== false && state === "play") api.text(String(score), W / 2, 110, 96);
  } else if (state === "menu" && game.drawMenu) {
    fx.update(dt);
    game.updateMenu?.(dt, input, api);
    if (state === "menu") {
      game.drawMenu(g, api);
      drawCredit();
    }
  } else if (state === "menu") {
    fx.update(dt);
    drawGame();
    dim();
    // a game can draw its own logo with drawTitle(g, api, centerY)
    if (game.drawTitle) game.drawTitle(g, api, H * 0.3);
    else api.text(config.title, W / 2, H * 0.3, 92, UI.accent);
    if (best > 0) api.text(`Best: ${best}`, W / 2, H * 0.3 + 100, 44);
    const pulse = 1 + Math.sin(stateTime * 5) * 0.06;
    api.text(input.usingKeyboard ? "Press Space to play" : "Tap to play", W / 2, H * 0.62, 56 * pulse);
    drawCredit();
    if (input.tapped && stateTime > 0.2) startRun();
  } else if (state === "paused" && game.drawPaused) {
    drawGame();
    game.updatePaused?.(dt, input, api);
    if (state === "paused") game.drawPaused(g, api);
  } else if (state === "paused") {
    drawGame();
    dim();
    api.text("Paused", W / 2, H * 0.42, 80, UI.accent);
    api.text(input.usingKeyboard ? "Press Space to continue" : "Tap to continue", W / 2, H * 0.52, 48);
    if (input.tapped && stateTime > 0.3 && !platform.adPlaying) {
      setState("play");
      startGameplay();
    }
  } else if (state === "gameover" && game.drawGameOver) {
    fx.update(dt);
    drawGame();
    const info = { score, best, newBest, canRevive: canRevive(), ready: stateTime > 0.6 };
    game.updateGameOver?.(dt, input, api, info);
    if (state === "gameover") game.drawGameOver(g, api, info);
  } else if (state === "gameover") {
    fx.update(dt);
    drawGame();
    dim();
    api.text(newBest ? "New best!" : "Game over", W / 2, H * 0.25, 84, newBest ? UI.accent : UI.text);
    api.text(String(score), W / 2, H * 0.36, 140);
    api.text(`Best: ${best}`, W / 2, H * 0.45, 44);
    const ready = stateTime > 0.6; // stops an accidental tap from skipping the screen
    let y = H * 0.56;
    if (canRevive()) {
      if (button("▶ Continue (ad)", y, true) && ready) return void revive();
      y += 140;
    }
    if (button("Play again", y, !canRevive()) && ready) return void playAgain();
    if (ready && input._keyTap) return void playAgain();
    if (ready && (input.pressed("r") || input.pressed("R")) && canRevive()) return void revive();
  } else if (state === "ad") {
    drawGame();
    dim();
  }

  if (state !== "ad" && config.showMuteButton !== false) drawMuteButton();
});

// Read-only hook for automated tests and the future clip generator.
window.__monke = {
  get state() {
    return state;
  },
  get score() {
    return score;
  },
  get platform() {
    return platform.name;
  },
};

// ---- boot ------------------------------------------------------------------
(async function boot() {
  await platform.init();
  await firstFrame; // YouTube wants firstFrameReady() only once something is on screen
  platform.firstFrameReady();
  platform.loadingStart();
  best = Number(platform.load(KEY_BEST)) || 0;
  audio.setMuted(platform.load(KEY_MUTED) === "1");
  audio.setPlatformMuted(!platform.audioAllowed());
  if (game.load) await game.load(api);
  game.reset(api);
  platform.loadingStop();
  platform.gameReady();
  // some portals (CrazyGames) want players to land straight in gameplay
  if ((config.skipMenuOn || []).includes(platform.name)) startRun();
  else setState("menu");
})();
