// Copy the web build (dist/) into the Android wrapper's assets (www/).
// Run after `npm run build`:  node tools/sync-android-assets.mjs
// The destination is generated output only — it is git-ignored and rebuilt
// by CI (.github/workflows/build-apk.yml) on every APK build.
import { cpSync, existsSync, rmSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const target = path.join(root, "android", "app", "src", "main", "assets", "www");

if (!existsSync(path.join(dist, "index.html"))) {
  console.error("dist/index.html not found — run `npm run build` first.");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(dist, target, { recursive: true });
console.log(`synced ${path.relative(root, dist)}/ -> ${path.relative(root, target)}/`);
