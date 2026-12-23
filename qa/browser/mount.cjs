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
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 300)));
  page.on("console", (m) => console.log(`[${m.type()}]`, m.text().slice(0, 400)));
  await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled), { timeout: 120000, polling: 200 });
  const boot = await page.evaluate(() => ({
    bootErrorShown: document.body.innerText.includes("Unable to load 3D"),
    bodyText: document.body.innerText.slice(0, 400),
  }));
  console.log("before enter:", JSON.stringify(boot));
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1500);
  const f0 = await page.evaluate(() => window.__sbi?.frames);
  await wait(3000);
  const f1 = await page.evaluate(() => window.__sbi?.frames);
  const vis = await page.evaluate(() => ({ hidden: document.hidden, vis: document.visibilityState, hasFocus: document.hasFocus() }));
  console.log("page state:", JSON.stringify(vis));
  console.log(`frames ${f0} -> ${f1}`);
  const state = await page.evaluate(() => ({
    hasG: !!window.__sbi,
    bootError: document.body.innerText.includes("Unable to load 3D"),
    canvases: document.querySelectorAll("canvas").length,
    err: window.__sbi?.loopErrors?.slice(0,2),
  }));
  console.log("after enter:", JSON.stringify(state));
}
main().catch(e=>{console.error("FAIL",e.message);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
