// Ports of mobile components/file-browser/FileBrowser.tsx (local folder) and
// OnlineFileBrowser.tsx (API v2 /online-video/list).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "@/contexts/ThemeContext";
import { ThemedText } from "@/components/ui/ThemedText";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { readDirectory } from "@/native/directory";
import { getApiErrorCode, onlineVideoService } from "@/services/api";
import type { CatalogData } from "@/utils/database";
import { logger } from "@/utils/logger";
import {
  BreadcrumbBar, BrowserItem, categories, CategoryTabs, DocumentTile, EmptyState, FileItem, FileListItem,
  FolderTile, formatFileSize, GridFooterHelp, GridSectionHeader, gridLayout, matchesCategory, MAX_CENTERED_FOLDERS,
  RootGreeting, sortEntries, useWidth,
} from "./parts";
import { fileDisplayName } from "@/utils/fileDisplayName";
import type { ChapterCategory } from "./categories";
import { SequentialChNavigation, sortChFolders, useChNavigation } from "./SequentialChNavigation";

export type OnFilePress = (f: FileItem, chapterCategories?: ChapterCategory[]) => void;

/**
 * The folder grid with its root greeting header and support footer. `grid={false}` is mobile's
 * one-column list (no header/footer) for levels holding plain files; with `documentArtwork`,
 * files show as tiles in the grid instead.
 */
export function FolderGrid({ items, isRoot, title, subtitle, onFolder, onFile, grid = true, documentArtwork, footer = true }: {
  items: BrowserItem[]; isRoot: boolean; title: string; subtitle: string;
  onFolder: (f: BrowserItem) => void; onFile: (f: FileItem) => void; grid?: boolean; documentArtwork?: string; footer?: boolean;
}) {
  const theme = useAppTheme();
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref);
  const layout = gridLayout(width);
  const numColumns = grid ? layout.numColumns : 1;
  const { itemWidth } = layout;
  const centered = grid && items.length <= MAX_CENTERED_FOLDERS;
  const rows: BrowserItem[][] = [];
  for (let i = 0; i < items.length; i += numColumns) rows.push(items.slice(i, i + numColumns));
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
      <div style={{ padding: grid ? 12 : 0, paddingBottom: 16, justifyContent: centered ? "center" : undefined, minHeight: centered ? "100%" : undefined }}>
        {grid && isRoot && <RootGreeting />}
        {grid && <GridSectionHeader title={title} subtitle={subtitle} />}
        {rows.map((row, r) => (
          <div key={r} className="flex-row" style={{ justifyContent: centered ? "center" : undefined }}>
            {row.map((item, i) => {
              const index = r * numColumns + i;
              const isLastInRow = (index + 1) % numColumns === 0 || index === items.length - 1;
              const marginRight = isLastInRow ? 0 : 8;
              if (!item.isDirectory && documentArtwork) {
                return <DocumentTile key={item.uri} theme={theme} name={item.name} artwork={documentArtwork} width={itemWidth} marginRight={marginRight} onPress={() => onFile(item)} />;
              }
              return item.isDirectory
                ? <FolderTile key={item.uri} theme={theme} name={item.name} imageUrl={item.imageUrl} width={itemWidth} marginRight={marginRight} onPress={() => onFolder(item)} />
                : (
                  <button key={item.uri} type="button" onClick={() => onFile(item)} className="w-full text-left" style={{ padding: 12, borderBottom: `1px solid ${theme.colors.border}` }}>
                    <ThemedText type="body">{fileDisplayName(item.name)}</ThemedText>
                    {item.size > 0 && <ThemedText type="caption">{formatFileSize(item.size)}</ThemedText>}
                  </button>
                );
            })}
          </div>
        ))}
        {footer && grid && isRoot && <GridFooterHelp />}
      </div>
    </div>
  );
}

export function FileBrowser({ directoryUri, onDirectoryPress, onFilePress, catalog, navigationDepth, pathNames = [] }: {
  directoryUri: string; onDirectoryPress: (d: FileItem) => void; onFilePress: OnFilePress;
  catalog: CatalogData | null; navigationDepth: number; pathNames?: string[];
}) {
  const theme = useAppTheme();
  const { t } = useTranslation("fileBrowser");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("videos");
  const ch = useChNavigation(readDirectory, setError);

  const loadDirectory = useCallback(async (uri: string) => {
    if (!uri) return;
    try {
      setLoading(true);
      setError(null);
      setFiles(sortEntries(await readDirectory(uri)));
      ch.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err) || t("loadDirectoryFailed"));
      console.error("Error loading directory:", err);
    } finally {
      setLoading(false);
    }
  }, [ch.reset, t]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void loadDirectory(directoryUri); }, [directoryUri, loadDirectory]);

  const chFolders = useMemo(() => sortChFolders(files), [files]);
  const hasChFolders = chFolders.length > 0;
  const hasFiles = files.some((f) => !f.isDirectory);
  const selectedCategoryName = categories.find((c) => c.id === selectedCategory)?.name || selectedCategory;

  const filteredFiles = useMemo(() => {
    const category = categories.find((c) => c.id === selectedCategory);
    return category ? files.filter((f) => f.isDirectory || matchesCategory(category, f.name)) : files;
  }, [files, selectedCategory]);

  const displayFiles = useMemo(() => {
    if (!catalog) return filteredFiles;
    const norm = (s: string) => s.toLowerCase().trim();
    for (const names of [new Set(catalog.syllabi.map((s) => norm(s.name))), new Set(catalog.classes.map((c) => norm(c.name)))]) {
      if (names.size === 0) continue;
      const matched = files.filter((f) => f.isDirectory && names.has(norm(f.name)));
      if (matched.length > 0) return matched;
    }
    return filteredFiles;
  }, [files, filteredFiles, catalog]);

  const isRoot = navigationDepth === 0;

  const handleDirectoryPress = (dir: FileItem) => {
    if (hasChFolders && dir.name.toUpperCase().startsWith("CH_")) void ch.props.onChFolderSelect(dir);
    else onDirectoryPress(dir);
  };

  if (loading) return <div role="status" className="flex-1 items-center justify-center"><ThemedText>{t("loading")}</ThemedText></div>;

  if (error) {
    return (
      <div className="flex-1">
        {hasFiles && !catalog && <CategoryTabs selectedCategory={selectedCategory} onCategoryChange={setSelectedCategory} />}
        <EmptyState error={error} onRetry={() => loadDirectory(directoryUri)} />
      </div>
    );
  }

  if (hasChFolders) return <SequentialChNavigation {...ch.props} chFolders={chFolders} onFilePress={onFilePress} theme={theme} />;

  const noMatch = <EmptyState heading={t("emptyState.noMatchingFilesFound")} icon="search-off"
    subheading={catalog ? t("emptyState.noFoldersMatchStructure") : t("emptyState.noFilesMatchCategory", { category: selectedCategoryName })} />;

  return (
    <div className="min-h-0 flex-1">
      {hasFiles && !catalog && <CategoryTabs selectedCategory={selectedCategory} onCategoryChange={setSelectedCategory} />}
      {files.length === 0 ? (
        <EmptyState heading={t("emptyState.defaultHeading")} subheading={t("emptyState.defaultSubheading")} icon="folder-open" />
      ) : displayFiles.length === 0 ? noMatch : hasFiles ? (
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ paddingBottom: 16 }}>
          {displayFiles.map((f) => (
            <FileListItem key={f.uri} item={f} isFile={!f.isDirectory} onPress={() => (f.isDirectory ? handleDirectoryPress(f) : onFilePress(f))} displayName={f.name} />
          ))}
        </div>
      ) : (
        <FolderGrid items={displayFiles} isRoot={isRoot} onFolder={handleDirectoryPress} onFile={onFilePress}
          title={isRoot ? t("chooseBoardTitle") : t("browseFolder", { name: pathNames[pathNames.length - 1] ?? t("folders") })}
          subtitle={isRoot ? t("chooseBoardSubtitle") : t("tapFolderToContinue")} />
      )}
    </div>
  );
}

// Thrown so a 404 (folder not on the tunnel host yet) reads as "coming soon", not an error.
class DirectoryFetchError extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

export function OnlineFileBrowser({ onFilePress, folder = "content", documentArtwork }: {
  onFilePress: OnFilePress; folder?: string;
  /**
   * Artwork for files that sit directly in a folder (before any CH_ level).
   * When set, those files show as tiles in the folder grid with their name on
   * this image, instead of switching the whole level to a plain list.
   */
  documentArtwork?: string;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation("fileBrowser");
  const handleResetError = useDeviceResetGuard();
  const [files, setFiles] = useState<BrowserItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [currentPath, setCurrentPath] = useState("");
  const [navigationStack, setNavigationStack] = useState<string[]>([]);
  const navigating = useRef(false);

  const fetchDirectory = useCallback(async (path: string): Promise<BrowserItem[]> => {
    const result = await onlineVideoService.listDirectory(path, folder);
    if (result.error || !result.data) {
      await handleResetError(getApiErrorCode(result.error));
      throw new DirectoryFetchError(result.error?.message || t("loadDirectoryFailed"), result.status);
    }
    return result.data.map((item) => {
      const rel = path ? `${path}/${item.name}` : item.name;
      return { name: item.name, uri: rel, path: rel, isDirectory: item.type === "folder", isFile: item.type === "file", size: item.size || 0, mtime: 0, imageUrl: item.imageUrl };
    });
  }, [folder, handleResetError, t]);

  const ch = useChNavigation(fetchDirectory, (m) => logger.error("OnlineFileBrowser: failed to load", { folder, message: m }));

  const loadDirectory = useCallback(async (path: string) => {
    try {
      setLoading(true); setError(null); setNotFound(false);
      setFiles(sortEntries(await fetchDirectory(path)));
      ch.reset();
    } catch (err) {
      logger.error("OnlineFileBrowser: failed to load directory", { folder, path, message: err instanceof Error ? err.message : String(err) });
      if (err instanceof DirectoryFetchError && err.status === 404) setNotFound(true);
      else setError(err instanceof Error ? err.message : t("loadContentFailed"));
    } finally {
      setLoading(false);
    }
  }, [fetchDirectory, folder, t, ch.reset]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void loadDirectory(""); }, [loadDirectory]);

  const handleFolderPress = (f: FileItem) => {
    if (navigating.current || f.uri === currentPath) return;
    navigating.current = true;
    setNavigationStack((prev) => [...prev, currentPath]);
    setCurrentPath(f.uri);
    void loadDirectory(f.uri).finally(() => { navigating.current = false; });
  };
  const handleBack = () => {
    if (navigationStack.length === 0) return;
    const prev = navigationStack[navigationStack.length - 1];
    setNavigationStack((s) => s.slice(0, -1));
    setCurrentPath(prev);
    void loadDirectory(prev);
  };

  const trail = [...navigationStack, currentPath];
  const homeLabel = t("common:nav.home");
  const stack = trail.map((p, i) => ({ uri: p || "root", name: i === 0 ? homeLabel : p.split("/").filter(Boolean).pop() || homeLabel }));
  const crumbPress = (index: number) => {
    if (index >= trail.length - 1) return;
    setNavigationStack(trail.slice(0, index));
    setCurrentPath(trail[index]);
    void loadDirectory(trail[index]);
  };
  const bar = <BreadcrumbBar stack={stack} onPress={crumbPress} onBack={navigationStack.length > 0 ? handleBack : undefined} />;

  const chFolders = useMemo(() => sortChFolders(files), [files]);
  const isRoot = navigationStack.length === 0;
  const hasFiles = files.some((f) => !f.isDirectory);
  // Folders-only levels, or any level when files get artwork tiles, use the grid.
  const gridMode = !hasFiles || !!documentArtwork;
  const onlyDocuments = hasFiles && !files.some((f) => f.isDirectory);

  const body = loading ? (
    <div role="status" className="flex-1 items-center justify-center"><ThemedText>{t("loadingOnlineContent")}</ThemedText></div>
  ) : notFound ? (
    <EmptyState heading={t("emptyState.comingSoonHeading")} icon="hourglass-empty"
      // Dev builds name the missing folder so setup problems aren't hidden; users just see "coming soon".
      subheading={import.meta.env.DEV ? `Folder "${[folder, currentPath].filter(Boolean).join("/")}" not found on the server (404).` : t("emptyState.comingSoonSubheading")} />
  ) : error ? (
    <EmptyState error={error} onRetry={() => loadDirectory(currentPath)} />
  ) : files.length === 0 ? (
    <EmptyState heading={t("emptyState.noContentAvailable")} subheading={t("emptyState.noOnlineContentFound")} icon="cloud-off" />
  ) : chFolders.length > 0 ? (
    <SequentialChNavigation {...ch.props} chFolders={chFolders} onFilePress={onFilePress} onExitNavigation={navigationStack.length > 0 ? handleBack : undefined} theme={theme} />
  ) : (
    <FolderGrid items={files} isRoot={isRoot} onFolder={handleFolderPress} onFile={onFilePress} grid={gridMode} documentArtwork={documentArtwork}
      title={isRoot ? t("chooseBoardTitle") : t("browseFolder", { name: stack[stack.length - 1]?.name ?? t("folders") })}
      subtitle={isRoot ? t("chooseBoardSubtitle") : onlyDocuments ? t("tapDocumentToOpen") : t("tapFolderToContinue")} />
  );

  return <div className="min-h-0 flex-1">{bar}{body}</div>;
}
