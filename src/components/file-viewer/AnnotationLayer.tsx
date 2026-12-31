// Port of mobile components/file-viewer/AnnotationLayer.tsx: a pen over whatever the viewer shows
// (PDF, video, image, paper). While on, it takes every click so the content underneath stays put;
// strokes are screen-space, so they're cleared when the pen closes. (Mobile's TV-remote mode isn't here.)
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { MaterialCommunityIcons } from "@/components/ui/Icon";
import { appAlert } from "@/platform/alert";
import { drawStroke, eraserHits, type Point, type Stroke } from "@/utils/ink";
import { logger } from "@/utils/logger";
import { useQuickAccessSide } from "./ChapterQuickAccess";
import { SnapshotHistory } from "./SnapshotHistory";
import { SnapshotCapturing } from "./snapshotCapture";

// Board-marker inks in two rows of six, white for writing over video.
const INKS = [
  { color: "#FFFFFF", name: "white" }, { color: "#3B82F6", name: "blue" }, { color: "#6B7280", name: "gray" }, { color: "#F7C948", name: "yellow" },
  { color: "#000000", name: "black" }, { color: "#14B8A6", name: "teal" }, { color: "#F97316", name: "orange" }, { color: "#22A861", name: "green" },
  { color: "#84CC16", name: "lime" }, { color: "#A855F7", name: "purple" }, { color: "#E5484D", name: "red" }, { color: "#EC4899", name: "pink" },
] as const;
// The slider steps by 0.1, the − / + buttons by 1.
const THICKNESS = { min: 1, max: 24, initial: 5 };

const GOLD = "#C9A24D";
const TRAY = "#0B1F45"; // opaque: page text must not show through the tray
const INK_ON_TRAY = "#E6ECFA";
const MUTED = "#8FA0C8";

const tray: React.CSSProperties = { display: "flex", flexDirection: "row", alignItems: "center", background: TRAY, border: "1px solid rgba(201,162,77,0.4)", boxShadow: "0 8px 20px rgba(0,0,0,0.4)", pointerEvents: "auto" };
const label: React.CSSProperties = { color: INK_ON_TRAY, fontWeight: 700 };
const panelLabel: React.CSSProperties = { color: MUTED, fontWeight: 600, fontSize: 12 };
const Divider = () => <div style={{ width: 1, height: 34, margin: "0 2px", background: "rgba(143,160,200,0.3)" }} />;
const InkDot = ({ size, color }: { size: number; color: string }) => <span style={{ width: size, height: size, borderRadius: size, background: color, border: "1px solid rgba(255,255,255,0.5)", boxSizing: "border-box" }} />;

function ToolButton({ icon, label: text, onPress, selected, disabled, iconColor, badge, compact }: {
  icon: string; label: string; onPress: () => void; selected?: boolean; disabled?: boolean; iconColor?: string; badge?: number;
  /** Icon only; the label is still read out. */
  compact?: boolean;
}) {
  const k = compact ? 0.8 : 1;
  return (
    <button type="button" onClick={onPress} disabled={disabled} aria-label={text} aria-pressed={selected} title={compact ? text : undefined}
      className="flex shrink-0 flex-col items-center enabled:hover:bg-[rgba(201,162,77,0.16)] enabled:active:scale-[0.97] enabled:active:opacity-70"
      style={{ boxSizing: "border-box", padding: `${6 * k}px ${8 * k}px`, borderRadius: 14 * k, minWidth: compact ? 36 * k : 58, background: selected ? "rgba(201,162,77,0.16)" : undefined, opacity: disabled ? 0.35 : 1 }}>
      <span className="relative flex">
        <MaterialCommunityIcons name={icon} size={24 * k} color={iconColor ?? (selected ? GOLD : INK_ON_TRAY)} />
        {!!badge && (
          <span className="absolute flex items-center justify-center" style={{ top: -6, right: -10, minWidth: 18, height: 18, borderRadius: 9, padding: "0 4px", boxSizing: "border-box", background: "#E5484D", color: "#fff", fontSize: 10.5, fontWeight: 700 }}>
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      {!compact && <span style={{ marginTop: 2, fontSize: 11, fontWeight: 600, whiteSpace: "nowrap", color: selected ? GOLD : MUTED }}>{text}</span>}
    </button>
  );
}

// Snapshot saves the viewer's content, not its header or page controls: a viewer wraps its content
// in <SnapshotArea>, and the saved picture is the box around every such area (both panes in split
// view). With none registered (video, images) it's the whole layer under the pen.
const SnapshotAreas = createContext<Set<HTMLElement> | null>(null);

export function SnapshotArea({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const areas = useContext(SnapshotAreas);
  const current = useRef<HTMLElement | null>(null);
  const register = useCallback((el: HTMLElement | null) => {
    if (current.current) areas?.delete(current.current);
    current.current = el;
    if (el) areas?.add(el);
  }, [areas]);
  return <div ref={register} {...props}>{children}</div>;
}

/** Saves the box around `elements`, as shown with its ink, as a PNG in the app's snapshots folder. */
async function captureSnapshot(elements: HTMLElement[]) {
  const image = new Image();
  image.src = `data:image/png;base64,${await invoke<string>("capture_window")}`;
  await image.decode();
  const boxes = elements.map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
  if (!boxes.length) throw new Error("Nothing on screen to save");
  // The picture is in device pixels, the boxes in the window's CSS pixels.
  const k = image.naturalWidth / window.innerWidth;
  const left = Math.max(0, Math.min(...boxes.map((b) => b.left))), top = Math.max(0, Math.min(...boxes.map((b) => b.top)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((Math.max(...boxes.map((b) => b.right)) - left) * k);
  canvas.height = Math.round((Math.max(...boxes.map((b) => b.bottom)) - top) * k);
  canvas.getContext("2d")!.drawImage(image, -Math.round(left * k), -Math.round(top * k));
  await invoke("save_snapshot", { png: canvas.toDataURL("image/png").split(",")[1] });
}

/** Sizes a canvas to its box in device pixels (board scale included) and clears it, ready to draw in layout px. */
function prepare(canvas: HTMLCanvasElement) {
  const k = (canvas.getBoundingClientRect().width / canvas.offsetWidth || 1) * window.devicePixelRatio;
  const w = Math.round(canvas.offsetWidth * k), h = Math.round(canvas.offsetHeight * k);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  return ctx;
}

export function AnnotationLayer({ active, onActiveChange, buttonHidden, children }: {
  active: boolean; onActiveChange: (active: boolean) => void;
  /** Hides the Pen button (not an active pen) while something else covers the viewer. */
  buttonHidden?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation("fileViewer");
  const layer = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => { if (content.current) content.current.inert = active; }, [active]); // React 18 has no `inert` prop
  const [box, setBox] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(layer.current!);
    return () => ro.disconnect();
  }, []);
  // Ink and eraser grow with the screen so writing reads from the back of a class.
  const ink = Math.min(Math.max(Math.min(box.w, box.h) / 400, 1), 1.6);

  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  // Red to start: it shows on white pages and dark video alike.
  const [color, setColor] = useState<string>("#E5484D");
  const [size, setSize] = useState(THICKNESS.initial);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  // Minimize folds the dock to a small tab so it stops covering the bottom of the page.
  const [collapsed, setCollapsed] = useState(false);
  // The Pen's pop-up: thickness, colour and a preview of the stroke.
  const [panel, setPanel] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [flash, setFlash] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [unseenSnapshots, setUnseenSnapshots] = useState(0);
  const snapshotAreas = useMemo(() => new Set<HTMLElement>(), []);
  // The Pen button takes the edge the Resources button isn't parked on, so they never stack up.
  const resourcesSide = useQuickAccessSide();
  const hasInk = strokes.length > 0;
  const erasing = tool === "eraser";
  const inkWidth = size * ink;
  // The size picker sizes the eraser too (smallest = fine erasing between lines).
  const eraseRadius = (size * 2.5 + 6) * ink;

  // However the pen closes (Done, Escape, a new file), it reopens blank with the pen tool.
  useEffect(() => {
    setCollapsed(false);
    setPanel(false);
    if (active) return;
    setStrokes([]);
    setTool("pen");
  }, [active]);

  // The covered viewer can't hold the keyboard's focus, so the dock takes it (Escape still closes the pen).
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active) dockRef.current?.querySelector("button")?.focus({ preventScroll: true }); }, [active, collapsed]);

  // Finished strokes on one canvas, the stroke (or eraser ring) in hand on another, so a long
  // page of writing isn't redrawn on every move.
  const done = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  // The stroke on the live canvas and how many of its points are drawn: each frame adds only the new
  // ones, so a long stroke on a 4K board keeps up with the pen.
  const inked = useRef<{ stroke: Stroke; count: number } | null>(null);
  // What the finished canvas already shows: a new stroke is drawn on top, so lifting the pen costs the
  // same on a full board as on an empty one. Undo, erase and resize redraw it all.
  const shown = useRef<{ strokes: Stroke[]; box: typeof box | null }>({ strokes: [], box: null });
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = { strokes, box: active ? box : null };
    if (was.box !== box) inked.current = null; // resized mid-stroke: start the live canvas over
    if (!active) return;
    const added = was.box === box && strokes.length > was.strokes.length && was.strokes.every((s, i) => s === strokes[i]);
    const ctx = added ? done.current!.getContext("2d")! : prepare(done.current!);
    strokes.slice(added ? was.strokes.length : 0).forEach((s) => drawStroke(ctx, s));
  }, [active, strokes, box]);

  const drawing = useRef<{ id: number; stroke: Stroke | null; last: Point } | null>(null);
  const frame = useRef(0);
  const paintLive = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!live.current) return;
      const d = drawing.current, was = inked.current;
      const more = !!d?.stroke && was?.stroke === d.stroke;
      const ctx = more ? live.current.getContext("2d")! : prepare(live.current);
      inked.current = d?.stroke ? { stroke: d.stroke, count: d.stroke.points.length } : null;
      if (!d) return;
      if (d.stroke) return drawStroke(ctx, d.stroke, more ? was!.count : 0);
      // What the eraser will take: a two-tone ring that reads on white pages and dark video alike.
      ctx.beginPath();
      ctx.arc(d.last.x, d.last.y, eraseRadius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fill();
      for (const [style, width] of [["rgba(11,31,69,0.75)", 3], ["#FFFFFF", 1.5]] as const) { ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke(); }
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const at = (e: { clientX: number; clientY: number }): Point => {
    const el = live.current!, r = el.getBoundingClientRect(), k = el.offsetWidth / r.width; // board scale
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k };
  };
  const extend = (p: Point) => {
    const d = drawing.current!;
    if (d.stroke) { if (p.x !== d.last.x || p.y !== d.last.y) d.stroke.points.push(p); } else {
      const from = d.last;
      // Same strokes back = no re-render, so sweeping over empty page costs nothing.
      setStrokes((prev) => { const next = prev.filter((s) => !eraserHits(s, from, p, eraseRadius)); return next.length === prev.length ? prev : next; });
    }
    d.last = p;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (drawing.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    drawing.current = { id: e.pointerId, last: p, stroke: erasing ? null : { points: [p], color, width: inkWidth } };
    if (erasing) extend(p);
    paintLive();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (drawing.current?.id !== e.pointerId) return;
    // The webview batches movement; keep the real samples in between.
    const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
    (samples.length ? samples : [e]).forEach((s) => extend(at(s)));
    paintLive();
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drawing.current;
    if (d?.id !== e.pointerId) return;
    drawing.current = null;
    if (d.stroke) { const finished = d.stroke; setStrokes((prev) => [...prev, finished]); }
    paintLive();
  };

  const nudgeThickness = (delta: number) => setSize((v) => Math.min(THICKNESS.max, Math.max(THICKNESS.min, Math.round((v + delta) * 10) / 10)));
  // Pen picks the pen; pressed again, it opens or closes its pop-up.
  const pressPen = () => { setPanel(tool === "pen" ? !panel : true); setTool("pen"); };

  const snapshot = async () => {
    setPanel(false);
    setCapturing(true);
    // The dock hides before the window is read.
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      await captureSnapshot(snapshotAreas.size ? [...snapshotAreas] : [layer.current!]);
      setUnseenSnapshots((n) => n + 1);
      setFlash(true);
      setTimeout(() => setFlash(false), 380); // not animationend: it never comes while the window is covered
    } catch (error) {
      logger.warn("Pen snapshot failed", { message: String(error) });
      appAlert.error(t("annotate.snapshot"), t("annotate.snapshotFailed"));
    } finally {
      setCapturing(false);
    }
  };

  // The preview wave spans the pop-up, which is wide and short: all inks in one row when they fit.
  const previewW = Math.min(12 * 36 + 11 * 8, box.w - 60);
  const previewH = 40;
  const fill = `${((size - THICKNESS.min) / (THICKNESS.max - THICKNESS.min)) * 100}%`;
  const dock: React.CSSProperties = { left: 0, right: 0, bottom: 10, zIndex: 300, pointerEvents: "none", opacity: capturing ? 0 : 1 };

  return (
    <SnapshotAreas.Provider value={snapshotAreas}>
      <SnapshotCapturing.Provider value={capturing}>
        <div ref={layer} className="h-full min-h-0 flex-1">
          <div ref={content} className="h-full min-h-0 flex-1">{children}</div>

          {active && (
            <div className="absolute inset-0" style={{ zIndex: 290 }}>
              <canvas ref={done} aria-hidden="true" className="absolute inset-0 h-full w-full" />
              <canvas ref={live} aria-label={t(erasing ? "annotate.eraser" : "annotate.pen")} role="img" className="absolute inset-0 h-full w-full" style={{ touchAction: "none", cursor: "crosshair" }}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} />
            </div>
          )}

          {flash && <div className="pointer-events-none absolute inset-0" style={{ zIndex: 310, background: "rgba(255,255,255,0.55)", animation: "pen-flash 260ms 120ms both" }} />}
          <style>{"@keyframes pen-flash{to{opacity:0}}@keyframes pen-dock{from{opacity:0;transform:translateY(-20px)}}@keyframes pen-panel{from{opacity:0;transform:translateY(20px)}}"}</style>

          {active && collapsed ? (
            <div ref={dockRef} className="absolute items-center" style={dock}>
              <button type="button" onClick={() => setCollapsed(false)} className="hover:brightness-125" style={{ ...tray, padding: "8px 14px", borderRadius: 18, gap: 6 }}>
                <InkDot size={10} color={tool === "pen" ? color : MUTED} />
                <span style={{ ...label, fontSize: 12 }}>{t("annotate.expand")}</span>
                <MaterialCommunityIcons name="chevron-up" size={18} color={INK_ON_TRAY} />
              </button>
            </div>
          ) : active ? (
            <div ref={dockRef} className="absolute items-center" style={dock}>
              {panel && !erasing && (
                <div style={{ ...tray, flexDirection: "column", alignItems: "stretch", boxSizing: "border-box", width: previewW + 30, padding: 14, borderRadius: 18, marginBottom: 8, gap: 6, animation: "pen-panel 180ms ease-out" }}>
                  <div className="flex-row items-center" style={{ gap: 4 }}>
                    <span style={{ ...panelLabel, marginRight: 6 }}>{t("annotate.thickness")}</span>
                    <ToolButton compact icon="minus" label={t("annotate.thinner")} onPress={() => nudgeThickness(-1)} disabled={size <= THICKNESS.min} />
                    <input type="range" className="pen-range min-w-0 flex-1" min={THICKNESS.min} max={THICKNESS.max} step={0.1} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label={t("annotate.thickness")}
                      style={{ ["--fill" as string]: fill }} />
                    <ToolButton compact icon="plus" label={t("annotate.thicker")} onPress={() => nudgeThickness(1)} disabled={size >= THICKNESS.max} />
                    <span style={{ ...label, fontSize: 13, width: 34, textAlign: "right" }}>{size.toFixed(1)}</span>
                  </div>
                  <span style={{ ...panelLabel, marginTop: 4 }}>{t("annotate.color")}</span>
                  <div className="flex-row flex-wrap" role="radiogroup" aria-label={t("annotate.color")} style={{ gap: 8 }}>
                    {INKS.map((i) => (
                      <button key={i.color} type="button" role="radio" aria-checked={color === i.color} aria-label={t(`annotate.inks.${i.name}`)} onClick={() => setColor(i.color)}
                        className="flex items-center justify-center" style={{ boxSizing: "border-box", width: 36, height: 36, borderRadius: 18, border: `2px solid ${color === i.color ? GOLD : "transparent"}` }}>
                        <span style={{ boxSizing: "border-box", width: 26, height: 26, borderRadius: 13, background: i.color, border: "1px solid rgba(255,255,255,0.35)" }} />
                      </button>
                    ))}
                  </div>
                  <span style={{ ...panelLabel, marginTop: 4 }}>{t("annotate.preview")}</span>
                  {/* Half page-white, half tray-navy: every ink, white and black included, shows on one side. */}
                  <svg aria-hidden="true" viewBox={`0 0 ${previewW} ${previewH}`} height={previewH} style={{ width: "100%", borderRadius: 12, background: "linear-gradient(to right, #fff 50%, #1A2E5A 50%)" }}>
                    <path d={`M16 ${previewH * 0.6}C${previewW * 0.3} ${previewH * 0.05} ${previewW * 0.55} ${previewH * 0.95} ${previewW - 16} ${previewH * 0.35}`} fill="none" stroke={color} strokeWidth={inkWidth} strokeLinecap="round" />
                  </svg>
                </div>
              )}
              <div role="toolbar" aria-label={t("annotate.pen")} style={{ ...tray, padding: "6px 10px", borderRadius: 22, gap: 4, animation: "pen-dock 220ms ease-out" }}>
                <ToolButton icon="draw" label={t("annotate.pen")} selected={!erasing} iconColor={erasing ? undefined : color} onPress={pressPen} />
                <ToolButton icon="eraser" label={t("annotate.eraser")} selected={erasing} onPress={() => { setTool(erasing ? "pen" : "eraser"); setPanel(false); }} />
                <Divider />
                <ToolButton icon="undo-variant" label={t("annotate.undo")} disabled={!hasInk} onPress={() => setStrokes((s) => s.slice(0, -1))} />
                <ToolButton icon="delete-sweep-outline" label={t("annotate.clear")} disabled={!hasInk} onPress={() => setStrokes([])} />
                <Divider />
                <ToolButton icon="camera-outline" label={t("annotate.snapshot")} onPress={() => { if (!capturing) void snapshot(); }} />
                <ToolButton icon="history" label={t("annotate.history")} badge={unseenSnapshots} onPress={() => { setPanel(false); setUnseenSnapshots(0); setHistoryOpen(true); }} />
                <Divider />
                <ToolButton icon="arrow-collapse-down" label={t("annotate.collapse")} onPress={() => { setPanel(false); setCollapsed(true); }} />
                <button type="button" onClick={() => onActiveChange(false)} className="flex flex-row items-center hover:brightness-110 active:opacity-70" style={{ marginLeft: 4, padding: "9px 14px", borderRadius: 16, gap: 5, background: GOLD }}>
                  <MaterialCommunityIcons name="close" size={18} color={TRAY} />
                  <span style={{ color: TRAY, fontSize: 13, fontWeight: 700 }}>{t("annotate.done")}</span>
                </button>
              </div>
            </div>
          ) : !buttonHidden && (
            <button type="button" onClick={() => onActiveChange(true)} aria-label={t("annotate.open")} className="absolute flex flex-row items-center hover:brightness-125 active:opacity-70"
              style={{ top: "45%", [resourcesSide === "left" ? "right" : "left"]: 12, zIndex: 140, gap: 8, padding: "5px 14px 5px 5px", borderRadius: 24, background: TRAY, border: "1px solid rgba(201,162,77,0.45)", boxShadow: "0 6px 14px rgba(0,0,0,0.35)" }}>
              <span className="flex items-center justify-center" style={{ width: 30, height: 30, borderRadius: 15, background: GOLD }}><MaterialCommunityIcons name="draw" size={18} color={TRAY} /></span>
              <span style={{ ...label, fontSize: 13 }}>{t("annotate.pen")}</span>
              {/* The ink the pen will pick up again. */}
              <InkDot size={8} color={color} />
            </button>
          )}
          {historyOpen && <SnapshotHistory onClose={() => setHistoryOpen(false)} />}
        </div>
      </SnapshotCapturing.Provider>
    </SnapshotAreas.Provider>
  );
}
