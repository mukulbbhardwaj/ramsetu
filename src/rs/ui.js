// Drawing helpers and colours for Ram Setu (matches the Android theme).

export const C = {
  saffron: "#ff6f00",
  saffronLight: "#ffb300",
  sindoor: "#d32f2f",
  gold: "#ffd54f",
  oceanDeep: "#071224",
  oceanNavy: "#0f2646",
  oceanSurface: "#1b4079",
  foam: "#8ad1d8",
  stone: "#6b5b52",
  stoneLight: "#9e8e84",
  stoneDark: "#3e342f",
  sand: "#f4d06f",
  sunset: "#ff7a00",
  glow: "#ffe082",
  card: "rgba(13,31,56,0.92)",
  text: "#ffffff",
  textSoft: "#e2e8f0",
  textGold: "#ffe082",
  brown: "#4e3a2f",
};

const FONT = "Poppins, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function font(size, weight = 700) {
  return `${weight} ${size}px ${FONT}`;
}

export function text(g, str, x, y, size, color = C.text, opts = {}) {
  const { weight = 700, align = "center", baseline = "middle", stroke = 0, alpha = 1 } = opts;
  g.save();
  g.globalAlpha *= alpha;
  g.font = font(size, weight);
  g.textAlign = align;
  g.textBaseline = baseline;
  if (stroke) {
    g.lineJoin = "round";
    g.lineWidth = stroke;
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.strokeText(str, x, y);
  }
  g.fillStyle = color;
  g.fillText(str, x, y);
  g.restore();
}

// Shrinks the font until the text fits the width.
export function fitText(g, str, x, y, size, maxW, color, opts = {}) {
  let s = size;
  g.font = font(s, opts.weight || 700);
  while (s > 12 && g.measureText(str).width > maxW) {
    s -= 1;
    g.font = font(s, opts.weight || 700);
  }
  text(g, str, x, y, s, color, opts);
}

// Splits text into lines that fit maxW. "\n" starts a new line, "\n\n" a paragraph.
export function wrap(g, str, maxW, size, weight = 500) {
  g.font = font(size, weight);
  const lines = [];
  for (const para of str.split("\n")) {
    if (para.trim() === "") {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of para.split(" ")) {
      const test = line ? line + " " + word : word;
      if (g.measureText(test).width > maxW && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}

export function panel(g, x, y, w, h, r = 40, fill = C.card, border = "rgba(255,213,79,0.6)") {
  g.save();
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 30;
  roundRect(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  g.restore();
  roundRect(g, x, y, w, h, r);
  g.lineWidth = 2;
  g.strokeStyle = border;
  g.stroke();
}

// Granite-looking fill used for stone buttons, shore labels and the bridge.
export function granite(g, y, h) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, C.stoneLight);
  gr.addColorStop(0.5, C.stone);
  gr.addColorStop(1, C.stoneDark);
  return gr;
}

export function circleButton(g, x, y, r, fill = "rgba(7,18,36,0.75)") {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "rgba(255,213,79,0.5)";
  g.stroke();
}

// ---- tiny vector icons (no icon font needed) --------------------------------
export function iconCrown(g, x, y, s, color = C.gold) {
  g.save();
  g.translate(x, y);
  g.scale(s / 24, s / 24);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-11, 7);
  g.lineTo(-12, -6);
  g.lineTo(-5, 0);
  g.lineTo(0, -9);
  g.lineTo(5, 0);
  g.lineTo(12, -6);
  g.lineTo(11, 7);
  g.closePath();
  g.fill();
  g.fillRect(-11, 9, 22, 3);
  g.restore();
}

export function iconGear(g, x, y, s, color = C.gold) {
  g.save();
  g.translate(x, y);
  g.scale(s / 24, s / 24);
  g.fillStyle = color;
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i * Math.PI) / 4);
    g.fillRect(-2.5, -12, 5, 6);
    g.restore();
  }
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.oceanDeep;
  g.beginPath();
  g.arc(0, 0, 3.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function iconInfo(g, x, y, s, color = C.gold) {
  g.save();
  g.translate(x, y);
  g.scale(s / 24, s / 24);
  g.strokeStyle = color;
  g.lineWidth = 2.2;
  g.beginPath();
  g.arc(0, 0, 10, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = color;
  g.fillRect(-1.3, -2, 2.6, 8);
  g.beginPath();
  g.arc(0, -5.5, 1.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function iconPause(g, x, y, s, color = C.gold) {
  g.fillStyle = color;
  g.fillRect(x - s * 0.32, y - s * 0.4, s * 0.22, s * 0.8);
  g.fillRect(x + s * 0.1, y - s * 0.4, s * 0.22, s * 0.8);
}

// On/off switch; returns its box for tap testing.
export function toggle(g, x, y, on) {
  const w = 92;
  const h = 50;
  roundRect(g, x, y, w, h, h / 2);
  g.fillStyle = on ? C.saffron : "rgba(255,255,255,0.18)";
  g.fill();
  g.beginPath();
  g.arc(on ? x + w - h / 2 : x + h / 2, y + h / 2, h / 2 - 6, 0, Math.PI * 2);
  g.fillStyle = "#fff";
  g.fill();
  return { x, y, w, h };
}

export function inBox(input, b, pad = 0) {
  return (
    input.tapped &&
    !input._keyTap &&
    input.x >= b.x - pad &&
    input.x <= b.x + b.w + pad &&
    input.y >= b.y - pad &&
    input.y <= b.y + b.h + pad
  );
}

export function inCircle(input, x, y, r) {
  return input.tapped && !input._keyTap && Math.hypot(input.x - x, input.y - y) <= r;
}

// ---- colours ------------------------------------------------------------------
export function hexToRgba(hex, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}
export function rgba(c) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${c[3].toFixed(3)})`;
}
export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}
