// Starts a new game from this template, next to it.
//   node tools/new-game.mjs ram-setu "Ram Setu"
// creates ../ram-setu with the id and title already set.
import fs from "node:fs";
import path from "node:path";

const [id, title] = process.argv.slice(2);
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  console.error('Usage: node tools/new-game.mjs <id-with-dashes> "Game Title"');
  process.exit(1);
}
const src = process.cwd();
const dest = path.resolve(src, "..", id);
if (fs.existsSync(dest)) {
  console.error(`${dest} already exists`);
  process.exit(1);
}

fs.cpSync(src, dest, {
  recursive: true,
  // skip build output and git history
  filter: (p) => !path.relative(src, p).split(path.sep).some((s) => ["dist", "node_modules", ".git"].includes(s)),
});

const cfgPath = path.join(dest, "src/config.js");
let cfg = fs.readFileSync(cfgPath, "utf8");
cfg = cfg.replace(/id:\s*"[^"]*"/, `id: "${id}"`);
cfg = cfg.replace(/title:\s*"[^"]*"/, `title: ${JSON.stringify(title || id)}`);
fs.writeFileSync(cfgPath, cfg);

const html = path.join(dest, "index.html");
fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace(/<title>.*<\/title>/, `<title>${title || id}</title>`));

console.log(`Created ${dest}`);
console.log(`Next: cd ../${id} && node tools/serve.mjs, then write your game in src/game.js`);
