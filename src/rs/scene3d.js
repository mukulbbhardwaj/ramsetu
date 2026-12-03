// The 3D world behind the 2D game: sky, low-poly ocean, floating राम stones,
// the Setu growing toward Lanka, and golden Lanka on the horizon.
//
// The gameplay in game.js is unchanged: stones still move in "logical y"
// (0 = top, 1280 = bottom of the 720 x 1280 screen). This file turns each
// stone's lane and y into a 3D position so that it lands on the same spot of
// the screen, and reports back where it was drawn (s._sx, s._sy, s._size) so
// the 2D effects, taps and tutorial ring line up with it.
//
// Uses three.js (src/vendor, MIT licence), loaded from the game's own files so
// it works offline and on portals that block CDNs.
import * as THREE from "../vendor/three.module.js";
import { C } from "./ui.js";

const SRGB = THREE.SRGBColorSpace;

export function createScene3d(opts) {
  const { W, H, LANES, LANE_W, HIT_Y, STONE_W, visY, spawnY } = opts;

  // ---- renderer, behind the 2D canvas ------------------------------------------
  const canvas = document.createElement("canvas");
  canvas.id = "world3d";
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    console.warn("[3d] WebGL not available, using the 2D ocean", e);
    return null;
  }
  document.body.insertBefore(canvas, document.body.firstChild);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0x000000, 50, 300);
  scene.fog = fog;

  // The camera's frustum covers exactly the logical 720 x 1280 area;
  // setViewOffset lets it also fill the letterbox bars on wide or tall screens.
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 900);
  const CAM = new THREE.Vector3(0, 7, 14);
  const LOOK = new THREE.Vector3(0, 0, -30);
  const view = { scale: 1, offX: 0, offY: 0, cw: 1, ch: 1 };

  function resize() {
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    view.cw = cw;
    view.ch = ch;
    view.scale = Math.min(cw / W, ch / H);
    view.offX = (cw - W * view.scale) / 2;
    view.offY = (ch - H * view.scale) / 2;
    renderer.setSize(cw, ch, false);
    camera.setViewOffset(W * view.scale, H * view.scale, -view.offX, -view.offY, cw, ch);
    placeCamera(0);
    measure();
  }

  function placeCamera(sway) {
    camera.position.set(CAM.x + sway, CAM.y, CAM.z);
    camera.lookAt(LOOK.x + sway * 0.6, LOOK.y, LOOK.z);
    camera.updateMatrixWorld();
  }

  // ---- logical screen <-> world ---------------------------------------------------
  const ray = new THREE.Raycaster();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const tmp = new THREE.Vector3();

  function groundAt(x, y, out = new THREE.Vector3()) {
    const px = view.offX + x * view.scale;
    const py = view.offY + y * view.scale;
    ndc.set((px / view.cw) * 2 - 1, -((py / view.ch) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(waterPlane, out)) out.set(0, 0, -400);
    return out;
  }
  function toScreen(v) {
    tmp.copy(v).project(camera);
    const px = ((tmp.x + 1) / 2) * view.cw;
    const py = ((1 - tmp.y) / 2) * view.ch;
    return { x: (px - view.offX) / view.scale, y: (py - view.offY) / view.scale };
  }

  // lane layout on the water, matched to the tap columns at the gold line
  // Stones float with their centre on a plane a little above the sea (lanes.y0),
  // so a stone drawn at screen row y sits exactly on that row.
  const lanes = { x0: 0, dx: 1, y0: 0, zHit: 0, zBottom: 5, zFar: -100, stoneW: 1 };
  function measure() {
    for (let pass = 0; pass < 3; pass++) {
      waterPlane.constant = -lanes.y0;
      const left = groundAt(0, HIT_Y);
      const right = groundAt(W, HIT_Y);
      lanes.x0 = left.x;
      lanes.dx = (right.x - left.x) / LANES;
      lanes.zHit = left.z;
      lanes.stoneW = lanes.dx * (STONE_W / LANE_W);
      lanes.y0 = lanes.stoneW * 0.62;
    }
    waterPlane.constant = -lanes.y0;
    lanes.zBottom = groundAt(W / 2, H).z;
    lanes.zFar = groundAt(W / 2, visY(spawnY)).z;
  }
  const laneX = (l) => lanes.x0 + (l + 0.5) * lanes.dx;

  // ---- sky dome ---------------------------------------------------------------------
  const skyU = {
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
    sunCol: { value: new THREE.Color(C.glow) },
    sunAmt: { value: 0.4 },
    flash: { value: 0 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: skyU,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top, mid, horizon, sunCol, sunDir;
        uniform float sunAmt, flash;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 c = mix(horizon, mid, smoothstep(0.0, 0.12, h));
          c = mix(c, top, smoothstep(0.1, 0.55, h));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          c += sunCol * (pow(s, 8.0) * 0.35 + pow(s, 90.0) * 0.8) * sunAmt;
          c += vec3(0.55, 0.6, 0.75) * flash;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -10;
  scene.add(sky);

  // sun disc
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe6a0, transparent: true, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  sun.scale.set(70, 70, 1);
  sun.renderOrder = -9;
  scene.add(sun);

  // stars (Day 5 and the Yatra)
  const starPos = [];
  for (let i = 0; i < 260; i++) {
    const r = (n) => {
      const x = Math.sin((i + 1) * n * 12.9898 + 78.233) * 43758.5453;
      return x - Math.floor(x);
    };
    const az = (r(1) - 0.5) * Math.PI * 1.3;
    const el = 0.04 + r(2) * 0.95;
    starPos.push(Math.sin(az) * Math.cos(el) * 450, Math.sin(el) * 450, -Math.cos(az) * Math.cos(el) * 450);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffe082, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  scene.add(stars);

  // ---- lights -------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xffffff, 0x0a1830, 1.3);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffd59a, 2);
  scene.add(sunLight);
  scene.add(sunLight.target);
  const rim = new THREE.DirectionalLight(0xfff1dc, 1.6); // fill from behind the camera, so stone faces are lit
  rim.position.set(-6, 10, 20);
  scene.add(rim);

  // ---- ocean (low-poly, waves moved on the CPU so stones can ride them) -------------------
  const SEG_X = 50;
  const SEG_Z = 96;
  const HALF_X = 260; // wide enough for desktop windows; facets get larger away from the lanes
  const oceanGeo = new THREE.PlaneGeometry(2, 300, SEG_X, SEG_Z);
  oceanGeo.rotateX(-Math.PI / 2);
  oceanGeo.translate(0, 0, -128);
  const oPos = oceanGeo.attributes.position;
  const baseXZ = new Float32Array(oPos.count * 2);
  for (let i = 0; i < oPos.count; i++) {
    // a little jitter so the facets look hand-cut, not like a grid
    const u = oPos.getX(i); // -1..1
    const x = Math.sign(u) * HALF_X * Math.pow(Math.abs(u), 2.2);
    const spread = 1 + Math.abs(x) / 25;
    const jx = Math.abs(u) === 1 ? 0 : (hash(i * 3.1) - 0.5) * 1.2 * spread;
    const jz = (hash(i * 7.7) - 0.5) * 1.2;
    baseXZ[i * 2] = x + jx;
    baseXZ[i * 2 + 1] = oPos.getZ(i) + jz;
  }
  const oceanMat = new THREE.MeshPhongMaterial({ color: 0x0f2646, specular: 0xffd59a, shininess: 150, flatShading: true });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  scene.add(ocean);

  let amp = 1;
  let wt = 0;
  function waveH(x, z, t = wt) {
    return amp * (
      0.2 * Math.sin(x * 0.42 + t * 1.25) +
      0.17 * Math.sin(z * 0.3 - t * 1.6) +
      0.09 * Math.sin(x * 0.85 - z * 0.62 + t * 2.4)
    );
  }
  function updateOcean() {
    for (let i = 0; i < oPos.count; i++) {
      const x = baseXZ[i * 2];
      const z = baseXZ[i * 2 + 1];
      oPos.setXYZ(i, x, waveH(x, z), z);
    }
    oPos.needsUpdate = true;
  }

  // ---- Lanka: golden city on a green island ---------------------------------------------
  const lanka = new THREE.Group();
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 1, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5b4a3f, roughness: 1, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc94a, emissive: 0x7a4a00, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.35, flatShading: true });
  const hill = (r, h, x, z, mat) => {
    const g = new THREE.ConeGeometry(r, h, 9, 3);
    jitter(g, r * 0.12);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, h / 2 - 1.2, z);
    lanka.add(m);
  };
  hill(30, 9, 0, 0, hillMat);
  hill(16, 14, -12, -6, rockMat);
  hill(13, 11, 15, -4, hillMat);
  hill(9, 6, 25, 4, rockMat);
  // Trikuta peak with the golden city
  for (const [x, z, s] of [[-2, -2, 1], [4, 0, 0.8], [-8, 2, 0.7], [9, -3, 0.65], [1, 4, 0.6]]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * s, 1.4 * s, 4.5 * s, 6), goldMat);
    tower.position.set(x, 7.5 + 2.2 * s, z);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(1.6 * s, 3.4 * s, 6), goldMat);
    dome.position.set(x, 7.5 + 4.5 * s + 1.7 * s, z);
    lanka.add(tower, dome);
  }
  scene.add(lanka);

  // ---- the Setu: stones laid so far, from your shore toward Lanka -------------------------
  const SLABS = 70;
  const slabGeo = new THREE.BoxGeometry(1, 0.28, 0.7, 2, 1, 2);
  jitter(slabGeo, 0.05);
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x9e8e84, roughness: 0.95, flatShading: true });
  const slabs = new THREE.InstancedMesh(slabGeo, slabMat, SLABS + 8);
  slabs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(slabs);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3();

  // ---- floating stones ------------------------------------------------------------------------
  const ramTex = ramTexture();
  const stoneGeos = [0, 1, 2, 3].map((v) => stoneGeometry(v));
  const decalGeo = new THREE.PlaneGeometry(0.95, 0.95);
  const pool = [];
  function stoneView(i) {
    if (pool[i]) return pool[i];
    const mat = new THREE.MeshStandardMaterial({ color: 0x9e8e84, roughness: 0.9, flatShading: true, transparent: true });
    const rock = new THREE.Mesh(stoneGeos[i % 4], mat);
    const dmat = new THREE.MeshBasicMaterial({ map: ramTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const decal = new THREE.Mesh(decalGeo, dmat);
    decal.position.set(0, 0.1, 0.47);
    const group = new THREE.Group();
    group.add(rock, decal);
    scene.add(group);
    return (pool[i] = { group, rock, decal, mat, dmat });
  }
  const STONE_TINT = ["#d9cfc5", "#cfc3b8", "#bdb0a4", "#ad9f94", "#e0c98e"].map((c) => new THREE.Color(c));
  const STONE_GLOW = new THREE.Color(0x6b4a00);
  const BLACK = new THREE.Color(0);

  // splash rings where a stone sank or was lifted
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.6, 0.8, 24);
  ringGeo.rotateX(-Math.PI / 2);
  function addRing(x, z, big) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xbfeef2, transparent: true, opacity: 0.8, depthWrite: false });
    const m = new THREE.Mesh(ringGeo, mat);
    m.position.set(x, waveH(x, z) + 0.05, z);
    scene.add(m);
    rings.push({ m, life: 1, big });
  }

  // ---- colours from the 2D palette ---------------------------------------------------------
  const deep = new THREE.Color(C.oceanDeep);
  const c3 = (rgbaArr, out) => {
    // the 2D sky paints each colour with alpha over the deep ocean colour
    const [r, g, b, a] = rgbaArr;
    out.setRGB(r / 255, g / 255, b / 255, SRGB);
    return out.lerp(deep, 1 - a);
  };
  const cTop = new THREE.Color();
  const cMid = new THREE.Color();
  const cHor = new THREE.Color();
  const cNavy = new THREE.Color();
  const cDeep = new THREE.Color();
  const cWave = new THREE.Color();
  const sunWarm = new THREE.Color(0xffb35a);
  const moonCool = new THREE.Color(0xbfd4ff);
  const waterBlue = new THREE.Color(0x2a6aa8);
  const skyWhite = new THREE.Color(0xdbe8ff);

  // ---- per-frame ------------------------------------------------------------------------------
  let lastTime = 0;
  let lastMode = "";
  let flash = 0;
  const stoneLanded = new Set();

  function render(st) {
    const { time, palette: p, stage, stones = [], progress = 0, mode = "play" } = st;
    const dt = Math.min(0.1, Math.max(0, time - lastTime));
    lastTime = time;
    wt = time;
    amp = p.amp;

    // the home screen drifts the camera a little; gameplay keeps it still so lanes match the taps
    placeCamera(mode === "menu" ? Math.sin(time * 0.25) * 1.2 : 0);
    if (mode === "menu" || lastMode === "menu") measure();
    lastMode = mode;
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);

    // colours
    c3(p.skyTop, cTop);
    c3(p.skyMid, cMid);
    c3(p.navy, cNavy);
    c3(p.deep, cDeep);
    c3(p.wave, cWave);
    cHor.copy(cMid).lerp(cWave, 0.35).lerp(sunWarm, 0.12 * p.sun);
    skyU.top.value.copy(cTop);
    skyU.mid.value.copy(cMid);
    skyU.horizon.value.copy(cHor);
    skyU.sunAmt.value = 0.3 + p.sun;
    fog.color.copy(cHor);
    oceanMat.color.copy(cWave).lerp(waterBlue, 0.4);
    oceanMat.emissive.copy(cNavy).multiplyScalar(0.35);
    hemi.color.copy(cMid).lerp(skyWhite, 0.75);
    hemi.groundColor.copy(cDeep);

    // sun (a moon on the starry night)
    const elev = 0.06 + (0.3 - p.sunY) * 0.9;
    const sd = skyU.sunDir.value.set(0.18, elev, -1).normalize();
    sun.position.copy(camera.position).addScaledVector(sd, 420);
    sun.material.opacity = 0.35 + p.sun * 0.9;
    sun.material.color.copy(p.stars ? moonCool : sunWarm).lerp(new THREE.Color(1, 1, 1), 0.4);
    skyU.sunCol.value.copy(p.stars ? moonCool : sunWarm);
    sunLight.position.copy(sd).multiplyScalar(100);
    sunLight.color.copy(p.stars ? moonCool : sunWarm);
    sunLight.intensity = 0.5 + 1.0 * p.sun;
    oceanMat.specular.copy(sunLight.color).multiplyScalar((0.5 + 0.8 * p.sun) * (p.stars ? 0.45 : 1));

    starMat.opacity += ((p.stars ? 0.9 : 0) - starMat.opacity) * Math.min(1, dt * 2);

    // lightning on the stormy day: same rhythm as the 2D version, plus a double flicker
    const ph = (time / 4.2) % 1;
    const strike = p.lightning && (ph > 0.92 && ph < 0.95 || ph > 0.965 && ph < 0.985);
    flash += ((strike ? 1 : 0) - flash) * Math.min(1, dt * (strike ? 30 : 6));
    skyU.flash.value = flash * 0.5;
    hemi.intensity = 1.25 + flash * 2.5;

    updateOcean();

    // Lanka comes closer as the bridge grows
    const lk = Math.min(1, Math.max(0, progress));
    lanka.position.set(6, 0, -185 + lk * 85);
    lanka.scale.setScalar(0.9 + lk * 0.25);
    goldMat.emissiveIntensity = 0.5 + (p.stars ? 0.6 : 0) + 0.15 * Math.sin(time * 2);

    // bridge: a few stones at your shore always, then one slab per bit of progress
    const zStart = lanes.zBottom + 2;
    const zEnd = lanka.position.z + 26;
    const laid = Math.round(lk * SLABS);
    let n = 0;
    const put = (z, k) => {
      const x = (hash(k * 5.3) - 0.5) * 0.25;
      e.set((hash(k * 2.1) - 0.5) * 0.12, (hash(k * 9.7) - 0.5) * 0.5, (hash(k * 4.4) - 0.5) * 0.12);
      q.setFromEuler(e);
      const s = 0.55 + 0.25 * Math.max(0, Math.min(1, (lanes.zHit - z) / 60)); // bigger further away, so it reads
      one.set(s * 0.9, s, s);
      tmp.set(x, waveH(x, z) - 0.04, z);
      m4.compose(tmp, q, one);
      slabs.setMatrixAt(n++, m4);
    };
    for (let i = 0; i < 6; i++) put(zStart - i * 0.75, 1000 + i);
    for (let i = 0; i < laid; i++) {
      const f = i / SLABS;
      // slabs pack tighter near you and spread out with distance (perspective)
      put(lanes.zHit + 0.5 - (lanes.zHit + 0.5 - zEnd) * Math.pow(f, 1.35), i);
    }
    slabs.count = n;
    slabs.instanceMatrix.needsUpdate = true;

    // stones
    const tint = STONE_TINT[Math.min(stage, 4)];
    const live = new Set();
    stones.forEach((s, i) => {
      const v = stoneView(i);
      live.add(i);
      v.group.visible = true;
      v.rock.geometry = stoneGeos[s.id % 4];
      placeStone(s, v, tint, stage, time);
    });
    for (let i = 0; i < pool.length; i++) if (!live.has(i)) pool[i].group.visible = false;
    // splash ring when a stone is collected
    for (const s of stones) {
      if (s.tapped && !stoneLanded.has(s.id)) {
        stoneLanded.add(s.id);
        addRing(s._wx, s._wz, false);
      }
      if (s.sunk !== undefined && !stoneLanded.has(-1 - s.id)) {
        stoneLanded.add(-1 - s.id);
        addRing(s._wx, s._wz, true);
      }
    }
    if (stoneLanded.size > 400) stoneLanded.clear();

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt * (r.big ? 0.8 : 1.6);
      const k = 1 - r.life;
      r.m.scale.setScalar(1 + k * (r.big ? 4 : 2.2));
      r.m.material.opacity = Math.max(0, r.life) * 0.8;
      if (r.life <= 0) {
        scene.remove(r.m);
        r.m.material.dispose();
        rings.splice(i, 1);
      }
    }

    renderer.render(scene, camera);
  }

  const wp = new THREE.Vector3();
  function placeStone(s, v, tint, stage, time) {
    // depth from where the stone should appear on screen
    const sy = visY(s.y);
    const g = groundAt(W / 2, sy, wp);
    const z = g.z;
    const x = lanes.x0 + (s.lane + 0.5 + (s.bob || 0)) * lanes.dx;
    const far = Math.min(1, Math.max(0, (lanes.zHit - z) / (lanes.zHit - lanes.zFar)));
    const size = lanes.stoneW * (1 + 0.9 * far) * (s.scale || 1); // a bit bigger far away, so stones read early
    let y = lanes.y0 + waveH(x, z) * 0.35; // bigger far stones simply sit deeper in the water
    let alpha = Math.max(0, s.alpha ?? 1);
    if (s.tapped) y += (1 - alpha) * size * 2.2; // lifted out of the sea, off to the Setu
    if (s.sunk !== undefined) {
      const k = Math.min(1.4, (time - s.sunk) * 1.1);
      y -= k * size * 1.3;
    }
    v.group.position.set(x, y, z);
    v.group.scale.setScalar(size);
    // face the camera, tilt like the 2D stone, rock gently on the waves
    v.group.quaternion.copy(camera.quaternion);
    e.set(
      Math.sin(time * 1.7 + s.id) * 0.08,
      Math.sin(time * 1.1 + s.id * 1.3) * 0.18,
      (-(s.rot || 0) * 0.35 * Math.PI) / 180 + (s.sunk !== undefined ? Math.min(0.8, (time - s.sunk)) : 0)
    );
    q.setFromEuler(e);
    v.group.quaternion.multiply(q);

    v.mat.color.copy(tint);
    v.mat.emissive.copy(stage >= 4 ? STONE_GLOW : BLACK);
    v.mat.opacity = alpha;
    v.dmat.opacity = alpha;

    s._wx = x;
    s._wz = z;
    const p = toScreen(tmp.set(x, y, z));
    s._sx = p.x;
    s._sy = p.y;
    s._size = (p.y - toScreen(tmp.set(x, y + size * 0.86, z)).y) * 2; // on-screen height
  }

  // ---- helpers the 2D layer uses ---------------------------------------------------------------
  // lane borders as screen lines from the bottom of the screen to where stones appear
  function laneLines() {
    const out = [];
    for (let i = 0; i <= LANES; i++) {
      const x = lanes.x0 + i * lanes.dx;
      out.push([toScreen(tmp.set(x, lanes.y0, lanes.zBottom)), toScreen(tmp.set(x, lanes.y0, lanes.zFar))]);
    }
    return out;
  }
  // a point on the water in lane l at screen row y
  function laneAt(l, y) {
    const z = groundAt(W / 2, y, wp).z;
    return toScreen(tmp.set(laneX(l), lanes.y0, z));
  }

  window.addEventListener("resize", resize);
  resize();

  return { render, laneLines, laneAt, canvas };
}

// ==================================================================================================
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
// position-based noise, so vertices shared by two faces move together (no cracks)
function noise3(x, y, z, seed) {
  return hash(Math.round(x * 1000) * 0.013 + Math.round(y * 1000) * 0.071 + Math.round(z * 1000) * 0.037 + seed * 9.1);
}
function jitter(geo, amount, seed = 1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(
      i,
      x + (noise3(x, y, z, seed) - 0.5) * amount,
      y + (noise3(x, y, z, seed + 1) - 0.5) * amount,
      z + (noise3(x, y, z, seed + 2) - 0.5) * amount
    );
  }
  geo.computeVertexNormals();
}

// A tall, chunky granite stone, 1 unit wide, a bit flat so the name sits on its face.
function stoneGeometry(variant) {
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 0.86 + noise3(x, y, z, variant * 3 + 1) * 0.28;
    p.setXYZ(i, x * k * 1.0, y * k * 1.55, z * k * 0.8);
  }
  g.computeVertexNormals();
  return g;
}

// "राम" carved in red, with a light edge like the 2D stone
function ramTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "800 140px Poppins, sans-serif";
  g.fillStyle = "rgba(255,240,220,0.6)";
  g.fillText("राम", 128, 140);
  const gr = g.createLinearGradient(0, 80, 0, 190);
  gr.addColorStop(0, "#c62f1e");
  gr.addColorStop(1, "#6e120c");
  g.fillStyle = gr;
  g.fillText("राम", 128, 134);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = SRGB;
  t.anisotropy = 4;
  return t;
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.12, "rgba(255,245,220,0.95)");
  gr.addColorStop(0.3, "rgba(255,210,140,0.35)");
  gr.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = SRGB;
  return t;
}
