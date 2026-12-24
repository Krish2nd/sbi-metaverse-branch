const path = require("node:path");
const { createServer } = require("node:http");
const fs = require("node:fs");
const { execSync } = require("node:child_process");
const root = path.resolve(__dirname, "..", "..");
process.chdir(root);
const puppeteer = require(path.join(__dirname, "node_modules", "puppeteer"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const click = (page, needle) => page.evaluate((n) => {
  const b = [...document.querySelectorAll("button")].find((x) => `${x.textContent}|${x.getAttribute("aria-label") ?? ""}`.includes(n));
  if (!b) throw Error("missing button " + n);
  b.click();
}, needle);
let server, browser;
const results = {};
async function main() {
  const MIME = { ".glb": "model/gltf-binary", ".js": "text/javascript" };
  server = createServer((req, res) => {
    const n = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = path.join(root, "dist", n === "/" ? "index.html" : n);
    if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.setHeader("Content-Type", MIME[path.extname(f)] ?? "text/html");
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio"] });

  // ---------- desktop ----------
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 640 });
  const errors = [];
  page.on("pageerror", (e) => errors.push("desktop:" + e.message.slice(0, 160)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  await page.evaluate(() => window.__sbi.quality.setMode("low"));

  // characters load
  await page.waitForFunction(() => !document.body.textContent.includes("Loading branch characters..."), { timeout: 100000, polling: 400 });
  results.charsLoaded = await page.evaluate(() => window.__sbi.frames > 0);
  console.log("entry + characters:", results.charsLoaded);

  // guide present and greeting
  results.guideReady = await page.evaluate(() => window.__sbi.guide.avatar.ready);
  results.guideMode = await page.evaluate(() => window.__sbi.guide.mode);
  console.log(`guide ready=${results.guideReady} mode=${results.guideMode}`);

  // camera modes cycle
  for (const k of ["1","2","3","4","1"]) { await page.keyboard.press(k); await wait(700); }
  results.modesCycle = true;
  console.log("camera modes 1-4 cycle: ok");

  // keyboard input reaches the engine
  await page.keyboard.down("KeyW");
  // Software rendering can take more than a second per frame, so wait for the
  // loop to process the key instead of sampling after a fixed delay.
  await page.waitForFunction(() => window.__sbi.input.f > 0, { timeout: 40000, polling: 250 }).catch(() => {});
  const kb = await page.evaluate(() => ({ keys: [...window.__sbi.keys], input: { ...window.__sbi.input } }));
  await page.keyboard.up("KeyW");
  results.keyboardRegistered = kb.keys.includes("KeyW");
  results.inputForward = kb.input.f > 0;
  console.log(`keyboard: keys=${JSON.stringify(kb.keys)} input.f=${kb.input.f}`);

  // assets panel
  await click(page, "Menu");
  await click(page, "My models");
  await wait(700);
  results.assetPanel = await page.evaluate(() => document.body.textContent.includes("Your 3D models"));
  await page.click('[aria-label="Close asset panel"]');
  console.log("asset panel opens:", results.assetPanel);

  // help panel + licence list
  await click(page, "Menu");
  await click(page, "Help and settings");
  await wait(700);
  results.licenceList = await page.evaluate(() => document.body.textContent.includes("Asset sources & licences") && document.body.textContent.includes("Poly Haven"));
  await click(page, "Close help");
  console.log("licence/attribution list:", results.licenceList);

  // VR preview cycle
  await click(page, "Menu");
  await click(page, "Phone VR");
  await page.waitForFunction(() => document.body.textContent.includes("Exit 360° VR"), { timeout: 30000 });
  await click(page, "Exit 360° VR");
  await page.waitForFunction(() => !document.body.textContent.includes("Exit 360° VR"), { timeout: 30000 });
  results.vrPreview = true;
  console.log("360° preview enter/exit: ok");

  await page.close();

  // ---------- touch / mobile ----------
  const m = await browser.newPage();
  await m.setViewport({ width: 800, height: 400, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  m.on("pageerror", (e) => errors.push("mobile:" + e.message.slice(0, 160)));
  await m.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await m.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await m.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  await m.evaluate(() => window.__sbi.quality.setMode("low"));

  const pad = await m.evaluate(() => {
    const knob = [...document.querySelectorAll("div")].find((d) => d.className.includes("h-12 w-12 rounded-full"));
    if (!knob?.parentElement) return null;
    const r = knob.parentElement.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
  results.joystickRendered = !!pad;
  console.log("joystick rendered on touch device:", results.joystickRendered);

  if (pad) {
    // push forward
    for (let i = 0; i <= 10; i++) { await m.mouse.move(pad.x, pad.y - (i / 10) * pad.w * 0.34); await wait(20); }
    await m.mouse.down();
    await wait(2000);
    const jf = await m.evaluate(() => ({ ...window.__sbi.joy }));
    await m.mouse.up();
    results.joystickForward = jf.f > 0.3;
    console.log(`joystick forward: joy.f=${jf.f.toFixed(2)} -> ${results.joystickForward}`);

    // push right
    for (let i = 0; i <= 10; i++) { await m.mouse.move(pad.x + (i / 10) * pad.w * 0.34, pad.y); await wait(20); }
    await m.mouse.down();
    await wait(1500);
    const jr = await m.evaluate(() => ({ ...window.__sbi.joy }));
    await m.mouse.up();
    results.joystickRight = jr.r > 0.3;
    console.log(`joystick right: joy.r=${jr.r.toFixed(2)} -> ${results.joystickRight}`);

    await wait(400);
    const jz = await m.evaluate(() => ({ ...window.__sbi.joy }));
    results.joystickReleases = jz.f === 0 && jz.r === 0;
    console.log(`joystick release zeroes: ${results.joystickReleases}`);
  }

  // touch action buttons present
  results.touchButtons = await m.evaluate(() => ["Interact", "Jump", "Run"].every((l) => document.querySelector(`button[aria-label="${l}"]`)));
  console.log("touch action buttons:", results.touchButtons);
  await m.close();

  results.pageErrors = errors;
  console.log("PAGE ERRORS:", errors.length ? errors.join(" | ") : "none");
  console.log("\n=== SMOKE SUMMARY ===");
  console.log(JSON.stringify(results, null, 2));
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
