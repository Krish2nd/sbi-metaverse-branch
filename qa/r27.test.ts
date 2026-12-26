import { readFileSync } from "fs";
import { LEAN } from "../src/sbi/lean";
import { QualityManager } from "../src/sbi/quality";

/** R27/R43: graphics tier is fixed for the session (no mid-session resizing), and no browser fullscreen anywhere. */
let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) failed++;
};

export function run() {
  // --- Graphics tier held for the whole session ------------------------------
  // R43 removed the mid-session "freezing logic": Auto no longer steps tiers
  // or nudges the pixel ratio (each such adjustment resized the canvas,
  // recreated the shadow map and rebuilt effects targets — a hitch every
  // few seconds). Auto picks a tier per device class once, at set() time.
  const prs: number[] = [];
  const qm = new QualityManager({
    onPixelRatio: (pr) => prs.push(pr),
    onShadows: () => {},
    onInteriorLights: () => {},
    onDetail: () => {},
  });
  qm.set("auto");
  const startPr = prs[prs.length - 1];
  const tierAtStart = qm.tier;
  ok(startPr > 0, `Auto starts at a real pixel ratio (${startPr})`);

  // Slow frames, then fast frames: nothing may be re-emitted or re-tiered.
  for (let i = 0; i < 600; i++) qm.update(33.4);
  ok(prs.length === 1 && qm.tier === tierAtStart, "slow frames never resize the canvas or step the tier down");
  for (let i = 0; i < 600; i++) qm.update(16.7);
  ok(prs.length === 1 && qm.tier === tierAtStart, "fast frames never resize the canvas or step the tier up");
  ok(qm.fps === 60, "the frame rate is still measured for the readout");

  // A fixed choice is respected exactly (no dynamic wandering).
  qm.set("medium");
  const fixedPr = prs[prs.length - 1];
  const emitted = prs.length;
  for (let i = 0; i < 600; i++) qm.update(30);
  ok(prs.length === emitted && prs.every((pr) => pr === fixedPr || pr === startPr), "a manual tier never drifts");

  // --- Graphics switching stays silent; loading has no deferral logic --------
  {
    const app = readFileSync("src/App.tsx", "utf8");
    ok(!app.includes("Graphics adjusted") && !app.includes("quality.onSlow") && !app.includes("frame rate reduced to save power"),
      "automatic graphics/power changes never pop up a toast");
    ok(app.includes('const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches'),
      "cinematic drop is kept on phones and desktop; only reduced-motion lands directly");
    ok(app.includes('className="brace"') && app.includes("Brace yourself") && !app.includes('className="arrive"'),
      "Enter answers instantly with a brace-yourself transition; no blank white fade");
    ok(app.includes("renderer.shadowMap.needsUpdate = true;") && !app.includes("shadowEvery"),
      "shadow map refreshes every presented frame (no every-Nth-frame cadence stepping the shadows)");
    ok(!app.includes("targetFps") && !app.includes("idleFor") && !app.includes("lowBattery") && !app.includes("uiTimer"),
      "no frame cap, idle throttle or HUD throttle in the render loop");
    const npcs = readFileSync("src/sbi/npcs.ts", "utf8");
    ok(!npcs.includes("poseInterval") && !npcs.includes("animationTime"),
      "crowd poses update every presented frame (no 30/20/10 Hz cadence)");
    ok(npcs.includes("n.blocked = -1.2"), "a pinned walker does not re-run A* twice a second (replan cooldown)");
    const qualitySrc = readFileSync("src/sbi/quality.ts", "utf8");
    ok(!qualitySrc.includes("prMul") && !qualitySrc.includes("drsTimer"),
      "no dynamic-resolution wandering in the quality manager");
    ok(qualitySrc.includes('LEAN ? "low" : "high"'),
      "Auto default starts low on phones/touch devices and high on computers");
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
