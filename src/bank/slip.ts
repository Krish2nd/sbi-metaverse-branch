import { Saved } from "./lang";

/** A slip the visitor filled in at the writing desk and has not handed over yet. */
export interface Slip {
  kind: "in" | "out";
  name: string;
  amount: number;
}
export const slipStore = new Saved<Slip | null>("sbi-slip", null, (v): v is Slip | null => {
  const s = v as Slip | null;
  return !s || ((s.kind === "in" || s.kind === "out") && typeof s.name === "string" && Number.isInteger(s.amount) && s.amount >= 100 && s.amount <= 40000);
});
/** The counters that take it. */
export const slipCounter = (s: Slip): 1 | 2 => (s.kind === "in" ? 2 : 1);
