// Same interface as mobile's utils/logger.ts. Entries go through tauri-plugin-log
// (rotated files in the app log dir); shareLogs saves them where the user picks.
import { debug as logDebug, info as logInfo, warn as logWarn, error as logError } from "@tauri-apps/plugin-log";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { formatBuildLabel, getBuildInfo } from "./buildInfo";

const fmt = (message: string, data?: unknown) => {
  if (data === undefined) return message;
  try { return `${message}\n${JSON.stringify(data, null, 2)}`; } catch { return message; }
};
const safe = (fn: (m: string) => Promise<void>, m: string) => { fn(m).catch(() => undefined); };

export const logger = {
  debug: (message: string, data?: unknown) => safe(logDebug, fmt(message, data)),
  info: (message: string, data?: unknown) => safe(logInfo, fmt(message, data)),
  warn: (message: string, data?: unknown) => safe(logWarn, fmt(message, data)),
  error: (message: string, data?: unknown) => safe(logError, fmt(message, data)),
  async getLogs(): Promise<string> {
    try {
      const header = [`App: ${formatBuildLabel(getBuildInfo())}`, `Device: ${navigator.userAgent}`, `Device clock at export: ${new Date().toString()}`].join("\n");
      return `${header}\n\n===== LOG =====\n${await invoke<string>("read_app_logs")}`;
    } catch { return "Failed to read log file"; }
  },
  /** Desktop equivalent of the mobile share sheet: save the log text to a file. */
  async shareLogs(): Promise<void> {
    const logs = await logger.getLogs();
    const path = await save({
      title: "Share App Logs",
      defaultPath: `app_logs_${new Date().toISOString().replace(/[:.]/g, "-")}.txt`,
      filters: [{ name: "Text", extensions: ["txt"] }],
    });
    if (path) await invoke("write_text_file", { path, contents: logs });
  },
  /** Mobile's "save into a folder the user picks": save dialog. Returns false if they cancel. */
  async downloadLogs(): Promise<boolean> {
    const logs = await logger.getLogs();
    const path = await save({
      title: "Download App Logs",
      defaultPath: `app_logs_${Date.now()}.txt`,
      filters: [{ name: "Text", extensions: ["txt"] }],
    });
    if (!path) return false;
    await invoke("write_text_file", { path, contents: logs });
    return true;
  },
};
