const assert = require("node:assert/strict");
const path = require("node:path");
const { createServer } = require("node:http");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..", "..");
process.chdir(root);
const puppeteer = require(path.join(__dirname, "node_modules", "puppeteer"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let server, browser;

async function main() {
  const MIME = { ".glb": "model/gltf-binary", ".js": "text/javascript", ".html": "text/html" };
  server = createServer((req, res) => {
    const n = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = path.join(root, "dist", n === "/" ? "index.html" : n);
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Content-Type", MIME[path.extname(f)] ?? "application/octet-stream");
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1120, height: 700 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("favicon")) console.log("  [console.error]", m.text().slice(0, 200));
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled),
    { timeout: 120000, polling: 200 }
  );
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(2000);

  const readPos = () =>
    page.evaluate(() => {
      const p = window.__sbi.player.pos;
      return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
    });
  const walk = async (key, ms) => {
    const b = await readPos();
    await page.keyboard.down(key);
    await wait(ms);
    await page.keyboard.up(key);
    const a = await readPos();
    return { from: b, to: a, dist: +Math.hypot(a.x - b.x, a.z - b.z).toFixed(2) };
  };

  console.log("start:", JSON.stringify(await readPos()));
  const results = {};

  results.W = (await walk("KeyW", 2500)).dist;
  console.log(`W 2.5s  -> ${results.W}m`);
  results.A = (await walk("KeyA", 1500)).dist;
  console.log(`A 1.5s  -> ${results.A}m`);
  results.S = (await walk("KeyS", 1200)).dist;
  console.log(`S 1.2s  -> ${results.S}m`);
  results.D = (await walk("KeyD", 1200)).dist;
  console.log(`D 1.2s  -> ${results.D}m`);
  results.ArrowUp = (await walk("ArrowUp", 1200)).dist;
  console.log(`ArrowUp -> ${results.ArrowUp}m`);

  results.run = (await walk("KeyW", 1800)).dist;
  console.log(`walk again -> ${results.run}m`);

  // jump
  const y0 = (await readPos()).y;
  await page.keyboard.press("Space");
  await wait(280);
  const y1 = (await readPos()).y;
  await wait(1000);
  const y2 = (await readPos()).y;
  results.jump = +(y1 - y0).toFixed(2);
  console.log(`jump: y0=${y0} peak-delta=${results.jump} settled=${y2}`);

  // mouse look
  await page.mouse.click(560, 350);
  await wait(700);
  const locked = await page.evaluate(() => !!document.pointerLockElement);
  await page.mouse.move(700, 350, { steps: 8 });
  results.lookYaw = await page.evaluate(() => +Math.abs(window.__sbi.player.yaw).toFixed(3));
  console.log(`pointerLock=${locked} |yaw| after mouse move=${results.lookYaw}`);
  await page.keyboard.press("Escape");
  await wait(500);

  // per camera mode
  for (const [key, name] of [["1", "fp"], ["2", "tp"]]) {
    await page.keyboard.press(key);
    await wait(900);
    results[name] = (await walk("KeyW", 1600)).dist;
    console.log(`${name} mode -> ${results[name]}m`);
  }

  // orbit must not move the player (free camera by design)
  await page.keyboard.press("4");
  await wait(800);
  const orbitBefore = await readPos();
  await page.keyboard.down("KeyW");
  await wait(800);
  await page.keyboard.up("KeyW");
  const orbitAfter = await readPos();
  results.orbitMove = +Math.hypot(orbitAfter.x - orbitBefore.x, orbitAfter.z - orbitBefore.z).toFixed(2);
  console.log(`orbit mode player moved ${results.orbitMove}m (0 is correct — orbit is a free camera)`);
  await page.keyboard.press("1");
  await wait(700);

  // upload an asset, keep it selected (gizmo active), then walk
  const { execSync } = require("node:child_process");
  execSync("npx esbuild qa/fixture.ts --bundle --format=iife --global-name=FixtureLib --outfile=dist/fixture.js --log-level=warning", {
    cwd: root,
    stdio: "ignore",
  });
  await page.addScriptTag({ url: "/fixture.js" });
  const glbB64 = await page.evaluate(async () => {
    const b = new Uint8Array(await FixtureLib.makeFixture());
    let s = "";
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  });
  fs.writeFileSync(path.join(__dirname, "fixture.glb"), Buffer.from(glbB64, "base64"));
  const input = await page.$("input[type=file]");
  await input.uploadFile(path.join(__dirname, "fixture.glb"));
  await wait(2500);
  results.placed = await page.evaluate(() => window.__sbi.assets.assets.length);
  results.selectedAfterUpload = await page.evaluate(() => window.__sbi.assets.selected);
  console.log(`assets placed=${results.placed} selected=${results.selectedAfterUpload}`);

  results.walkWithSelection = (await walk("KeyW", 1800)).dist;
  console.log(`walk with asset selected -> ${results.walkWithSelection}m`);

  await page.keyboard.press("Escape");
  await wait(700);
  results.walkAfterDeselect = (await walk("KeyW", 1800)).dist;
  console.log(`walk after deselect -> ${results.walkAfterDeselect}m`);

  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify(results, null, 2));
  console.log("PAGE ERRORS:", errors.length ? errors.join(" | ") : "none");
  assert.deepEqual(errors, []);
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
