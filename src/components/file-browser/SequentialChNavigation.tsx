// Port of mobile components/file-browser/SequentialChNavigation.tsx, plus the
// CH_ navigation state both FileBrowser and OnlineFileBrowser duplicate on mobile.
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Theme } from "@/constants/theme";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import { categoryGradients, compareNames, groupChapterFiles, type ChapterCategory } from "./categories";
import { EmptyState, FileItem, FileListItem } from "./parts";

type VirtualCategory = ChapterCategory;
type ContentTypeItem = FileItem | VirtualCategory;
export type ChView = "ch_folders" | "categories" | "files";

const CONTENT_TYPES = [
  { keywords: ["video", "videos"], icon: "🎬" },
  { keywords: ["animated", "animation"], icon: "🎞️" },
  { keywords: ["textbook", "textbooks"], icon: "📚" },
  { keywords: ["note", "notes"], icon: "📓" },
];
const contentTypeIndex = (name: string) => {
  const n = name.toLowerCase();
  const i = CONTENT_TYPES.findIndex((ct) => ct.keywords.some((k) => n.includes(k)));
  return i === -1 ? 999 : i;
};
const trimChPrefix = (name: string) => name.replace(/^CH_/i, "").trim();
export const sortChFolders = (files: FileItem[]) => files
  .filter((f) => f.isDirectory && f.name.toUpperCase().startsWith("CH_"))
  .sort((a, b) => parseInt(a.name.match(/\d+/)?.[0] || "0", 10) - parseInt(b.name.match(/\d+/)?.[0] || "0", 10));

/** Chapter → category → files state, loading each level through `fetchDir`. */
export function useChNavigation(fetchDir: (uri: string) => Promise<FileItem[]>, onError?: (message: string) => void) {
  const [navigationView, setNavigationView] = useState<ChView>("ch_folders");
  const [selectedChFolder, setSelectedChFolder] = useState<FileItem | null>(null);
  const [selectedChFolderContents, setSelectedChFolderContents] = useState<FileItem[]>([]);
  const [selectedContentType, setSelectedContentType] = useState<FileItem | null>(null);
  const [contentTypeFiles, setContentTypeFiles] = useState<FileItem[]>([]);
  const [isLoadingChContents, setIsLoadingChContents] = useState(false);
  const [isLoadingContentType, setIsLoadingContentType] = useState(false);
  const busy = useRef(false);

  const reset = useCallback(() => {
    setNavigationView("ch_folders"); setSelectedChFolder(null); setSelectedChFolderContents([]);
    setSelectedContentType(null); setContentTypeFiles([]);
  }, []);

  const onChFolderSelect = useCallback(async (folder: FileItem) => {
    if (busy.current) return;
    busy.current = true;
    setSelectedChFolder(folder); setSelectedContentType(null); setContentTypeFiles([]); setNavigationView("categories");
    try {
      setIsLoadingChContents(true);
      const list = await fetchDir(folder.uri);
      setSelectedChFolderContents([...list].sort((a, b) => a.isDirectory !== b.isDirectory ? (a.isDirectory ? -1 : 1) : compareNames(a.name, b.name)));
    } catch (err) {
      console.error("Error loading CH_ folder contents:", err);
      onError?.(`Failed to load folder contents: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsLoadingChContents(false);
      busy.current = false;
    }
  }, [fetchDir, onError]);

  const onContentTypeSelect = useCallback(async (folder: FileItem) => {
    if (busy.current) return;
    busy.current = true;
    setSelectedContentType(folder); setNavigationView("files");
    try {
      setIsLoadingContentType(true);
      setContentTypeFiles([...(await fetchDir(folder.uri))].sort((a, b) => compareNames(a.name, b.name)));
    } catch (err) {
      console.error("Error loading content type files:", err);
      onError?.(`Failed to load files: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsLoadingContentType(false);
      busy.current = false;
    }
  }, [fetchDir, onError]);

  const onVirtualCategorySelect = useCallback((c: VirtualCategory) => {
    setSelectedContentType({ uri: `virtual:${c.id}`, name: c.name, isDirectory: false, isFile: true, path: "", size: 0, mtime: 0 });
    setContentTypeFiles(c.files);
    setNavigationView("files");
  }, []);

  const onBack = useCallback(() => {
    if (navigationView === "files") { setNavigationView("categories"); setSelectedContentType(null); setContentTypeFiles([]); }
    else if (navigationView === "categories") reset();
  }, [navigationView, reset]);

  return {
    reset,
    props: { navigationView, selectedChFolder, selectedChFolderContents, selectedContentType, contentTypeFiles, isLoadingChContents, isLoadingContentType, onChFolderSelect, onContentTypeSelect, onVirtualCategorySelect, onBack },
  };
}

// expo-linear-gradient on Android runs start→end in pixels (top-left → bottom-right corner), so on a
// wide card it is nearly horizontal; CSS "to bottom right" would run nearly vertical instead.
const androidGradient = (stops: string) => (
  <div className="absolute inset-0" style={{ containerType: "size" }}>
    <div className="absolute inset-0" style={{ background: `linear-gradient(calc(90deg + atan2(100cqh, 100cqw)), ${stops})` }} />
  </div>
);

type Props = ReturnType<typeof useChNavigation>["props"] & {
  chFolders: FileItem[];
  /** `chapterCategories` is passed when the file came from a categorised chapter, so viewers can offer the rest of the chapter. */
  onFilePress: (f: FileItem, chapterCategories?: ChapterCategory[]) => void; onExitNavigation?: () => void; theme: Theme;
};

export function SequentialChNavigation(p: Props) {
  const { t } = useTranslation("fileBrowser");
  const { theme } = p;
  const { colors } = theme;

  const contentTypeFolders = useMemo((): ContentTypeItem[] => {
    const items = p.selectedChFolderContents;
    const dirs = items.filter((i) => i.isDirectory);
    if (dirs.length > 0) {
      return dirs.sort((a, b) => (contentTypeIndex(a.name) - contentTypeIndex(b.name)) || compareNames(a.name, b.name));
    }
    return groupChapterFiles(items.filter((i) => !i.isDirectory));
  }, [p.selectedChFolderContents]);
  const chapterCategories = useMemo(() => contentTypeFolders.filter((c): c is VirtualCategory => "isVirtual" in c), [contentTypeFolders]);

  const card = (border: string): React.CSSProperties => ({
    position: "relative", background: colors.surface, borderRadius: 16, padding: 18, marginBottom: 14, border: `1px solid ${border}`, overflow: "hidden", width: "100%",
    boxShadow: "0 4px 5px rgba(0,0,0,0.14), 0 1px 10px rgba(0,0,0,0.12), 0 2px 4px -1px rgba(0,0,0,0.2)",
  });
  const iconBox = (from: string, to: string): React.CSSProperties => ({
    width: 60, height: 60, borderRadius: 16, marginRight: 16, background: `linear-gradient(to bottom right, ${from}, ${to})`, boxShadow: theme.shadows.sm,
  });

  const header = (title: string, showBack?: boolean, onBackPress?: () => void) => (
    <div className="flex-row items-center" style={{ padding: 16, borderBottom: `2px solid ${colors.primary}20`, background: colors.surface }}>
      {showBack && (
        <button type="button" onClick={onBackPress ?? p.onBack} aria-label={t("back")} className="flex hover:brightness-125 active:opacity-70" style={{ marginRight: 8, padding: 4 }}>
          <MaterialIcon name="arrow-back" size={20} color={colors.primary} />
        </button>
      )}
      <ThemedText as="h2" type="subtitle" numberOfLines={1} style={{ flex: 1, fontWeight: 600, fontSize: 16 }}>{title}</ThemedText>
    </div>
  );

  const loading = (
    <div role="status" className="flex-1 items-center justify-center" style={{ padding: 32 }}>
      <ActivityIndicator size="large" color={colors.primary} />
      <ThemedText style={{ marginTop: 12, opacity: 0.7 }}>{t("loading")}</ThemedText>
    </div>
  );

  const list = (children: React.ReactNode) => <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: 16 }}>{children}</div>;

  const chapters = p.chFolders.length === 0
    ? <EmptyState heading={t("emptyState.noChapters")} subheading={t("emptyState.noChFoldersFound")} icon="folder-open" />
    : list(p.chFolders.map((item) => (
      <button key={item.uri} type="button" onClick={() => p.onChFolderSelect(item)} className="text-left hover:brightness-110 active:opacity-80"
        aria-current={p.selectedChFolder?.uri === item.uri ? "true" : undefined} style={card(`${colors.primary}20`)}>
        {androidGradient(`${colors.primary}15, ${colors.primary}08, ${colors.surface}`)}
        <div className="flex-row items-center" style={{ zIndex: 1 }}>
          <div className="items-center justify-center" style={iconBox(colors.primary, colors.primaryLight)}><MaterialIcon name="menu-book" size={28} color="#FFFFFF" /></div>
          <div className="flex-1" style={{ flexShrink: 1 }}>
            <ThemedText type="body" numberOfLines={1} style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>{trimChPrefix(item.name)}</ThemedText>
            <ThemedText type="caption" style={{ fontSize: 13, color: colors.textSecondary, fontWeight: 500 }}>{t("chapterContent")}</ThemedText>
          </div>
          <MaterialIcon name="chevron-right" size={24} color={colors.primary} />
        </div>
      </button>
    )));

  const categoriesView = () => {
    if (!p.selectedChFolder) return <EmptyState heading={t("emptyState.selectChapter")} subheading={t("emptyState.chooseChapterForCategories")} icon="folder-open" />;
    if (p.isLoadingChContents) return loading;
    if (contentTypeFolders.length === 0) {
      const dirs = p.selectedChFolderContents.filter((i) => i.isDirectory).length;
      return <EmptyState heading={t("emptyState.noCategories")} icon="folder-open"
        subheading={dirs > 0 ? t("emptyState.couldNotCategorize", { count: dirs }) : t("emptyState.noFolders", { count: p.selectedChFolderContents.length })} />;
    }
    return list(contentTypeFolders.map((item) => {
      const isVirtual = "isVirtual" in item;
      const count = isVirtual ? item.files.length : undefined;
      const hasFiles = count !== undefined && count > 0;
      const [g0, g1] = isVirtual ? categoryGradients[item.id] ?? [colors.primary, colors.primaryLight] : [colors.primary, colors.primaryLight];
      const name = isVirtual ? t(`categoryNames.${item.id}`, { defaultValue: item.name }) : item.name;
      // Mobile disables real (non-virtual) folder rows too — they have no count.
      return (
        <button key={isVirtual ? item.id : item.uri} type="button" disabled={!hasFiles}
          onClick={() => (isVirtual ? hasFiles && p.onVirtualCategorySelect(item) : p.onContentTypeSelect(item))}
          className="text-left enabled:hover:brightness-110 enabled:active:opacity-80"
          style={{ ...card(hasFiles ? `${colors.border}40` : `${colors.border}60`), opacity: hasFiles ? 1 : 0.6, cursor: hasFiles ? "pointer" : "default" }}>
          {androidGradient(hasFiles ? `${g0}15, ${g1}08, ${colors.surface}` : `${colors.surface}, ${colors.surface}`)}
          <div className="flex-row items-center" style={{ zIndex: 1 }}>
            <div className="items-center justify-center" style={hasFiles ? iconBox(g0, g1) : iconBox(colors.border, colors.border)}>
              <span style={{ fontSize: 32, lineHeight: "48px" }}>{isVirtual ? item.icon : CONTENT_TYPES[contentTypeIndex(item.name)]?.icon ?? "📁"}</span>
            </div>
            <div className="flex-1" style={{ flexShrink: 1 }}>
              <ThemedText type="body" numberOfLines={1} style={{ fontSize: 18, fontWeight: hasFiles ? 700 : 600, marginBottom: 4, color: hasFiles ? colors.text : colors.textSecondary }}>{name}</ThemedText>
              {count !== undefined && <ThemedText type="caption" style={hasFiles ? { fontSize: 13, color: colors.textSecondary, fontWeight: 500 } : { color: `${colors.textSecondary}80`, fontSize: 12, fontStyle: "italic" }}>{t("filesAvailable", { count })}</ThemedText>}
              {!hasFiles && <ThemedText type="caption" style={{ color: `${colors.textSecondary}80`, fontSize: 12, fontStyle: "italic" }}>{t("noFilesYet")}</ThemedText>}
            </div>
            {hasFiles && <MaterialIcon name="chevron-right" size={24} color={g0} />}
          </div>
        </button>
      );
    }));
  };

  const filesView = () => {
    if (!p.selectedContentType) return <EmptyState heading={t("emptyState.selectCategory")} subheading={t("emptyState.chooseCategoryForFiles")} icon="insert-drive-file" />;
    if (p.isLoadingContentType) return loading;
    if (p.contentTypeFiles.length === 0) return <EmptyState heading={t("emptyState.noFiles")} subheading={t("emptyState.folderEmpty")} icon="insert-drive-file" />;
    return list(p.contentTypeFiles.map((f) => (
      <FileListItem key={f.uri} item={f} isFile={!f.isDirectory} onPress={() => p.onFilePress(f, chapterCategories.length ? chapterCategories : undefined)} displayName={f.name} showChevron={false} />
    )));
  };

  const panel = (children: React.ReactNode, animate = false) => (
    <div className="min-h-0 flex-1" style={{ flexShrink: 1, borderRight: `0.5px solid ${colors.border}`, animation: animate ? "ch-panel-in 300ms ease-out" : undefined }}>{children}</div>
  );

  return (
    <div className="min-h-0 flex-1 flex-row">
      <style>{"@keyframes ch-panel-in{from{opacity:0;transform:translateX(100%)}to{opacity:1;transform:none}}"}</style>
      {panel(<>{header(t("chapters"), !!p.onExitNavigation, p.onExitNavigation)}{chapters}</>)}
      {(p.navigationView === "categories" || p.navigationView === "files") && panel(<>
        {header(p.selectedChFolder ? trimChPrefix(p.selectedChFolder.name) : t("categoriesTitle"), true)}
        {categoriesView()}
      </>, true)}
      {p.navigationView === "files" && panel(<>{header(p.selectedContentType?.name || t("filesTitle"))}{filesView()}</>, true)}
    </div>
  );
}
