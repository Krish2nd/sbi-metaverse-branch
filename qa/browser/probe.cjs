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
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) {
      res.writeHead(404).end();
      return;
    }
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1120, height: 700 });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled),
    { timeout: 120000, polling: 200 }
  );
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(2000);

  // 1. Are keys actually reaching the key set?
  await page.keyboard.down("KeyW");
  await wait(400);
  const keysHeld = await page.evaluate(() => {
    // the key Set is internal; infer via inputState through a probe call
    const g = window.__sbi;
    return { hasProbe: !!g, mode: g ? undefined : undefined };
  });
  await page.keyboard.up("KeyW");

  // 2. Drive player.update directly with a known input, bypassing the app loop.
  const direct = await page.evaluate(async () => {
    const g = window.__sbi;
    const { moveBody, resolveVertical } = g.physics;
    const p = g.player;
    const out = [];
    const input = { f: 1, b: 0, l: 0, r: 0, run: false, jump: false };

    // teleport to a wide-open indoor spot first
    p.teleport(0, 0, 6, 0);
    const start = p.pos.clone();
    for (let i = 0; i < 120; i++) p.update(1 / 60, g.world.spatial, input, g.world.baseGround);
    out.push({
      where: "indoor open (0,0,6)",
      moved: +start.distanceTo(p.pos).toFixed(3),
      vel: [+p.vel.x.toFixed(2), +p.vel.z.toFixed(2)],
      grounded: p.grounded,
    });

    // outdoor street
    p.teleport(0, -0.45, 20.8, 0);
    const s2 = p.pos.clone();
    for (let i = 0; i < 120; i++) p.update(1 / 60, g.world.spatial, input, g.world.baseGround);
    out.push({
      where: "street (0,-0.45,20.8)",
      moved: +s2.distanceTo(p.pos).toFixed(3),
      vel: [+p.vel.x.toFixed(2), +p.vel.z.toFixed(2)],
      grounded: p.grounded,
    });

    // raw moveBody with no player wrapper, at the street spot
    p.teleport(0, -0.45, 20.8, 0);
    const s3 = p.pos.clone();
    for (let i = 0; i < 120; i++) {
      moveBody(g.world.spatial, p.body, 0, 0.03, g.world.baseGround, { stepHeight: 0.25, snapDown: 0.3 });
      resolveVertical(g.world.spatial, p.body, 1 / 60, g.world.baseGround, { stepHeight: 0.25, snapDown: 0.3 });
    }
    out.push({ where: "raw moveBody +Z at street", moved: +s3.distanceTo(p.pos).toFixed(3) });

    // raw moveBody at indoor open
    p.teleport(0, 0, 6, 0);
    const s4 = p.pos.clone();
    for (let i = 0; i < 120; i++) {
      moveBody(g.world.spatial, p.body, 0, 0.03, 0, { stepHeight: 0.25, snapDown: 0.3 });
      resolveVertical(g.world.spatial, p.body, 1 / 60, 0, { stepHeight: 0.25, snapDown: 0.3 });
    }
    out.push({ where: "raw moveBody +Z indoor", moved: +s4.distanceTo(p.pos).toFixed(3) });

    return out;
  });
  console.log("=== direct physics probe ===");
  for (const r of direct) console.log(JSON.stringify(r));

  // 3. What does the live loop see as input? Instrument by reading velocity.
  const live = await page.evaluate(async () => {
    const g = window.__sbi;
    const p = g.player;
    p.teleport(0, 0, 6, 0);
    const s = p.pos.clone();
    // simulate the app's key handling by dispatching real key events
    return null;
  });

  await page.keyboard.down("KeyW");
  await wait(1200);
  const liveVel = await page.evaluate(() => {
    const p = window.__sbi.player;
    return { pos: [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)], vel: [+p.vel.x.toFixed(2), +p.vel.z.toFixed(2)], grounded: p.grounded };
  });
  await page.keyboard.up("KeyW");
  console.log("=== live loop while W held ===", JSON.stringify(liveVel));
}
main()
  .catch((e) => {
    console.error("FAIL", e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    server?.close();
  });
