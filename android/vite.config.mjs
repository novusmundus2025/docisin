import { defineConfig } from "vite";
import { resolve } from "node:path";
const app = resolve("android");
export default defineConfig({
  root: app,
  publicDir: resolve("public"),
  base: "./",
  resolve: {
    alias: [
      { find: "node:sqlite", replacement: app + "/store.ts" },
      { find: "node:fs", replacement: app + "/store.ts" },
      { find: "./passwords", replacement: app + "/passwords.ts" },
      { find: "./backup", replacement: app + "/store.ts" },
    ],
  },
  build: {
    outDir: resolve("build/tablet/web"),
    emptyOutDir: true,
    target: "chrome100",
    modulePreload: false,
  },
});
