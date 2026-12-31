import { useCallback, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { ChapterCategory } from "@/components/file-browser/categories";
import type { FileItem } from "@/native/directory";
import { API_BASE_URL } from "@/services/api";
import { useCurrentUserId } from "@/utils/currentUser";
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
  const [selected, setSelected] = useState<{ file: ViewerFile; chapterCategories?: ChapterCategory[]; startAt?: number } | null>(null);
  const currentUserId = useCurrentUserId();
  // An open file is its own history step, so Back closes it rather than leaving the folder under it.
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const closing = useRef(false);
  const open = useCallback((file: Pick<FileItem, "uri" | "name">, chapterCategories?: ChapterCategory[], startAt?: number) => {
    closing.current = false;
    setSelected({ file: resolve(file), chapterCategories, startAt });
    navigate({ search }, { state: { viewer: true } });
  }, [resolve, navigate, search]);
  // Going back takes a moment; a second Escape in between must not go back twice.
  const close = () => { if (!closing.current) { closing.current = true; setSelected(null); navigate(-1); } };
  const viewer = selected && state?.viewer && (
    <FileViewer visible onClose={close} fileUri={selected.file.uri} fileName={selected.file.name} mimeType={selected.file.mimeType}
      userId={currentUserId} startAt={selected.startAt} chapterCategories={selected.chapterCategories} resolveChapterFile={resolve} />
  );
  return { open, viewer };
}
