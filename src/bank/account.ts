import { Saved } from "./lang";

export interface Txn {
  at: number;
  what: string;
  amount: number; // negative for money out
  balance: number;
}

/** A pretend account, kept only on this device. No real bank data is ever asked for. */
export interface Practice {
  name: string;
  number: string;
  kind: "savings" | "current" | "student";
  nominee: string;
  balance: number;
  card: string;
  blocked: boolean;
  opened: boolean;
  txns: Txn[];
}

const START: Practice = {
  name: "",
  number: "PRACTICE 0042 1187",
  kind: "savings",
  nominee: "",
  balance: 25000,
  card: "4021",
  blocked: false,
  opened: false,
  txns: [],
};

const isPractice = (v: unknown): v is Practice => {
  const p = v as Practice | null;
  return !!p && typeof p.balance === "number" && Number.isFinite(p.balance) && typeof p.name === "string" && typeof p.nominee === "string" && typeof p.number === "string" && typeof p.card === "string" && typeof p.blocked === "boolean" && ["savings", "current", "student"].includes(p.kind) && Array.isArray(p.txns);
};

export const practice = new Saved<Practice>("sbi-practice", START, isPractice);

/** Adds an entry and returns the new balance, or null when there is not enough money. */
export function post(what: string, amount: number): number | null {
  const p = practice.get();
  const balance = p.balance + amount;
  if (balance < 0) return null;
  practice.set({ ...p, balance, txns: [{ at: Date.now(), what, amount, balance }, ...p.txns].slice(0, 40) });
  return balance;
}

export const rupees = (n: number): string => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** The fewest notes that make up an amount, or null if notes cannot make it. */
export function notesFor(amount: number, notes: number[] = [500, 200, 100]): [number, number][] | null {
  if (amount <= 0 || amount % 100) return null;
  const out: [number, number][] = [];
  let left = amount;
  for (const n of notes) {
    let k = Math.floor(left / n);
    // Leave a remainder the smaller notes can make.
    while (k > 0 && (left - k * n) % 100) k--;
    if (k) out.push([n, k]);
    left -= k * n;
  }
  return left ? null : out;
}

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** Amount in words, Indian style: lakh and crore. */
export function inWords(n: number): string {
  n = Math.floor(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  for (const [size, name] of [[1e7, "crore"], [1e5, "lakh"], [1e3, "thousand"], [100, "hundred"]] as const)
    if (n >= size) return `${inWords(n / size)} ${name}${n % size ? ` ${inWords(n % size)}` : ""}`;
  return "";
}

/** Equal monthly instalment on a reducing balance. */
export function emi(loan: number, ratePct: number, months: number): number {
  const r = ratePct / 1200;
  if (r === 0) return loan / months;
  const f = (1 + r) ** months;
  return (loan * r * f) / (f - 1);
}

/** The loan whose instalment fits inside half the monthly income after other EMIs. */
export function sampleEligibility(income: number, otherEmi: number, ratePct: number, months: number): number {
  const room = Math.max(0, income * 0.5 - otherEmi);
  const each = emi(100000, ratePct, months) / 100000;
  return Math.floor(room / each / 1000) * 1000;
}
