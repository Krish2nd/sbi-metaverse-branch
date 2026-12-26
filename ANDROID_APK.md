# Android APK conversion brief

**Purpose:** everything needed to turn this web version into an Android APK without
re-introducing the problems already found and fixed in the browser version.
Read this before wrapping or porting. The web app remains the source of truth
unless a decision below says otherwise.

**Captured at:** web version **R45** (26 December 2026), live at
https://krish2nd.github.io/sbi-metaverse-branch/

**How to use:** §2 is the problem register — every reported issue, its root-cause
lesson, and the behaviour the APK must preserve. §3–§4 are the current graphics,
thermal and Autopilot logic in numbers. §5 is what Android genuinely adds.
§6 is the recommended route. §7 is the ship gate: do not release until it passes.

---

## 1. Product snapshot and non-negotiables

- A two-storey SBI branch you walk/drive/sail through in 3D, in English, Hindi
  and Marathi. Single codebase: Three.js/TypeScript web app (`src/`), built with
  Vite, deployed to GitHub Pages.
- **Touch controls stay exactly as they are.** Do not redesign the controller,
  joystick or HUD layout for Android.
- **No automated browser fullscreen** in the web version (it caused lag and was
  removed). Native Android immersive mode is a different mechanism — acceptable
  only if tested for HUD/joystick behaviour (§5).
- Eva (guide) sits at her entrance desk and is **called, not ambient**: she does
  not greet unprompted. Do not move her desk (x=8.8) without re-running the
  manners/navigation QA.
- Automatic graphics/battery changes must stay **silent** — no toasts popping
  over the scene when quality or power state changes.
- Every release carries a visible version stamp (menu footer, currently
  "Version R45") and a new build hash. Stale-build confusion already burned
  a lot of time in the web version (people testing old cached builds) — the
  APK equivalent is monotonic `versionCode` + the same visible stamp.

## 2. Problem register — what was reported, why, and what must hold

### 2.1 Freezing / stutter "at many places" (the #1 complaint, recurred for weeks)

Root causes found, in order of impact:

1. **Idle-deferred loading.** Early versions loaded models/textures lazily
   after entry ("whenIdle"/"settleFrame" chains). Every decode then hitched
   during play. **Fix (kept):** everything loads up front behind the opening
   card; Enter stays disabled until loading *and* shader compile/texture
   warm-up finish (60 s failsafe). GLB decode blocks the main thread whenever
   it runs — it must land on card time, never in-session.
2. **Frame cap 60/30.** The loop capped at 60 fps, and 30 fps when idle or on
   low battery. On 90/144 Hz screens that produced uneven present intervals,
   and the capped 30 fps fed Auto quality a false reading. **Fix (kept):** no
   app frame cap at all; the display's own rate governs.
3. **Auto-graphics wandering.** Auto stepped tiers and nudged pixel ratio
   every few seconds; each step resized the canvas, recreated the shadow map
   and rebuilt post-processing targets mid-session — a hitch every few
   seconds. **Fix (kept):** tier chosen once per session (§3), never adjusted
   in Auto thereafter.
4. **Cadence throttles.** Shadow map refreshed every 3rd/6th/12th frame
   (moving shadows stepped), NPC poses at 30/20/10 Hz by distance (poses held
   for several frames), HUD labels projected at ~15 Hz (lagged a turning
   camera), and a 1-second fps readout that re-rendered the whole app even
   when unchanged. **Fix (kept):** all refreshed every presented frame
   (labels via CSS transforms, not layout-triggering `left/top`).
5. **Pathfinding bursts.** A walker pinned by the crowd re-ran A* twice a
   second. **Fix (kept):** replan cooldown (−1.2 s) after a blocked re-route.

**APK requirement:** preserve all five fixes. Do not reintroduce cadence
throttling "to save heat" — it reads as freezing (see §2.2 for the correct
thermal mechanism instead). If Android thermal adaptation is added (§5), it
must be *latched/slow* (step down once, with hysteresis), never oscillating
resizes, and announced only via the existing silent behaviour.

### 2.2 Mobile heating — no cure without tradeoff

- Physics: **heat ≈ pixels × fps × effects**. There is no free cure; the only
  wins are spending less of one factor or removing waste.
- Current protection is the default tier: **phones/touch start at Low**
  (§3), which removes the shadow pass entirely (the single biggest phone
  cost) and caps resolution.
- R43 deliberately trades more heat for smoothness on High/Medium (full-rate
  shadows/poses/labels, no idle fps cap). On Low this barely matters.
- Laptop/computer default is High and will heat/run fans accordingly — same
  law, more headroom. Manual Medium/Low in the menu is the user's lever on
  every platform.
- **Browser limitation:** a web page cannot read device temperature (Battery
  API gives level/charging only). In the web version, heat is only inferable
  (hot glass, fps sag in Settings → "Speed now").
- **APK requirement (§5):** use native battery-temperature and thermal-status
  APIs to (a) display temperature/power in Settings, and (b) degrade
  gracefully *before* OS throttling (lower render scale or cap display
  refresh via the native window), latched with hysteresis. Never promise
  "no heat"; promise "no surprise freeze from throttling."

### 2.3 Graphics defaults — "it keeps it lower until I select High"

- **Auto = phone/touch → Low, computer → High**, fixed for the session.
  `LEAN` = coarse pointer with touch, or ≤4 GB RAM (`src/sbi/lean.ts`).
- A manual tap (High/Medium/Low) is **saved on the device** and wins on the
  next entry until changed. If a device "won't start low", the user (or an
  old tap) saved Medium/High — tapping Auto once restores the default.
- Menu labels say "Starts low" / "Starts high" / "As chosen" so the effective
  tier is never hidden.
- **APK requirement:** same semantics. Fresh APK install defaults to Auto
  (web localStorage does **not** migrate — §6). Device-class detection in
  WebView can differ (`navigator.deviceMemory` support varies); prefer a
  native-supplied device class (RAM + touch/coarse) passed to the JS over
  UA sniffing, but keep the Auto→Low-on-phones outcome identical.

### 2.4 Autopilot going berserk, off-road, wrong side, turns off-road

Root causes (R40→R45):

- Straight-line shortcut for trips <42 m sent the car across grass/plaza
  regardless of roads. Corner lookahead aimed *past* bends, cutting across
  junction insides. Lane offset was applied crudely to midpoints (straddling
  the centre, diagonal at corners). Progress tracking searched only 3
  segments ahead and monopolised `prog`; when lost, it steered to an
  unreachable carrot at full lock. The goal could sit *before* the last
  junction node, so the car overshot it and tried a U-turn. The "roll
  nose-first 6 m" bay exit could overshoot the lane entry and hairpin back.

**Current logic that must be preserved (`src/sbi/autopilot.ts`):**

- Route = road-graph centreline → **left-lane path**: offset **2.1 m left**
  of centreline (the traffic lane; town streets are 8.4 m wide), entry/exit
  by **projection** onto the lane line with a small merge lead, every turn
  **filleted into an arc inside its junction**. Turns happen only on roads.
- Short shuffles <15 m stay straight (bay moves). The <42 m shortcut remains
  only for the on-foot GPS walk (`lane === 0`), not for driving.
- Steering: Stanley control on the lane line (tangent + cross-track
  correction). No lookahead carrots past bends.
- Speed: per-model pace (cruise `max(8, top×0.85)` — **no universal cap**;
  a supercar still does 100+ km/h on a clear straight), braked by path
  **curvature** (`sqrt(latAccel/κ)`, lat. accel 4.2), finish braking, crawl
  caps on joins (6.5 m/s) and exits (5.5 m/s), crawl when off-line/facing
  backwards, and a hard slow-down + hand-back if it leaves the carriageway
  mid-route for >5 s.
- Vehicles: follow at a firm-braking gap profile, zero under 2.2 m, yield to
  crossing traffic, **boxed-in = hold still** (never shove forward, never
  reverse into a vehicle behind; recovery refused if `<2.2 m` behind),
  wedged recovery = reverse ≤~2.6 m and replot, max 3, then hand back.
  Traffic cars likewise must queue/creep, never shove (the old "patient
  drive-through" was removed).
- Routes must never cross the branch building rectangle
  (x ±21.5, z −15.5…13.5); QA samples this.
- Touching any driving control cancels Autopilot instantly (by design).

**APK requirement:** port as-is. New QA journeys must keep passing (§7):
left-lane assertions both directions, simulated corner/avenue drives with
≥90–98% steps on carriageway, vehicle-ahead stop/resume, boxed-in hold,
wedged recovery.

### 2.5 Mobile map — "Go there now" unreachable

- Symptom: full-width city map filled the mobile sheet, the destination bar
  sat below the fold, and vertical swipes on the map panned the map instead
  of scrolling the sheet (`setPointerCapture` trapped the gesture).
- **Fix (kept):** map height capped in mobile sheets
  (`height: min(32dvh, 340px)`, centred) so the bar is visible immediately;
  touch drags are **not** captured (vertical = sheet scroll via
  `touch-action: pan-y`, horizontal still pans); tap-to-pin, zoom +/− and
  the sights list unchanged. Check `BranchMap` in the APK viewport too.
- **APK requirement:** verify in the actual Android WebView viewport
  (including gesture navigation / 3-button nav safe areas). Do not let
  WebView pull-to-refresh or overscroll break sheet scrolling.

### 2.6 Opening / entry experience

- Enter must answer **instantly** with the "Brace yourself" bar; audio/AI
  kicks are deferred ~60 ms behind it and the cinematic drop starts as it
  fades (~600 ms). The blank white fade was removed.
- Cinematic drop plays everywhere **except** reduced-motion, which lands directly.
- Loading is gated (see 2.1.1): cold start is slower on the card, flawless after.

### 2.7 World/visual bug checklist (all previously reported; keep fixed, re-verify on device)

- Black patch under the yellow car — parking was extended (R31) as the fix;
  **still awaiting final visual confirmation** — check first on the APK device.
- Rainbow must look like a rainbow 🌈, not a flat red strip (shader).
- Boats: red boat must be usable; boats must not intersect each other; **no
  standing on water** (pier/jetty clamp); boat seating natural (settle into
  helm); bridge crossing smooth (slide, not teleport).
- Jetty railing must have a gate — reaching boats must not require jumping.
- Umbrellas in rain must be **hand-held** (grip-followed, swaying with stride);
  body-attached swinging arms were rejected. No umbrellas indoors.
- **No birds at night.** One big, close airliner pass (not several small ones).
- Car/scene must not tremble while rendering (fixed camera damping, shadow
  bias, texture anisotropy). "Drive this car" prompt only within reach of a
  drivable car.
- Eva must be seated at her desk, grounded — floating/dark-patch reports
  historically turned out to be stale web builds (see §1 versioning).

### 2.8 UI overlaps

- Touch move-stick must never cover the mini-map (wide touch screens lift the
  mini-map above the stick; stick position/behaviour untouched).
- Desktop: bottom panels/bars clear the mini-map in narrow windows; view-mode
  labels go icons-only when touch actions crowd them (768–1000 px).
- **APK requirement:** re-check with Android gesture/button navigation and
  notches; safe-area insets must not shift the stick or map.

### 2.9 Conference room was silent

- The instructor (Sanjay, trainer) now **narrates each slide aloud** (voice +
  lip sync + captions, visitor's language) while the visitor is in the hall:
  slides turn every 14 s, narration pauses for chats/desk/Eva speech, and
  re-entering re-narrates the current slide (`LECTURE` + block after
  `npcs.update` in `src/App.tsx`; voice `raj` in `src/sbi/voices.ts`).
- **APK requirement:** Hindi/Marathi TTS voice availability differs by device
  (WebView `speechSynthesis` vs native TTS plugin). Test all three languages
  on a real device; captions must remain as fallback.

### 2.10 Things that stay as-is

- Touch controls and HUD layout (standing instruction — do not redesign).
- Eva called-only behaviour; crowd/queue behaviour; 60/30 pacing where still
  referenced by QA; DRS is **gone** (see §3) — do not re-add it.
- No fullscreen in web. No accounts, no ads, no real-money features.

## 3. Current graphics/thermal logic (source of truth: `src/sbi/quality.ts`, `src/App.tsx`)

Tier applied **once** in `QualityManager.set()`; `update()` only measures fps
for the Settings readout. No Auto stepping, no dynamic resolution, no
pixel-ratio wandering, no frame cap (60/30 idle/low-battery caps removed),
shadow map refreshed **every presented frame**, crowd posed every frame.

| Tier | Pixel ratio cap | Shadows | Interior lights | Effects chain | Grass tufts |
| --- | --- | --- | --- | --- | --- |
| **High** | ≤1.75 desktop / ≤1.5 phone | 1536² desktop / 1024² phone | Full | **On** | Full |
| **Medium** | ≤1.25 desktop / ≤1.35 phone | 1024² | Full | Off | 40% |
| **Low** | ≤1.0 × 0.75 | **Off** (no shadow pass) | Reduced | Off | Off |

- **Auto (default, nothing saved):** phone/touch (`LEAN`) → **Low**;
  computer → **High**. Manual choice persists (`sbi-quality`) and wins.
- Manual change applies immediately in-session (one-time resize is acceptable
  at the moment of the user's tap).
- Renderer: MSAA on, `PCFSoftShadowMap`, `shadowMap.autoUpdate=false` with a
  per-frame `needsUpdate`, ACES tone mapping. Warm-up at boot:
  `compileAsync` + texture uploads behind the card.

## 4. Autopilot logic in numbers (source of truth: `src/sbi/autopilot.ts`)

- Graph: intersections of town grid (62 m) + avenues (`SIDE` ±44, `SOUTH` 33,
  `NORTH` −30); legs validated by road sampling; entry/exit legs may hop
  <26 m over open ground only if they don't cross the branch building.
- Lane offset **2.1 m**; fillet radius ≈4.2 m (trim capped by adjacent leg
  lengths). Re-acquire when lost searches a **window** (±15/−50 m around the
  last fix), never the whole route.
- Speeds: cruise `max(8, top×0.85)`; curve braking 4.5 m/s² from curvature
  allowed-speeds (clamped 3.8…60 m/s at each point); finish profile from
  2.2 m/s; joins ≤6.5 m/s, exits ≤5.5 m/s, off-road/facing-backwards ≤~3 m/s.
- Vehicle sensing: corridor 2.6 m lateral; follow profile
  `0 if clear<2.2 else sqrt(11·max(0,clear−1.2))` under 30 m; stop flag at
  `speed>vDes+2`.
- Recovery: reverse-out + replot, ≤3 times, refused when blocked behind;
  boxed-in ends as `blocked` (hand back calmly, toast only).

## 5. What an Android build genuinely adds

1. **Temperature & power visibility (native only):** battery temperature
   (sticky battery intent / `BatteryManager`), thermal status listener
   (`PowerManager` thermal → light/moderate/severe…), and discharge-rate
   estimates. Use §2.2: display in Settings, degrade latched/smoothly
   *before* severe throttling. This is the correct replacement for the
   removed cadence throttles — thermal control, not frame skipping.
2. **Display control:** preferred refresh-rate request (e.g. hold 60 Hz on a
   90/120 Hz panel for the cool profile), wake lock while visiting,
   immersive UI, safe-area correctness.
3. **Game-space eligibility:** if the APK is categorised/added as a game
   (Xiaomi Game Turbo ⊃ HyperBoost, Samsung/OnePlus/iQOO equivalents), the
   user can pick Power-saving / Balanced / Pro-Gamer profiles, Ultra touch
   and high refresh at OS level. **Limits:** OEM profile APIs are private —
   our code cannot trigger them; eligibility is by package category/manual
   add, varying by maker. Android Game Mode APIs (12+, e.g. Pixel Game
   Dashboard interventions) are the standardised subset — use where exposed,
   degrade gracefully elsewhere.
4. **Performance Hint API / ADPF:** available to native renderers for
   scheduler hints; not reachable from JS/WebGL. Only relevant if a native
   renderer is ever written.
5. **Packaging:** bundled assets (offline cold start, play in airplane mode
   after install), AAB splits/density, 64-bit, current target SDK, signed
   releases, Play update channel. WebView must be hardware-accelerated
   (`android:hardwareAccelerated`), modern system WebView minimum version
   tested; verify the Eva AI worker, WebGL2 and speech synthesis inside it.
6. **What does NOT change:** same WebGL workload ⇒ same heat law (§2.2). A
   wrapper is not a cooler renderer; it is control + information + packaging.

## 6. Recommended route

1. **Wrap first (Capacitor or equivalent), don't rewrite.** Keep `src/`
   untouched except thin native bridges. Plugins needed:
   battery-temperature + thermal-status bridge, wake lock, preferred display
   mode, splash/boot screen, status-bar/insets handling, optional native TTS
   fallback for hi/mr (§2.9).
2. Pass a native device class to JS for the Auto default (§2.3) while keeping
   the outcome "phones start Low".
3. Decisions to record before building: Play Store AAB vs direct APK
   sideload; signing-key custody; min Android/WebView versions; whether to
   attempt game categorisation; fresh-install data (web saves do not migrate —
   say so in release notes if users ask).
4. A full native renderer (or Unity/Unreal) is a separate project: assets
   (GLB/textures/audio) are reusable, all logic would be rewritten. The old
   "Unreal whole-code" question is closed — no direct port exists. Only
   choose this if the §5 control gains prove insufficient on real devices.
5. Keep web + APK version stamps in lockstep (same R-numbering scheme;
   `versionCode` monotonic integers).

## 7. Ship gate — acceptance checklist for the APK

Do not ship until every box is checked on physical hardware (emulator-only
sign-off is not enough — heating, touch sampling, TTS and Game Turbo are
device behaviours):

- [ ] **Heating protocol:** 15–30 min sessions, Low and Medium, moderate and
  max brightness, plugged and unplugged, case off. Record battery
  temperature, thermal status and Settings fps. APK must not reach severe
  thermal status sooner than the web build on the same device at the same
  tier; thermal degrade (if implemented) triggers before, not after, the
  fps collapse.
- [ ] **Freezing audit:** cold start (card-gated, smooth Enter), first entry
  into branch/upper floor/jetty/town, rain onset (umbrellas build), nightfall, and 60 s standing still — no deferral hitches, no cadence judder, no
  periodic resizes (watch for canvas/shadow reallocs).
- [ ] **Graphics:** fresh install starts Low on phone / High only if desktop
  class; Auto/Medium/High/Low taps save and persist across restarts; menu
  shows the effective start tier; fps readout updates only on change.
- [ ] **Autopilot journeys (sim + on-device):** lot→sea front, avenue→car
  park, junction left/right turns stay on carriageway and in left lane;
  vehicle-ahead stop/resume; boxed-in hold; wedged recovery; supercar fast
  on a straight, slow for bends; manual input cancels instantly.
- [ ] **Sightseeing regressions:** §2.7 checklist item by item, including the
  yellow-car black patch and red boat on the test device.
- [ ] **Mobile map:** pin a sight → "Go there now" visible without scrolling;
  vertical swipe scrolls sheet, horizontal pans map; zoom buttons work.
- [ ] **Conference:** all 3 slides narrated in en/hi/mr (or caption fallback
  verified), pauses for chat, re-narrates on re-entry.
- [ ] **Touch/HUD:** stick, mini-map and view labels never overlap under
  gesture *and* 3-button navigation, portrait/landscape, notch insets.
- [ ] **Offline & upgrade:** install → airplane-mode session works; upgrade
  APK over previous version keeps saved graphics choice; version stamp in
  menu matches the release; uninstall/reinstall resets to Auto default.
- [ ] **Game-space (if pursued):** app can be added/recognised in Game
  Turbo-class panels; each profile (saving/balanced/pro) tested for fps,
  heat and touch feel; our in-app Low remains the guaranteed cool default
  when no game profile applies (e.g. launched outside the game space).

## 8. Source-of-truth map

| Concern | File(s) |
| --- | --- |
| Graphics tiers, Auto default, fps measure-only | `src/sbi/quality.ts`, `src/sbi/lean.ts` |
| Frame loop: no cap, shadows/frame, HUD/frame, load gating, brace | `src/App.tsx` |
| Crowd poses every frame, A* cooldown | `src/sbi/npcs.ts` |
| Autopilot lane path, steering, recovery; GPS walk | `src/sbi/autopilot.ts` |
| Roads geometry (`onRoad`, avenues, town grid) | `src/sbi/roads.ts` |
| Conference narration | `src/App.tsx` (`LECTURE`), `src/sbi/upstairs.ts`, `src/sbi/voices.ts` |
| Mobile map sheet + touch behaviour | `src/index.css`, `src/components/CityMap.tsx` |
| Version stamp | `src/components/MobileHud.tsx` ("Version R…") |
| QA suites to port | `qa/autopilot.test.ts`, `qa/drive.test.ts`, `qa/crowd.test.ts`, `qa/manners.test.ts`, `qa/r27.test.ts`, `qa/solid.test.ts` |

## 9. Implementation note (R76)

The §6 wrapper now exists in `android/`: a thin native WebView shell
(`in.krish2nd.sbimetaverse`, versionCode 76 / versionName 76.0 at R76) serving
the built web app from a virtual https origin out of bundled assets — `src/`
untouched. Signed release builds run in CI (`.github/workflows/build-apk.yml`);
see `android/README.md` for the signed id and keystore custody. The §7 ship
gate still applies on physical hardware before calling any APK final.

---

*This brief is the shipping contract for the Android build. If a future change
conflicts with §2, update this file in the same commit, with the reason — the
problems here were each paid for once already; don't pay twice.*
