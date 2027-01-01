// Port of mobile EncryptedVideoPlayer.tsx: streams the encrypted source (local file
// or URL) through the `osirisvideo` protocol (bridge.rs serve_video), which decrypts
// only the byte ranges the player asks for, so playback starts at once and seeking works.
// Progress: ready → checkpoint 1%, then the stretches that were played.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons } from "@/components/ui/Icon";
import VideoControls from "./VideoControls";
import { trackProgressEvent } from "@/services/progressTracker";

// Where each video was left, so closing and reopening it (e.g. back to the PDF and in again)
// continues instead of restarting. Mobile's resumePositions; ponytail: in memory for this session.
const resumePositions = new Map<string, number>();

const REPORT_EVERY_S = 5;
const MEDIA_ERRORS = ["", "MEDIA_ERR_ABORTED", "MEDIA_ERR_NETWORK", "MEDIA_ERR_DECODE", "MEDIA_ERR_SRC_NOT_SUPPORTED"];

/** Moves through a step series. Each is set only when it applies to the step on screen. */
export type SeriesControls = { onPrevious?: () => void; onNext?: () => void; /** Set on the last step: closes the series. */ onEnd?: () => void };

type Props = {
  source: string; userId?: number | null; contentUri?: string; contentName?: string; onClose?: () => void;
  /** Seconds of playback since the last call. */
  onPlayed?: (seconds: number) => void;
  /** Seconds to start at, unless this session already left the video somewhere. */
  startAt?: number;
  /** Pauses playback when it turns true (one-way: resuming is left to the user). */
  paused?: boolean;
  resizeMode?: "fit" | "fill" | "zoom";
  series?: SeriesControls;
  /** Overlays drawn above the video (e.g. chapter quick access). */
  children?: React.ReactNode;
};

export default function VideoPlayer({ source, userId, contentUri, contentName, onClose, onPlayed, startAt, paused = false, resizeMode = "zoom", series, children }: Props) {
  const { t } = useTranslation("fileViewer");
  const [error, setError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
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
    setError(t("encryptedVideo.playbackError"));
    setIsBuffering(false);
    track({ eventType: "error" });
  }, [t, track]);

  useEffect(() => {
    setError(null);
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

  // Each stretch that really played is reported every few seconds, and on pause, seek, end and
  // close. Enough of them together complete the video, so skipping to the end doesn't.
  const stretch = useRef<{ from: number; to: number } | null>(null);
  const report = useCallback(() => {
    const s = stretch.current, v = video.current;
    stretch.current = null;
    if (!s || !v || s.to <= s.from || !Number.isFinite(v.duration) || v.duration <= 0) return;
    onPlayed?.((s.to - s.from) / (v.playbackRate || 1));
    track({ eventType: "checkpoint", lastPosition: s.to, totalUnits: v.duration, seen: { ...s, total: v.duration } });
  }, [onPlayed, track]);
  const onTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (v.seeking) return;
    const s = stretch.current ??= { from: v.currentTime, to: v.currentTime };
    // `seeking` normally ends the stretch first; a jump that slipped past it isn't playback.
    if (v.currentTime < s.to || v.currentTime - s.to > 2 * Math.max(1, v.playbackRate)) { report(); stretch.current = { from: v.currentTime, to: v.currentTime }; return; }
    s.to = v.currentTime;
    if (s.to - s.from >= REPORT_EVERY_S) { report(); stretch.current = { from: v.currentTime, to: v.currentTime }; }
  };
  // A layout effect: its cleanup runs before the viewer's session closes, so the last stretch counts.
  useLayoutEffect(() => () => report(), [report, source, attempt]);

  useEffect(() => { if (paused) video.current?.pause(); }, [paused, attempt]);

  // Keep the position on close (not after the end) for resumePositions.
  useEffect(() => {
    const v = video.current;
    return () => { if (v && !v.ended && v.currentTime > 0) resumePositions.set(source, v.currentTime); };
  }, [source, attempt]);

  // The controls fade 5 s after the last sign of the user while playing, like ExoPlayer's.
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const controls = useRef<HTMLDivElement>(null);
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    // Never while a control is focused with the keyboard (visible focus) or a menu is open.
    idleTimer.current = setTimeout(() => setIdle(!video.current?.paused && !controls.current?.querySelector(":focus-visible, [role=menu]")), 5000);
  }, []);
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  // Space plays and pauses wherever the focus is, except on a control reached with the keyboard,
  // which Space presses as usual. Only the player on top listens (one can be open over another).
  const root = useRef<HTMLDivElement>(null);
  // The button pressed to get to this step went with the last player; without focus in here, Escape isn't heard.
  useEffect(() => { if (document.activeElement === document.body) root.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = video.current, target = e.target as HTMLElement;
      if (e.key !== " " || e.repeat || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !v || paused) return;
      const top = [...document.querySelectorAll("[role=dialog]:not([inert]),[role=alertdialog]")].pop();
      if (!top?.contains(root.current)) return;
      if (target.closest("input:not([type=range]),textarea,select,[role=menu]") || target.closest("button,a")?.matches(":focus-visible")) return;
      e.preventDefault();
      if (v.paused) void v.play(); else v.pause();
      wake();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, wake]);

  const retryButton = { background: "#007AFF", padding: "10px 20px", borderRadius: 5 };
  if (error) {
    return (
      <div role="alert" className="h-full items-center justify-center" style={{ background: "#000", padding: 20 }}>
        <Ionicons name="alert-circle" size={48} color="#ff3b30" />
        <p style={{ color: "white", fontSize: 16, marginBottom: 20, textAlign: "center", maxWidth: 560 }}>{error}</p>
        <div className="flex-row" style={{ marginTop: 20 }}>
          <button type="button" style={retryButton} onClick={() => setAttempt((a) => a + 1)}><span style={{ color: "#fff", fontWeight: 600, fontSize: 16 }}>{t("video.retry")}</span></button>
          {/* A damaged step must not block the ones after it: they can't be reached from the list. */}
          {series?.onNext && <button type="button" style={{ ...retryButton, marginLeft: 10 }} onClick={series.onNext}><span style={{ color: "#fff", fontWeight: 600, fontSize: 16 }}>{t("video.next")}</span></button>}
          {onClose && <button type="button" style={{ ...retryButton, marginLeft: 10 }} onClick={onClose}><span style={{ color: "#fff", fontWeight: 600, fontSize: 16 }}>{t("video.close")}</span></button>}
        </div>
      </div>
    );
  }

  return (
    <div ref={root} tabIndex={-1} data-autofocus className="h-full outline-none" style={{ background: "#000" }} onPointerMove={wake} onPointerDown={wake} onKeyDown={wake}>
      <video ref={video} key={`${src}-${attempt}`} src={src} autoPlay onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play(); else v.pause(); }} className="h-full w-full" style={{ objectFit: { fit: "contain", fill: "fill", zoom: "cover" }[resizeMode] as "cover", background: "#000" }}
        // Mobile's onReady (every READY, including after a stall): checkpoint 1%.
        onCanPlay={() => { if (isBuffering) { setIsBuffering(false); track({ eventType: "checkpoint", progressPercent: 1 }); } }}
        // A step of a series always starts from its beginning.
        onLoadedMetadata={(e) => { const at = series ? 0 : resumePositions.get(source) ?? startAt; if (at) e.currentTarget.currentTime = at; }}
        onWaiting={() => setIsBuffering(true)} onPlaying={() => { setIsBuffering(false); wake(); }} onPause={() => { report(); setIdle(false); }} onTimeUpdate={onTimeUpdate} onSeeking={report}
        onEnded={() => { report(); resumePositions.delete(source); setIsBuffering(false); }}
        onError={onVideoError} />
      {isBuffering && (
        <div role="status" className="absolute inset-0 items-center justify-center" style={{ zIndex: 15, background: "#000", padding: 20 }}>
          <ActivityIndicator size="large" color="#ffffff" />
          <p style={{ color: "#ffffff", marginTop: 12 }}>{t("encryptedVideo.preparing")}</p>
        </div>
      )}
      <VideoControls ref={controls} key={`controls-${src}-${attempt}`} video={video} hidden={paused || (idle && !isBuffering)} busy={isBuffering} onUse={wake} onClose={onClose} series={series} />
      {children}
    </div>
  );
}
