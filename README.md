# SBI Metaverse Branch

Run `npm install` then `npm run dev` for development, or `npm run build` and
`npm run preview` for a production preview. Publish the **entire `dist/` folder**
to a static host, including `models/people/`. The walkthrough and its character
assets load over HTTP(S); WebXR headset mode requires a secure context (HTTPS
or localhost) and a compatible headset/browser.

## What you can do

- Walk a two-storey branch by day, at sunset, at night or in the rain, with a sea and
  city view that runs down to a curved horizon.
- Practise banking with pretend money: withdraw at a counter or ATM, deposit cash, open
  an account, update a passbook and work out a loan EMI.
- Play three safety missions and earn a practice certificate.
- Sit on any free chair, sofa or bench, greet people and wave. Walls, furniture, trees and
  moving cars are solid.
- Leave and come back: the visit is kept on the device and goes on where it stopped.
- Riya walks along in the customer areas, waits outside private rooms and the branch, and
  stays behind when you ask her to.
- Ask Riya in English, Hindi or Marathi. By default her answers are matched on the device
  and nothing typed is sent anywhere. Voice input uses the browser's own speech service.
- Give Riya a real AI model, with no server of ours: either your own free Google AI key,
  kept in your browser, or Qwen3.5 2B running on your computer's graphics card. Questions
  about fraud, lost cards, PINs and EMI always get the prepared answer.
- Visit with up to five friends by sharing a link: see each other walk, chat and wave.
  Browsers connect directly; public relays only introduce them. Some office and mobile
  networks block this.
- Turn on larger text, captions or simple mode in Help.

Practice code is in `src/bank/`, scenery in `src/sbi/horizon.ts`, indoor light in
`src/sbi/rooms.ts`, outer walls in `src/sbi/facade.ts`, picture finishing in
`src/sbi/effects.ts`, AI in `src/ai/`, shared visits in `src/together/`.

## Look and feel

The design system is `src/index.css`: white panels, one blue, and dark panels at night
(`.is-night`). Text is set in [Anek](https://github.com/EkType/Anek) (SIL Open Font License
1.1, licence in `public/fonts/OFL.txt`), which covers English, Hindi and Marathi. Icons are
from [Phosphor](https://phosphoricons.com) (MIT), copied into `src/sbi/icons.ts`. The
start screen picture is a still from the app itself.

## Character Assets

The guide, player, staff, security and visitors use licensed, rigged Microsoft
Rocketbox GLBs with shared captured animations. They are served locally with no
account or external runtime download. The cast and clip selection are defined
in `src/sbi/avatar.ts`. Models are loaded once per scene and cloned with unique
skeleton poses and shared textures and geometry. An unavailable file does not
block entry; the branch provides a Retry control rather than drawing a dummy.

See `public/models/people/CREDITS.txt` for source versions, attribution and license
files. For a new cast model, preserve Rocketbox's +Z forward alignment, metric
scale and skeleton names when exporting the GLB.

## GitHub Pages

`.github/workflows/pages.yml` builds and publishes the app on every push to `main`.
Unofficial demo: not affiliated with or endorsed by State Bank of India.

## Install on a phone

The site is an installable web app. Android (Chrome): tap **Install app** on the start
screen. iPhone (Safari): **Share → Add to Home Screen**. After the first full load it
also opens offline. `vite.config.ts` builds `dist/sw.js` from `src/sw.js`.
