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
  // Small viewport so the CPU rasterizer can keep up.
  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 240 });
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  // Force the cheapest graphics tier so the software renderer can sustain frames.
  await page.evaluate(() => window.__sbi.quality.setMode("low"));
  await wait(1500);

  const fps = await page.evaluate(() => new Promise((res) => {
    const a = window.__sbi.frames;
    setTimeout(() => res(+((window.__sbi.frames - a) / 2).toFixed(1)), 2000);
  }));
  console.log("fps at low tier / 360x240:", fps);

  const walk = async (key, ms, label) => {
    const b = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
    await page.keyboard.down(key);
    await wait(ms);
    await page.keyboard.up(key);
    const a = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
    const d = +Math.hypot(a[0]-b[0], a[1]-b[1]).toFixed(2);
    console.log(`${label}: ${d}m`);
    return d;
  };

  const r = {};
  r.W = await walk("KeyW", 1500, "W");
  r.S = await walk("KeyS", 1200, "S");
  r.A = await walk("KeyA", 1200, "A");
  r.D = await walk("KeyD", 1200, "D");
  r.ArrowUp = await walk("ArrowUp", 1200, "ArrowUp");

  // run
  await page.keyboard.down("ShiftLeft");
  r.run = await walk("KeyW", 1500, "Shift+W");
  await page.keyboard.up("ShiftLeft");

  // jump
  const y0 = await page.evaluate(() => window.__sbi.player.pos.y);
  await page.keyboard.press("Space");
  await wait(400);
  const y1 = await page.evaluate(() => window.__sbi.player.pos.y);
  await wait(1200);
  const y2 = await page.evaluate(() => window.__sbi.player.pos.y);
  r.jumpPeak = +(y1 - y0).toFixed(2);
  r.jumpSettled = +(y2 - y0).toFixed(2);
  console.log(`jump peak Δy=${r.jumpPeak} settled Δy=${r.jumpSettled}`);

  // camera modes
  for (const [k, n] of [["1","fp"],["2","tp"],["3","cinematic"],["4","orbit"]]) {
    await page.keyboard.press(k);
    await wait(1200);
    const b = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
    await page.keyboard.down("KeyW");
    await wait(1000);
    await page.keyboard.up("KeyW");
    const a = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
    r[n] = +Math.hypot(a[0]-b[0], a[1]-b[1]).toFixed(2);
    console.log(`${n} mode walk: ${r[n]}m`);
  }
  await page.keyboard.press("1");

  // mouse look
  await page.mouse.click(180, 120);
  await wait(900);
  r.pointerLock = await page.evaluate(() => !!document.pointerLockElement);
  const yaw0 = await page.evaluate(() => window.__sbi.player.yaw);
  await page.mouse.move(240, 120, { steps: 8 });
  const yaw1 = await page.evaluate(() => window.__sbi.player.yaw);
  r.lookDelta = +Math.abs(yaw1 - yaw0).toFixed(3);
  console.log(`pointerLock=${r.pointerLock} lookΔ=${r.lookDelta}`);
  await page.keyboard.press("Escape");

  // on-screen touch joystick (mobile path)
  r.joystick = await page.evaluate(async () => {
    const el = document.querySelector("[data-joystick]") ?? document.querySelector(".joystick");
    if (!el) return "no-joystick-element";
    return "present";
  });
  console.log("joystick element:", r.joystick);

  console.log("\n=== MOVEMENT SUMMARY ===");
  console.log(JSON.stringify(r, null, 2));
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
