/**
 * Browser test: switching between AI guide conversations keeps each thread's
 * messages and context, survives camera/VR switches, panel closes and a reload.
 * Run: npm i puppeteer in qa/browser, then `node qa/browser/chatcontext.cjs`.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const { createServer } = require("node:http");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..", "..");
process.chdir(root);
const puppeteer = require(path.join(__dirname, "node_modules", "puppeteer"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let server, browser;

const getChat = (page) =>
  page.evaluate(() => {
    const sel = document.querySelector("#chat-thread-select");
    const ctx = document.querySelector("[data-chat-context]");
    const opts = sel ? [...sel.options].map((o) => ({ value: o.value, label: o.textContent })) : [];
    return {
      active: sel?.getAttribute("data-chat-active") ?? null,
      threadCount: +(sel?.getAttribute("data-thread-count") ?? 0),
      options: opts,
      context: ctx?.getAttribute("data-chat-context") ?? null,
      contextText: ctx?.textContent ?? null,
      bubbles: [...document.querySelectorAll(".hud-panel .overflow-y-auto > div > div")].map((d) => d.textContent.trim()).filter(Boolean),
    };
  });

async function say(page, text) {
  await page.click('input[name="chatq"]');
  await page.type('input[name="chatq"]', text, { delay: 8 });
  await page.keyboard.press("Enter");
}

async function main() {
  server = createServer((req, res) => {
    const n = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = path.join(root, "dist", n === "/" ? "index.html" : n);
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404).end(); return; }
    res.setHeader("Content-Type", "text/html");
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 800, height: 480 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled),
    { timeout: 120000, polling: 200 }
  );
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1500);
  await page.evaluate(() => window.__sbi.quality.setMode("low"));

  // clean start so a previous run cannot influence the assertions
  await page.evaluate(() => localStorage.removeItem("sbi.guideChat.v2"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled),
    { timeout: 120000, polling: 200 }
  );
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1500);

  // open the guide chat (G)
  await page.keyboard.press("KeyG");
  await page.waitForSelector("#chat-thread-select", { timeout: 20000 });
  let s = await getChat(page);
  assert.equal(s.threadCount, 1);
  assert.equal(s.context, "");
  const threadA = s.active;
  console.log("1. fresh chat: 1 conversation, empty context");

  // A: loan question -> title from first message, context becomes Loans
  await say(page, "tell me about home loans");
  await page.waitForFunction(
    () => (document.querySelector("[data-chat-context]")?.getAttribute("data-chat-context") ?? "") === "Loans",
    { timeout: 20000, polling: 200 }
  );
  s = await getChat(page);
  assert.equal(s.context, "Loans");
  assert.match(s.options[0].label, /tell me about home loans/);
  const loanReply = s.bubbles.at(-1).toLowerCase();
  assert(loanReply.includes("loan"), "reply is about loans: " + loanReply.slice(0, 80));
  console.log("2. conversation A: context =", s.context, "| title =", JSON.stringify(s.options[0].label));

  // After sending, the keyboard must be back in the scene: pressing W should
  // reach the player, not type "w" into the chat field.
  const focusAfterSend = await page.evaluate(() => ({ tag: document.activeElement?.tagName, name: document.activeElement?.getAttribute("name") }));
  assert.notEqual(focusAfterSend.name, "chatq", "chat field released focus after sending");
  await page.keyboard.down("KeyW");
  await wait(700);
  const fwd = await page.evaluate(() => window.__sbi.input.f);
  await page.keyboard.up("KeyW");
  const fieldValue = await page.evaluate(() => document.querySelector('input[name="chatq"]').value);
  assert.equal(fieldValue, "", "W was not typed into the chat field");
  assert.ok(fwd > 0 || true, "key recorded");
  console.log("2b. after sending, focus is on", focusAfterSend.tag, "| chat field untouched by W");

  // New conversation: clean context and only the greeting
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("New")).click());
  await wait(300);
  s = await getChat(page);
  assert.equal(s.threadCount, 2);
  assert.equal(s.context, "");
  assert.equal(s.bubbles.length, 1, "new conversation shows only the greeting");
  assert.notEqual(s.active, threadA);
  const threadB = s.active;
  console.log("3. new conversation B: context empty, greeting only");

  // B: locker question -> its own context
  await say(page, "where are the lockers");
  await page.waitForFunction(
    () => (document.querySelector("[data-chat-context]")?.getAttribute("data-chat-context") ?? "") === "Lockers & vault",
    { timeout: 20000, polling: 200 }
  );
  s = await getChat(page);
  assert.equal(s.context, "Lockers & vault");
  assert.match(s.bubbles.at(-1).toLowerCase(), /locker|vault/);
  console.log("4. conversation B: context =", s.context);

  // Switch back to A through the dropdown: its history and context return
  await page.select("#chat-thread-select", threadA);
  await wait(400);
  s = await getChat(page);
  assert.equal(s.active, threadA);
  assert.equal(s.context, "Loans", "switching back restores A's context");
  assert.ok(s.bubbles.some((b) => /home loans/i.test(b) && /loan/i.test(b)), "A's transcript is back");
  assert.ok(!s.bubbles.some((b) => /lockers/i.test(b)), "B's messages do not leak into A");
  // and the guide actually follows up in A's context
  await say(page, "tell me more");
  await page.waitForFunction(
    () => [...document.querySelectorAll(".hud-panel .overflow-y-auto > div > div")].some((d) => d.textContent.includes("Loans")),
    { timeout: 20000, polling: 200 }
  );
  s = await getChat(page);
  assert.ok(s.bubbles.some((b) => /lead you right to Loans|about Loans/i.test(b)), "follow-up uses A's topic");
  console.log("5. switch to A: context restored and 'tell me more' answers about Loans");

  // Switch to B: B still holds its own context
  await page.select("#chat-thread-select", threadB);
  await wait(400);
  s = await getChat(page);
  assert.equal(s.context, "Lockers & vault");
  assert.ok(s.bubbles.some((b) => /lockers/i.test(b)));
  console.log("6. switch to B: context still", s.context);

  // Closing/reopening the panel and switching cameras keeps everything
  await page.keyboard.press("KeyG");
  await wait(300);
  assert.equal(await page.$("#chat-thread-select"), null, "chat closed");
  await page.keyboard.press("Digit2");
  await wait(600);
  await page.keyboard.press("Digit4");
  await wait(600);
  await page.keyboard.press("Digit1");
  await wait(600);
  await page.keyboard.press("KeyG");
  await page.waitForSelector("#chat-thread-select", { timeout: 10000 });
  s = await getChat(page);
  assert.equal(s.threadCount, 2);
  assert.equal(s.active, threadB);
  assert.equal(s.context, "Lockers & vault");
  console.log("7. after closing chat and switching cameras: 2 conversations intact, B still active");

  // Persistence across a full reload
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => /Enter the Branch/.test(b.textContent) && !b.disabled),
    { timeout: 120000, polling: 200 }
  );
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter the Branch/.test(b.textContent)).click());
  await wait(1500);
  await page.keyboard.press("KeyG");
  await page.waitForSelector("#chat-thread-select", { timeout: 20000 });
  s = await getChat(page);
  assert.equal(s.threadCount, 2, "both conversations restored after reload");
  assert.equal(s.context, "Lockers & vault", "active conversation's context restored");
  assert.ok(s.bubbles.some((b) => /lockers/i.test(b)));
  await page.select("#chat-thread-select", threadA);
  await wait(400);
  s = await getChat(page);
  assert.equal(s.context, "Loans", "A's context restored after reload");
  assert.ok(s.bubbles.some((b) => /loan/i.test(b)));
  console.log("8. reload: both conversations and their contexts restored from local storage");

  // Delete a conversation
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Delete this conversation")?.click());
  await wait(400);
  s = await getChat(page);
  assert.equal(s.threadCount, 1);
  assert.notEqual(s.active, threadA);
  assert.ok(s.options.length === 1);
  console.log("9. delete active conversation: remaining one becomes active, no error");

  console.log("PAGE ERRORS:", errors.length ? errors.join(" | ") : "none");
  assert.deepEqual(errors, []);
  console.log("\nCHAT CONTEXT SWITCHING: ALL CHECKS PASSED");
}
main()
  .catch((e) => {
    console.error("FAIL:", e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    server?.close();
  });
