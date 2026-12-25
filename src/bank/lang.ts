import { useSyncExternalStore } from "react";

export type Lang = "en" | "hi" | "mr";
/** One line in English, Hindi and Marathi. */
export type Line = readonly [en: string, hi: string, mr: string];

export const LANGS: { id: Lang; label: string; speech: string }[] = [
  { id: "en", label: "English", speech: "en-IN" },
  { id: "hi", label: "हिन्दी", speech: "hi-IN" },
  { id: "mr", label: "मराठी", speech: "mr-IN" },
];
export const speechTag = (lang: Lang): string => LANGS.find((l) => l.id === lang)!.speech;
export const say = (lang: Lang, line: Line): string => line[lang === "en" ? 0 : lang === "hi" ? 1 : 2];

/** A small value that several parts of the page share, kept on the device between visits. */
export class Saved<T> {
  private readonly subs = new Set<() => void>();
  private value: T;
  constructor(private readonly key: string, private readonly initial: T, check: (v: unknown) => v is T) {
    this.value = initial;
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "null");
      if (check(raw)) this.value = raw;
    } catch {
      /* storage blocked or damaged: start fresh */
    }
  }
  get = (): T => this.value;
  set = (next: T | ((v: T) => T)): void => {
    this.value = typeof next === "function" ? (next as (v: T) => T)(this.value) : next;
    try {
      localStorage.setItem(this.key, JSON.stringify(this.value));
    } catch {
      /* the value still works until the page closes */
    }
    this.subs.forEach((f) => f());
  };
  reset = (): void => this.set(this.initial);
  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
}
export const useSaved = <T,>(s: Saved<T>): T => useSyncExternalStore(s.subscribe, s.get);

export const langStore = new Saved<Lang>("sbi-lang", "en", (v): v is Lang => v === "en" || v === "hi" || v === "mr");
/** The visitor's language and a translator for it. */
export function useLang(): { lang: Lang; t: (en: string, hi: string, mr: string) => string } {
  const lang = useSaved(langStore);
  return { lang, t: (en, hi, mr) => say(lang, [en, hi, mr]) };
}

export interface Access {
  large: boolean;
  captions: boolean;
  simple: boolean;
  /** Floating place-name tags. Branch tags only show inside the branch either way. */
  labels: boolean;
  /** The words floating above Riya while she speaks. */
  bubble: boolean;
}
export const accessStore = new Saved<Access>("sbi-access", { large: false, captions: false, simple: false, labels: true, bubble: true }, (v): v is Access => {
  const a = v as Access | null;
  return !!a && [a.large, a.captions, a.simple, a.labels, a.bubble].every((x) => typeof x === "boolean");
});

/** Marathi and Hindi share a script, so tell them apart by everyday Marathi words. */
export function detectLang(text: string, fallback: Lang): Lang {
  if (/[\u0900-\u097F]/.test(text)) {
    if (/ळ|ाचा|ाचे|ांच|ायच|आहे|आहेत|कसे|कसं|कसा|कशी|कुठे|मला|माझ|पाहिजे|करायच|उघडाय|काढाय|नाही|किती वाज|हरवल|साठी|आणि/.test(text)) return "mr";
    if (/है|हैं|कैसे|कहाँ|कहां|मुझे|मेरा|मेरी|चाहिए|करना|खोलना|निकाल|नहीं|कितना|और|का |की |के /.test(text)) return "hi";
    return fallback === "en" ? "hi" : fallback;
  }
  const s = ` ${text.toLowerCase()} `;
  if (/ (mala|kuthe|kasa|kase|kashi|pahije|aahe|ahe|maza|maze|majha|majhe|kadhayche|ughdayche|haravle) /.test(s)) return "mr";
  if (/ (kaise|kahan|kaha|mujhe|chahiye|mera|meri|khata|khaata|paisa|paise|nikalna|nikale|karna|kholna|kya|hai|kitna|batao|gum) /.test(s)) return "hi";
  // English words typed while Hindi or Marathi is chosen still get that language.
  return fallback;
}
