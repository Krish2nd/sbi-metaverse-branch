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
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(2000);

  const snap = async (label) => {
    const s = await page.evaluate(() => {
      const g = window.__sbi;
      return {
        keysSize: g.keys.size, keys: [...g.keys],
        input: { ...g.input }, mode: g.mode,
        focused: g.focused, vel: [+g.player.vel.x.toFixed(2), +g.player.vel.z.toFixed(2)],
        pos: [+g.player.pos.x.toFixed(2), +g.player.pos.y.toFixed(2), +g.player.pos.z.toFixed(2)],
        canvases: document.querySelectorAll("canvas").length,
      };
    });
    console.log(label, JSON.stringify(s));
    return s;
  };

  await snap("idle:      ");
  await page.keyboard.down("KeyW");
  await wait(600);
  const s1 = await snap("W down:    ");
  await wait(800);
  await snap("W held 1.4s:");
  await page.keyboard.up("KeyW");
  await snap("W up:      ");

  if (s1.keysSize === 0) {
    console.log("\n>>> keys never reach the Set. Testing dispatch directly onto canvas/window…");
    await page.evaluate(() => {
      const c = document.querySelector("canvas");
      c.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW", bubbles: true }));
    });
    await wait(300);
    await snap("synthetic: ");
  }
  console.log("\n>>> focused element & pointer lock <<<");
  await page.evaluate(() => document.querySelector("canvas").focus?.());
  await page.mouse.click(560, 350);
  await wait(600);
  await snap("after click:");
  await page.keyboard.down("KeyW");
  await wait(900);
  await snap("click+W:   ");
  await page.keyboard.up("KeyW");
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
