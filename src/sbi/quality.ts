import { Saved } from "../bank/lang";
import { LEAN } from "./lean";

export type QualityTier = "low" | "medium" | "high";

export interface QualityCallbacks {
  onPixelRatio: (pr: number) => void;
  onShadows: (enabled: boolean, mapSize: number) => void;
  onInteriorLights: (full: boolean) => void;
  /** Grass, and the finishing touches on the picture. */
  onDetail: (tier: QualityTier) => void;
}

/**
 * What the visitor chose, kept on the device. Computers start with High;
 * phones and other lean devices start at Medium — High's resolution and shadows
 * heat a phone up within minutes, and a saved choice is never overridden except
 * by the slow-device step-down in QualityManager.
 */
export const qualityStore = new Saved<QualityTier>("sbi-quality", LEAN ? "medium" : "high", (v): v is QualityTier => v === "low" || v === "medium" || v === "high");

/** Applies the chosen graphics quality and measures the speed. It never changes the choice by itself. */
export class QualityManager {
  tier: QualityTier = "high";
  fps = 60;
  /** The picture stayed slow, so the tier was stepped down. Told with the new tier. */
  onSlow: (tier: QualityTier) => void = () => {};
  /** Re-render the shadow map every N frames (moving people/cars still cast, just not every frame). */
  shadowEvery = 3;
  private readonly maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private accum = 0;
  private frames = 0;
  private slow = 0;
  private sinceSet = 0;

  constructor(private cb: QualityCallbacks) {}

  set(tier: QualityTier): void {
    this.tier = tier;
    this.sinceSet = 0;
    this.slow = 0;
    this.shadowEvery = tier === "high" ? 3 : tier === "medium" ? 6 : 12;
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
      this.cb.onPixelRatio(Math.min(this.maxPixelRatio, 1.0));
      this.cb.onShadows(true, 1024);
      this.cb.onInteriorLights(true);
    } else {
      this.cb.onPixelRatio(Math.min(1, this.maxPixelRatio) * 0.75);
      this.cb.onShadows(true, 640);
      this.cb.onInteriorLights(false);
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    if (dt <= 0 || dt > 0.5) return;
    this.sinceSet += dt;
    this.accum += dt;
    this.frames++;
    if (this.accum < 1) return;
    this.fps = Math.round(this.frames / this.accum);
    this.accum = 0;
    this.frames = 0;
    // A device that cannot hold a frame rate renders the same pixels over and over
    // and gets hot doing it. After a grace period (loading always stutters), eight
    // slow seconds step the quality down one rung and keep the new choice, so a
    // phone that was left on High cools down by itself. The visitor can raise it
    // again in the menu; it will only step down again if it stays slow.
    this.slow = this.sinceSet > 15 && this.fps < 24 && this.tier !== "low" ? this.slow + 1 : 0;
    if (this.slow < 8) return;
    const next: QualityTier = this.tier === "high" ? "medium" : "low";
    qualityStore.set(next);
    this.set(next);
    this.onSlow(next);
  }
}
