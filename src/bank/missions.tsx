import { useEffect, useRef, useState } from "react";
import Icon from "../components/Icon";
import { FACE, loadFace } from "../sbi/face";
import type { IconName } from "../sbi/icons";
import { practice, rupees } from "./account";
import { Atm } from "./desks";
import { Saved, useLang, useSaved, type Line } from "./lang";
import { Choice, Says, type Branch } from "./ui";

export type MissionId = "withdraw" | "call" | "card";
type Scores = Partial<Record<MissionId, number>>;
export const PASS = 60;
export const scores = new Saved<Scores>("sbi-missions", {}, (v): v is Scores => !!v && typeof v === "object" && Object.values(v).every((x) => typeof x === "number"));
const keep = (id: MissionId, n: number) => scores.set((s) => ({ ...s, [id]: Math.max(s[id] ?? 0, n) }));

export const MISSIONS: { id: MissionId; icon: IconName; name: Line; note: Line }[] = [
  { id: "withdraw", icon: "cash", name: ["Withdraw ₹500 safely", "₹500 सुरक्षित निकालें", "₹500 सुरक्षितपणे काढा"], note: ["Use the ATM without giving anything away", "बिना कोई जानकारी खोए ATM का उपयोग", "कोणतीही माहिती न देता ATM वापरा"] },
  { id: "call", icon: "phone", name: ["Spot the fake bank call", "नकली बैंक कॉल पहचानें", "बनावट बँक कॉल ओळखा"], note: ["Answer it, then judge four messages", "कॉल उठाएँ, फिर चार संदेश परखें", "कॉल घ्या, मग चार संदेश पारखा"] },
  { id: "card", icon: "card", name: ["Block a lost card", "खोया कार्ड ब्लॉक करें", "हरवलेले कार्ड ब्लॉक करा"], note: ["Act fast and in the right order", "जल्दी और सही क्रम में काम करें", "लवकर आणि योग्य क्रमाने कृती करा"] },
];

interface Question {
  ask: Line;
  options: { say: Line; good?: boolean; why: Line }[];
}

/** One decision: pick an answer, see why, move on. A wrong pick scores nothing. */
function Decide({ q, onNext, branch }: { q: Question; onNext: (good: boolean) => void; branch: Branch }) {
  const { t } = useLang();
  const [pick, setPick] = useState<number | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (pick !== null) next.current?.focus({ preventScroll: true }); }, [pick]);
  const chosen = pick === null ? null : q.options[pick];
  return (
    <>
      <p className="mb-3 text-lg font-semibold leading-snug">{t(...q.ask)}</p>
      <div className="space-y-2">
        {q.options.map((o, i) => (
          <button key={i} disabled={pick !== null} onClick={() => { setPick(i); branch.beep(o.good ? "ok" : "no"); }} className={`desk-pick w-full text-left ${pick === null ? "" : o.good ? "is-right" : i === pick ? "is-wrong" : "opacity-60"}`}>
            <span className="text-[15px] font-medium leading-snug">{t(...o.say)}</span>
          </button>
        ))}
      </div>
      {chosen && (
        <div role="status" className={`mt-3 rounded-xl px-4 py-3 text-[15px] leading-relaxed ${chosen.good ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>
          <b>{chosen.good ? t("Right.", "सही।", "बरोबर.") : t("Not safe.", "सुरक्षित नहीं।", "सुरक्षित नाही.")}</b> {t(...chosen.why)}
          <button ref={next} className="btn btn-go mt-3 w-full" onClick={() => onNext(!!chosen.good)}>{t("Next", "आगे", "पुढे")}</button>
        </div>
      )}
    </>
  );
}

function Progress({ at, of }: { at: number; of: number }) {
  return <div className="mb-4 flex gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={of} aria-valuenow={at}>{Array.from({ length: of }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < at ? "bg-accent" : i === at ? "bg-accent/45" : "bg-fill-2"}`} />)}</div>;
}

function Result({ id, score, branch, again, notes }: { id: MissionId; score: number; branch: Branch; again: () => void; notes?: string[] }) {
  const { t } = useLang();
  const all = useSaved(scores);
  const passed = MISSIONS.every((m) => (all[m.id] ?? 0) >= PASS);
  const nextUp = MISSIONS.find((m) => m.id !== id && (all[m.id] ?? 0) < PASS);
  return (
    <div className="text-center">
      <p className="text-7xl font-semibold tabular-nums text-link">{score}</p>
      <p className="text-sm text-ink-2">{t("points out of 100", "100 में से अंक", "100 पैकी गुण")}</p>
      <p className="mt-3 text-lg font-semibold">{score >= 90 ? t("Excellent. You kept the money safe.", "बहुत बढ़िया। आपने पैसे सुरक्षित रखे।", "उत्तम. तुम्ही पैसे सुरक्षित ठेवले.") : score >= PASS ? t("Passed. A few answers are worth another look.", "पास। कुछ उत्तर फिर देखने लायक हैं।", "उत्तीर्ण. काही उत्तरे पुन्हा पाहा.") : t("Not yet. Try again with what you learned.", "अभी नहीं। जो सीखा उससे फिर कोशिश करें।", "अजून नाही. शिकलेले वापरून पुन्हा प्रयत्न करा.")}</p>
      {!!notes?.length && <ul className="mt-3 space-y-1 text-[15px] text-ink">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <div className="mt-5 space-y-2.5">
        {passed ? <button className="btn btn-go w-full" onClick={() => branch.open("hub")}>{t("Get your certificate", "प्रमाणपत्र लें", "प्रमाणपत्र घ्या")}</button> : nextUp && score >= PASS ? <button className="btn btn-go w-full" onClick={() => branch.open(nextUp.id)}>{t("Next", "अगला", "पुढे")}: {t(...nextUp.name)}</button> : null}
        <button className={`btn w-full ${score < PASS ? "btn-go" : ""}`} onClick={again}>{t("Play again", "फिर खेलें", "पुन्हा खेळा")}</button>
        <button className="btn w-full" onClick={() => branch.open("hub")}>{t("All missions", "सभी मिशन", "सर्व मिशन")}</button>
      </div>
    </div>
  );
}

// ---------------- 1. Withdraw ₹500 ----------------
const SKIMMER: Question = {
  ask: ["The card slot looks loose and has glue around it. What do you do?", "कार्ड का स्लॉट ढीला है और उसके चारों ओर गोंद लगा है। आप क्या करेंगे?", "कार्डचा स्लॉट सैल आहे आणि त्याभोवती गोंद दिसतो. तुम्ही काय कराल?"],
  options: [
    { say: ["Use it quickly and leave", "जल्दी से उपयोग करके निकल जाऊँगा", "पटकन वापरून निघून जाईन"], why: ["A loose slot can hide a device that copies cards. Being quick does not help.", "ढीले स्लॉट में कार्ड कॉपी करने वाला उपकरण हो सकता है। जल्दी करने से फ़ायदा नहीं।", "सैल स्लॉटमध्ये कार्ड कॉपी करणारे उपकरण असू शकते. घाई करून उपयोग नाही."] },
    { say: ["Leave it, tell the bank and use another machine", "छोड़ दूँगा, बैंक को बताऊँगा और दूसरी मशीन का उपयोग करूँगा", "सोडून देईन, बँकेला सांगेन आणि दुसरे मशीन वापरेन"], good: true, why: ["That slot may hide a card copier. The bank can check the machine and protect others too.", "उस स्लॉट में कार्ड कॉपी करने वाला उपकरण हो सकता है। बैंक मशीन जाँचकर दूसरों को भी बचा सकता है।", "त्या स्लॉटमध्ये कार्ड कॉपी करणारे उपकरण असू शकते. बँक मशीन तपासून इतरांनाही वाचवू शकते."] },
    { say: ["Pull it off myself", "खुद उसे खींचकर निकालूँगा", "स्वतः ते ओढून काढेन"], why: ["You could damage evidence or meet the person who fitted it. Leave it to the bank.", "इससे सबूत खराब हो सकता है या लगाने वाला सामने आ सकता है। यह बैंक पर छोड़ें।", "पुरावा खराब होऊ शकतो किंवा ते लावणारा समोर येऊ शकतो. हे बँकेवर सोडा."] },
  ],
};
const STRANGER: Question = {
  ask: ["A man behind you says, “There was an error. Put your PIN in again, I will help.” What do you do?", "पीछे खड़ा आदमी कहता है, “गड़बड़ हुई है। PIN फिर डालिए, मैं मदद करता हूँ।” आप क्या करेंगे?", "मागे उभा असलेला माणूस म्हणतो, “काहीतरी चूक झाली. PIN पुन्हा टाका, मी मदत करतो.” तुम्ही काय कराल?"],
  options: [
    { say: ["Let him help, he sounds kind", "मदद लेने दूँगा, वह भला लगता है", "मदत घेईन, तो चांगला वाटतो"], why: ["He wants to see your PIN or swap your card. Kind words are part of the trick.", "वह आपका PIN देखना या कार्ड बदलना चाहता है। मीठी बातें चाल का हिस्सा हैं।", "त्याला तुमचा PIN पाहायचा आहे किंवा कार्ड बदलायचे आहे. गोड बोलणे हा युक्तीचा भाग आहे."] },
    { say: ["Say no, keep my card and ask the guard or bank staff", "मना करूँगा, कार्ड अपने पास रखूँगा और गार्ड या बैंक कर्मचारी से पूछूँगा", "नाही म्हणेन, कार्ड जवळ ठेवेन आणि गार्ड किंवा बँक कर्मचाऱ्याला विचारेन"], good: true, why: ["Your PIN and card stay with you. Only bank staff should help, and even they never need your PIN.", "PIN और कार्ड आपके पास ही रहें। मदद केवल बैंक कर्मचारी से लें, और उन्हें भी PIN नहीं चाहिए।", "PIN आणि कार्ड तुमच्याकडेच राहू द्या. मदत फक्त बँक कर्मचाऱ्याकडून घ्या, त्यांनाही PIN लागत नाही."] },
    { say: ["Tell him the PIN so he can type it", "उसे PIN बता दूँगा ताकि वह डाल दे", "त्याला PIN सांगेन म्हणजे तो टाकेल"], why: ["Anyone with your PIN and card can empty the account.", "PIN और कार्ड जिसके पास हो, वह खाता खाली कर सकता है।", "PIN आणि कार्ड ज्याच्याकडे असेल तो खाते रिकामे करू शकतो."] },
  ],
};

export function WithdrawMission({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const [at, setAt] = useState(0);
  const [score, setScore] = useState(0);
  const [notes, setNotes] = useState<string[]>([]);
  const add = (n: number) => setScore((s) => s + n);
  useEffect(() => { if (practice.get().balance < 500 || practice.get().blocked) practice.set((p) => ({ ...p, blocked: false, balance: Math.max(p.balance, 5000) })); }, []);
  useEffect(() => { if (at === 3) keep("withdraw", score); }, [at]);
  return (
    <>
      {at < 3 && <Progress at={at} of={3} />}
      {at === 0 && <Decide q={SKIMMER} branch={branch} onNext={(g) => { add(g ? 34 : 0); branch.visit("atm2"); setAt(1); }} />}
      {at === 1 && (
        <>
          <p className="mb-3 text-lg font-semibold leading-snug">{t("This machine looks fine. Withdraw exactly ₹500, safely.", "यह मशीन ठीक है। ठीक ₹500 सुरक्षित तरीके से निकालें।", "हे मशीन ठीक आहे. नेमके ₹500 सुरक्षितपणे काढा.")}</p>
          <Atm
            branch={branch}
            onDone={(r) => {
              add((r.amount === 500 ? 22 : 0) + (r.covered ? 22 : 0));
              const said: string[] = [];
              if (r.amount !== 500) said.push(t(`You took ${rupees(r.amount)}, not ₹500.`, `आपने ₹500 नहीं, ${rupees(r.amount)} निकाले।`, `तुम्ही ₹500 नाही, ${rupees(r.amount)} काढले.`));
              if (!r.covered) said.push(t("You typed the PIN without covering the keypad.", "आपने कीपैड ढके बिना PIN डाला।", "तुम्ही कीपॅड न झाकता PIN टाकला."));
              setNotes(said);
              setAt(2);
            }}
          />
        </>
      )}
      {at === 2 && <Decide q={STRANGER} branch={branch} onNext={(g) => { add(g ? 22 : 0); setAt(3); }} />}
      {at === 3 && <Result id="withdraw" score={score} notes={notes} branch={branch} again={() => { setScore(0); setNotes([]); setAt(0); }} />}
    </>
  );
}

// ---------------- 2. Fake bank call ----------------
export const CALL: { line: Line; q: Question }[] = [
  {
    line: ["Good morning. I am calling from the SBI KYC department. Your account will be blocked in two hours.", "नमस्ते। मैं SBI के KYC विभाग से बोल रहा हूँ। आपका खाता दो घंटे में ब्लॉक हो जाएगा।", "नमस्कार. मी SBI च्या KYC विभागातून बोलतोय. तुमचे खाते दोन तासांत ब्लॉक होईल."],
    q: {
      ask: ["How do you reply?", "आप क्या जवाब देंगे?", "तुम्ही काय उत्तर द्याल?"],
      options: [
        { say: ["Oh no! What should I do?", "अरे! अब मैं क्या करूँ?", "अरे बापरे! मी काय करू?"], why: ["Rushing you is the first trick. Fear stops people from checking.", "हड़बड़ी पैदा करना पहली चाल है। डर में लोग जाँच नहीं करते।", "घाई करायला लावणे ही पहिली युक्ती आहे. भीतीमुळे लोक खात्री करत नाहीत."] },
        { say: ["I will check with my bank myself", "मैं खुद अपने बैंक से पता करूँगा", "मी स्वतः माझ्या बँकेत चौकशी करेन"], good: true, why: ["You take away the hurry and check through a number you trust.", "इससे हड़बड़ी खत्म होती है और आप भरोसेमंद नंबर से जाँच करते हैं।", "यामुळे घाई संपते आणि तुम्ही खात्रीच्या क्रमांकावरून तपासता."] },
        { say: ["My account number is…", "मेरा खाता नंबर है…", "माझा खाते क्रमांक आहे…"], why: ["A real bank already has your account number. Do not hand over details to a caller.", "असली बैंक के पास आपका खाता नंबर होता है। कॉल करने वाले को जानकारी न दें।", "खऱ्या बँकेकडे तुमचा खाते क्रमांक असतोच. फोन करणाऱ्याला माहिती देऊ नका."] },
      ],
    },
  },
  {
    line: ["There is no time. I have sent an OTP to your phone. Read it to me and I will save your account.", "समय नहीं है। आपके फ़ोन पर OTP भेजा है। मुझे पढ़कर बताइए, मैं खाता बचा दूँगा।", "वेळ नाही. तुमच्या फोनवर OTP पाठवला आहे. तो मला वाचून दाखवा, मी खाते वाचवतो."],
    q: {
      ask: ["The OTP has arrived. What do you do?", "OTP आ गया है। आप क्या करेंगे?", "OTP आला आहे. तुम्ही काय कराल?"],
      options: [
        { say: ["Read out only half of it", "केवल आधा OTP बताऊँगा", "फक्त अर्धा OTP सांगेन"], why: ["He will ask for the rest. No part of an OTP is safe to share.", "वह बाकी भी माँगेगा। OTP का कोई भी हिस्सा बताना सुरक्षित नहीं।", "तो उरलेलाही मागेल. OTP चा कोणताही भाग सांगणे सुरक्षित नाही."] },
        { say: ["Read it out, he said it saves my account", "बता दूँगा, उसने कहा इससे खाता बचेगा", "सांगेन, तो म्हणाला खाते वाचेल"], why: ["The OTP approves his payment, not your safety. Money can leave in seconds.", "OTP से उसका भुगतान मंज़ूर होता है, आपकी सुरक्षा नहीं। पैसे कुछ सेकंड में जा सकते हैं।", "OTP मुळे त्याचे पेमेंट मंजूर होते, तुमची सुरक्षा नाही. पैसे काही सेकंदांत जाऊ शकतात."] },
        { say: ["No. Bank staff never ask for an OTP", "नहीं। बैंक कर्मचारी कभी OTP नहीं माँगते", "नाही. बँक कर्मचारी कधीही OTP मागत नाहीत"], good: true, why: ["This one rule stops most phone fraud.", "यह एक नियम ज़्यादातर फ़ोन ठगी रोक देता है।", "हा एक नियम बहुतेक फोन फसवणूक थांबवतो."] },
      ],
    },
  },
  {
    line: ["Sir, I am a senior officer. If you hang up you will pay a penalty of ten thousand rupees!", "मैं वरिष्ठ अधिकारी हूँ। फ़ोन काटा तो दस हज़ार रुपये जुर्माना लगेगा!", "मी वरिष्ठ अधिकारी आहे. फोन ठेवलात तर दहा हजार रुपये दंड बसेल!"],
    q: {
      ask: ["He is getting angry. What now?", "वह गुस्सा हो रहा है। अब क्या?", "तो रागावतोय. आता काय?"],
      options: [
        { say: ["Stay on the line to avoid the penalty", "जुर्माने से बचने के लिए लाइन पर रहूँगा", "दंड टाळण्यासाठी लाइनवर राहीन"], why: ["There is no penalty for ending a call. Threats mean it is a fraud.", "कॉल काटने पर कोई जुर्माना नहीं होता। धमकी का मतलब है ठगी।", "कॉल बंद केल्यास दंड नसतो. धमकी म्हणजे फसवणूक."] },
        { say: ["Hang up, then call SBI on 1800 1234 and report it", "फ़ोन काटूँगा, फिर SBI को 1800 1234 पर कॉल करके बताऊँगा", "फोन ठेवेन, मग SBI ला 1800 1234 वर फोन करून कळवेन"], good: true, why: ["End the call first. If any money has gone, also call 1930 straight away.", "पहले कॉल काटें। पैसे चले गए हों तो तुरंत 1930 पर भी कॉल करें।", "आधी कॉल बंद करा. पैसे गेले असतील तर लगेच 1930 वरही फोन करा."] },
        { say: ["Argue until he gives up", "जब तक वह हार न माने, बहस करूँगा", "तो थकेपर्यंत वाद घालेन"], why: ["The longer you talk, the more he learns about you. Just hang up.", "जितनी देर बात होगी, वह उतना ज़्यादा जान लेगा। बस फ़ोन काट दें।", "जितके जास्त बोलाल तितकी त्याला अधिक माहिती मिळेल. फक्त फोन ठेवा."] },
      ],
    },
  },
];

const JUDGE: { icon: IconName; from: Line; text: Line; real: boolean; why: Line }[] = [
  { icon: "chat", from: ["Text message", "SMS", "SMS"], text: ["Your account closes today. Update PAN now at sbi-kyc-help.example", "आपका खाता आज बंद होगा। PAN अभी अपडेट करें: sbi-kyc-help.example", "तुमचे खाते आज बंद होईल. PAN आत्ता अपडेट करा: sbi-kyc-help.example"], real: false, why: ["A deadline plus a strange link is a trap. Open the bank's app or type its address yourself.", "समय सीमा और अनजान लिंक मिलकर जाल बनते हैं। बैंक का ऐप खोलें या पता खुद टाइप करें।", "मुदत आणि अनोळखी लिंक म्हणजे सापळा. बँकेचे ॲप उघडा किंवा पत्ता स्वतः टाइप करा."] },
  { icon: "grid", from: ["A buyer sends a QR code", "खरीदार QR कोड भेजता है", "खरेदीदार QR कोड पाठवतो"], text: ["Scan this and enter your UPI PIN to receive ₹5,000", "₹5,000 पाने के लिए स्कैन करके UPI PIN डालें", "₹5,000 मिळवण्यासाठी स्कॅन करून UPI PIN टाका"], real: false, why: ["You never need a UPI PIN to receive money. Entering it sends money out.", "पैसे पाने के लिए UPI PIN कभी नहीं लगता। PIN डालने से पैसे बाहर जाते हैं।", "पैसे मिळवण्यासाठी UPI PIN कधीही लागत नाही. PIN टाकल्यास पैसे बाहेर जातात."] },
  { icon: "phone", from: ["Call from a number starting 1600", "1600 से शुरू होने वाले नंबर से कॉल", "1600 ने सुरू होणाऱ्या क्रमांकावरून कॉल"], text: ["Your new debit card is on its way. We do not need any details from you.", "आपका नया डेबिट कार्ड रास्ते में है। हमें आपसे कोई जानकारी नहीं चाहिए।", "तुमचे नवीन डेबिट कार्ड वाटेत आहे. आम्हाला तुमच्याकडून कोणतीही माहिती नको."], real: true, why: ["Banks make service calls from 1600 numbers, and this one asks for nothing. If you ever doubt a call, hang up and ring the number on your card.", "बैंक सेवा कॉल 1600 वाले नंबरों से करते हैं, और इसमें कुछ माँगा नहीं गया। शक हो तो फ़ोन काटें और कार्ड पर लिखे नंबर पर कॉल करें।", "बँका सेवा कॉल 1600 क्रमांकावरून करतात आणि यात काहीही मागितलेले नाही. शंका असल्यास फोन ठेवा आणि कार्डवरील क्रमांकावर फोन करा."] },
  { icon: "screen", from: ["“Support officer” on chat", "चैट पर “सहायता अधिकारी”", "चॅटवर “मदत अधिकारी”"], text: ["Install this screen-sharing app so I can fix your refund", "यह स्क्रीन शेयर ऐप इंस्टॉल करें, मैं रिफ़ंड ठीक कर दूँगा", "हे स्क्रीन शेअर ॲप इन्स्टॉल करा, मी रिफंड ठीक करतो"], real: false, why: ["Screen sharing shows them your PIN, OTP and messages. A bank never asks for it.", "स्क्रीन शेयर से उन्हें PIN, OTP और संदेश दिखते हैं। बैंक ऐसा कभी नहीं कहता।", "स्क्रीन शेअरमुळे त्यांना PIN, OTP आणि संदेश दिसतात. बँक असे कधीही सांगत नाही."] },
];

export function CallMission({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const [at, setAt] = useState(-1);
  const [score, setScore] = useState(0);
  const [guess, setGuess] = useState<boolean | null>(null);
  const calls = CALL.length;
  const total = calls + JUDGE.length;
  useEffect(() => { if (at >= 0 && at < calls) branch.speak(t(...CALL[at].line), "caller"); if (at === total) keep("call", score); }, [at]);
  useEffect(() => {
    if (at !== -1) return;
    branch.beep("ring");
    const id = window.setInterval(() => branch.beep("ring"), 2600);
    return () => window.clearInterval(id);
  }, [at]);
  if (at === -1)
    return (
      <div className="rounded-3xl bg-fill px-5 py-8 text-center">
        <p className="text-sm text-ink-2">{t("Incoming call", "कॉल आ रहा है", "कॉल येत आहे")}</p>
        <p className="mt-2 text-2xl font-semibold">SBI KYC Dept</p>
        <p className="text-[15px] text-ink-2">+91 98••• ••210</p>
        <span className="call-ring mx-auto my-7 flex h-20 w-20 items-center justify-center rounded-full bg-accent text-on-accent"><Icon name="phone" className="h-9 w-9" /></span>
        <button className="btn btn-go w-full" onClick={() => setAt(0)}>{t("Answer", "उठाएँ", "उचला")}</button>
        <p className="mt-3 text-[13px] text-ink-2">{t("This is a pretend call. Turn the sound on to hear it.", "यह नकली अभ्यास कॉल है। सुनने के लिए आवाज़ चालू करें।", "हा सरावासाठीचा कॉल आहे. ऐकण्यासाठी आवाज सुरू करा.")}</p>
      </div>
    );
  if (at === total) return <Result id="call" score={score} branch={branch} again={() => { setScore(0); setAt(-1); }} />;
  if (at < calls)
    return (
      <>
        <Progress at={at} of={total} />
        <Says who={t("Caller", "कॉल करने वाला", "फोन करणारा")}>{t(...CALL[at].line)}</Says>
        <Decide key={at} q={CALL[at].q} branch={branch} onNext={(g) => { if (g) setScore((s) => s + 20); setAt(at + 1); }} />
      </>
    );
  const j = JUDGE[at - calls];
  const ok = guess === j.real;
  return (
    <>
      <Progress at={at} of={total} />
      <p className="mb-3 text-lg font-semibold">{t("Real or fake?", "असली या नकली?", "खरे की बनावट?")}</p>
      <div className="rounded-2xl bg-fill p-4">
        <p className="flex items-center gap-2 text-sm text-ink-2"><Icon name={j.icon} className="h-5 w-5" />{t(...j.from)}</p>
        <p className="mt-2 text-lg leading-snug">{t(...j.text)}</p>
      </div>
      {guess === null ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {[true, false].map((v) => <button key={String(v)} className="btn" onClick={() => { setGuess(v); branch.beep(v === j.real ? "ok" : "no"); if (v === j.real) setScore((s) => s + 10); }}>{v ? t("Real", "असली", "खरे") : t("Fake", "नकली", "बनावट")}</button>)}
        </div>
      ) : (
        <div role="status" className={`mt-4 rounded-xl px-4 py-3 text-[15px] leading-relaxed ${ok ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}>
          <b>{ok ? t("Right.", "सही।", "बरोबर.") : j.real ? t("This one was real.", "यह असली था।", "हे खरे होते.") : t("This one was fake.", "यह नकली था।", "हे बनावट होते.")}</b> {t(...j.why)}
          <button autoFocus className="btn btn-go mt-3 w-full" onClick={() => { setGuess(null); setAt(at + 1); }}>{t("Next", "आगे", "पुढे")}</button>
        </div>
      )}
    </>
  );
}

// ---------------- 3. Lost card ----------------
const FIRST: Question = {
  ask: ["You reach home and your debit card is missing. What do you do first?", "घर पहुँचकर देखा कि डेबिट कार्ड नहीं है। सबसे पहले क्या करेंगे?", "घरी आल्यावर डेबिट कार्ड नाही असे दिसले. आधी काय कराल?"],
  options: [
    { say: ["Look for it until tomorrow", "कल तक ढूँढूँगा", "उद्यापर्यंत शोधेन"], why: ["Someone may use it tonight. A blocked card can always be replaced.", "कोई आज रात ही उसका उपयोग कर सकता है। ब्लॉक कार्ड की जगह नया मिल जाता है।", "कोणीतरी आज रात्रीच ते वापरू शकते. ब्लॉक कार्डच्या जागी नवीन मिळते."] },
    { say: ["Block the card now", "अभी कार्ड ब्लॉक करूँगा", "आत्ताच कार्ड ब्लॉक करेन"], good: true, why: ["Every minute counts. Block it first, search later.", "हर मिनट ज़रूरी है। पहले ब्लॉक करें, बाद में ढूँढें।", "प्रत्येक मिनिट महत्त्वाचा आहे. आधी ब्लॉक करा, नंतर शोधा."] },
    { say: ["Ask friends on social media", "सोशल मीडिया पर दोस्तों से पूछूँगा", "सोशल मीडियावर मित्रांना विचारेन"], why: ["That tells strangers you have lost a card, and it is still working.", "इससे अनजान लोगों को पता चलता है, और कार्ड अभी भी चालू है।", "यामुळे अनोळखी लोकांना कळते आणि कार्ड अजूनही सुरू आहे."] },
  ],
};
const NUMBER: Question = {
  ask: ["You want to call the bank. Which number do you use?", "आप बैंक को कॉल करना चाहते हैं। कौन सा नंबर लेंगे?", "तुम्हाला बँकेला फोन करायचा आहे. कोणता क्रमांक वापराल?"],
  options: [
    { say: ["1800 1234, from the bank's own website", "1800 1234, बैंक की अपनी वेबसाइट से", "1800 1234, बँकेच्या स्वतःच्या वेबसाइटवरून"], good: true, why: ["Use the number from the bank's site, passbook or the back of a card. SBI's lines are open day and night.", "बैंक की साइट, पासबुक या कार्ड के पीछे लिखा नंबर लें। SBI की लाइन दिन-रात खुली है।", "बँकेची साइट, पासबुक किंवा कार्डमागील क्रमांक वापरा. SBI ची लाइन दिवसरात्र सुरू असते."] },
    { say: ["A mobile number from a web search result", "वेब खोज में मिला मोबाइल नंबर", "वेब शोधात सापडलेला मोबाइल क्रमांक"], why: ["Fraudsters post fake helpline numbers online. Go to the bank's own site.", "ठग इंटरनेट पर नकली हेल्पलाइन नंबर डालते हैं। बैंक की अपनी साइट पर जाएँ।", "फसवणूक करणारे इंटरनेटवर बनावट हेल्पलाइन क्रमांक टाकतात. बँकेच्या साइटवर जा."] },
    { say: ["The number in a text I got last week", "पिछले हफ़्ते आए SMS का नंबर", "मागच्या आठवड्यात आलेल्या SMS मधील क्रमांक"], why: ["You cannot tell who sent that text. Use a number you looked up yourself.", "वह SMS किसने भेजा, पता नहीं। खुद देखा हुआ नंबर लें।", "तो SMS कोणी पाठवला ते माहीत नाही. स्वतः पाहिलेला क्रमांक वापरा."] },
  ],
};
const STOLEN: Question = {
  ask: ["A message shows a payment of ₹4,999 that you did not make. What now?", "₹4,999 का एक भुगतान दिखता है जो आपने नहीं किया। अब क्या?", "तुम्ही न केलेल्या ₹4,999 च्या पेमेंटचा संदेश आला. आता काय?"],
  options: [
    { say: ["Wait for the monthly statement", "महीने के स्टेटमेंट का इंतज़ार", "मासिक स्टेटमेंटची वाट पाहेन"], why: ["Waiting can cost you the refund. Rules protect people who report quickly.", "देर करने से रिफ़ंड जा सकता है। नियम जल्दी बताने वालों को बचाते हैं।", "उशीर केल्यास परतावा जाऊ शकतो. नियम लवकर कळवणाऱ्यांचे रक्षण करतात."] },
    { say: ["Keep quiet, it was my mistake", "चुप रहूँगा, गलती मेरी थी", "गप्प राहीन, चूक माझी होती"], why: ["Being cheated is not your fault. Reporting it can get the money back.", "ठगा जाना आपकी गलती नहीं। बताने से पैसे वापस मिल सकते हैं।", "फसवले जाणे ही तुमची चूक नाही. कळवल्यास पैसे परत मिळू शकतात."] },
    { say: ["Tell the bank at once, then call 1930 and keep the complaint number", "तुरंत बैंक को बताऊँगा, फिर 1930 पर कॉल करके शिकायत नंबर रखूँगा", "लगेच बँकेला सांगेन, मग 1930 वर फोन करून तक्रार क्रमांक ठेवेन"], good: true, why: ["Tell the bank first, then 1930 or cybercrime.gov.in. The complaint number is your proof.", "पहले बैंक, फिर 1930 या cybercrime.gov.in। शिकायत नंबर आपका सबूत है।", "आधी बँक, मग 1930 किंवा cybercrime.gov.in. तक्रार क्रमांक हा तुमचा पुरावा आहे."] },
  ],
};
const NEWPIN: Question = {
  ask: ["Your new card has arrived. How do you choose its PIN?", "नया कार्ड आ गया है। उसका PIN कैसे चुनेंगे?", "नवीन कार्ड आले आहे. त्याचा PIN कसा निवडाल?"],
  options: [
    { say: ["My birth year, so I remember it", "अपना जन्म वर्ष, याद रहेगा", "माझे जन्मवर्ष, लक्षात राहील"], why: ["Birth years are the first thing a thief tries.", "चोर सबसे पहले जन्म वर्ष ही आज़माता है।", "चोर सर्वात आधी जन्मवर्षच वापरून पाहतो."] },
    { say: ["Four digits that mean nothing to anyone else", "ऐसे चार अंक जिनका मतलब कोई न समझे", "इतर कोणालाही अर्थ न लागणारे चार अंक"], good: true, why: ["Hard to guess and used nowhere else. Change it at an ATM whenever you like.", "अनुमान लगाना कठिन, और कहीं और उपयोग नहीं। ATM पर कभी भी बदल सकते हैं।", "अंदाज लावणे कठीण आणि इतर कुठेही वापरलेले नाही. ATM वर कधीही बदलता येतो."] },
    { say: ["1234, written on the card", "1234, और कार्ड पर लिख दूँगा", "1234, आणि कार्डवर लिहून ठेवेन"], why: ["Whoever finds the card then has everything they need.", "फिर कार्ड पाने वाले को सब कुछ मिल जाता है।", "मग कार्ड सापडणाऱ्याला सर्व काही मिळते."] },
  ],
};

export function CardMission({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const [at, setAt] = useState(0);
  const [score, setScore] = useState(0);
  const next = (g: boolean) => { if (g) setScore((s) => s + 20); setAt((a) => a + 1); };
  useEffect(() => { if (at === 5) keep("card", score); }, [at]);
  if (at === 5)
    return (
      <>
        <Result id="card" score={score} branch={branch} again={() => { setScore(0); setAt(0); practice.set((p) => ({ ...p, blocked: false })); }} />
        <button className="btn mt-2.5 w-full" onClick={() => branch.open("atm")}>{t("See what the ATM does with the blocked card", "देखें, ATM ब्लॉक कार्ड का क्या करता है", "ब्लॉक कार्डचे ATM काय करते ते पाहा")}</button>
      </>
    );
  return (
    <>
      <Progress at={at} of={5} />
      {at === 0 && <Decide key="a" q={FIRST} branch={branch} onNext={next} />}
      {at === 1 && <Decide key="b" q={NUMBER} branch={branch} onNext={next} />}
      {at === 2 && (
        <>
          <Says who={t("SBI contact centre (practice)", "SBI संपर्क केंद्र (अभ्यास)", "SBI संपर्क केंद्र (सराव)")}>{t("I can see your practice card. Shall I block it now? I will not ask for your PIN.", "मुझे आपका अभ्यास कार्ड दिख रहा है। क्या अभी ब्लॉक कर दूँ? मैं PIN नहीं पूछूँगी।", "मला तुमचे सराव कार्ड दिसते आहे. आत्ता ब्लॉक करू का? मी PIN विचारणार नाही.")}</Says>
          <div className={`bank-card ${acc.blocked ? "is-blocked" : ""}`}>
            <span className="text-sm font-semibold">{t("Practice debit card", "अभ्यास डेबिट कार्ड", "सराव डेबिट कार्ड")}</span>
            <span className="text-xl tracking-widest">•••• •••• •••• {acc.card}</span>
            <span className="text-sm">{acc.blocked ? t("Blocked", "ब्लॉक है", "ब्लॉक आहे") : t("Working", "चालू है", "सुरू आहे")}</span>
          </div>
          {acc.blocked ? (
            <button className="btn btn-go mt-4 w-full" onClick={() => next(true)}>{t("Next", "आगे", "पुढे")}</button>
          ) : (
            <button className="btn btn-stop mt-4 w-full" onClick={() => { practice.set((p) => ({ ...p, blocked: true })); branch.beep("ok"); branch.speak(t("Your card is blocked. Nobody can use it now.", "आपका कार्ड ब्लॉक हो गया है। अब कोई इसका उपयोग नहीं कर सकता।", "तुमचे कार्ड ब्लॉक झाले आहे. आता कोणीही ते वापरू शकत नाही.")); }}>{t("Yes, block it", "हाँ, ब्लॉक करें", "हो, ब्लॉक करा")}</button>
          )}
        </>
      )}
      {at === 3 && <Decide key="c" q={STOLEN} branch={branch} onNext={next} />}
      {at === 4 && <Decide key="d" q={NEWPIN} branch={branch} onNext={next} />}
    </>
  );
}

// ---------------- Certificate ----------------
function drawCertificate(name: string, best: Scores, t: ReturnType<typeof useLang>["t"]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 1130;
  const g = c.getContext("2d")!;
  const face = FACE;
  const left = 590;
  const put = (s: string, y: number, size: number, weight: number, color: string, x = left, room = 920) => {
    g.fillStyle = color;
    let px = size;
    do g.font = `${weight} ${px}px ${face}`;
    while (g.measureText(s).width > room && (px -= 2) > 14);
    g.fillText(s, x, y);
  };
  const ink = "#12151c";
  const quiet = "#596070";
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 1600, 1130);
  // A cropped keyhole, the shape of the branch sign
  g.fillStyle = "#1558d6";
  g.fillRect(0, 0, 470, 1130);
  g.fillStyle = "#2f6ee6";
  g.beginPath();
  g.arc(300, 430, 380, 0, Math.PI * 2);
  g.save();
  g.clip();
  g.fillRect(0, 0, 470, 1130);
  g.restore();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(300, 410, 92, 0, Math.PI * 2);
  g.fill();
  g.fillRect(266, 410, 68, 720);
  put(t("Practice certificate", "अभ्यास प्रमाणपत्र", "सराव प्रमाणपत्र"), 170, 44, 600, "#1558d6");
  put(name, 330, 112, 600, ink);
  put(t("completed all three safety missions", "ने सुरक्षा के तीनों मिशन पूरे किए", "यांनी सुरक्षेची तिन्ही मिशन पूर्ण केली"), 410, 40, 400, quiet);
  MISSIONS.forEach((m, i) => {
    const y = 560 + i * 104;
    g.fillStyle = "#e2e5ec";
    g.fillRect(left, y - 66, 920, 2);
    put(t(...m.name), y, 38, 500, ink, left, 700);
    g.textAlign = "right";
    put(`${best[m.id] ?? 0} / 100`, y, 38, 600, ink, left + 920, 200);
    g.textAlign = "left";
  });
  put(new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }), 940, 34, 500, ink);
  put(t("From an unofficial demo. Not issued by, or connected with, State Bank of India.", "एक अनौपचारिक डेमो से। भारतीय स्टेट बैंक द्वारा जारी नहीं और उससे संबंधित नहीं।", "एका अनौपचारिक डेमोमधून. भारतीय स्टेट बँकेने जारी केलेले नाही आणि तिच्याशी संबंधित नाही."), 1010, 26, 400, quiet);
  return c;
}

function Certificate() {
  const { t, lang } = useLang();
  const acc = useSaved(practice);
  const best = useSaved(scores);
  const [name, setName] = useState(acc.name);
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const shown = name.trim() || "Practice User";
  useEffect(() => {
    let live = true;
    const draw = () => {
      if (!live) return;
      const c = drawCertificate(shown, best, t);
      c.className = "w-full rounded-[14px] shadow-[0_0_0_1px_var(--line)]";
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", t("Your practice certificate", "आपका अभ्यास प्रमाणपत्र", "तुमचे सराव प्रमाणपत्र"));
      canvas.current = c;
      holder.current?.replaceChildren(c);
    };
    draw();
    // The canvas does not wait for the page's typeface by itself.
    void loadFace(shown).then(draw);
    return () => {
      live = false;
    };
  }, [shown, best, lang]);
  return (
    <div className="mb-5">
      <div ref={holder} />
      <label className="mt-3 block text-sm font-semibold" htmlFor="cert-name">{t("Name on the certificate", "प्रमाणपत्र पर नाम", "प्रमाणपत्रावरील नाव")}</label>
      <div className="flex gap-2">
        <input id="cert-name" className="desk-field" value={name} maxLength={28} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <button
          className="btn btn-go mt-1 shrink-0"
          onClick={() =>
            canvas.current?.toBlob((b) => {
              if (!b) return;
              const a = document.createElement("a");
              a.href = URL.createObjectURL(b);
              a.download = "banking-practice-certificate.png";
              a.click();
              window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            })
          }
        >
          {t("Save", "सहेजें", "जतन करा")}
        </button>
      </div>
    </div>
  );
}

// ---------------- The hub ----------------
export function Hub({ branch }: { branch: Branch }) {
  const { t } = useLang();
  const acc = useSaved(practice);
  const best = useSaved(scores);
  const passed = MISSIONS.every((m) => (best[m.id] ?? 0) >= PASS);
  return (
    <>
      <div className="bank-card mb-5">
        <span className="text-sm">{acc.name || t("Practice account", "अभ्यास खाता", "सराव खाते")}</span>
        <span className="text-4xl font-semibold tabular-nums">{rupees(acc.balance)}</span>
        <span className="text-[13px] opacity-90">{t("Pretend money, kept only on this device", "नकली पैसा, केवल इसी डिवाइस पर", "खोटे पैसे, फक्त या उपकरणावर")}</span>
      </div>
      {passed && <Certificate />}
      <h3 className="desk-h3 !mt-0">{t("Safety missions", "सुरक्षा मिशन", "सुरक्षा मिशन")}</h3>
      <div className="-mx-2 space-y-0.5">
        {MISSIONS.map((m) => <Choice key={m.id} icon={m.icon} title={t(...m.name)} note={t(...m.note)} done={best[m.id] === undefined ? undefined : `${best[m.id]}/100`} onClick={() => branch.open(m.id)} />)}
      </div>
      <h3 className="desk-h3">{t("Bank for yourself", "खुद बैंकिंग करें", "स्वतः बँकिंग करा")}</h3>
      <div className="-mx-2 space-y-0.5">
        <Choice icon="whatsapp" title={t("WhatsApp banking", "व्हाट्सऐप बैंकिंग", "व्हॉट्सॲप बँकिंग")} note={t("Practise the chat, then see your real balance", "चैट का अभ्यास करें, फिर असली बैलेंस देखें", "चॅटचा सराव करा, मग खरी शिल्लक पाहा")} onClick={() => branch.open("whatsapp")} />
        <Choice icon="ticket" title={t("Visit a counter", "काउंटर पर जाएँ", "काउंटरवर जा")} note={t("Slip, token, teller and receipt", "पर्ची, टोकन, टेलर और रसीद", "स्लिप, टोकन, टेलर आणि पावती")} onClick={() => branch.open("teller")} />
        <Choice icon="id" title={acc.opened ? t("Your passbook", "आपकी पासबुक", "तुमचे पासबुक") : t("Open an account", "खाता खोलें", "खाते उघडा")} note={t("Practice form and sample passbook", "अभ्यास फ़ॉर्म और नमूना पासबुक", "सराव फॉर्म आणि नमुना पासबुक")} onClick={() => branch.open("account")} />
        <Choice icon="percent" title={t("Loan calculator", "लोन कैलकुलेटर", "कर्ज कॅल्क्युलेटर")} note={t("EMI, interest and what fits your pay", "EMI, ब्याज और वेतन के अनुसार राशि", "EMI, व्याज आणि पगारानुसार रक्कम")} onClick={() => branch.open("loan")} />
        <Choice icon="cash" title="ATM" note={t("Withdraw, balance, mini statement", "निकासी, बैलेंस, मिनी स्टेटमेंट", "पैसे काढणे, शिल्लक, मिनी स्टेटमेंट")} onClick={() => branch.open("atm")} />
        <Choice icon="deposit" title={t("Cash deposit machine", "कैश डिपॉज़िट मशीन", "कॅश डिपॉझिट मशीन")} note={t("Load notes and check the count", "नोट डालें और गिनती जाँचें", "नोटा घाला आणि मोजणी तपासा")} onClick={() => branch.open("cdm")} />
      </div>
      <button className="mt-5 text-sm font-semibold text-link underline underline-offset-4" onClick={() => { practice.reset(); scores.reset(); }}>{t("Start over: clear the account and scores", "फिर से शुरू करें: खाता और अंक मिटाएँ", "पुन्हा सुरुवात: खाते आणि गुण पुसा")}</button>
    </>
  );
}
