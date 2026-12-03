// Makes upload-ready zips for each portal. Run from the game folder:
//   node tools/build.mjs            -> all targets
//   node tools/build.mjs youtube    -> just one (web | crazygames | crazygames-basic | youtube)
// Output: dist/<target>/ (a folder you can test) and dist/<game-id>-<target>.zip (what you upload).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const TARGETS = {
  web: "", // your own site / itch.io: no SDK, no ads
  crazygames: '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>',
  // CrazyGames Basic Launch: SDK (saves, mute, events) but no ads, which Basic doesn't allow
  "crazygames-basic":
    '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script><script>window.__MONKE_NO_ADS__ = true;</script>',
  youtube: '<script src="https://www.youtube.com/game_api/v1"></script>',
};
const INCLUDE = ["index.html", "style.css", "src", "assets"];
const SIZE_WARN_MB = 20;

const configText = fs.readFileSync(path.join(ROOT, "src/config.js"), "utf8");
const gameId = (configText.match(/id:\s*["']([^"']+)["']/) || [])[1] || "game";

const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(TARGETS);
for (const t of wanted) {
  if (!(t in TARGETS)) {
    console.error(`Unknown target "${t}". Use: ${Object.keys(TARGETS).join(", ")}`);
    process.exit(1);
  }
}

// ---- checks that catch the usual portal rejections -------------------------
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".")) continue; // skips .DS_Store, .gitkeep
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = INCLUDE.flatMap((p) => {
  const full = path.join(ROOT, p);
  if (!fs.existsSync(full)) return [];
  return fs.statSync(full).isDirectory() ? walk(full) : [full];
});

const warnings = [];
for (const f of files) {
  if (!/\.(js|css|html)$/.test(f)) continue;
  if (f.includes(`${path.sep}vendor${path.sep}`)) continue; // libraries such as three.js only mention URLs in comments
  const text = fs.readFileSync(f, "utf8");
  const rel = path.relative(ROOT, f);
  // outside requests (fonts, CDNs, analytics, score servers) get games rejected
  const urls = text.match(/https?:\/\/[^\s"'`)]+/g) || [];
  for (const u of urls) {
    if (/sdk\.crazygames\.com|youtube\.com\/game_api/.test(u)) continue;
    warnings.push(`${rel}: loads something from outside the game: ${u}`);
  }
  // "/images/x.png" breaks when a portal hosts the game in a sub-folder
  const abs = text.match(/["'(]\/(?!\/)[\w-]+\/[\w./-]+\.(png|jpe?g|webp|gif|mp3|m4a|ogg|wav|json|svg)/g) || [];
  for (const a of abs) warnings.push(`${rel}: path starts with "/", make it relative: ${a.slice(1)}`);
}
const totalBytes = files.reduce((s, f) => s + fs.statSync(f).size, 0);
const mb = totalBytes / 1024 / 1024;
if (mb > SIZE_WARN_MB) warnings.push(`game is ${mb.toFixed(1)} MB, aim for under ${SIZE_WARN_MB} MB`);

// ---- tiny zip writer (no npm packages needed) ------------------------------
// zip stores dates in old DOS format
const now = new Date();
const DOS_TIME = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
const DOS_DATE = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  if (zlib.crc32) return zlib.crc32(buf);
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name.split(path.sep).join("/"));
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

// ---- build -----------------------------------------------------------------
const dist = path.join(ROOT, "dist");
fs.mkdirSync(dist, { recursive: true });

for (const target of wanted) {
  const outDir = path.join(dist, target);
  fs.rmSync(outDir, { recursive: true, force: true });
  const entries = [];
  for (const f of files) {
    const rel = path.relative(ROOT, f);
    let data = fs.readFileSync(f);
    if (rel === "index.html") {
      // the SDK must be the first script on the page (YouTube checks this)
      data = Buffer.from(data.toString("utf8").replace("<!-- PLATFORM_SDK -->", TARGETS[target]));
    }
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    entries.push({ name: rel, data });
  }
  const zipPath = path.join(dist, `${gameId}-${target}.zip`);
  fs.writeFileSync(zipPath, makeZip(entries));
  const kb = fs.statSync(zipPath).size / 1024;
  console.log(`✓ ${target.padEnd(11)} ${path.relative(ROOT, zipPath)}  (${kb.toFixed(0)} KB, ${entries.length} files)`);
}

if (warnings.length) {
  console.log("\n⚠ Fix before submitting:");
  for (const w of warnings) console.log("  - " + w);
} else {
  console.log("\nNo problems found.");
}
