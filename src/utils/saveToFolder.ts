import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { tempDir, join } from "@tauri-apps/api/path";

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]/g, "-");

/** Saves each page as a PDF in one folder the user picks. Returns false if they cancel. */
export async function savePdfsToUserFolder(files: { name: string; html: string }[]): Promise<boolean> {
  const folder = await open({ directory: true, multiple: false });
  if (typeof folder !== "string") return false;
  for (const file of files) await invoke("html_to_pdf", { html: file.html, path: await join(folder, `${safeName(file.name)}.pdf`) });
  return true;
}

/** Mobile's share sheet: the PDF opens in the system's viewer, to send on from there. */
export async function sharePdf(name: string, html: string): Promise<void> {
  const path = await join(await tempDir(), `${safeName(name)}.pdf`);
  await invoke("html_to_pdf", { html, path });
  await invoke("open_file_in_system", { path });
}
