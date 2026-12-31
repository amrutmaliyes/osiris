// Port of mobile components/assessments/TeacherPapers.tsx.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/file-browser/parts";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import Button from "@/components/ui/Button";
import { Ionicons, MaterialIcon } from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { appAlert } from "@/platform/alert";
import { type AssignmentCatalog, assignmentService, type GeneratedPaper, getApiErrorCode, PAPER_VERSIONS, type PaperVersion } from "@/services/api";
import { paperUri } from "@/utils/contentFolder";
import { getActivationData } from "@/utils/database";
import { cachePage, loadCachedPage, loadCachedPapers, saveCachedPapers, type PaperVariant as Variant } from "@/utils/generatedPapersCache";
import { logger } from "@/utils/logger";
import { savePdfsToUserFolder } from "@/utils/saveToFolder";
import { ManualPaper } from "./ManualPaper";
import { paperPage, PaperViewer } from "./PaperViewer";
import { RandomPaper } from "./RandomPaper";
import { PaperRow } from "./PaperRow";
import { formatDate } from "@/utils/formatDate";

// Teacher tools on the Assessments tab: build a random paper from chosen categories (RandomPaper)
// or a hand-picked one (ManualPaper), and reopen or download any paper generated on this key as the
// student copy or with the answer key. Offline, only the papers already saved on this device are shown.
export function TeacherPapers({ offline = false }: { offline?: boolean }) {
  const { colors, spacing } = useAppTheme();
  const { t } = useTranslation('content');
  const handleResetError = useDeviceResetGuard();

  // ── Generator ── ('random' or 'manual' while one is open)
  const [generating, setGenerating] = useState<'random' | 'manual' | null>(null);
  // Set by the open generator while it holds anything the teacher entered.
  const dirty = useRef(false);
  const closeGenerator = () => {
    if (!dirty.current) return setGenerating(null);
    // Keeping the paper is the default: it gets the focus, and Escape does the same.
    appAlert.warning(t('teacher.discardTitle'), t('teacher.discardMessage'), [
      { text: t('teacher.discard'), style: 'destructive', onPress: () => setGenerating(null) },
      { text: t('teacher.keepEditing') },
    ]);
  };
  const [catalog, setCatalog] = useState<AssignmentCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState('');

  useEffect(() => {
    getActivationData().then((a) => setSchoolName(a?.institutionName || ''));
  }, []);

  // ── Generated list + viewer ──
  const [isListOpen, setIsListOpen] = useState(false);
  const [papers, setPapers] = useState<GeneratedPaper[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [open, setOpen] = useState<GeneratedPaper | null>(null);
  const [variant, setVariant] = useState<Variant>('student');
  const [version, setVersion] = useState<PaperVersion>('A');
  const [html, setHtml] = useState<string | null>(null);
  const [htmlError, setHtmlError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const loadCatalog = useCallback(async () => {
    setCatalogError(null);
    const result = await assignmentService.catalog();
    if (result.error || !result.data) {
      if (await handleResetError(getApiErrorCode(result.error))) setGenerating(null);
      else setCatalogError(result.error?.message ?? '');
    } else setCatalog(result.data);
  }, [handleResetError]);

  const startGenerating = (mode: 'random' | 'manual') => {
    setCatalog(null);
    setGenerating(mode);
    loadCatalog();
  };

  const loadPapers = useCallback(async () => {
    setListError(null);
    if (offline) return setPapers(await loadCachedPapers());
    const result = await assignmentService.listGenerated();
    if (result.error) {
      if (await handleResetError(getApiErrorCode(result.error))) setIsListOpen(false);
      else setListError(result.error.message);
    } else {
      setPapers(result.data ?? []);
      saveCachedPapers(result.data ?? []).catch((e) => logger.warn('Generated papers list not saved', { message: String(e) }));
    }
  }, [handleResetError, offline]);

  // Keeps a self-contained copy for offline viewing; failures only cost offline access.
  const savePage = (paperId: number, v: Variant, ver: PaperVersion, page: string) =>
    cachePage(paperId, v, ver, page).catch((e) => logger.warn('Paper not saved for offline', { paperId, message: String(e) }));

  const openPaper = useCallback(async (paper: GeneratedPaper, nextVariant: Variant, nextVersion: PaperVersion = 'A') => {
    setOpen(paper);
    setVariant(nextVariant);
    setVersion(nextVersion);
    // A download left waiting on a picker that never came back must not lock the button for good.
    setDownloading(false);
    setHtml(null);
    setHtmlError(null);
    if (offline) {
      const page = await loadCachedPage(paper.id, nextVariant, nextVersion);
      if (page) setHtml(page);
      else setHtmlError(t('teacher.notSavedOffline'));
      return;
    }
    const result = await assignmentService.getGeneratedHtml(paper.id, nextVariant, nextVersion);
    if (result.error || !result.data) {
      if (await handleResetError(getApiErrorCode(result.error))) setOpen(null);
      else setHtmlError(result.error?.message ?? t('assessments.emptyHeading'));
    } else {
      setHtml(result.data);
      savePage(paper.id, nextVariant, nextVersion, result.data);
    }
  }, [handleResetError, offline, t]);

  // The copy on screen is reused; others come from the server, or the device copy offline.
  const pageFor = async (paper: GeneratedPaper, v: Variant, ver: PaperVersion): Promise<string | null> => {
    if (v === variant && ver === version && html) return html;
    if (offline) return loadCachedPage(paper.id, v, ver);
    const result = await assignmentService.getGeneratedHtml(paper.id, v, ver);
    if (result.data) savePage(paper.id, v, ver, result.data);
    return result.data ?? null;
  };

  const chooseDownload = () => {
    const current = t('teacher.version', { version });
    const all = t('teacher.allVersions');
    appAlert(t('teacher.downloadTitle'), undefined, [
      { text: `${t('teacher.downloadQuestions')} · ${current}`, onPress: () => download('student', [version]) },
      { text: `${t('teacher.downloadWithKey')} · ${current}`, onPress: () => download('teacher', [version]) },
      { text: `${t('teacher.downloadQuestions')} · ${all}`, onPress: () => download('student', PAPER_VERSIONS) },
      { text: `${t('teacher.downloadWithKey')} · ${all}`, onPress: () => download('teacher', PAPER_VERSIONS) },
      { text: t('common:cancel'), style: 'cancel' },
    ]);
  };

  // One PDF per version, all saved into a single picked folder.
  const download = async (v: Variant, versions: readonly PaperVersion[]) => {
    if (!open) return;
    setDownloading(true);
    try {
      const files = [];
      for (const ver of versions) {
        const page = await pageFor(open, v, ver);
        if (!page) {
          appAlert.error(t('teacher.failedTitle'), offline ? t('teacher.notSavedOffline') : t('teacher.downloadFailed'));
          return;
        }
        const name = `${open.title} - ${t('teacher.version', { version: ver })}${v === 'teacher' ? ` - ${t('teacher.answerKey')}` : ''}`;
        files.push({ name, html: paperPage(page) });
      }
      if (await savePdfsToUserFolder(files)) {
        appAlert.success(t('teacher.downloaded'));
      }
    } catch (error) {
      logger.error('Generated paper download failed', { paperId: open.id, variant: v, versions, message: String(error) });
      appAlert.error(t('teacher.failedTitle'), t('teacher.downloadFailed'));
    } finally {
      setDownloading(false);
    }
  };

  // Random and manual papers alike: listed, kept for offline, then opened with the answer key.
  const paperCreated = (paper: GeneratedPaper) => {
    setPapers(null); // Refetch next time the list opens.
    // Saved for offline straight away: the list entry and every version's student
    // copy (a teacher copy is saved when it opens).
    const entry = { ...paper, createdAt: new Date().toISOString() };
    loadCachedPapers().then((cached) => saveCachedPapers([entry, ...cached.filter((p) => p.id !== paper.id)])).catch(() => {});
    for (const ver of PAPER_VERSIONS)
      assignmentService.getGeneratedHtml(paper.id, 'student', ver).then((r) => { if (r.data) void savePage(paper.id, 'student', ver, r.data); });
    setGenerating(null);
    openPaper(paper, 'teacher');
  };

  const loading = <div role="status" className="flex-1 items-center justify-center"><ActivityIndicator size="large" color={colors.primary} label={t("common:loading")} /></div>;

  const renderGenerator = () => {
    dirty.current = false; // Until a generator below says otherwise.
    if (catalogError !== null) return <EmptyState error={catalogError} onRetry={loadCatalog} />;
    if (!catalog) return loading;
    if (!catalog.chapters.length) return <EmptyState heading={t("teacher.noChaptersHeading")} subheading={t("teacher.noChaptersSubheading")} icon="assignment" />;
    const shared = {
      catalog, dirty, defaultSchoolName: schoolName, onCreated: paperCreated,
      onResetError: async (code: string | undefined) => {
        const reset = await handleResetError(code);
        if (reset) setGenerating(null);
        return reset;
      },
    };
    return generating === "manual" ? <ManualPaper {...shared} onCancel={closeGenerator} /> : <RandomPaper {...shared} />;
  };

  const renderList = () => {
    if (listError !== null) return <EmptyState error={listError} onRetry={loadPapers} />;
    if (!papers) return loading;
    if (!papers.length) return <EmptyState heading={t("teacher.noPapersHeading")} subheading={t("teacher.noPapersSubheading")} icon="assignment" />;
    return (
      <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.md, gap: spacing.xs }}>
        {papers.map((item) => (
          <PaperRow key={item.id} title={item.title} onPress={() => void openPaper(item, "student")}
            meta={[t("assessments.questions", { count: item.questionCount }), t("assessments.marks", { count: item.totalMarks }), item.createdAt ? formatDate(item.createdAt) : null].filter(Boolean).join("  ·  ")}
            action={(
              <button type="button" onClick={() => void openPaper(item, "teacher")} aria-label={`${t("teacher.answerKey")}: ${item.title}`} className="flex shrink-0 hover:brightness-125" style={{ padding: 6 }}>
                <MaterialIcon name="vpn-key" size={20} color={colors.primary} />
              </button>
            )} />
        ))}
      </div>
    );
  };

  const sheet = (title: string, onClose: () => void, body: React.ReactNode) => (
    <Sheet label={title} background={colors.background} onRequestClose={onClose}>
      <div className="shrink-0 flex-row items-center" style={{ padding: spacing.md, borderBottom: `0.5px solid ${colors.border}` }}>
        <button type="button" onClick={onClose} aria-label={t("assessments.close")} className="flex shrink-0" style={{ width: 34, padding: 5 }}><Ionicons name="close" size={24} color={colors.text} /></button>
        <ThemedText as="h2" type="body" numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>{title}</ThemedText>
        <div style={{ width: 34, padding: 5 }} />
      </div>
      {body}
    </Sheet>
  );

  const pill: React.CSSProperties = { gap: 4, padding: "6px 10px", borderRadius: 16, border: "1px solid #ccc" };
  const isKey = variant === "teacher";
  const icon = (name: string, color = "white") => <MaterialIcon name={name} size={16} color={color} style={{ marginRight: 6 }} />;

  return (
    <>
      <div className="shrink-0 flex-row flex-wrap" style={{ gap: spacing.sm, padding: `${spacing.md}px ${spacing.md}px 0` }}>
        {!offline && (
          <>
            <Button title={t("teacher.create")} onPress={() => startGenerating("random")} size="small" fullWidth={false} leftIcon={icon("shuffle")} />
            <Button title={t("teacher.createManual")} onPress={() => startGenerating("manual")} size="small" fullWidth={false} leftIcon={icon("playlist-add-check")} />
          </>
        )}
        <Button title={t("teacher.myPapers")} onPress={() => { setIsListOpen(true); void loadPapers(); }} size="small" variant="outline" fullWidth={false} leftIcon={icon("history", colors.primary)} />
      </div>

      {generating && sheet(generating === "manual" ? t("teacher.manualTitle") : t("teacher.create"), closeGenerator, renderGenerator())}
      {isListOpen && sheet(t("teacher.myPapers"), () => setIsListOpen(false), renderList())}

      {open && (
        <PaperViewer title={open.title} trackingUri={paperUri(open.id, open.title, ["Made on device"])} html={html} error={htmlError}
          onRetry={() => void openPaper(open, variant, version)} onClose={() => setOpen(null)}
          headerRight={(
            <div className="flex-row" style={{ gap: 8 }}>
              {/* Same questions, jumbled per version, so neighbouring students sit different papers. */}
              <div className="flex-row" style={{ gap: 4 }} role="radiogroup" aria-label={t("teacher.allVersions")}>
                {PAPER_VERSIONS.map((v) => {
                  const on = v === version;
                  return (
                    <button key={v} type="button" role="radio" aria-checked={on} aria-label={t("teacher.version", { version: v })} onClick={() => { if (!on) void openPaper(open, variant, v); }}
                      className="flex items-center justify-center" style={{ boxSizing: "border-box", width: 30, height: 30, borderRadius: 15, border: `1px solid ${on ? colors.primary : "#ccc"}`, background: on ? colors.primary : undefined }}>
                      <ThemedText as="span" type="caption" color={on ? "white" : "#333"} style={{ fontWeight: on ? 600 : undefined }}>{v}</ThemedText>
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={chooseDownload} disabled={!html || downloading} className="flex flex-row items-center" style={{ ...pill, opacity: !html || downloading ? 0.5 : 1 }}>
                {icon(downloading ? "hourglass-empty" : "file-download", "#333")}
                <ThemedText as="span" type="caption" color="#333">{t("teacher.download")}</ThemedText>
              </button>
              <button type="button" role="switch" aria-checked={isKey} onClick={() => void openPaper(open, isKey ? "student" : "teacher", version)} className="flex flex-row items-center"
                style={{ ...pill, ...(isKey ? { background: colors.primary, borderColor: colors.primary } : {}) }}>
                {icon("vpn-key", isKey ? "white" : "#333")}
                <ThemedText as="span" type="caption" color={isKey ? "white" : "#333"} style={{ fontWeight: isKey ? 600 : undefined }}>{t("teacher.answerKey")}</ThemedText>
              </button>
            </div>
          )} />
      )}
    </>
  );
}
