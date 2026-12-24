import { useState, useSyncExternalStore, type FormEvent } from "react";
import { DeskSheet } from "../bank/ui";
import { Saved, useLang, useSaved } from "../bank/lang";
import Icon from "../components/Icon";
import { cleanText, inviteLink, LOOKS, MAX_FRIENDS, newCode, prettyCode, readCode, type Hello } from "./protocol";
import type { SharedVisit } from "./visit";

export const meStore = new Saved<Hello>("sbi-visit-me", { name: "", look: 0 }, (v): v is Hello => {
  const h = v as Hello | null;
  return !!h && typeof h.name === "string" && Number.isInteger(h.look) && h.look >= 0 && h.look < LOOKS;
});

/** Walk around the branch with friends. */
export default function VisitPanel({ visit, invited, onClose, onGoTo }: { visit: SharedVisit; invited: string | null; onClose: () => void; onGoTo: (id: string) => void }) {
  const { t } = useLang();
  const state = useSyncExternalStore(visit.subscribe, visit.get);
  const me = useSaved(meStore);
  const [code, setCode] = useState(invited ? prettyCode(invited) : "");
  const [bad, setBad] = useState(false);
  const [copied, setCopied] = useState(false);
  const title = t("Visit together", "साथ में घूमें", "एकत्र फिरा");
  const looks = [t("Woman 1", "महिला 1", "स्त्री 1"), t("Woman 2", "महिला 2", "स्त्री 2"), t("Man 1", "पुरुष 1", "पुरुष 1"), t("Man 2", "पुरुष 2", "पुरुष 2")];
  const ready = me.name.trim().length > 0;

  const aboutMe = (
    <>
      <label className="block text-[15px] font-semibold">
        {t("Your name for friends", "दोस्तों को दिखने वाला नाम", "मित्रांना दिसणारे नाव")}
        <input className="desk-field" value={me.name} maxLength={20} autoComplete="nickname" onChange={(e) => meStore.set((m) => ({ ...m, name: e.target.value }))} onBlur={() => state.code && visit.rename(me)} />
      </label>
      <fieldset className="mt-4">
        <legend className="mb-2 text-[15px] font-semibold">{t("How friends see you", "आप कैसे दिखेंगे", "तुम्ही कसे दिसाल")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {looks.map((l, i) => (
            <label key={l} className={`desk-pick ${me.look === i ? "is-on" : ""}`}>
              <input
                type="radio"
                name="look"
                checked={me.look === i}
                onChange={() => {
                  meStore.set((m) => ({ ...m, look: i }));
                  if (state.code) visit.rename({ ...me, look: i });
                }}
              />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );

  if (!state.code) {
    const start = (c: string) => void visit.join(c, { ...me, name: cleanText(me.name, 20) });
    const join = (e: FormEvent) => {
      e.preventDefault();
      const c = readCode(code);
      setBad(!c);
      if (c) start(c);
    };
    return (
      <DeskSheet title={title} icon="users" onClose={onClose}>
        <p className="desk-lead">
          {invited
            ? t("A friend invited you. Enter your name and join.", "एक दोस्त ने आपको बुलाया है। नाम लिखकर शामिल हों।", "एका मित्राने तुम्हाला बोलावले आहे. नाव लिहून सामील व्हा.")
            : t(`Walk around the branch with up to ${MAX_FRIENDS} friends. You see each other move, and you can chat and wave.`, `${MAX_FRIENDS} दोस्तों तक के साथ शाखा में घूमें। आप एक-दूसरे को चलते देखेंगे और बातचीत कर सकेंगे।`, `${MAX_FRIENDS} मित्रांपर्यंत एकत्र शाखेत फिरा. तुम्ही एकमेकांना चालताना पाहाल आणि गप्पा मारू शकाल.`)}
        </p>
        {aboutMe}
        {!invited && (
          <button className="btn btn-go mt-5 w-full" disabled={!ready} onClick={() => start(newCode())}>
            {t("Start a visit", "घूमना शुरू करें", "भेट सुरू करा")}
          </button>
        )}
        <form onSubmit={join} className="mt-5">
          <label className="block text-[15px] font-semibold">
            {t("Visit code or invite link", "कोड या आमंत्रण लिंक", "कोड किंवा आमंत्रण लिंक")}
            <input className="desk-field" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={bad} onChange={(e) => { setCode(e.target.value); setBad(false); }} />
          </label>
          {bad && <p role="alert" className="mt-2 text-sm text-red-300">{t("That code has 8 letters or numbers, such as ABCD-2345.", "कोड में 8 अक्षर या अंक होते हैं, जैसे ABCD-2345।", "कोडमध्ये 8 अक्षरे किंवा अंक असतात, जसे ABCD-2345.")}</p>}
          <button type="submit" className={`btn mt-3 w-full ${invited ? "btn-go" : ""}`} disabled={!ready || !code.trim()}>{t("Join", "शामिल हों", "सामील व्हा")}</button>
        </form>
        {!ready && <p className="mt-3 text-sm text-slate-300">{t("Enter a name first.", "पहले नाम लिखें।", "आधी नाव लिहा.")}</p>}
        <p className="mt-5 text-sm leading-relaxed text-slate-300">
          {t(
            "Your browsers connect directly, so people in the visit can learn your internet (IP) address. Share the link only with people you know. Nothing is recorded.",
            "आपके ब्राउज़र सीधे जुड़ते हैं, इसलिए साथ आए लोग आपका इंटरनेट (IP) पता जान सकते हैं। लिंक केवल जान-पहचान वालों को दें। कुछ भी रिकॉर्ड नहीं होता।",
            "तुमचे ब्राउझर थेट जोडले जातात, त्यामुळे सोबतचे लोक तुमचा इंटरनेट (IP) पत्ता पाहू शकतात. लिंक फक्त ओळखीच्या लोकांना द्या. काहीही रेकॉर्ड होत नाही."
          )}
        </p>
      </DeskSheet>
    );
  }

  const link = inviteLink(state.code, location.href);
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "SBI Metaverse Branch", text: t("Walk around the branch with me", "मेरे साथ शाखा में घूमो", "माझ्यासोबत शाखेत फिर"), url: link });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the link is shown below and can be selected by hand */
    }
  };
  const talk = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget.elements.namedItem("say") as HTMLInputElement;
    if (visit.talk(el.value)) el.value = "";
  };
  const alone = state.friends.length === 0;
  const note =
    state.status === "offline"
      ? t("Could not reach the meeting service. Check your internet connection. It keeps trying.", "जुड़ नहीं पाए। अपना इंटरनेट जाँचें। कोशिश जारी है।", "जोडता आले नाही. तुमचे इंटरनेट तपासा. प्रयत्न सुरू आहे.")
      : state.status === "connecting"
        ? t("Connecting…", "जुड़ रहे हैं…", "जोडत आहे…")
        : alone
          ? t("Ready. Send the link to a friend and keep this page open.", "तैयार। दोस्त को लिंक भेजें और यह पेज खुला रखें।", "तयार. मित्राला लिंक पाठवा आणि हे पान उघडे ठेवा.")
          : "";

  return (
    <DeskSheet title={title} icon="users" onClose={onClose}>
      <div className="rounded-2xl bg-black/25 p-4 text-center">
        <div className="text-sm text-slate-300">{t("Visit code", "कोड", "कोड")}</div>
        <div className="my-1 text-3xl font-bold tracking-widest" data-visit-code={state.code}>{prettyCode(state.code)}</div>
        <button className="btn btn-go mt-2 w-full" onClick={() => void share()}>{copied ? t("Link copied", "लिंक कॉपी हो गया", "लिंक कॉपी झाली") : t("Share invite link", "आमंत्रण लिंक भेजें", "आमंत्रण लिंक पाठवा")}</button>
        <div className="mt-2 select-all break-all text-xs text-slate-300">{link}</div>
      </div>
      {note && <p role="status" className="mt-3 text-[15px] text-sky-100">{note}</p>}
      {alone && state.status === "ready" && (
        <p className="mt-2 text-sm text-slate-300">{t("If a friend cannot connect, one of you may be on an office or mobile network that blocks direct connections. Try Wi-Fi at home.", "अगर दोस्त जुड़ न पाए, तो हो सकता है किसी का ऑफ़िस या मोबाइल नेटवर्क सीधा कनेक्शन रोक रहा हो। घर का Wi-Fi आज़माएँ।", "मित्र जोडला जात नसेल, तर एखाद्याचे ऑफिस किंवा मोबाइल नेटवर्क थेट जोडणी अडवत असेल. घरचे Wi-Fi वापरून पाहा.")}</p>
      )}

      {!alone && (
        <>
          <h3 className="desk-h3">{t("In the branch with you", "आपके साथ शाखा में", "तुमच्यासोबत शाखेत")}</h3>
          <ul className="space-y-2">
            {state.friends.map((f) => (
              <li key={f.id} className="desk-choice" data-friend={f.name}>
                <Icon name="user" className="h-6 w-6 shrink-0 text-amber-300" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{f.name || "…"}</span>
                <button className="btn !min-h-11" onClick={() => onGoTo(f.id)}>{t("Go to them", "उनके पास जाएँ", "त्यांच्याकडे जा")}</button>
              </li>
            ))}
          </ul>
          <h3 className="desk-h3">{t("Chat", "बातचीत", "गप्पा")}</h3>
          <ol className="max-h-52 space-y-1.5 overflow-y-auto" aria-live="polite" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>
            {state.lines.map((l) => (
              <li key={l.id} className={`w-fit max-w-[88%] break-words rounded-2xl px-3 py-2 text-[15px] leading-snug ${l.mine ? "ml-auto bg-[#1659c7]" : "bg-white/10"}`}>
                {!l.mine && <b className="block text-xs text-amber-200">{l.name}</b>}
                {l.text}
              </li>
            ))}
          </ol>
          <form onSubmit={talk} className="mt-2 flex gap-2">
            <input name="say" maxLength={160} autoComplete="off" aria-label={t("Message", "संदेश", "संदेश")} placeholder={t("Say something…", "कुछ लिखें…", "काहीतरी लिहा…")} className="desk-field !mt-0 flex-1" />
            <button type="submit" className="btn btn-go" aria-label={t("Send", "भेजें", "पाठवा")}><Icon name="send" /></button>
          </form>
          <button className="btn mt-3 w-full" onClick={() => visit.wave()}>👋 {t("Wave", "हाथ हिलाएँ", "हात हलवा")}</button>
        </>
      )}
      <details className="mt-6">
        <summary className="cursor-pointer py-2 text-[15px] font-semibold">{t("Change my name or look", "नाम या रूप बदलें", "नाव किंवा रूप बदला")}</summary>
        <div className="mt-3">{aboutMe}</div>
      </details>
      <button className="btn mt-4 w-full" onClick={() => visit.leave()}>{t("Leave the visit", "बाहर निकलें", "बाहेर पडा")}</button>
    </DeskSheet>
  );
}
