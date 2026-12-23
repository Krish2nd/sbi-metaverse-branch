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
  await page.setViewport({ width: 1120, height: 700 });
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1500);
  const cost = await page.evaluate(async () => {
    const g = window.__sbi;
    const w = g.world;
    // count what a frame has to draw
    let meshes = 0, tris = 0;
    w.root.traverse((o) => { if (o.isMesh) { meshes++; tris += o.geometry.index ? o.geometry.index.count / 3 : (o.geometry.attributes.position?.count ?? 0) / 3; } });
    const t0 = performance.now();
    g.physics.moveBody(w.spatial, g.player.body, 0, 0.03, 0, { stepHeight: 0.25, snapDown: 0.3 });
    const physicsMs = performance.now() - t0;
    return { meshes, tris: Math.round(tris), physicsMs: +physicsMs.toFixed(2), frameBudgetMs: 16.7 };
  });
  console.log("scene cost:", JSON.stringify(cost));
  // measure a single real frame by watching rAF latency
  const latency = await page.evaluate(() => new Promise((res) => {
    const t0 = performance.now();
    let n = 0;
    const tick = () => { n++; if (n === 1) { res(+(performance.now() - t0).toFixed(1)); } else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
  console.log("rAF gap for 2nd frame:", latency, "ms");
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
