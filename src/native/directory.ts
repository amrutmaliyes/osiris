// Desktop stand-in for mobile's native/SAFDirectoryModule (plain filesystem paths).
import { invoke } from "@tauri-apps/api/core";

export interface FileItem {
  name: string;
  path: string;
  uri: string;
  isDirectory: boolean;
  isFile: boolean;
  size: number;
  mtime: number;
  /** The clips of a step series, when this entry stands for one (see utils/seriesSteps). */
  steps?: FileItem[];
}

export const readDirectory = (path: string) => invoke<FileItem[]>("read_directory", { path });
