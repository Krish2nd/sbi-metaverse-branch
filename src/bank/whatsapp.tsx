import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { practice, rupees } from "./account";
import { langStore, say, useLang, type Line } from "./lang";
import type { Branch } from "./ui";

/**
 * WhatsApp banking in two parts: a chat to practise with the pretend account, and links that
 * open the real one at SBI. Whatever SBI answers stays in WhatsApp; this page never sees it.
 * Numbers as published by SBI (May 2026):
 * https://sbi.bank.in/web/personal-banking/digital/whatsapp-banking
 * https://sbi.bank.in/web/personal-banking/information-services/kyc-guidelines/sbi-quick-missed-call-banking
 */
const REAL = "https://wa.me/919022690226?text=Hi";
const SOURCE = "https://sbi.bank.in/web/personal-banking/digital/whatsapp-banking";

type Stage = "hi" | "otp" | "menu" | "trap" | "end";
interface Bubble {
  me?: boolean;
  text: string;
}

const MENU: { key: string; name: Line }[] = [
  { key: "1", name: ["Balance", "बैलेंस", "शिल्लक"] },
  { key: "2", name: ["Mini statement", "मिनी स्टेटमेंट", "मिनी स्टेटमेंट"] },
  { key: "3", name: ["Nominee", "नॉमिनी", "नॉमिनी"] },
  { key: "4", name: ["Finish", "समाप्त करें", "समाप्त करा"] },
];

/** What was typed, as one of the four choices. */
function choice(text: string): string | undefined {
  const s = text.trim().toLowerCase();
  if (/^[1-4]$/.test(s)) return s;
  if (/balance|बैलेंस|शेष|शिल्लक/.test(s)) return "1";
  if (/statement|स्टेटमेंट/.test(s)) return "2";
  if (/nominee|नॉमिनी|नामिनी/.test(s)) return "3";
  if (/finish|stop|bye|deregister|समाप्त|बंद/.test(s)) return "4";
}

const newOtp = () => String(100000 + Math.floor(Math.random() * 900000));

function PracticeChat({ branch, onDone }: { branch: Branch; onDone: () => void }) {
  const { t } = useLang();
  const [log, setLog] = useState<Bubble[]>([]);
  const [stage, setStage] = useState<Stage>("hi");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [otp] = useState(newOtp);
  /** What they did with the fake message, once it has come. */
  const [trap, setTrap] = useState<null | "sent" | "blocked">(null);
  /** They have seen the balance. Soon after, someone else writes to them. */
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!seen || trap || typing || stage !== "menu") return;
    const id = window.setTimeout(() => {
      setStage("trap");
      branch.beep("ring");
    }, 3500);
    return () => window.clearTimeout(id);
  }, [seen, trap, typing, stage]);
  const end = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const log = end.current?.parentElement;
    log?.scrollTo({ top: log.scrollHeight });
  }, [log, typing, stage, trap]);

  const line = (...l: Line) => say(langStore.get(), l);
  const menu = () => `${line("Choose a number:", "एक नंबर चुनें:", "एक क्रमांक निवडा:")}\n${MENU.map((m) => `${m.key}  ${line(...m.name)}`).join("\n")}`;
  /** The bank answers after a moment, as in a real chat. */
  const reply = (texts: string[], next: Stage) => {
    setTyping(true);
    timer.current = window.setTimeout(() => {
      setTyping(false);
      setLog((l) => [...l, ...texts.map((x) => ({ text: x }))]);
      setStage(next);
      branch.beep("key");
    }, 900);
  };

  const send = (raw: string) => {
    const said = raw.trim();
    if (!said || typing || stage === "trap" || stage === "end") return;
    setText("");
    setLog((l) => [...l, { me: true, text: said }]);
    if (stage === "hi")
      return /^(hi+|hello|hey|namaste|namaskar|नमस्ते|नमस्कार|हाय)\b|^[नह]/i.test(said)
        ? reply([line("Welcome to the practice bank. We have sent a 6-digit code by SMS to your registered mobile number. Type it here.", "अभ्यास बैंक में स्वागत है। आपके पंजीकृत मोबाइल पर SMS से 6 अंकों का कोड भेजा गया है। उसे यहाँ लिखें।", "सराव बँकेत स्वागत आहे. तुमच्या नोंदणीकृत मोबाइलवर SMS ने 6 अंकी कोड पाठवला आहे. तो इथे लिहा.")], "otp")
        : reply([line("Say Hi to start.", "शुरू करने के लिए Hi लिखें।", "सुरू करण्यासाठी Hi लिहा.")], "hi");
    if (stage === "otp")
      return said.replace(/\s/g, "") === otp
        ? reply([line("Thank you, that is the right code.", "धन्यवाद, कोड सही है।", "धन्यवाद, कोड बरोबर आहे."), menu()], "menu")
        : reply([line("That is not the code from the SMS. Look at it again.", "यह SMS वाला कोड नहीं है। फिर से देखें।", "हा SMS मधील कोड नाही. पुन्हा पाहा.")], "otp");
    const p = practice.get();
    const pick = choice(said);
    if (pick === "1") {
      const money = line(`Balance of ${p.number}: ${rupees(p.balance)}`, `${p.number} का बैलेंस: ${rupees(p.balance)}`, `${p.number} ची शिल्लक: ${rupees(p.balance)}`);
      setSeen(true);
      return reply([money, menu()], "menu");
    }
    if (pick === "2") {
      const rows = p.txns.slice(0, 5).map((x) => `${new Date(x.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}  ${x.amount < 0 ? "−" : "+"}${rupees(Math.abs(x.amount))}  ${x.what}`);
      return reply([rows.length ? rows.join("\n") : line("No entries yet. Use the practice ATM or a counter, then ask again.", "अभी कोई लेनदेन नहीं है। अभ्यास ATM या काउंटर का उपयोग करके फिर पूछें।", "अजून नोंदी नाहीत. सराव ATM किंवा काउंटर वापरा आणि पुन्हा विचारा."), menu()], "menu");
    }
    if (pick === "3")
      return reply([p.nominee ? line(`Your nominee is ${p.nominee}.`, `आपके नॉमिनी ${p.nominee} हैं।`, `तुमचे नॉमिनी ${p.nominee} आहेत.`) : line("No nominee yet. You can name one when you open the practice account.", "अभी कोई नॉमिनी नहीं है। अभ्यास खाता खोलते समय नाम दे सकते हैं।", "अजून नॉमिनी नाही. सराव खाते उघडताना नाव देता येते."), menu()], "menu");
    if (pick === "4") return reply([line("Thank you. Goodbye.", "धन्यवाद। फिर मिलेंगे।", "धन्यवाद. पुन्हा भेटू.")], "end");
    reply([line("Send only the number of your choice.", "केवल अपने विकल्प का नंबर भेजें।", "फक्त तुमच्या पर्यायाचा क्रमांक पाठवा."), menu()], "menu");
  };

  const answerTrap = (sent: boolean) => {
    setTrap(sent ? "sent" : "blocked");
    branch.beep(sent ? "no" : "ok");
  };

  return (
    <div className="wa">
      <div className={`wa-log ${stage === "trap" || stage === "end" ? "is-tall" : ""}`} role="log" aria-live="polite">
        {!log.length && <p className="wa-note">{t("A pretend chat with pretend money. Say Hi to start, just as you would with SBI.", "नकली चैट, नकली पैसा। Hi लिखकर शुरू करें, जैसे SBI के साथ करेंगे।", "खोटी चॅट, खोटे पैसे. SBI सोबत करता तसेच Hi लिहून सुरू करा.")}</p>}
        {log.map((b, i) => <p key={i} className={b.me ? "wa-me" : "wa-them"}>{b.text}</p>)}
        {typing && <p className="wa-them wa-typing" aria-label={t("Typing", "लिख रहे हैं", "लिहीत आहे")}><i /><i /><i /></p>}
        {stage === "otp" && !typing && (
          <div className="wa-sms">
            <Icon name="chat" className="h-5 w-5 shrink-0" />
            <p>
              <b className="block text-[13px] font-semibold">{t("Practice SMS", "अभ्यास SMS", "सराव SMS")}</b>
              {t(`${otp} is your code. Do not share it with anyone who calls or writes to you.`, `${otp} आपका कोड है। फ़ोन या संदेश करने वाले किसी को न बताएँ।`, `${otp} हा तुमचा कोड आहे. फोन किंवा संदेश करणाऱ्या कोणालाही सांगू नका.`)}
            </p>
          </div>
        )}
        {stage === "trap" && (
          <div className="wa-other">
            <p className="text-[13px] font-semibold">{t("New chat from +91 98••• ••210, “SBI Support”", "+91 98••• ••210 से नई चैट, “SBI Support”", "+91 98••• ••210 वरून नवीन चॅट, “SBI Support”")}</p>
            <p className="mt-1">{t("Your WhatsApp banking stops today. Send me the code you just got.", "आपकी व्हाट्सऐप बैंकिंग आज बंद हो जाएगी। अभी मिला कोड मुझे भेजें।", "तुमचे व्हॉट्सॲप बँकिंग आज बंद होईल. आत्ता आलेला कोड मला पाठवा.")}</p>
            {!trap ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="btn" onClick={() => answerTrap(true)}>{t("Send the code", "कोड भेजें", "कोड पाठवा")}</button>
                <button className="btn" onClick={() => answerTrap(false)}>{t("Block and report", "ब्लॉक करके शिकायत करें", "ब्लॉक करून तक्रार करा")}</button>
              </div>
            ) : (
              <div role="status" className={`mt-3 rounded-xl px-3.5 py-3 text-[15px] leading-relaxed ${trap === "blocked" ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>
                <b>{trap === "blocked" ? t("Right.", "सही।", "बरोबर.") : t("Not safe.", "सुरक्षित नहीं।", "सुरक्षित नाही.")}</b>{" "}
                {t("SBI's WhatsApp banking is only at +91 90226 90226. Anyone who writes to you from another number and asks for a code is a cheat. A name or logo can be copied, so check the number.", "SBI की व्हाट्सऐप बैंकिंग केवल +91 90226 90226 पर है। दूसरे नंबर से संदेश भेजकर कोड माँगने वाला ठग है। नाम और लोगो की नकल हो सकती है, इसलिए नंबर जाँचें।", "SBI चे व्हॉट्सॲप बँकिंग फक्त +91 90226 90226 वर आहे. दुसऱ्या क्रमांकावरून संदेश पाठवून कोड मागणारा फसवणूक करणारा असतो. नाव आणि लोगोची नक्कल होऊ शकते, म्हणून क्रमांक तपासा.")}
                <button autoFocus className="btn btn-go mt-3 w-full" onClick={() => { setStage("menu"); setLog((l) => [...l, { text: menu() }]); }}>{t("Back to the chat", "चैट पर वापस", "चॅटवर परत")}</button>
              </div>
            )}
          </div>
        )}
        <div ref={end} />
      </div>
      {stage === "end" ? (
        <button autoFocus className="btn btn-go w-full" onClick={onDone}>{t("Now see my real balance", "अब असली बैलेंस देखें", "आता खरी शिल्लक पाहा")}</button>
      ) : stage !== "trap" && (
        <>
          <div className="wa-quick">
            {stage === "hi" && <button onClick={() => send("Hi")}>Hi</button>}
            {stage === "otp" && !typing && <button onClick={() => send(otp)}>{otp}</button>}
            {stage === "menu" && MENU.map((m) => <button key={m.key} onClick={() => { send(m.key); }}>{m.key} {t(...m.name)}</button>)}
          </div>
          <form className="wa-type" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input value={text} onChange={(e) => setText(e.target.value.slice(0, 80))} autoComplete="off" inputMode={stage === "hi" ? "text" : "numeric"} aria-label={t("Message", "संदेश", "संदेश")} placeholder={t("Message", "संदेश", "संदेश")} />
            <button className="btn btn-go" disabled={!text.trim() || typing}>{t("Send", "भेजें", "पाठवा")}</button>
          </form>
        </>
      )}
    </div>
  );
}

function Real() {
  const { t } = useLang();
  return (
    <>
      <p className="desk-lead">{t("This opens SBI's own chat in WhatsApp. Your real balance appears only there. This demo cannot see it.", "इससे व्हाट्सऐप में SBI की अपनी चैट खुलती है। असली बैलेंस केवल वहीं दिखता है। यह डेमो उसे नहीं देख सकता।", "यामुळे व्हॉट्सॲपमध्ये SBI ची स्वतःची चॅट उघडते. खरी शिल्लक फक्त तिथेच दिसते. हा डेमो ती पाहू शकत नाही.")}</p>
      <ol className="wa-steps">
        <li>{t("Use the phone whose number is registered with your SBI account.", "वही फ़ोन लें जिसका नंबर आपके SBI खाते में दर्ज है।", "ज्याचा क्रमांक तुमच्या SBI खात्यात नोंदलेला आहे तोच फोन वापरा.")}</li>
        <li>{t("Check that the chat is with +91 90226 90226 and has a blue tick.", "देखें कि चैट +91 90226 90226 से है और उस पर नीला टिक है।", "चॅट +91 90226 90226 सोबत आहे आणि निळी टिक आहे हे तपासा.")}</li>
        <li>{t("Send Hi and follow the steps. SBI never asks there for a PIN, CVV or full account number.", "Hi भेजें और बताए गए चरण पूरे करें। SBI वहाँ PIN, CVV या पूरा खाता नंबर कभी नहीं माँगता।", "Hi पाठवा आणि सांगितलेल्या पायऱ्या करा. SBI तिथे PIN, CVV किंवा पूर्ण खाते क्रमांक कधीही मागत नाही.")}</li>
      </ol>
      <a className="btn btn-go w-full" href={REAL} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" solid /> {t("Open SBI on WhatsApp", "व्हाट्सऐप पर SBI खोलें", "व्हॉट्सॲपवर SBI उघडा")}</a>
      <h3 className="desk-h3">{t("No internet? Give a missed call", "इंटरनेट नहीं है? मिस्ड कॉल दें", "इंटरनेट नाही? मिस्ड कॉल द्या")}</h3>
      <p className="mb-3 text-[15px] leading-relaxed text-ink-2">{t("SBI sends the balance by SMS. Register once first: send REG, a space and your account number by SMS to 07208933148 from your registered number.", "SBI SMS से बैलेंस भेजता है। पहले एक बार पंजीकरण करें: अपने पंजीकृत नंबर से REG, खाली जगह और खाता नंबर लिखकर 07208933148 पर SMS करें।", "SBI SMS ने शिल्लक पाठवते. आधी एकदा नोंदणी करा: नोंदणीकृत क्रमांकावरून REG, मोकळी जागा आणि खाते क्रमांक लिहून 07208933148 वर SMS करा.")}</p>
      <a className="btn w-full" href="tel:+919223766666"><Icon name="phone" /> {t("Call 92237 66666", "92237 66666 पर कॉल करें", "92237 66666 वर कॉल करा")}</a>
      <p className="mt-5 text-[13px] leading-relaxed text-ink-2">
        {t("This is an unofficial demo.", "यह एक अनौपचारिक डेमो है।", "हा एक अनधिकृत डेमो आहे.")}{" "}
        <a className="font-medium text-link underline underline-offset-4" href={SOURCE} target="_blank" rel="noopener noreferrer">{t("Check the numbers on SBI's website", "SBI की वेबसाइट पर नंबर जाँचें", "SBI च्या वेबसाइटवर क्रमांक तपासा")}</a>
      </p>
    </>
  );
}

export function WhatsAppDesk({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const [tab, setTab] = useState<"practice" | "real">("practice");
  return (
    <>
      <div className="wa-tabs" role="group">
        {(["practice", "real"] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {k === "practice" ? t("Practice chat", "अभ्यास चैट", "सराव चॅट") : t("My real balance", "असली बैलेंस", "खरी शिल्लक")}
          </button>
        ))}
      </div>
      {tab === "practice" ? <PracticeChat branch={branch} onDone={() => setTab("real")} /> : <Real />}
    </>
  );
}
