// Port of mobile app/(tabs)/progress.tsx. The report builder below is copied verbatim.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { useLocation } from "react-router-dom";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons } from "@/components/ui/Icon";
import { useAppTheme } from "@/contexts/ThemeContext";
import { appAlert } from "@/platform/alert";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import SyncDialog from "@/components/progress/SyncDialog";
import { getLastProgressSync, syncProgressNow, useSyncPercent } from "@/services/progressSync";
import { fetchProgressDashboard } from "@/services/progressTracker";
import { getCurrentUserId, getCurrentUserInfo } from "@/utils/currentUser";
import type { ContinueLearningItem, ProgressBreakdown, ProgressContentType, ProgressDashboardData, RecentActivityItem } from "@/utils/database";
import { countUnsentActivity, getActivationData } from "@/utils/database";
import { fileDisplayName } from "@/utils/fileDisplayName";
import { savePdfsToUserFolder, sharePdf } from "@/utils/saveToFolder";
import { getTopFolderUnderContentRoot } from "@/utils/contentFolder";
import { logger } from "@/utils/logger";
import { formatDateTime } from "@/utils/formatDate";

const emptyDashboard: ProgressDashboardData = {
  summary: {
    totalMinutes7d: 0,
    completedItems7d: 0,
    sessions7d: 0,
    streakDays: 0,
  },
  continueLearning: [],
  breakdown: [],
  classBreakdown: [],
  classContentTypeBreakdown: [],
  recentActivity: [],
  contentLibraryRoot: null,
};

const SYNC_BLOCKS_FOR_MS = 3 * 60 * 1000;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

interface ReportLabels {
  title: string;
  defaultStudentName: string;
  minutes: string;
  completed: string;
  sessions7d: string;
  dayStreak: string;
  continueLearningTitle: string;
  columnContent: string;
  columnType: string;
  columnProgress: string;
  columnCompleted: string;
  noEngagement: string;
  byContentTypeTitle: string;
  columnDone: string;
  columnAvgProgress: string;
  byFolderTitle: string;
  columnFolder: string;
  columnTimeSpent: string;
  columnLastActivity: string;
  noFolderActivity: string;
  recentActivityTitle: string;
  columnAction: string;
  columnDate: string;
  noRecentActivity: string;
  yes: string;
  no: string;
  notAvailable: string;
  generated: string;
  school: string;
  address: string;
  contactNumber: string;
  deviceId: string;
}

/** Who the report is for: the school, and the device it was recorded on (reports are per device ID). */
interface ReportIdentity {
  school: string;
  address: string;
  contactNumber: string;
  deviceId: string;
}

interface ProgressReportInput {
  studentName: string;
  identity: ReportIdentity;
  scopeLabel: string;
  heroMetrics: { minutes: number; completed: number; subtitle: string };
  streakDays: number;
  sessions7d: number;
  continueLearning: ContinueLearningItem[];
  breakdown: ProgressBreakdown[];
  classBreakdown: ProgressDashboardData['classBreakdown'];
  recentActivity: RecentActivityItem[];
  contentTypeLabel: Record<ProgressContentType, string>;
  eventTypeLabel: Record<string, string>;
  labels: ReportLabels;
}

const buildProgressReportHtml = (input: ProgressReportInput): string => {
  const {
    studentName,
    identity,
    scopeLabel,
    heroMetrics,
    streakDays,
    sessions7d,
    continueLearning,
    breakdown,
    classBreakdown,
    recentActivity,
    contentTypeLabel,
    eventTypeLabel,
    labels,
  } = input;

  const generatedAt = formatDateTime(new Date());

  const continueLearningRows = continueLearning.length
    ? continueLearning
        .map(
          (item) => `
        <tr>
          <td>${escapeHtml(fileDisplayName(item.contentName))}</td>
          <td>${contentTypeLabel[item.contentType]}</td>
          <td>${Math.round(item.progressPercent)}%</td>
          <td>${item.isCompleted ? labels.yes : labels.no}</td>
        </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">${escapeHtml(labels.noEngagement)}</td></tr>`;

  const breakdownRows = breakdown.length
    ? breakdown
        .map(
          (item) => `
        <tr>
          <td>${contentTypeLabel[item.contentType]}</td>
          <td>${item.completedCount}/${item.itemCount}</td>
          <td>${Math.round(item.averageProgress)}%</td>
        </tr>`
        )
        .join('')
    : `<tr><td colspan="3" class="empty">${escapeHtml(labels.noEngagement)}</td></tr>`;

  const classRows = classBreakdown.length
    ? classBreakdown
        .map(
          (item) => `
        <tr>
          <td>${escapeHtml(item.className)}</td>
          <td>${item.completedCount}/${item.itemCount}</td>
          <td>${Math.round(item.minutesSpent)} min</td>
          <td>${Math.round(item.averageProgress)}%</td>
          <td>${item.lastUpdatedAt ? escapeHtml(item.lastUpdatedAt.split(' ')[0]) : escapeHtml(labels.notAvailable)}</td>
        </tr>`
        )
        .join('')
    : `<tr><td colspan="5" class="empty">${escapeHtml(labels.noFolderActivity)}</td></tr>`;

  const activityRows = recentActivity.length
    ? recentActivity
        .map(
          (activity) => `
        <tr>
          <td>${escapeHtml(fileDisplayName(activity.contentName))}</td>
          <td>${contentTypeLabel[activity.contentType]}</td>
          <td>${eventTypeLabel[activity.eventType] || escapeHtml(activity.eventType)}</td>
          <td>${activity.createdAt ? escapeHtml(activity.createdAt.split(' ')[0]) : ''}</td>
        </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">${escapeHtml(labels.noRecentActivity)}</td></tr>`;

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1a1a2e; padding: 24px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .subtitle { color: #666; font-size: 13px; margin: 0 0 20px; }
  .meta { color: #999; font-size: 11px; margin-bottom: 24px; }
  .metrics { display: flex; margin-bottom: 24px; }
  .metric { flex: 1; margin-right: 12px; background: #f1f3fb; border-radius: 10px; padding: 12px; text-align: center; }
  .metric:last-child { margin-right: 0; }
  .metric .value { font-size: 20px; font-weight: 700; color: #4338ca; }
  .metric .label { font-size: 11px; color: #666; text-transform: uppercase; letter-spacing: 0.4px; margin-top: 2px; }
  h2 { font-size: 15px; margin: 24px 0 8px; border-bottom: 2px solid #eee; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eee; }
  th { color: #666; font-weight: 600; background: #fafafa; }
  td.empty { color: #999; text-align: center; padding: 12px; }
  .identity { display: flex; flex-wrap: wrap; border: 1px solid #eee; border-radius: 10px; padding: 10px 12px; margin-bottom: 20px; }
  .identity div { width: 50%; padding: 4px 8px 4px 0; }
  .identity dt { color: #888; font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; }
  .identity dd { margin: 1px 0 0; font-size: 13px; font-weight: 600; }
</style>
</head>
<body>
  <h1>${escapeHtml(labels.title)}</h1>
  <p class="subtitle">${escapeHtml(studentName)} — ${escapeHtml(scopeLabel)} — ${escapeHtml(heroMetrics.subtitle)}</p>
  <p class="meta">${escapeHtml(labels.generated)} ${escapeHtml(generatedAt)}</p>

  <dl class="identity">
    ${[
      [labels.school, identity.school],
      [labels.address, identity.address],
      [labels.contactNumber, identity.contactNumber],
      [labels.deviceId, identity.deviceId],
    ]
      .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || labels.notAvailable)}</dd></div>`)
      .join('')}
  </dl>

  <div class="metrics">
    <div class="metric"><div class="value">${heroMetrics.minutes}</div><div class="label">${escapeHtml(labels.minutes)}</div></div>
    <div class="metric"><div class="value">${heroMetrics.completed}</div><div class="label">${escapeHtml(labels.completed)}</div></div>
    <div class="metric"><div class="value">${sessions7d}</div><div class="label">${escapeHtml(labels.sessions7d)}</div></div>
    <div class="metric"><div class="value">${streakDays}</div><div class="label">${escapeHtml(labels.dayStreak)}</div></div>
  </div>

  <h2>${escapeHtml(labels.continueLearningTitle)}</h2>
  <table>
    <thead><tr><th>${escapeHtml(labels.columnContent)}</th><th>${escapeHtml(labels.columnType)}</th><th>${escapeHtml(labels.columnProgress)}</th><th>${escapeHtml(labels.columnCompleted)}</th></tr></thead>
    <tbody>${continueLearningRows}</tbody>
  </table>

  <h2>${escapeHtml(labels.byContentTypeTitle)}</h2>
  <table>
    <thead><tr><th>${escapeHtml(labels.columnType)}</th><th>${escapeHtml(labels.columnDone)}</th><th>${escapeHtml(labels.columnAvgProgress)}</th></tr></thead>
    <tbody>${breakdownRows}</tbody>
  </table>

  <h2>${escapeHtml(labels.byFolderTitle)}</h2>
  <table>
    <thead><tr><th>${escapeHtml(labels.columnFolder)}</th><th>${escapeHtml(labels.columnDone)}</th><th>${escapeHtml(labels.columnTimeSpent)}</th><th>${escapeHtml(labels.columnAvgProgress)}</th><th>${escapeHtml(labels.columnLastActivity)}</th></tr></thead>
    <tbody>${classRows}</tbody>
  </table>

  <h2>${escapeHtml(labels.recentActivityTitle)}</h2>
  <table>
    <thead><tr><th>${escapeHtml(labels.columnContent)}</th><th>${escapeHtml(labels.columnType)}</th><th>${escapeHtml(labels.columnAction)}</th><th>${escapeHtml(labels.columnDate)}</th></tr></thead>
    <tbody>${activityRows}</tbody>
  </table>
</body>
</html>`;
};



/** Desktop equivalent of expo-print + share sheet: the report in its own window with the system print dialog (Save as PDF). */
const printHtml = (html: string, title: string) => invoke<void>("print_html", { html, title });

type ExportAction = "share" | "download" | "print";

const EXPORT_ACTIONS: { action: ExportAction; icon: string }[] = [
  { action: "share", icon: "share-social-outline" },
  { action: "download", icon: "download-outline" },
  { action: "print", icon: "print-outline" },
];

export default function Progress() {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("progress");
  const { key: focusKey } = useLocation();

  const contentTypeLabel = useMemo<Record<ProgressContentType, string>>(() => ({
    video: t("contentTypeLabels.video"), pdf: t("contentTypeLabels.pdf"), quiz: t("contentTypeLabels.quiz"),
    image: t("contentTypeLabels.image"), paper: t("contentTypeLabels.paper"), other: t("contentTypeLabels.other"),
  }), [t]);
  const eventTypeLabel = useMemo<Record<string, string>>(() => Object.fromEntries(
    ["opened", "checkpoint", "completed", "closed", "quiz_answer", "quiz_completed", "error"].map((k) => [k, t(`eventTypeLabels.${k}`)])
  ), [t]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<ProgressDashboardData>(emptyDashboard);
  const [selectedClass, setSelectedClass] = useState("All");
  const [isExporting, setIsExporting] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pull = useRef({ total: 0, armed: false, last: 0 });
  const exportSheet = useRef<HTMLDivElement>(null);
  useDialogFocus(exportSheet, isExportMenuOpen, () => setIsExportMenuOpen(false));

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const userId = await getCurrentUserId();
      if (!userId) { setDashboard(emptyDashboard); setError(t("errors.noUser")); return; }
      const data = await fetchProgressDashboard(userId);
      setDashboard({
        ...emptyDashboard, ...data, summary: { ...emptyDashboard.summary, ...data.summary },
        continueLearning: data.continueLearning ?? [], breakdown: data.breakdown ?? [], classBreakdown: data.classBreakdown ?? [],
        classContentTypeBreakdown: data.classContentTypeBreakdown ?? [], recentActivity: data.recentActivity ?? [], contentLibraryRoot: data.contentLibraryRoot ?? null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("errors.unableToLoad"));
      setDashboard(emptyDashboard);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [t]);

  useEffect(() => { setIsLoading(true); void loadDashboard(); }, [loadDashboard, focusKey]);

  // Mobile's pull-to-refresh: scrolling up past the top (wheel/trackpad overscroll) reloads.
  // Only a fresh gesture that starts at the top counts (after a ≥250 ms pause in wheel events),
  // so a fling's momentum arriving at the top doesn't refresh. Keyboard/click: re-select the
  // Progress tab, which reloads like mobile's tab focus.
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    const p = pull.current;
    const gap = e.timeStamp - p.last;
    p.last = e.timeStamp;
    if (isRefreshing || e.currentTarget.scrollTop > 0 || e.deltaY >= 0) { p.total = 0; p.armed = false; return; }
    if (!p.armed) { if (gap < 250) return; p.armed = true; }
    p.total -= e.deltaY;
    if (p.total > 120) { p.total = 0; p.armed = false; setIsRefreshing(true); void loadDashboard(); }
  };

  const classFilterOptions = useMemo(() => ["All", ...[...dashboard.classBreakdown].sort((a, b) => b.itemCount - a.itemCount).map((i) => i.className)], [dashboard.classBreakdown]);

  // Horizontal folder strip with mobile's scroll arrows.
  const strip = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const can = el.scrollWidth > el.clientWidth + 4;
    setScroll({ left: can && el.scrollLeft > 8, right: can && el.scrollLeft < el.scrollWidth - el.clientWidth - 8 });
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, classFilterOptions]);
  const scrollBy = (dir: number) => strip.current?.scrollBy({ left: dir * Math.max(120, (strip.current?.clientWidth ?? 0) * 0.65), behavior: "smooth" });

  const root = dashboard.contentLibraryRoot ?? null;
  const inClass = (uri: string) => selectedClass === "All" || getTopFolderUnderContentRoot(uri, root) === selectedClass;
  const filteredContinueLearning = useMemo(() => dashboard.continueLearning.filter((i) => inClass(i.contentUri)), [dashboard.continueLearning, root, selectedClass]); // eslint-disable-line react-hooks/exhaustive-deps
  const filteredRecentActivity = useMemo(() => dashboard.recentActivity.filter((i) => inClass(i.contentUri)), [dashboard.recentActivity, root, selectedClass]); // eslint-disable-line react-hooks/exhaustive-deps
  const filteredBreakdown = useMemo(() => selectedClass === "All" ? dashboard.breakdown
    : dashboard.classContentTypeBreakdown.filter((i) => i.className === selectedClass)
      .map(({ contentType, itemCount, completedCount, averageProgress }) => ({ contentType, itemCount, completedCount, averageProgress })),
  [dashboard.breakdown, dashboard.classContentTypeBreakdown, selectedClass]);

  const heroMetrics = useMemo(() => {
    if (selectedClass === "All") return { minutes: Math.round(dashboard.summary.totalMinutes7d), completed: dashboard.summary.completedItems7d, subtitle: t("hero.last7Days") };
    const s = dashboard.classBreakdown.find((i) => i.className === selectedClass);
    return { minutes: Math.round(s?.minutesSpent ?? 0), completed: s?.completedCount ?? 0, subtitle: t("hero.classOverview", { className: selectedClass }) };
  }, [dashboard, selectedClass, t]);

  const handleExport = async (action: ExportAction) => {
    setIsExportMenuOpen(false);
    setIsExporting(true);
    try {
      const [userInfo, activation] = await Promise.all([getCurrentUserInfo(), getActivationData()]);
      const labelKeys = ["title", "defaultStudentName", "minutes", "completed", "sessions7d", "dayStreak", "continueLearningTitle", "columnContent", "columnType",
        "columnProgress", "columnCompleted", "noEngagement", "byContentTypeTitle", "columnDone", "columnAvgProgress", "byFolderTitle", "columnFolder",
        "columnTimeSpent", "columnLastActivity", "noFolderActivity", "recentActivityTitle", "columnAction", "columnDate", "noRecentActivity", "yes", "no", "notAvailable", "generated",
        "school", "address", "contactNumber", "deviceId"] as const;
      const html = buildProgressReportHtml({
        studentName: userInfo?.name || userInfo?.username || t("report.defaultStudentName"),
        identity: {
          school: activation?.institutionName ?? "", address: activation?.address ?? "",
          contactNumber: activation?.contactNo ?? "", deviceId: activation?.deviceId ?? "",
        },
        scopeLabel: selectedClass === "All" ? t("folderFilter.all") : selectedClass,
        heroMetrics, streakDays: dashboard.summary.streakDays, sessions7d: dashboard.summary.sessions7d,
        continueLearning: filteredContinueLearning, breakdown: filteredBreakdown, classBreakdown: dashboard.classBreakdown,
        recentActivity: filteredRecentActivity, contentTypeLabel, eventTypeLabel,
        labels: Object.fromEntries(labelKeys.map((k) => [k, t(`report.${k}`)])) as unknown as ReportLabels,
      });
      const now = new Date();
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const baseName = `Progress_Report_${localDate}`;

      if (action === "print") {
        await printHtml(html, baseName);
        return;
      }

      if (action === "download") {
        if (await savePdfsToUserFolder([{ name: baseName, html }])) {
          logger.info("Progress report downloaded", { scope: selectedClass });
          appAlert.success(t("export.downloaded"));
        }
        return;
      }

      await sharePdf(baseName, html);
      logger.info("Progress report exported to PDF", { scope: selectedClass });
    } catch (e) {
      logger.error("Progress report export failed", { action, message: e instanceof Error ? e.message : String(e) });
      appAlert.error(t("export.failedTitle"), t("export.failedMessage"));
    } finally {
      setIsExporting(false);
    }
  };

  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(0);
  const syncPercent = useSyncPercent();
  const isSyncing = syncPercent !== null;
  const [syncInBackground, setSyncInBackground] = useState(false);
  const loadSyncState = useCallback(async () => {
    const [synced, waiting] = await Promise.all([getLastProgressSync(), countUnsentActivity()]);
    setLastSynced(synced);
    setUnsent(waiting);
  }, []);
  useEffect(() => { void loadSyncState(); }, [loadSyncState, focusKey]);

  const syncPressed = useRef(false);
  const onSync = async () => {
    if (syncPressed.current) return; // a double click would show the result twice
    syncPressed.current = true;
    try {
      // A long sync gives the app back; it carries on for as long as the app stays open.
      const release = setTimeout(() => setSyncInBackground(true), SYNC_BLOCKS_FOR_MS);
      const result = await syncProgressNow();
      clearTimeout(release);
      setSyncInBackground(false);
      await loadSyncState();
      if (result.status === "synced") appAlert.success(t("sync.doneTitle"), t("sync.doneMessage"));
      else if (result.status === "failed") appAlert.error(t("sync.failedTitle"), t("sync.failedMessage"));
      else if (result.reason === "offline") appAlert.error(t("sync.offlineTitle"), t("sync.offlineMessage"));
      else appAlert.error(t("sync.failedTitle"), t("sync.notActivated"));
    } finally {
      syncPressed.current = false;
    }
  };

  if (isLoading) {
    return (
      <div role="status" className="h-full items-center justify-center" style={{ background: colors.background, padding: 24 }}>
        <ActivityIndicator size="large" color={colors.primary} />
        <p style={{ marginTop: 10, color: colors.textSecondary, fontSize: 15 }}>{t("loadingInsights")}</p>
      </div>
    );
  }

  const card: React.CSSProperties = { background: colors.surface, borderRadius: 14, border: `1px solid ${colors.border}`, padding: 14 };
  const title: React.CSSProperties = { color: colors.text, fontWeight: 700, fontSize: 16, marginBottom: 4 };
  const hint: React.CSSProperties = { color: colors.textSecondary, fontSize: 13, marginBottom: 10 };
  const empty: React.CSSProperties = { color: colors.textSecondary, fontSize: 13 };
  const meta: React.CSSProperties = { color: colors.textSecondary, fontSize: 12 };
  const ellipsis: React.CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

  return (
    <div className="relative h-full overflow-hidden">
      <AmbientBackdrop />
      {isRefreshing && (
        // Android SwipeRefreshLayout defaults (RefreshControl without colors): 40dp #FAFAFA disc, black arc, 24dp from the top.
        <div role="status" aria-label={t("loadingInsights")} className="absolute items-center justify-center" style={{ top: 24, left: "50%", marginLeft: -20, width: 40, height: 40, borderRadius: 20, background: "#FAFAFA", boxShadow: "0 2px 4px rgba(0,0,0,0.3)", zIndex: 10 }}>
          <ActivityIndicator color="#000000" />
        </div>
      )}
      <div onWheel={onWheel} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: 16, paddingBottom: 36, gap: 12 }}>
        <section style={{ background: colors.surface, borderRadius: 16, padding: 18, border: `1px solid ${colors.border}` }}>
          <div className="flex-row items-start justify-between" style={{ gap: 8 }}>
            <div className="flex-1">
              <h1 style={{ color: colors.text, fontWeight: 700, fontSize: 22 }}>{t("hero.title")}</h1>
              <p style={{ color: colors.textSecondary, marginTop: 4, marginBottom: 12 }}>{heroMetrics.subtitle}</p>
            </div>
            <button type="button" onClick={() => setIsExportMenuOpen(true)} disabled={isExporting} aria-label={t("hero.exportAccessibilityLabel")}
              className="flex flex-row items-center justify-center enabled:hover:brightness-125"
              style={{ width: 40, height: 40, borderRadius: 20, border: `1px solid ${colors.primary}`, opacity: isExporting ? 0.6 : 1 }}>
              {isExporting ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="document-text-outline" size={20} color={colors.primary} />}
            </button>
          </div>
          <div className="flex-row justify-between" style={{ gap: 8 }}>
            {[[heroMetrics.minutes, t("hero.minutes")], [heroMetrics.completed, t("hero.completed")]].map(([v, label]) => (
              <div key={String(label)} className="flex-1 items-center" style={{ background: `${colors.primary}15`, paddingTop: 12, paddingBottom: 12, borderRadius: 12 }}>
                <p style={{ color: colors.primary, fontSize: 20, fontWeight: 700 }}>{v}</p>
                <p style={{ color: colors.textSecondary, marginTop: 4, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</p>
              </div>
            ))}
          </div>
        </section>

        <section style={card}>
          <h2 style={title}>{t("sync.title")}</h2>
          <p style={hint}>{t("sync.hint")}</p>
          <p style={hint}>
            {unsent ? t("sync.waiting", { count: unsent }) : t("sync.allSent")}
            {" · "}
            {lastSynced ? t("sync.lastSynced", { time: formatDateTime(lastSynced) }) : t("sync.neverSynced")}
          </p>
          <button type="button" onClick={() => void onSync()} disabled={isSyncing} aria-busy={isSyncing || undefined}
            className="flex flex-row items-center justify-center enabled:hover:brightness-110" style={{ gap: 8, minHeight: 48, borderRadius: 10, background: colors.primary }}>
            {isSyncing ? <ActivityIndicator color={colors.background} /> : <Ionicons name="sync-outline" size={20} color={colors.background} />}
            <span style={{ color: colors.background, fontSize: 16, fontWeight: 700 }}>{isSyncing ? `${t("sync.syncing")} ${syncPercent}%` : t("sync.button")}</span>
          </button>
          {syncInBackground && <p style={{ ...hint, marginTop: 10, marginBottom: 0 }}>{t("sync.inBackground")}</p>}
          <SyncDialog visible={isSyncing && !syncInBackground} percent={syncPercent ?? 0} />
        </section>

        {error ? <div role="alert" style={card}><p style={{ color: colors.error, fontSize: 13 }}>{error}</p></div> : null}

        <section style={card}>
          <h2 style={title}>{t("folderFilter.title")}</h2>
          <p style={{ ...meta, marginBottom: 8, marginTop: -4 }}>{t("folderFilter.hint")}</p>
          <div className="flex-row items-center" style={{ gap: 4 }}>
            <button type="button" onClick={() => scrollBy(-1)} disabled={!scroll.left} aria-label={t("folderFilter.scrollLeft")} className="flex" style={{ padding: "4px 2px", opacity: scroll.left ? 1 : 0.35 }}>
              <Ionicons name="chevron-back" size={22} color={scroll.left ? colors.primary : colors.border} />
            </button>
            <div ref={strip} onScroll={measure} role="tablist" className="flex-1 flex-row items-center overflow-x-auto [scrollbar-width:none]" style={{ gap: 8, paddingRight: 6, paddingTop: 2, paddingBottom: 2, flexShrink: 1 }}>
              {classFilterOptions.map((option) => {
                const sel = selectedClass === option;
                return (
                  <button key={option} type="button" role="tab" aria-selected={sel} onClick={() => setSelectedClass(option)} className="hover:brightness-125"
                    style={{ border: `1px solid ${sel ? colors.primary : colors.border}`, background: sel ? `${colors.primary}12` : undefined, borderRadius: 999, padding: "6px 12px", maxWidth: 220 }}>
                    <span style={{ ...ellipsis, display: "block", fontSize: 14, color: sel ? colors.primary : colors.textSecondary, fontWeight: sel ? 600 : 400 }}>{option === "All" ? t("folderFilter.all") : option}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => scrollBy(1)} disabled={!scroll.right} aria-label={t("folderFilter.scrollRight")} className="flex" style={{ padding: "4px 2px", opacity: scroll.right ? 1 : 0.35 }}>
              <Ionicons name="chevron-forward" size={22} color={scroll.right ? colors.primary : colors.border} />
            </button>
          </div>
        </section>

        <section style={card}>
          <h2 style={title}>{t("continueLearning.title")}</h2>
          {filteredContinueLearning.length === 0 ? <p style={empty}>{t("continueLearning.empty")}</p> : filteredContinueLearning.slice(0, 6).map((item) => (
            <div key={item.contentUri} style={{ marginBottom: 10 }}>
              <div className="flex-row items-center justify-between" style={{ gap: 8, marginBottom: 4 }}>
                <p className="flex-1" style={{ ...ellipsis, color: colors.text, fontWeight: 600 }}>{fileDisplayName(item.contentName)}</p>
                <p style={meta}>{contentTypeLabel[item.contentType]}</p>
              </div>
              <div className="overflow-hidden" role="progressbar" aria-label={item.contentName} aria-valuenow={Math.round(item.progressPercent)} style={{ height: 8, borderRadius: 8, background: `${colors.border}88` }}>
                <div style={{ height: "100%", background: colors.primary, borderRadius: 8, width: `${Math.max(2, item.progressPercent)}%` }} />
              </div>
              <p style={{ ...meta, marginTop: 4 }}>{t("continueLearning.percentComplete", { percent: Math.round(item.progressPercent) })}{item.isCompleted ? t("continueLearning.completedSuffix") : ""}</p>
            </div>
          ))}
        </section>

        <section style={card}>
          <h2 style={title}>{t("byContentType.title")}</h2>
          <p style={hint}>{t("byContentType.description")}</p>
          {filteredBreakdown.length === 0 ? <p style={empty}>{t("byContentType.empty")}</p> : filteredBreakdown.map((item) => (
            <div key={item.contentType} className="flex-row justify-between" style={{ marginBottom: 8 }}>
              <p style={{ color: colors.text, fontWeight: 500 }}>{contentTypeLabel[item.contentType]}</p>
              <p style={{ color: colors.textSecondary }}>{t("byContentType.done", { completed: item.completedCount, total: item.itemCount })}</p>
            </div>
          ))}
        </section>

        <section style={card}>
          <h2 style={title}>{t("byFolder.title")}</h2>
          <p style={hint}>{t("byFolder.description")}</p>
          {dashboard.classBreakdown.length === 0 ? <p style={empty}>{t("byFolder.empty")}</p> : dashboard.classBreakdown.map((item) => (
            <div key={item.className} style={{ marginBottom: 10 }}>
              <div className="flex-row items-center justify-between" style={{ marginBottom: 2, gap: 8 }}>
                <p style={{ color: colors.text, fontWeight: 600, fontSize: 14 }}>{item.className}</p>
                <p style={meta}>{t("byFolder.done", { completed: item.completedCount, total: item.itemCount })}</p>
              </div>
              <p style={meta}>{t("byFolder.minSpent", { minutes: Math.round(item.minutesSpent), percent: Math.round(item.averageProgress) })}</p>
              <p style={meta}>{t("byFolder.lastActivity", { date: item.lastUpdatedAt ? item.lastUpdatedAt.split(" ")[0] : t("byFolder.notAvailable") })}</p>
            </div>
          ))}
        </section>

        <section style={card}>
          <h2 style={title}>{t("recentActivity.title")}</h2>
          <p style={hint}>{t("recentActivity.description")}</p>
          {filteredRecentActivity.length === 0 ? <p style={empty}>{t("recentActivity.empty")}</p> : filteredRecentActivity.slice(0, 6).map((a, i) => (
            <div key={`${a.contentUri}-${a.createdAt}-${i}`} style={{ marginBottom: 10 }}>
              <p style={{ ...ellipsis, color: colors.text, fontWeight: 600 }}>{fileDisplayName(a.contentName)}</p>
              <p style={{ ...meta, marginTop: 2 }}>{a.isCompleted && a.eventType !== "error" ? eventTypeLabel.completed : eventTypeLabel[a.eventType] || a.eventType} - {contentTypeLabel[a.contentType]}
                {a.isCompleted || a.eventType === "error" ? "" : ` - ${t("recentActivity.percentDone", { percent: Math.round(a.progressPercent) })}`}</p>
            </div>
          ))}
        </section>
      </div>

      {isExportMenuOpen && (
        // RN <Modal transparent animationType="slide"> bottom sheet.
        <div className="fixed inset-0 z-[1500] flex flex-col justify-end" style={{ background: "rgba(0,0,0,0.4)" }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setIsExportMenuOpen(false); }}>
          <style>{"@keyframes sheet-slide{from{transform:translateY(100%)}to{transform:none}}"}</style>
          <div ref={exportSheet} role="dialog" aria-modal="true" aria-labelledby="export-menu-title" tabIndex={-1}
            style={{ outline: "none", background: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: "8px 8px 24px", animation: "sheet-slide 250ms ease-out" }}>
            <div className="self-center" style={{ width: 36, height: 4, borderRadius: 2, background: colors.border, marginBottom: 12 }} />
            <p id="export-menu-title" style={{ color: colors.textSecondary, fontSize: 13, fontWeight: 600, padding: "0 16px", marginBottom: 4 }}>{t("export.menuTitle")}</p>
            {EXPORT_ACTIONS.map(({ action, icon }) => (
              <button key={action} type="button" onClick={() => void handleExport(action)}
                className="flex flex-row items-center hover:bg-black/5" style={{ gap: 16, padding: "14px 16px", borderRadius: 12 }}>
                <Ionicons name={icon} size={22} color={colors.primary} />
                <span style={{ color: colors.text, fontSize: 16, fontWeight: 500 }}>{t(`export.${action}`)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
