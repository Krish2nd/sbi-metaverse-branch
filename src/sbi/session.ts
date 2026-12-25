import type { Desk } from "../bank/eva";
import type { SkyTime } from "./horizon";

/**
 * Where the visitor was and what they were doing. Phones often drop a page that has been in
 * the background for a while, and the visit then goes on from here. After the app itself has
 * been closed, it opens on the start screen instead, which offers to continue.
 */
export interface Session {
  /** When it was written. */
  at: number;
  pos: [number, number, number];
  yaw: number;
  /** Body facing, kept separately from the camera yaw. Absent in older visits. */
  facing?: number;
  pitch: number;
  mode: "fp" | "tp" | "cinematic" | "orbit";
  /** Which chair, or -1. */
  seat: number;
  sky: SkyTime;
  rain: boolean;
  sound: boolean;
  serving: number;
  token: number | null;
  access: string[];
  /** Eva has been called to walk with them (otherwise she is at her desk). */
  met: boolean;
  company: boolean;
  tour: number;
  desk: Desk | null;
  chat: boolean;
}

const KEY = "sbi-visit";
const BOOTS = "sbi-boots";
/** Set in this tab, and gone with it. */
const HERE = "sbi-here";
const KEEP = 7 * 24 * 60 * 60_000;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && v >= lo && v <= hi;
const one = <T extends string>(v: unknown, of: readonly T[]): v is T => of.includes(v as T);
const DESKS: readonly Desk[] = ["hub", "teller", "loan", "account", "atm", "cdm", "kiosk", "withdraw", "call", "card", "whatsapp", "plan", "forex"];

/** Stored data can be old or damaged, so every field is checked before it is used. */
export function readSession(raw: string | null, now: number): Session | null {
  try {
    const s = JSON.parse(raw ?? "null") as Session | null;
    if (!s || !num(s.at, now - KEEP, now + 60_000)) return null;
    const [x, y, z] = s.pos;
    if (!num(x, -1500, 1500) || !num(y, -12, 9) || !num(z, -1500, 1500) || !num(s.yaw, -1e4, 1e4) || !num(s.pitch, -1.6, 1.6)) return null;
    if (!one(s.mode, ["fp", "tp", "cinematic", "orbit"]) || !one(s.sky, ["day", "sunset", "night"])) return null;
    if (!num(s.serving, 0, 9999) || !(s.token === null || num(s.token, 0, 9999)) || !num(s.seat, -1, 999) || !num(s.tour, -1, 99)) return null;
    return {
      at: s.at, pos: [x, y, z], yaw: s.yaw, facing: num(s.facing, -1e4, 1e4) ? s.facing : undefined, pitch: s.pitch, mode: s.mode, seat: Math.floor(s.seat), sky: s.sky,
      rain: s.rain === true, sound: s.sound === true, serving: Math.floor(s.serving), token: s.token === null ? null : Math.floor(s.token),
      access: Array.isArray(s.access) ? s.access.filter((a) => typeof a === "string").slice(0, 20) : [],
      met: s.met === true, company: s.company !== false, tour: Math.floor(s.tour),
      desk: one(s.desk, DESKS) ? s.desk : null, chat: s.chat === true,
    };
  } catch {
    return null;
  }
}

/**
 * A cookie without an end date lasts until the browser is closed. It covers browsers that
 * bring back a closed tab together with its own storage. It says only that a visit is open.
 */
const cookie = (on: boolean): void => {
  document.cookie = `${HERE}=1; path=${location.pathname}; SameSite=Lax${on ? "" : "; max-age=0"}`;
};
/** The app has been open, or in the background, ever since the visit was written. */
const stillOpen = (): boolean => sessionStorage.getItem(HERE) === "1" && (!navigator.cookieEnabled || document.cookie.includes(`${HERE}=1`));

/**
 * The visit to go back to. `now` is true when it should simply continue. A page that keeps
 * failing while it opens a visit shows the start screen instead of trying for ever.
 */
export function lastVisit(): { session: Session; now: boolean } | null {
  try {
    const t = Date.now();
    const session = readSession(localStorage.getItem(KEY), t);
    if (!session) return null;
    const boots = (JSON.parse(sessionStorage.getItem(BOOTS) ?? "[]") as number[]).filter((b) => t - b < 90_000);
    boots.push(t);
    sessionStorage.setItem(BOOTS, JSON.stringify(boots));
    return { session, now: stillOpen() && boots.length < 4 };
  } catch {
    return null;
  }
}

export function saveVisit(s: Session): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    sessionStorage.setItem(HERE, "1");
    cookie(true);
  } catch {
    /* storage blocked or full: the visit just cannot be continued later */
  }
}

/** Starting over: nothing to go back to. */
export function forgetVisit(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(HERE);
    cookie(false);
  } catch {
    /* nothing was kept */
  }
}

/** The page has run well for a while, so earlier failures no longer count. */
export function bootWentWell(): void {
  try {
    sessionStorage.removeItem(BOOTS);
  } catch {
    /* nothing to clear */
  }
}
