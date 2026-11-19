// Port of mobile app/(tabs)/Assessments.tsx + components/assessments/{AssignedPapers,PaperViewer}.tsx.
// Online: papers finalized by an admin and fetched from the backend (authoring stays in the web
// admin). Offline: the Assessments folder of the content folder picked in Settings.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons, MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import { BreadcrumbBar, compareNames, EmptyState } from "@/components/file-browser/parts";
import { FolderGrid } from "@/components/file-browser/browsers";
import { OfflineSectionBrowser } from "@/components/file-browser/OfflineSectionBrowser";
import { useApp } from "@/contexts/AppContext";
import { useIsConnected } from "@/hooks/useIsConnected";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { API_BASE_URL, Assignment, AssignmentScope, assignmentService, getApiErrorCode } from "@/services/api";

export default function Assessments() {
  const theme = useAppTheme();
  const { t } = useTranslation("content");
  const { isOnline } = useApp();
  const isConnected = useIsConnected();
  return (
    <div className="h-full overflow-hidden" style={{ background: theme.colors.background }}>
      <AmbientBackdrop />
      {!isOnline ? <OfflineSectionBrowser section="assessments" />
        : !isConnected ? <EmptyState heading={t("assessments.noInternetHeading")} subheading={t("assessments.noInternetSubheading")} icon="wifi-off" />
        : <AssignedPapers />}
    </div>
  );
}

// Drill-down levels before the paper list, like Explore's board › class › subject folders.
const LEVELS: (keyof AssignmentScope)[] = ["syllabus", "class", "subject"];

// Does this scope sit under the picked folders (path[i] is the name chosen at LEVELS[i])?
const scopeMatches = (scope: AssignmentScope, path: string[]) =>
  path.every((name, i) => scope[LEVELS[i]] === name);

// Finalized papers the admin built in the web panel, as the student copy,
// filed under Syllabus › Class › Subject from each paper's scopes.
function AssignedPapers() {
  const theme = useAppTheme();
  const { colors, spacing } = theme;
  const { t } = useTranslation("content");
  const { t: tBrowser } = useTranslation("fileBrowser");
  const handleResetError = useDeviceResetGuard();
  const { key: focusKey } = useLocation();
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Admin cover images by folder name, as Explore gets them; bundled art is the fallback.
  const [folderImages, setFolderImages] = useState<Record<string, string>>({});
  // Folder names picked so far, one per LEVELS entry.
  const [path, setPath] = useState<string[]>([]);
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

  // Refresh and go back to the top on every visit, so newly finalized papers
  // appear and it behaves like Explore.
  useEffect(() => { setPath([]); void load(); }, [load, focusKey]);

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
  const atPapers = !grouped || path.length === LEVELS.length;

  const folders = useMemo(() => {
    if (atPapers || !assignments) return [];
    const names = new Set<string>();
    for (const a of assignments) {
      for (const s of a.scopes ?? []) if (scopeMatches(s, path)) names.add(s[LEVELS[path.length]]);
    }
    return [...names].sort(compareNames);
  }, [assignments, path, atPapers]);

  const papers = useMemo(() => {
    if (!atPapers || !assignments) return [];
    return grouped ? assignments.filter((a) => a.scopes?.some((s) => scopeMatches(s, path))) : assignments;
  }, [assignments, path, atPapers, grouped]);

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
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: spacing.md, gap: spacing.xs }}>
        {papers.map((item) => {
          const meta = [
            item.subjects,
            t("assessments.questions", { count: item.questionCount }),
            t("assessments.marks", { count: item.totalMarks }),
            item.durationMinutes ? t("assessments.minutes", { count: item.durationMinutes }) : null,
          ].filter(Boolean).join("  ·  ");
          return (
            <button key={item.id} type="button" onClick={() => void openAssignment(item)} aria-label={item.title}
              className="relative flex w-full flex-row items-center text-left hover:brightness-110 active:opacity-70"
              style={{ gap: spacing.sm, padding: spacing.md, borderRadius: 12, border: `0.5px solid ${colors.border}`, background: colors.surface }}>
              <MaterialIcon name="assignment" size={28} color={colors.primary} />
              <div className="flex-1" style={{ flexShrink: 1 }}>
                <ThemedText type="body" numberOfLines={2} style={{ fontWeight: 600 }}>{item.title}</ThemedText>
                <ThemedText type="caption" numberOfLines={1} style={{ color: colors.textSecondary, marginTop: 2, whiteSpace: "pre" }}>{meta}</ThemedText>
              </div>
            </button>
          );
        })}
      </div>
    );

  return (
    <>
      <BreadcrumbBar stack={breadcrumbStack} onPress={(index) => setPath(path.slice(0, index))} onBack={() => setPath(path.slice(0, -1))} />
      {list}
      {selected && (
        <PaperViewer title={selected.title} html={paperHtml} error={paperError} onRetry={() => void openAssignment(selected)} onClose={() => setSelected(null)} baseUrl={API_BASE_URL} />
      )}
    </>
  );
}

function PaperViewer({ title, html, error, onRetry, onClose, baseUrl }: {
  title: string; html: string | null; error: string | null; onRetry: () => void; onClose: () => void; baseUrl?: string;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation("content");
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog, true, onClose);
  // The paper is plain HTML under a no-script policy; the base lets its http image links load.
  const doc = html && baseUrl ? `<base href="${new URL(baseUrl).origin}/">${html}` : html;
  return (
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[1200] outline-none" style={{ background: "#fff", animation: "viewer-in 250ms ease-out" }}>
      <style>{"@keyframes viewer-in{from{transform:translateY(100%)}to{transform:none}}"}</style>
      <div className="flex-row items-center justify-between" style={{ padding: 15, background: "#f8f8f8", borderBottom: "1px solid #eee" }}>
        <button type="button" onClick={onClose} aria-label={t("assessments.close")} className="flex" style={{ width: 34, padding: 5 }}>
          <Ionicons name="close" size={24} color="#000" />
        </button>
        <ThemedText type="body" numberOfLines={1} color="#333" style={{ flex: 1, textAlign: "center", fontWeight: 500 }}>{title}</ThemedText>
        <div style={{ width: 34, padding: 5 }} />
      </div>
      {error ? <EmptyState error={error} onRetry={onRetry} />
        : doc === null ? <div role="status" className="flex-1 items-center justify-center"><ActivityIndicator size="large" color={theme.colors.primary} /></div>
        : <iframe title={title} srcDoc={doc} sandbox="" className="min-h-0 w-full flex-1" style={{ border: 0, background: "#fff" }} />}
    </div>
  );
}
