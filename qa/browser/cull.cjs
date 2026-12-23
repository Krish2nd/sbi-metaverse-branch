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
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  await page.evaluate(() => window.__sbi.quality.setMode("low"));
  // let several frames pass so the culling actually runs
  await wait(15000);
  const r = await page.evaluate(() => {
    const g = window.__sbi;
    let visible = 0, castShadow = 0, drawnTris = 0;
    for (const n of g.npcs.npcs) {
      if (n.avatar.group.visible) { visible++; drawnTris += 7810; }
      for (const m of n.avatar.meshes) if (m.castShadow) castShadow++;
    }
    return { total: g.npcs.npcs.length, visible, drawnCharTris: drawnTris, shadowCasters: castShadow, frames: g.frames };
  });
  console.log(JSON.stringify(r, null, 2));
  console.log(`culled away: ${r.total - r.visible} of ${r.total} characters`);
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
