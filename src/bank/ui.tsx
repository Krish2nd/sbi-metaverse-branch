import type { Voice } from "../sbi/voices";
import type { ReactNode } from "react";
import Icon from "../components/Icon";
import { stampPanelClosed } from "../components/MobileHud";
import type { IconName } from "../sbi/icons";
import type { Desk } from "./eva";
import { LANGS, langStore, useLang } from "./lang";

/** What the banking activities need from the 3D branch. */
export interface Branch {
  serving: number;
  takeToken: () => number;
  callNow: () => void;
  /** Moves the visitor to a place, facing it. */
  visit: (hotspotId: string) => void;
  speak: (text: string, voice?: Voice) => void;
  beep: (kind: "key" | "ok" | "no" | "ring") => void;
  open: (desk: Desk) => void;
}

export function LangPicker() {
  const { lang } = useLang();
  return (
    <div className="hud-seg flex shrink-0 !gap-0.5 !rounded-[11px] !p-[3px]" role="group" aria-label="Language">
      {LANGS.map((l) => (
        <button key={l.id} lang={l.id} aria-pressed={lang === l.id} aria-label={l.label} onClick={() => langStore.set(l.id)} className={`hud-seg-btn min-w-8 !rounded-[8px] !px-2 !py-1 !text-sm ${lang === l.id ? "is-on" : ""}`}>
          {l.id === "en" ? "EN" : l.id === "hi" ? "हि" : "म"}
        </button>
      ))}
    </div>
  );
}

export function DeskSheet({ title, icon, onClose, onBack, low, children }: { title: string; icon: IconName; onClose: () => void; onBack?: () => void; /** Leaves more of the scene free on a phone. */ low?: boolean; children: ReactNode }) {
  const { lang, t } = useLang();
  return (
    <section role="dialog" aria-label={title} lang={lang} className={`desk ${low ? "is-low" : ""}`}>
      <header className="desk-head">
        {onBack ? (
          <button onClick={onBack} aria-label={t("Back to practice", "अभ्यास पर वापस", "सरावाकडे परत")} className="icon-btn -ml-2">
            <Icon name="back" />
          </button>
        ) : (
          <Icon name={icon} solid className="h-6 w-6 shrink-0 text-link" />
        )}
        <h2 className="min-w-0 flex-1 text-balance text-[19px] font-semibold leading-[1.15]">{title}</h2>
        <LangPicker />
        <button
          onPointerDown={(e) => {
            e.preventDefault();
            stampPanelClosed();
            onClose();
          }}
          onClick={onClose}
          aria-label={t("Close", "बंद करें", "बंद करा")}
          className="icon-btn"
        >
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
          <span className={`block h-1 rounded-full ${i <= at ? "bg-accent" : "bg-fill-2"}`} />
          <span className={`mt-1 block truncate text-[13px] ${i === at ? "font-semibold text-ink" : "text-ink-2"}`}>{n}</span>
        </li>
      ))}
    </ol>
  );
}

export function Choice({ icon, title, note, onClick, done }: { icon: IconName; title: string; note: string; onClick: () => void; done?: string }) {
  return (
    <button onClick={onClick} className="desk-choice">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-soft text-link">
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium leading-snug">{title}</span>
        <span className="block text-sm leading-snug text-ink-2">{note}</span>
      </span>
      {done ? <span className="shrink-0 rounded-full bg-good-soft px-2.5 py-1 text-[13px] font-semibold text-good">{done}</span> : <Icon name="next" className="h-4 w-4 shrink-0 text-ink-2" />}
    </button>
  );
}

/** Someone at the bank speaking. */
export function Says({ who, children }: { who: string; children: ReactNode }) {
  return (
    <div className="mb-4 rounded-2xl rounded-tl-md bg-fill px-4 py-3">
      <p className="text-[13px] font-semibold text-ink-2">{who}</p>
      <p className="mt-0.5 text-base leading-relaxed">{children}</p>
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
