// Port of mobile components/file-viewer/FileViewer.tsx (+ LoadingModal, ErrorModal).
// Decryption runs in Rust (bridge.rs); decrypted temp files are shown via the asset protocol.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useAppTheme } from "@/contexts/ThemeContext";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons, MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import Modal from "@/components/ui/Modal";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useViewingSession } from "@/hooks/useViewingSession";
import { fileDisplayName } from "@/utils/fileDisplayName";
import type { ProgressContentType } from "@/utils/database";
import type { ChapterCategory } from "@/components/file-browser/categories";
import type { FileItem } from "@/native/directory";
import { AnnotationLayer } from "./AnnotationLayer";
import { ChapterQuickAccess, type QuickAccessMode } from "./ChapterQuickAccess";
import PdfViewer from "./PdfViewer";
import QuizViewer from "./QuizViewer";
import VideoPlayer, { type SeriesControls } from "./VideoPlayer";

const MAX_RETRY_ATTEMPTS = 3;

export const MIME_TYPES: Record<string, string> = {
  mp4: "video/mp4", mov: "video/mp4", m4v: "video/mp4", mkv: "video/x-matroska", pdf: "application/pdf",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", xml: "application/xml",
};

/** Mobile's Dashboard/utils/fileUtils getMimeType (wider table; unknown → octet-stream). */
export const getMimeType = (filename: string) => {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const extra: Record<string, string> = {
    webm: "video/webm", "3gp": "video/3gpp", ts: "video/mp2t", m3u8: "application/x-mpegURL", doc: "application/msword",
    txt: "text/plain", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml", mp3: "audio/mpeg", wav: "audio/wav", zip: "application/zip",
  };
  return MIME_TYPES[ext] || extra[ext] || "application/octet-stream";
};

const detectMimeType = (uri: string) => {
  const path = uri.split("?")[0].toLowerCase();
  const fromQuery = decodeURIComponent(uri.match(/[?&]path=([^&]+)/)?.[1] ?? "").toLowerCase();
  const name = fromQuery || path;
  return name.endsWith(".xml") ? "application/xml" : MIME_TYPES[name.split(".").pop() || ""] || "application/octet-stream";
};
const extensionFor = (mime: string) => Object.entries(MIME_TYPES).find(([, m]) => m === mime)?.[0] || "bin";

const toProgressContentType = (mime: string): ProgressContentType =>
  mime.includes("video") ? "video" : mime.includes("pdf") ? "pdf" : mime.includes("xml") ? "quiz" : mime.includes("image") ? "image" : "other";

export type ViewerFile = { uri: string; name: string; mimeType: string; /** The clips, for a step series. */ steps?: ViewerFile[] };

type Props = {
  visible: boolean; fileUri: string; mimeType: string; fileName?: string; userId?: number | null; onClose: () => void;
  /** Categories of the chapter this file came from; enables the quick-access button on videos. */
  chapterCategories?: ChapterCategory[];
  /** Turns a chapter file into what a nested FileViewer needs. Required with `chapterCategories`. */
  resolveChapterFile?: (file: FileItem) => ViewerFile;
  /** Render inline (split-view side pane) instead of as its own full-window layer. */
  embedded?: boolean;
  videoResizeMode?: "fit" | "fill";
  /** Pauses a video opened in this viewer (one-way: resuming is left to the user). */
  paused?: boolean;
  /** Where to continue: seconds into a video, a page of a PDF, or which clip of a series (from 0). */
  startAt?: number;
  /** The clips of a step series: they play one after the other, by Next, in this viewer. */
  steps?: ViewerFile[];
};

/** PDFs from these categories get the quick-access button; picks open beside them (60/40) instead of on top. */
const SPLIT_PARENTS = ["lessonplan", "textbooks"];

export default function FileViewer({ steps, ...props }: Props) {
  return steps?.length ? <SeriesViewer key={props.fileUri} {...props} steps={steps} /> : <SingleViewer {...props} />;
}

function SeriesViewer({ steps, startAt, ...props }: Props & { steps: ViewerFile[] }) {
  const [index, setIndex] = useState(startAt ?? 0);
  const step = steps[index];
  const clips = steps.map(({ uri, name }) => ({ uri, name }));
  const isLast = index === steps.length - 1;
  // The next step's buttons appear where the last one's were, so the second half of a double click would
  // skip a step, or press End. Each move ignores further presses for a moment.
  const movedAt = useRef(0);
  const once = (move: () => void) => () => {
    if (Date.now() - movedAt.current < 700) return;
    movedAt.current = Date.now();
    move();
  };
  const series = {
    onPrevious: index > 0 ? once(() => setIndex(index - 1)) : undefined,
    onNext: isLast ? undefined : once(() => setIndex(index + 1)),
    onEnd: isLast ? once(props.onClose) : undefined,
  };
  return <SingleViewer {...props} fileUri={step.uri} fileName={step.name} mimeType={step.mimeType} listName={props.fileName} series={series} clips={clips} />;
}

type SingleProps = Omit<Props, "steps"> & {
  series?: SeriesControls;
  /** The name the chapter's lists show for this file, when it isn't its own (a step of a series). */
  listName?: string;
  /** All clips of the series, kept with each clip's progress. */
  clips?: { uri: string; name: string }[];
};

function SingleViewer({
  visible, fileUri, fileName, userId, mimeType, onClose, chapterCategories, resolveChapterFile, embedded, videoResizeMode, paused = false, startAt, series, listName, clips,
}: SingleProps) {
  const { t } = useTranslation("fileViewer");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decryptedPath, setDecryptedPath] = useState<string | null>(null);
  const [xmlContent, setXmlContent] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const resolvedMime = mimeType && mimeType !== "application/octet-stream" ? mimeType : detectMimeType(fileUri);
  const isVideo = resolvedMime === "video/mp4" || resolvedMime === "video/x-matroska";
  const contentType = toProgressContentType(resolvedMime);
  const contentName = fileName || fileUri.split("/").pop() || "Untitled";
  const mounted = useRef(true);
  const [quickMode, setQuickMode] = useState<QuickAccessMode>(null);
  const [chapterFile, setChapterFile] = useState<ViewerFile | null>(null);
  const [sideMax, setSideMax] = useState(false);
  const [penOn, setPenOn] = useState(false);
  // A new file opens with the pen off.
  useEffect(() => setPenOn(false), [fileUri]);
  // Which file's pages or questions are on screen; time spent loading, or on a file that fails, isn't counted.
  const [shownUri, setShownUri] = useState("");
  const onShown = useCallback(() => setShownUri(fileUri), [fileUri]);
  const onPlayed = useViewingSession(visible, !!fileUri && shownUri === fileUri, userId, fileUri, contentName, contentType, clips);
  const isSplitParent = !!resolveChapterFile && !!chapterCategories?.some((c) => SPLIT_PARENTS.includes(c.id) && c.files.some((f) => f.name === contentName));
  const closeSide = useCallback(() => { setChapterFile(null); setSideMax(false); }, []);
  // Focus moves into the full-window viewer (so Escape reaches it), stays there, and returns on close.
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog, !embedded && !error && !isLoading);

  useEffect(() => { invoke("cleanup_decrypted_files").catch(() => undefined); }, []);
  useEffect(() => () => { if (decryptedPath) invoke("delete_decrypted_file", { path: decryptedPath }).catch(() => undefined); }, [decryptedPath]);

  const load = useCallback(async () => {
    setShownUri("");
    if (!visible || !fileUri) return;
    // Videos decrypt inside the player (it shows its own "Preparing secure video..." state).
    if (isVideo) { setIsLoading(false); return; }
    setIsLoading(true);
    setError(null);
    try {
      if (resolvedMime === "application/xml") {
        const text = await invoke<string>("read_quiz_text", { source: fileUri });
        if (mounted.current) setXmlContent(text);
      } else if (["application/pdf", "image/jpeg", "image/png", "image/gif"].includes(resolvedMime)) {
        const path = await invoke<string>("decrypt_to_file", { source: fileUri, extension: extensionFor(resolvedMime) });
        if (mounted.current) setDecryptedPath(path);
      }
      if (mounted.current) setIsLoading(false);
    } catch (err) {
      console.error("[FileViewer] Error processing file:", err);
      if (mounted.current) {
        // Mobile's keys per path; Rust rejections are plain strings, so users get the translated text.
        const key = !/^https?:\/\//i.test(fileUri) ? "fileViewer.failedToProcessFile"
          : resolvedMime === "application/xml" ? "fileViewer.failedToLoadFile" : "fileViewer.failedToDecryptFile";
        setError(err instanceof Error ? err.message : t(key));
        setIsLoading(false);
      }
    }
  }, [visible, fileUri, isVideo, resolvedMime, t]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; };
  }, [load, retryCount]);

  const handleClose = onClose;

  const handleRetry = () => {
    if (retryCount >= MAX_RETRY_ATTEMPTS) { setError(t("fileViewer.maxRetriesReached")); return; }
    setRetryCount((c) => c + 1);
  };

  if (error) return <ErrorModal error={error} retryCount={retryCount} onRetry={handleRetry} onClose={handleClose} fileUri={fileUri} />;
  if (isLoading) {
    return embedded
      ? <div role="status" className="flex-1 items-center justify-center"><ActivityIndicator size="large" color="#fff" /></div>
      : <LoadingModal onClose={handleClose} />;
  }

  const common = { userId, contentUri: fileUri, contentName, onClose: handleClose };
  const quickAccess = (currentFileNames: string[], onOpenFile: (f: FileItem) => void) => chapterCategories?.length && resolveChapterFile ? (
    <ChapterQuickAccess categories={chapterCategories} mode={quickMode} onModeChange={setQuickMode} currentFileNames={currentFileNames} onOpenFile={onOpenFile} />
  ) : null;
  let body: React.ReactNode = null;
  if (isVideo) {
    body = (
      // Keyed: each step of a series gets its own player, which reports what was watched as it goes.
      <VideoPlayer key={fileUri} source={fileUri} startAt={startAt} {...common} onPlayed={onPlayed} paused={paused || quickMode !== null} resizeMode={videoResizeMode} series={series}>
        {quickAccess([listName ?? contentName], (f) => setChapterFile(resolveChapterFile!(f)))}
      </VideoPlayer>
    );
  } else if (resolvedMime === "application/xml") body = xmlContent !== null ? <QuizViewer xmlContent={xmlContent} {...common} onShown={onShown} /> : null;
  else if (decryptedPath && resolvedMime === "application/pdf") {
    const pdf = <PdfViewer uri={convertFileSrc(decryptedPath)} startAt={startAt} {...common} onShown={onShown} />;
    if (!isSplitParent) body = pdf;
    else {
      const sideLabel = { color: "#fff", fontSize: 12, fontWeight: 600 };
      const sideButtons = (
        <>
          <button type="button" onClick={() => setSideMax((m) => !m)} aria-label={t(sideMax ? "quickAccess.restore" : "quickAccess.maximize")} className="flex flex-row items-center hover:brightness-125" style={{ gap: 4 }}>
            <MaterialIcon name={sideMax ? "fullscreen-exit" : "fullscreen"} size={24} color="#fff" />
            <span style={sideLabel}>{t(sideMax ? "quickAccess.restoreShort" : "quickAccess.maximize")}</span>
          </button>
          <button type="button" onClick={closeSide} aria-label={t("quickAccess.close")} className="flex flex-row items-center hover:brightness-125" style={{ gap: 4 }}>
            <MaterialIcon name="close" size={22} color="#fff" />
            <span style={sideLabel}>{t("quickAccess.close")}</span>
          </button>
        </>
      );
      body = (
        <div className="h-full flex-row" style={{ background: "#000" }}>
          {/* Hidden, not unmounted, while the side pane is maximised so the PDF keeps its page. */}
          <div className="min-w-0" style={{ flex: 6, display: chapterFile && sideMax ? "none" : "flex" }}>{pdf}</div>
          {chapterFile && (
            <div className="min-w-0" style={{ flex: 4, background: "#000" }}>
              {!sideMax && (
                <div className="flex-row items-center" style={{ gap: 14, padding: "10px 12px", background: "#14161f" }}>
                  <p className="min-w-0 flex-1 truncate" style={{ color: "#fff", fontSize: 14, fontWeight: 600 }}>{fileDisplayName(chapterFile.name)}</p>
                  {sideButtons}
                </div>
              )}
              <FileViewer key={chapterFile.uri} embedded visible fileUri={chapterFile.uri} fileName={chapterFile.name} mimeType={chapterFile.mimeType} steps={chapterFile.steps}
                userId={userId} onClose={closeSide} videoResizeMode={sideMax ? "fill" : "fit"}
                // Same as the full-screen player: browsing chapter resources pauses the video.
                paused={quickMode !== null} />
              {sideMax && <div className="absolute flex-row" style={{ top: 12, right: 12, gap: 14, padding: 8, borderRadius: 20, background: "rgba(0,0,0,0.55)", zIndex: 120 }}>{sideButtons}</div>}
            </div>
          )}
          {quickAccess(chapterFile ? [contentName, chapterFile.name] : [contentName], (f) => { setChapterFile(resolveChapterFile!(f)); setQuickMode(null); })}
        </div>
      );
    }
  }
  else if (decryptedPath && resolvedMime.startsWith("image/")) {
    body = (
      <div className="h-full items-center justify-center" style={{ background: "#000", padding: 10 }}>
        <img src={convertFileSrc(decryptedPath)} alt={contentName} onLoad={onShown} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        <button type="button" onClick={handleClose} aria-label={t("video.goBack")} className="absolute flex flex-row items-center"
          style={{ top: 20, right: 20, background: "rgba(0,0,0,0.5)", borderRadius: 20, width: 40, height: 40, justifyContent: "center" }}>
          <Ionicons name="close" size={24} color="#fff" />
        </button>
      </div>
    );
  } else if (!decryptedPath) {
    body = (
      <div className="h-full items-center justify-center" style={{ background: "#000", padding: 20 }}>
        <p style={{ color: "#fff", fontSize: 16, textAlign: "center", marginBottom: 20 }}>{t("fileViewer.unsupportedFileType", { type: resolvedMime || t("fileViewer.unknown") })}</p>
        <button type="button" onClick={handleClose} style={{ background: "#007AFF", padding: "12px 20px", borderRadius: 5, color: "#fff", fontWeight: 600 }}>{t("video.close")}</button>
      </div>
    );
  }

  // Side pane of a split view: render in place, no layer of its own.
  if (embedded) return <div className="min-h-0 flex-1">{body}</div>;

  return (
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={contentName} className="fixed inset-0 z-[1200] outline-none" style={{ animation: "viewer-in 250ms ease-out" }}
      // Escape leaves the pen first, then peels the quick-access panel, then the split view's side pane, then closes.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        if (penOn) setPenOn(false);
        else if (quickMode) setQuickMode(null);
        else if (chapterFile && isSplitParent) closeSide();
        else handleClose();
      }}>
      <style>{"@keyframes viewer-in{from{transform:translateY(100%)}to{transform:none}}"}</style>
      {/* Quizzes are clicked through, not read off, so they get no pen. */}
      {resolvedMime === "application/xml" ? body : (
        <AnnotationLayer active={penOn} onActiveChange={setPenOn} buttonHidden={quickMode !== null || (!!chapterFile && !isSplitParent)}>{body}</AnnotationLayer>
      )}
      {chapterFile && !isSplitParent && (
        <FileViewer visible fileUri={chapterFile.uri} fileName={chapterFile.name} mimeType={chapterFile.mimeType} steps={chapterFile.steps} userId={userId} onClose={() => setChapterFile(null)} />
      )}
    </div>
  );
}

function LoadingModal({ onClose }: { onClose: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation("fileViewer");
  return (
    <Modal visible onRequestClose={onClose} overlay="rgba(0, 0, 0, 0.7)" labelledBy="viewer-loading-title">
      <div role="status" className="items-center" style={{ background: theme.colors.background, padding: 24, borderRadius: 12, width: "80%", maxWidth: 300, margin: 20, boxShadow: theme.shadows.lg }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <p id="viewer-loading-title" style={{ color: theme.colors.text, fontSize: 18, fontWeight: 600, marginBottom: 8, marginTop: 28, textAlign: "center" }}>{t("loadingModal.loading")}</p>
        <p style={{ color: theme.colors.textSecondary, fontSize: 14, textAlign: "center", lineHeight: "20px", marginTop: 4 }}>{t("loadingModal.subtext")}</p>
      </div>
    </Modal>
  );
}

function ErrorModal({ error, retryCount, onRetry, onClose, fileUri }: { error: string; retryCount: number; onRetry: () => void; onClose: () => void; fileUri: string }) {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("fileViewer");
  const isMax = retryCount >= MAX_RETRY_ATTEMPTS;
  const message = isMax ? t("errorModal.unableToLoad") : error.includes("decrypt") ? t("errorModal.decryptFailed") : error || t("errorModal.unknownError");
  const btn = { borderRadius: 8, padding: "12px 20px", minWidth: 100, boxShadow: theme.shadows.sm };
  return (
    <Modal visible onRequestClose={onClose} labelledBy="viewer-error-title">
      <div role="alert" className="items-center" style={{ background: colors.background, borderRadius: 12, padding: 24, width: "90%", maxWidth: 400, boxShadow: theme.shadows.md }}>
        <Ionicons name={isMax ? "alert-circle-outline" : "warning-outline"} size={48} color={isMax ? colors.warning : colors.error} style={{ marginBottom: 16 }} />
        <ThemedText as="h2" id="viewer-error-title" type="title" style={{ marginBottom: 8, textAlign: "center" }}>{isMax ? t("errorModal.maxRetriesReached") : t("errorModal.errorLoadingFile")}</ThemedText>
        <ThemedText style={{ textAlign: "center", lineHeight: "20px", marginBottom: 4 }}>{message}</ThemedText>
        {!isMax && <ThemedText style={{ marginTop: 4, marginBottom: 16, opacity: 0.8 }}>{t("errorModal.attempt", { current: retryCount + 1, max: MAX_RETRY_ATTEMPTS })}</ThemedText>}
        <div className="w-full flex-row" style={{ marginTop: 20, gap: 12 }}>
          {!isMax && (
            <button type="button" onClick={onRetry} style={{ ...btn, background: colors.primary }}><ThemedText as="span" type="button" style={{ color: "white" }}>{retryCount > 0 ? t("errorModal.tryAgain") : t("errorModal.retry")}</ThemedText></button>
          )}
          <button type="button" onClick={isMax ? onRetry : onClose} style={{ ...btn, background: isMax ? colors.primary : colors.error, flex: isMax ? 1 : undefined }}>
            <ThemedText as="span" type="button" style={{ color: "white" }}>{isMax ? t("errorModal.tryAgain") : t("errorModal.close")}</ThemedText>
          </button>
        </div>
        {import.meta.env.DEV && (
          <div className="w-full" style={{ marginTop: 20, padding: 10, borderRadius: 5, background: colors.surface }}>
            <ThemedText style={{ fontFamily: '"Droid Sans Mono", monospace', fontSize: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{`URI: ${fileUri}\nError: ${error}`}</ThemedText>
          </div>
        )}
      </div>
    </Modal>
  );
}
