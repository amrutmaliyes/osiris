import { useCallback, useEffect, useState } from "react";
import type { ChapterCategory } from "@/components/file-browser/categories";
import type { FileItem } from "@/native/directory";
import { API_BASE_URL } from "@/services/api";
import { getCurrentUserId } from "@/utils/currentUser";
import FileViewer, { getMimeType, type ViewerFile } from "./FileViewer";

type Resolve = (file: Pick<FileItem, "uri" | "name">) => ViewerFile;

export const localViewerFile: Resolve = (file) => ({ uri: file.uri, name: file.name, mimeType: getMimeType(file.name) });

/** Online items are opened through the tunnel's stream URL for their tab folder. */
export const onlineViewerFile = (folder: string): Resolve => (file) => ({
  uri: /^https?:\/\//i.test(file.uri) ? file.uri : `${API_BASE_URL}/online-video/stream?path=${encodeURIComponent(file.uri)}&folder=${folder}`,
  name: file.name,
  mimeType: getMimeType(file.name),
});

/** The file viewer every content tab shares; `open` takes the chapter's categories when there are any. */
export function useViewer(resolve: Resolve) {
  const [selected, setSelected] = useState<{ file: ViewerFile; chapterCategories?: ChapterCategory[] } | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  useEffect(() => { getCurrentUserId().then(setCurrentUserId); }, []);
  const open = useCallback((file: FileItem, chapterCategories?: ChapterCategory[]) => setSelected({ file: resolve(file), chapterCategories }), [resolve]);
  const viewer = selected && (
    <FileViewer visible onClose={() => setSelected(null)} fileUri={selected.file.uri} fileName={selected.file.name} mimeType={selected.file.mimeType}
      userId={currentUserId} chapterCategories={selected.chapterCategories} resolveChapterFile={resolve} />
  );
  return { open, viewer };
}
