import { Saved } from "../bank/lang";

/** Choices about looking and listening, kept on the device. */
export interface Settings {
  /** How fast the view turns: 1 is the calm normal speed. */
  look: number;
  /** Announcements over the loudspeakers of the branch. */
  calls: boolean;
}

const ok = (v: unknown): v is Settings => {
  const s = v as Settings | null;
  return !!s && typeof s.look === "number" && s.look >= 0.3 && s.look <= 2.5 && typeof s.calls === "boolean";
};

export const settingsStore = new Saved<Settings>("sbi-settings", { look: 1, calls: true }, ok);
