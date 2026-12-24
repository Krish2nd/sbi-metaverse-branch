import type { Job } from "../bank/staff";

/** Everyone who speaks with a recorded voice. */
export type Voice = "riya" | "speaker" | "caller" | "guard" | "teller" | "woman" | "man" | "anita" | "meera" | "kiran" | "raj" | "dev" | "sunil";

/** Colleagues in different places share a voice; people who sit side by side do not. */
export const VOICE_OF: Record<Job, Voice> = {
  reception: "meera",
  teller1: "anita", teller2: "raj", teller3: "kiran", teller4: "dev", teller5: "meera",
  acc_open: "sunil", loan: "raj", cservice: "anita", insur: "kiran", yono: "dev",
  rm1: "raj", rm2: "anita", rm3: "sunil", mgr: "kiran", credit: "dev", cash: "meera", ops: "anita",
  premium: "meera", forex: "sunil", trainer: "raj",
};

/** Short name of a recording: the same voice, language and words always give the same one. */
export function clipKey(voice: Voice, lang: string, text: string): string {
  let a = 0x811c9dc5, b = 0x9dc5811c;
  const s = `${voice}|${lang}|${text.replace(/\s+/g, " ").trim()}`;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b);
  }
  return (a >>> 0).toString(36).padStart(7, "0") + (b >>> 0).toString(36).padStart(7, "0");
}

/** What Riya says when she has brought someone to a place. */
export const ARRIVED = "Here we are. Look around, or tap it to use it.";
