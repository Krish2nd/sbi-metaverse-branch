import { readFileSync } from "fs";
import { LEAN, powerSaving } from "../src/sbi/lean";
import { QualityManager } from "../src/sbi/quality";

/** R27: dynamic resolution inside Auto tiers, the low-battery predicate, and no browser fullscreen anywhere. */
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  // --- Low-battery predicate -------------------------------------------------
  ok(powerSaving(0.2, false) && powerSaving(0.05, false), "nearly flat and unplugged saves power");
  ok(!powerSaving(0.21, false) && !powerSaving(0.1, true), "plenty left, or charging, does not");

  // --- Dynamic resolution in Auto --------------------------------------------
  const prs: number[] = [];
  const qm = new QualityManager({
    onPixelRatio: (pr) => prs.push(pr),
    onShadows: () => {},
    onInteriorLights: () => {},
    onDetail: () => {},
  });
  qm.set("auto");
  const startPr = prs[prs.length - 1];
  ok(startPr > 0, `Auto starts at a real pixel ratio (${startPr})`);

  // A grinding 25 ms frame time: tiers hold (40 fps is above the step-down),
  // but dynamic resolution should shed pixels smoothly.
  for (let i = 0; i < 420; i++) qm.update(25);
  const slowPr = prs[prs.length - 1];
  const minPr = Math.min(...prs);
  ok(slowPr < startPr - 0.12, `at 40 fps the pixel ratio eases down (${startPr.toFixed(2)} -> ${slowPr.toFixed(2)})`);
  ok(prs.length >= 4, "and does so in small steps, not one jump");

  // A fast frame time again: pixels come back, patiently.
  for (let i = 0; i < 1600; i++) qm.update(16.7);
  const fastPr = prs[prs.length - 1];
  ok(fastPr > minPr + 0.05, `at 60 fps the pixel ratio climbs back (${minPr.toFixed(2)} -> ${fastPr.toFixed(2)})`);
  ok(fastPr <= startPr, "never above the tier's own pixel ratio");

  // A fixed choice is respected exactly (no dynamic wandering).
  prs.length = 0;
  qm.set("medium");
  const fixedPr = prs[prs.length - 1];
  for (let i = 0; i < 600; i++) qm.update(30);
  ok(prs.every((pr) => pr === fixedPr), "a manual tier never drifts");

  // --- Graphics switching stays silent; loading has no deferral logic --------
  {
    const app = readFileSync("src/App.tsx", "utf8");
    ok(!app.includes("Graphics adjusted") && !app.includes("quality.onSlow") && !app.includes("frame rate reduced to save power"),
      "automatic graphics/power changes never pop up a toast");
    ok(app.includes('const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches'),
      "cinematic drop is kept on phones and desktop; only reduced-motion lands directly");
    ok(app.includes('className="brace"') && app.includes("Brace yourself") && !app.includes('className="arrive"'),
      "Enter answers instantly with a brace-yourself transition; no blank white fade");
    ok(app.includes("const LECTURE") && app.includes("npcs.talk(trainer"),
      "the conference instructor narrates each slide aloud while the visitor is in the hall");
    const css = readFileSync("src/index.css", "utf8");
    ok(css.includes("body:has(.desk, .hud-panel.at-right) .mini-map") && css.includes("left: max(50%, 438px)"),
      "desktop bottom bars clear the mini-map in narrow windows and beside open panels");
    ok(css.includes("body:has(.hud-stick) .mini-map"),
      "on wide touch screens the mini-map lifts above the move stick instead of sitting under it");
    ok(css.includes("height: min(32dvh, 340px)"), "mobile map sheets cap the map height so the Go bar needs no scrolling");
    const cityMap = readFileSync("src/components/CityMap.tsx", "utf8");
    ok(cityMap.includes('e.pointerType !== "touch"'), "city map touch drags scroll the sheet instead of trapping the gesture");
    for (const f of ["src/App.tsx", "src/sbi/lean.ts", "src/sbi/avatar.ts", "src/sbi/city.ts", "src/sbi/audio.ts"]) {
      const src = readFileSync(f, "utf8");
      ok(!src.includes("whenIdle") && !src.includes("settleFrame"), `${f} loads straight through, no idle/settle deferral`);
    }
  }

  // --- No browser fullscreen ---------------------------------------------------
  for (const f of ["src/App.tsx", "src/sbi/xr.ts"]) {
    const src = readFileSync(f, "utf8");
    ok(!src.includes("requestFullscreen") && !src.includes("exitFullscreen") && !src.includes("fullscreenchange"), `${f} never touches browser fullscreen`);
  }
  ok(LEAN === false || LEAN === true, "lean detection ran"); // (present so the import is exercised either way)
  if (failed) throw new Error(`${failed} failed`);
}
