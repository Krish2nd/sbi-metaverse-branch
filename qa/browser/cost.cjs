const path = require("node:path");
const { createServer } = require("node:http");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..", "..");
process.chdir(root);
const puppeteer = require(path.join(__dirname, "node_modules", "puppeteer"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let server, browser;
async function main() {
  server = createServer((req, res) => {
    const n = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = path.join(root, "dist", n === "/" ? "index.html" : n);
    if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 480, height: 320 });
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  const r = await page.evaluate(async () => {
    const g = window.__sbi;
    const out = { characters: g.npcs.npcs.length + 2 };
    // morph-target and triangle accounting across the whole scene
    let morphMeshes = 0, morphTargets = 0, skinned = 0, tris = 0;
    g.world.root.traverse((o) => {
      const m = o;
      if (!m.isMesh) return;
      tris += m.geometry.index ? m.geometry.index.count / 3 : (m.geometry.attributes.position?.count ?? 0) / 3;
      if (m.isSkinnedMesh) skinned++;
      const t = m.geometry.morphAttributes?.position?.length ?? 0;
      if (t) { morphMeshes++; morphTargets += t; }
    });
    out.sceneMeshesTris = Math.round(tris);
    out.skinnedMeshes = skinned;
    out.morphMeshes = morphMeshes;
    out.morphTargetCount = morphTargets;
    // per-character
    const a = g.npcs.npcs[0]?.avatar;
    if (a?.rig) {
      let ct = 0, cm = 0;
      a.rig.scene.traverse((o) => { if (o.isMesh) { cm++; ct += o.geometry.index ? o.geometry.index.count/3 : o.geometry.attributes.position.count/3; } });
      out.perCharMeshes = cm; out.perCharTris = Math.round(ct);
      out.perCharMorphs = [...a.rig.morphs.keys()].length;
    }
    out.shadowMaps = g.world.sun.shadow.mapSize.x;
    out.shadowEnabled = g.world.sun.castShadow;
    return out;
  });
  console.log(JSON.stringify(r, null, 2));
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
