import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Isolated experiment. The native updater is disabled in this flavor.
const flavor = "refraction";
const release = {versionName:"Refraction 0.1",versionCode:1};

// HAIZ Native: the built app lands in native/www, which Capacitor copies into the APK.
export default defineConfig({
  base: "./",
  plugins: [react(),tailwind()], resolve:{alias:{"@":resolve(__dirname,"src")}},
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
        glass: resolve(__dirname,"glass.html"), bench: resolve(__dirname, "bench.html"),
      },
    },
  },
  server: { fs: { strict: false } },
});
