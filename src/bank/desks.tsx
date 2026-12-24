import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import type { IconName } from "../sbi/icons";
import { emi, inWords, notesFor, post, practice, rupees, sampleEligibility, type Practice, type Txn } from "./account";
import { useLang, useSaved } from "./lang";
import { Choice, Notes, Says, Steps, type Branch } from "./ui";

const tokenNo = (n: number) => `T-${String(n).padStart(3, "0")}`;
const when = (at: number) => new Date(at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Bank entries are stored in English and shown in the visitor's language. */
function useEntry(): (what: string) => string {
  const { t } = useLang();
  return (what) =>
    ({
      "Cash withdrawal, counter": t("Cash withdrawal, counter", "नकद निकासी, काउंटर", "रोख काढली, काउंटर"),
      "Cash deposit, counter": t("Cash deposit, counter", "नकद जमा, काउंटर", "रोख भरली, काउंटर"),
      "ATM withdrawal": t("ATM withdrawal", "ATM निकासी", "ATM मधून काढले"),
      "Cash deposit, CDM": t("Cash deposit, CDM", "नकद जमा, CDM", "रोख भरली, CDM"),
    })[what] ?? what;
}

function Receipt({ title, rows }: { title: string; rows: [string, string][] }) {
  const { t } = useLang();
  return (
    <div className="paper receipt">
      <p className="text-center text-sm font-semibold">{title}</p>
      <p className="mb-2 text-center text-xs text-ink-2">{t("Practice receipt. No real money.", "अभ्यास रसीद। असली पैसा नहीं।", "सराव पावती. खरे पैसे नाहीत.")}</p>
      <dl className="space-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-ink-2">{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Entries({ txns }: { txns: Txn[] }) {
  const { t } = useLang();
  const entry = useEntry();
  if (!txns.length) return <p className="text-sm text-ink-2">{t("No entries yet. Withdraw or deposit something first.", "अभी कोई एंट्री नहीं। पहले कुछ निकालें या जमा करें।", "अजून नोंद नाही. आधी काही काढा किंवा भरा.")}</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {txns.map((x, i) => (
        <li key={i} className="flex items-baseline gap-3 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{entry(x.what)}</span>
            <span className="block text-xs text-ink-2">{when(x.at)}</span>
          </span>
          <span className="text-right">
            <span className={`block font-semibold ${x.amount < 0 ? "font-semibold text-bad" : "text-good"}`}>{x.amount < 0 ? "−" : "+"}{rupees(Math.abs(x.amount))}</span>
            <span className="block text-xs text-ink-2">{rupees(x.balance)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Counter visit ----------------
export function TellerVisit({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const [job, setJob] = useState<"withdraw" | "deposit" | null>(null);
  const [priority, setPriority] = useState(false);
  const [token, setToken] = useState<number | null>(null);
  const [step, setStep] = useState<"slip" | "wait" | "counter" | "done">("slip");
  const [amount, setAmount] = useState("");
  const [signed, setSigned] = useState(false);
  const [end, setEnd] = useState(0);
  const n = Number(amount) || 0;
  const out = job === "withdraw";
  const counter = priority ? 5 : out ? 1 : 2;
  const called = token !== null && branch.serving >= token;
  const announced = useRef(false);

  useEffect(() => {
    if (step !== "wait" || !called || token === null || announced.current) return;
    announced.current = true;
    branch.beep("ok");
    branch.speak(t(`Token ${token}, please come to counter ${counter}.`, `टोकन नंबर ${token}, कृपया काउंटर ${counter} पर आएँ।`, `टोकन क्रमांक ${token}, कृपया काउंटर ${counter} वर या.`));
  }, [called, step]);

  const error = !amount
    ? ""
    : n < 100 || n % 100
      ? t("Enter a multiple of ₹100.", "₹100 के गुणज में राशि लिखें।", "₹100 च्या पटीत रक्कम लिहा.")
      : n > 40000
        ? t("Keep it to ₹40,000 or less for this practice.", "इस अभ्यास में ₹40,000 तक की राशि लिखें।", "या सरावात ₹40,000 पर्यंतची रक्कम लिहा.")
        : out && n > acc.balance
          ? t(`The account has only ${rupees(acc.balance)}.`, `खाते में केवल ${rupees(acc.balance)} हैं।`, `खात्यात फक्त ${rupees(acc.balance)} आहेत.`)
          : "";
  const steps = [t("Slip", "पर्ची", "स्लिप"), t("Queue", "कतार", "रांग"), t("Counter", "काउंटर", "काउंटर"), t("Receipt", "रसीद", "पावती")];

  if (!job)
    return (
      <>
        <p className="desk-lead">{t("Fill in a slip, wait for your token and deal with the teller, just as you would at a branch.", "पर्ची भरें, टोकन का इंतज़ार करें और टेलर से काम कराएँ, ठीक असली शाखा की तरह।", "स्लिप भरा, टोकनची वाट पाहा आणि टेलरकडून काम करून घ्या, अगदी खऱ्या शाखेप्रमाणे.")}</p>
        <div className="-mx-2 space-y-0.5">
          <Choice icon="cash" title={t("Withdraw cash", "नकद निकालें", "रोख काढा")} note={t("Counter 1, withdrawal slip", "काउंटर 1, निकासी पर्ची", "काउंटर 1, पैसे काढण्याची स्लिप")} onClick={() => setJob("withdraw")} />
          <Choice icon="deposit" title={t("Deposit cash", "नकद जमा करें", "रोख भरा")} note={t("Counter 2, pay-in slip", "काउंटर 2, जमा पर्ची", "काउंटर 2, पैसे भरण्याची स्लिप")} onClick={() => setJob("deposit")} />
        </div>
        <label className="desk-check mt-4">
          <input type="checkbox" checked={priority} onChange={(e) => setPriority(e.target.checked)} />
          {t("Use the lowered priority counter", "कम ऊँचाई वाला प्राथमिकता काउंटर चुनें", "कमी उंचीचा प्राधान्य काउंटर वापरा")}
        </label>
      </>
    );

  if (step === "slip")
    return (
      <>
        <Steps at={0} names={steps} />
        <div className="paper">
          <p className="mb-3 border-b border-line pb-2 text-center text-sm font-semibold">{out ? t("Withdrawal slip", "निकासी पर्ची", "पैसे काढण्याची स्लिप") : t("Pay-in slip", "जमा पर्ची", "पैसे भरण्याची स्लिप")}</p>
          <dl className="mb-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-ink-2">{t("Account", "खाता", "खाते")}</dt><dd className="font-semibold">{acc.number}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">{t("Date", "तारीख", "तारीख")}</dt><dd className="font-semibold">{new Date().toLocaleDateString("en-IN")}</dd></div>
          </dl>
          <label className="block text-sm font-semibold" htmlFor="slip-amount">{t("Amount in rupees", "राशि, रुपये में", "रक्कम, रुपयांमध्ये")}</label>
          <input id="slip-amount" inputMode="numeric" autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, "").slice(0, 6)); setSigned(false); }} className="paper-field" placeholder="2000" aria-invalid={!!error} aria-describedby="slip-note" />
          <p id="slip-note" className={`mt-1 min-h-5 text-sm ${error ? "font-semibold text-bad" : "text-ink-2"}`}>{error || (n ? `${t("In words", "शब्दों में", "अक्षरी")}: ${inWords(n)} rupees only` : "")}</p>
          <button disabled={!n || !!error} onClick={() => { setSigned(true); branch.beep("key"); }} className="sign" aria-pressed={signed}>
            {signed ? <span className="font-[cursive] text-xl italic text-link">{acc.name || "Practice User"}</span> : t("Tap here to sign", "हस्ताक्षर के लिए यहाँ दबाएँ", "सहीसाठी इथे दाबा")}
          </button>
        </div>
        <div className="mt-4 flex gap-2.5">
          <button className="btn" onClick={() => setJob(null)}>{t("Back", "वापस", "मागे")}</button>
          <button
            className="btn btn-go flex-1"
            disabled={!signed || !!error}
            onClick={() => {
              setToken(branch.takeToken());
              branch.visit("lounge");
              setStep("wait");
            }}
          >
            {t("Take a token", "टोकन लें", "टोकन घ्या")}
          </button>
        </div>
      </>
    );

  if (step === "wait" && token !== null)
    return (
      <>
        <Steps at={1} names={steps} />
        <div className="rounded-2xl bg-fill p-5 text-center" aria-live="polite">
          <p className="text-sm text-ink-2">{t("Your token", "आपका टोकन", "तुमचे टोकन")}</p>
          <p className="text-6xl font-semibold tabular-nums text-link">{tokenNo(token)}</p>
          <p className="mt-3 text-[15px]">{called ? t(`Please come to counter ${counter}.`, `कृपया काउंटर ${counter} पर आएँ।`, `कृपया काउंटर ${counter} वर या.`) : t(`Now serving ${tokenNo(branch.serving)}`, `अभी ${tokenNo(branch.serving)} की बारी है`, `सध्या ${tokenNo(branch.serving)} चालू आहे`)}</p>
        </div>
        {called ? (
          <button className="btn btn-go mt-4 w-full" onClick={() => { branch.visit(`teller${counter}`); setStep("counter"); branch.speak(out ? t("Good morning. Please pass me the slip.", "नमस्ते। कृपया पर्ची दीजिए।", "नमस्कार. कृपया स्लिप द्या.") : t("Good morning. Please pass me the slip and the cash.", "नमस्ते। कृपया पर्ची और नकद दीजिए।", "नमस्कार. कृपया स्लिप आणि रोख द्या.")); }}>
            {t(`Go to counter ${counter}`, `काउंटर ${counter} पर जाएँ`, `काउंटर ${counter} वर जा`)}
          </button>
        ) : (
          <button className="btn mt-4 w-full" onClick={branch.callNow}>{t("Skip the wait", "इंतज़ार छोड़ें", "वाट पाहणे टाळा")}</button>
        )}
      </>
    );

  if (step === "counter") {
    const list = notesFor(n) ?? [];
    return (
      <>
        <Steps at={2} names={steps} />
        <Says who={t(`Teller, counter ${counter}`, `टेलर, काउंटर ${counter}`, `टेलर, काउंटर ${counter}`)}>
          {out
            ? t(`Your slip and signature match. Here is ${rupees(n)}. Please count it before you leave the counter.`, `पर्ची और हस्ताक्षर सही हैं। यह रहे ${rupees(n)}। काउंटर छोड़ने से पहले गिन लीजिए।`, `स्लिप आणि सही जुळतात. हे घ्या ${rupees(n)}. काउंटर सोडण्यापूर्वी मोजून घ्या.`)
            : t(`I have counted ${rupees(n)}. Please check that the amount and account number are right.`, `मैंने ${rupees(n)} गिन लिए हैं। कृपया राशि और खाता नंबर जाँच लीजिए।`, `मी ${rupees(n)} मोजले आहेत. कृपया रक्कम आणि खाते क्रमांक तपासा.`)}
        </Says>
        <div className="rounded-2xl bg-fill p-4"><Notes list={list} /></div>
        <button
          className="btn btn-go mt-4 w-full"
          onClick={() => {
            const b = post(out ? "Cash withdrawal, counter" : "Cash deposit, counter", out ? -n : n);
            if (b === null) return setStep("slip");
            setEnd(b);
            branch.beep("ok");
            setStep("done");
            branch.speak(t("Done. Here is your receipt. Have a good day.", "हो गया। यह रही आपकी रसीद। आपका दिन शुभ हो।", "झाले. ही तुमची पावती. तुमचा दिवस चांगला जावो."));
          }}
        >
          {out ? t("Counted, it is correct", "गिन लिया, सही है", "मोजले, बरोबर आहे") : t("Yes, that is right", "हाँ, सही है", "हो, बरोबर आहे")}
        </button>
      </>
    );
  }
  return (
    <>
      <Steps at={3} names={steps} />
      <Receipt
        title={out ? t("Cash withdrawal", "नकद निकासी", "रोख काढली") : t("Cash deposit", "नकद जमा", "रोख भरली")}
        rows={[[t("Amount", "राशि", "रक्कम"), rupees(n)], [t("Balance", "शेष राशि", "शिल्लक"), rupees(end)], [t("Counter", "काउंटर", "काउंटर"), String(counter)], [t("Token", "टोकन", "टोकन"), token === null ? "" : tokenNo(token)]]}
      />
      <button className="btn btn-go mt-4 w-full" onClick={() => { setJob(null); setStep("slip"); setAmount(""); setSigned(false); setToken(null); announced.current = false; }}>{t("Do another", "एक और करें", "आणखी एक करा")}</button>
    </>
  );
}

// ---------------- Loan calculator ----------------
const LOANS: { id: string; icon: IconName; name: [string, string, string]; amount: number; rate: number; years: number; max: number; maxYears: number }[] = [
  { id: "home", icon: "home", name: ["Home", "गृह", "गृह"], amount: 3000000, rate: 8.5, years: 20, max: 20000000, maxYears: 30 },
  { id: "car", icon: "car", name: ["Car", "कार", "कार"], amount: 800000, rate: 9, years: 5, max: 3000000, maxYears: 7 },
  { id: "study", icon: "id", name: ["Study", "शिक्षा", "शिक्षण"], amount: 1000000, rate: 9.5, years: 10, max: 7500000, maxYears: 15 },
  { id: "self", icon: "user", name: ["Personal", "व्यक्तिगत", "वैयक्तिक"], amount: 300000, rate: 12, years: 4, max: 2000000, maxYears: 6 },
];

export function Slide({ label, value, text, min, max, step, onChange }: { label: string; value: number; text: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-sm"><span className="text-ink-2">{label}</span><span className="text-base font-semibold tabular-nums">{text}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))} className="desk-range" />
    </label>
  );
}

export function LoanDesk() {
  const { t } = useLang();
  const [kind, setKind] = useState(LOANS[0]);
  const [amount, setAmount] = useState(kind.amount);
  const [rate, setRate] = useState(kind.rate);
  const [years, setYears] = useState(kind.years);
  const [income, setIncome] = useState(60000);
  const [other, setOther] = useState(0);
  const months = years * 12;
  const each = emi(amount, rate, months);
  const interest = each * months - amount;
  const share = amount / (amount + interest);
  const can = Math.min(kind.max, sampleEligibility(income, other, rate, months));
  const ring = 2 * Math.PI * 42;
  // How much of each year's payments goes to interest
  const bars: number[] = [];
  let left = amount;
  for (let y = 0; y < years; y++) {
    let paid = 0;
    for (let m = 0; m < 12; m++) {
      const i = (left * rate) / 1200;
      paid += i;
      left -= each - i;
    }
    bars.push(paid / (each * 12));
  }
  return (
    <>
      <div className="mb-4 grid grid-cols-4 gap-1.5" role="group" aria-label={t("Loan type", "लोन का प्रकार", "कर्जाचा प्रकार")}>
        {LOANS.map((l) => (
          <button key={l.id} aria-pressed={kind.id === l.id} onClick={() => { setKind(l); setAmount(l.amount); setRate(l.rate); setYears(l.years); }} className={`flex flex-col items-center gap-1 rounded-xl py-2.5 text-xs font-semibold ${kind.id === l.id ? "bg-accent text-on-accent" : "bg-fill text-ink hover:bg-fill-2"}`}>
            <Icon name={l.icon} />
            {t(...l.name)}
          </button>
        ))}
      </div>
      <div className="mb-4 flex items-center gap-4 rounded-2xl bg-fill p-4" aria-live="polite">
        <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="42" fill="none" stroke="var(--accent)" strokeOpacity="0.28" strokeWidth="13" />
          <circle cx="50" cy="50" r="42" fill="none" stroke="var(--accent)" strokeWidth="13" strokeDasharray={`${ring * share} ${ring}`} />
        </svg>
        <div className="min-w-0">
          <p className="text-sm text-ink-2">{t("Monthly EMI", "मासिक EMI", "मासिक EMI")}</p>
          <p className="text-3xl font-semibold tabular-nums">{rupees(each)}</p>
          <p className="mt-1 text-sm text-ink-2"><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-accent" />{t("Loan", "मूल राशि", "मूळ रक्कम")} {rupees(amount)}</p>
          <p className="text-sm text-ink-2"><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-accent/30" />{t("Interest", "ब्याज", "व्याज")} {rupees(interest)}</p>
        </div>
      </div>
      <div className="space-y-3.5">
        <Slide label={t("Loan amount", "लोन राशि", "कर्जाची रक्कम")} value={amount} text={rupees(amount)} min={50000} max={kind.max} step={50000} onChange={setAmount} />
        <Slide label={t("Interest rate a year", "सालाना ब्याज दर", "वार्षिक व्याजदर")} value={rate} text={`${rate}%`} min={5} max={24} step={0.05} onChange={(v) => setRate(Math.round(v * 100) / 100)} />
        <Slide label={t("Time to repay", "चुकाने का समय", "परतफेडीची मुदत")} value={years} text={`${years} ${t(years === 1 ? "year" : "years", "साल", "वर्षे")}`} min={1} max={kind.maxYears} step={1} onChange={setYears} />
      </div>
      <h3 className="desk-h3">{t("Interest share of each year's payments", "हर साल के भुगतान में ब्याज का हिस्सा", "दर वर्षीच्या हप्त्यांत व्याजाचा वाटा")}</h3>
      <div className="flex h-20 items-end gap-0.5 rounded-xl bg-fill p-2" role="img" aria-label={t(`Starts at ${Math.round(bars[0] * 100)}% interest and falls to ${Math.round(bars[bars.length - 1] * 100)}%`, `शुरू में ${Math.round(bars[0] * 100)}% ब्याज, अंत में ${Math.round(bars[bars.length - 1] * 100)}%`, `सुरुवातीला ${Math.round(bars[0] * 100)}% व्याज, शेवटी ${Math.round(bars[bars.length - 1] * 100)}%`)}>
        {bars.map((b, i) => (
          <span key={i} className="flex h-full flex-1 flex-col justify-end overflow-hidden rounded-sm bg-accent"><span className="block bg-[color-mix(in_srgb,var(--accent)_28%,var(--panel))]" style={{ height: `${b * 100}%` }} /></span>
        ))}
      </div>
      <h3 className="desk-h3">{t("What could you borrow?", "आप कितना लोन ले सकते हैं?", "तुम्हाला किती कर्ज मिळू शकेल?")}</h3>
      <div className="space-y-3.5">
        <Slide label={t("Monthly take-home pay", "मासिक हाथ में वेतन", "हातात येणारा मासिक पगार")} value={income} text={rupees(income)} min={10000} max={500000} step={5000} onChange={setIncome} />
        <Slide label={t("Other EMIs each month", "अन्य मासिक EMI", "इतर मासिक EMI")} value={other} text={rupees(other)} min={0} max={200000} step={1000} onChange={setOther} />
      </div>
      <p className={`mt-3 rounded-xl px-4 py-3 text-[15px] leading-snug ${can >= amount ? "bg-good-soft text-good" : "bg-warn-soft text-warn"}`} aria-live="polite">
        {can >= amount
          ? t(`On this income a loan of up to about ${rupees(can)} fits.`, `इस आय पर लगभग ${rupees(can)} तक का लोन ठीक बैठता है।`, `या उत्पन्नावर सुमारे ${rupees(can)} पर्यंतचे कर्ज बसते.`)
          : can > 0
            ? t(`This income supports about ${rupees(can)}. Try a smaller loan or a longer time.`, `इस आय पर लगभग ${rupees(can)} का लोन हो सकता है। कम राशि या लंबी अवधि चुनें।`, `या उत्पन्नावर सुमारे ${rupees(can)} कर्ज बसते. कमी रक्कम किंवा जास्त मुदत निवडा.`)
            : t("The other EMIs already use half of this income.", "अन्य EMI में ही आधी आय चली जाती है।", "इतर EMI मध्येच निम्मे उत्पन्न जाते.")}
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{t("Example rates only, not a bank offer. The estimate keeps all EMIs within half of your pay. A real bank also checks your credit score, age and papers.", "दरें केवल उदाहरण हैं, बैंक का प्रस्ताव नहीं। अनुमान में सभी EMI आपके वेतन के आधे तक रखी गई हैं। असली बैंक क्रेडिट स्कोर, उम्र और कागज़ात भी देखता है।", "दर फक्त उदाहरण आहेत, बँकेचा प्रस्ताव नाही. अंदाजात सर्व EMI पगाराच्या निम्म्यापर्यंत ठेवले आहेत. खरी बँक क्रेडिट स्कोअर, वय आणि कागदपत्रेही तपासते.")}</p>
    </>
  );
}

// ---------------- Account opening ----------------
export function Passbook({ acc }: { acc: Practice }) {
  const { t } = useLang();
  const kinds = { savings: t("Savings", "बचत", "बचत"), current: t("Current", "चालू", "चालू"), student: t("Student", "विद्यार्थी", "विद्यार्थी") };
  return (
    <div className="paper passbook">
      <div className="mb-3 flex items-center justify-between border-b-2 border-accent pb-2">
        <span className="font-semibold text-link">{t("Practice passbook", "अभ्यास पासबुक", "सराव पासबुक")}</span>
        <span className="text-xs text-ink-2">{t("Sample only", "केवल नमूना", "फक्त नमुना")}</span>
      </div>
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-2">{t("Name", "नाम", "नाव")}</dt><dd className="font-semibold">{acc.name || "Practice User"}</dd>
        <dt className="text-ink-2">{t("Account", "खाता", "खाते")}</dt><dd className="font-semibold">{acc.number}</dd>
        <dt className="text-ink-2">{t("Type", "प्रकार", "प्रकार")}</dt><dd className="font-semibold">{kinds[acc.kind]}</dd>
        {acc.nominee && (<><dt className="text-ink-2">{t("Nominee", "नामिती", "नॉमिनी")}</dt><dd className="font-semibold">{acc.nominee}</dd></>)}
        <dt className="text-ink-2">{t("Balance", "शेष राशि", "शिल्लक")}</dt><dd className="font-semibold">{rupees(acc.balance)}</dd>
      </dl>
      <Entries txns={acc.txns.slice(0, 8)} />
    </div>
  );
}

export function AccountDesk({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const [step, setStep] = useState(acc.opened ? 3 : 0);
  const [name, setName] = useState(acc.name);
  const [kind, setKind] = useState(acc.kind);
  const [nominee, setNominee] = useState(acc.nominee);
  const [papers, setPapers] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const names = [t("You", "आप", "तुम्ही"), t("Papers", "कागज़ात", "कागदपत्रे"), t("Nominee", "नामिती", "नॉमिनी"), t("Passbook", "पासबुक", "पासबुक")];
  const DOCS: { id: string; ok: boolean; name: string }[] = [
    { id: "pan", ok: true, name: t("PAN card or Form 60", "PAN कार्ड या फ़ॉर्म 60", "PAN कार्ड किंवा फॉर्म 60") },
    { id: "id", ok: true, name: t("Aadhaar or other address proof", "आधार या पते का अन्य प्रमाण", "आधार किंवा पत्त्याचा इतर पुरावा") },
    { id: "photo", ok: true, name: t("Recent photograph", "हाल की फ़ोटो", "अलीकडील फोटो") },
    { id: "pin", ok: false, name: t("ATM PIN of another account", "दूसरे खाते का ATM PIN", "दुसऱ्या खात्याचा ATM PIN") },
    { id: "otp", ok: false, name: t("OTP read out to the officer", "अधिकारी को OTP बताना", "अधिकाऱ्याला OTP सांगणे") },
  ];
  const right = DOCS.every((d) => d.ok === papers.includes(d.id));
  const clean = (s: string) => s.replace(/[^\p{L}\p{M} .'-]/gu, "").slice(0, 28);
  return (
    <>
      <Steps at={step} names={names} />
      {step === 0 && (
        <>
          <Says who={t("Account officer", "खाता अधिकारी", "खाते अधिकारी")}>{t("Welcome. Let us fill in a practice form together. Please use a made-up name.", "स्वागत है। चलिए मिलकर अभ्यास फ़ॉर्म भरें। कृपया काल्पनिक नाम लिखें।", "स्वागत आहे. चला, सराव फॉर्म एकत्र भरू. कृपया काल्पनिक नाव लिहा.")}</Says>
          <label className="block text-sm font-semibold" htmlFor="acc-name">{t("Name for the account", "खाते के लिए नाम", "खात्यासाठी नाव")}</label>
          <input id="acc-name" className="desk-field" value={name} autoComplete="off" onChange={(e) => setName(clean(e.target.value))} placeholder="Asha Kumar" />
          <p className="desk-h3">{t("Account type", "खाते का प्रकार", "खात्याचा प्रकार")}</p>
          <div className="space-y-2">
            {([["savings", t("Savings", "बचत", "बचत"), t("For everyday money, earns interest", "रोज़ के खर्च के लिए, ब्याज मिलता है", "रोजच्या वापरासाठी, व्याज मिळते")], ["current", t("Current", "चालू", "चालू"), t("For business, many transactions", "व्यवसाय और अधिक लेनदेन के लिए", "व्यवसाय आणि जास्त व्यवहारांसाठी")], ["student", t("Student", "विद्यार्थी", "विद्यार्थी"), t("A first account for young people", "युवाओं का पहला खाता", "तरुणांचे पहिले खाते")]] as const).map(([id, a, b]) => (
              <label key={id} className={`desk-pick ${kind === id ? "is-on" : ""}`}>
                <input type="radio" name="kind" checked={kind === id} onChange={() => setKind(id)} />
                <span><span className="block font-semibold">{a}</span><span className="block text-[13px] text-ink-2">{b}</span></span>
              </label>
            ))}
          </div>
          <button className="btn btn-go mt-4 w-full" disabled={name.trim().length < 2} onClick={() => setStep(1)}>{t("Next", "आगे", "पुढे")}</button>
        </>
      )}
      {step === 1 && (
        <>
          <Says who={t("Account officer", "खाता अधिकारी", "खाते अधिकारी")}>{t("Which of these should you hand over? Choose carefully.", "इनमें से क्या देना चाहिए? सोचकर चुनिए।", "यापैकी काय द्यावे? विचार करून निवडा.")}</Says>
          <div className="space-y-2">
            {DOCS.map((d) => (
              <label key={d.id} className={`desk-pick ${papers.includes(d.id) ? "is-on" : ""}`}>
                <input type="checkbox" checked={papers.includes(d.id)} onChange={(e) => { setChecked(false); setPapers((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id))); }} />
                <span className="font-medium">{d.name}</span>
              </label>
            ))}
          </div>
          {checked && !right && (
            <p role="alert" className="mt-3 rounded-xl bg-warn-soft px-4 py-3 text-[15px] text-warn">
              {papers.includes("pin") || papers.includes("otp")
                ? t("Never give a PIN or OTP to anyone, not even at a bank desk.", "PIN या OTP किसी को न दें, बैंक डेस्क पर भी नहीं।", "PIN किंवा OTP कोणालाही देऊ नका, बँक डेस्कवरही नाही.")
                : t("One of the needed papers is missing.", "एक ज़रूरी कागज़ छूट गया है।", "एक आवश्यक कागद राहिला आहे.")}
            </p>
          )}
          <div className="mt-4 flex gap-2.5">
            <button className="btn" onClick={() => setStep(0)}>{t("Back", "वापस", "मागे")}</button>
            <button className="btn btn-go flex-1" disabled={!papers.length} onClick={() => { setChecked(true); if (right) { branch.beep("ok"); setStep(2); } else branch.beep("no"); }}>{t("Hand over the papers", "कागज़ात दें", "कागदपत्रे द्या")}</button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <Says who={t("Account officer", "खाता अधिकारी", "खाते अधिकारी")}>{t("A nominee can claim the money if something happens to you. It is optional but a good idea.", "आपके न रहने पर नामिती पैसे पाने का दावा कर सकता है। यह ज़रूरी नहीं, पर अच्छा है।", "तुमच्या पश्चात नॉमिनी पैशांचा दावा करू शकतो. हे ऐच्छिक आहे, पण चांगले आहे.")}</Says>
          <label className="block text-sm font-semibold" htmlFor="acc-nominee">{t("Nominee name (optional)", "नामिती का नाम (वैकल्पिक)", "नॉमिनीचे नाव (ऐच्छिक)")}</label>
          <input id="acc-nominee" className="desk-field" value={nominee} autoComplete="off" onChange={(e) => setNominee(clean(e.target.value))} placeholder="Ravi Kumar" />
          <div className="mt-4 flex gap-2.5">
            <button className="btn" onClick={() => setStep(1)}>{t("Back", "वापस", "मागे")}</button>
            <button className="btn btn-go flex-1" onClick={() => { practice.set((p) => ({ ...p, name: name.trim(), kind, nominee: nominee.trim(), opened: true })); branch.beep("ok"); setStep(3); branch.speak(t("Your practice account is open. Here is your passbook.", "आपका अभ्यास खाता खुल गया है। यह रही पासबुक।", "तुमचे सराव खाते उघडले आहे. हे घ्या पासबुक.")); }}>{t("Open the account", "खाता खोलें", "खाते उघडा")}</button>
          </div>
        </>
      )}
      {step === 3 && (
        <>
          <Passbook acc={acc} />
          <div className="mt-4 flex gap-2.5">
            <button className="btn" onClick={() => { setPapers([]); setChecked(false); setStep(0); }}>{t("Fill in again", "फिर से भरें", "पुन्हा भरा")}</button>
            <button className="btn btn-go flex-1" onClick={() => branch.open("atm")}>{t("Try the ATM", "ATM आज़माएँ", "ATM वापरून पाहा")}</button>
          </div>
        </>
      )}
    </>
  );
}

// ---------------- ATM ----------------
export interface AtmResult {
  amount: number;
  covered: boolean;
}

export function Atm({ branch, onDone }: { branch: Branch; onDone?: (r: AtmResult) => void }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const [at, setAt] = useState<"card" | "pin" | "menu" | "amount" | "busy" | "take-card" | "cash" | "receipt" | "balance" | "mini" | "blocked">("card");
  const [pin, setPin] = useState("");
  const [cover, setCover] = useState(false);
  const [custom, setCustom] = useState("");
  const [amount, setAmount] = useState(0);
  const [error, setError] = useState("");
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const go = (s: typeof at) => { setError(""); branch.beep("key"); setAt(s); };

  const pay = (n: number) => {
    if (n < 100 || n % 100) return setError(t("Enter a multiple of ₹100.", "₹100 के गुणज में राशि डालें।", "₹100 च्या पटीत रक्कम टाका."));
    if (n > 10000) return setError(t("This ATM gives up to ₹10,000 at a time.", "यह ATM एक बार में ₹10,000 तक देता है।", "हे ATM एका वेळी ₹10,000 पर्यंत देते."));
    if (n > acc.balance) return setError(t("There is not enough money in the account.", "खाते में पर्याप्त पैसा नहीं है।", "खात्यात पुरेसे पैसे नाहीत."));
    setAmount(n);
    go("busy");
    timer.current = window.setTimeout(() => { branch.beep("ok"); setAt("take-card"); }, 1400);
  };
  const takeCash = () => {
    if (post("ATM withdrawal", -amount) === null) return go("menu");
    branch.beep("ok");
    if (onDone) onDone({ amount, covered: cover });
    else setAt("receipt");
  };
  const key = (k: string) => {
    branch.beep("key");
    if (k === "back") return setPin((p) => p.slice(0, -1));
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) timer.current = window.setTimeout(() => { setPin(""); setAt("menu"); }, 350);
  };

  return (
    <div className="atm">
      <div className="atm-screen" aria-live="polite">
        {at === "card" && (
          <>
            <p className="atm-title">{t("Welcome", "स्वागत है", "स्वागत आहे")}</p>
            <p className="atm-text">{t(`Insert your practice card ending ${acc.card}.`, `अपना अभ्यास कार्ड डालें, अंतिम अंक ${acc.card}।`, `तुमचे सराव कार्ड घाला, शेवटचे अंक ${acc.card}.`)}</p>
            <button className="btn btn-go mt-4 w-full" onClick={() => go(acc.blocked ? "blocked" : "pin")}><Icon name="card" />{t("Insert card", "कार्ड डालें", "कार्ड घाला")}</button>
          </>
        )}
        {at === "blocked" && (
          <>
            <p className="atm-title">{t("This card is blocked", "यह कार्ड ब्लॉक है", "हे कार्ड ब्लॉक आहे")}</p>
            <p className="atm-text">{t("That is what protects your money when a card is lost. Ask for a new card to carry on.", "कार्ड खोने पर यही आपके पैसे बचाता है। आगे बढ़ने के लिए नया कार्ड माँगें।", "कार्ड हरवल्यावर यामुळेच तुमचे पैसे सुरक्षित राहतात. पुढे जाण्यासाठी नवीन कार्ड मागा.")}</p>
            <button className="btn btn-go mt-4 w-full" onClick={() => { practice.set((p) => ({ ...p, blocked: false, card: String(1000 + Math.floor(Math.random() * 9000)) })); go("card"); }}>{t("Get a new practice card", "नया अभ्यास कार्ड लें", "नवीन सराव कार्ड घ्या")}</button>
          </>
        )}
        {at === "pin" && (
          <>
            <p className="atm-title">{t("Enter your PIN", "अपना PIN डालें", "तुमचा PIN टाका")}</p>
            <p className="atm-text">{t("Make up any 4 digits. Never type your real PIN here.", "कोई भी 4 अंक डालें। अपना असली PIN यहाँ कभी न डालें।", "कोणतेही 4 अंक टाका. तुमचा खरा PIN इथे कधीही टाकू नका.")}</p>
            <p className="my-3 text-center text-3xl tracking-[0.5em]" aria-label={t(`${pin.length} of 4 digits entered`, `4 में से ${pin.length} अंक डाले`, `4 पैकी ${pin.length} अंक टाकले`)}>{"●".repeat(pin.length) + "○".repeat(4 - pin.length)}</p>
            <div className="relative mx-auto grid w-56 grid-cols-3 gap-1.5">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((k, i) => (k ? <button key={i} className="atm-key" disabled={pin.length === 4} aria-label={k === "back" ? t("Delete", "मिटाएँ", "पुसा") : k} onClick={() => key(k)}>{k === "back" ? "⌫" : k}</button> : <span key={i} />))}
              {cover && <span className="atm-hand" aria-hidden="true" />}
            </div>
            <label className="desk-check mt-3 justify-center"><input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} />{t("Cover the keypad with my hand", "कीपैड को हाथ से ढकें", "कीपॅड हाताने झाका")}</label>
          </>
        )}
        {at === "menu" && (
          <>
            <p className="atm-title">{t("What would you like to do?", "आप क्या करना चाहते हैं?", "तुम्हाला काय करायचे आहे?")}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className="atm-option" onClick={() => go("amount")}>{t("Withdraw cash", "नकद निकालें", "रोख काढा")}</button>
              <button className="atm-option" onClick={() => go("balance")}>{t("Balance", "बैलेंस", "शिल्लक")}</button>
              <button className="atm-option" onClick={() => go("mini")}>{t("Mini statement", "मिनी स्टेटमेंट", "मिनी स्टेटमेंट")}</button>
              <button className="atm-option" onClick={() => go("card")}>{t("Take card back", "कार्ड वापस लें", "कार्ड परत घ्या")}</button>
            </div>
          </>
        )}
        {at === "amount" && (
          <>
            <p className="atm-title">{t("Choose an amount", "राशि चुनें", "रक्कम निवडा")}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">{[500, 1000, 2000, 3000, 5000, 10000].map((n) => <button key={n} className="atm-option" onClick={() => pay(n)}>{rupees(n)}</button>)}</div>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); pay(Number(custom)); }}>
              <input aria-label={t("Other amount", "अन्य राशि", "इतर रक्कम")} inputMode="numeric" autoComplete="off" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={t("Other amount", "अन्य राशि", "इतर रक्कम")} className="desk-field !mt-0" />
              <button className="btn btn-go" disabled={!custom}>OK</button>
            </form>
            {error && <p role="alert" className="mt-2 text-[15px] font-semibold text-ink">{error}</p>}
            <button className="btn mt-2 w-full" onClick={() => go("menu")}>{t("Back", "वापस", "मागे")}</button>
          </>
        )}
        {at === "busy" && <><p className="atm-title">{t("Counting your cash", "आपका नकद गिना जा रहा है", "तुमची रोख मोजली जात आहे")}</p><div className="atm-bar" /></>}
        {at === "take-card" && (
          <>
            <p className="atm-title">{t("Take your card first", "पहले अपना कार्ड लें", "आधी तुमचे कार्ड घ्या")}</p>
            <p className="atm-text">{t("The cash comes out after the card, so the card is not forgotten.", "कार्ड के बाद नकद निकलता है, ताकि कार्ड न छूटे।", "कार्डनंतर रोख बाहेर येते, म्हणजे कार्ड विसरत नाही.")}</p>
            <button className="btn btn-go mt-4 w-full" onClick={() => go("cash")}><Icon name="card" />{t("Take card", "कार्ड लें", "कार्ड घ्या")}</button>
          </>
        )}
        {at === "cash" && (
          <>
            <p className="atm-title">{t("Take your cash", "अपना नकद लें", "तुमची रोख घ्या")}</p>
            <div className="atm-slot"><Notes list={notesFor(amount) ?? []} /></div>
            <button className="btn btn-go mt-4 w-full" onClick={takeCash}><Icon name="cash" />{t("Take cash and count it", "नकद लें और गिनें", "रोख घ्या आणि मोजा")}</button>
          </>
        )}
        {at === "receipt" && (
          <>
            <Receipt title={t("ATM withdrawal", "ATM निकासी", "ATM मधून काढले")} rows={[[t("Amount", "राशि", "रक्कम"), rupees(amount)], [t("Balance", "शेष राशि", "शिल्लक"), rupees(acc.balance)], [t("Card", "कार्ड", "कार्ड"), `•••• ${acc.card}`]]} />
            {!cover && <p className="atm-text mt-3">{t("Next time, cover the keypad while you type your PIN.", "अगली बार PIN डालते समय कीपैड ढकें।", "पुढच्या वेळी PIN टाकताना कीपॅड झाका.")}</p>}
            <button className="btn btn-go mt-4 w-full" onClick={() => go("card")}>{t("Finish", "पूरा करें", "पूर्ण करा")}</button>
          </>
        )}
        {at === "balance" && (
          <>
            <p className="atm-text">{t("Your balance", "आपकी शेष राशि", "तुमची शिल्लक")}</p>
            <p className="text-4xl font-semibold tabular-nums">{rupees(acc.balance)}</p>
            <button className="btn mt-4 w-full" onClick={() => go("menu")}>{t("Back", "वापस", "मागे")}</button>
          </>
        )}
        {at === "mini" && (<><div className="paper"><Entries txns={acc.txns.slice(0, 5)} /></div><button className="btn mt-3 w-full" onClick={() => go("menu")}>{t("Back", "वापस", "मागे")}</button></>)}
      </div>
    </div>
  );
}

// ---------------- Cash deposit machine ----------------
export function Cdm({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const [count, setCount] = useState<Record<number, number>>({ 500: 0, 200: 0, 100: 0 });
  const [at, setAt] = useState<"load" | "count" | "check" | "done">("load");
  const [end, setEnd] = useState(0);
  const total = [500, 200, 100].reduce((s, n) => s + n * count[n], 0);
  const list = [500, 200, 100].filter((n) => count[n]).map((n): [number, number] => [n, count[n]]);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (at === "count") return <div className="atm"><div className="atm-screen"><p className="atm-title">{t("Counting the notes", "नोट गिने जा रहे हैं", "नोटा मोजल्या जात आहेत")}</p><div className="atm-bar" /></div></div>;
  if (at === "check")
    return (
      <div className="atm"><div className="atm-screen">
        <p className="atm-title">{t(`The machine counted ${rupees(total)}`, `मशीन ने ${rupees(total)} गिने`, `मशीनने ${rupees(total)} मोजले`)}</p>
        <div className="my-3"><Notes list={list} /></div>
        <p className="atm-text">{t("Check the total and the account number before you confirm.", "पुष्टि से पहले कुल राशि और खाता नंबर जाँचें।", "पुष्टी करण्यापूर्वी एकूण रक्कम आणि खाते क्रमांक तपासा.")} {practice.get().number}</p>
        <div className="mt-4 flex gap-2"><button className="btn" onClick={() => setAt("load")}>{t("Return notes", "नोट वापस लें", "नोटा परत घ्या")}</button><button className="btn btn-go flex-1" onClick={() => { setEnd(post("Cash deposit, CDM", total) ?? 0); branch.beep("ok"); setAt("done"); }}>{t("Deposit", "जमा करें", "भरा")}</button></div>
      </div></div>
    );
  if (at === "done")
    return (
      <>
        <Receipt title={t("Cash deposit", "नकद जमा", "रोख भरली")} rows={[[t("Amount", "राशि", "रक्कम"), rupees(total)], [t("Balance", "शेष राशि", "शिल्लक"), rupees(end)]]} />
        <button className="btn btn-go mt-4 w-full" onClick={() => { setCount({ 500: 0, 200: 0, 100: 0 }); setAt("load"); }}>{t("Deposit more", "और जमा करें", "आणखी भरा")}</button>
      </>
    );
  return (
    <>
      <p className="desk-lead">{t("Put your practice notes in the tray. The machine counts them and adds the money at once.", "अभ्यास के नोट ट्रे में रखें। मशीन गिनकर तुरंत पैसे जोड़ देती है।", "सरावाच्या नोटा ट्रेमध्ये ठेवा. मशीन मोजून लगेच रक्कम जमा करते.")}</p>
      <div className="space-y-2.5">
        {[500, 200, 100].map((n) => (
          <div key={n} className="flex items-center gap-3 rounded-2xl bg-fill p-3">
            <span className={`note note-${n}`}>₹{n}</span>
            <span className="flex-1" />
            <button className="desk-round" aria-label={t(`One ₹${n} note less`, `₹${n} का एक नोट कम`, `₹${n} ची एक नोट कमी`)} disabled={!count[n]} onClick={() => { branch.beep("key"); setCount((c) => ({ ...c, [n]: c[n] - 1 })); }}>−</button>
            <span className="w-7 text-center text-lg font-semibold tabular-nums">{count[n]}</span>
            <button className="desk-round" aria-label={t(`One ₹${n} note more`, `₹${n} का एक नोट ज़्यादा`, `₹${n} ची एक नोट जास्त`)} disabled={count[n] >= 50} onClick={() => { branch.beep("key"); setCount((c) => ({ ...c, [n]: c[n] + 1 })); }}>+</button>
          </div>
        ))}
      </div>
      <button className="btn btn-go mt-4 w-full" disabled={!total} onClick={() => { setAt("count"); branch.beep("key"); timer.current = window.setTimeout(() => setAt("check"), 1500); }}>
        {total ? t(`Insert ${rupees(total)}`, `${rupees(total)} डालें`, `${rupees(total)} घाला`) : t("Add some notes", "कुछ नोट जोड़ें", "काही नोटा जोडा")}
      </button>
    </>
  );
}

// ---------------- Self-service kiosk ----------------
export function Kiosk({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const [at, setAt] = useState<"menu" | "passbook" | "cheque">("menu");
  if (at === "passbook")
    return (<><Passbook acc={acc} /><button className="btn mt-4 w-full" onClick={() => setAt("menu")}>{t("Back", "वापस", "मागे")}</button></>);
  if (at === "cheque")
    return (
      <>
        <div className="paper cheque">
          <div className="flex justify-between text-xs"><span className="font-semibold">{t("Sample cheque", "नमूना चेक", "नमुना चेक")}</span><span className="tabular-nums">D D M M Y Y Y Y</span></div>
          <p className="mt-3 border-b border-line pb-0.5 text-sm">{t("Pay", "भुगतान करें", "अदा करा")} <b>Ravi Kumar</b></p>
          <p className="mt-2 border-b border-line pb-0.5 text-sm">{t("Rupees", "रुपये", "रुपये")} <b>{inWords(2500)} only</b></p>
          <div className="mt-3 flex items-end justify-between"><span className="text-xs">{acc.number}</span><span className="rounded border border-ink-2 px-2 py-0.5 font-semibold">₹2,500</span></div>
        </div>
        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink">
          <li>{t("Draw two lines in the top corner so it can only be paid into an account.", "ऊपर कोने में दो रेखाएँ खींचें, ताकि पैसा केवल खाते में जाए।", "वरच्या कोपऱ्यात दोन रेषा काढा, म्हणजे पैसे फक्त खात्यात जातात.")}</li>
          <li>{t("Leave no gap before or after the amount.", "राशि के आगे-पीछे खाली जगह न छोड़ें।", "रकमेच्या आधी किंवा नंतर मोकळी जागा सोडू नका.")}</li>
          <li>{t("Never sign a blank cheque.", "खाली चेक पर कभी हस्ताक्षर न करें।", "कोऱ्या चेकवर कधीही सही करू नका.")}</li>
        </ul>
        <button className="btn mt-4 w-full" onClick={() => setAt("menu")}>{t("Back", "वापस", "मागे")}</button>
      </>
    );
  return (
    <>
      <div className="mb-3 rounded-2xl bg-fill p-4"><p className="text-sm text-ink-2">{t("Practice balance", "अभ्यास बैलेंस", "सराव शिल्लक")}</p><p className="text-3xl font-semibold tabular-nums">{rupees(acc.balance)}</p></div>
      <div className="-mx-2 space-y-0.5">
        <Choice icon="id" title={t("Print the passbook", "पासबुक प्रिंट करें", "पासबुक प्रिंट करा")} note={t("Every entry so far", "अब तक की सभी एंट्री", "आतापर्यंतच्या सर्व नोंदी")} onClick={() => { branch.beep("ok"); setAt("passbook"); }} />
        <Choice icon="ticket" title={t("How to write a cheque", "चेक कैसे लिखें", "चेक कसा लिहावा")} note={t("A sample with safety tips", "सुरक्षा सुझावों के साथ नमूना", "सुरक्षा सूचनांसह नमुना")} onClick={() => { branch.beep("key"); setAt("cheque"); }} />
        <Choice icon="cash" title={t("Use the ATM", "ATM का उपयोग करें", "ATM वापरा")} note={t("Withdraw or check the balance", "नकद निकालें या बैलेंस देखें", "रोख काढा किंवा शिल्लक पाहा")} onClick={() => branch.open("atm")} />
      </div>
    </>
  );
}
