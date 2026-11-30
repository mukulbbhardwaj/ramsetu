// Per-game settings. Change these for every new game.
export default {
  id: "ram-setu", // used as the save key, keep it unique per game
  title: "Ram Setu",

  // The game is drawn on a fixed "logical" screen and scaled to fit any device.
  // Portrait (720x1280) suits phones and Shorts clips. Use 1280x720 for landscape games.
  width: 720,
  height: 1280,
  background: "#0b2a4a", // colour around the game area on screens with a different shape

  // Ads (only shown on portals that support them)
  interstitialEveryNRuns: 3, // show a break ad after every N-th game over...
  minSecondsBetweenAds: 90, // ...but never more often than this
  allowRevive: true, // offer "watch an ad to continue" once per run

  // Theme for the built-in menu / game-over screens
  ui: {
    font: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    text: "#ffffff",
    accent: "#ffcc33",
    dim: "rgba(0,0,0,0.6)",
  },
};
