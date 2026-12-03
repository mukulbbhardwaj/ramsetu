// ============================================================================
//  RAM SETU (web) — port of the Android app.
//  Tap the floating "राम" stones near the gold line before they sink.
//  Five days of building (Valmiki's 14+20+21+22+23 yojanas), 170 stones to Lanka.
//
//  Screens: home (Story / Achievements / Settings), countdown, game, pause,
//  game over. Hindi + English. Controls: tap a lane, or A S D F / J K L ; / 1-4.
// ============================================================================
import { t, setLang, getLang, defaultLang } from "./rs/strings.js";
import {
  C, font, text, fitText, wrap, roundRect, panel, granite, circleButton,
  iconCrown, iconGear, iconInfo, iconPause, toggle, inBox, inCircle,
} from "./rs/ui.js";
import {
  LAP, NEAR_LANKA, STAGES, stageFor, difficulty, allowsDoubleSpawn, allowsBob,
  createSky, drawOcean, stoneImage,
} from "./rs/world.js";
import { createScene3d } from "./rs/scene3d.js";

// ---- layout (logical 720 x 1280) -------------------------------------------
const W = 720;
const H = 1280;
const LANES = 4;
const LANE_W = W / LANES;
const STONE_W = LANE_W * 0.62;
const STONE_H = STONE_W * 1.722;
const HIT_Y = H * 0.88; // the gold line
const MISS_Y = H * 1.05; // a stone whose centre passes this has sunk
const PERFECT = H * 0.06;
const GOOD = H * 0.12;
const HUD_BOTTOM = 240; // taps above this are for the HUD, not the lanes
const COUNTDOWN = 3;
const BANNER_TIME = 1.6;
const SPAWN_Y = -H * 0.15;

// 3D: stones appear on the horizon and float toward you. visY() squeezes the
// stone's logical y (spawn -> sink) into horizon -> gold line on screen; the
// gold line itself stays at HIT_Y, so timing and Perfect/Good windows are unchanged.
const VIS_TOP = H * 0.4;
const VIS_K = (HIT_Y - VIS_TOP) / (HIT_Y - SPAWN_Y);
const visY = (y) => HIT_Y + (y - HIT_Y) * VIS_K;
let world = null; // the 3D scene, or null where WebGL is missing (then the 2D ocean is used)

const LANE_KEYS = [
  ["a", "A", "j", "J", "1"],
  ["s", "S", "k", "K", "2"],
  ["d", "D", "l", "L", "3"],
  ["f", "F", ";", "4"],
];

const ACHIEVEMENTS = [
  "first_stone", "score_10", "combo_10", "combo_50", "combo_100",
  "speed_1_5", "speed_2", "speed_3", "total_500", "new_record",
];

// ---- saved data ---------------------------------------------------------------
let api;
let settings = { lang: "en", sfx: true, music: true, haptics: true };
let unlocked = new Set();
let totalStones = 0;
let tutorialSeen = false;

function loadSaves() {
  try {
    // CrazyGames requires English by default; elsewhere Hindi for players in India
    const lang = api.platform.name === "crazygames" ? "en" : defaultLang();
    settings = { ...settings, lang, ...JSON.parse(api.load("settings") || "{}") };
  } catch (e) {}
  try {
    unlocked = new Set(JSON.parse(api.load("ach") || "[]"));
  } catch (e) {}
  totalStones = Number(api.load("total")) || 0;
  tutorialSeen = api.load("tutorial") === "1";
  applySettings();
}
function saveSettings() {
  api.save("settings", JSON.stringify(settings));
  applySettings();
}
function applySettings() {
  setLang(settings.lang);
  api.setSfxOn(settings.sfx);
  api.setMusicOn(settings.music);
}
function buzz(ms) {
  if (settings.haptics) api.vibrate(ms);
}
function unlock(id) {
  if (unlocked.has(id)) return;
  unlocked.add(id);
  api.save("ach", JSON.stringify([...unlocked]));
  toasts.push({ text: "★ " + t("ach")[id][0], life: 2.2 });
}

// ---- run state ----------------------------------------------------------------
let stones, nextId, combo, maxCombo, stage, countdown, banner, missFlash;
let spawnAcc, lastLane, gameTime, tutorial, runSaved, recordChecked, countedIn;
const measure = document.createElement("canvas").getContext("2d"); // for text sizes
const toasts = []; // achievement pop-ups
const sky = createSky();

// ---- menu state ---------------------------------------------------------------
let modal = null; // null | "katha" | "settings" | "ach" | "reset"
let scroll = 0;
let scrollMax = 0;
let lastDragY = null;
let wheel = 0;
let clock = 0; // always running, for menu animations

// ============================================================================
export default {
  hud: false, // Ram Setu draws its own HUD

  async load(a) {
    api = a;
    await Promise.all([
      loadFont("assets/fonts/poppins-bold.woff", "700"),
      loadFont("assets/fonts/poppins-medium.woff", "500"),
      api.loadImage("stone", "assets/stone.webp"),
      api.loadImage("logo", "assets/logo.webp"),
      api.loadImage("start", "assets/start-btn.webp"),
      api.loadImage("replay", "assets/replay-btn.webp"),
      api.loadSound("bgm", "assets/bgm.mp3"),
      api.loadSound("start", "assets/start.mp3"),
      api.loadSound("over", "assets/over.mp3"),
    ]);
    loadSaves();
    try {
      // ?flat in the URL plays the old 2D look (for comparing, or very weak phones)
      if (!new URLSearchParams(location.search).has("flat"))
        world = createScene3d({ W, H, LANES, LANE_W, HIT_Y, STONE_W, visY, spawnY: SPAWN_Y });
    } catch (e) {
      console.warn("[3d] could not start, using the 2D ocean", e);
      world = null;
    }
    window.addEventListener("wheel", (e) => (wheel += e.deltaY), { passive: true });
    // read-only peek for the clip/preview-video recorder
    window.__rs = {
      get stones() {
        return stones;
      },
      get countdown() {
        return countdown;
      },
      HIT_Y,
      LANE_W,
    };
  },

  reset(a) {
    api = a;
    stones = [];
    nextId = 0;
    combo = 0;
    maxCombo = 0;
    stage = 0;
    countdown = COUNTDOWN;
    banner = null;
    missFlash = 0;
    spawnAcc = 0;
    lastLane = -1;
    gameTime = 0;
    tutorial = !tutorialSeen;
    runSaved = false;
    recordChecked = false;
    countedIn = false;
    toasts.length = 0;
    // recording only: ?demo=115 starts a run further along the bridge
    const demo = Number(new URLSearchParams(location.search).get("demo")) || 0;
    if (demo && api.state !== "loading") {
      api.score = demo;
      stage = stageFor(demo);
    }
    sky.snap(stage);
    api.music("bgm", 0.45);
  },

  // ------------------------------------------------------------------ playing
  update(dt, input, a) {
    clock += dt;
    missFlash = Math.max(0, missFlash - dt * 3.2);
    sky.update(dt, stage);
    tickToasts(dt);
    if (banner) {
      banner.t -= dt;
      if (banner.t <= 0) banner = null;
    }

    // pause button / keys
    if (inCircle(input, 64, 78, 56) || input.pressed("Escape") || input.pressed("p") || input.pressed("P")) {
      api.pause();
      return;
    }

    if (!countedIn) {
      countedIn = true;
      api.sfx("start", 0.8);
    }
    if (countdown > 0) {
      const before = Math.ceil(countdown);
      countdown -= dt;
      if (Math.ceil(countdown) !== before) api.sfx("tap", 0.6, countdown <= 0 ? 1.5 : 1);
      if (countdown <= 0) api.floatText(W / 2, 380, t("go"), C.gold, 96);
      fadeStones(dt);
      return;
    }

    gameTime += dt;

    // spawning (one stone waits on the line during the first-time tutorial)
    if (tutorial) {
      if (stones.length === 0) spawnStone(1, difficulty(0).fallMs);
    } else {
      const d = difficulty(api.score);
      spawnAcc += dt * 1000;
      let n = 0;
      while (spawnAcc >= d.spawnMs && n < 3) {
        spawnAcc -= d.spawnMs;
        n++;
        spawnWave(d.fallMs);
      }
    }

    // taps and keys -> lanes
    const lanes = [];
    if (input.tapped && !input._keyTap && input.y > HUD_BOTTOM) lanes.push(Math.floor(input.x / LANE_W));
    LANE_KEYS.forEach((keys, i) => {
      if (keys.some((k) => input.pressed(k))) lanes.push(i);
    });
    for (const lane of lanes) {
      if (lane < 0 || lane >= LANES) continue;
      const target = lowestIn(lane);
      if (target) collect(target);
      else missTap();
    }

    // movement
    for (let i = stones.length - 1; i >= 0; i--) {
      const s = stones[i];
      if (s.tapped) {
        s.alpha -= dt * 3.5;
        s.scale += dt * 0.8;
        if (s.alpha <= 0) stones.splice(i, 1);
        continue;
      }
      s.y += (H / (s.fallMs / 1000)) * dt;
      s.rot += s.spin * dt;
      if (tutorial && s.y > HIT_Y) s.y = HIT_Y; // the tutorial stone waits on the line
      s.bob = allowsBob(stage) ? Math.sin(gameTime * 3.1 + s.id * 0.37) * 0.045 : 0;
      if (s.y >= MISS_Y) {
        sink(s);
        return;
      }
    }
  },

  draw(g, a) {
    drawWorld(g, api.state === "menu" ? "menu" : "play");
    if (api.state === "menu") return; // the home screen draws itself on top

    drawField(g);
    const img = world ? null : stoneImage(api.img.stone, stage);
    if (img) for (const s of stones) {
      const x = (s.lane + 0.5 + s.bob) * LANE_W;
      g.save();
      g.globalAlpha = Math.max(0, s.alpha);
      g.translate(x, s.y);
      g.rotate((s.rot * Math.PI) / 180);
      g.scale(s.scale, s.scale);
      if (img) g.drawImage(img, -STONE_W / 2, -STONE_H / 2, STONE_W, STONE_H);
      g.restore();
    }
    if (missFlash > 0) {
      g.fillStyle = `rgba(211,47,47,${(0.22 * missFlash).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    drawHud(g);
    if (tutorial && countdown <= 0) drawTutorial(g);
    if (countdown > 0) {
      const n = Math.ceil(countdown);
      const k = countdown - Math.floor(countdown); // 1 -> 0 each second
      text(g, String(n), W / 2, H * 0.45, 150 + 50 * k, C.gold, { stroke: 12, alpha: Math.min(1, k * 2 + 0.3) });
    }
    if (banner) drawBanner(g);
    drawToasts(g);
  },

  // after a "continue" ad: clear the danger, count in again
  revive(a) {
    stones = stones.filter((s) => s.tapped || s.y < H * 0.45);
    countdown = COUNTDOWN;
    runSaved = false;
  },

  // --------------------------------------------------------------- home screen
  updateMenu(dt, input, a) {
    clock += dt;
    sky.update(dt, 0);
    tickToasts(dt);
    if (modal) return updateModal(dt, input);

    if (inBox(input, storyBox())) return openModal("katha");
    if (inCircle(input, 560, 76, 50)) return openModal("ach");
    if (inCircle(input, 660, 76, 50)) return openModal("settings");
    if (inBox(input, startBox()) || input._keyTap) {
      buzz(20);
      api.startRun();
    }
  },

  drawMenu(g, a) {
    drawWorld(g, "menu");
    const float = Math.sin(clock * (Math.PI / 2.2)) * 16;

    // top row: Story pill, Achievements, Settings
    const sb = storyBox();
    roundRect(g, sb.x, sb.y, sb.w, sb.h, 40);
    g.fillStyle = "rgba(7,18,36,0.75)";
    g.fill();
    g.strokeStyle = "rgba(255,213,79,0.5)";
    g.lineWidth = 2;
    g.stroke();
    iconInfo(g, sb.x + 40, sb.y + sb.h / 2, 34);
    text(g, t("katha"), sb.x + 70, sb.y + sb.h / 2 + 2, 28, C.textGold, { align: "left" });
    circleButton(g, 560, 76, 46);
    iconCrown(g, 560, 76, 40);
    circleButton(g, 660, 76, 46);
    iconGear(g, 660, 76, 40);

    // logo
    const logo = api.img.logo;
    if (logo) {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.5)";
      g.shadowBlur = 40;
      g.drawImage(logo, W / 2 - 220, 250 + float, 440, 440);
      g.restore();
    }

    // best-score card
    drawBestCard(g, 760 + float);

    // start stone (pulses)
    const sbx = startBox();
    const pulse = 1 + 0.02 * (1 + Math.sin(clock * (Math.PI / 1.4)));
    const img = api.img.start;
    const cx = sbx.x + sbx.w / 2;
    const cy = sbx.y + sbx.h / 2;
    g.save();
    g.translate(cx, cy);
    g.scale(pulse, pulse);
    if (getLang() === "hi" && img) g.drawImage(img, -sbx.w / 2, -sbx.h / 2, sbx.w, sbx.h);
    else drawStoneButton(g, sbx.w * 0.86, sbx.h * 0.72, t("startStone"));
    g.restore();
    text(g, t("totalStones", totalStones), W / 2, sbx.y + sbx.h + 50, 26, "rgba(255,224,130,0.85)", { weight: 500 });

    drawToasts(g);
    if (modal) drawModal(g);
  },

  // --------------------------------------------------------------------- pause
  updatePaused(dt, input, a) {
    clock += dt;
    const L = pauseLayout();
    if (inBox(input, L.resume) || input._keyTap) api.resume();
    else if (inBox(input, L.restart)) api.startRun();
    else if (inBox(input, L.menu) || input.pressed("Escape")) api.toMenu();
  },

  drawPaused(g, a) {
    g.fillStyle = "rgba(3,8,16,0.6)";
    g.fillRect(0, 0, W, H);
    const L = pauseLayout();
    panel(g, L.x, L.y, L.w, L.h);
    text(g, t("paused"), W / 2, L.y + 80, 40, C.textGold);
    primaryButton(g, L.resume, t("resume"));
    secondaryButton(g, L.restart, t("restart"));
    text(g, t("mainMenu"), W / 2, L.menu.y + L.menu.h / 2, 28, C.textSoft, { weight: 500 });
  },

  // ----------------------------------------------------------------- game over
  updateGameOver(dt, input, a, info) {
    clock += dt;
    sky.update(dt, stage);
    tickToasts(dt);
    if (!recordChecked) {
      recordChecked = true;
      if (info.newBest && info.score > 0) unlock("new_record");
    }
    if (!info.ready) return;
    const L = gameOverLayout(info);
    if (L.revive && inBox(input, L.revive)) api.revive();
    else if (inBox(input, L.replay, 10) || input._keyTap) api.playAgain();
    else if (inBox(input, L.menu) || input.pressed("Escape")) api.toMenu();
  },

  drawGameOver(g, a, info) {
    g.fillStyle = "rgba(3,8,16,0.6)";
    g.fillRect(0, 0, W, H);
    const L = gameOverLayout(info);
    panel(g, L.x, L.y, L.w, L.h);
    for (const item of L.items) item.draw(g); // ("new record" is shown in the panel, so no toasts here)
  },
};

// ============================================================================
//  gameplay helpers
// ============================================================================
function lowestIn(lane) {
  let best = null;
  for (const s of stones) {
    if (s.tapped || s.lane !== lane) continue;
    if (!best || s.y > best.y) best = s;
  }
  return best;
}

function nextLane() {
  let lane;
  do lane = Math.floor(Math.random() * LANES);
  while (lane === lastLane && Math.random() < 0.65);
  return lane;
}

function spawnStone(lane, fallMs) {
  lastLane = lane;
  const id = nextId++;
  stones.push({
    id, lane, fallMs,
    y: SPAWN_Y,
    rot: Math.random() * 16 - 8,
    spin: id % 2 === 0 ? 18 : -22,
    bob: 0, tapped: false, alpha: 1, scale: 1,
  });
}

function spawnWave(fallMs) {
  const lane = nextLane();
  spawnStone(lane, fallMs);
  if (allowsDoubleSpawn(stage) && Math.random() < 0.18) {
    let lane2 = nextLane();
    if (lane2 === lane) lane2 = (lane + 1) % LANES;
    spawnStone(lane2, fallMs);
    const x = (lane2 + 0.5) * LANE_W;
    api.burst(x, HIT_Y, C.foam, 8, 260);
  }
}

function collect(s) {
  const dy = Math.abs(s.y - HIT_Y);
  const grade = dy <= PERFECT ? "Perfect" : dy <= GOOD ? "Good" : null;
  s.tapped = true;
  const before = stage;
  api.addScore(1);
  const score = api.score;
  combo += grade === "Perfect" ? 2 : 1;
  maxCombo = Math.max(maxCombo, combo);

  buzz(12);
  api.sfx("point", 0.7, 1 + Math.min(combo, 40) * 0.012);
  const { x, y } = stoneOnScreen(s);
  for (const c of [C.gold, C.saffronLight, C.sindoor, C.foam]) api.burst(x, y, c, 4, 380);
  if (grade) api.floatText(x, y - 90, grade, grade === "Perfect" ? C.gold : C.foam, 40);

  const praise =
    combo === 10 ? t("combo10") :
    combo === 25 ? t("combo25") :
    combo === 50 ? t("combo50") :
    combo === 100 ? t("combo100") :
    combo > 0 && combo % 50 === 0 ? t("comboN", combo) : null;
  if (praise) {
    buzz(30);
    api.floatText(W / 2, y - 170, praise, C.saffronLight, 48);
  }

  if (score % LAP === 0) {
    buzz(60);
    api.sfx("powerup");
    api.floatText(W / 2, H * 0.38, t("setuComplete", score / LAP), C.gold, 64);
    api.burst(W / 2, H * 0.38, C.gold, 50, 700);
    api.platform.happytime();
  }

  stage = stageFor(score);
  if (stage !== before) {
    banner = { stage, t: BANNER_TIME };
    buzz(50);
  }

  if (tutorial) {
    tutorial = false;
    tutorialSeen = true;
    api.save("tutorial", "1");
    spawnAcc = 0;
  }
  checkAchievements();
}

function missTap() {
  if (tutorial) return;
  combo = 0;
  missFlash = 1;
  buzz(40);
}

function sink(s) {
  s.sunk = clock; // the 3D stone slides under the waves on the game-over screen
  if (world) {
    const p = stoneOnScreen(s);
    api.burst(p.x, p.y, C.foam, 30, 520);
  } else api.burst((s.lane + 0.5) * LANE_W, H - 30, C.foam, 30, 520);
  api.shake(20, 0.4);
  api.sfx("over", 0.9);
  buzz(120);
  saveRun();
  api.gameOver();
}

function saveRun() {
  if (runSaved) return;
  runSaved = true;
  totalStones += api.score;
  api.save("total", totalStones);
  checkAchievements();
}

function fadeStones(dt) {
  for (let i = stones.length - 1; i >= 0; i--) {
    const s = stones[i];
    if (!s.tapped) continue;
    s.alpha -= dt * 3.5;
    s.scale += dt * 0.8;
    if (s.alpha <= 0) stones.splice(i, 1);
  }
}

function checkAchievements() {
  const score = api.score;
  if (score >= 1) unlock("first_stone");
  if (score >= 10) unlock("score_10");
  if (maxCombo >= 10) unlock("combo_10");
  if (maxCombo >= 50) unlock("combo_50");
  if (maxCombo >= 100) unlock("combo_100");
  if (stage >= 1) unlock("speed_1_5");
  if (stage >= 2) unlock("speed_2");
  if (score >= STAGES[5]) unlock("speed_3");
  if (totalStones + (runSaved ? 0 : score) >= 500) unlock("total_500");
}

// ============================================================================
//  drawing: playfield and HUD
// ============================================================================
// The sea and sky: the 3D scene when there is WebGL, else the flat 2D ocean.
function drawWorld(g, mode) {
  if (!world) return drawOcean(g, W, H, sky.cur, clock);
  const score = api.score;
  const progress = mode === "menu" ? 0 : score > 0 && score % LAP === 0 ? 1 : (score % LAP) / LAP;
  world.render({ time: clock, palette: sky.cur, stage, stones: mode === "menu" ? [] : stones, progress, mode });
}

// where a stone is drawn on screen (3D stones report it each frame)
function stoneOnScreen(s) {
  if (world && s._sx !== undefined) return { x: s._sx, y: s._sy };
  return { x: (s.lane + 0.5 + (s.bob || 0)) * LANE_W, y: s.y };
}

function drawField(g) {
  if (world) return drawField3d(g);
  g.strokeStyle = "rgba(255,213,79,0.25)";
  g.lineWidth = 3;
  for (let i = 1; i < LANES; i++) {
    g.beginPath();
    g.moveTo(i * LANE_W, 0);
    g.lineTo(i * LANE_W, H);
    g.stroke();
  }
  g.fillStyle = "rgba(138,209,216,0.08)";
  g.fillRect(0, HIT_Y - GOOD, W, GOOD * 2);
  g.fillStyle = "rgba(255,213,79,0.14)";
  g.fillRect(0, HIT_Y - PERFECT, W, PERFECT * 2);
  const line = g.createLinearGradient(0, 0, W, 0);
  line.addColorStop(0, "rgba(138,209,216,0)");
  line.addColorStop(0.25, "rgba(138,209,216,0.6)");
  line.addColorStop(0.5, "rgba(255,213,79,0.9)");
  line.addColorStop(0.75, "rgba(138,209,216,0.6)");
  line.addColorStop(1, "rgba(138,209,216,0)");
  g.fillStyle = line;
  g.fillRect(0, HIT_Y - 3, W, 6);
}

// Lanes on the water run toward the horizon; the Perfect/Good bands are squeezed
// the same way the stones' movement is, so the timing reads the same.
function drawField3d(g) {
  const lines = world.laneLines();
  lines.forEach(([near, far], i) => {
    const edge = i === 0 || i === LANES;
    const gr = g.createLinearGradient(near.x, near.y, far.x, far.y);
    gr.addColorStop(0, `rgba(255,213,79,${edge ? 0.18 : 0.42})`);
    gr.addColorStop(0.55, `rgba(255,213,79,${edge ? 0.08 : 0.2})`);
    gr.addColorStop(1, "rgba(255,213,79,0)");
    g.strokeStyle = gr;
    g.lineWidth = edge ? 2 : 3;
    g.beginPath();
    g.moveTo(near.x, near.y);
    g.lineTo(far.x, far.y);
    g.stroke();
  });
  const good = GOOD * VIS_K;
  const perfect = PERFECT * VIS_K;
  g.fillStyle = "rgba(138,209,216,0.10)";
  g.fillRect(0, HIT_Y - good, W, good * 2);
  g.fillStyle = "rgba(255,213,79,0.16)";
  g.fillRect(0, HIT_Y - perfect, W, perfect * 2);
  const line = g.createLinearGradient(0, 0, W, 0);
  line.addColorStop(0, "rgba(138,209,216,0)");
  line.addColorStop(0.25, "rgba(138,209,216,0.7)");
  line.addColorStop(0.5, "rgba(255,213,79,1)");
  line.addColorStop(0.75, "rgba(138,209,216,0.7)");
  line.addColorStop(1, "rgba(138,209,216,0)");
  g.save();
  g.shadowColor = "rgba(255,213,79,0.8)";
  g.shadowBlur = 18;
  g.fillStyle = line;
  g.fillRect(0, HIT_Y - 3, W, 6);
  g.restore();
}

function drawHud(g) {
  // pause
  circleButton(g, 64, 78, 46, "rgba(7,18,36,0.8)");
  iconPause(g, 64, 78, 30);

  // stones counter
  const label = t("stones");
  g.font = font(30, 700);
  const lw = g.measureText(label).width;
  g.font = font(40, 800);
  const nw = g.measureText(String(api.score)).width;
  const pw = lw + nw + 56;
  const px = W / 2 - pw / 2;
  roundRect(g, px, 40, pw, 76, 38);
  g.fillStyle = C.card;
  g.fill();
  g.strokeStyle = "rgba(255,213,79,0.6)";
  g.lineWidth = 2;
  g.stroke();
  text(g, label, px + 28, 80, 30, C.textGold, { align: "left" });
  text(g, String(api.score), px + 28 + lw, 79, 40, "#fff", { align: "left" });

  // combo
  if (combo > 1) {
    g.beginPath();
    g.arc(656, 78, 46, 0, Math.PI * 2);
    g.fillStyle = "rgba(211,47,47,0.9)";
    g.fill();
    g.strokeStyle = C.gold;
    g.lineWidth = 2;
    g.stroke();
    fitText(g, `${combo}x`, 656, 80, 28, 80, "#fff");
  }

  drawBridgeBar(g, 140);
}

function drawBridgeBar(g, y) {
  const score = api.score;
  const progress = score > 0 && score % LAP === 0 ? 1 : (score % LAP) / LAP;
  const lap = score <= 0 ? 1 : Math.floor((score - 1) / LAP) + 1;
  const pct = Math.floor(progress * 100);

  shoreLabel(g, 32, y, t("rameswaram"), "left");
  shoreLabel(g, W - 32, y, t("lanka"), "right");
  const mid = t("bridgePercent", lap, pct);
  g.font = font(22, 700);
  const mw = g.measureText(mid).width;
  const chip = t("stageShort")[stage];
  g.font = font(18, 800);
  const cw = Math.max(90, g.measureText(chip).width + 24);
  const total = mw + 14 + cw;
  const sx = W / 2 - total / 2;
  text(g, mid, sx, y + 20, 22, C.textGold, { align: "left" });
  roundRect(g, sx + mw + 14, y + 2, cw, 38, 14);
  g.fillStyle = lightGranite(g, y + 2, 38);
  g.fill();
  g.strokeStyle = "rgba(255,213,79,0.55)";
  g.lineWidth = 2;
  g.stroke();
  text(g, chip, sx + mw + 14 + cw / 2, y + 22, 18, "#3b2a20");

  // the strait with stones laid so far
  const by = y + 54;
  const bx = 32;
  const bw = W - 64;
  const bh = 40;
  const water = g.createLinearGradient(bx, 0, bx + bw, 0);
  [C.oceanDeep, C.oceanNavy, C.oceanSurface, C.oceanNavy, C.oceanDeep].forEach((c, i) => water.addColorStop(i / 4, c));
  roundRect(g, bx, by, bw, bh, 20);
  g.fillStyle = water;
  g.fill();
  g.strokeStyle = "rgba(62,52,47,0.5)";
  g.lineWidth = 2;
  g.stroke();
  const n = 14;
  const gap = 4;
  const segW = (bw - 16 - gap * (n - 1)) / n;
  const filled = Math.min(n, Math.floor(progress * n));
  for (let i = 0; i < filled; i++) {
    const x = bx + 8 + i * (segW + gap);
    roundRect(g, x, by + 6, segW, bh - 12, 8);
    g.fillStyle = granite(g, by + 6, bh - 12);
    g.fill();
  }
}

// lighter stone so dark text on it stays readable
function lightGranite(g, y, h) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, "#e6dbd1");
  gr.addColorStop(1, "#b3a397");
  return gr;
}

function shoreLabel(g, x, y, label, side) {
  g.font = font(22, 700);
  const w = g.measureText(label).width + 28;
  const lx = side === "left" ? x : x - w;
  roundRect(g, lx, y, w, 42, 18);
  g.fillStyle = lightGranite(g, y, 42);
  g.fill();
  text(g, label, lx + w / 2, y + 23, 22, C.brown);
}

function drawTutorial(g) {
  const x = 60;
  const y = 520;
  const w = W - 120;
  const body = wrap(g, t("tutorialBody"), w - 60, 26, 500);
  const h = 110 + body.length * 38;
  panel(g, x, y, w, h, 32);
  text(g, t("tutorialTitle"), W / 2, y + 56, 34, C.textGold);
  body.forEach((line, i) => text(g, line, W / 2, y + 108 + i * 38, 26, C.textSoft, { weight: 500 }));
  // pulse ring on the waiting stone
  const s = stones.find((st) => !st.tapped);
  if (s) {
    const r = 90 + 16 * Math.sin(clock * 6);
    g.strokeStyle = "rgba(255,213,79,0.8)";
    g.lineWidth = 5;
    g.beginPath();
    const p = stoneOnScreen(s);
    const rr = world ? r * Math.max(0.6, (s._size || 190) / 190) : r;
    g.arc(p.x, p.y, rr, 0, Math.PI * 2);
    g.stroke();
  }
}

function drawBanner(g) {
  const a = Math.min(1, banner.t / 0.4);
  const label = t("stageBanner")[banner.stage];
  g.font = font(40, 800);
  const w = g.measureText(label).width + 80;
  g.save();
  g.globalAlpha = a;
  roundRect(g, W / 2 - w / 2, 420, w, 96, 48);
  g.fillStyle = "rgba(7,18,36,0.8)";
  g.fill();
  g.strokeStyle = C.gold;
  g.lineWidth = 3;
  g.stroke();
  g.restore();
  text(g, label, W / 2, 470, 40, C.gold, { alpha: a });
}

function tickToasts(dt) {
  for (let i = toasts.length - 1; i >= 0; i--) {
    toasts[i].life -= dt;
    if (toasts[i].life <= 0) toasts.splice(i, 1);
  }
}
function drawToasts(g) {
  toasts.slice(0, 3).forEach((ts, i) => {
    const a = Math.min(1, ts.life * 2);
    g.font = font(28, 700);
    const w = g.measureText(ts.text).width + 60;
    const y = 300 + i * 80;
    g.save();
    g.globalAlpha = a;
    roundRect(g, W / 2 - w / 2, y, w, 64, 32);
    g.fillStyle = "rgba(255,111,0,0.92)";
    g.fill();
    g.restore();
    text(g, ts.text, W / 2, y + 34, 28, "#fff", { alpha: a });
  });
}

// ============================================================================
//  home screen pieces
// ============================================================================
function storyBox() {
  return { x: 32, y: 32, w: 190, h: 88 };
}
function startBox() {
  const w = W * 0.86;
  const img = api.img.start;
  const h = img ? (img.height / img.width) * w : 200;
  return { x: (W - w) / 2, y: 930, w, h };
}

// A carved-stone button drawn in code, for languages without a ready-made image.
function drawStoneButton(g, w, h, label) {
  const pts = [
    [-0.5, -0.18], [-0.44, -0.42], [-0.2, -0.5], [0.12, -0.47], [0.38, -0.5], [0.5, -0.24],
    [0.48, 0.2], [0.4, 0.46], [0.08, 0.5], [-0.25, 0.47], [-0.46, 0.4], [-0.5, 0.12],
  ];
  const shape = () => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
    g.closePath();
  };
  g.save();
  g.shadowColor = "rgba(0,0,0,0.5)";
  g.shadowBlur = 24;
  g.shadowOffsetY = 8;
  shape();
  const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
  gr.addColorStop(0, "#d9cfc5");
  gr.addColorStop(0.55, "#b3a69b");
  gr.addColorStop(1, "#7d6f66");
  g.fillStyle = gr;
  g.fill();
  g.restore();
  shape();
  g.lineWidth = 4;
  g.strokeStyle = "rgba(62,52,47,0.6)";
  g.stroke();
  // a few cracks
  g.strokeStyle = "rgba(62,52,47,0.35)";
  g.lineWidth = 2.5;
  for (const [x1, y1, x2, y2, x3, y3] of [
    [-0.38, -0.4, -0.3, -0.2, -0.33, -0.05],
    [0.3, 0.42, 0.25, 0.25, 0.3, 0.12],
    [0.42, -0.4, 0.34, -0.3, 0.37, -0.18],
  ]) {
    g.beginPath();
    g.moveTo(x1 * w, y1 * h);
    g.lineTo(x2 * w, y2 * h);
    g.lineTo(x3 * w, y3 * h);
    g.stroke();
  }
  // carved text: light edge below, dark red on top
  g.font = font(Math.min(72, h * 0.42), 800);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.fillText(label, 0, 5);
  g.fillStyle = "#5b1a1a";
  g.fillText(label, 0, 2);
}

function drawBestCard(g, cy) {
  const best = api.best;
  let lines;
  if (best === 0) lines = [[t("menuGoal"), "#fff", 30]];
  else if (best < LAP)
    lines = [
      [t("setuUnfinished"), "#ff7b6e", 26],
      [t("menuBestToLanka", best, LAP - best), "#fff", 30],
    ];
  else lines = [[t("highScore", best), "#fff", 32]];
  let w = 0;
  for (const [s, , size] of lines) {
    g.font = font(size, 700);
    w = Math.max(w, g.measureText(s).width);
  }
  const bw = Math.min(W - 60, w + 130);
  const bh = 40 + lines.length * 44;
  const bx = (W - bw) / 2;
  const by = cy - bh / 2;
  roundRect(g, bx, by, bw, bh, 48);
  g.fillStyle = C.card;
  g.fill();
  g.strokeStyle = "rgba(255,213,79,0.6)";
  g.lineWidth = 2;
  g.stroke();
  iconCrown(g, bx + 52, cy, 44);
  lines.forEach(([s, color, size], i) => {
    fitText(g, s, bx + 94, by + 42 + i * 44, size, bw - 120, color, { align: "left" });
  });
}

function openModal(m) {
  buzz(10);
  api.sfx("tap", 0.5);
  modal = m;
  scroll = 0;
  lastDragY = null;
}

// The modal panels share one frame; content may scroll by drag or mouse wheel.
function modalFrame() {
  if (modal === "settings") return { x: 50, y: 230, w: 620, h: 780 };
  if (modal === "reset") return { x: 70, y: 420, w: 580, h: 440 };
  return { x: 40, y: 110, w: 640, h: 1060 };
}

function updateModal(dt, input) {
  const f = modalFrame();
  const close = { x: f.x + 40, y: f.y + f.h - 120, w: f.w - 80, h: 88 };

  // scrolling
  if (input.down && !input.usingKeyboard) {
    if (lastDragY !== null) scroll -= input.y - lastDragY;
    lastDragY = input.y;
  } else lastDragY = null;
  scroll += wheel;
  wheel = 0;
  scroll = Math.max(0, Math.min(scrollMax, scroll));

  if (input.pressed("Escape")) return closeModal();
  // tap outside the panel closes it
  if (input.tapped && !input._keyTap && !inBox(input, f)) return closeModal();

  if (modal === "settings") {
    const L = settingsLayout(f);
    if (inBox(input, L.hi)) settings.lang = "hi";
    else if (inBox(input, L.en)) settings.lang = "en";
    else if (inBox(input, L.sfx, 10)) settings.sfx = !settings.sfx;
    else if (inBox(input, L.music, 10)) settings.music = !settings.music;
    else if (inBox(input, L.haptics, 10)) {
      settings.haptics = !settings.haptics;
      buzz(20);
    } else if (inBox(input, L.reset)) return openModal("reset");
    else if (inBox(input, close)) return closeModal();
    else return;
    saveSettings();
    return;
  }
  if (modal === "reset") {
    const L = resetLayout(f);
    if (inBox(input, L.confirm)) {
      resetData();
      return closeModal();
    }
    if (inBox(input, L.cancel)) return openModal("settings");
    return;
  }
  if (inBox(input, close) || (input._keyTap && modal !== null)) closeModal();
}

function closeModal() {
  modal = null;
  lastDragY = null;
}

function resetData() {
  unlocked = new Set();
  totalStones = 0;
  tutorialSeen = false;
  settings = { lang: api.platform.name === "crazygames" ? "en" : defaultLang(), sfx: true, music: true, haptics: true };
  api.save("ach", "[]");
  api.save("total", 0);
  api.save("tutorial", "0");
  api.resetBest();
  saveSettings();
}

function drawModal(g) {
  g.fillStyle = "rgba(3,8,16,0.65)";
  g.fillRect(0, 0, W, H);
  const f = modalFrame();
  panel(g, f.x, f.y, f.w, f.h);

  if (modal === "settings") return drawSettings(g, f);
  if (modal === "reset") return drawReset(g, f);

  const title = modal === "katha" ? t("kathaTitle") : t("achievements");
  fitText(g, title, W / 2, f.y + 70, 38, f.w - 60, C.textGold);

  // scrollable content
  const top = f.y + 120;
  const bottom = f.y + f.h - 140;
  g.save();
  g.beginPath();
  g.rect(f.x, top, f.w, bottom - top);
  g.clip();
  const contentH = modal === "katha" ? drawKatha(g, f, top - scroll) : drawAchievements(g, f, top - scroll);
  g.restore();
  scrollMax = Math.max(0, contentH - (bottom - top));
  if (scrollMax > 0 && scroll < scrollMax - 4) {
    // hint that there is more below
    const fade = g.createLinearGradient(0, bottom - 60, 0, bottom);
    fade.addColorStop(0, "rgba(13,31,56,0)");
    fade.addColorStop(1, "rgba(13,31,56,0.95)");
    g.fillStyle = fade;
    g.fillRect(f.x + 4, bottom - 60, f.w - 8, 60);
  }

  const close = { x: f.x + 40, y: f.y + f.h - 120, w: f.w - 80, h: 88 };
  primaryButton(g, close, modal === "katha" ? t("kathaClose") : t("done"));
}

function drawKatha(g, f, y0) {
  const x = f.x + 40;
  const w = f.w - 80;
  let y = y0;
  const para = (str, size, color, weight = 500, lh = 1.5) => {
    for (const line of wrap(g, str, w, size, weight)) {
      if (line) text(g, line, x, y + size * 0.7, size, color, { align: "left", weight });
      y += size * lh;
    }
  };
  para(t("kathaBody"), 25, C.textSoft);
  y += 24;
  para(t("howToTitle"), 28, C.textGold, 700);
  y += 6;
  para(t("howToBody"), 25, C.textSoft);
  y += 24;
  para(t("disclaimer"), 20, "rgba(226,232,240,0.6)", 500, 1.45);
  return y - y0 + 10;
}

function drawAchievements(g, f, y0) {
  const x = f.x + 30;
  const w = f.w - 60;
  const rowH = 112;
  ACHIEVEMENTS.forEach((id, i) => {
    const y = y0 + i * (rowH + 12);
    const got = unlocked.has(id);
    roundRect(g, x, y, w, rowH, 24);
    g.fillStyle = got ? "rgba(255,111,0,0.18)" : "rgba(255,255,255,0.06)";
    g.fill();
    g.strokeStyle = got ? "rgba(255,213,79,0.6)" : "rgba(255,255,255,0.12)";
    g.lineWidth = 2;
    g.stroke();
    iconCrown(g, x + 50, y + rowH / 2, 44, got ? C.gold : "rgba(255,255,255,0.3)");
    const [title, desc] = t("ach")[id];
    fitText(g, title, x + 100, y + 38, 28, w - 120, got ? "#fff" : "rgba(255,255,255,0.7)", { align: "left" });
    fitText(g, got ? desc : `${t("locked")} · ${desc}`, x + 100, y + 78, 21, w - 120, got ? C.textSoft : "rgba(226,232,240,0.55)", { align: "left", weight: 500 });
  });
  return ACHIEVEMENTS.length * (rowH + 12);
}

function settingsLayout(f) {
  const x = f.x + 40;
  const w = f.w - 80;
  const segW = (w - 16) / 2;
  const row = (i) => f.y + 270 + i * 100;
  return {
    hi: { x, y: f.y + 150, w: segW, h: 76 },
    en: { x: x + segW + 16, y: f.y + 150, w: segW, h: 76 },
    sfx: { x: x + w - 92, y: row(0), w: 92, h: 50, label: t("soundEffects") },
    music: { x: x + w - 92, y: row(1), w: 92, h: 50, label: t("music") },
    haptics: { x: x + w - 92, y: row(2), w: 92, h: 50, label: t("haptics") },
    reset: { x, y: row(3) - 6, w, h: 64 },
    x,
    w,
  };
}

function drawSettings(g, f) {
  const L = settingsLayout(f);
  text(g, t("settings"), W / 2, f.y + 64, 38, C.textGold);
  text(g, t("language"), L.x, f.y + 124, 24, C.textSoft, { align: "left", weight: 500 });
  for (const [box, label, on] of [
    [L.hi, "हिन्दी", settings.lang === "hi"],
    [L.en, "English", settings.lang === "en"],
  ]) {
    roundRect(g, box.x, box.y, box.w, box.h, 24);
    g.fillStyle = on ? C.saffron : "rgba(255,255,255,0.08)";
    g.fill();
    g.strokeStyle = on ? C.gold : "rgba(255,255,255,0.2)";
    g.lineWidth = 2;
    g.stroke();
    text(g, label, box.x + box.w / 2, box.y + box.h / 2 + 2, 30, "#fff");
  }
  for (const [box, on] of [
    [L.sfx, settings.sfx],
    [L.music, settings.music],
    [L.haptics, settings.haptics],
  ]) {
    text(g, box.label, L.x, box.y + 27, 28, "#fff", { align: "left" });
    toggle(g, box.x, box.y, on);
  }
  text(g, t("resetData"), L.x, L.reset.y + 32, 24, "#ff8a80", { align: "left", weight: 500 });
  const close = { x: f.x + 40, y: f.y + f.h - 120, w: f.w - 80, h: 88 };
  primaryButton(g, close, t("done"));
}

function resetLayout(f) {
  const bw = (f.w - 100) / 2;
  return {
    cancel: { x: f.x + 40, y: f.y + f.h - 120, w: bw, h: 84 },
    confirm: { x: f.x + 60 + bw, y: f.y + f.h - 120, w: bw, h: 84 },
  };
}

function drawReset(g, f) {
  text(g, t("resetTitle"), W / 2, f.y + 70, 36, C.textGold);
  wrap(g, t("resetBody"), f.w - 80, 26, 500).forEach((line, i) =>
    text(g, line, W / 2, f.y + 140 + i * 40, 26, C.textSoft, { weight: 500 })
  );
  const L = resetLayout(f);
  secondaryButton(g, L.cancel, t("cancel"));
  roundRect(g, L.confirm.x, L.confirm.y, L.confirm.w, L.confirm.h, 42);
  g.fillStyle = C.sindoor;
  g.fill();
  text(g, t("resetConfirm"), L.confirm.x + L.confirm.w / 2, L.confirm.y + L.confirm.h / 2 + 2, 30, "#fff");
}

// ============================================================================
//  pause + game over layouts
// ============================================================================
function pauseLayout() {
  const w = 560;
  const h = 470;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  return {
    x, y, w, h,
    resume: { x: x + 40, y: y + 140, w: w - 80, h: 88 },
    restart: { x: x + 40, y: y + 248, w: w - 80, h: 88 },
    menu: { x: x + 40, y: y + 360, w: w - 80, h: 70 },
  };
}

function gameOverLayout(info) {
  const score = info.score;
  const reached = score >= LAP;
  const remaining = Math.max(0, LAP - score);
  const near = remaining >= 1 && remaining <= NEAR_LANKA;
  const x = 50;
  const w = W - 100;
  const items = [];
  let y = 0;
  const g = measure;
  const add = (h, draw) => {
    const top = y;
    items.push({ draw: (ctx) => draw(ctx, top) });
    y += h;
    return top;
  };

  add(40, () => {});
  add(70, (ctx, top) => iconCrown(ctx, W / 2, L.y + top + 32, 60));
  add(70, (ctx, top) =>
    fitText(ctx, reached ? t("lankaReached") : t("setuUnfinished"), W / 2, L.y + top + 34, 46, w - 60, reached ? C.gold : "#ff7b6e")
  );
  if (reached) {
    const lines = wrap(g, t("lankaReachedBody"), w - 80, 26, 500);
    add(lines.length * 38 + 10, (ctx, top) =>
      lines.forEach((l, i) => text(ctx, l, W / 2, L.y + top + 20 + i * 38, 26, C.textSoft, { weight: 500 }))
    );
  } else if (near) {
    const lines = wrap(g, t("nearLanka", remaining), w - 80, 32, 700);
    add(lines.length * 44 + 10, (ctx, top) =>
      lines.forEach((l, i) => text(ctx, l, W / 2, L.y + top + 22 + i * 44, 32, C.gold))
    );
  } else {
    add(44, (ctx, top) => text(ctx, t("setuUnfinishedBody"), W / 2, L.y + top + 20, 26, C.textSoft, { weight: 500 }));
    add(48, (ctx, top) => text(ctx, t("stonesFromLanka", remaining), W / 2, L.y + top + 22, 28, C.textGold));
  }
  if (info.newBest && score > 0) {
    add(76, (ctx, top) => {
      ctx.font = font(28, 800);
      const bw = ctx.measureText(t("newRecord")).width + 60;
      roundRect(ctx, W / 2 - bw / 2, L.y + top + 8, bw, 56, 28);
      ctx.fillStyle = C.gold;
      ctx.fill();
      text(ctx, t("newRecord"), W / 2, L.y + top + 38, 28, "#3b2a20");
    });
  }
  add(60, (ctx, top) => text(ctx, t("stonesCollected", score), W / 2, L.y + top + 30, 30, "#fff"));
  add(150, (ctx, top) => {
    const bw = (w - 100) / 2;
    [
      [t("best"), String(info.best)],
      [t("maxCombo"), `${maxCombo}x`],
    ].forEach(([label, value], i) => {
      const bx = x + 40 + i * (bw + 20);
      roundRect(ctx, bx, L.y + top + 14, bw, 120, 24);
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,213,79,0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
      fitText(ctx, label, bx + bw / 2, L.y + top + 50, 24, bw - 20, C.textGold, { weight: 500 });
      text(ctx, value, bx + bw / 2, L.y + top + 96, 40, "#fff");
    });
  });
  let reviveTop = null;
  if (info.canRevive) {
    reviveTop = add(110, (ctx, top) => primaryButton(ctx, { x: x + 40, y: L.y + top + 10, w: w - 80, h: 88 }, t("continueAd")));
  }
  const replayTop = add(170, (ctx, top) => {
    const img = api.img.replay;
    const s = 140 + 6 * Math.sin(clock * 4);
    if (img) ctx.drawImage(img, W / 2 - s / 2, L.y + top + 85 - s / 2, s, s);
  });
  const menuTop = add(80, (ctx, top) => {
    text(ctx, t("returnMenu"), W / 2, L.y + top + 36, 26, C.textSoft, { weight: 500 });
  });
  add(20, () => {});

  const L = { x, w, h: y, y: Math.max(40, (H - y) / 2), items };
  L.replay = { x: W / 2 - 80, y: L.y + replayTop + 5, w: 160, h: 160 };
  L.menu = { x: x + 40, y: L.y + menuTop, w: w - 80, h: 72 };
  if (reviveTop !== null) L.revive = { x: x + 40, y: L.y + reviveTop + 10, w: w - 80, h: 88 };
  return L;
}

// ---- buttons --------------------------------------------------------------------
function primaryButton(g, b, label) {
  roundRect(g, b.x, b.y, b.w, b.h, b.h / 2);
  const gr = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  gr.addColorStop(0, C.saffronLight);
  gr.addColorStop(1, C.saffron);
  g.fillStyle = gr;
  g.fill();
  fitText(g, label, b.x + b.w / 2, b.y + b.h / 2 + 2, 32, b.w - 40, "#2b1600");
}
function secondaryButton(g, b, label) {
  roundRect(g, b.x, b.y, b.w, b.h, b.h / 2);
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fill();
  g.strokeStyle = "rgba(255,213,79,0.6)";
  g.lineWidth = 2;
  g.stroke();
  fitText(g, label, b.x + b.w / 2, b.y + b.h / 2 + 2, 30, b.w - 40, "#fff");
}

async function loadFont(url, weight) {
  try {
    const f = new FontFace("Poppins", `url(${url})`, { weight });
    await f.load();
    document.fonts.add(f);
  } catch (e) {
    console.warn("[font] could not load", url);
  }
}
