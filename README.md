# SBI Metaverse Branch

A two-storey bank branch you can walk through in the browser, on a computer, a phone or a
VR headset. Visitors learn how a branch works and practise everyday banking with pretend
money, in English, Hindi or Marathi.

**Open it: https://krish2nd.github.io/sbi-metaverse-branch/**

> Unofficial demo. It is not affiliated with or endorsed by State Bank of India. No real
> account, card or money is involved. Rates, limits and rules are for practice and can be
> out of date.

## Contents

- [What's new](#whats-new)
- [Why it exists](#why-it-exists)
- [Features](#features)
- [Controls](#controls)
- [Privacy](#privacy)
- [How it is built](#how-it-is-built)
- [Android APK conversion brief](ANDROID_APK.md)
- [Run, test and publish](#run-test-and-publish)
- [How it grew](#how-it-grew)
- [Known limits](#known-limits)
- [Credits](#credits)

## Android APK conversion

Turning this into an Android APK? Start with the
[conversion brief](ANDROID_APK.md): every problem reported against the web
version (freezing, heating, graphics defaults, Autopilot going berserk,
mobile map, and the full visual checklist), why each happened, the logic
that fixed it, what Android genuinely adds (battery temperature, thermal
status, display/game-mode control), and the ship-gate checklist. The web
code stays the source of truth until the brief says otherwise.

## What's new

Every update is written here, newest first.

### 26 December 2026 (R88) — First graphics switch compiles in slices; quiet phones idle at 30 fps

Claude's fix-switch-and-heat patch, audited hunk by hunk and taken
selectively. First switch: instead of the patch's full-screen veil +
one synchronous compileAsync lump (compileAsync still runs compile()
synchronously in three 0.170 — the lump rejected in R82), the tier
is applied and its shader variants are built with the entry warm-
up's sliced compiler (10 materials at a time, yielding between
batches) behind a small centred "Applying graphics..." card, then
the frame is presented; real-scene variants the slices cannot reach
compile in that presenting frame — a subset, not a stall. Tapping
the already-active tier is now a no-op. Heat: after 5 seconds
without touch/key input, phones draw at ~30 fps instead of the R83
~60 fps limit; any input restores full rate next frame (VR never
idles). Claude's optional global blur-kill was declined — it would
strip the glass look — but the scoped version is in: large menu
panels (~97% opaque, blur invisible) drop backdrop blur on coarse
pointers only; small glass controls keep their 5px blur. Typecheck
clean; production build verified (external QA bundles absent this
session).

### 26 December 2026 (R87) — Suggestion pill and lit tap button go glass too

The centred hint pill (“Wheelchair Accessible Ramp”, “Say hello”, …)
and the lit tap button were the last two solid blockers in the
full-screen view: the pill is now almost-clear glass (same wash,
sheen, edge light and 5px blur as the driving bar, placement and
size unchanged), and a lit play button (tap ready, run on) is a
translucent glassy blue instead of solid — still unmistakable,
still with its glow. Top menu bars keep their solid blue lit state.
Reduced-transparency preferences restore solid fills. Typecheck
clean; CSS-only tweak.

### 26 December 2026 (R86) — Play controls go almost-clear glass too

The joystick dial and the on-screen action buttons (wave, run, jump,
tap, horn, brake) now share the driving pill's almost-transparent
glass: light navy wash, 5px backdrop blur, gloss sheen and bright
edge light. The joystick knob and direction ticks stay solid, icons
and shadows are unchanged, and a lit button (run on, tap ready)
keeps its solid blue so the state still pops. Menu bars (top pill,
view bar, panels) are untouched and keep their solid glass. Reduced-
transparency preferences restore solid fills. Typecheck clean;
CSS-only tweak.

### 26 December 2026 (R85) — Driving bar: almost-clear glass, a hint of blur

Owner feedback on R84: the frosting was too much. The driving pill
is now almost transparent — the navy wash drops to roughly a fifth
opacity and the backdrop blur to a light 5px — while the gloss sheen,
edge light, soft shadow, text shadow and the Get out button's blue
stay exactly as they were, so name, speed and buttons read just as
clearly as before. Typecheck clean; CSS-only tweak.

### 26 December 2026 (R84) — Driving bar goes glassmorphic

The driving pill (car name | speed | details | Get out) keeps its
exact placement, size and handlers, but its nearly opaque navy fill
is now true glass: a translucent navy wash with a diagonal gloss
sheen, bright edge light, soft shadow and stronger backdrop blur/
saturation, so road and sky show through and the bar recedes —
while the tint, text shadow and a glassier blue Get out button keep
everything legible and tappable. Users preferring reduced
transparency get the solid fill back. Typecheck clean; CSS-only
restyle (the external QA bundles were not present in this session).

### 26 December 2026 (R83) — Phones draw toward 60 fps (heat)

On high-refresh phone screens the loop presented at the panel rate
(90–144 Hz), doing that many full scene frames a second for little
visible gain and a lot of heat. On LEAN devices only (never in VR),
the loop now measures the refresh interval and draws every Nth
refresh toward 60/s — a 144 Hz screen draws 72/s (half the frame
work), 120 Hz draws 60/s, 60 Hz is unchanged. No tier or resolution
wandering returns: the tier stays fixed as chosen, and fps is
measured only for the settings readout. QA (r27, drive, autopilot)
passes.

### 26 December 2026 (R82) — Behind-brace sweep draws the whole scene once

Audit of an external freeze patch, applied selectively. Taken: the
viewpoint sweep now renders uncullled and unhidden (lights excluded:
their count is part of every shader), restored exactly afterwards, and
requests a shadow render per pass — so off-screen/hidden objects'
variants (skinned people, instanced trees, parked cars) compile behind
the brace instead of on first sight during play. Already equivalent
here: shader-error checks off in production (R81), transmissive glass
defused (R81, look validated on device — the patch's extra
depthWrite/shadow tweaks left out). Not taken: replacing the sliced,
deadline-bounded plane compiles with one synchronous compileAsync
lump at entry (that lump is what overran weak devices before), and
moving the sweep to the loading card (the boot warm-up already
compiles the real scene there; the brace sweep reaches the same
variants before play without lengthening the card wait). QA (r27,
drive, autopilot) passes.

### 26 December 2026 (R81) — Luxury glass got cheaper; shader checks off in production; real-scene warm-up behind the brace

Headless profiling (software graphics, so timings exaggerate) pointed
at the same wall from a new angle: six of the seven luxury models
author their glass with transmission, which makes Three.js render the
whole scene again into a transmission target whenever glass is on
screen — its compiles dominated the post-Enter stall, and it taxes
every frame near the cars on a phone. The luxury loader now defuses
transmissive glass to plain transparency (opacity 0.35) before first
render. Shader-error readbacks are disabled in production builds
(they stall compiles on some mobile drivers). And the entry warm-up
now compiles the real scene once behind the brace when the boot
warm-up was skipped via the failsafe, so skinned/instanced/
vertex-colour variants are built there instead of on first sight
during play; the sliced plane compiles and viewpoint sweep remain.
(Splitting buildWorld was left alone: it runs behind the opening
card, and unpicking the one-pass builder risks the scene for a
boot-time gain only.) QA (r27, drive, autopilot) passes.

### 26 December 2026 (R80) — Brace tips on their 2s/4s timing; Eva's chair locked; hint clears the view bar

Three field reports: the brace now runs one tip for 2 seconds, then
two tips for 4 seconds (the previous tip removed), then the automatic
cinematic drop — a 6-second brace in place of the old 4s/3s (7s).
Eva's desk chair is now locked for everyone, visitor included,
whether Eva is sitting there or away from the desk: the seat is
flagged at world build and the one seat-claim gate refuses it (aim,
confirm, restore and prompt expiry all route through that gate), and
NPC seat picks filter it out too. On desktop layouts the centred hint
pill (“Say hello” and friends) no longer sits on top of the
bottom-centre view-mode bar: with either centred bar on screen the
hint lifts above it. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R79) — Tier switches present a frame instead of flashing black

Audit against external freeze advice: this app already keeps one
renderer for the whole visit (no canvas remount on quality change),
caps pixel ratio per tier (Low 0.75×, Medium 1.35/1.25, High 1.5/1.75),
disables shadows and post effects below High, warms shaders in slices
behind the opening card and brace, disposes shadow maps and environment
targets on change, and listens for lost WebGL contexts. It deliberately
avoids the common snippet pattern of marking every material
needsUpdate (and switching shadow map type) on a quality change — that
forces a full synchronous recompile, i.e. the freeze itself. Two
switch-time items remained: a tier change resizes the canvas (black
until the next presented frame), and rapid double-taps could queue a
second resize mid-compile. A deliberate tier tap now presents one frame
synchronously in the same task as the resize — the previous picture
freezes briefly instead of flashing black — and further taps are
ignored until the switch has presented. QA (r27, drive, autopilot)
passes.

### 26 December 2026 (R78) — Opening the menu no longer turns the screen black

The first menu tap switched the phone to High in the background to warm
its shaders — and switching tiers resizes the WebGL canvas, which clears
to black until the next presented frame. With the loop held for the
whole compile, the warm-up read as a black screen for seconds, flashing
again when the tier switched back. That menu-open rehearsal is gone:
menu opens are instant and side-effect free. A saved High tier still
warms behind the brace at entry (at its own size, no resizing); a
deliberate High tap applies deferred and compiles on demand. The freeze
watchdog now also surfaces a lost graphics context in the menu footer
while it recovers. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R77) — Freeze watchdog; post-load warm-up sliced

Freezes of 5–15 seconds during play at Low pointed away from rendering:
the suspects are main-thread lumps landing mid-session. Two are removed
outright: the post-load pipeline warm-up (one synchronous full-scene
compile plus every-texture upload) is now sliced into small batches, and
the synchronous compile is skipped entirely if the visitor entered
through the 60-second failsafe while loads were still running, so it can
no longer land during play as one lump. Backgrounding now hands back
graphics memory after 20 seconds instead of 4 (short app switches no
longer purge every texture, whose re-upload froze the return), and a
lost WebGL context gets 10 seconds to restore before the self-reload
rescue. A freeze watchdog now logs every stall over 1.5 seconds — when,
what you were doing, whether models were still loading, context losses,
time since returning to the app, JS heap — with a one-line summary in the
menu footer (“N freezes logged · last …”), kept on the device for
diagnosis. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R76) — Entry warm-up at your own tier; brace/drop timings held

R75 rehearsed the full High pipeline behind the brace, and on phones
that meant several full-size High renders plus two canvas resizes —
on weaker devices it overran the brace window, so the overlay faded
onto a held frame and the drop started late. The entry warm-up now
stays at the visitor's own graphics tier: no switching, no resizing.
Behind the brace it compiles every material under the settings the
drop will actually use and renders the descent's three viewpoints
once, all deadline-bounded and released well before the drop — so
brace (7s) and drop keep their timings and the descent still finds
its graphics built. The menu-triggered High rehearsal is unchanged.
On the weakest devices a deadline cut still leaves the remainder to
compile during the drop, as before — never later than the old timing.
QA (r27, drive, autopilot) passes.

### 26 December 2026 (R75) — Graphics rehearsal moved behind the brace

The freeze right after the brace screen — and the hitching through the
cinematic drop — was the descent meeting unbuilt graphics: every new
material, texture upload and shadow the moving camera revealed
compiled on the frame that revealed it. Fresh entries now run the
graphics rehearsal behind the brace instead: while the overlay is
opaque, every scene material is compiled in slices and the drop's own
viewpoints (start, middle, end of the descent) are rendered once, so
the drop has nothing left to build. The rehearsal is deadline-bounded
(it hands the visitor's tier back and releases the loop well before
the drop starts; the short invited/calm brace is unchanged), and it
now also runs for visitors already on High, whose drop froze the same
way. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R74) — R73 wait veil removed; brace tips: one, then two

The R73 “one moment” veil is undone completely — it made the graphics
switch feel worse instead of better, so the switch is back to its R72
behaviour (deferred apply, background High rehearsal, no overlay, no
watchdog). On the brace screen the feature tour now shows a single tip
on the first go for the same 4 seconds, then two tips on the second go
for the same 3 seconds — the previous tip is removed, not carried
over. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R72) — The driver now sits on the steering wheel's actual side

R69–R71 put the driver at a fixed right-hand seat with hands on an
invisible anchor — but the luxury models' own steering wheels are
modeled on the car's left. Measured from the models' geometry (ring
clusters in the decoded interiors), every luxury GLB's wheel sits at
about +0.37 m on the car's left, opposite the seat. Each luxury spec
now records its modeled side; when the real model loads, the seat,
the door side and the hand grips all move to that side, so the driver
sits at the visible wheel. Built-in and street cars keep the
right-hand seat their own wheels are built on. QA (r27, drive,
autopilot) passes.

### 26 December 2026 (R71) — Driver's hands uncrossed: they grip their own side of the wheel

Since R69 the driver's hands reached across each other: the right hand
was sent to the left side of the rim and the left hand to the right.
The wheel's local +x is the driver's left (facing +z, their right is
-x), so the two grip angles were assigned to the wrong hands. Swapped
— the right hand now grips just below 3 o'clock on its own side and
the left hand just below 9, for the visitor and the traffic drivers
alike. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R70) — Nobody sits on Eva (or anyone) mid-seating

The visitor could take Eva's desk chair while she was gliding into it —
the seat check only looked at where friends were standing, never at
her. Seats now have one claim check used everywhere (aiming, confirming,
arriving, and restoring a saved seat): Eva's chair is hers while she
sits in it, settles into it, or walks home to it ("Eva is sitting
there"); seats reserved by staff and customers count as taken from the
moment they are picked, not only once sat in; a friend in the seat
still blocks it. Eva herself now waits at her desk approach if the
visitor is in her chair, and settles in once it frees. QA (r27) passes.

### 26 December 2026 (R69) — Graphics switches never block the tap; cars sit on their wheels; drivers hold the wheel

Three fixes. **Graphics freeze:** changing the graphics tier still froze
everything — menu button included — because the tap itself applied the
change synchronously: a new pixel ratio, a resized shadow map, the
full-size post targets and every not-yet-built shader, all inside the
tap. Now the choice paints at once and applies a frame later, never
inside the tap; opening the menu rehearses High in the background —
every material compiled a few at a time with the loop held still, real
frames rendered so the effects targets and shadow map allocate, then
the visitor's tier restored (or the tier tapped meanwhile applied).
Once built, the effects targets stay allocated for the session instead
of being freed and rebuilt on every switch. **Cars in the air:** the
street models were authored floating above their tyres, so every
loaded car hovered a little; each is now measured on load and settled
so its lowest point rests on the ground. **Drivers:** everyone now
sits at the actual steering wheel with both hands on the rim, posed
with the same reach system as the guide's umbrella and drinking-water
poses — the visitor's hands follow the wheel as it turns, every
traffic car carries a posed driver, and each car grew a visible
steering wheel to hold. QA (r27, drive, autopilot) passes.

### 26 December 2026 (R68) — First switch to High no longer freezes

Switching to High for the first time compiled every shader variant at
once on the main thread — post-processing passes, shadow maps and the
full interior-light set — freezing the screen for seconds. The High
pipeline now pre-warms in the background in small slices (pass shaders
compiled to a 1px target, then the scene via compileAsync) when the
visitor opens the menu or shortly after entering, and the chosen tier
is restored afterwards. By the time High is tapped, its programs are
already built; the switch is instant. QA (r27) passes.

### 26 December 2026 (R67) — Map dial vs arrival toast: the measurement bug found and fixed

The R54 height measurement never actually ran: its effect looked for
the status stack on mount, but that stack only renders after the
visitor enters (started), so the observer attached to nothing and
--status-h stayed 0 — the portrait dial sat at its floor under the
arrival toast. The observer now attaches via a callback ref when the
node mounts. As a guarantee independent of measurement, portrait CSS
also rests the dial (and the notices under it) below a floor height
whenever a toast is present (:has), so no toast length can slide over
the dial. QA (r27) passes.

### 26 December 2026 (R66) — Interaction hint pill exactly centred

The “what you're looking at” pill (e.g. Wheelchair Accessible Ramp
during the entry drop) was pinned to the right edge, so it floated
off-centre — most noticeable while the camera descends. It now sits at
the exact horizontal centre of the screen at every breakpoint, at the
same height as before. QA (r27) passes.

### 26 December 2026 (R65) — Simple credit line; VR artwork becomes the app icon

The opening screen's footer dark bar is gone: the credit is now a
single clean line, “Developed by Krishna Yadav”, sitting directly on
the sunset — no successor line, no disclaimer line. The home-screen /
PWA icons (192, 512, maskable, apple-touch, favicon) are regenerated
from the new VR-headset artwork with the SBI keyhole, and the manifest
name drops its parenthetical suffix. Note: because the icon files
changed, the asset cache refreshes once on the next visit. QA (r27)
passes.

### 26 December 2026 (R64) — Brace features: three at a time, first group a full 4 seconds

Four lines at 3 seconds rushed the read. The brace now serves three
features at a time: the first group holds a full 4 seconds, then
groups roll every 3 seconds in sequence until the cinematic drop
starts under the fade (fresh entries ≈7s; invited/calm still land
quickly). QA (r27) passes.

### 26 December 2026 (R63) — Brace features: four at a time for 3 seconds; boot narration shuffled

Last brace change: features now serve four at a time for a full 3
seconds each group, rolling in sequence until the cinematic drop
starts underneath the fade (fresh entries hold two groups, 6s;
invited/calm still land quickly). The opening screen's boot narration
grew a pool of twelve lines (polishing the glass, counting the cash,
lighting the lamps, warming up the engines, and more) shuffled fresh
on every visit — no longer predictable — always ending held on
“Preparing the branch…” while the bar completes. QA (r27) passes.

### 26 December 2026 (R62) — Brace feature roll slowed to 1.5 seconds

The 0.7-second cadence was too hurried to read. Each trio of features
now holds for 1.5 seconds before rolling forward in sequence — within
the same 4-second brace, three comfortable windows before the drop.
QA (r27) passes.

### 26 December 2026 (R61) — Opening screen narrates the boot; brace features roll in sequence

While the branch loads, the opening screen no longer sits on one static
“Preparing the branch…” with a stuck bar. It narrates the work in
stages — Building the branch… · Loading people… · Parking the cars… ·
Launching the boats… · Painting the sky… · Waking the city… — with the
bar and percentage advancing to match, and holding on “Preparing the
branch…” as the final line until ready. The brace screen's features
now roll in sequence: three lines at a time, advancing every 0.7
seconds from a fresh starting point on each entry, keeping the moment
alive until the drop. QA (r27) passes.

### 26 December 2026 (R60) — Brace features: modes named right, sentences polished, bar removed

Correction from the feature list's author: the mood presets are modes —
Rain mode, Night mode, Evening mode. All eight of his hinted features
are now written poetically (luxury cars waiting in Parking, the boat
calling near the bridge, monsoon mood in Rain mode, the branch glowing
under stars in Night mode, gold-painted skies in Evening mode, the
world seen your way across four views, the whole city yours via the
map, Autopilot as your chauffeur), with Hindi and Marathi to match.
The brace screen's loading bar is removed — the rotating features are
the whole show now. QA (r27) passes.

### 26 December 2026 (R59) — Brace screen tours branch features instead of saying “loading”

The repeating “initializing / loading assets” line is gone — announcing
the wait only made it feel longer. In its place the brace screen now
showcases the branch: two feature lines at a time, rotating every 2
seconds from a shuffled pool of 18 (try the luxury cars in Parking, a
boat ride near the bridge, Rain/Night/Evening moods, changing views,
the map, Autopilot, branch tasks, calling Eva, the ramp, trips, and
more), in English, Hindi and Marathi, until the cinematic drop starts
underneath the fade. Fresh entries hold the brace for two pairs (4s);
invited and calm entries still land quickly. QA (r27) passes.

### 26 December 2026 (R58) — Brace screen shows a fresh tip on every entry

The “Brace yourself” moment is restyled toward the reference — sunset
artwork behind a dark veil, the keyhole logo in slowly turning HUD
rings, gold-gradient title, cyan stage line and a glowing blue bar —
and, most importantly, it now spends its second teaching something: a
glass tip box with one simple, genuinely useful tip (walk/drive,
Autopilot, the map, branch tasks, calling Eva, captions, the Avatar
section, saved visits), in English, Hindi and Marathi. Tips are drawn
from the pool at random via a shuffled bag, so entries vary and the same
tip never repeats back-to-back. QA (r27) passes.

### 26 December 2026 (R57) — SBI logo redrawn to the supplied mark

The keyhole badge is now measured from the official logo: the brighter
#1166DD blue, the white dot centred in the circle (it sat high before),
a slightly smaller dot and a slimmer stem running to the circle's edge.
One component drives every appearance — opening card, brand pill and
the returning-visit screen — so they all match at once. The gold bank
home-screen icon is unchanged. QA (r27) passes.

### 26 December 2026 (R56) — Opening screen rebuilt (Concept A): glass card, gold title, avatar picker up front

The start screen now follows the approved reference: navy glass card with
gold trim over the sunset, branch picture with corner brackets, the SBI
keyhole badge overlapping it, a gold-gradient title, and a glowing gold
Enter button with a blue loading bar and ready caption. Avatar choice
moved onto the opening screen as a picker row (‹ faces ›): portraits come
from the single 59 KB faces strip, so picking costs no 3D loading — the
chosen model still loads with the crowd in the background and entry is
never gated on it. The stored choice is preselected, clothes and name
stay in the Avatar panel inside, and the old “choose after entering”
button is gone. Landscape phones get a compact card variant. QA (r27)
passes.

### 26 December 2026 (R55) — Revisits load from the device, not the network

Every app update used to wipe the whole offline cache — the cache name
hashed the built code too — so the ~35 MB of models downloaded again on
the next visit after each release. Two groups were never cached at all:
the luxury cars (18 MB), boats, audio and the draco decoder sat outside
the file list the worker collects. The worker now keeps two caches: a
versioned shell (page + code, refreshed every launch as before) and an
asset cache versioned by the asset files alone, so code-only releases
leave every model, sound and font on the device. The file list collects
all public folders recursively, the AI worker serves stale-while-
revalidate like the other assets, and the app asks the browser to persist
its storage. First visit after this update downloads once; after that,
revisits — even after later code updates — open from the device.
QA (r27) passes.

### 26 December 2026 (R54) — Opening instructions can no longer slide over the map dial

In portrait the full-width opening toast (and any waypoint/people pill in
the same top-centre stack) hangs down over the top-left map dial whenever
its text wraps tall — worst in large-text mode. The stack's live height is
now measured and published as `--status-h`; in portrait the dial rests at
the lower of its usual spot and just below the stack, and the notices
under the dial follow it down, both gliding with a short transition. No
toast length, language or text-size setting can reach the dial now.
Landscape and desktop already kept the stack horizontally clear of the
dial, so they are unchanged. QA (r27) passes.

### 26 December 2026 (R53) — Smaller portrait map dial; landscape map + joystick hug the left edge

On portrait phones the live-map dial shrinks from 76 px to 64 px, so more
of the scene stays visible and the dial stops crowding the centre. In
landscape phones both the map dial and the joystick move from an 18 px
left inset to 6 px (safe-area still honoured), keeping the two flush with
each other while clearing proper visual space in the middle of the
screen. Sizes otherwise unchanged (landscape dial 82 px, stick 102 px).
QA (r27) passes.

### 26 December 2026 (R52) — Phone map-dial sizes actually apply now; menu ❌ can no longer reopen itself

Two root causes from the landscape screenshot. First, cascade order:
the base `.mini-map` rule sits later in the stylesheet than the phone
media blocks, so it silently won at every breakpoint — phones always got
the 118 px desktop dial (and the joystick its full 124 px), which is why
the dial kept touching the stick in landscape despite two resizes. The
breakpoint rules now out-specify the base (`body .mini-map`), so
portrait really is 76 px, landscape 82 px with a 102 px stick — clear
space between dial and stick even on the shortest landscape screens.
Second, the menu reopening: ❌ closes on pointerdown, which unmounts the
panel mid-tap — and that same tap's click then lands on the ☰ (or chat)
toggle that was underneath the panel, instantly reopening it, so closing
took several tries. Every panel close now stamps the time, and the
menu/chat toggles ignore clicks for 450 ms after a close, so the stray
click dies harmlessly; normal taps are unaffected. QA (r27) passes.

### 26 December 2026 (R51) — Map dial and joystick share the same left edge; ❌ closes on the press

Two fixes from the phone screenshot. The map dial sat 8 px closer to the
left edge than the joystick (10/12 px vs the stick's 18 px inset), so the
left column looked staggered; the dial now uses the stick's exact left
inset (`18px + safe-area`) at every breakpoint, so the two dials line up
on one edge. Separately, panel ❌ buttons only closed on the tap's
click — a finger sliding off the button before lifting lost the close,
and the press could fall through to the ☰ underneath once the panel
unmounted. Every ❌ (menu, help, chat, lift, place cards, practice/map
sheets and the car-detail panel) now closes on pointerdown with the
compat click suppressed; keyboard Enter/Space on a focused ❌ still
works through the click path. QA (r27) passes.

### 26 December 2026 (R50) — Driving bar really is bottom-centre now; landscape map dial and stick no longer touch

Bug fix from the phone screenshot: the driving bar's CSS was missing
`position: absolute`, so left/bottom-centre never applied and the bar
rendered in flow at the top-left under the brand, half off-screen. It is
now pinned bottom-centre as intended (in portrait the stick and action
cluster lift above it, as before). Also on short landscape phones the
110 px map dial reached down into the 124 px joystick dial; the dial is
now 86 px and the stick 108 px in landscape, so the two sit comfortably
apart at any landscape height. QA (r27) passes.

### 26 December 2026 (R49) — Compact driving bar with a ▶ that opens car details (outside-tap closes)

The driving bar is now the tight single pill from the screenshot —
steering icon, car name, divider, live speed — with a small ▶ button
after the speed and a car-icon Get out button, in one compact bar so the
scene keeps more room. Tapping ▶ opens the car detail panel (name, specs,
Autopilot destinations, paint for luxury cars, Take over while
autopiloting); tapping ▶ again, its ✕, or anywhere outside it (a tap,
never a drag-look — same rule as the menus) closes it. The panel no
longer sits permanently on screen as a collapsed card: it appears only
when opened, and it closes itself when you get out of the car. It works
for every car you can drive, not only the luxury ones — Autopilot
destinations included; luxury-only extras (blurb, 0–100 figure, repaint)
show only where they apply. QA (r27, autopilot, drive, solid) passes.

### 26 December 2026 (R48) — The exact phone/landscape layout: circular map dial top-left, pin & caption toggles only inside the branch

Following the supplied portrait-phone and landscape screenshots literally:

- **Map dial:** the mini-map is now a circular compass dial in the top-left
  corner under the brand pill — small (76 px) on portrait phones, larger
  (110 px landscape phones, 118 px desktop), with the N marker and the
  floor/city name chip at its bottom (chip hidden on the small portrait
  dial). It is a button, as before: tap it to open the full map. It now
  shows on phones too (previously desktop only), and the desktop view
  switcher returns to bottom-centre — hidden while driving, when the
  driving bar takes that spot, exactly as in the screenshots.
- **Top-right buttons** on phones now sit inside a single pill bar
  (circular buttons in one navy pill), with a taller pill brand at
  top-left.
- **Pin (place tags) and eye (Eva's caption) buttons appear only inside
  the branch** (the branch floor rectangle). Step outside and both
  disappear from the phone bar and the desktop toolbar; come back in and
  they return with their previous on/off state. Their settings still live
  in Help & settings either way.
- **Portrait driving** now matches the phone screenshot: the driving bar
  (car name | speed | Get out) is at the very bottom, and the joystick
  dial — which also gains the screenshot's direction ticks — plus the
  horn/brake cluster (and the luxury panel) lift above it. Landscape
  keeps stick and buttons at the corners beside the bar.

QA (r27, autopilot, drive, solid) passes.

### 26 December 2026 (R47) — Actual placement like the game screenshot: middle cleared, driving bar bottom-centre

R46 changed the theme but left the elements where they always were. This
release really moves them, following the in-car screenshot layout: brand
pill top-left, plain round buttons top-right, the waypoint pill alone at
top-centre, the stick bottom-left, actions clustered on the right, and —
while driving — one bar at bottom-centre: car name, live speed, Get out
(no fake fuel/condition numbers; the app has no such systems, and that was
the one choice asked before building).

- **Top-left column:** under the brand sits the desktop view switcher,
  then the status pills (token, seat prompt, held item, walking-to, tour
  bar). Top-centre now holds only the waypoint pill (plus transient
  toasts), aligned into the top row on landscape phones.
- **Hint pill** (tap / press E) no longer floats in the middle: it sits
  above the right-side action buttons on touch screens, and at the
  bottom-right corner on a computer (stepping left of an open right panel).
- **Driving bar** replaces the old top-centre driving pill. In landscape
  and on computers it is bottom-centre between stick and actions, exactly
  like the screenshot; in portrait phones it sits just above the stick
  row, centred. It re-centres clear of open right panels and of the
  mini-map in narrow windows, as the old centred bars did.
- Walking/driving action clusters, the stick, and every handler are
  unchanged from R46 — placement only. The top-right buttons are now
  rounded squares like the screenshot's chips.

QA (r27, autopilot, drive, solid) passes.

### 26 December 2026 (R46) — The HUD is a game HUD now: grouped, navy glass, tap-outside to close

The buttons did the same jobs as always, but they were scattered — so they
are regrouped the way games lay a screen out, and re-skinned to match:
deep-navy glass with a blue edge over the bright scene, pill buttons, and
the chosen segment of every choice (graphics, view mode, time of day,
language, map floors) lit electric blue.

- **Top:** the SBI pill top-left, plain circular buttons top-right (place
  tags, Eva's text, map, chat, menu), and the waypoint / status pills
  together top-centre. The desktop toolbar is now visibly three groups —
  activities, then sound and display toggles, then the menu — split by
  divider lines.
- **Bottom:** the view switcher stays centred on a computer; the move
  stick is a glowing navy dial bottom-left; touch actions form one cluster
  on the right — and when driving this is a single vertical pair, horn
  above brake. The driving pill top-centre now reads as a driving bar: car
  name, live speed where the luxury panel does not already show it, Horn,
  and Get out.
- **Tap outside closes the sheet.** Tapping (not dragging) anywhere
  outside an open sheet closes it, like any app — the ✕ is still there, and
  a drag to look around past the sheet never closes it; the closing tap is
  also kept from using whatever was behind the sheet. On a phone this
  applies to every sheet (menu, chat, practice, map, avatar…); on a
  computer it applies to the menu family (menu, help, lifts, my models,
  place details), while chat, practice and map panels stay put while the
  scene is in use.

No control changed what it does, and no touch gesture changed: same
buttons, same handlers, only placement, grouping and theme. QA (r27,
autopilot, drive, solid) passes.

### 26 December 2026 (R45) — Autopilot follows the road, in the left lane

Autopilot no longer steers by loose junction points with a corner-cutting
lookahead — the reason it drifted off the carriageway, cut across junction
corners and sometimes went berserk at the joins. Routes are now rebuilt as
a proper left-hand lane path: the road route between crossings is offset
2.1 m to the left (the lane the traffic keeps), joins and exits merge at
the point nearest the start/goal, and every turn is filleted into an arc
inside its junction. Steering follows that lane line itself (Stanley
control) instead of aiming beyond bends, bend speeds come from the path's
curvature, and the off-road joins/exits are crawled. Guards were also fixed
at the source: the old straight-line shortcut for trips under 42 m is gone
for driven routes, the route can no longer overshoot the goal past the
last crossing and U-turn back, re-acquiring a lost line searches only a
window around the last fix instead of teleporting progress across the
route, and if the car somehow leaves the carriageway mid-route it slows
and recovers — or hands back — instead of swinging out at speed. New QA
drives whole journeys in simulation and asserts the car is in the left
lane and on the road (387/387 steps on the carriageway around a corner).

### 26 December 2026 (R44) — Default graphics on phones now starts at Low

The Auto default no longer starts phones/touch devices at Medium: it
starts at **Low** — no shadow pass, reduced interior lights, capped pixel
ratio — so the first entry is as smooth as the device can give. Computers
still start at High under Auto. The menu now says so ("Starts low" /
"Starts high"), and tapping Medium or High there is still saved on the
device and used on the next entry, until changed again.

### 26 December 2026 (R43) — The frame-"saving" logic is gone (it was the freezing)

Several mechanisms were meant to save heat and battery by doing less work,
but each one made motion step visibly — and together they read as freezing
all over the visit. They are removed:

- **No frame cap.** The loop no longer caps at 60 fps, or drops to 30 fps
  when standing still / on a low battery. On 90/144 Hz screens that cap
  produced uneven present intervals (a stutter even on a fast phone), and
  its capped 30 fps fed Auto quality a false reading.
- **No graphics wandering.** Auto no longer steps the tier up/down or
  nudges the pixel ratio mid-session. Every such step resized the canvas,
  recreated the shadow map and rebuilt the effects targets — a hitch every
  few seconds. Auto now picks a sensible tier once for the device (phones
  Medium, computers High) and holds it; Low/Medium/High stay one tap away
  in the menu for anyone whose device still struggles.
- **Shadows every frame.** The shadow map no longer refreshes only every
  3rd/6th/12th frame, which stepped every moving shadow. Its cost stays
  bounded by the fixed per-tier map size.
- **People posed every frame.** Characters are no longer posed at
  30/20/10 Hz by distance, which held each skinned pose for several frames.
- **Labels every frame.** Place tags and Eva's bubble are positioned with
  transforms each presented frame instead of at ~15 Hz, so they no longer
  lag a turning camera in steps; and the once-a-second "frames a second"
  readout no longer re-renders the whole app when the number is unchanged.
- A walker pinned by the crowd now waits a little longer before re-running
  pathfinding, instead of recomputing its route twice a second — another
  periodic hitch.

What was it buying? Heat and battery on paper. In practice the cadence
steps, uneven frame intervals and periodic resizes cost more smoothness
than they saved. Steady limits (fixed tier, pixel-ratio and shadow-size
caps, character culling) now do that job without touching the frame
cadence. A phone may run warmer than before; if it feels hot or slow,
Menu → Graphics quality → Medium/Low settles it in one tap.

### 26 December 2026 (R42) — Mobile map: "Go there now" visible without scrolling

On mobile the full-width map filled the sheet and pushed the destination
bar ("Go there now" / "Clear") below the fold, and drags starting on the
map panned the map instead of scrolling the sheet. The map is now capped
at about a third of the screen height in mobile sheets (centred, zoom
buttons and tapping unchanged), so the bar is on screen the moment a
place is pinned; and touch drags on the city map are no longer captured,
so a vertical swipe belongs to the sheet's scroll while horizontal drags
still pan the map. Desktop panels are unchanged.

### 26 December 2026 (R41) — The conference class is spoken, not mimed

Sanjay at the lectern was gesturing through his slides in complete silence.
He now narrates each slide as it turns while the visitor is in the hall —
in the visitor's chosen language, in his own voice, with lip-sync and
gestures, and as captions when sound is off. Entering mid-slide speaks
that slide; leaving and returning re-speaks it; and the lesson pauses
while Sanjay is chatting with the visitor, a desk panel is open, or Eva
is speaking, resuming at the next slide change.

### 26 December 2026 (R40) — Autopilot thinks: proper lane, vehicle gaps, back-out recovery; traffic never shoves

Autopilot now drives in the traffic lane (the old lane offset left it
straddling the road centre), ends its lookahead just past sharp bends
instead of cutting across their insides into walls, and only accepts
junction crossings whose joining legs run over road or open ground — the
nearest crossing across a building was the "confused which way to go"
aiming through brickwork. It senses vehicles ahead and follows at a gap
(braking early and firmly), yields to crossing traffic, and when wedged —
against a scrape or a car on its line — it backs out a couple of metres,
replots from where it actually is, and carries on (a few times, then hands
back). Boxed in with a vehicle tight behind, it holds still rather than
reversing into it or being shoved forward. Traffic cars likewise no longer
have a "patient" mode that ignored cars ahead and drove through them: they
queue at a bumper gap and creep up gently, and never push through.

### 26 December 2026 (R39) — Enter answers instantly: "Brace yourself" transition, prep behind it

Found why Enter felt like loading even with everything loaded: a plain
white overlay faded over 0.7s from the click (reading as a blank hang),
the first real render — shadow pass, effects targets, HUD mount — landed
right after the click in full view, and Enter fired its audio/AI starts
synchronously before the first frame. Now the click instantly shows a
branded "Brace yourself — Entering the SBI Metaverse Branch…" bar; behind
it the loop presents its first frames and the audio/AI kicks follow a beat
later, out of the way. The cinematic drop starts as the bar fades, so the
descent itself is the first thing seen moving. The white fade is gone
(reduced-motion visitors get a short, static version).

### 26 December 2026 (R38) — Wide touch screens: mini-map lifts clear of the move stick

On tablets, touch laptops and phone desktop-mode (wide windows with touch),
the move stick and the mini-map both anchor to the bottom-left corner, so
the stick sat directly on top of the map. The stick keeps its exact place;
while it is on screen the mini-map now lifts above it and drops back when
the stick goes (view modes without a stick). In narrower wide windows the
touch actions at bottom-right also crowd the view switcher, which then
shows icons only, as it already did beside an open panel.

### 25 December 2026 (R37) — Cinematic drop back everywhere; desktop map/navigation overlap fixed

The opening drop plays on phones again as well as desktop: since R36 every
model and shader is loaded and warmed before Enter, the descent has no
decoding left to hitch on (a reduced-motion preference still lands the
visitor directly). On desktop, the centred bottom bars — the View-mode
switcher and the place hint — could slide over the bottom-left mini-map in
narrower windows, and beside an open panel (Map, avatar, practice) the
re-centring only applied up to 1340px. Now the bars keep their left edge
clear of the mini-map in narrow windows (their centre simply stops moving
left below ~876px, so wide windows are untouched), and beside any open
panel they re-centre in the free space at every desktop width, capped to
that space, while the mini-map rests until the panel closes.

### 25 December 2026 (R36) — No graphics pop-ups; everything loads up front, no deferral logic

Automatic graphics changes (and the low-battery frame saving) no longer pop
anything up over the scene — they happen silently. All the idle-wait and
settling-pause loading logic is removed: people, street cars and trees,
luxury cars, boats, distant trees, birdsong and shader warm-up now load
straight through at boot, and the Enter button stays on "Preparing the
branch…" until they finish (with a one-minute failsafe so a hung download
can never strand anyone on the card). The pass of the card takes longer;
in exchange the visit itself starts with nothing left to decode, so the
opening freezing is gone rather than rescheduled. Normal shadow cadence
applies from the first frame again.

### 25 December 2026 (R35) — Opening freezes: the deferral retuned honestly

The background-loading deferrals were meant to keep the boot and Enter
moments hitch-free, but model decoding blocks the main thread whenever it
runs — so the hitches landed in the opening session instead, in bursts,
with the crowd decoding two or three characters in parallel on phones.
Now: phones skip the cinematic drop entirely (it is pure cost there); the
crowd no longer starts at Enter at all, but follows one model at a time
with settled frames between decodes, after a couple of calm seconds past
the landing; luxury cars and boats likewise pause between models; the
shadow pass refreshes seldom through the drop and the first twenty
seconds; nearby crowd poses update at 30 Hz instead of every frame; and
the follow camera's second collision raycast runs only when needed.

### 25 December 2026 (R34) — Umbrellas actually held; no more standing on water at the pier

The umbrella pole now sits in the gripping right hand (the arm takes the
hold pose, and the pole follows the hand's grip point with a gentle stride
sway) instead of hovering beside a freely swinging arm; Eva likewise holds
hers while walking and frees the hand when she speaks or points. At the
jetty, the land clamp now ends at the pier deck itself — previously it
allowed a strip metres past the pier head and wider than the deck, where
the land height is a fiction over open water. The boats are moored further
apart again (6 m of open water between the hulls, still a step from the
pier corners), boarding accepts a step across that gap, and leaving a boat
now puts the visitor back on the pier deck rather than out over the water.

### 25 December 2026 (R33) — Ten fixes: prompts, rainbow, opening, trembling, boats, jetty, seating, night birds, umbrellas, a big jet

- "Drive this car" / "Sail this boat" now appear only at touching/stepping
  distance, not whenever a drivable vehicle is nearby.
- The rainbow is rebuilt as a per-pixel spectrum shader (distinct bands,
  soft edges) instead of a single-segment ring that read as a flat red strip.
- The opening drop is shorter and lower, the crowd now loads after it lands
  instead of decoding model-by-model through the descent, and shadow
  refreshes are thinned while it plays.
- Driving is steadied: gentler suspension rates, a low-passed acceleration
  squat, and frame-rate-independent camera damping.
- Both boats are properly available (moorings separated so their hulls no
  longer overlap at the pier head), and boats can no longer clip through the
  low sea bridge — they slide along its side.
- The promenade railing now has a gate where the jetty meets it; no more
  jumping the rail to reach the boats.
- Seated at a helm, the skipper eases into the seat, rides the boat's pitch
  and roll, and keeps a hand forward on the wheel.
- No birds fly at night. In rain, everyone outdoors — crowd, pedestrians,
  guards, and Eva — raises an umbrella that leans into their stride.
- A fifth, much bigger airliner crosses low and close (about twice the size,
  a fifth of the height) for a cinematic pass over the branch.

### 25 December 2026 (R32) — Service-worker hash now really tracks the code

Includes the R31 fixes below. One correction to R30: the bundle was hashed
through asset entries only, but at that build stage the JavaScript still
sits in chunk entries (it is inlined into the page afterwards), so the
worker version still did not change between releases — the always-revalidate
shell fetch was what carried updates in the meantime. The hash now includes
the chunks as well, and a rebuilt worker is verified different before shipping.

### 25 December 2026 (R31) — The black stripes under the Urus gone; Autopilot runs each car at its own pace

The Urus's deck was a separate asphalt pad drawn at exactly the same height
as the plaza paving beneath it, so the two surfaces fought pixel by pixel —
the travelling black-and-white teeth under that car, worst in motion. The
car park now simply runs south to include the deck (one asphalt rect, no
pad underneath), and the simple cars' soft shadow decal now hides away with
the rest of the fallback when a real street model lands, instead of doubling
the shadow under it. Autopilot also drops its old universal speed cap
(47 km/h for every car): cruising speed now follows the driven car's own
top speed — a supercar on a long straight now reaches well past 130 km/h in
testing — while braking-distance profiles for bends and the finish keep it
in control, and short hops out of a parking bay stay gentle.

### 25 December 2026 (R30) — Updates actually reach phones: service-worker version fixed

R26–R29 were deployed correctly, but phones kept serving the old build: the
service-worker version was a hash of the template and the model/icon files
only, so code-only releases left `sw.js` byte-identical and browsers never
updated the worker (the shell fetch also honoured the server's 10-minute
HTTP cache). The version hash now covers the built bundle as well — every
release changes it — the shell and AI worker are fetched with
`cache: "no-cache"`, registration calls `update()` on load to beat the
24-hour check throttle, and the menu shows the running version ("Version
R30") so it is obvious which build a device is on.

### 25 December 2026 (R29) — Eva no longer stranded on the ramp; car shadow stripes steadied

A leftover boot line from before Eva had a desk was still teleporting her to
the old ramp greeting spot at startup — with her seated flag set, so she sat
in mid-air outside the entrance and never went home. The line is gone, and
the guide now self-heals besides: if she is ever moved away from her chair
while she believes she is seated, she stands and walks back to her desk
(covered by a new test). The striped glitch that travelled under moving cars
was their contact-shadow decal z-fighting the asphalt at glancing angles:
the decal now floats 5–6 cm above the ground with a stronger polygon offset,
furniture AO quads likewise lifted, and the shadow normal bias raised slightly
so the sun shadow itself does not band either.

### 25 December 2026 (R28) — Smoother decals and shadows; calmer resolution easing

The dark patch that glitched under parked cars came from their contact-shadow
decals: a 64×128 gradient stretched over 5.4 m, seen edge-on. The car and
furniture decals are now 256 px, softer, and anisotropic, and the sun's
shadow camera tightened from 96 m to 72 m so its texels are ~7 cm instead of
~9 cm on phones. The camera's near plane also moved from 6 cm to 10 cm,
which steadies depth precision (and those decals) at distance. Eva's desk
stays where R26 put it; a spot closer to the door was tested and rejected
because the brochure rack seals its way out of the navigation grid.

Two smoothness fixes for reported sticking: dynamic resolution now eases in
smaller steps at longer intervals (2.5 s, 5% at a time, only below 47 fps) —
each pixel-ratio change reallocates render targets, and doing that every
1.5 s hitched on some phones — and the 30 fps stillness cap now engages
after 2.5 s rather than 1.5 s so brief pauses do not toggle the rate.

### 25 December 2026 (R27) — No more forced fullscreen; battery-aware pacing; dynamic resolution

The app no longer asks the browser for fullscreen — not on Enter, not on the
first touch, not for the 360° view. Fullscreen transitions resize the canvas
in steps, and that churn was feeding the lag and the portrait/landscape
black screens. The branch simply fills whatever window it is given.

On the optimisation checklist (LOD, instancing, texture shrinking, shadow
throttling and spawn/despawn culling were already in place), two additions:
when the battery falls to 20% and is not charging, the frame cap drops to
30 fps everywhere until it is plugged in (with a toast to say so); and
Auto quality now scales the pixel ratio smoothly *inside* each tier —
shedding a few percent at a time when the frame rate sags and earning them
back when it recovers — instead of only jumping between whole tiers. A fixed
quality choice is still honoured exactly.

### 25 December 2026 (R26) — Meet Eva at her desk; High looks high again; cooler rendering

The guide is renamed **Eva** (tag, chat, voice and AI persona included) and
she no longer greets you on entry or walks beside you by default. She sits at
her own desk just inside the entrance — there is even a "Guide Desk" stop on
the map — and only rises when you call her: opening a chat question, pressing
the company switch, waving at her, starting the tour or asking her to walk you
somewhere. She greets you when she reaches you, and “wait here” (or stopping
the tour) sends her back to her desk. A returning visit also starts with her
at the desk, unless a tour was running when she left.

Graphics: a phone-cooling change had quietly switched off anti-aliasing and
the soft-shading/glow finish even at High quality, which is why High no
longer looked as it first did. Both are restored at High on every device;
Auto still steps down before a phone struggles (now below 38 fps, back up at
47). The render loop also caps its rate — 60 fps while moving, 30 fps while
standing still, never the 90/120 Hz your screen allows — which is the single
biggest saver of phone heat and battery with no visible loss.

### 25 December 2026 (R25) — Startup: everything non-essential queues behind idle time

The boot burst is now just the world build and the two lead characters.
Street cars and trees join the crowd, distant trees, supercars and boats in
the idle queue (the simple fallback cars and trees stand in until the real
ones land a few seconds later). While the opening card is up — the render
loop deliberately draws nothing behind it — the app now warms the graphics
pipeline in idle time: shaders compile and world textures upload ahead of
Enter, so tapping Enter no longer hitches on hundreds of first-frame compiles
and uploads. (The touch controls are unchanged in this release.)

### 25 December 2026 (R24) — Sharper picture restored, steadier cars, no black first paint, notice board off the stair door

Why phones stopped looking high-resolution: the pixel-ratio caps were tuned
down for cooling and a saved High choice was silently demoted at boot. High
now applies at up to 1.5x on phones (with smaller shadows, and only reached in
Auto with frame-rate headroom), Medium renders at 1.35x on phones, and a saved
High is respected. Car trembling at speed is reduced three ways: model
textures now use maximum anisotropic filtering (roof panels no longer crawl at
grazing angles), the sun's shadow normal bias is raised for the shadow
camera's texel size (less acne shimmer on moving bodywork), and luxury wheel
spin wraps every revolution. A first visit no longer opens on a black page:
the HTML paints a branded loading card instantly, before the script arrives.
In the branch, the notice board hung flat across the fire-staircase door; it
now sits on the same wall south of the water cooler, clear of the doorway.

(The touch-control redesign — brake/accelerator pedals while driving, and a
new home for the corner buttons — is designed and awaiting approval.)

### 25 December 2026 (R23) — People load in sequence, seated skipper, steering fixed, landscape steadied

Opening the branch no longer decodes all eleven characters at once: Riya and
your avatar load first, and the crowd follows when the browser is idle or the
moment you tap Enter. On the water the skipper now sits at the helm (hands to
the wheel, head turning with the steer) instead of standing frozen on deck,
and the boat answers the stick the right way round — pushing right turns the
bow right, as cars already did. Seated drivers sink a little in the low
supercars (F40, SF90, Revuelto, Artura) so their heads stay under the roof
instead of poking through the glass; the tall Urus and the open Elva are
unchanged. In the city map the picked-place bar with its "Go there now"
button now sticks to the bottom of the sheet, reachable even though the map
captures drags to pan itself. Landscape is steadied: the canvas refits on
orientation changes once settled, and the panel frustum is sized from the
canvas rather than the window, which settle at different moments after a
rotation — a mismatch that could leave a black picture. Cooling: Auto quality
now steps down after ~3 s of grace instead of 6, and the recorded birdsong
fetches the robin first with the blackbird waiting for an idle moment.

### 25 December 2026 (R22, cleanup) — Workspace and boot loads trimmed

Baseline clean-up before further improvements. The first-visit service worker
no longer precaches the ~12 MB of people and street models (it fetched them a
second time, in parallel with the app itself); only the shell — page, welcome
art, the Latin font, icons and manifest, about 0.5 MB — is cached at install,
and models enter the cache on first use as before. The distant-tree
photographs, the seven real supercars and the boats now wait for an idle
moment instead of loading in the same breath as the people and street cars
everyone sees first, so entering never competes with background decoding.
Removed dead files: the one-shot `publish.sh` repo creator and an unreferenced
maskable icon SVG.

### 25 December 2026 (R21, hotfix) — No more black screen on entering

Two safeguards after reports of a black screen right after tapping Enter:
the renderer no longer accepts a 0×0 size mid-transition (entering fullscreen
could momentarily report an empty box and leave a black canvas), and the seven
real supercars and the boats now load strictly one at a time, after the street
cars and trees — decoding them all at once could exhaust a phone's graphics
memory and lose the picture.

### 25 December 2026 (R20) — Real supercars & boats to sail, true fullscreen, a proper Start Over

- **Real cars, at last:** the Luxury Collection now holds proper models of the Ferrari SF90 XX,
  Lamborghini Revuelto, McLaren Elva, McLaren Artura, Lamborghini Estoque and Urus, and the
  Ferrari F40 (CC BY 4.0, credited in the app). They load after the branch is already open,
  painted as their makers finished them; the touchscreen panel still repaints them.
- **Boats you can sail:** a wooden jetty on the west beach (walk out along it) with a sport
  cruiser motor yacht and a catamaran sailboat moored either side. Step aboard, sail the bay under
  the sea bridge and out to sea marks — the Bridge Tower, the Mid-Bay buoy, Sunset Point, the
  Far Horizon — each paying rupees into your purse (shown while aboard), with a fair-wind bonus
  every 750 metres. Press E to step ashore back at the jetty.
- **Speed lives in the car:** the separate HUD speed pill is gone. In first-person view the
  dashboard now shows two dials and a digital km/h readout, scaled to each car's top speed.
- **True fullscreen:** tapping Enter asks the browser for real fullscreen (with the system
  bars hidden); if it is refused, the next touch on the world asks again. The status-bar
  colour now matches the world instead of showing white.
- **Start Over means start over:** parked cars return to their bays in their first paint,
  traffic to its starting points, boats to their moorings, people to their posts, and the
  lights to the start of their cycle — not just a trip back to the opening screen.
- **Bridge stays land at the edges:** the cable-stayed bridge's stays now fan from the towers
  down to the parapets instead of meeting the middle of the road.
- **Real birdsong:** distant birds are now recordings (American robin; common blackbird)
  played softly through a distance muffle, instead of synthesized chirps.

### 25 December 2026 (later still) — Full-screen world, the Luxury Collection, Autopilot to anywhere, rainbow in the rain

- **Edge to edge, like a real app:** the world now fills the whole screen with no white
  bars top or bottom — the page is pinned to the phone's dynamic viewport and the system
  bars go dark, so only the metaverse is visible.
- **Voices of birds from far away:** layered, panned birdsong now drifts in from across
  the grounds every few seconds outdoors — a small flock calling far off, not one chirp
  beside you.
- **The Luxury Collection:** seven hand-built supercars in gold-lined bays in the west
  car park (with their own board; the Nocturne Phantom stands on its own deck pad): Montecarlo V16,
  Aurelion GT-R S, Vantara Spyder, Solenne E-GT, Oberon Limousine, Argento Freccia and
  Nocturne Phantom — 97 to 148 km/h, with real mirrors, spoilers and showroom blurbs.
- **Tesla-style controls in the driver's seat:** sitting in a luxury car brings up a
  touch panel with the car's name, blurb and specs, a paint-colour change button, and
  Autopilot destinations.
- **Pick a place on the map and just arrive:** tap a destination in the city map and
  the car drives itself there — backing out of its bay, following the roads, waiting
  for people and traffic, announcing "Arrived". Touch any driving control and you are
  instantly back behind the wheel. On foot, the same tap makes your avatar walk there
  by itself — no manual navigation. Inside the branch it still walks you out first.
- **Rainbow:** when it rains by day or at sunset, a double rainbow arcs across the sky
  opposite the sun and fades gently in and out with the showers.


### 25 December 2026 (later still) — Menu graphics, calmer HUD, luxury SUV, fuller wardrobes

- **Graphics quality** now sits at the very top of the main menu as Auto / High / Medium /
  Low pills — no more digging through Help and settings (which keeps a small signpost).
- The phone HUD is smaller and glassier: 36 px translucent buttons, tighter spacing, and
  proper room for the SBI Metaverse logo, which no longer gets squeezed.
- **Quiet indoors:** traffic murmur, jet sound and surf all drop away the moment you step
  inside the branch, and only come back when you step out.
- A midnight **Luxury SUV** stands in the far parking row (the parking is now signed at
  both ends, with a board by its row). It pulls away faster and tops out around 97 km/h.
  Striking anything at speed lands with a proper thud, scaled to the hit, and waiting
  drivers honk sooner when you get in their way.
- **Staff voices fixed:** long answers are now read sentence by sentence, so a phone
  voice no longer vanishes after a word or two, and the whole answer is heard.
- Faint birdsong from far across the grounds drifts in now and then when you are outdoors.
- Three more people join "Your avatar" — a businesswoman and two security guards (14 in
  all) — plus character presets (The Banker, The Executive, The Doctor, The Guard, The
  Student and The Successor), maroon, peach and silver tops, and burgundy and white
  bottoms.
- Credit reads: **Developed by Krishna Yadav, Successor of Doctor Doom.**
- The opening screen is now a frosted-glass card floating over our own bridge at sunset
  (captured inside the metaverse), carrying the wide branch photograph, a gold Enter
  button and a hairline loading bar — minimal, premium and gold, with nothing else
  competing for attention.

### 25 December 2026 (later still) — Sea waves, proper birds, four planes, automatic graphics

- A gentle surf sound rises and falls near the shore and fades inland — soft brown noise
  swelling like lines of waves rolling in, hushed inside the branch.
- The flat sky-birds are now modelled birds with plump bodies, heads, beaks, fanned tails
  and two-panel wings that beat at the shoulder; the seagulls over the bay share the model.
- Graphics gains an **Auto** mode: computers start at High, phones at Medium, and Auto then
  follows the frame rate — down if the device struggles, back up when it has headroom.
- Two quick buttons in the top corner (and in the menu) switch the floating place-name
  tags and the words floating above Riya on and off whenever you like.
- Two more airliners join the sky — four in all, each on its own route, with better-shaped
  swept wings, winglets, engine nacelles, a blue tail fin and a window band.
- The start screen now carries its developer credit, and nothing renders behind that
  screen any more, so an idle phone stays cool while you read it.

### 25 December 2026 (later still) — Visible aeroplanes, bird song and seagulls

- Aeroplanes now appear much closer (about 1.5 km instead of 3.6 km), lower and larger, and
  pass more often — you should actually see them crossing, with their trail, not just hear
  the faint jet sound from the ground.
- Birds chirp outside the branch: short synthesized songs drift in while you are outdoors.
- Seagulls circle over the bay and low along the shore, gliding between wingbeats; near the
  water you may also hear an occasional gull's cry.

### 25 December 2026 (later) — Cooler phones, tidier tags, busier sky

- Phones start at Medium graphics instead of High, shadow maps refresh a few times a
  second instead of every frame, and a device that stays slow steps its quality down by
  itself (kept, and announced with a toast) so it stops heating up.
- Branch place tags no longer float through the glass: they show only while you are inside
  the branch, and a new Help and settings switch turns all place tags off.
- Birds now fly real circuits — five flocks (sea front, avenue, north towers, sea bridge,
  eastern town) plus small birds flying palm to palm along the shore — instead of hanging
  in one corner of the sky.
- Aeroplanes pass more often and a little closer, with a faint jet sound that swells as
  one crosses overhead.

### 25 December 2026 — Polished icon, dynamic voices, smarter people, living city

- New app icon: navy and gold bank front, more modern and classy.
- The small white circle in the centre of the screen is gone.
- Riya's words above her head show only while she speaks, then disappear at once.
- Staff and visitors look at you when they say hello or answer. Their hands follow the
  words: namaste or a wave for greetings, pointing at a form or a direction, offering a
  card or paper, counting notes and stamping papers at the desk. Their lips keep moving
  until the line ends, in English, Hindi and Marathi.
- If you close a staff chat panel, the answer keeps speaking. It stops if you walk away
  or clearly turn away.
- Announcements play only while you are inside the branch premises.
- All voices are now generated on your device, matched to the language and the person
  speaking — every answer, prepared or free-form, in the same voice. Nothing is downloaded
  for speech, and the site is about 20 MB lighter.
- Clouds are puffier and shaded by the sun. Three flocks of birds circle the city, there
  are more cars on the roads, and a passing car's sound rises and falls as it crosses you.
- Your avatar now stays in the exact spot and facing you left it in; turning the camera
  does not turn the person, and the facing is remembered between visits.

### 24 December 2026 — A living branch

- Richer hall materials and light, a grand entrance with welcome screen, plants and a
  greeting guard, and a premium lounge upstairs with a relationship manager.
- A short cinematic arrival, a working branch (tokens, waiting, counters), driving your
  own car anywhere in the city, a city map, traffic that follows the rules, and aeroplanes
  passing high overhead.
- Entered in avatar view; four view modes (Avatar, POV, Cinema, Orbit) under one button.

## Why it exists

Many people find a branch confusing: which counter, which slip, what to ask, and whom to
trust on the phone. Here they can make every mistake for free. Three rules shape the app:

1. **Nothing is forced.** There is no fixed route. A visitor can wander, talk, sit, play a
   mission or only look at the sea. A complete step-by-step counter visit was left out of
   the 3D world on purpose, to keep it flexible.
2. **Nothing needs an account or a server.** It is a static site. What a visitor does stays
   on their own device.
3. **Safety answers are never improvised.** Questions about fraud, lost cards, PINs and EMI
   always get a prepared answer, also when a real AI model is switched on.

## Features

### The branch

- **Ground floor:** reception, token machine, counters 1 to 5, desks for accounts, loans,
  customer service, insurance and YONO, ATMs, cash deposit machine, kiosks, passbook
  printer, writing desk, leaflet stands, water cooler, lounges, washrooms, cash office and
  vault.
- **First floor:** a premium lounge with a coffee machine and a window to the sea, a foreign
  exchange desk, a practice table with tablets, an open class about safe banking, three
  relationship managers, the branch manager, operations, loan processing and washrooms. Lifts
  and stairs lead up.
- **The entrance:** a guard who welcomes you, a wooden wall behind reception, a large welcome
  screen and plants. Polished stone reflects the hall, and by day a patch of sunlight from the
  roof window moves slowly across the floor.
- **A working branch:** customers take a token, sit down, go to the counter when they are
  called, and leave. Staff type, stamp papers and count notes.
- **Private rooms** stay shut until Riya gives permission or the guided tour goes there.
- **Digital help screen** in the hall that can be touched or typed on.
- **Solid world:** walls, furniture, people, trees, railings and moving cars stop you.

### Your own avatar

- Eleven people, thirteen choices for the top, and nine for the trousers or skirt, plus a
  "Surprise" button.
- Your name appears to friends, in the welcome when you come back, and on paper slips.
- While you choose, the camera turns round so that you see yourself from the front, standing
  or seated. Friends see the change at once.
- **Sitting:** any free chair, sofa or bench asks before you sit down. From one chair to
  another you get up first, then sit on the new one. **Greeting:** people you greet answer you.
  Waving works standing or seated: from a chair you stay seated, raise your hand and say hi.

### Things to pick up and use

- **Water cooler:** take a paper cup. It holds three sips, and the level goes down.
- **Leaflet stands:** four leaflets, about safe banking, savings, home loans and family
  insurance. Read one, carry it with you or put it back.
- **Writing desk:** fill in a pay-in or withdrawal slip with name, account number, amount in
  figures and in words, and a signature. Mistakes are explained. Hand the slip over at
  counter 2 (deposit) or counter 1 (withdrawal), and the practice balance changes.
- What you hold is visible in your hand, and a bar at the top offers to drink or read.

### Staff who talk

- Everybody at a desk has a name, a voice and answers about their own work: nominations,
  PAN and cash, torn notes, loan papers, credit scores, lockers, insurance and more.
- You can tap a suggested question or type your own. If it belongs to another desk, they
  send you there and can walk you to it.
- The answers are written in advance and work without a connection.

### Cars and the city

- **Drive:** walk up to a car in the car park left of the building and press `E`, or tap
  **Drive this car**. A car you placed yourself under My models can be driven too. All views work at the
  wheel. Keep left and stop at red: a note tells you when you did not.
- **Other drivers** keep left, keep their distance, stop at red lights and let people cross.
- **Now and then** an airplane passes high above.
- **City map:** the second tab of the map shows the streets beyond the branch. Mark a place and
  drive there, or go there at once.

### Voices

- Riya, the staff and the announcements speak with voices generated on the device: every line,
  prepared or free-form, uses a voice matched to the language and to the person speaking.
  Announcements are only heard while you are on the branch premises.
- Announcements have a switch of their own in the menu.

### Map

- A small map on larger screens shows both floors, you, Riya, your friends and the route.
- The full map has 37 places. Tap one, or any free floor, and you walk there around the
  furniture, through doors and by lift. Any step of your own ends the walk.
- For a private room the map says so and offers to ask for permission.

### Riya, the guide

- She answers in English, Hindi or Marathi, by text or voice, and can walk you to places.
- She walks along in customer areas, waits outside private rooms, waits when you fall behind
  on the way, and stays where she is when you say "wait here".
- By default her answers are matched on the device. For open questions you can add a real
  model: your own free Google AI key, kept in your browser, or Qwen3.5 2B running on your
  computer's graphics card.
- A guided tour shows both floors.

### Practice banking

- Counter visit, ATM, cash deposit machine, kiosk, account opening with a sample passbook,
  and a loan calculator with EMI.
- Three safety missions: withdraw ₹500 safely, spot a fake bank call, and block a lost card.
  Finishing them earns a practice certificate.
- WhatsApp banking: a practice chat with a code, balance, mini statement and a fake message
  to spot. A second tab opens SBI's own WhatsApp chat or the missed call number for the real
  balance. That answer stays on your phone; this site never sees it.

### Visiting together

- Up to six people share one visit through a link. They see each other walk, sit, wave and
  chat, each with their own avatar and name.

### The world outside

- Day, sunset, night and rain. A sea with a bridge, a skyline and a curved horizon.
- **Trees:** the ones you can get close to are full 3D models. Palms along the promenade have
  a curved, ringed trunk and real leaf outlines. Trees further away are pictures of the same
  models taken from eight sides and three heights, so they keep their shape from the street,
  from a window and from the air.
- Moving cars, street lamps, shops and buildings with lit windows at night.

### Comfort and access

- **Come back later:** after a while in the background, the visit goes on where it stopped,
  with the same place, seat and conversation. Once the app is closed, it opens on the start
  screen, which offers to continue.
- Larger text, captions and a simple mode under Help and settings.
- A layout made for phones, upright or sideways, with thumb controls.
- Installable: Chrome on Android offers **Install app**; on iPhone use **Share, Add to Home
  Screen**. After the first full load it also opens offline.
- VR headset mode, and a phone mode in which you look around by moving the phone.
- **My models:** place your own `.glb` or `.gltf` file in the branch.
- Graphics quality starts at High on computers and Medium on phones. Help and settings has
  all three tiers, your choice stays, and a device that cannot hold its frame rate steps
  down one tier by itself so it does not heat up.
- Floating place tags show only on the side of the glass you are standing on: branch tags
  inside the branch, street tags outside. They can be switched off in Help and settings.

## Controls

| Action | Computer | Phone |
| --- | --- | --- |
| Walk, run, jump | `W` `A` `S` `D`, `Shift`, `Space` | Left thumb, run and jump buttons |
| Look around | Click the scene, then move the mouse | Drag; pinch to zoom |
| Use, sit, talk | `E` or click | Tap, or the hand button |
| Drink or read what you hold | `F` | The bar at the top |
| Wave | `H` | Waving hand button |
| Map | `M` | Map button |
| Ask Riya | `G` | Speech bubble |
| Practice banking | `B` | Menu |
| Day, sunset, night | `N` | Menu |
| Drive, steer, brake | `W` `S`, `A` `D`, `Space` | Left thumb, brake button |
| Get into or out of a car | `E` | Tap the note, or the hand button |
| Horn | `H` | Horn button |
| View mode: avatar, POV, film, from outside | `1` `2` `3` `4` | Menu |
| Close, stop walking | `Esc` | Close or Stop button |

## Privacy

- Practice balance, avatar, slips, conversation and position are kept in the browser's own
  storage. A cookie that ends with the browser notes only that a
  visit is open. **Start over** in the menu goes back to the start screen.
- Typed questions are not sent anywhere unless you add your own Google AI key; then they go
  to Google. The other model runs entirely on your computer.
- Voice input uses the browser's own speech service, which may work online.
- In a shared visit the browsers connect directly; public relays only introduce them, and
  each person's network address is visible to the others' browsers.
- Models you place are read on your device and never uploaded.

## How it is built

React 19, three.js 0.170, Tailwind CSS 4 and Vite 7. There is no backend and there are no
built-in keys. The building, its materials and most scenery are made in code.

| Folder | What is in it |
| --- | --- |
| `src/App.tsx` | The engine loop, input, camera, toolbar, menus and panels |
| `src/index.css` | The design system: white panels, one blue, dark panels at night (`.is-night`) |
| `src/bank/` | Practice banking, Riya's prepared answers (`riya.ts`), staff answers (`staff.ts`), leaflets, slips |
| `src/sbi/` | The 3D world and everything that moves in it |
| `src/ai/` | The optional AI models and the facts they are given |
| `src/together/` | Shared visits: messages, friends, panel |
| `src/components/` | Phone controls, avatar panel, map, own models, install button |
| `qa/` | Tests; see `qa/README.md` |
| `tools/` | Scripts that made the portraits, the clothes mask and the distant trees |

Files worth knowing in `src/sbi/`:

- `world.ts` builds the branch and lists every place (`hotspots`); `places.ts` puts them on
  the map; `nav.ts` finds routes; `autowalk.ts` walks them for the visitor.
- `player.ts`, `avatar.ts`, `look.ts` (people and clothes), `limbs.ts` (arm poses) and
  `held.ts` (cup, leaflet, slip) are the visitor.
- `guide.ts` and `manners.ts` are Riya; `npcs.ts` is staff and visitors.
- `horizon.ts` (sea, skyline, sky), `street.ts`, `city.ts`, `palms.ts` and `farTrees.ts` are
  outdoors; `rooms.ts`, `facade.ts` and `effects.ts` are light, outer walls and finish.
- `entrance.ts` and `upstairs.ts` build the entrance and the first floor.
- `roads.ts` knows the streets; `traffic.ts` drives the other cars, `drive.ts` the visitor's;
  `planes.ts` and `cityplan.ts` are the airplanes and the city map.
- `voices.ts` names the voices; `audio.ts` matches each line to a device voice by language
  and gender, so new texts speak at once with nothing to record or download.
- `chairs.ts` takes the visitor from one chair to another.
- `lean.ts` lowers the load on weak devices; `quality.ts` applies the chosen graphics quality.

**To add a leaflet**, add an entry to `src/bank/leaflets.ts`. **To add a question for staff**,
add it to that job in `src/bank/staff.ts`. Both need the three languages. **To add a place to
the map**, add its hotspot id to `src/sbi/places.ts`; `qa/walk.test.ts` checks that people can
walk there.

The people are licensed, rigged Microsoft Rocketbox models with captured movements, served
with the site. A file that does not load never blocks entry; a Retry button appears. For a
new person keep Rocketbox's forward direction (+Z), metric size and bone names.

## Run, test and publish

```bash
npm install
npm run dev       # development
npm run build     # production build in dist/
npm run preview   # look at the production build
```

- Publish the **whole `dist/` folder**, including `models/`. Headset mode and installing need
  HTTPS or localhost.
- `.github/workflows/pages.yml` builds and publishes on every push to `main`.
- `vite.config.ts` writes `dist/sw.js` from `src/sw.js`, for offline use.

## How it grew

1. **First version:** the branch with GitHub Pages publishing.
2. **Installable**, with offline support.
3. **Phones first:** new touch layout, realistic cars and trees, a help screen that works.
4. **A real outside and real tasks:** sea, skyline, sunset and rain; practice banking and
   safety missions; Riya in Hindi and Marathi; captions, larger text and simple mode.
5. **Together and smarter:** shared visits, optional AI models, richer walls and light.
6. **New look:** one typeface, one blue, clear icons, fewer buttons, new start screen.
7. **A world that behaves:** visits that continue, solid objects, sitting, greeting, and a
   Riya who knows when to follow and when to wait.
8. **More to do:** your own avatar, things to pick up, staff who talk, the map, greeting from
   a chair, and natural trees all the way to the horizon.
9. **WhatsApp banking:** practise the chat, then open the real one. Steadier people on the
   street, chairs that ask first, and a graphics quality that stays as chosen.
10. **A living branch:** new entrance, light and first floor, customers who come and go, natural
    voices for every answer, cars to drive, traffic with rules, and a map of the city.

## Known limits

- Shared visits do not connect on some office and mobile networks.
- The model that runs on your own computer needs a recent graphics card and a large download.
- Speech input, and the voice for free-form answers, depend on the browser; Marathi and Hindi
  are missing on some devices.
- Prepared answers follow public rules as known in December 2026. Always check with a branch.

## Credits

- **Developed by:** Krishna Yadav, Successor of Doctor Doom.
- **People and movements:** Microsoft Rocketbox Avatar Library (MIT), converted with
  rocketbox-threejs (MIT). See `public/models/people/CREDITS.txt`.
- **Cars:** "Generic passenger car pack" by Comrade1280 (CC BY 4.0), adapted.
- **Trees:** made with EZ-Tree by Daniel Greenheck (MIT), bark from Poly Haven (CC0). The palms
  are our own, with an AI-generated leaf picture. See `public/models/street/CREDITS.txt`.
- **Typeface:** [Anek](https://github.com/EkType/Anek) by Ek Type (SIL Open Font License 1.1,
  `public/fonts/OFL.txt`). **Icons:** [Phosphor](https://phosphoricons.com) (MIT).
- **Shared visits:** [Trystero](https://github.com/dmotz/trystero) (MIT). **AI on your
  computer:** [WebLLM](https://github.com/mlc-ai/web-llm) with Qwen3.5 2B (Apache 2.0).
