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
  // Emulate a phone so the joystick renders
  await page.setViewport({ width: 800, height: 400, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1200);
  await page.evaluate(() => window.__sbi.quality.setMode("low"));
  await wait(1000);

  const joy = await page.evaluate(() => {
    // the pad is the div that carries the knob child
    const knob = [...document.querySelectorAll("div")].find((d) => d.className.includes("h-12 w-12 rounded-full"));
    return { padFound: !!knob?.parentElement, padClass: knob?.parentElement?.className.slice(0, 60) };
  });
  console.log("joystick present:", JSON.stringify(joy));
  if (!joy.padFound) { console.log("JOYSTICK NOT RENDERED — cannot test"); return; }

  const box = await page.evaluate(() => {
    const knob = [...document.querySelectorAll("div")].find((d) => d.className.includes("h-12 w-12 rounded-full"));
    const r = knob.parentElement.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
  });
  console.log("pad centre:", JSON.stringify(box));

  const pos0 = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
  // Push the stick forward (up) for a while
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    await page.mouse.move(box.x, box.y - (i / steps) * box.w * 0.34);
    await wait(25);
  }
  await page.mouse.down();
  for (let i = 0; i < 6; i++) { await wait(900); }
  const joyState = await page.evaluate(() => ({ ...window.__sbi.joy }));
  console.log("joy while pushed forward:", JSON.stringify(joyState));
  await page.mouse.up();
  const pos1 = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
  const dist = +Math.hypot(pos1[0]-pos0[0], pos1[1]-pos0[1]).toFixed(2);
  console.log(`joystick-forward moved: ${dist}m  (frames=${await page.evaluate(()=>window.__sbi.frames)})`);

  // knob should be visually displaced
  const knobTransform = await page.evaluate(() => document.querySelector("div[class*='h-12 w-12']")?.style.transform);
  console.log("knob transform:", knobTransform);

  // strafe right
  const p0 = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
  await page.mouse.move(box.x + box.w * 0.34, box.y);
  await page.mouse.down();
  await wait(2500);
  const j2 = await page.evaluate(() => ({ ...window.__sbi.joy }));
  await page.mouse.up();
  const p1 = await page.evaluate(() => { const p = window.__sbi.player.pos; return [p.x, p.z]; });
  console.log(`joy right: joy=${JSON.stringify(j2)} moved ${Math.hypot(p1[0]-p0[0], p1[1]-p0[1]).toFixed(2)}m`);

  // release must zero it
  await wait(400);
  const j3 = await page.evaluate(() => ({ ...window.__sbi.joy }));
  console.log("joy after release:", JSON.stringify(j3), "(all zeros expected)");
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
