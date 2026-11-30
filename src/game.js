// ============================================================================
//  RAM SETU — tap the floating "राम" stones before they sink, and build the
//  bridge from Rameswaram to Lanka. Every 100 stones reaches Lanka once.
//
//  Controls: tap a stone, or press A S D F (also J K L ; or 1 2 3 4) for its lane.
// ============================================================================

const LANES = 4;
const LANE_W = 180; // 720 / 4
const STONE_W = 164;
const STONE_H = 95;
const WATER_Y = 1050; // a stone whose middle passes this line sinks -> game over
const GAP = 270; // vertical space between stones
const TO_LANKA = 100; // stones needed to reach Lanka

const LANE_KEYS = [
  ["a", "A", "j", "J", "1"],
  ["s", "S", "k", "K", "2"],
  ["d", "D", "l", "L", "3"],
  ["f", "F", ";", "4"],
];

let stones, distSinceSpawn, lastLane, speed, sinking, booted = false;

function laneX(lane) {
  return lane * LANE_W + LANE_W / 2;
}

export default {
  async load(api) {
    await Promise.all([
      api.loadImage("stone", "assets/stone.png"),
      api.loadImage("logo", "assets/logo.png"),
      api.loadSound("bgm", "assets/bgm.mp3"),
      api.loadSound("start", "assets/start.mp3"),
      api.loadSound("over", "assets/over.mp3"),
    ]);
  },

  reset(api) {
    stones = [];
    distSinceSpawn = GAP; // spawn the first stone straight away
    lastLane = -1;
    speed = 360;
    sinking = null;
    api.music("bgm", 0.45); // starts after the player's first tap (browser rule)
    if (booted) api.sfx("start", 0.8);
    booted = true;
  },

  update(dt, input, api) {
    // --- speed goes up with every stone collected ---
    speed = Math.min(1150, 360 + api.score * 6);

    // --- spawn: one stone every GAP pixels, never twice in the same lane ---
    distSinceSpawn += speed * dt;
    if (distSinceSpawn >= GAP) {
      distSinceSpawn -= GAP;
      let lane;
      do lane = api.randInt(0, LANES - 1);
      while (lane === lastLane);
      lastLane = lane;
      stones.push({ lane, x: laneX(lane), y: -STONE_H, state: "fall", t: 0, wobble: api.rand(0, 6) });
    }

    // --- input: tap on a stone, or the lane's key ---
    // several lanes can be hit in the same frame (two fingers, two keys)
    const hits = [];
    if (input.tapped && !input._keyTap) hits.push({ lane: Math.floor(input.x / LANE_W), y: input.y });
    LANE_KEYS.forEach((keys, i) => {
      if (keys.some((k) => input.pressed(k))) hits.push({ lane: i, y: null });
    });
    for (const hit of hits) {
      if (hit.lane < 0 || hit.lane >= LANES) continue;
      // the lowest falling stone in that lane (closest to sinking)
      let target = null;
      for (const s of stones) {
        if (s.state !== "fall" || s.lane !== hit.lane) continue;
        // a finger must land on (or close to) the stone; a key always takes the lowest one
        if (hit.y !== null && Math.abs(hit.y - s.y) > STONE_H / 2 + 60) continue;
        if (!target || s.y > target.y) target = s;
      }
      if (target) collect(target, api);
    }

    // --- move stones; a missed stone sinks and ends the run ---
    for (let i = stones.length - 1; i >= 0; i--) {
      const s = stones[i];
      s.t += dt;
      if (s.state === "fall") {
        s.y += speed * dt;
        if (s.y > WATER_Y) {
          s.state = "sink";
          sinking = s;
          api.sfx("over", 0.9);
          api.shake(20, 0.4);
          api.burst(s.x, WATER_Y, "#9fd8ff", 30, 520);
          api.gameOver();
          return;
        }
      } else if (s.state === "got" && s.t > 0.3) {
        stones.splice(i, 1);
      }
    }
  },

  draw(g, api) {
    const now = performance.now() / 1000;

    // sea
    const sea = g.createLinearGradient(0, 0, 0, api.H);
    sea.addColorStop(0, "#0b2a4a");
    sea.addColorStop(0.6, "#11598c");
    sea.addColorStop(1, "#1d86b8");
    g.fillStyle = sea;
    g.fillRect(0, 0, api.W, api.H);

    // gentle waves
    g.strokeStyle = "rgba(255,255,255,0.08)";
    g.lineWidth = 4;
    for (let row = 0; row < 14; row++) {
      const y = row * 90 + 40;
      g.beginPath();
      for (let x = 0; x <= api.W; x += 20) {
        g.lineTo(x, y + Math.sin(x / 60 + now * 1.5 + row) * 8);
      }
      g.stroke();
    }

    // lane guides
    g.strokeStyle = "rgba(255,255,255,0.07)";
    g.lineWidth = 2;
    for (let i = 1; i < LANES; i++) {
      g.beginPath();
      g.moveTo(i * LANE_W, 0);
      g.lineTo(i * LANE_W, WATER_Y + STONE_H / 2);
      g.stroke();
    }

    // danger line: stones must be tapped before they reach it
    g.strokeStyle = "rgba(255,120,120,0.45)";
    g.setLineDash([18, 14]);
    g.beginPath();
    g.moveTo(0, WATER_Y + STONE_H / 2);
    g.lineTo(api.W, WATER_Y + STONE_H / 2);
    g.stroke();
    g.setLineDash([]);

    // stones
    const img = api.img.stone;
    for (const s of stones) {
      let w = STONE_W;
      let h = STONE_H;
      let alpha = 1;
      let y = s.y;
      if (s.state === "fall") {
        y += Math.sin(now * 3 + s.wobble) * 4; // floating bob
      } else if (s.state === "got") {
        const k = s.t / 0.3;
        w *= 1 + k * 0.4;
        h *= 1 + k * 0.4;
        alpha = 1 - k;
      } else if (s.state === "sink") {
        alpha = 0.6;
      }
      g.globalAlpha = Math.max(0, alpha);
      if (img) g.drawImage(img, s.x - w / 2, y - h / 2, w, h);
      g.globalAlpha = 1;
    }

    drawBridge(g, api, now);

    // progress under the score
    if (stones.length || api.score) {
      const lankas = Math.floor(api.score / TO_LANKA);
      const left = TO_LANKA - (api.score % TO_LANKA);
      api.text(
        lankas ? `Lanka ×${lankas} · ${left} to go` : `${left} stones to Lanka`,
        api.W / 2,
        190,
        30,
        "#ffe9a8"
      );
    }
  },

  // After a "continue" ad: clear the stones that were about to sink.
  revive(api) {
    stones = stones.filter((s) => s.state === "fall" && s.y < api.H * 0.4);
    sinking = null;
  },

  drawTitle(g, api, y) {
    const logo = api.img.logo;
    if (logo) {
      const w = 500;
      const h = (logo.height / logo.width) * w;
      g.drawImage(logo, (api.W - w) / 2, y - h / 2 - 40, w, h);
    } else {
      api.text("Ram Setu", api.W / 2, y, 92, "#ffcc33");
    }
    api.text("Tap the stones before they sink!", api.W / 2, api.H * 0.5, 34, "#ffe9a8");
  },
};

function collect(s, api) {
  s.state = "got";
  s.t = 0;
  api.addScore(1);
  api.sfx("point", 0.8);
  api.burst(s.x, s.y, "#c9b79c", 14, 320);
  api.floatText(s.x, s.y - 50, "+1", "#ffe9a8", 44);
  if (api.score % TO_LANKA === 0) {
    api.floatText(api.W / 2, api.H * 0.42, "Lanka reached!", "#ffcc33", 72);
    api.burst(api.W / 2, api.H * 0.42, "#ffcc33", 60, 700);
    api.sfx("powerup");
    api.platform.happytime();
  }
}

// Bottom strip: the bridge grows from Rameswaram (left) to Lanka (right).
function drawBridge(g, api, now) {
  const top = 1150;
  // shore sand on both sides
  g.fillStyle = "#e7c98f";
  g.beginPath();
  g.ellipse(-20, api.H, 170, 150, 0, 0, Math.PI * 2);
  g.ellipse(api.W + 20, api.H, 170, 150, 0, 0, Math.PI * 2);
  g.fill();
  api.text("Rameswaram", 85, top + 85, 22, "#5a3b12");
  api.text("Lanka", api.W - 75, top + 85, 24, "#5a3b12");

  // stones laid so far on this stretch
  const start = 140;
  const end = api.W - 140;
  const slots = 12;
  const laid = Math.floor(((api.score % TO_LANKA) / TO_LANKA) * slots);
  const step = (end - start) / slots;
  const img = api.img.stone;
  for (let i = 0; i < slots; i++) {
    const x = start + i * step + step / 2;
    const y = top + 40 + Math.sin(now * 2 + i) * 2;
    if (i < laid && img) {
      g.drawImage(img, x - 22, y - 13, 44, 26);
    } else {
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.fillRect(x - 18, y - 4, 36, 8);
    }
  }
}
