// Ram Setu settings
export default {
  id: "ram-setu",
  title: "Ram Setu",
  studio: "monke.studio",
  showCredit: true,

  width: 720,
  height: 1280,
  background: "transparent", // the 3D sea (src/rs/scene3d.js) is drawn behind the game canvas

  interstitialEveryNRuns: 3,
  minSecondsBetweenAds: 90,
  allowRevive: true,
  skipMenuOn: ["crazygames"], // CrazyGames wants players to land straight in gameplay
  showMuteButton: false, // sound is in the game's own Settings

  ui: {
    font: "Poppins, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    text: "#ffffff",
    accent: "#ffd54f",
    dim: "rgba(3,8,16,0.6)",
  },
};
