import { useMemo, useState } from "react";
import Icon from "../components/Icon";
import { ICONS } from "../sbi/icons";
import { meStore } from "../sbi/me";
import { inWords, practice, rupees } from "./account";
import { say, useLang, useSaved, type Lang } from "./lang";
import { LEAFLETS, type Leaflet } from "./leaflets";
import { slipCounter, slipStore, type Slip } from "./slip";
import { Choice, DeskSheet } from "./ui";
import { FACE } from "../sbi/face";

/** The front of a leaflet, for the one in the visitor's hand. */
export const leafletCover = (l: Leaflet, lang: Lang) => (c: CanvasRenderingContext2D, w: number, h: number): void => {
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, w, h);
  c.fillStyle = l.colour;
  c.fillRect(0, 0, w, h * 0.6);
  c.save();
  c.translate(w / 2 - 74, h * 0.09);
  c.scale(148 / 256, 148 / 256);
  c.fillStyle = "#ffffff";
  c.fill(new Path2D(ICONS[l.icon]));
  c.restore();
  c.fillStyle = "#12151c";
  c.textAlign = "center";
  c.font = `600 40px ${FACE}`;
  const words = say(lang, l.title).split(" ");
  const rows = [""];
  for (const word of words) {
    const next = `${rows[rows.length - 1]} ${word}`.trim();
    if (c.measureText(next).width > w - 40 && rows[rows.length - 1]) rows.push(word);
    else rows[rows.length - 1] = next;
  }
  rows.slice(0, 3).forEach((r, i) => c.fillText(r, w / 2, h * 0.72 + i * 46));
};
/** The slip in the visitor's hand. */
export const slipPaper = (s: Slip) => (c: CanvasRenderingContext2D, w: number, h: number): void => {
  c.fillStyle = s.kind === "in" ? "#eaf1ff" : "#fff3e6";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#1558d6";
  c.fillRect(0, 0, w, 40);
  c.fillStyle = "#ffffff";
  c.font = `600 26px ${FACE}`;
  c.fillText(s.kind === "in" ? "PAY-IN SLIP" : "WITHDRAWAL SLIP", 18, 29);
  c.strokeStyle = "#8b93a5";
  c.lineWidth = 2;
  for (const y of [92, 140, 188]) {
    c.beginPath();
    c.moveTo(18, y);
    c.lineTo(w - 18, y);
    c.stroke();
  }
  c.fillStyle = "#22262f";
  c.font = `500 28px ${FACE}`;
  c.fillText(s.name.slice(0, 24), 22, 84);
  c.font = `600 34px ${FACE}`;
  c.fillText(rupees(s.amount), 22, 180);
  c.fillStyle = "#1250c4";
  c.font = "italic 30px cursive";
  c.fillText(s.name.slice(0, 16), w - 220, 230);
};

/** Take a leaflet from the stand, and read it. */
export function LeafletPanel({ open, onTake, onPutBack, onWalk, onClose }: { open: string | null; onTake: (l: Leaflet) => void; onPutBack: () => void; onWalk: (id: string) => void; onClose: () => void }) {
  const { t } = useLang();
  const l = LEAFLETS.find((x) => x.id === open);
  if (!l)
    return (
      <DeskSheet title={t("Leaflets", "जानकारी पर्चे", "माहितीपत्रके")} icon="leaflet" onClose={onClose}>
        <p className="desk-lead">{t("Take one. You can read it now, or carry it with you.", "एक ले लें। अभी पढ़ें या साथ रखें।", "एक घ्या. आता वाचा किंवा सोबत ठेवा.")}</p>
        <div className="-mx-2 space-y-0.5">
          {LEAFLETS.map((x) => (
            <Choice key={x.id} icon={x.icon} title={t(...x.title)} note={t(...x.lead)} onClick={() => onTake(x)} />
          ))}
        </div>
      </DeskSheet>
    );
  return (
    <DeskSheet title={t(...l.title)} icon="leaflet" onClose={onClose}>
      <article className="paper !p-0 overflow-hidden">
        <div className="flex items-center gap-4 px-5 py-5 text-white" style={{ background: l.colour }}>
          <Icon name={l.icon} solid className="h-11 w-11 shrink-0" />
          <p className="text-[18px] font-semibold leading-snug">{t(...l.lead)}</p>
        </div>
        <ol className="space-y-3.5 px-5 py-5">
          {l.points.map((p, i) => (
            <li key={i} className="flex gap-3 text-base leading-relaxed">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: l.colour }}>{i + 1}</span>
              <span>{t(...p)}</span>
            </li>
          ))}
        </ol>
      </article>
      <button className="btn btn-go mt-5 w-full" onClick={onClose}>{t("Keep it and walk on", "साथ रखें और आगे चलें", "सोबत ठेवा आणि पुढे चला")}</button>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <button className="btn !px-3" onClick={onPutBack}>{t("Put it back", "वापस रखें", "परत ठेवा")}</button>
        <button className="btn !px-3" onClick={() => onWalk(l.ask)}>{t(`Ask: ${l.desk[0]}`, `पूछें: ${l.desk[1]}`, `विचारा: ${l.desk[2]}`)}</button>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-ink-2">{t("Figures checked in December 2026. They can change, so ask before you decide.", "आँकड़े दिसंबर 2026 में जाँचे गए। ये बदल सकते हैं, इसलिए फ़ैसले से पहले पूछ लें।", "आकडे डिसेंबर 2026 मध्ये तपासले. ते बदलू शकतात, म्हणून निर्णयापूर्वी विचारा.")}</p>
    </DeskSheet>
  );
}

/** Three ways to write an amount, one of them right. */
function wordings(n: number): string[] {
  const s = String(n);
  const swapped = s.length > 3 ? Number(s[1] + s[0] + s.slice(2)) : n + 100;
  const near = swapped !== n && swapped >= 100 ? swapped : n + 1000;
  return [n, n * 10, near].sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101)).map((x) => `${inWords(x)} rupees only`);
}

/** Fill in a pay-in or withdrawal slip at the writing desk. */
export function SlipPanel({ beep, onReady, onTear, onWalk, onClose }: { beep: (k: "key" | "ok" | "no") => void; onReady: (s: Slip) => void; onTear: () => void; onWalk: (id: string) => void; onClose: () => void }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const slip = useSaved(slipStore);
  const [kind, setKind] = useState<Slip["kind"] | null>(null);
  const [name, setName] = useState(acc.name || meStore.get().name || "Asha Patil");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [words, setWords] = useState("");
  const [signed, setSigned] = useState(false);
  const [tried, setTried] = useState(false);
  const n = Number(amount) || 0;
  const options = useMemo(() => (n >= 100 ? wordings(n) : []), [n]);
  const digits = acc.number.replace(/\D/g, "");
  const title = t("Writing desk", "लिखने वाली मेज़", "लिहिण्याचे टेबल");

  if (slip)
    return (
      <DeskSheet title={title} icon="form" onClose={onClose}>
        <div className="paper">
          <p className="border-b border-line pb-2 text-center text-sm font-semibold">{slip.kind === "in" ? t("Pay-in slip", "जमा पर्ची", "पैसे भरण्याची स्लिप") : t("Withdrawal slip", "निकासी पर्ची", "पैसे काढण्याची स्लिप")}</p>
          <p className="mt-3 text-center text-3xl font-semibold tabular-nums">{rupees(slip.amount)}</p>
          <p className="mt-1 text-center text-sm text-ink-2">{inWords(slip.amount)} rupees only</p>
          <p className="mt-3 text-center font-[cursive] text-xl italic text-link">{slip.name}</p>
        </div>
        <p className="mt-4 text-base leading-relaxed">
          {slip.kind === "in"
            ? t("Your slip is ready. Counter 2 takes deposits. Go there and talk to Amit.", "आपकी पर्ची तैयार है। जमा काउंटर 2 पर होता है। वहाँ अमित से मिलें।", "तुमची स्लिप तयार आहे. पैसे काउंटर 2 वर भरतात. तिथे अमितशी बोला.")
            : t("Your slip is ready. Counter 1 pays out cash. Go there and talk to Pooja.", "आपकी पर्ची तैयार है। नकद काउंटर 1 पर मिलता है। वहाँ पूजा से मिलें।", "तुमची स्लिप तयार आहे. रोख काउंटर 1 वर मिळते. तिथे पूजाशी बोला.")}
        </p>
        <button className="btn btn-go mt-4 w-full" onClick={() => onWalk(`teller${slipCounter(slip)}`)}>
          <Icon name="walk" /> {t(`Walk to counter ${slipCounter(slip)}`, `काउंटर ${slipCounter(slip)} तक चलें`, `काउंटर ${slipCounter(slip)} कडे चला`)}
        </button>
        <button className="btn mt-2.5 w-full" onClick={() => { slipStore.set(null); setKind(null); setAmount(""); setSigned(false); setTried(false); onTear(); }}>{t("Tear it up and write a new one", "इसे फाड़कर नई भरें", "ही फाडून नवीन भरा")}</button>
      </DeskSheet>
    );
  if (!kind)
    return (
      <DeskSheet title={title} icon="form" onClose={onClose}>
        <p className="desk-lead">{t("Two kinds of slips lie here. Fill one in and hand it over at a counter whenever you like.", "यहाँ दो तरह की पर्चियाँ हैं। एक भरें और जब चाहें काउंटर पर दें।", "इथे दोन प्रकारच्या स्लिप आहेत. एक भरा आणि हवे तेव्हा काउंटरवर द्या.")}</p>
        <div className="-mx-2 space-y-0.5">
          <Choice icon="deposit" title={t("Pay-in slip", "जमा पर्ची", "पैसे भरण्याची स्लिप")} note={t("To put cash into the account", "खाते में नकद जमा करने के लिए", "खात्यात रोख भरण्यासाठी")} onClick={() => setKind("in")} />
          <Choice icon="cash" title={t("Withdrawal slip", "निकासी पर्ची", "पैसे काढण्याची स्लिप")} note={t("To take cash out", "नकद निकालने के लिए", "रोख काढण्यासाठी")} onClick={() => setKind("out")} />
        </div>
      </DeskSheet>
    );

  const wrong = {
    name: name.trim() ? "" : t("Write the name of the account holder.", "खाताधारक का नाम लिखें।", "खातेदाराचे नाव लिहा."),
    number: number === digits ? "" : t("Compare with the passbook. A wrong digit sends the money to someone else.", "पासबुक से मिलाएँ। एक ग़लत अंक से पैसा किसी और को चला जाता है।", "पासबुकशी ताडून पाहा. एक चुकीचा अंक म्हणजे पैसे दुसऱ्याला जातात."),
    amount: !n || n % 100 || n > 40000 ? t("Write a multiple of ₹100, up to ₹40,000.", "₹100 के गुणज में लिखें, ₹40,000 तक।", "₹100 च्या पटीत लिहा, ₹40,000 पर्यंत.") : kind === "out" && n > acc.balance ? t(`The account has only ${rupees(acc.balance)}.`, `खाते में केवल ${rupees(acc.balance)} हैं।`, `खात्यात फक्त ${rupees(acc.balance)} आहेत.`) : "",
    words: words === `${inWords(n)} rupees only` ? "" : t("The words must say the same as the figures.", "शब्दों और अंकों में एक ही राशि होनी चाहिए।", "अक्षरी आणि अंकी रक्कम सारखीच असावी."),
    sign: signed ? "" : t("A slip without a signature is not valid.", "बिना हस्ताक्षर की पर्ची मान्य नहीं है।", "सहीशिवाय स्लिप वैध नाही."),
  };
  const ok = !Object.values(wrong).some(Boolean);
  const err = (k: keyof typeof wrong) => tried && wrong[k] && <p role="alert" className="mt-1 text-sm font-medium text-bad">{wrong[k]}</p>;
  return (
    <DeskSheet title={title} icon="form" onClose={onClose}>
      <div className="mb-4 flex items-center gap-3 rounded-2xl bg-soft px-4 py-3">
        <Icon name="id" solid className="h-7 w-7 shrink-0 text-link" />
        <p className="text-[15px] leading-snug">
          <span className="block text-sm text-ink-2">{t("Your practice passbook", "आपकी अभ्यास पासबुक", "तुमचे सराव पासबुक")}</span>
          <b className="font-semibold tabular-nums">{digits.slice(0, 4)} {digits.slice(4)}</b> · {rupees(acc.balance)}
        </p>
      </div>
      <form
        className="paper"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!ok) return beep("no");
          const s: Slip = { kind, name: name.trim(), amount: n };
          beep("ok");
          slipStore.set(s);
          onReady(s);
        }}
      >
        <p className="mb-3 border-b border-line pb-2 text-center text-sm font-semibold">{kind === "in" ? t("Pay-in slip", "जमा पर्ची", "पैसे भरण्याची स्लिप") : t("Withdrawal slip", "निकासी पर्ची", "पैसे काढण्याची स्लिप")} · {new Date().toLocaleDateString("en-IN")}</p>
        <label className="block text-sm font-semibold">
          {t("Name of the account holder", "खाताधारक का नाम", "खातेदाराचे नाव")}
          <input id="slip-name" className="paper-field !text-lg" value={name} maxLength={24} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </label>
        {err("name")}
        <label className="mt-3 block text-sm font-semibold">
          {t("Account number", "खाता नंबर", "खाते क्रमांक")}
          <input id="slip-number" className="paper-field tabular-nums" inputMode="numeric" autoComplete="off" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 8))} />
        </label>
        {err("number")}
        <label className="mt-3 block text-sm font-semibold">
          {t("Amount in figures", "राशि अंकों में", "रक्कम अंकात")}
          <input id="slip-sum" className="paper-field tabular-nums" inputMode="numeric" autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, "").slice(0, 5)); setWords(""); setSigned(false); }} />
        </label>
        {err("amount")}
        {options.length > 0 && (
          <fieldset className="mt-3">
            <legend className="mb-1.5 text-sm font-semibold">{t("The same amount in words", "वही राशि शब्दों में", "तीच रक्कम अक्षरात")}</legend>
            <div className="space-y-1.5">
              {options.map((o) => (
                <label key={o} className={`desk-pick !min-h-11 !px-3 !py-1.5 text-[15px] leading-snug ${words === o ? "is-on" : ""}`}>
                  <input type="radio" name="slip-words" checked={words === o} onChange={() => setWords(o)} />
                  {o}
                </label>
              ))}
            </div>
            {err("words")}
          </fieldset>
        )}
        <button type="button" onClick={() => { setSigned(true); beep("key"); }} className="sign !mt-4" aria-pressed={signed}>
          {signed ? <span className="font-[cursive] text-xl italic text-link">{name}</span> : t("Tap here to sign", "हस्ताक्षर के लिए यहाँ दबाएँ", "सहीसाठी इथे दाबा")}
        </button>
        {err("sign")}
        <button type="submit" className="btn btn-go mt-4 w-full">{t("Take the slip", "पर्ची लें", "स्लिप घ्या")}</button>
      </form>
      <button className="btn mt-3 w-full" onClick={() => { setKind(null); setTried(false); }}>{t("Choose the other slip", "दूसरी पर्ची चुनें", "दुसरी स्लिप निवडा")}</button>
      <p className="mt-3 text-sm text-ink-2">{t("Pretend money only. Never write a real account number here.", "केवल अभ्यास का पैसा। यहाँ असली खाता नंबर न लिखें।", "फक्त सरावाचे पैसे. इथे खरा खाते क्रमांक लिहू नका.")}</p>
    </DeskSheet>
  );
}
