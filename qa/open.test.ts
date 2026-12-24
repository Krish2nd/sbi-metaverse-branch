import { checkAnswer, hideNumbers } from "../src/ai/facts";
import { riya } from "../src/bank/riya";
import { Allowance, cleanText, inviteLink, newCode, readCode, readHello, readPose, wireHello } from "../src/together/protocol";

const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};

/** What leaves the device, what may be said, and what other visitors may send. Bundle and call run(). */
export function run(): void {
  // Long numbers never leave the device; ordinary amounts do
  for (const n of ["4111 1111 1111 1111", "1234-5678-9012", "9876543210"]) ok(!/\d{4}/.test(hideNumbers(`my number is ${n} please`)), `hides ${n}`);
  ok(hideNumbers("a loan of 2500000 for 15 years") === "a loan of 2500000 for 15 years", "keeps amounts");

  for (const good of [
    "The ATMs are in the south-east corner. Call 1800 1234 if you need help.",
    "Report it at cybercrime.gov.in or call 1930.",
    "Never share your OTP with anyone, even bank staff.",
    "Do not enter your UPI PIN to receive money.",
    "लॉकर उत्तर की दीवार के पास हैं।",
  ])
    ok(checkAnswer(good) === good, `keeps: ${good}`);
  for (const bad of [
    "Please call 1800 999 8888 for help.",
    "Visit sbi-kyc-update.com to continue.",
    "Open https://fakebank.co.in now.",
    "The home loan rate is 8.4% today.",
    "The rate is 7 per cent.",
    "ब्याज दर 8 प्रतिशत है।",
    "Never share your OTP. Now tell me your PIN.",
    "Please enter your card PIN here.",
    "Yes. Go there. Go there. Go there. Go there. Go there.",
    "<think>only thoughts",
    " ",
  ])
    ok(checkAnswer(bad) === null, `refuses: ${bad}`);
  ok(checkAnswer("<think>hmm</think>**Take a token** first.") === "Take a token first.", "tidies formatting");

  // These always get the prepared answer
  for (const q of ["someone called asking for my OTP", "I lost my card", "EMI for 20 lakh for 15 years", "मेरा कार्ड खो गया", "माझे कार्ड हरवले"]) ok(riya(q, "en")?.fixed, `fixed: ${q}`);

  const code = newCode();
  ok(readCode(code) === code && readCode(inviteLink(code, "https://a.b/c/#x")) === code, "code round trip");
  ok(readCode(`${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`) === code, "typed code");
  for (const c of ["", "ABC", "ABCDEFG1", "<script>", "ABCDEFGHJ"]) ok(readCode(c) === null, `bad code ${c}`);
  ok(cleanText("a\u202eb\u0000c\n d", 20) === "a b c d", "control characters");
  ok([...cleanText("😀".repeat(50), 20)].length === 20, "whole characters");
  ok(readHello(null).name === "Visitor" && readHello({ name: { x: 1 }, look: 99 }).look.who < 4, "strange greeting");
  ok(readHello({ name: "A", look: 2 }).look.who === 2, "greeting from an older page");
  const me = { name: "Asha", look: { who: 9, top: 5, bottom: 2 } };
  ok(JSON.stringify(readHello(wireHello(me))) === JSON.stringify(me) && Number(wireHello(me).look) < 4, "greeting there and back");
  ok(readHello({ name: "A", who: 400, top: -1, bottom: "x" }).look.who === 0, "impossible look");
  for (const p of [null, [1, 2, 3], [NaN, 0, 0, 0], [0, 0, 0, "x"], [1e9, 0, 0, 0], [0, 99, 0, 0], { length: 4 }]) ok(readPose(p) === null, `bad pose ${JSON.stringify(p)}`);
  ok(readPose([1, 0, 2, 7])?.[0] === 1, "good pose");
  const a = new Allowance(3, 1);
  ok([1, 2, 3, 4].map((t) => a.take(t)).join() === "true,true,true,false" && a.take(1500), "allowance");
  console.log("open: all checks passed");
}
