import { createHash } from "crypto";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { build } from "esbuild";
import type { OutputBundle } from "rollup";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Writes dist/sw.js from src/sw.js with the list and hash of the files to keep offline.
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    generateBundle(_options: unknown, bundle: OutputBundle) {
      // Every keepable public file, subfolders included (luxury cars, boats,
      // audio, the draco decoder): anything less was never cached and came
      // from the network on every visit.
      const walk = (rel: string): string[] =>
        readdirSync(path.join(__dirname, "public", rel), { withFileTypes: true }).flatMap((entry) =>
          entry.isDirectory() ? walk(`${rel}/${entry.name}`) : [`${rel}/${entry.name}`],
        );
      const files = ["models", "icons", "fonts", "art", "audio", "draco"]
        .flatMap(walk)
        .filter((file) => /\.(glb|png|jpg|webp|woff2|ogg|js|wasm)$/.test(file))
        .concat("manifest.webmanifest")
        .sort();
      // Only the shell is fetched at install time. The models (~35 MB) used
      // to be precached too, so a first visit downloaded them twice — once
      // for the app, once for the cache — while the world was trying to
      // load. They now enter the asset cache the first time they are used
      // (see src/sw.js).
      const precache = [
        "art/welcome.jpg",
        "fonts/anek-latin.woff2",
        "icons/apple-touch-icon.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/icon-maskable-512.png",
        "manifest.webmanifest",
      ].filter((file) => files.includes(file));
      const template = readFileSync(path.join(__dirname, "src/sw.js"), "utf8");
      // Two hashes, two caches (see src/sw.js): the asset hash covers only
      // the public files, so a code-only release keeps the ~35 MB asset
      // cache on the device instead of wiping it with the shell.
      const assetHash = createHash("sha256").update(template);
      for (const file of files) assetHash.update(file).update(readFileSync(path.join(__dirname, "public", file)));
      // The built bundle MUST be in the shell hash: code-only releases otherwise
      // leave sw.js byte-identical, phones never update the worker, and the
      // cached shell keeps serving the old build (R26-R29 went unseen that way).
      // Chunks count, not just assets: the single-file plugin inlines the JS
      // into index.html only afterwards, so at this stage the code still sits
      // in chunk entries (hashing assets alone missed every code change).
      const shellHash = createHash("sha256").update(template);
      for (const f of Object.values(bundle)) {
        shellHash.update(f.fileName);
        if (f.type === "chunk") shellHash.update(f.code);
        else if (f.type === "asset") shellHash.update(f.source);
      }
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template
          .replace("__ASSET_VERSION__", assetHash.digest("hex").slice(0, 12))
          .replace("__VERSION__", shellHash.digest("hex").slice(0, 12))
          .replace("__FILES__", JSON.stringify(files, null, 2))
          .replace("__PRECACHE__", JSON.stringify(precache, null, 2)),
      });
    },
  };
}

// The on-device model runs in a worker of its own, fetched only by visitors who switch it on.
function modelWorker(): Plugin {
  return {
    name: "model-worker",
    apply: "build",
    async generateBundle() {
      const out = await build({
        entryPoints: [path.join(__dirname, "src/ai/eva-worker.ts")],
        bundle: true,
        minify: true,
        format: "esm",
        platform: "browser",
        target: "es2022",
        write: false,
        external: ["url", "module", "path", "fs", "ws", "perf_hooks", "crypto"],
        legalComments: "none",
      });
      this.emitFile({ type: "asset", fileName: "ai/eva-worker.js", source: out.outputFiles[0].contents });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), modelWorker(), serviceWorker()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
