import { useLang, useSaved } from "../bank/lang";
import { DeskSheet } from "../bank/ui";
import { BOTTOMS, CAST, TOPS, type Look, type Shade } from "../sbi/look";
import { meStore } from "../sbi/me";
import Icon from "./Icon";

/** A portrait from the strip with all the people. */
export function Face({ who, className = "" }: { who: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 bg-no-repeat ${className}`}
      style={{ backgroundImage: "url(./models/people/faces.webp)", backgroundSize: `${CAST.length * 100}% 100%`, backgroundPosition: `${(who / (CAST.length - 1)) * 100}% 0` }}
    />
  );
}

function Colours({ title, own, list, value, onPick, name }: { title: string; own: string; list: readonly Shade[]; value: number; onPick: (n: number) => void; name: string }) {
  const { t } = useLang();
  return (
    <fieldset className="mt-5">
      <legend className="mb-2 text-[15px] font-semibold">
        {title} <span className="font-normal text-ink-2">{value ? t(...list[value - 1].name) : own}</span>
      </legend>
      <div className="flex flex-wrap gap-1">
        {[null, ...list].map((s, i) => (
          <label key={i} title={s ? t(...s.name) : own} className="swatch">
            <input type="radio" name={name} checked={value === i} onChange={() => onPick(i)} aria-label={s ? t(...s.name) : own} />
            {s ? <span style={{ background: s.hex }} /> : <span className="is-own"><Icon name="shirt" className="h-5 w-5" /></span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Choose the person, the clothes and the name. The avatar in the branch changes at once. */
export default function AvatarPanel({ onClose }: { onClose: () => void }) {
  const { t } = useLang();
  const me = useSaved(meStore);
  const look = me.look;
  const set = (part: Partial<Look>) => meStore.set((m) => ({ ...m, look: { ...m.look, ...part } }));
  const own = t("Own colour", "अपना रंग", "मूळ रंग");
  const any = (n: number) => Math.floor(Math.random() * n);
  /** Ready-made people: a person with clothes to match. Cast order is in look.ts. */
  const presets: { name: [string, string, string]; who: number; top: number; bottom: number }[] = [
    { name: ["The Banker", "बैंकर", "बँकर"], who: 7, top: 4, bottom: 1 },
    { name: ["The Executive", "कार्यकारी", "कार्यकारी"], who: 4, top: 1, bottom: 1 },
    { name: ["The Doctor", "डॉक्टर", "डॉक्टर"], who: 5, top: 1, bottom: 3 },
    { name: ["The Guard", "सुरक्षा गार्ड", "सुरक्षा रक्षक"], who: 13, top: 0, bottom: 0 },
    { name: ["The Student", "छात्र", "विद्यार्थी"], who: 2, top: 7, bottom: 4 },
    { name: ["The Successor", "उत्तराधिकारी", "उत्तराधिकारी"], who: 3, top: 6, bottom: 2 },
  ];
  let women = 0;
  let men = 0;
  return (
    <DeskSheet title={t("Your avatar", "आपका अवतार", "तुमचा अवतार")} icon="shirt" onClose={onClose} low>
      <label className="block text-[15px] font-semibold">
        {t("Your name", "आपका नाम", "तुमचे नाव")}
        <input name="myname" className="desk-field" value={me.name} maxLength={20} autoComplete="nickname" onChange={(e) => meStore.set((m) => ({ ...m, name: e.target.value }))} />
      </label>
      <fieldset className="mt-5">
        <legend className="mb-2 text-[15px] font-semibold">{t("Person", "व्यक्ति", "व्यक्ती")}</legend>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {CAST.map((c, i) => (
            <label key={c.file} className={`face-pick ${look.who === i ? "is-on" : ""}`}>
              <input type="radio" name="look" checked={look.who === i} onChange={() => set({ who: i })} aria-label={c.female ? `${t("Woman", "महिला", "स्त्री")} ${++women}` : `${t("Man", "पुरुष", "पुरुष")} ${++men}`} />
              <Face who={i} className="aspect-[9/11] w-full" />
            </label>
          ))}
          <button className="face-pick flex-col gap-1 text-[13px] font-medium text-link" onClick={() => set({ who: (look.who + 1 + any(CAST.length - 1)) % CAST.length, top: any(TOPS.length + 1), bottom: any(BOTTOMS.length + 1) })}>
            <Icon name="shuffle" className="h-6 w-6" />
            {t("Surprise", "कोई भी", "कोणताही")}
          </button>
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="mb-2 text-[15px] font-semibold">{t("Characters", "पात्र", "पात्रे")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((pr) => (
            <button
              key={pr.name[0]}
              onClick={() => set({ who: pr.who, top: pr.top, bottom: pr.bottom })}
              className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition active:bg-fill-2 ${look.who === pr.who && look.top === pr.top && look.bottom === pr.bottom ? "bg-accent text-on-accent" : "bg-fill text-ink"}`}
            >
              {t(pr.name[0], pr.name[1], pr.name[2])}
            </button>
          ))}
        </div>
      </fieldset>
      <Colours title={t("Top:", "ऊपर के कपड़े:", "वरचे कपडे:")} own={own} list={TOPS} value={look.top} onPick={(top) => set({ top })} name="top" />
      <Colours title={t("Trousers or skirt:", "नीचे के कपड़े:", "खालचे कपडे:")} own={own} list={BOTTOMS} value={look.bottom} onPick={(bottom) => set({ bottom })} name="bottom" />
      <button className="btn btn-go mt-6 w-full" onClick={onClose}>{t("Done", "हो गया", "झाले")}</button>
      <p className="mt-3 text-sm leading-relaxed text-ink-2">
        {t("Drag the scene to turn around. Your choice is kept on this device. Friends in a shared visit see it too.", "घूमकर देखने के लिए दृश्य को खींचें। आपकी पसंद इसी डिवाइस पर रहती है। साथ घूमने वाले दोस्त भी इसे देखते हैं।", "फिरून पाहण्यासाठी दृश्य ओढा. तुमची निवड याच डिव्हाइसवर राहते. सोबत फिरणाऱ्या मित्रांनाही ती दिसते.")}
      </p>
    </DeskSheet>
  );
}
