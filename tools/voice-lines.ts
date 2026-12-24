/** Lists every fixed line that is spoken in the branch, with the voice that says it. Used by tools/voices.py. */
import { readFileSync } from "fs";
import { STAFF, type Job } from "../src/bank/staff";
import { INTENTS } from "../src/bank/riya";
import { LINES, REPLY, WAIT } from "../src/sbi/greetings";
import { CALL } from "../src/bank/missions";
import { ARRIVED, VOICE_OF, clipKey, type Voice } from "../src/sbi/voices";

const LANGS = ["en", "hi", "mr"] as const;
const out = new Map<string, { key: string; voice: Voice; lang: string; text: string }>();
const add = (voice: Voice, lang: string, text: string): void => {
  const key = clipKey(voice, lang, text);
  if (text.trim()) out.set(key, { key, voice, lang, text });
};
const line = (voice: Voice, l: readonly string[]): void => LANGS.forEach((lang, i) => add(voice, lang, l[i] ?? ""));

for (const [job, o] of Object.entries(STAFF)) {
  const v = VOICE_OF[job as Job];
  line(v, o.hello);
  for (const a of o.answers) line(v, a.say);
}
for (const i of INTENTS) {
  if (i.english || i.fixed) line("riya", i.say);
  else { add("riya", "hi", i.say[1]); add("riya", "mr", i.say[2]); }
}
for (const w of Object.values(WAIT)) line("riya", w!);
for (const r of Object.values(REPLY)) line("riya", r);
for (const c of CALL) line("caller", c.line);
for (const l of LINES.guard) line("guard", l);
for (const [role, ls] of Object.entries(LINES)) if (role !== "guard") ls.forEach((l, i) => line(i % 2 ? "man" : "woman", l));

// Texts that live inside the code of the world, the guide and the desks
const src = (f: string) => readFileSync(`src/${f}`, "utf8");
const strings = (s: string) => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string);
const world = src("sbi/world.ts");
for (const m of world.matchAll(/^ {2}ts\("[^\n]*/gm)) add("riya", "en", strings(m[0])[2]);
add("riya", "en", ARRIVED);
add("riya", "en", "Let us start. Walk with me, we will see both floors.");
const guide = src("sbi/guide.ts");
for (const m of guide.matchAll(/\btext = (?:contextLead \+ )?("(?:[^"\\]|\\.)*")/g)) add("riya", "en", JSON.parse(m[1]));
for (const m of guide.matchAll(/this\.say\(\s*("(?:[^"\\]|\\.)*")/g)) add("riya", "en", JSON.parse(m[1]));
for (const f of ["bank/desks.tsx", "bank/missions.tsx"])
  for (const m of src(f).matchAll(/speak\((?:out \? )?t\((.*?)\)(?: : t\((.*?)\))?\)/g))
    for (const part of [m[1], m[2]]) if (part && !part.includes("`")) line("teller", strings(part));
const app = src("App.tsx");
for (const l of strings(app.match(/const announcements = \[([\s\S]*?)\n {6}\];/)![1])) add("speaker", "en", l);
for (let n = 1; n <= 99; n++) add("speaker", "en", `Token number ${n}, please proceed to the counter.`);
line("woman", ["Hi!", "नमस्ते!", "नमस्कार!"]);
line("man", ["Hi!", "नमस्ते!", "नमस्कार!"]);
process.stdout.write(JSON.stringify([...out.values()], null, 1));
