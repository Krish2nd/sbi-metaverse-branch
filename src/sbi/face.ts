/** The typeface of the app, for text drawn on canvases (the page itself uses the same one through CSS). */
export const FACE = '"Anek", "Noto Sans Devanagari", "Nirmala UI", system-ui, sans-serif';

/** Resolves once the typeface can be drawn on a canvas, or cannot be had. */
export function loadFace(sample = ""): Promise<void> {
  const text = `Aa अ₹ ${sample}`;
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.all(["400", "600"].map((w) => document.fonts.load(`${w} 32px "Anek"`, text))).then(
    () => undefined,
    () => undefined
  );
}
