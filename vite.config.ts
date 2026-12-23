import { createHash } from "crypto";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Writes dist/sw.js from src/sw.js with the list and hash of the files to keep offline.
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    generateBundle() {
      const files = ["models/people", "models/street", "icons"]
        .flatMap((dir) => readdirSync(path.join(__dirname, "public", dir)).map((name) => `${dir}/${name}`))
        .filter((file) => /\.(glb|png)$/.test(file))
        .concat("manifest.webmanifest")
        .sort();
      const template = readFileSync(path.join(__dirname, "src/sw.js"), "utf8");
      const hash = createHash("sha256").update(template);
      for (const file of files) hash.update(file).update(readFileSync(path.join(__dirname, "public", file)));
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template
          .replace("__VERSION__", hash.digest("hex").slice(0, 12))
          .replace("__FILES__", JSON.stringify(files, null, 2)),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), serviceWorker()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
