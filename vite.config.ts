import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Captured at build time, like mobile's app.config.js buildInfo.
const git = (cmd: string, fallback: string) => { try { return execSync(cmd).toString().trim(); } catch { return fallback; } };
const buildInfo = {
  version: JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).version,
  commit: git("git rev-parse --short HEAD", "unknown"),
  dirty: git("git status --porcelain", "").length > 0,
  builtAt: new Date().toISOString(),
};

const host = process.env.TAURI_DEV_HOST;

// https://vitejs.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), tailwindcss()],
  define: {
    __BUILD_INFO__: JSON.stringify(buildInfo),
    // Mirrors bridge.rs: option_env!("OSIRIS_API_BASE_URL").unwrap_or(...).
    __API_BASE_URL__: JSON.stringify(process.env.OSIRIS_API_BASE_URL ?? "http://iactiveapi.lattech.in/api/v2"),
  },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
