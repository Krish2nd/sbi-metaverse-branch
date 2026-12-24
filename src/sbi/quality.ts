import { Saved } from "../bank/lang";

export type QualityTier = "low" | "medium" | "high";

export interface QualityCallbacks {
  onPixelRatio: (pr: number) => void;
  onShadows: (enabled: boolean, mapSize: number) => void;
  onInteriorLights: (full: boolean) => void;
  /** Grass, and the finishing touches on the picture. */
  onDetail: (tier: QualityTier) => void;
}

/** What the visitor chose, kept on the device. Everyone starts with High. */
export const qualityStore = new Saved<QualityTier>("sbi-quality", "high", (v): v is QualityTier => v === "low" || v === "medium" || v === "high");

/** Applies the chosen graphics quality and measures the speed. It never changes the choice by itself. */
export class QualityManager {
  tier: QualityTier = "high";
  fps = 60;
  /** The picture has been slow for a while. Called once. */
  onSlow: () => void = () => {};
  private readonly maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private accum = 0;
  private frames = 0;
  private slow = 0;

  constructor(private cb: QualityCallbacks) {}

  set(tier: QualityTier): void {
    this.tier = tier;
    this.cb.onDetail(tier);
    // Shadow maps are re-rendered every frame for every caster, and this scene
    // has hundreds of them, so the map size is the single biggest lever on
    // frame cost. These values trade a little contact-shadow sharpness for a
    // frame rate that keeps manual movement responsive.
    if (tier === "high") {
      this.cb.onPixelRatio(Math.min(this.maxPixelRatio, 1.5));
      this.cb.onShadows(true, 1536);
      this.cb.onInteriorLights(true);
    } else if (tier === "medium") {
      this.cb.onPixelRatio(Math.min(this.maxPixelRatio, 1.15));
      this.cb.onShadows(true, 1024);
      this.cb.onInteriorLights(true);
    } else {
      this.cb.onPixelRatio(Math.min(1, this.maxPixelRatio) * 0.85);
      this.cb.onShadows(true, 768);
      this.cb.onInteriorLights(false);
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    if (dt <= 0 || dt > 0.5) return;
    this.accum += dt;
    this.frames++;
    if (this.accum < 1) return;
    this.fps = Math.round(this.frames / this.accum);
    this.accum = 0;
    this.frames = 0;
    this.slow = this.fps < 22 && this.tier !== "low" ? this.slow + 1 : 0;
    if (this.slow !== 12) return;
    this.onSlow();
    this.onSlow = () => {};
  }
}
