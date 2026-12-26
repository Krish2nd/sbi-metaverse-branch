import * as THREE from "three";

/** Phones and small computers, where a page that uses much memory is closed in the background. */
export const LEAN: boolean =
  typeof window !== "undefined" && typeof navigator !== "undefined" &&
  (("deviceMemory" in navigator && Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory) <= 4) ||
    (navigator.maxTouchPoints > 0 && window.matchMedia?.("(pointer: coarse)").matches));

/** True when the battery is nearly flat and not charging: time to save power (see the frame cap in App). */
export const powerSaving = (level: number, charging: boolean): boolean => level <= 0.2 && !charging;

/**
 * Waits until the browser is idle (at most `timeoutMs`), so background downloads
 * and decodes don't compete with the first frames and the models people see first.
 */
/** Let a few frames present before the next heavy model decodes. */
export function settleFrame(ms = 80): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
      else resolve();
    }, ms);
  });
}

export function whenIdle(timeoutMs = 3000): Promise<void> {
  return new Promise((resolve) => {
    const w = globalThis as unknown as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(() => resolve(), { timeout: timeoutMs });
    else setTimeout(resolve, Math.min(800, timeoutMs));
  });
}

const texturesOf = (root: THREE.Object3D): Set<THREE.Texture> => {
  const out = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : [])
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.isRenderTargetTexture) out.add(v);
  });
  return out;
};

/** Makes the pictures on a model no larger than `most` pixels. Must run before it is first drawn. */
export async function shrink(root: THREE.Object3D, most: number, data = most / 2): Promise<void> {
  const done = new Map<THREE.Source, Promise<void>>();
  const colour = new Set<THREE.Source>();
  const textures = texturesOf(root);
  for (const t of textures) if (t.colorSpace === THREE.SRGBColorSpace) colour.add(t.source);
  for (const t of textures) {
    const img = t.source.data as (ImageBitmap | HTMLImageElement) | null;
    const limit = colour.has(t.source) ? most : data;
    if (!img || !("width" in img) || Math.max(img.width, img.height) <= limit || done.has(t.source)) continue;
    const k = limit / Math.max(img.width, img.height);
    done.set(
      t.source,
      createImageBitmap(img, {
        resizeWidth: Math.max(1, Math.round(img.width * k)),
        resizeHeight: Math.max(1, Math.round(img.height * k)),
        resizeQuality: "high",
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      }).then(
        (small) => {
          t.source.data = small;
          t.source.needsUpdate = true;
          if ("close" in img) img.close();
        },
        () => undefined // an older browser keeps the full size
      )
    );
  }
  await Promise.all(done.values());
  for (const t of textures) if (done.has(t.source)) t.needsUpdate = true;
}

/**
 * Gives model textures the most anisotropic filtering the device allows.
 * At grazing angles (roof panels, hull sides) unfiltered textures crawl and
 * shimmer as the car moves — read as trembling — especially with MSAA off.
 */
export function crispTextures(root: THREE.Object3D, most = 8): void {
  for (const t of texturesOf(root)) {
    t.anisotropy = most;
    t.needsUpdate = true;
  }
}

/** Gives back graphics memory while nobody is looking. Three uploads it again on the next frame. */
export function releaseGpu(root: THREE.Object3D, lights: THREE.DirectionalLight[]): void {
  for (const t of texturesOf(root)) t.dispose();
  for (const l of lights) {
    l.shadow.map?.dispose();
    l.shadow.map = null;
  }
}
