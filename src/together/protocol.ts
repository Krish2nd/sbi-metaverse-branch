/** What visitors in a shared visit send each other. Everything received is checked here first. */

export const MAX_FRIENDS = 5;
export const LOOKS = 4;

/** Letters that are hard to mix up when a code is read out. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 4));
  let code = "";
  // Values past the last full round of the alphabet are skipped, so every letter is equally likely.
  for (const b of bytes) if (code.length < CODE_LENGTH && b < 248) code += ALPHABET[b % ALPHABET.length];
  return code.length === CODE_LENGTH ? code : newCode();
}

/** Accepts a code or a whole invite link. */
export function readCode(text: string): string | null {
  const link = /[#&?]visit=([a-z0-9-]+)/i.exec(text);
  const code = (link ? link[1] : text).toUpperCase().replace(/[\s-]/g, "");
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}
export const prettyCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;
export const inviteLink = (code: string, page: string): string => `${page.split(/[#?]/)[0]}#visit=${code}`;

/** One line of plain text: no control or direction characters, limited length. */
export const cleanText = (v: unknown, max: number): string =>
  typeof v === "string"
    ? [...v.slice(0, max * 4).replace(/[\p{Cc}\p{Cs}\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("")
    : "";

export interface Hello {
  name: string;
  look: number;
}
export function readHello(v: unknown): Hello {
  const o = (typeof v === "object" && v ? v : {}) as Record<string, unknown>;
  const look = Number.isInteger(o.look) ? Math.abs(o.look as number) % LOOKS : 0;
  return { name: cleanText(o.name, 20) || "Visitor", look };
}

/** Position, and the way the body faces. */
export type Pose = [x: number, y: number, z: number, yaw: number];
export function readPose(v: unknown): Pose | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [x, y, z, yaw] = v as number[];
  if (Math.abs(x) > 80 || Math.abs(z) > 80 || y < -3 || y > 20) return null;
  return [x, y, z, yaw % (Math.PI * 2)];
}

/** Stops one visitor from flooding the others: `burst` at once, then `perSecond`. */
export class Allowance {
  private left: number;
  private last = 0;
  constructor(private readonly burst: number, private readonly perSecond: number) {
    this.left = burst;
  }
  take(now: number): boolean {
    if (this.last) this.left = Math.min(this.burst, this.left + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}
