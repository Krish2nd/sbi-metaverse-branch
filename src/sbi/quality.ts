import { Saved } from "../bank/lang";
import { LEAN } from "./lean";

export type QualityTier = "auto" | "low" | "medium" | "high";
type EffectiveTier = Exclude<QualityTier, "auto">;
const ORDER: EffectiveTier[] = ["low", "medium", "high"];

/**
 * What the visitor chose, kept on the device. The default is Auto: computers start
 * effectively at High and phones at Medium, and Auto then steps the effective tier
 * up or down with the measured frame rate. A fixed choice is respected as chosen.
 */
export const qualityStore = new Saved<QualityTier>("sbi-quality", "auto", (v): v is QualityTier => v === "low" || v === "medium" || v === "high" || v === "auto");

export interface QualityCallbacks {
  onPixelRatio: (pr: number) => void;
  onShadows: (enabled: boolean, mapSize: number) => void;
  onInteriorLights: (full: boolean) => void;
  /** Grass, and the finishing touches on the picture. */
  onDetail: (tier: EffectiveTier) => void;
}

/** Applies the chosen graphics quality and measures the speed. */
export class QualityManager {
  mode: QualityTier = "auto";
  /** The tier actually applied right now (in Auto this moves by itself). */
  tier: EffectiveTier = LEAN ? "medium" : "high";
  fps = 60;
  /** Auto changed the effective tier. Told with the new tier. */
  onSlow: (tier: EffectiveTier) => void = () => {};
  /** Re-render the shadow map every N frames (moving people/cars still cast, just not every frame). */
  shadowEvery = 3;
  private readonly maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private accum = 0;
  private frames = 0;
  private sinceApply = 0;
  private autoTimer = 0;

  constructor(private cb: QualityCallbacks) {}

  set(mode: QualityTier): void {
    this.mode = mode;
    this.apply(mode === "auto" ? (LEAN ? "medium" : "high") : mode);
  }

  private apply(tier: EffectiveTier): void {
    this.tier = tier;
    this.sinceApply = 0;
    this.autoTimer = 0;
    this.shadowEvery = tier === "high" ? 3 : tier === "medium" ? 6 : 12;
    this.cb.onDetail(tier);
    // Shadow maps are re-rendered for every caster, and this scene has hundreds of
    // them, so the map refresh rate and size are the biggest levers on frame cost
    // and heat. These values trade a little contact-shadow sharpness for a frame
    // rate that stays smooth (and cool) on manual movement.
    if (tier === "high") {
      // Phones reach High in Auto only with frame-rate headroom (see update()),
      // and apply it with smaller shadows; the sharper pixel ratio is the
      // difference between a genuinely high-resolution picture and a soft one.
      this.cb.onPixelRatio(Math.min(this.maxPixelRatio, LEAN ? 1.5 : 1.75));
      this.cb.onShadows(true, LEAN ? 1024 : 1536);
      this.cb.onInteriorLights(true);
    } else if (tier === "medium") {
      this.cb.onPixelRatio(Math.min(this.maxPixelRatio, LEAN ? 1.35 : 1.25));
      this.cb.onShadows(true, 1024);
      this.cb.onInteriorLights(true);
    } else {
      this.cb.onPixelRatio(Math.min(1, this.maxPixelRatio) * 0.75);
      // Low is the cooling mode, not just a smaller shadow map. Skipping the
      // shadow pass removes a whole extra render of the scene on a phone.
      this.cb.onShadows(false, 640);
      this.cb.onInteriorLights(false);
    }
  }

  update(dtMs: number): void {
    const dt = dtMs / 1000;
    if (dt <= 0 || dt > 0.5) return;
    this.sinceApply += dt;
    this.accum += dt;
    this.frames++;
    if (this.accum >= 1) {
      this.fps = Math.round(this.frames / this.accum);
      this.accum = 0;
      this.frames = 0;
    }
    if (this.mode !== "auto") return;
    // Auto: every few seconds, follow the frame rate. Rendering the same pixels over
    // and over is what heats a phone, so a slow device steps down (and stays down
    // while it is slow); a device with headroom steps up to High — phones apply
    // their High with smaller shadows and no effects (see apply()). The first
    // seconds are grace: loading always stutters.
    this.autoTimer += dt;
    if (this.autoTimer < 2.5 || this.sinceApply < 3) return;
    this.autoTimer = 0;
    const maxIdx = ORDER.indexOf("high");
    const idx = ORDER.indexOf(this.tier);
    let next: EffectiveTier = this.tier;
    // A phone can be getting hot even at 30–40 fps. Step down before it is
    // barely usable, while the 55 fps upgrade threshold gives hysteresis and
    // prevents the quality from oscillating between tiers.
    if (this.fps < 40 && idx > 0) next = ORDER[idx - 1];
    else if (this.fps >= 55 && idx < maxIdx) next = ORDER[idx + 1];
    if (next !== this.tier) {
      this.apply(next);
      this.onSlow(next);
    }
  }
}
