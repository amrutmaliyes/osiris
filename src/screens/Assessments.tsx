// Port of mobile app/(tabs)/Assessments.tsx + components/assessments/{AssignedPapers,PaperViewer}.tsx.
// Online: papers finalized by an admin and fetched from the backend (authoring stays in the web
// admin). Offline: the Assessments folder of the content folder picked in Settings.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { BreadcrumbBar, compareNames, EmptyState } from "@/components/file-browser/parts";
import { FolderGrid } from "@/components/file-browser/browsers";
import { OfflineSectionBrowser } from "@/components/file-browser/OfflineSectionBrowser";
import { useApp } from "@/contexts/AppContext";
import { useIsConnected } from "@/hooks/useIsConnected";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { type Assignment, type AssignmentScope, assignmentService, getApiErrorCode } from "@/services/api";
import { PaperRow } from "@/components/assessments/PaperRow";
import { PaperViewer } from "@/components/assessments/PaperViewer";
import { TeacherPapers } from "@/components/assessments/TeacherPapers";
import { paperUri } from "@/utils/contentFolder";

export default function Assessments() {
  const theme = useAppTheme();
  const { t } = useTranslation("content");
  const { isOnline } = useApp();
  const isConnected = useIsConnected();
  return (
    <div className="h-full overflow-hidden" style={{ background: theme.colors.background }}>
      {/* The paper creator and viewer cover this screen. Keep its decoration static. */}
      <AmbientBackdrop animationEnabled={false} />
      {/* Without the server, teachers still reach the papers saved on this device. */}
      {(!isOnline || !isConnected) && <TeacherPapers offline />}
      {!isOnline ? <OfflineSectionBrowser section="assessments" />
        : !isConnected ? <EmptyState heading={t("assessments.noInternetHeading")} subheading={t("assessments.noInternetSubheading")} icon="wifi-off" />
        : <AssignedPapers />}
    </div>
  );
}

// Drill-down levels before the paper list, like Explore's board › class › subject folders,
// then chapter when the backend sends it.
const BASE_LEVELS: (keyof AssignmentScope)[] = ["syllabus", "class", "subject"];
const CHAPTER_LEVELS: (keyof AssignmentScope)[] = [...BASE_LEVELS, "chapter"];

// Does this scope sit under the picked folders (path[i] is the name chosen at levels[i])?
const scopeMatches = (scope: AssignmentScope, path: string[], levels: (keyof AssignmentScope)[]) =>
  path.every((name, i) => scope[levels[i]] === name);

// Where reports file a paper: under the folders it was picked from, else its first scope.
const paperFolders = (paper: Assignment, path: string[]) => {
  const scope = paper.scopes?.[0];
  return path.length || !scope ? path : [scope.syllabus, scope.class, scope.subject, scope.chapter];
};

// Finalized papers the admin built in the web panel, as the student copy,
// filed under Syllabus › Class › Subject › Chapter from each paper's scopes.
function AssignedPapers() {
  const theme = useAppTheme();
  const { colors, spacing } = theme;
  const { t } = useTranslation("content");
  const { t: tBrowser } = useTranslation("fileBrowser");
  const handleResetError = useDeviceResetGuard();
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Admin cover images by folder name, as Explore gets them; bundled art is the fallback.
  const [folderImages, setFolderImages] = useState<Record<string, string>>({});
  // Folder names picked so far, one per levels entry.
  // In the URL, so Back goes up a folder and the tab reopens where it was left.
  const [params, setParams] = useSearchParams();
  const path = useMemo(() => params.getAll("at"), [params]);
  const setPath = (next: string[]) => setParams(next.map((name) => ["at", name] as [string, string]));
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [paperHtml, setPaperHtml] = useState<string | null>(null);
  const [paperError, setPaperError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const result = await assignmentService.list();
    if (result.error) {
      await handleResetError(getApiErrorCode(result.error));
      setError(result.error.message);
    } else {
      setAssignments(result.data?.items ?? []);
      setFolderImages(result.data?.folderImages ?? {});
    }
  }, [handleResetError]);

  // Refresh on every visit, so newly finalized papers appear.
  useEffect(() => { void load(); }, [load]);

  // Fetched here (not by the frame) so device headers are sent and failures are retryable.
  const openAssignment = useCallback(async (a: Assignment) => {
    setSelected(a);
    setPaperHtml(null);
    setPaperError(null);
    const result = await assignmentService.getHtml(a.id);
    if (result.error || !result.data) {
      if (await handleResetError(getApiErrorCode(result.error))) setSelected(null);
      else setPaperError(result.error?.message ?? t("assessments.emptyHeading"));
    } else setPaperHtml(result.data);
  }, [handleResetError, t]);

  // A server without `scopes` (older backend) gets the plain list, as before.
  const grouped = !!assignments?.some((a) => a.scopes?.length);
  const levels = assignments?.some((a) => a.scopes?.some((s) => s.chapter)) ? CHAPTER_LEVELS : BASE_LEVELS;
  const atPapers = !grouped || path.length === levels.length;

  const folders = useMemo(() => {
    if (atPapers || !assignments) return [];
    const names = new Set<string>();
    for (const a of assignments) {
      for (const s of a.scopes ?? []) {
        const name = s[levels[path.length]];
        if (name && scopeMatches(s, path, levels)) names.add(name);
      }
    }
    return [...names].sort(compareNames);
  }, [assignments, path, atPapers, levels]);

  const papers = useMemo(() => {
    if (!atPapers || !assignments) return [];
    return grouped ? assignments.filter((a) => a.scopes?.some((s) => scopeMatches(s, path, levels))) : assignments;
  }, [assignments, path, atPapers, grouped, levels]);

  const breadcrumbStack = useMemo(() => (path.length ? ["", ...path] : []).map((name, i) => ({ uri: String(i), name })), [path]);

  const isRoot = path.length === 0;
  const folderGrid = () => (
    <FolderGrid isRoot={isRoot} footer={false}
      items={folders.map((name) => ({ name, uri: name, path: name, isDirectory: true, isFile: false, size: 0, mtime: 0, imageUrl: folderImages[name] }))}
      onFolder={(f) => setPath([...path, f.name])} onFile={() => {}}
      title={isRoot ? tBrowser("chooseBoardTitle") : tBrowser("browseFolder", { name: path[path.length - 1] })}
      subtitle={isRoot ? tBrowser("chooseBoardSubtitle") : tBrowser("tapFolderToContinue")} />
  );

  const list = error ? <EmptyState error={error} onRetry={load} />
    : assignments === null ? <div role="status" className="flex-1 items-center justify-center"><ActivityIndicator size="large" color={colors.primary} label={t("common:loading")} /></div>
    : assignments.length === 0 ? <EmptyState heading={t("assessments.emptyHeading")} subheading={t("assessments.emptySubheading")} icon="assignment" />
    : !atPapers ? folderGrid()
    : (
      <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.md, gap: spacing.xs }}>
        {papers.map((item) => {
          const meta = [
            item.subjects,
            t("assessments.questions", { count: item.questionCount }),
            t("assessments.marks", { count: item.totalMarks }),
            item.durationMinutes ? t("assessments.minutes", { count: item.durationMinutes }) : null,
          ].filter(Boolean).join("  ·  ");
          return <PaperRow key={item.id} title={item.title} meta={meta} onPress={() => void openAssignment(item)} />;
        })}
      </div>
    );

  return (
    <>
      <BreadcrumbBar stack={breadcrumbStack} onPress={(index) => setPath(path.slice(0, index))} onBack={() => setPath(path.slice(0, -1))} />
      {/* At the top level only, so it shows even when no admin papers exist yet. */}
      {isRoot && <TeacherPapers />}
      {list}
      {selected && (
        <PaperViewer title={selected.title} html={paperHtml} error={paperError} onRetry={() => void openAssignment(selected)} onClose={() => setSelected(null)}
          trackingUri={paperUri(selected.id, selected.title, paperFolders(selected, path))} />
      )}
    </>
  );
}
