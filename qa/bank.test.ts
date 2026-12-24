import { emi, inWords, notesFor, sampleEligibility } from "../src/bank/account";
import { detectLang } from "../src/bank/lang";
import { fixTypos, riya } from "../src/bank/riya";

const ok = (c: unknown, m: string) => {
  if (!c) throw new Error(m);
};
const eq = (a: unknown, b: unknown, m: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);

/** Money sums, language detection and Riya's own answers. Bundle and call run(). */
export function run(): void {
  // Standard reducing-balance figure: ₹30 lakh, 8.5%, 20 years
  eq(Math.round(emi(3000000, 8.5, 240)), 26035, "home loan EMI");
  eq(emi(12000, 0, 12), 1000, "zero-rate EMI");
  ok(emi(sampleEligibility(60000, 0, 9, 240), 9, 240) <= 30000, "eligibility stays within half of pay");
  eq(sampleEligibility(20000, 12000, 9, 240), 0, "no room for a loan");

  for (let n = 100; n <= 40000; n += 100) {
    const list = notesFor(n);
    ok(list && list.reduce((s, [v, k]) => s + v * k, 0) === n, `notes for ${n}`);
  }
  eq(notesFor(150), null, "no notes for 150");
  eq(inWords(125430), "one lakh twenty-five thousand four hundred thirty", "words");
  eq(inWords(20000000), "two crore", "crore");

  eq(detectLang("मेरा कार्ड खो गया", "en"), "hi", "Hindi");
  eq(detectLang("माझे कार्ड हरवले आहे", "en"), "mr", "Marathi");
  eq(detectLang("mera card kho gaya", "en"), "hi", "Latin Hindi");
  eq(detectLang("maza card haravle", "en"), "mr", "Latin Marathi");
  eq(detectLang("Where is the ATM?", "en"), "en", "English");

  const about = (q: string, lang: "en" | "hi" | "mr" = "en") => riya(q, lang);
  eq(about("मेरा कार्ड खो गया")?.desk, "card", "lost card, Hindi");
  eq(about("माझे कार्ड हरवले")?.desk, "card", "lost card, Marathi");
  eq(about("mera card kho gaya")?.desk, "card", "lost card, Latin Hindi");
  eq(about("खाता कैसे खोलें?")?.desk, "account", "open account");
  eq(about("पैसे कसे भरायचे?", "mr")?.desk, "cdm", "deposit, Marathi");
  eq(about("ATM कुठे आहे?")?.hotspotId, "atm1", "ATM, Marathi");
  eq(about("स्वच्छतागृह कुठे आहे?")?.hotspotId, "wc_acc_gf", "washroom, Marathi");
  eq(about("someone cheated me online")?.desk, "call", "fraud");
  eq(about("Where is the washroom?"), null, "the guide keeps its own English answers");
  eq(about("Tell me about lockers"), null, "lockers stay with the guide");
  ok(about("Washrooms", "hi")?.lang === "hi", "English word, Hindi chosen");
  const sum = about("EMI for 20 lakh for 15 years at 9%");
  ok(sum?.text.includes("₹20,285"), `EMI sum: ${sum?.text}`);
  ok(about("20 लाख के लोन की 15 साल की EMI?")?.text.includes("₹20,285"), "EMI in Hindi");
  ok(about("20 लाख कर्जाचा 15 वर्षांचा EMI?")?.lang === "mr", "EMI in Marathi");
  ok(about("what is my balance")?.text.includes("₹25,000"), "practice balance");

  eq(fixTypos("wher is the passbok kiosk"), "wher is the passbook kiosk", "typo");
  eq(fixTypos("accuont opning"), "account opning", "swapped letters");
  eq(fixTypos("how much does the counter count"), "how much does the counter count", "good words stay");
  for (const q of ["mujhe kisi ne call pe OTP maanga hai", "किसी ने फोन पर OTP माँगा", "someone called asking for my PIN"])
    if (riya(q, "en")?.desk !== "call") throw new Error(`An OTP request must get the fraud answer: ${q}`);
  for (const q of ["Is there WhatsApp banking?", "how to see my real balance", "missed call balance", "व्हाट्सऐप से बैलेंस कैसे देखें?", "व्हॉट्सॲपवर शिल्लक कशी पाहायची?", "मेरा असली बैलेंस"])
    if (riya(q, "en")?.desk !== "whatsapp") throw new Error(`WhatsApp banking: ${q}`);
  if (riya("someone on whatsapp asked for my OTP", "en")?.desk !== "call") throw new Error("A cheat on WhatsApp is fraud");
  if (riya("how do I set a new PIN", "en")?.desk === "call") throw new Error("Setting a PIN is not fraud");
  if (riya("चेक कैसे जमा करें?", "en")?.hotspotId !== "cheque") throw new Error("Cheques go to the drop box");
  console.log("bank: all checks passed");
}
