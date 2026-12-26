import { Saved } from "../bank/lang";
import { LEAN } from "./lean";

export type QualityTier = "auto" | "low" | "medium" | "high";
type EffectiveTier = Exclude<QualityTier, "auto">;

/**
 * What the visitor chose, kept on the device. "Auto" picks once, by device
 * class, when the session starts: computers effectively at High, phones and
 * touch devices at Low — the smoothest possible entry (no shadow pass,
 * reduced interior lights). A fixed choice is respected as chosen: tapping
 * Medium or High in the menu is saved and used on the next entry too.
 */
export const qualityStore = new Saved<QualityTier>("sbi-quality", "auto", (v): v is QualityTier => v === "low" || v === "medium" || v === "high" || v === "auto");

export interface QualityCallbacks {
  onPixelRatio: (pr: number) => void;
  onShadows: (enabled: boolean, mapSize: number) => void;
  onInteriorLights: (full: boolean) => void;
  /** Grass, and the finishing touches on the picture. */
  onDetail: (tier: EffectiveTier) => void;
}

/**
 * Applies the chosen graphics quality and measures the speed.
 *
 * The tier is applied once, when chosen, and then held for the whole
 * session. Earlier versions kept "adjusting" in Auto — stepping the tier
 * and nudging the pixel ratio every few seconds — but every adjustment
 * resized the canvas, recreated the shadow map and rebuilt the effects
 * targets in the middle of a visit, and the fps those decisions were based
 * on was often the old idle frame cap rather than the device. The visitor
 * felt those moments as freezes, spread all over the session. Cost and
 * heat are instead bounded by the one fixed choice: pixel-ratio caps,
 * shadow-map size, interior lights and detail per tier, picked to suit
 * the device. Anyone whose device still struggles can step down by hand
 * in the menu (Low / Medium) — a deliberate tap, not a mid-session surprise.
 */
export class QualityManager {
  mode: QualityTier = "auto";
  /** The tier applied for this session (set by set(), then held). */
  tier: EffectiveTier = LEAN ? "low" : "high";
  fps = 60;
  private readonly maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private accum = 0;
  private frames = 0;
  /** The tier's own pixel ratio, emitted once by apply(). */
  private basePr = 1;

  constructor(private cb: QualityCallbacks) {}

  set(mode: QualityTier): void {
    this.mode = mode;
    this.apply(mode === "auto" ? (LEAN ? "low" : "high") : mode);
  }

  private apply(tier: EffectiveTier): void {
    this.tier = tier;
    this.cb.onDetail(tier);
    // Shadow maps are re-rendered for every caster, and this scene has hundreds of
    // them, so the map size is a real lever on frame cost and heat. The map is
    // refreshed every presented frame (refreshing it every few frames made
    // moving shadows step), so its size stays modest on phones.
    if (tier === "high") {
      // Phones reach High only by an explicit choice (a saved High stays
      // High on phones too), applied with smaller shadows; the sharper
      // pixel ratio is the difference between a genuinely high-resolution
      // picture and a soft one.
      this.basePr = Math.min(this.maxPixelRatio, LEAN ? 1.5 : 1.75);
      this.emitPr();
      this.cb.onShadows(true, LEAN ? 1024 : 1536);
      this.cb.onInteriorLights(true);
    } else if (tier === "medium") {
      this.basePr = Math.min(this.maxPixelRatio, LEAN ? 1.35 : 1.25);
      this.emitPr();
      this.cb.onShadows(true, 1024);
      this.cb.onInteriorLights(true);
    } else {
      this.basePr = Math.min(1, this.maxPixelRatio) * 0.75;
      this.emitPr();
      // Low is the cooling mode, not just a smaller shadow map: no shadow
      // pass at all removes a whole extra render of the scene on a phone.
      this.cb.onShadows(false, 640);
      this.cb.onInteriorLights(false);
    }
  }

  /** Measures the presented frame rate for the settings readout. Nothing is adjusted here. */
  update(dtMs: number): void {
    const dt = dtMs / 1000;
    if (dt <= 0 || dt > 0.5) return;
    this.accum += dt;
    this.frames++;
    if (this.accum >= 1) {
      this.fps = Math.round(this.frames / this.accum);
      this.accum = 0;
      this.frames = 0;
    }
  }

  private emitPr(): void {
    this.cb.onPixelRatio(this.basePr);
  }
}
