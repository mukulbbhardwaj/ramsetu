// The five days of the Setu (Valmiki, Yuddha Kanda), their skies and difficulty.
// Ported from the Android app (SetuStage.kt, OceanBackground.kt).
import { C, hexToRgba, rgba, mix } from "./ui.js";

export const LAP = 170; // stones from Rameswaram to Lanka
export const NEAR_LANKA = 25; // "so close!" range on the game-over screen

// minScore for each stage: Day 1..5, then the onward Yatra
export const STAGES = [0, 20, 50, 85, 125, 170];
export const stageFor = (score) => {
  let s = 0;
  STAGES.forEach((min, i) => {
    if (score >= min) s = i;
  });
  return s;
};

// Spawn interval and fall time (top to bottom) ease in between these scores.
const KEYS = [
  [0, 900, 2800],
  [20, 780, 2300],
  [50, 640, 1900],
  [85, 520, 1600],
  [125, 430, 1350],
  [170, 380, 1200],
  [300, 320, 1050],
];
export function difficulty(score) {
  if (score <= 0) return { spawnMs: KEYS[0][1], fallMs: KEYS[0][2] };
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [s0, sp0, f0] = KEYS[i];
    const [s1, sp1, f1] = KEYS[i + 1];
    if (score < s1) {
      const t = (score - s0) / (s1 - s0);
      return { spawnMs: sp0 + (sp1 - sp0) * t, fallMs: f0 + (f1 - f0) * t };
    }
  }
  const last = KEYS[KEYS.length - 1];
  return { spawnMs: last[1], fallMs: last[2] };
}

export const allowsDoubleSpawn = (stage) => stage >= 2; // Day 3+
export const allowsBob = (stage) => stage >= 3; // Day 4+

const h = hexToRgba;
const PALETTES = [
  // Day 1: sunset
  { skyTop: h(C.sunset, 0.9), skyMid: h(C.sand, 0.45), navy: h(C.oceanNavy), deep: h(C.oceanDeep), wave: h(C.oceanSurface, 0.85), foam: 0.22, sunY: 0.22, sun: 0.35, amp: 0.85, lightning: false, stars: false },
  // Day 2
  { skyTop: h(C.sunset, 0.55), skyMid: h(C.oceanNavy, 0.35), navy: h(C.oceanNavy), deep: h(C.oceanDeep), wave: h(C.oceanSurface, 1), foam: 0.28, sunY: 0.18, sun: 0.45, amp: 1, lightning: false, stars: false },
  // Day 3: dusk
  { skyTop: h(C.oceanNavy, 0.7), skyMid: h("#e65100", 0.25), navy: h("#102848"), deep: h(C.oceanDeep), wave: h(C.oceanSurface, 0.9), foam: 0.32, sunY: 0.2, sun: 0.28, amp: 1.15, lightning: false, stars: false },
  // Day 4: storm
  { skyTop: h("#2a1a3d"), skyMid: h("#e65100", 0.35), navy: h("#0a1628"), deep: h("#050a14"), wave: h(C.oceanSurface, 0.75), foam: 0.38, sunY: 0.28, sun: 0.15, amp: 1.25, lightning: true, stars: false },
  // Day 5 + Yatra: starry night
  { skyTop: h("#1a1030"), skyMid: h("#2d1b4e"), navy: h("#081428"), deep: h("#030810"), wave: h(C.oceanSurface, 0.65), foam: 0.3, sunY: 0.15, sun: 0.55, amp: 1.05, lightning: false, stars: true },
];
export const paletteFor = (stage) => PALETTES[Math.min(stage, 4)];

// The sky blends smoothly to the next stage's colours.
export function createSky() {
  const cur = JSON.parse(JSON.stringify(PALETTES[0]));
  return {
    cur,
    snap(stage) {
      Object.assign(cur, JSON.parse(JSON.stringify(paletteFor(stage))));
    },
    update(dt, stage) {
      const target = paletteFor(stage);
      const k = Math.min(1, dt * 2.5);
      for (const key of ["skyTop", "skyMid", "navy", "deep", "wave"]) cur[key] = mix(cur[key], target[key], k);
      for (const key of ["foam", "sunY", "sun", "amp"]) cur[key] += (target[key] - cur[key]) * k;
      cur.lightning = target.lightning;
      cur.stars = target.stars;
    },
  };
}

// Stars sit at fixed random spots.
const STARS = Array.from({ length: 48 }, (_, i) => {
  const r = (n) => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: r(i + 1), y: r(i + 101) * 0.42, size: 2.4 + (i % 3) * 2 };
});

export function drawOcean(g, W, H, p, time, reduceMotion = false) {
  const t1 = reduceMotion ? 0 : ((time / 3.5) % 1) * Math.PI * 2;
  const t2 = reduceMotion ? 0 : ((time / 2.4) % 1) * Math.PI * 2;

  // the base is always solid, the stage colours sit on top of it
  g.fillStyle = C.oceanDeep;
  g.fillRect(0, 0, W, H);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, rgba(p.skyTop));
  sky.addColorStop(0.33, rgba(p.skyMid));
  sky.addColorStop(0.66, rgba(p.navy));
  sky.addColorStop(1, rgba(p.deep));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // sun glow
  const sy = H * p.sunY;
  const glow = g.createRadialGradient(W / 2, sy, 0, W / 2, sy, W * 0.6);
  glow.addColorStop(0, `rgba(255,213,79,${(0.2 * p.sun).toFixed(3)})`);
  glow.addColorStop(1, "rgba(255,213,79,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  if (p.stars) {
    STARS.forEach((s, i) => {
      const tw = reduceMotion ? 0.5 : 0.35 + 0.25 * Math.sin(t1 + i);
      g.fillStyle = `rgba(255,224,130,${(tw * 0.85).toFixed(3)})`;
      g.beginPath();
      g.arc(s.x * W, s.y * H, s.size, 0, Math.PI * 2);
      g.fill();
    });
  }

  const wave = (base, amp, freq, phase, step, color, slope = 0) => {
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W + step; x += step) {
      g.lineTo(x, base + amp * p.amp * Math.sin(x * freq + phase) + slope * (x / W));
    }
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  const navy = [...p.navy];
  navy[3] = 0.65;
  wave(H * 0.45, 36, 0.0075, t1, 24, rgba(navy), H * 0.055);
  const surf = [...p.wave];
  surf[3] *= 0.7;
  wave(H * 0.62, 44, 0.01, -t2, 20, rgba(surf));
  wave(H * 0.78, 32, 0.014, t1 * 1.3, 16, `rgba(138,209,216,${p.foam.toFixed(3)})`);

  if (p.lightning && !reduceMotion && ((time / 4.2) % 1) > 0.92) {
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(0, 0, W, H);
  }
}

// Stone images tinted per stage (made once, reused every frame).
const TINTS = [null, ["multiply", "#f5f0e8"], ["multiply", "#d8cec4"], ["multiply", "#c4b8ae"], ["glow", "rgba(255,224,130,0.35)"]];
const tinted = {};
export function stoneImage(img, stage) {
  const i = Math.min(stage, 4);
  if (!img || !TINTS[i]) return img;
  if (tinted[i]) return tinted[i];
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0);
  const [mode, color] = TINTS[i];
  x.globalCompositeOperation = mode === "multiply" ? "multiply" : "source-atop";
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = "destination-in"; // keep the stone's shape
  x.drawImage(img, 0, 0);
  tinted[i] = c;
  return c;
}
