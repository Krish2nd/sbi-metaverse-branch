import { useState, useSyncExternalStore, type FormEvent } from "react";
import { DeskSheet } from "../bank/ui";
import { useLang, useSaved } from "../bank/lang";
import { aiStore, device, tryKey, type Trouble } from "./brain";

const onPhone = (): boolean => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Where Riya's answers come from. */
export default function AiPanel({ onClose }: { onClose: () => void }) {
  const { t } = useLang();
  const ai = useSaved(aiStore);
  const local = useSyncExternalStore(device.subscribe, device.get);
  const [open, setOpen] = useState(ai.mode);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  const choose = (mode: typeof ai.mode) => {
    setOpen(mode);
    setTrouble(null);
    if (mode === "off" || (mode === "google" && ai.key)) aiStore.set((a) => ({ ...a, mode }));
    if (mode !== "device") device.stop();
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    if (!k || busy) return;
    setBusy(true);
    setTrouble(null);
    const bad = await tryKey(k);
    setBusy(false);
    if (bad) return setTrouble(bad);
    aiStore.set({ mode: "google", key: k });
    setKey("");
  };
  const load = () => {
    aiStore.set((a) => ({ ...a, mode: "device" }));
    void device.load();
  };
  const options: { id: typeof ai.mode; name: string; note: string }[] = [
    { id: "off", name: t("Prepared answers", "तैयार उत्तर", "तयार उत्तरे"), note: t("Works offline, in all three languages", "ऑफ़लाइन, तीनों भाषाओं में", "ऑफलाइन, तिन्ही भाषांत") },
    { id: "google", name: t("Google AI, with your own free key", "Google AI, अपनी मुफ़्त key से", "Google AI, तुमच्या मोफत key सह"), note: t("Best answers, any phone or computer", "सबसे अच्छे उत्तर, किसी भी फ़ोन या कंप्यूटर पर", "सर्वोत्तम उत्तरे, कोणत्याही फोन किंवा संगणकावर") },
    { id: "device", name: t("AI on this computer", "इसी कंप्यूटर पर AI", "याच संगणकावर AI"), note: t("Private, English only, 1.1 GB download", "निजी, केवल अंग्रेज़ी, 1.1 GB डाउनलोड", "खाजगी, फक्त इंग्रजी, 1.1 GB डाउनलोड") },
  ];

  return (
    <DeskSheet title={t("Riya's answers", "रिया के उत्तर", "रियाची उत्तरे")} icon="chat" onClose={onClose}>
      <p className="desk-lead">
        {t(
          "Riya can use a real AI model for open questions. Questions about fraud, a lost card, PINs and EMI always get the checked, prepared answer.",
          "खुले सवालों के लिए रिया असली AI का उपयोग कर सकती है। धोखाधड़ी, खोए कार्ड, PIN और EMI के सवालों पर हमेशा जाँचा हुआ तैयार उत्तर मिलता है।",
          "खुल्या प्रश्नांसाठी रिया खरे AI वापरू शकते. फसवणूक, हरवलेले कार्ड, PIN आणि EMI च्या प्रश्नांना नेहमी तपासलेले तयार उत्तर मिळते."
        )}
      </p>
      <div className="space-y-2" role="radiogroup" aria-label={t("Source of answers", "उत्तरों का स्रोत", "उत्तरांचा स्रोत")}>
        {options.map((o) => (
          <label key={o.id} className={`desk-pick ${open === o.id ? "is-on" : ""}`}>
            <input type="radio" name="ai" checked={open === o.id} onChange={() => choose(o.id)} />
            <span>
              <span className="block text-[15px] font-semibold">{o.name}</span>
              <span className="block text-[13px] text-slate-300">{o.note}</span>
            </span>
          </label>
        ))}
      </div>

      {open === "google" &&
        (ai.key ? (
          <div className="mt-5">
            <p role="status" className="text-[15px] text-emerald-200">{t("On. Your key is saved on this device.", "चालू है। आपकी key इसी डिवाइस पर सहेजी है।", "सुरू आहे. तुमची key याच डिव्हाइसवर जतन आहे.")}</p>
            <button className="btn mt-3 w-full" onClick={() => { aiStore.set({ mode: "off", key: "" }); setOpen("off"); }}>{t("Remove my key", "मेरी key हटाएँ", "माझी key काढा")}</button>
          </div>
        ) : (
          <form onSubmit={(e) => void save(e)} className="mt-5">
            <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed">
              <li>{t("Open", "खोलें:", "उघडा:")} <a className="font-semibold text-sky-300 underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a> {t("and sign in. No card is needed.", "और साइन इन करें। कार्ड की ज़रूरत नहीं।", "आणि साइन इन करा. कार्ड लागत नाही.")}</li>
              <li>{t("Create an API key and copy it.", "API key बनाएँ और कॉपी करें।", "API key तयार करा आणि कॉपी करा.")}</li>
              <li>{t("Paste it here.", "यहाँ पेस्ट करें।", "इथे पेस्ट करा.")}</li>
            </ol>
            <label className="block text-[15px] font-semibold">
              {t("Your key", "आपकी key", "तुमची key")}
              <input type="password" className="desk-field" value={key} autoComplete="off" spellCheck={false} onChange={(e) => { setKey(e.target.value); setTrouble(null); }} />
            </label>
            {trouble && (
              <p role="alert" className="mt-2 text-sm text-red-300">
                {trouble === "key"
                  ? t("Google did not accept this key. Copy it again and check that nothing is missing.", "Google ने यह key स्वीकार नहीं की। दोबारा पूरी कॉपी करें।", "Google ने ही key स्वीकारली नाही. पुन्हा पूर्ण कॉपी करा.")
                  : t("Google could not be reached. Check your internet connection and try again.", "Google से संपर्क नहीं हुआ। इंटरनेट जाँचकर फिर कोशिश करें।", "Google शी संपर्क झाला नाही. इंटरनेट तपासून पुन्हा प्रयत्न करा.")}
              </p>
            )}
            <button type="submit" className="btn btn-go mt-3 w-full" disabled={!key.trim() || busy}>{busy ? t("Checking…", "जाँच रहे हैं…", "तपासत आहे…") : t("Save and turn on", "सहेजें और चालू करें", "जतन करून सुरू करा")}</button>
          </form>
        ))}
      {open === "google" && (
        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          {t(
            "Your questions go straight from this browser to Google, which may use free-tier questions to improve its products. Long numbers are removed first. Use this only on your own device, and never type real account details.",
            "आपके सवाल इस ब्राउज़र से सीधे Google को जाते हैं, और Google मुफ़्त सेवा के सवालों से अपने उत्पाद सुधार सकता है। लंबे नंबर पहले हटा दिए जाते हैं। इसे केवल अपने डिवाइस पर चलाएँ और असली खाते की जानकारी न लिखें।",
            "तुमचे प्रश्न या ब्राउझरमधून थेट Google कडे जातात, आणि Google मोफत सेवेतील प्रश्न आपली उत्पादने सुधारण्यासाठी वापरू शकते. लांब क्रमांक आधी काढले जातात. हे फक्त स्वतःच्या डिव्हाइसवर वापरा आणि खऱ्या खात्याची माहिती लिहू नका."
          )}
        </p>
      )}

      {open === "device" && (
        <div className="mt-5 text-[15px] leading-relaxed">
          {onPhone() ? (
            <p>{t("This needs a computer. The models that fit on a phone gave wrong banking answers in our tests, so phones use Google AI or the prepared answers.", "इसके लिए कंप्यूटर चाहिए। फ़ोन में समाने वाले मॉडल ने जाँच में गलत उत्तर दिए, इसलिए फ़ोन पर Google AI या तैयार उत्तर चुनें।", "यासाठी संगणक लागतो. फोनमध्ये मावणाऱ्या मॉडेलने चाचणीत चुकीची उत्तरे दिली, म्हणून फोनवर Google AI किंवा तयार उत्तरे निवडा.")}</p>
          ) : local.status === "unsupported" ? (
            <p role="alert">{t("This browser cannot run AI models. Use a recent Chrome or Edge on a computer with a graphics card.", "यह ब्राउज़र AI मॉडल नहीं चला सकता। ग्राफ़िक्स कार्ड वाले कंप्यूटर पर नया Chrome या Edge इस्तेमाल करें।", "हा ब्राउझर AI मॉडेल चालवू शकत नाही. ग्राफिक्स कार्ड असलेल्या संगणकावर नवीन Chrome किंवा Edge वापरा.")}</p>
          ) : local.status === "ready" ? (
            <>
              <p role="status" className="text-emerald-200">{t("Ready. English questions are answered on this computer.", "तैयार। अंग्रेज़ी सवालों के उत्तर इसी कंप्यूटर पर बनते हैं।", "तयार. इंग्रजी प्रश्नांची उत्तरे याच संगणकावर तयार होतात.")}</p>
              <button className="btn mt-3 w-full" onClick={() => choose("off")}>{t("Turn off", "बंद करें", "बंद करा")}</button>
            </>
          ) : local.status === "loading" || local.status === "checking" ? (
            <>
              <p role="status">{t("Getting the model ready:", "मॉडल तैयार हो रहा है:", "मॉडेल तयार होत आहे:")} {Math.round(local.progress * 100)}%</p>
              <progress className="mt-2 h-2 w-full accent-amber-400" value={local.progress} max={1} />
              <button className="btn mt-3 w-full" onClick={() => choose("off")}>{t("Cancel", "रद्द करें", "रद्द करा")}</button>
            </>
          ) : (
            <>
              {local.status === "failed" && <p role="alert" className="mb-3 text-red-300">{t("The model could not start. The download may have been interrupted, or this computer has too little graphics memory (about 2.5 GB is needed).", "मॉडल शुरू नहीं हुआ। डाउनलोड रुक गया होगा, या ग्राफ़िक्स मेमोरी कम है (लगभग 2.5 GB चाहिए)।", "मॉडेल सुरू झाले नाही. डाउनलोड थांबले असेल किंवा ग्राफिक्स मेमरी कमी आहे (सुमारे 2.5 GB लागते).")}</p>}
              <p>{t("Your questions never leave this computer. A small model can still be wrong, so check anything important with the bank.", "आपके सवाल इस कंप्यूटर से बाहर नहीं जाते। छोटा मॉडल गलत भी हो सकता है, इसलिए ज़रूरी बात बैंक से जाँचें।", "तुमचे प्रश्न या संगणकाबाहेर जात नाहीत. लहान मॉडेल चुकू शकते, म्हणून महत्त्वाची गोष्ट बँकेकडून तपासा.")}</p>
              <button className="btn btn-go mt-3 w-full" onClick={load}>
                {ai.mode === "device" && local.status !== "failed"
                  ? t("Start the saved model", "सहेजा हुआ मॉडल चालू करें", "जतन केलेले मॉडेल सुरू करा")
                  : t("Download 1.1 GB and turn on", "1.1 GB डाउनलोड करें और चालू करें", "1.1 GB डाउनलोड करून सुरू करा")}
              </button>
            </>
          )}
        </div>
      )}
    </DeskSheet>
  );
}
