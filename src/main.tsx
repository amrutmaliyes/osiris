import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./platform/desktopInput";
import { warn, debug, info, error, attachConsole } from '@tauri-apps/plugin-log';

if (import.meta.env.VITE_WDIO_TEST === "1") {
  await import("@wdio/tauri-plugin");
}

attachConsole();

const formatArg = (arg: unknown): string => {
  if (arg instanceof Error) return `${arg.message}\n${arg.stack ?? ""}`;
  if (typeof arg === "string") return arg;
  try { return JSON.stringify(arg) ?? String(arg); } catch { return String(arg); }
};

function forwardConsole(
  fnName: 'log' | 'debug' | 'info' | 'warn' | 'error',
  logger: (message: string) => Promise<void>
) {
  const original = console[fnName];
  console[fnName] = (...args: unknown[]) => {
    original(...args);
    void logger(args.map(formatArg).join(" ")).catch(() => undefined);
  };
}

forwardConsole('log', info);
forwardConsole('debug', debug);
forwardConsole('info', info);
forwardConsole('warn', warn);
forwardConsole('error', error);

// Port of mobile's BoardScale.kt: on big canvases (short side ≥ 960 CSS px, e.g. classroom
// boards or a 1080p monitor at 100%) scale the whole UI so the short side reads as 720.
// Smaller windows are untouched. CSS px already include the OS display scale (DPR).
// Zoom also scales vw/vh, so layout uses --app-w/--app-h (the window in zoomed CSS px) instead.
// Pointer math must convert clientX/getBoundingClientRect (screen px, in both WebKit and
// Chromium ≥128) to layout px: multiply by el.offsetWidth / el.getBoundingClientRect().width.
function applyBoardScale() {
  const sw = Math.min(innerWidth, innerHeight);
  const z = sw >= 960 ? sw / 720 : 1;
  const root = document.documentElement.style;
  root.zoom = z === 1 ? "" : String(z);
  // Unscaled, input.css's 100vw/100vh already track the window, even when a resize event comes late.
  root.setProperty("--app-w", z === 1 ? "" : `${innerWidth / z}px`);
  root.setProperty("--app-h", z === 1 ? "" : `${innerHeight / z}px`);
}
applyBoardScale();
addEventListener("resize", applyBoardScale);

// F11 toggles fullscreen (the app opens maximized, so the title bar and its close button stay visible).
addEventListener("keydown", async (e) => {
  if (e.key !== "F11") return;
  e.preventDefault();
  if (e.repeat) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const win = getCurrentWindow();
  await win.setFullscreen(!(await win.isFullscreen()));
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
