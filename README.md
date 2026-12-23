# SBI Metaverse Branch

Run `npm install` then `npm run dev` for development, or `npm run build` and
`npm run preview` for a production preview. Publish the **entire `dist/` folder**
to a static host, including `models/people/`. The walkthrough and its character
assets load over HTTP(S); WebXR headset mode requires a secure context (HTTPS
or localhost) and a compatible headset/browser.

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
