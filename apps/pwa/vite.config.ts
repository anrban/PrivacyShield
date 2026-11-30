import { defineConfig } from "vite";

export default defineConfig({
  worker: {
    format: "es",
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name].js",
        chunkFileNames: "assets/[name].js",
      },
    },
  },
  build: {
    outDir: "dist",
    manifest: "build-manifest.json",
  },
});
