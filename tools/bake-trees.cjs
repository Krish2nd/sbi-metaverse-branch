/**
 * Takes the photographs of trees and palms that stand far away in the city.
 *   npm i --no-save playwright && npx playwright install chromium
 *   node tools/bake-trees.cjs <folder>     writes one PNG for each view
 *   python3 tools/pack-trees.py <folder>   packs them into public/models/street/far-trees.webp
 */
const fs = require("fs"), http = require("http"), path = require("path"), root = path.join(__dirname, "..");
const { chromium } = require("playwright");
(async () => {
  const out = process.argv[2];
  fs.mkdirSync(out, { recursive: true });
  const js = require(path.join(root, "node_modules/esbuild")).buildSync({ entryPoints: [path.join(__dirname, "bake-page.ts")], bundle: true, write: false, format: "iife", nodePaths: [path.join(root, "node_modules")] }).outputFiles[0].text;
  const s = http.createServer((q, r) => {
    if (q.url === "/") return r.end("<!doctype html><script src=page.js></script>");
    if (q.url === "/page.js") return r.end(js);
    const f = path.join(root, "public/models/street", path.basename(q.url));
    fs.existsSync(f) ? r.end(fs.readFileSync(f)) : r.writeHead(404).end();
  }).listen(0);
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (m) => m.type() === "error" && console.log(m.text()));
  await p.goto(`http://localhost:${s.address().port}/`);
  await p.waitForFunction(() => window.bake, null, { timeout: 60000 });
  console.log(await p.evaluate(() => window.bake.sizes));
  for (let k = 0; k < 4; k++) for (let h = 0; h < 3; h++) for (let a = 0; a < 8; a++)
    fs.writeFileSync(path.join(out, `${k}-${h}-${a}.png`), Buffer.from(await p.evaluate(([k, a, h]) => window.bake.shot(k, a, h), [k, a, h]), "base64"));
  process.exit(0);
})();
