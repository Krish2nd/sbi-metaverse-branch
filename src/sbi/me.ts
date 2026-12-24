import { Saved } from "../bank/lang";
import { FIRST_LOOK, readLook, type Look } from "./look";

/** The visitor: the name friends see, and how they look. Kept on this device. */
export interface Me {
  name: string;
  look: Look;
}

/** What an earlier version of the page kept: one of four looks. */
function earlier(): Me {
  try {
    const o = JSON.parse(localStorage.getItem("sbi-visit-me") ?? "null") as { name?: unknown; look?: unknown } | null;
    if (o && typeof o.name === "string" && o.name) return { name: o.name.slice(0, 20), look: readLook({}, o.look) };
  } catch {
    /* storage blocked or damaged: start fresh */
  }
  return { name: "", look: FIRST_LOOK };
}

export const meStore = new Saved<Me>("sbi-me", earlier(), (v): v is Me => {
  const m = v as Me | null;
  if (!m || typeof m.name !== "string" || typeof m.look !== "object" || !m.look) return false;
  const l = readLook({ ...m.look }, m.look.who);
  return l.who === m.look.who && l.top === m.look.top && l.bottom === m.look.bottom;
});
