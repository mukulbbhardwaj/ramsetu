// One interface for every place the game runs:
//   "youtube"    -> YouTube Playables (ytgame SDK)
//   "crazygames" -> CrazyGames (SDK v3)
//   "web"        -> your own site, itch.io, local testing (no ads)
// The game never talks to an SDK directly, only to this file.

const listeners = { pause: [], resume: [], audio: [] };
const emit = (type, ...args) => listeners[type].forEach((cb) => cb(...args));

let name = "web";
let cg = null; // CrazyGames SDK
let yt = null; // ytgame
let ytSave = {}; // YouTube saves one string, so all keys live in one object
let adPlaying = false;

function safe(fn) {
  try {
    return fn();
  } catch (e) {
    console.warn("[platform]", e);
  }
}

async function init() {
  if (typeof ytgame !== "undefined" && window.ytgame.IN_PLAYABLES_ENV) {
    name = "youtube";
    yt = window.ytgame;
    yt.system.onPause(() => emit("pause"));
    yt.system.onResume(() => emit("resume"));
    yt.system.onAudioEnabledChange((on) => emit("audio", on));
    try {
      const raw = await yt.game.loadData();
      ytSave = raw ? JSON.parse(raw) : {};
    } catch (e) {
      ytSave = {};
    }
  } else if (window.CrazyGames && window.CrazyGames.SDK) {
    try {
      await window.CrazyGames.SDK.init();
      if (window.CrazyGames.SDK.environment !== "disabled") {
        name = "crazygames";
        cg = window.CrazyGames.SDK;
        // CrazyGames' own "mute audio" setting overrides the game's sound settings
        safe(() =>
          cg.game.addSettingsChangeListener((s) => emit("audio", !(s && s.muteAudio)))
        );
      }
    } catch (e) {
      console.warn("[platform] CrazyGames init failed", e);
    }
  }

  // Pause when the tab or app goes to the background (all platforms).
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) emit("pause");
    else if (!adPlaying) emit("resume");
  });

  console.log("[platform] running on:", name);
  return name;
}

const platform = {
  init,
  get name() {
    return name;
  },
  get hasAds() {
    // a build can switch ads off (e.g. CrazyGames Basic Launch, where ads aren't allowed)
    if (window.__MONKE_NO_ADS__) return false;
    return name === "youtube" || name === "crazygames";
  },
  get adPlaying() {
    return adPlaying;
  },

  on(type, cb) {
    listeners[type].push(cb);
  },

  // Audio setting the platform wants (YouTube can mute the game itself).
  audioAllowed() {
    if (yt) return safe(() => yt.system.isAudioEnabled()) !== false;
    if (cg) return !safe(() => cg.game.settings && cg.game.settings.muteAudio);
    return true;
  },

  // ---- lifecycle -------------------------------------------------------
  loadingStart() {
    if (cg) safe(() => cg.game.loadingStart());
  },
  loadingStop() {
    if (cg) safe(() => cg.game.loadingStop());
  },
  firstFrameReady() {
    if (yt) safe(() => yt.game.firstFrameReady());
  },
  gameReady() {
    if (yt) safe(() => yt.game.gameReady());
  },
  gameplayStart() {
    if (cg) safe(() => cg.game.gameplayStart());
  },
  gameplayStop() {
    if (cg) safe(() => cg.game.gameplayStop());
  },
  happytime() {
    if (cg) safe(() => cg.game.happytime());
  },
  sendScore(value) {
    if (yt) safe(() => yt.engagement.sendScore({ value: Math.floor(value) }).catch(() => {}));
  },

  // ---- ads -------------------------------------------------------------
  // Both resolve when the game can carry on. The engine pauses and mutes around them.
  async showInterstitial() {
    if (!platform.hasAds || adPlaying) return;
    adPlaying = true;
    emit("pause");
    try {
      if (yt) {
        await yt.ads.requestInterstitialAd();
      } else if (cg) {
        await new Promise((resolve) => {
          cg.ad.requestAd("midgame", { adStarted() {}, adFinished: resolve, adError: resolve });
        });
      }
    } catch (e) {
      console.warn("[platform] interstitial failed", e);
    }
    adPlaying = false;
    emit("resume");
  },

  // Resolves true only if the player watched the whole ad.
  async showRewarded(rewardId = "revive") {
    if (!platform.hasAds || adPlaying) return false;
    adPlaying = true;
    emit("pause");
    let rewarded = false;
    try {
      if (yt) {
        rewarded = await yt.ads.requestRewardedAd(rewardId);
      } else if (cg) {
        rewarded = await new Promise((resolve) => {
          cg.ad.requestAd("rewarded", {
            adStarted() {},
            adFinished: () => resolve(true),
            adError: () => resolve(false),
          });
        });
      }
    } catch (e) {
      console.warn("[platform] rewarded failed", e);
    }
    adPlaying = false;
    emit("resume");
    return !!rewarded;
  },

  // ---- saves -----------------------------------------------------------
  load(key) {
    if (yt) return ytSave[key] ?? null;
    if (cg) {
      const v = safe(() => cg.data.getItem(key));
      if (v !== undefined) return v;
    }
    return safe(() => localStorage.getItem(key)) ?? null;
  },
  save(key, value) {
    value = String(value);
    if (yt) {
      ytSave[key] = value;
      safe(() => yt.game.saveData(JSON.stringify(ytSave)).catch(() => {}));
      return;
    }
    if (cg) {
      safe(() => cg.data.setItem(key, value));
      return;
    }
    safe(() => localStorage.setItem(key, value));
  },
};

export default platform;
