# QA harness

No test code ships in the build; everything here is development-only.

## Node simulations (no browser)

Run from the project root:

    npm i -D esbuild            # once
    npx esbuild qa/<file>.ts --bundle --platform=node --format=cjs --outfile=/tmp/<file>.cjs
    node -e '<canvas stub>'     # the world builder paints textures through a 2D canvas

- `chat.test.ts` — chat threads: creation, titles, per-thread context, replies pinned to
  the thread they belong to, switching, deletion, limits, persistence round-trip,
  corrupt/foreign storage, duplicate-message suppression. Pure functions, no stub needed.
- `chat.guide.test.ts` — the real `Guide` answers follow-up questions from each thread's
  stored context and switches back correctly. Needs the canvas stub (see `buildWorld`).
- `verify.ts` — A* success rate, guide follow/escort/tour, NPC overlap, crowd spread.
- `bank.test.ts` — practice money, slips, EMI and Eva's prepared answers.
- `open.test.ts` — the saved visit, greetings and shared-visit messages, old and new.
- `seats.test.ts`, `solid.test.ts` — sitting down and getting up; walls, cars and people.
- `crowd.test.ts` — ten minutes of people walking about: nobody trembles or gets stuck.
- `drive.test.ts` — twelve minutes of traffic: no touching, no red lights run; and a car driven around.
- `errands.test.ts` — customers take a token, wait, are served and leave, again and again.
- `manners.test.ts` — where Eva sits at her desk, follows, waits and gives up waiting.
- `r27.test.ts` — graphics tier fixed for the session (no mid-session resizing or frame cadences), no browser fullscreen.
- `r26.test.ts` — Eva's desk-first behaviour: no greeting until called, then she comes; dismissed, she sits back down.
- `walk.test.ts` — walks to every place on the map from several starting points.
- `fixture.ts` — builds a small animated, textured `.glb` used by the upload tests.

## Browser tests (headless Chrome)

    cd qa/browser && npm i puppeteer && cd ../..
    node qa/browser/<file>.cjs      # serves ./dist on a temporary port

- `chatcontext.cjs` — real UI: ask in thread A, start a new conversation, ask in B,
  switch back via the dropdown, confirm transcripts and contexts are separate and restored,
  confirm the guide answers "tell me more" from the active thread's topic, then close the
  chat, switch camera modes, reload the page, and delete a thread.
- `smoke.cjs` — entry, characters, camera modes, keyboard input, asset panel, licence list,
  360° preview, touch joystick and buttons.
- `keyinput.cjs` — keyboard drives the player (long hold for software rendering).
- `joystick.cjs` — on-screen pad sets `joy.f/r` and zeroes on release on a touch device.
- `move.cjs` / `probe.cjs` / `input.cjs` / `loop.cjs` / `mount.cjs` — diagnostics from the
  frame-rate and dead-joystick investigation.
- `cost.cjs` / `cull.cjs` / `framecost.cjs` — scene cost accounting and character LOD.
- `focusprobe.cjs` — chat-field focus vs. keyboard shortcuts.
