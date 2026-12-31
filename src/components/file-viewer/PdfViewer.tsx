// Port of mobile components/file-viewer/PdfViewer.tsx: pages scroll one under another, with header
// "page / total", prev/next footer, and per-page progress tracking (pdf.js renders).
// Zoom 0.5×–3× like mobile minScale/maxScale: trackpad pinch (ctrl+wheel) and ctrl/cmd +/-/0.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons } from "@/components/ui/Icon";
import { useKeepAwake } from "@/hooks/useKeepAwake";
import { trackProgressEvent } from "@/services/progressTracker";
import { SnapshotArea } from "./AnnotationLayer";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const PAGE_READ_MS = 2000;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 1.25;
// WebKit refuses canvases much past this many pixels; cap the bitmap, CSS still zooms.
const MAX_CANVAS_PIXELS = 16_000_000;

type Props = { uri: string; userId?: number | null; contentUri?: string; contentName?: string; onClose: () => void;
  /** The book opened and its pages are on screen. */
  onShown?: () => void;
  /** Page to open at. */
  startAt?: number };

export default function PdfViewer({ uri, userId, contentUri, contentName, onShown, onClose, startAt = 1 }: Props) {
  const { t } = useTranslation("fileViewer");
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(Math.max(1, Math.floor(startAt)));
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Re-render when the pane, board scale or monitor density changes.
  const [renderWidth, setRenderWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setRenderWidth(el.getBoundingClientRect().width * window.devicePixelRatio);
      // The pages grow and shrink with the width: stay at the same place in the book.
      const { top, width } = at.current;
      if (width && el.clientWidth && el.clientWidth !== width) {
        el.scrollTop = top * (el.clientWidth / width);
        at.current = { top: el.scrollTop, width: el.clientWidth };
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  const shown = !!doc && !isLoading && !error;
  useEffect(() => { if (shown) onShown?.(); }, [shown, onShown]);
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
    task.promise.then((d) => { if (!cancelled) { setPage((p) => Math.min(p, d.numPages)); setDoc(d); } }).catch((err) => {
      console.error("PDF Error:", err);
      if (!cancelled) { setError(t("pdf.couldNotLoad")); setIsLoading(false); }
    });
    return () => { cancelled = true; void task.destroy(); };
  }, [uri, t]);

  // Every page's shape, so the whole book can be laid out before its pages are drawn.
  // ponytail: asks for all pages up front; estimate from page 1 if thousand-page books open slowly.
  const [ratios, setRatios] = useState<number[] | null>(null);
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    const ratio = async (n: number) => { const v = (await doc.getPage(n)).getViewport({ scale: 1 }); return v.width / v.height; };
    void Promise.all(Array.from({ length: doc.numPages }, (_, i) => ratio(i + 1).catch(() => 1 / Math.SQRT2)))
      .then((all) => { if (!cancelled) setRatios(all); });
    return () => { cancelled = true; };
  }, [doc]);

  // The page in the middle of the view is the current one. `at` is the last known scroll position and
  // the width it was measured at; a jump sets it too, so landing on a short page still counts as that page.
  const at = useRef({ top: 0, width: 0 });
  const onScroll = () => {
    const b = box.current;
    if (!b || !ratios || Math.abs(b.scrollTop - at.current.top) < 1) return;
    at.current = { top: b.scrollTop, width: b.clientWidth };
    const pages = [...b.children] as HTMLElement[], middle = b.scrollTop + b.clientHeight / 2;
    const next = pages.findIndex((el) => el.offsetTop > middle);
    setPage(b.scrollTop + b.clientHeight >= b.scrollHeight - 1 || next < 0 ? pages.length : Math.max(1, next));
  };
  const goTo = (n: number) => {
    const b = box.current, el = b?.children[n - 1] as HTMLElement | undefined;
    if (!b || !el) return;
    b.scrollTop = el.offsetTop;
    at.current = { top: b.scrollTop, width: b.clientWidth };
    setPage(n);
  };
  const nav = useRef({ goTo, page });
  nav.current = { goTo, page };
  useLayoutEffect(() => { if (ratios) nav.current.goTo(nav.current.page); }, [ratios]);

  // Record progress on the current page.
  useEffect(() => {
    if (!doc || !userId) return;
    const track = (seen?: { from: number; to: number; total: number }) => trackProgressEvent({
      userId, contentUri: trackingUri, contentName: trackingName, contentType: "pdf", eventType: "checkpoint", lastPosition: page, totalUnits: doc.numPages, seen,
    }).catch((e) => console.warn("[PdfViewer] Failed to track progress", e));
    // Not for every page that flies past in a fast scroll.
    const settled = setTimeout(() => void track(), 300);
    // A page counts as read once it has stayed on screen, so flicking to the last page doesn't finish a book.
    const read = setTimeout(() => void track({ from: page - 1, to: page, total: doc.numPages }), PAGE_READ_MS);
    return () => { clearTimeout(settled); clearTimeout(read); };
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

  // The pages' CSS size follows zoom synchronously, so re-anchor the scroll before paint.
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

  useKeepAwake();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (box.current?.closest("[inert]")) return; // the pen is on: its strokes belong to this page
      if (e.ctrlKey || e.metaKey) {
        const z = zoomRef.current;
        const next = e.key === "+" || e.key === "=" ? z * ZOOM_STEP : e.key === "-" ? z / ZOOM_STEP : e.key === "0" ? 1 : null;
        if (next !== null) { e.preventDefault(); zoomToRef.current(next); }
        return;
      }
      const step = e.key === "ArrowRight" || e.key === "PageDown" ? 1 : e.key === "ArrowLeft" || e.key === "PageUp" ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      nav.current.goTo(nav.current.page + step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onDrawn = useCallback(() => setIsLoading(false), []);

  const bar = { padding: 15, background: "#f8f8f8" };
  const navButton = (disabled: boolean) => ({ padding: 10, borderRadius: 5, background: "#f0f0f0", opacity: disabled ? 0.5 : 1 });

  return (
    <div className="h-full" style={{ background: "#fff" }}>
      <div className="flex-row items-center justify-between" style={{ ...bar, borderBottom: "1px solid #eee" }}>
        <button type="button" onClick={onClose} aria-label={t("video.close")} className="flex" style={{ padding: 5 }}><Ionicons name="close" size={24} color="#000" /></button>
        <p style={{ fontSize: 16, fontWeight: 500, color: "#333" }}>{page} / {totalPages || "--"}</p>
        <div style={{ width: 30 }} />
      </div>
      {/* The pen's Snapshot saves this page area, not the header and page controls around it. */}
      <SnapshotArea className="min-h-0 flex-1">
      <div ref={box} tabIndex={0} onScroll={onScroll} className="min-h-0 flex-1 overflow-auto" style={{ background: "#f0f0f0" }}>
        {error ? (
          <div role="alert" className="flex-1 items-center justify-center" style={{ padding: 20 }}>
            <Ionicons name="alert-circle" size={48} color="#ff3b30" />
            <p style={{ color: "#ff3b30", fontSize: 16, textAlign: "center", marginBottom: 20 }}>{t("pdf.failedToLoad")}</p>
            <p style={{ color: "#ff3b30", fontSize: 14, textAlign: "center", marginTop: 10 }}>{error}</p>
          </div>
        ) : doc && ratios?.map((ratio, i) => (
          <PdfPage key={i} doc={doc} number={i + 1} ratio={ratio} zoom={zoom} renderWidth={renderWidth} box={box} label={t("pdf.page", { page: i + 1, total: totalPages })} failed={t("pdf.couldNotLoad")} onDrawn={onDrawn} />
        ))}
      </div>
        {isLoading && !error && (
          <div role="status" className="absolute inset-0 items-center justify-center" style={{ background: "rgba(255, 255, 255, 0.8)" }}>
            <ActivityIndicator size="large" color="#0000ff" />
            <p style={{ color: "#007AFF", marginTop: 10, fontSize: 16 }}>{t("pdf.loading")}</p>
          </div>
        )}
      </SnapshotArea>
      <div className="flex-row items-center justify-between" style={{ ...bar, borderTop: "1px solid #eee" }}>
        <button type="button" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={t("quiz.previous")} className="flex" style={navButton(page <= 1)}>
          <Ionicons name="chevron-back" size={24} color={page <= 1 ? "#ccc" : "#000"} />
        </button>
        <p style={{ marginLeft: 10, marginRight: 10, fontSize: 14, color: "#555" }}>{t("pdf.page", { page, total: totalPages || "--" })}</p>
        <button type="button" onClick={() => goTo(page + 1)} disabled={page >= totalPages} aria-label={t("quiz.next")} className="flex" style={navButton(page >= totalPages)}>
          <Ionicons name="chevron-forward" size={24} color={page >= totalPages ? "#ccc" : "#000"} />
        </button>
      </div>
    </div>
  );
}

/** One page, drawn while it is on screen or close to it; the rest of the book is blank paper of the right size. */
function PdfPage({ doc, number, ratio, zoom, renderWidth, box, label, failed, onDrawn }: {
  doc: pdfjs.PDFDocumentProxy; number: number; ratio: number; zoom: number; renderWidth: number; box: React.RefObject<HTMLDivElement | null>;
  label: string; failed: string; onDrawn: () => void;
}) {
  const paper = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), { root: box.current, rootMargin: "75% 0px" });
    observer.observe(paper.current!);
    return () => observer.disconnect();
  }, [box]);

  // Fit-to-width (mobile fitPolicy 0) × zoom, at device resolution so zoomed text stays sharp.
  // Draws offscreen and swaps in, so pinching never flashes blank.
  useEffect(() => {
    if (!near || !renderWidth) return;
    let cancelled = false;
    let render: pdfjs.RenderTask | null = null;
    const draw = async () => {
      const p = await doc.getPage(number);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: Math.min((renderWidth / base.width) * zoom, Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height))) });
      const off = document.createElement("canvas");
      off.width = vp.width; off.height = vp.height;
      render = p.render({ canvasContext: off.getContext("2d")!, viewport: vp });
      await render.promise;
      const c = canvas.current;
      if (cancelled || !c) return;
      c.width = off.width; c.height = off.height;
      c.getContext("2d")!.drawImage(off, 0, 0);
      c.dataset.drawn = "true";
      setError(false);
      onDrawn();
    };
    // A page that is already showing waits for the pinch or resize to settle.
    const timer = setTimeout(() => void draw().catch((err) => {
      if (cancelled || err?.name === "RenderingCancelledException") return;
      console.error(`PDF page ${number} failed:`, err);
      setError(true);
      onDrawn();
    }), canvas.current?.dataset.drawn ? 120 : 0);
    return () => { cancelled = true; clearTimeout(timer); render?.cancel(); };
  }, [doc, number, near, zoom, renderWidth, onDrawn]);

  return (
    // Everything is relative to the width, so zooming and resizing scale the whole book evenly.
    // Auto margins center it when narrower and fall to 0 (scrollable) when wider.
    <div ref={paper} style={{ width: `${zoom * 100}%`, aspectRatio: ratio, margin: `0 auto ${1.5 * zoom}%`, background: "#fff" }}>
      {near && <canvas ref={canvas} aria-label={label} role="img" className="h-full w-full" />}
      {error && <p role="alert" className="absolute" style={{ top: 40, left: 20, right: 20, color: "#ff3b30", fontSize: 16, textAlign: "center" }}>{failed}</p>}
    </div>
  );
}
