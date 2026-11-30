// "Juice": screen shake, particle bursts and floating text.
// Small effects like these make clips look far better on Shorts/Reels.

export function createFx() {
  const particles = [];
  const texts = [];
  let shakeTime = 0;
  let shakeAmount = 0;

  return {
    shake(amount = 12, time = 0.25) {
      shakeAmount = Math.max(shakeAmount, amount);
      shakeTime = Math.max(shakeTime, time);
    },

    burst(x, y, color = "#fff", count = 16, speed = 400) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        particles.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: 0.4 + Math.random() * 0.4,
          size: 6 + Math.random() * 8,
          color,
        });
      }
    },

    floatText(x, y, text, color = "#fff", size = 48) {
      texts.push({ x, y, text, color, size, life: 0.9 });
    },

    clear() {
      particles.length = 0;
      texts.length = 0;
      shakeTime = 0;
    },

    update(dt) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeAmount = 0;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 900 * dt; // gravity
        p.vx *= 0.98;
      }
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life -= dt;
        t.y -= 90 * dt;
        if (t.life <= 0) texts.splice(i, 1);
      }
    },

    // Offset to apply to the whole game while shaking.
    shakeOffset() {
      if (!shakeTime) return [0, 0];
      return [(Math.random() * 2 - 1) * shakeAmount, (Math.random() * 2 - 1) * shakeAmount];
    },

    draw(g, font) {
      for (const p of particles) {
        g.globalAlpha = Math.min(1, p.life * 2);
        g.fillStyle = p.color;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      g.globalAlpha = 1;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const t of texts) {
        g.globalAlpha = Math.min(1, t.life * 2);
        g.font = `bold ${t.size}px ${font}`;
        g.lineWidth = 6;
        g.strokeStyle = "rgba(0,0,0,0.6)";
        g.strokeText(t.text, t.x, t.y);
        g.fillStyle = t.color;
        g.fillText(t.text, t.x, t.y);
      }
      g.globalAlpha = 1;
    },
  };
}
