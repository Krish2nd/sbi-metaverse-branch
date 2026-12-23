import type { ReactNode } from "react";
import Icon from "../components/Icon";
import type { IconName } from "../sbi/icons";
import type { Desk } from "./riya";
import { LANGS, langStore, useLang } from "./lang";

/** What the banking activities need from the 3D branch. */
export interface Branch {
  serving: number;
  takeToken: () => number;
  callNow: () => void;
  /** Moves the visitor to a place, facing it. */
  visit: (hotspotId: string) => void;
  speak: (text: string) => void;
  beep: (kind: "key" | "ok" | "no" | "ring") => void;
  open: (desk: Desk) => void;
}

export function LangPicker() {
  const { lang } = useLang();
  return (
    <div className="flex shrink-0 gap-0.5 rounded-full bg-black/30 p-0.5" role="group" aria-label="Language">
      {LANGS.map((l) => (
        <button key={l.id} lang={l.id} aria-pressed={lang === l.id} aria-label={l.label} onClick={() => langStore.set(l.id)} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${lang === l.id ? "bg-white text-[#0a2a66]" : "text-slate-200 hover:bg-white/10"}`}>
          {l.id === "en" ? "EN" : l.id === "hi" ? "हि" : "म"}
        </button>
      ))}
    </div>
  );
}

export function DeskSheet({ title, icon, onClose, onBack, children }: { title: string; icon: IconName; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const { lang, t } = useLang();
  return (
    <section role="dialog" aria-label={title} lang={lang} className="desk">
      <header className="desk-head">
        {onBack ? (
          <button onClick={onBack} aria-label={t("Back to practice", "अभ्यास पर वापस", "सरावाकडे परत")} className="desk-round">
            <Icon name="back" />
          </button>
        ) : (
          <span className="desk-round !bg-amber-400/15 !text-amber-300">
            <Icon name={icon} />
          </span>
        )}
        <h2 className="min-w-0 flex-1 truncate text-base font-bold">{title}</h2>
        <LangPicker />
        <button onClick={onClose} aria-label={t("Close", "बंद करें", "बंद करा")} className="desk-round">
          <Icon name="close" />
        </button>
      </header>
      <div className="desk-body">{children}</div>
    </section>
  );
}

export function Steps({ at, names }: { at: number; names: string[] }) {
  return (
    <ol className="mb-4 flex gap-1.5" aria-label="Progress">
      {names.map((n, i) => (
        <li key={n} aria-current={i === at ? "step" : undefined} className="min-w-0 flex-1">
          <span className={`block h-1 rounded-full ${i <= at ? "bg-amber-400" : "bg-white/15"}`} />
          <span className={`mt-1 block truncate text-xs ${i === at ? "font-semibold text-white" : "text-slate-400"}`}>{n}</span>
        </li>
      ))}
    </ol>
  );
}

export function Choice({ icon, title, note, onClick, done }: { icon: IconName; title: string; note: string; onClick: () => void; done?: string }) {
  return (
    <button onClick={onClick} className="desk-choice">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-400/15 text-sky-200">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug text-white">{title}</span>
        <span className="block text-[13px] leading-snug text-slate-300">{note}</span>
      </span>
      {done ? <span className="shrink-0 rounded-full bg-emerald-400/20 px-2.5 py-1 text-xs font-bold text-emerald-200">{done}</span> : <Icon name="next" className="h-4 w-4 shrink-0 text-slate-400" />}
    </button>
  );
}

/** Someone at the bank speaking. */
export function Says({ who, children }: { who: string; children: ReactNode }) {
  return (
    <div className="mb-4 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3">
      <p className="text-xs font-semibold text-amber-200">{who}</p>
      <p className="mt-0.5 text-[15px] leading-relaxed text-white">{children}</p>
    </div>
  );
}

export function Notes({ list }: { list: [number, number][] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {list.map(([n, k]) => (
        <li key={n} className="flex items-center gap-2">
          <span className={`note note-${n}`}>₹{n}</span>
          <span className="text-sm font-semibold">× {k}</span>
        </li>
      ))}
    </ul>
  );
}
