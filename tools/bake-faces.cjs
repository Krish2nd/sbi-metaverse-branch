/**
 * Takes the portraits for "Your avatar" and packs nothing: run pack-faces.py afterwards.
 *   npm i --no-save playwright && npx playwright install chromium
 *   node tools/bake-faces.cjs <folder> [JSON list of poses to check]
 */
const fs = require("fs"), http = require("http"), path = require("path"), root = path.join(__dirname, "..");
const { chromium } = require("playwright");
(async () => {
  const out = process.argv[2];
  fs.mkdirSync(out, { recursive: true });
  const js = require(path.join(root, "node_modules/esbuild")).buildSync({ entryPoints: [path.join(__dirname, "faces-page.ts")], bundle: true, write: false, format: "iife" }).outputFiles[0].text;
  const s = http.createServer((q, r) => {
    if (q.url === "/") return r.end("<!doctype html><script src=page.js></script>");
    if (q.url === "/page.js") return r.end(js);
    const f = path.join(root, "public", path.normalize(q.url));
    fs.existsSync(f) ? r.end(fs.readFileSync(f)) : r.writeHead(404).end();
  }).listen(0);
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log(e.message));
  p.on("console", (m) => /error|warn/.test(m.type()) && console.log(m.text().slice(0, 600)));
  await p.goto(`http://localhost:${s.address().port}/`);
  await p.waitForFunction(() => window.bake, null, { timeout: 60000 });
  const list = process.argv[3] ? JSON.parse(process.argv[3]) : Array.from({ length: await p.evaluate(() => window.bake.count) }, (_, i) => [i, {}]);
  for (const [n, [who, o]] of list.entries()) fs.writeFileSync(path.join(out, `${n}.png`), Buffer.from(await p.evaluate(([w, o]) => window.bake.shot(w, o), [who, o]), "base64"));
  process.exit(0);
})();
