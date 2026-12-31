import { invoke } from "@tauri-apps/api/core";
import type { GeneratedPaper, PaperVersion } from "@/services/api";
import { getSetting, setSetting } from "./database";
import { logger } from "./logger";

// Teacher-generated papers kept on the device so "My generated papers" and their
// downloads work offline: the list, plus each copy's page with its images inlined.
// Mobile keeps them as files; here they're rows of the settings table.
const INDEX = "generated_papers";
export type PaperVariant = "student" | "teacher";
const pageKey = (id: number, variant: PaperVariant, version: PaperVersion) => `generated_paper:${id}-${variant}-${version}`;

export async function loadCachedPapers(): Promise<GeneratedPaper[]> {
  try {
    return JSON.parse((await getSetting(INDEX)) ?? "[]");
  } catch (error) {
    logger.warn("Generated papers cache unreadable", { message: String(error) });
    return [];
  }
}

export const saveCachedPapers = (papers: GeneratedPaper[]) => setSetting(INDEX, JSON.stringify(papers));

export const loadCachedPage = (id: number, variant: PaperVariant, version: PaperVersion) => getSetting(pageKey(id, variant, version));

// Base64 starts with these for each format; the server's papers only carry these images.
const imageType = (base64: string) =>
  base64.startsWith("/9j/") ? "image/jpeg" : base64.startsWith("R0lG") ? "image/gif" : base64.startsWith("UklG") ? "image/webp" : /^(PHN2|PD94)/.test(base64) ? "image/svg+xml" : "image/png";

// Swaps each http(s) image for a data: URI so the page renders with no network.
// An image that fails to download keeps its URL (it shows when back online).
async function inlineImages(html: string): Promise<string> {
  let out = html;
  for (const url of new Set([...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].map((m) => m[1]))) {
    try {
      const data = await invoke<string>("read_as_base64", { source: url.replace(/&amp;/g, "&") });
      out = out.split(`src="${url}"`).join(`src="data:${imageType(data)};base64,${data}"`);
    } catch (error) {
      logger.warn("Paper image not saved for offline", { url, message: String(error) });
    }
  }
  return out;
}

/** Saves one copy of a paper for offline use. */
export async function cachePage(id: number, variant: PaperVariant, version: PaperVersion, html: string): Promise<void> {
  await setSetting(pageKey(id, variant, version), await inlineImages(html));
}
