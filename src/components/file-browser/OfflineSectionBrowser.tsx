// Port of mobile components/file-browser/OfflineSectionBrowser.tsx (+ Dashboard FileBrowserSection):
// browses one section of the content folder picked in Settings — the offline twin of OnlineFileBrowser.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useAppTheme } from "@/contexts/ThemeContext";
import { TransitionLoader } from "@/components/common/AppChrome";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { localViewerFile, useViewer } from "@/components/file-viewer/useViewer";
import { CatalogData, getCatalog } from "@/utils/database";
import { ContentSection, resolveSectionRoot } from "@/utils/contentSections";
import { FileBrowser } from "./browsers";
import { BreadcrumbBar, EmptyState, FileItem } from "./parts";

export const formatBreadcrumbName = (path: string, index: number, labels = { home: "Home", folder: "Folder" }) => {
  if (index === 0) return labels.home;
  const last = path.split(/[\\/]/).filter(Boolean).pop() || labels.folder;
  return last.replace(/[_-]/g, " ").split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
};

export function OfflineSectionBrowser({ section }: { section: ContentSection }) {
  const theme = useAppTheme();
  const { t } = useTranslation("content");
  const { t: tDashboard } = useTranslation("dashboard");
  const { key: focusKey } = useLocation(); // changes on every visit, like useFocusEffect
  // undefined = still resolving, null = no folder for this section, 'unreadable' = the picked folder can't be read.
  const [root, setRoot] = useState<string | null | "unreadable" | undefined>(undefined);
  const [pathHistory, setPathHistory] = useState<string[]>([]);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const { open, viewer } = useViewer(localViewerFile);

  // Re-resolve on every visit so a folder picked (or added) in Settings shows up, and the tab
  // starts back at its root like the online browser does.
  useEffect(() => {
    let cancelled = false;
    resolveSectionRoot(section)
      .catch(() => "unreadable" as const)
      .then((uri) => {
        if (cancelled) return;
        setRoot(uri);
        setPathHistory(uri && uri !== "unreadable" ? [uri] : []);
      });
    return () => { cancelled = true; };
  }, [section, focusKey]);

  useEffect(() => {
    getCatalog().then((d) => setCatalog(d.syllabi.length || d.languages.length || d.classes.length ? d : null));
  }, []);

  const navigate = useCallback((history: string[]) => {
    setIsTransitioning(true);
    setPathHistory(history);
    setTimeout(() => setIsTransitioning(false), 300);
  }, []);
  const onDirectoryPress = (dir: FileItem) => {
    if (dir.isDirectory) navigate([...pathHistory, dir.uri.endsWith("/") ? dir.uri : `${dir.uri}/`]);
  };
  const onBreadcrumbPress = (index: number) => {
    if (index < pathHistory.length - 1) navigate(pathHistory.slice(0, index + 1));
  };

  const stack = useMemo(() => {
    const labels = { home: tDashboard("breadcrumb.home"), folder: tDashboard("breadcrumb.folder") };
    return pathHistory.map((p, i) => ({ uri: p, name: formatBreadcrumbName(p, i, labels) }));
  }, [pathHistory, tDashboard]);

  if (root === undefined) {
    return <div role="status" className="flex-1 items-center justify-center"><ActivityIndicator size="large" color={theme.colors.primary} /></div>;
  }
  if (root === "unreadable") {
    return <EmptyState heading={t("offlineSection.unreadableHeading")} subheading={t("offlineSection.unreadableSubheading")} icon="folder-off" />;
  }
  if (root === null) {
    // Section keys are the server folder names (content, skills, DigitalLibrary, …).
    return <EmptyState heading={t("offlineSection.missingHeading")} subheading={t("offlineSection.missingSubheading", { folder: section })} icon="folder-off" />;
  }

  const currentPath = pathHistory[pathHistory.length - 1] ?? root;
  return (
    <div className="min-h-0 flex-1 self-stretch">
      {isTransitioning && <div className="absolute inset-0 z-[1000]"><TransitionLoader /></div>}
      <BreadcrumbBar stack={stack} onPress={onBreadcrumbPress} />
      <FileBrowser key={currentPath} directoryUri={currentPath} onDirectoryPress={onDirectoryPress} onFilePress={open} catalog={catalog}
        navigationDepth={Math.max(0, pathHistory.length - 1)} pathNames={stack.slice(1).map((c) => c.name)} />
      {viewer}
    </div>
  );
}
