// Port of mobile components/file-viewer/PdfViewer.tsx: paged PDF with header
// "page / total", prev/next footer, and per-page progress tracking (pdf.js renders).
// Zoom 0.5×–3× like mobile minScale/maxScale: trackpad pinch (ctrl+wheel) and ctrl/cmd +/-/0.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons } from "@/components/ui/Icon";
import { trackProgressEvent } from "@/services/progressTracker";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 1.25;
// WebKit refuses canvases much past this many pixels; cap the bitmap, CSS still zooms.
const MAX_CANVAS_PIXELS = 16_000_000;

type Props = { uri: string; userId?: number | null; contentUri?: string; contentName?: string; onClose: () => void };

export default function PdfViewer({ uri, userId, contentUri, contentName, onClose }: Props) {
  const { t } = useTranslation("fileViewer");
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Re-render when the pane, board scale or monitor density changes.
  const [renderWidth, setRenderWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setRenderWidth(el.getBoundingClientRect().width * window.devicePixelRatio);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  // Point (in box viewport px) that must stay put across a zoom change, and the zoom ratio.
  const anchor = useRef<{ x: number; y: number; r: number } | null>(null);
  const totalPages = doc?.numPages ?? 0;
  const trackingUri = contentUri || uri;
  const trackingName = contentName || trackingUri.split("/").pop() || "PDF";

  useEffect(() => {
    let cancelled = false;
    const task = pdfjs.getDocument(uri);
    task.promise.then((d) => { if (!cancelled) setDoc(d); }).catch((err) => {
      console.error("PDF Error:", err);
      if (!cancelled) { setError(t("pdf.couldNotLoad")); setIsLoading(false); }
    });
    return () => { cancelled = true; void task.destroy(); };
  }, [uri, t]);

  // Render the current page at fit-to-width (mobile fitPolicy 0) × zoom, at device resolution so
  // zoomed text stays sharp. Draws offscreen and swaps in, so pinching never flashes blank.
  useEffect(() => {
    if (!doc || !canvas.current || !box.current) return;
    let cancelled = false;
    let render: pdfjs.RenderTask | null = null;
    (async () => {
      const p = await doc.getPage(page);
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(
        ((renderWidth || box.current!.getBoundingClientRect().width * window.devicePixelRatio) / base.width) * zoom,
        Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)),
      );
      const vp = p.getViewport({ scale });
      const off = document.createElement("canvas");
      off.width = vp.width; off.height = vp.height;
      render = p.render({ canvasContext: off.getContext("2d")!, viewport: vp });
      await render.promise;
      if (cancelled) return;
      const c = canvas.current!;
      c.width = off.width; c.height = off.height;
      c.getContext("2d")!.drawImage(off, 0, 0);
      setIsLoading(false);
    })().catch((err) => { if (!cancelled && err?.name !== "RenderingCancelledException") { setError(t("pdf.couldNotLoad")); setIsLoading(false); } });
    return () => { cancelled = true; render?.cancel(); };
  }, [doc, page, zoom, renderWidth, t]);

  // New page: back to its top, and record progress.
  useEffect(() => {
    if (!doc) return;
    box.current?.scrollTo({ top: 0 });
    if (!userId) return;
    const isCompleted = page >= doc.numPages;
    trackProgressEvent({
      userId, contentUri: trackingUri, contentName: trackingName, contentType: "pdf",
      eventType: isCompleted ? "completed" : "checkpoint", progressPercent: Math.min(100, (page / doc.numPages) * 100),
      lastPosition: page, totalUnits: doc.numPages, isCompleted: isCompleted || undefined, completedItems: isCompleted ? 1 : undefined, eventValue: page,
    }).catch((e) => console.warn("[PdfViewer] Failed to track progress", e));
  }, [doc, page, userId, trackingUri, trackingName]);

  // Zooms around (x, y) in the box's viewport (default: its center).
  const zoomTo = (next: number, x?: number, y?: number) => {
    const b = box.current;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    if (!b || z === zoomRef.current) return;
    anchor.current = { x: x ?? b.clientWidth / 2, y: y ?? b.clientHeight / 2, r: z / zoomRef.current };
    zoomRef.current = z;
    setZoom(z);
  };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  // The canvas's CSS size follows zoom synchronously, so re-anchor the scroll before paint.
  useLayoutEffect(() => {
    const b = box.current, a = anchor.current;
    if (!b || !a) return;
    anchor.current = null;
    b.scrollLeft = (b.scrollLeft + a.x) * a.r - a.x;
    b.scrollTop = (b.scrollTop + a.y) * a.r - a.y;
  }, [zoom]);

  // Trackpad pinch arrives as ctrl+wheel; non-passive so the webview doesn't zoom itself.
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      // clientX and the rect are screen px; under the board scale (CSS zoom) layout px differ.
      const r = b.getBoundingClientRect(), k = b.offsetWidth / r.width;
      zoomToRef.current(zoomRef.current * Math.exp(-e.deltaY * 0.01), (e.clientX - r.left) * k, (e.clientY - r.top) * k);
    };
    b.addEventListener("wheel", onWheel, { passive: false });
    return () => b.removeEventListener("wheel", onWheel);
  }, []);

  // Mobile useKeepAwake(): keep the screen on while a PDF is open. WKWebView support varies,
  // so failures are only logged.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (released) void l.release(); else lock = l;
      } catch (e) {
        console.warn("[PdfViewer] Wake lock unavailable", e);
      }
    };
    // The browser drops the lock when the page is hidden; take it again on return.
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        const z = zoomRef.current;
        const next = e.key === "+" || e.key === "=" ? z * ZOOM_STEP : e.key === "-" ? z / ZOOM_STEP : e.key === "0" ? 1 : null;
        if (next !== null) { e.preventDefault(); zoomToRef.current(next); }
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown") setPage((p) => Math.min(totalPages, p + 1));
      if (e.key === "ArrowLeft" || e.key === "PageUp") setPage((p) => Math.max(1, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [totalPages]);

  const bar = { padding: 15, background: "#f8f8f8" };
  const nav = (disabled: boolean) => ({ padding: 10, borderRadius: 5, background: "#f0f0f0", opacity: disabled ? 0.5 : 1 });

  return (
    <div className="h-full" style={{ background: "#fff" }}>
      <div className="flex-row items-center justify-between" style={{ ...bar, borderBottom: "1px solid #eee" }}>
        <button type="button" onClick={onClose} aria-label={t("video.close")} className="flex" style={{ padding: 5 }}><Ionicons name="close" size={24} color="#000" /></button>
        <p style={{ fontSize: 16, fontWeight: 500, color: "#333" }}>{page} / {totalPages || "--"}</p>
        <div style={{ width: 30 }} />
      </div>
      <div ref={box} tabIndex={0} className="min-h-0 flex-1 overflow-auto" style={{ background: "#f0f0f0" }}>
        {error ? (
          <div role="alert" className="flex-1 items-center justify-center" style={{ padding: 20 }}>
            <Ionicons name="alert-circle" size={48} color="#ff3b30" />
            <p style={{ color: "#ff3b30", fontSize: 16, textAlign: "center", marginBottom: 20 }}>{t("pdf.failedToLoad")}</p>
            <p style={{ color: "#ff3b30", fontSize: 14, textAlign: "center", marginTop: 10 }}>{error}</p>
          </div>
        ) : <canvas ref={canvas} aria-label={t("pdf.page", { page, total: totalPages || "--" })} role="img"
          // Width follows zoom; auto margins center it when narrower and fall to 0 (scrollable) when wider.
          style={{ width: `${zoom * 100}%`, height: "auto", flexShrink: 0, margin: "0 auto" }} />}
        {isLoading && !error && (
          <div role="status" className="absolute inset-0 items-center justify-center" style={{ background: "rgba(255, 255, 255, 0.8)" }}>
            <ActivityIndicator size="large" color="#0000ff" />
            <p style={{ color: "#007AFF", marginTop: 10, fontSize: 16 }}>{t("pdf.loading")}</p>
          </div>
        )}
      </div>
      <div className="flex-row items-center justify-between" style={{ ...bar, borderTop: "1px solid #eee" }}>
        <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} aria-label={t("quiz.previous")} className="flex" style={nav(page <= 1)}>
          <Ionicons name="chevron-back" size={24} color={page <= 1 ? "#ccc" : "#000"} />
        </button>
        <p style={{ marginLeft: 10, marginRight: 10, fontSize: 14, color: "#555" }}>{t("pdf.page", { page, total: totalPages || "--" })}</p>
        <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} aria-label={t("quiz.next")} className="flex" style={nav(page >= totalPages)}>
          <Ionicons name="chevron-forward" size={24} color={page >= totalPages ? "#ccc" : "#000"} />
        </button>
      </div>
    </div>
  );
}
