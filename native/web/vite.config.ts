import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

// 下文 · HAIZ_FLAVOR=afterword builds the separately installed experimental app (its own version file)
const flavor = process.env.HAIZ_FLAVOR === "afterword" ? "afterword" : "main";
const release = JSON.parse(readFileSync(resolve(__dirname, flavor === "afterword" ? "../release-afterword.json" : "../release.json"), "utf8"));

// HAIZ Native: the built app lands in native/www, which Capacitor copies into the APK.
export default defineConfig({
  base: "./",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(`${release.versionName}（${release.versionCode}）`), __FLAVOR__: JSON.stringify(flavor) },
  worker: { format: "es" },
  build: {
    outDir: resolve(__dirname, "../www"),
    emptyOutDir: true,
    assetsDir: "assets",
    target: "es2020",
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        bench: resolve(__dirname, "bench.html"),
      },
    },
  },
  server: { fs: { strict: false } },
});
