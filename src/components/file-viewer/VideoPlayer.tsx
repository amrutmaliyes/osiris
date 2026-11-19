// Port of mobile EncryptedVideoPlayer.tsx: streams the encrypted source (local file
// or URL) through the `osirisvideo` protocol (bridge.rs serve_video), which decrypts
// only the byte ranges the player asks for, so playback starts at once and seeking works.
// Progress: ready → checkpoint 1%, a checkpoint every 10 s of playback, ≥95% → completed.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons } from "@/components/ui/Icon";
import { trackProgressEvent } from "@/services/progressTracker";

// Where each video was left, so closing and reopening it (e.g. back to the PDF and in again)
// continues instead of restarting. Mobile's resumePositions; ponytail: in memory for this session.
const resumePositions = new Map<string, number>();

const MEDIA_ERRORS = ["", "MEDIA_ERR_ABORTED", "MEDIA_ERR_NETWORK", "MEDIA_ERR_DECODE", "MEDIA_ERR_SRC_NOT_SUPPORTED"];

type Props = {
  source: string; userId?: number | null; contentUri?: string; contentName?: string; onClose?: () => void;
  /** Pauses playback when it turns true (one-way: resuming is left to the user). */
  paused?: boolean;
  resizeMode?: "fit" | "fill";
  /** Overlays drawn above the video (e.g. chapter quick access). */
  children?: React.ReactNode;
};

export default function VideoPlayer({ source, userId, contentUri, contentName, onClose, paused = false, resizeMode = "fit", children }: Props) {
  const { t } = useTranslation("fileViewer");
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<{ type?: string; cause?: string } | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const completed = useRef(false);
  const src = convertFileSrc(source, "osirisvideo");
  const trackingUri = contentUri || source;
  const trackingName = contentName || trackingUri.split("/").pop() || "Secure video";

  const track = useCallback((e: Omit<Parameters<typeof trackProgressEvent>[0], "userId" | "contentUri" | "contentName" | "contentType">) => {
    if (!userId) return;
    trackProgressEvent({ userId, contentUri: trackingUri, contentName: trackingName, contentType: "video", ...e })
      .catch((err) => console.warn("[VideoPlayer] tracking failed", err));
  }, [userId, trackingUri, trackingName]);

  const fail = useCallback((message: string, type?: string, cause?: string) => {
    console.error("[VideoPlayer] Playback error:", message, type, cause);
    setError(message || t("encryptedVideo.playbackError"));
    setErrorDetails({ type, cause });
    setIsBuffering(false);
    track({ eventType: "error" });
  }, [t, track]);

  useEffect(() => {
    setError(null);
    setErrorDetails(null);
    setIsBuffering(true);
    // A Matroska file the webview can't decode would otherwise sit as a black box.
    if (/\.mkv\b/i.test(source) && !document.createElement("video").canPlayType("video/x-matroska")) {
      fail(t("encryptedVideo.playbackError"), "MEDIA_ERR_SRC_NOT_SUPPORTED", "video/x-matroska");
    }
  }, [source, attempt, fail, t]);

  const onVideoError = async () => {
    const err = video.current?.error;
    // <video> hides the protocol's error body (HTTP status, decryption failure); fetch it for the cause.
    const cause = await fetch(src, { headers: { Range: "bytes=0-1" } })
      .then(async (r) => (r.ok ? undefined : await r.text()), (e) => String(e));
    fail(err?.message || t("encryptedVideo.playbackError"), MEDIA_ERRORS[err?.code ?? 0] || undefined, cause || err?.message);
  };

  // Mobile's native ticker: every 10 s while playing, a checkpoint at the current
  // position; the first one at ≥95% is sent as completed instead.
  useEffect(() => {
    completed.current = false;
    const id = setInterval(() => {
      const v = video.current;
      if (!v || !userId || v.paused || v.ended || !Number.isFinite(v.duration) || v.duration <= 0) return;
      const pct = Math.min(100, (v.currentTime / v.duration) * 100);
      const reachedEnd = pct >= 95 && !completed.current;
      if (reachedEnd) completed.current = true;
      track({
        eventType: reachedEnd ? "completed" : "checkpoint", progressPercent: reachedEnd ? 100 : pct,
        lastPosition: v.currentTime, totalUnits: v.duration, isCompleted: reachedEnd || undefined, completedItems: reachedEnd ? 1 : undefined,
      });
    }, 10000);
    return () => clearInterval(id);
  }, [source, attempt, userId, track]);

  useEffect(() => { if (paused) video.current?.pause(); }, [paused, attempt]);

  // Keep the position on close (not after the end) for resumePositions.
  useEffect(() => {
    const v = video.current;
    return () => { if (v && !v.ended && v.currentTime > 0) resumePositions.set(source, v.currentTime); };
  }, [source, attempt]);

  // Mobile's Back lives in the player's control bar, so it hides with the controls; WebKit's
  // native controls fade ~3 s after the pointer stops while playing, and so does this.
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const back = useRef<HTMLButtonElement>(null);
  const wake = () => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    // A keyboard-focused Back button never fades out (visible focus).
    idleTimer.current = setTimeout(() => setIdle(!video.current?.paused && document.activeElement !== back.current), 3000);
  };
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  const retryButton = { background: "#007AFF", padding: "10px 20px", borderRadius: 5 };
  if (error) {
    return (
      <div role="alert" className="h-full items-center justify-center" style={{ background: "#000", padding: 20 }}>
        <Ionicons name="alert-circle" size={48} color="#ff3b30" />
        <p style={{ color: "white", fontSize: 16, marginBottom: 20, textAlign: "center" }}>{t("video.errorLoadingVideo", { error })}</p>
        {errorDetails?.type && <p style={{ color: "white", fontSize: 14, opacity: 0.8, marginTop: 8, textAlign: "center" }}>{t("encryptedVideo.type", { type: errorDetails.type })}</p>}
        {errorDetails?.cause && <p style={{ color: "white", fontSize: 12, opacity: 0.6, marginTop: 4, textAlign: "center", overflowWrap: "anywhere" }}>{errorDetails.cause}</p>}
        <p style={{ color: "white", fontSize: 12, opacity: 0.7, marginTop: 10, marginBottom: 20, textAlign: "center", overflowWrap: "anywhere" }}>{t("video.source", { uri: source })}</p>
        <div className="flex-row" style={{ marginTop: 20 }}>
          <button type="button" style={retryButton} onClick={() => setAttempt((a) => a + 1)}><span style={{ color: "#fff", fontWeight: 600, fontSize: 16 }}>{t("video.retry")}</span></button>
          {onClose && <button type="button" style={{ ...retryButton, marginLeft: 10 }} onClick={onClose}><span style={{ color: "#fff", fontWeight: 600, fontSize: 16 }}>{t("video.close")}</span></button>}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full" style={{ background: "#000" }} onPointerMove={wake} onPointerDown={wake} onKeyDown={wake}>
      <video ref={video} key={`${src}-${attempt}`} src={src} controls autoPlay className="h-full w-full" style={{ objectFit: resizeMode === "fill" ? "fill" : "contain", background: "#000" }}
        // Mobile's onReady (every READY, including after a stall): checkpoint 1%.
        onCanPlay={() => { if (isBuffering) { setIsBuffering(false); track({ eventType: "checkpoint", progressPercent: 1 }); } }}
        onLoadedMetadata={(e) => { const at = resumePositions.get(source); if (at) e.currentTarget.currentTime = at; }}
        onWaiting={() => setIsBuffering(true)} onPlaying={() => { setIsBuffering(false); wake(); }} onPause={() => setIdle(false)}
        onEnded={() => { resumePositions.delete(source); setIsBuffering(false); track({ eventType: "completed", progressPercent: 100, isCompleted: true, completedItems: 1 }); }}
        onError={onVideoError} />
      {isBuffering && (
        <div role="status" className="absolute inset-0 items-center justify-center" style={{ zIndex: 15, background: "#000", padding: 20 }}>
          <ActivityIndicator size="large" color="#ffffff" />
          <p style={{ color: "#ffffff", marginTop: 12 }}>{t("encryptedVideo.preparing")}</p>
        </div>
      )}
      {children}
      {onClose && (
        // Mobile: right 56 inside the bar; here it sits just above WebKit's bar so it doesn't cover its buttons.
        <button ref={back} type="button" onClick={onClose} onFocus={wake} aria-label={t("video.goBack")} className="absolute flex flex-row items-center hover:brightness-125"
          style={{ right: 56, bottom: 52, zIndex: 100, background: "rgba(0, 0, 0, 0.65)", borderRadius: 18, padding: "8px 12px", opacity: idle ? 0 : 1, transition: "opacity 300ms", pointerEvents: idle ? "none" : "auto" }}>
          <Ionicons name="arrow-back" size={18} color="#fff" />
          <span style={{ color: "#fff", fontSize: 14, fontWeight: 600, marginLeft: 6 }}>{t("video.back")}</span>
        </button>
      )}
    </div>
  );
}
