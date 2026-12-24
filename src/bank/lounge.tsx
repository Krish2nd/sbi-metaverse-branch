import { useState } from "react";
import type { IconName } from "../sbi/icons";
import Icon from "../components/Icon";
import { rupees } from "./account";
import { Slide } from "./desks";
import { useLang, type Line } from "./lang";

const GOALS: { id: string; icon: IconName; name: Line; amount: number; years: number }[] = [
  { id: "home", icon: "home", name: ["Home", "घर", "घर"], amount: 1500000, years: 8 },
  { id: "study", icon: "practice", name: ["Studies", "पढ़ाई", "शिक्षण"], amount: 1000000, years: 10 },
  { id: "wedding", icon: "users", name: ["Wedding", "शादी", "लग्न"], amount: 800000, years: 6 },
  { id: "later", icon: "sunset", name: ["Later years", "बुढ़ापा", "उतारवय"], amount: 5000000, years: 20 },
];

/** What to put aside each month so that it grows to `goal`. */
export function monthlyFor(goal: number, yearly: number, months: number): number {
  const i = yearly / 1200;
  return i === 0 ? goal / months : (goal * i) / (((1 + i) ** months - 1) * (1 + i));
}

const PLANS: { id: string; name: Line; rate: number; note: Line }[] = [
  { id: "safe", name: ["Deposit", "जमा", "ठेव"], rate: 6.5, note: ["Steady. The bank promises the rate.", "स्थिर। बैंक ब्याज दर का वादा करता है।", "स्थिर. बँक व्याजदराची हमी देते."] },
  { id: "mixed", name: ["Half and half", "आधा-आधा", "निम्मे-निम्मे"], rate: 8.5, note: ["Half is steady, half can rise and fall.", "आधा स्थिर, आधा ऊपर-नीचे हो सकता है।", "निम्मे स्थिर, निम्मे वर-खाली होऊ शकते."] },
  { id: "fund", name: ["Share fund", "शेयर फंड", "शेअर फंड"], rate: 11, note: ["Can grow faster, and can also lose money. Only for long goals.", "तेज़ी से बढ़ सकता है, पर घाटा भी हो सकता है। केवल लंबे लक्ष्यों के लिए।", "जास्त वाढू शकते, पण तोटाही होऊ शकतो. फक्त दीर्घ उद्दिष्टांसाठी."] },
];

export function PlanDesk() {
  const { t } = useLang();
  const [goal, setGoal] = useState(GOALS[0]);
  const [amount, setAmount] = useState(goal.amount);
  const [years, setYears] = useState(goal.years);
  const [plan, setPlan] = useState(PLANS[0]);
  const months = years * 12;
  const each = monthlyFor(amount, plan.rate, months);
  const paid = each * months;
  // Year by year: the money put in, and what has grown on top of it
  const bars = Array.from({ length: years }, (_, y) => {
    const n = (y + 1) * 12, i = plan.rate / 1200;
    return { put: (each * n) / amount, all: (each * ((1 + i) ** n - 1) * (1 + i)) / i / amount };
  });
  const yearWord = (n: number) => t(n === 1 ? "year" : "years", "साल", "वर्षे");
  return (
    <>
      <div className="mb-4 grid grid-cols-4 gap-1.5" role="group" aria-label={t("What are you saving for?", "किसके लिए बचत?", "कशासाठी बचत?")}>
        {GOALS.map((g) => (
          <button key={g.id} aria-pressed={goal.id === g.id} onClick={() => { setGoal(g); setAmount(g.amount); setYears(g.years); }} className={`flex flex-col items-center gap-1 rounded-xl py-2.5 text-xs font-semibold ${goal.id === g.id ? "bg-accent text-on-accent" : "bg-fill text-ink hover:bg-fill-2"}`}>
            <Icon name={g.icon} />
            {t(...g.name)}
          </button>
        ))}
      </div>
      <div className="mb-4 rounded-2xl bg-fill p-4" aria-live="polite">
        <p className="text-sm text-ink-2">{t("Put aside each month", "हर महीने बचाएँ", "दर महिन्याला बाजूला ठेवा")}</p>
        <p className="text-3xl font-semibold tabular-nums">{rupees(each)}</p>
        <div className="mt-3 flex h-20 items-end gap-0.5" role="img" aria-label={t(`Grows to ${rupees(amount)} in ${years} years`, `${years} साल में ${rupees(amount)} बनता है`, `${years} वर्षांत ${rupees(amount)} होते`)}>
          {bars.map((b, i) => (
            <span key={i} className="flex flex-1 flex-col justify-end overflow-hidden rounded-sm" style={{ height: `${Math.min(100, b.all * 100)}%` }}>
              <span className="block bg-accent/35" style={{ height: `${(1 - b.put / b.all) * 100}%` }} />
              <span className="block flex-1 bg-accent" />
            </span>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-2">
          <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-accent" />{t("You pay in", "आप जमा करते हैं", "तुम्ही भरता")} {rupees(paid)}
          <i className="ml-4 mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-accent/35" />{t("Growth", "बढ़त", "वाढ")} {rupees(amount - paid)}
        </p>
      </div>
      <div className="mb-2 grid grid-cols-3 gap-1.5" role="group" aria-label={t("Where the money goes", "पैसा कहाँ रखें", "पैसे कुठे ठेवायचे")}>
        {PLANS.map((p) => (
          <button key={p.id} aria-pressed={plan.id === p.id} onClick={() => setPlan(p)} className={`rounded-xl px-1 py-2.5 text-sm font-semibold ${plan.id === p.id ? "bg-accent text-on-accent" : "bg-fill text-ink hover:bg-fill-2"}`}>{t(...p.name)}</button>
        ))}
      </div>
      <p className="mb-4 text-sm leading-snug text-ink-2">{t(...plan.note)} {t(`Example: ${plan.rate}% a year.`, `उदाहरण: सालाना ${plan.rate}%.`, `उदाहरण: वर्षाला ${plan.rate}%.`)}</p>
      <div className="space-y-3.5">
        <Slide label={t("How much you need", "कितनी राशि चाहिए", "किती रक्कम हवी")} value={amount} text={rupees(amount)} min={100000} max={10000000} step={100000} onChange={setAmount} />
        <Slide label={t("In how many years", "कितने साल में", "किती वर्षांत")} value={years} text={`${years} ${yearWord(years)}`} min={1} max={30} step={1} onChange={setYears} />
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-ink-2">{t("Example rates only, not advice or an offer. Prices also rise with time, so a goal far away needs more than it costs today.", "दरें केवल उदाहरण हैं, सलाह या प्रस्ताव नहीं। समय के साथ महँगाई भी बढ़ती है, इसलिए दूर के लक्ष्य के लिए आज की कीमत से ज़्यादा चाहिए।", "दर फक्त उदाहरण आहेत, सल्ला किंवा प्रस्ताव नाही. काळानुसार महागाईही वाढते, त्यामुळे दूरच्या उद्दिष्टाला आजच्या किमतीपेक्षा जास्त लागते.")}</p>
    </>
  );
}

const MONEY: { id: string; sign: string; rate: number; name: Line }[] = [
  { id: "USD", sign: "$", rate: 88, name: ["US dollar", "अमेरिकी डॉलर", "अमेरिकन डॉलर"] },
  { id: "EUR", sign: "€", rate: 102, name: ["Euro", "यूरो", "युरो"] },
  { id: "GBP", sign: "£", rate: 117, name: ["Pound", "पाउंड", "पौंड"] },
  { id: "AED", sign: "د.إ ", rate: 24, name: ["Dirham", "दिरहम", "दिरहम"] },
];

const WAYS: { id: string; icon: IconName; name: Line; extra: number; note: Line }[] = [
  { id: "card", icon: "card", name: ["Travel card", "ट्रैवल कार्ड", "ट्रॅव्हल कार्ड"], extra: 1, note: ["The rate is fixed on the day you load it, and a lost card can be blocked.", "जिस दिन पैसे डालते हैं, दर उसी दिन तय हो जाती है। कार्ड खो जाए तो ब्लॉक हो सकता है।", "पैसे भरता त्या दिवशी दर ठरतो. कार्ड हरवल्यास ब्लॉक करता येते."] },
  { id: "cash", icon: "cash", name: ["Notes", "नोट", "नोटा"], extra: 2.5, note: ["Good for taxis and tips. Lost notes are gone, so take only a little.", "टैक्सी और छोटे खर्च के लिए ठीक। नोट खो जाएँ तो वापस नहीं मिलते, इसलिए कम रखें।", "टॅक्सी व छोट्या खर्चांसाठी ठीक. हरवलेल्या नोटा परत मिळत नाहीत, म्हणून थोड्याच घ्या."] },
  { id: "send", icon: "send", name: ["Transfer", "ट्रांसफ़र", "ट्रान्सफर"], extra: 1.5, note: ["For fees or family abroad. The bank needs the purpose and the other account's SWIFT code.", "फ़ीस या विदेश में परिवार के लिए। बैंक को उद्देश्य और दूसरे खाते का SWIFT कोड चाहिए।", "फी किंवा परदेशातील कुटुंबासाठी. बँकेला कारण आणि दुसऱ्या खात्याचा SWIFT कोड लागतो."] },
];

export function ForexDesk() {
  const { t } = useLang();
  const [cur, setCur] = useState(MONEY[0]);
  const [way, setWay] = useState(WAYS[0]);
  const [amount, setAmount] = useState(500);
  const plain = amount * cur.rate;
  const fee = (plain * way.extra) / 100;
  return (
    <>
      <div className="mb-4 grid grid-cols-4 gap-1.5" role="group" aria-label={t("Currency", "मुद्रा", "चलन")}>
        {MONEY.map((m) => (
          <button key={m.id} aria-pressed={cur.id === m.id} onClick={() => setCur(m)} className={`rounded-xl py-2 text-center ${cur.id === m.id ? "bg-accent text-on-accent" : "bg-fill text-ink hover:bg-fill-2"}`}>
            <span className="block text-base font-semibold">{m.id}</span>
            <span className="block text-xs">{t(...m.name)}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 rounded-2xl bg-fill p-4" aria-live="polite">
        <p className="text-sm text-ink-2">{t(`${amount.toLocaleString("en-IN")} ${cur.id} costs about`, `${amount.toLocaleString("en-IN")} ${cur.id} की लागत लगभग`, `${amount.toLocaleString("en-IN")} ${cur.id} साठी सुमारे`)}</p>
        <p className="text-3xl font-semibold tabular-nums">{rupees(plain + fee)}</p>
        <p className="mt-1 text-sm text-ink-2">{t(`${rupees(plain)} for the money and ${rupees(fee)} for the bank`, `${rupees(plain)} मुद्रा के और ${rupees(fee)} बैंक के`, `${rupees(plain)} चलनाचे आणि ${rupees(fee)} बँकेचे`)}</p>
      </div>
      <Slide label={t("How much you need there", "वहाँ कितने चाहिए", "तिथे किती हवे")} value={amount} text={`${amount.toLocaleString("en-IN")} ${cur.id}`} min={50} max={3000} step={50} onChange={setAmount} />
      <h3 className="desk-h3">{t("How do you want to take it?", "किस तरह ले जाएँगे?", "कसे न्यायचे?")}</h3>
      <div className="grid grid-cols-3 gap-1.5" role="group">
        {WAYS.map((w) => (
          <button key={w.id} aria-pressed={way.id === w.id} onClick={() => setWay(w)} className={`flex flex-col items-center gap-1 rounded-xl py-2.5 text-sm font-semibold ${way.id === w.id ? "bg-accent text-on-accent" : "bg-fill text-ink hover:bg-fill-2"}`}>
            <Icon name={w.icon} />
            {t(...w.name)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[15px] leading-snug">{t(...way.note)}</p>
      <h3 className="desk-h3">{t("What to bring", "क्या लाएँ", "काय आणायचे")}</h3>
      <p className="text-[15px] leading-snug">{t("Your passport, PAN, the ticket or visa, and a form that says what the money is for.", "पासपोर्ट, PAN, टिकट या वीज़ा, और एक फ़ॉर्म जिसमें लिखा हो कि पैसा किसलिए है।", "पासपोर्ट, PAN, तिकीट किंवा व्हिसा, आणि पैसे कशासाठी आहेत ते सांगणारा फॉर्म.")}</p>
      <p className="mt-4 text-[13px] leading-relaxed text-ink-2">{t("Example rates and charges, not today's. Real rates change through the day, and tax can be added.", "दरें और शुल्क केवल उदाहरण हैं, आज के नहीं। असली दरें दिन भर बदलती हैं और कर भी लग सकता है।", "दर आणि शुल्क फक्त उदाहरण आहेत, आजचे नाहीत. खरे दर दिवसभर बदलतात आणि करही लागू शकतो.")}</p>
    </>
  );
}
