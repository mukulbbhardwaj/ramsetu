// Sound with zero setup. Uses Web Audio so taps feel instant on phones.
//   audio.sfx("tap")                  -> built-in synth sounds: tap, point, hit, powerup
//   await audio.load("jump", "assets/jump.mp3"); audio.sfx("jump")
//   await audio.load("bgm", "assets/bgm.mp3");   audio.music("bgm")
// Keep music files small (mono, ~64 kbps mp3) — they are the heaviest part of most web games.

let ctx = null;
let master = null;
let sfxBus = null; // sound effects go here
let musicBus = null; // music goes here, so each can be switched off on its own
let musicNode = null;
let musicName = null;
let unlocked = false; // browsers only allow sound after the first tap
const buffers = {};

const state = {
  userMuted: false, // the player's mute button
  platformMuted: false, // YouTube's audio setting
  paused: false, // pause / ads
  sfxOn: true, // game settings: sound effects
  musicOn: true, // game settings: music
};

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus.connect(master);
  apply();
  return ctx;
}

function apply() {
  if (!master) return;
  const silent = state.userMuted || state.platformMuted || state.paused;
  master.gain.setTargetAtTime(silent ? 0 : 1, ctx.currentTime, 0.02);
  sfxBus.gain.setTargetAtTime(state.sfxOn ? 1 : 0, ctx.currentTime, 0.02);
  musicBus.gain.setTargetAtTime(state.musicOn ? 1 : 0, ctx.currentTime, 0.02);
  if (state.paused) ctx.suspend?.();
  else if (unlocked) ctx.resume?.();
}

// Built-in sounds so a new game makes noise before it has any assets.
const synths = {
  tap: [{ type: "square", from: 520, to: 680, dur: 0.06, vol: 0.12 }],
  point: [
    { type: "triangle", from: 880, to: 880, dur: 0.07, vol: 0.2 },
    { type: "triangle", from: 1320, to: 1320, dur: 0.1, vol: 0.2, delay: 0.07 },
  ],
  hit: [{ type: "sawtooth", from: 220, to: 50, dur: 0.35, vol: 0.25 }],
  powerup: [{ type: "square", from: 300, to: 1200, dur: 0.3, vol: 0.12 }],
};

function playSynth(parts, rate = 1) {
  const t0 = ctx.currentTime;
  for (const p of parts) {
    const start = t0 + (p.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(p.from * rate, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(p.to * rate, 1), start + p.dur);
    g.gain.setValueAtTime(p.vol, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + p.dur);
    osc.connect(g).connect(sfxBus);
    osc.start(start);
    osc.stop(start + p.dur + 0.02);
  }
}

const audio = {
  // Browsers only allow sound after the first tap; the engine calls this on input.
  unlock() {
    unlocked = true;
    ensureCtx();
    if (ctx && ctx.state === "suspended" && !state.paused) ctx.resume();
  },

  async load(name, url) {
    if (!ensureCtx()) return;
    try {
      const res = await fetch(url);
      const data = await res.arrayBuffer();
      buffers[name] = await ctx.decodeAudioData(data);
    } catch (e) {
      console.warn("[audio] could not load", url, e);
    }
  },

  // rate > 1 plays higher (e.g. rising pitch with a combo)
  sfx(name, volume = 1, rate = 1) {
    if (!ensureCtx() || state.paused || !state.sfxOn) return;
    if (buffers[name]) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = volume;
      src.buffer = buffers[name];
      src.playbackRate.value = rate;
      src.connect(g).connect(sfxBus);
      src.start();
    } else if (synths[name]) {
      playSynth(synths[name], rate);
    }
  },

  music(name, volume = 0.5) {
    if (!ensureCtx() || musicName === name) return;
    audio.stopMusic();
    if (!buffers[name]) return;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = volume;
    src.buffer = buffers[name];
    src.loop = true;
    src.connect(g).connect(musicBus);
    src.start();
    musicNode = src;
    musicName = name;
  },

  stopMusic() {
    if (musicNode) {
      try {
        musicNode.stop();
      } catch (e) {}
    }
    musicNode = null;
    musicName = null;
  },

  get muted() {
    return state.userMuted;
  },
  setMuted(v) {
    state.userMuted = v;
    apply();
  },
  setPlatformMuted(v) {
    state.platformMuted = v;
    apply();
  },
  setSfxOn(v) {
    state.sfxOn = v;
    apply();
  },
  setMusicOn(v) {
    state.musicOn = v;
    apply();
  },
  setPaused(v) {
    state.paused = v;
    apply();
  },
};

export default audio;
