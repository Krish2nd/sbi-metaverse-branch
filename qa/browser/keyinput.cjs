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
    res.setHeader("Content-Type", "text/html");
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 240 });
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1000);
  await page.evaluate(() => window.__sbi.quality.setMode("low"));
  await page.evaluate(() => window.__sbi.player.teleport(0, 0, 6, 0));
  await wait(2000);

  const before = await page.evaluate(() => ({ pos: [window.__sbi.player.pos.x, window.__sbi.player.pos.z], frames: window.__sbi.frames }));
  await page.keyboard.down("KeyW");
  // hold long enough for the software rasterizer to complete many frames
  await wait(22000);
  const during = await page.evaluate(() => ({ keys: [...window.__sbi.keys], input: { ...window.__sbi.input },
    pos: [window.__sbi.player.pos.x, window.__sbi.player.pos.z], frames: window.__sbi.frames,
    vel: [window.__sbi.player.vel.x, window.__sbi.player.vel.z] }));
  await page.keyboard.up("KeyW");
  const after = await page.evaluate(() => ({ pos: [window.__sbi.player.pos.x, window.__sbi.player.pos.z], frames: window.__sbi.frames }));

  const travelled = Math.hypot(after.pos[0]-before.pos[0], after.pos[1]-before.pos[1]);
  console.log(`frames: ${before.frames} -> ${after.frames} (${((after.frames-before.frames)/22).toFixed(1)} fps)`);
  console.log(`while W held: keys=${JSON.stringify(during.keys)} input.f=${during.input.f} vel=[${during.vel.map(v=>v.toFixed(2))}]`);
  console.log(`player moved: ${travelled.toFixed(2)}m  (spawn z=6 -> ${after.pos.map(v=>v.toFixed(2))})`);
  console.log("\nVERDICT: keyboard drives movement =", travelled > 0.5 && during.input.f > 0);
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
