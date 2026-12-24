export type QualityTier = "low" | "medium" | "high";

export interface QualityCallbacks {
  onPixelRatio: (pr: number) => void;
  onShadows: (enabled: boolean, mapSize: number) => void;
  onInteriorLights: (full: boolean) => void;
  /** Grass, and the finishing touches on the picture. */
  onDetail: (tier: QualityTier) => void;
}

/** Adaptive benchmark and dynamic resolution / graphics complexity governor. */
export class QualityManager {
  mode: "auto" | QualityTier = "auto";
  tier: QualityTier = "medium";
  fps = 60;
  pixelRatio = 1;
  maxPixelRatio = 2;
  private accum = 0;
  private frames = 0;
  private cooldown = 4;
  private warmup = 0;
  private benchDone = false;

  constructor(private cb: QualityCallbacks) {
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const isLowDevice =
      (navigator.hardwareConcurrency !== undefined && navigator.hardwareConcurrency <= 4) ||
      ("deviceMemory" in navigator && Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) <= 4);
    this.pixelRatio = isLowDevice ? Math.min(1, this.maxPixelRatio) : Math.min(1.25, this.maxPixelRatio);
    cb.onPixelRatio(this.pixelRatio);
  }

  /** Begins with the setting that suited this device last time. */
  startAt(tier: QualityTier): void {
    if (this.mode === "auto") this.applyTier(tier);
  }

  setMode(m: "auto" | QualityTier): void {
    this.mode = m;
    if (m === "auto") {
      this.applyTier(this.tier);
      return;
    }
    this.applyTier(m);
  }

  applyTier(tier: QualityTier): void {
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
    this.warmup += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.accum += dt;
    this.frames++;
    if (this.accum >= 1) {
      this.fps = Math.round(this.frames / this.accum);
      this.accum = 0;
      this.frames = 0;
      if (this.warmup < 2) return;
      // initial benchmark after ~3.5s
      if (!this.benchDone) {
        this.benchDone = true;
        if (this.mode === "auto") {
          if (this.fps < 32) this.applyTier("low");
          else if (this.fps < 48) this.applyTier("medium");
          else this.applyTier("high");
        }
        this.cooldown = 5;
        return;
      }
      if (this.mode === "auto" && this.cooldown <= 0) {
        if (this.fps < 28 && this.tier !== "low") {
          this.applyTier("low");
          this.cooldown = 6;
        } else if (this.fps < 46 && this.tier === "high") {
          this.applyTier("medium");
          this.cooldown = 6;
        } else if (this.fps < 27 && this.tier === "medium") {
          this.applyTier("low");
          this.cooldown = 6;
        }
      }
    }
  }
}
