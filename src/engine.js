// Canvas, scaling and input. You normally never edit this file.
// The game draws on a fixed logical screen (config.width x config.height);
// the engine scales it to fit any phone or desktop and converts touches to that space.

export function createEngine(canvas, config) {
  const g = canvas.getContext("2d");
  const W = config.width;
  const H = config.height;
  const view = { scale: 1, offX: 0, offY: 0, dpr: 1 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap at 2x for performance
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    view.dpr = dpr;
    view.scale = Math.min(cw / W, ch / H);
    view.offX = (cw - W * view.scale) / 2;
    view.offY = (ch - H * view.scale) / 2;
  }
  window.addEventListener("resize", resize);
  resize();

  // ---- input -----------------------------------------------------------
  const ACTION_KEYS = new Set([" ", "Enter", "ArrowUp", "w", "W"]);
  const input = {
    x: W / 2,
    y: H / 2,
    down: false, // finger / mouse / action key held
    tapped: false, // pressed this frame (tap, click, Space, Enter, ArrowUp, W)
    released: false,
    keys: new Set(),
    _pressed: new Set(),
    pressed(key) {
      return this._pressed.has(key);
    },
    // -1 (left) .. 1 (right) from arrow keys / A-D
    axisX() {
      const k = this.keys;
      return (k.has("ArrowRight") || k.has("d") || k.has("D") ? 1 : 0) -
        (k.has("ArrowLeft") || k.has("a") || k.has("A") ? 1 : 0);
    },
    axisY() {
      const k = this.keys;
      return (k.has("ArrowDown") || k.has("s") || k.has("S") ? 1 : 0) -
        (k.has("ArrowUp") || k.has("w") || k.has("W") ? 1 : 0);
    },
    usingKeyboard: false,
  };

  const listeners = { firstInput: [] };
  let hadInput = false;
  function firstInput() {
    if (hadInput) return;
    hadInput = true;
    listeners.firstInput.forEach((cb) => cb());
  }

  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    input.x = (e.clientX - r.left - view.offX) / view.scale;
    input.y = (e.clientY - r.top - view.offY) / view.scale;
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    toLogical(e);
    input.down = true;
    input.tapped = true;
    input.usingKeyboard = false;
    firstInput();
  });
  canvas.addEventListener("pointermove", (e) => toLogical(e));
  const up = (e) => {
    if (e) toLogical(e);
    if (input.down) input.released = true;
    input.down = false;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    input.keys.add(e.key);
    input._pressed.add(e.key);
    input.usingKeyboard = true;
    if (ACTION_KEYS.has(e.key)) {
      input.tapped = true;
      input.down = true;
      input._keyTap = true; // a key tap has no screen position
    }
    firstInput();
  });
  window.addEventListener("keyup", (e) => {
    input.keys.delete(e.key);
    if (ACTION_KEYS.has(e.key) && ![...input.keys].some((k) => ACTION_KEYS.has(k))) {
      input.down = false;
      input.released = true;
    }
  });
  window.addEventListener("blur", () => {
    input.keys.clear();
    input.down = false;
  });

  function endFrame() {
    input.tapped = false;
    input.released = false;
    input._keyTap = false;
    input._pressed.clear();
  }

  // ---- loop ------------------------------------------------------------
  let last = 0;
  let frameFn = null;
  function frame(t) {
    const dt = last ? Math.min((t - last) / 1000, 1 / 30) : 0; // seconds, capped so lag never teleports things
    last = t;

    g.setTransform(1, 0, 0, 1, 0, 0);
    // "transparent" lets a WebGL canvas behind this one show through (3D games)
    if (config.background === "transparent") g.clearRect(0, 0, canvas.width, canvas.height);
    else {
      g.fillStyle = config.background;
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    const s = view.scale * view.dpr;
    g.setTransform(s, 0, 0, s, view.offX * view.dpr, view.offY * view.dpr);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();

    frameFn(dt);

    g.restore();
    endFrame();
    requestAnimationFrame(frame);
  }

  return {
    g,
    W,
    H,
    input,
    onFirstInput(cb) {
      listeners.firstInput.push(cb);
    },
    start(fn) {
      frameFn = fn;
      requestAnimationFrame(frame);
    },
  };
}
