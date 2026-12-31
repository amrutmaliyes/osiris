// Port of mobile components/file-viewer/ChapterQuickAccess.tsx: a draggable button over a
// video/PDF that blooms the chapter's categories into a ring; picking one slides in its files.
// Reanimated springs → CSS transitions, gesture-handler pan → pointer events.
import { useContext, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "@/contexts/ThemeContext";
import { MaterialIcon } from "@/components/ui/Icon";
import { categoryGradients, type ChapterCategory } from "@/components/file-browser/categories";
import type { FileItem } from "@/native/directory";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { fileDisplayName } from "@/utils/fileDisplayName";
import { SnapshotCapturing } from "./snapshotCapture";

/** null = only the floating button, 'ring' = categories bloomed around it, otherwise the open category's id. */
export type QuickAccessMode = null | "ring" | string;

type Props = {
  categories: ChapterCategory[];
  mode: QuickAccessMode;
  onModeChange: (mode: QuickAccessMode) => void;
  /** Files already on screen (the open PDF/video, the split's side pane): shown marked, not re-openable. */
  currentFileNames?: string[];
  onOpenFile: (file: FileItem) => void;
};

const FAB = 56;
const ITEM = 58;
const LABEL_W = 90;
const EDGE = 20;
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";

// Where the teacher last parked the button — kept across videos for this app session.
let parked: { side: "left" | "right"; yRatio: number } = { side: "right", yRatio: 0.5 };
// The edge it's parked on, for the Pen button: it takes the other edge so the two never stack up.
const sideListeners = new Set<() => void>();
const subscribeSide = (listener: () => void) => { sideListeners.add(listener); return () => { sideListeners.delete(listener); }; };
export const useQuickAccessSide = () => useSyncExternalStore(subscribeSide, () => parked.side);

const fileIcon = (name: string) => {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext === "pdf" ? "picture-as-pdf" : ext === "xml" ? "quiz" : ext === "mp4" ? "play-circle-outline" : "image";
};
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));

function useBoxSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export function ChapterQuickAccess({ categories, mode, onModeChange, currentFileNames = [], onOpenFile }: Props) {
  const { t } = useTranslation("fileViewer");
  const { t: tb } = useTranslation("fileBrowser");
  const theme = useAppTheme();
  const box = useRef<HTMLDivElement>(null);
  // Out of the picture while the pen saves a snapshot.
  const capturing = useContext(SnapshotCapturing);
  const { width, height } = useBoxSize(box);

  // One scale for everything: small windows stay at 1, a 1080px board panel caps at 1.6.
  const s = Math.min(Math.max(Math.min(width, height) / 400, 1), 1.6);
  // Button + ring run at 2/3 of that so they cover less of the video/PDF; the file panel keeps `s`.
  const r = s * (2 / 3);
  const fab = FAB * r;
  const itemHalf = (ITEM / 2) * r;
  const ringOpen = mode === "ring";
  const active = categories.find((c) => c.id === mode) ?? null;

  const n = categories.length;
  const radius = Math.min(Math.max((n * 84 * r) / (Math.PI * 2), (78 + 6 * n) * r), height / 2 - 66 * r);

  const restXFor = (side: "left" | "right") => (side === "left" ? EDGE + fab / 2 : width - EDGE - fab / 2);
  const minY = EDGE + fab / 2;
  const maxY = height - EDGE - fab / 2;
  const [side, setSide] = useState(parked.side);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const fabRest = { x: restXFor(side), y: clamp(parked.yRatio * height, minY, maxY) };
  const dragStart = useRef<{ px: number; py: number; x: number; y: number; k: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  const [ringCenter, setRingCenter] = useState({ x: width / 2, y: height / 2 });
  const marginX = radius + (LABEL_W / 2) * r + 8;
  const marginTop = radius + itemHalf + 8;
  const marginBottom = radius + itemHalf + 26 * r + 8;
  const toggleRing = (x: number, y: number) => {
    if (ringOpen) return onModeChange(null);
    setRingCenter({ x: clamp(x, marginX, width - marginX), y: clamp(y, marginTop, height - marginBottom) });
    onModeChange("ring");
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (mode !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // k: screen px → layout px (they differ under the board scale's CSS zoom).
    const k = box.current ? box.current.offsetWidth / box.current.getBoundingClientRect().width || 1 : 1;
    dragStart.current = { px: e.clientX, py: e.clientY, x: fabRest.x, y: fabRest.y, k, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragStart.current;
    if (!d) return;
    const dx = (e.clientX - d.px) * d.k, dy = (e.clientY - d.py) * d.k;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    setDrag({ x: clamp(d.x + dx, fab / 2, width - fab / 2), y: clamp(d.y + dy, minY, maxY) });
  };
  const onPointerUp = () => {
    const d = dragStart.current;
    dragStart.current = null;
    if (!d?.moved || !drag) return;
    justDragged.current = true; // the click that follows a drag isn't a tap
    const newSide = drag.x < width / 2 ? "left" : "right";
    parked = { side: newSide, yRatio: drag.y / height };
    setSide(newSide);
    sideListeners.forEach((listener) => listener());
    setDrag(null);
  };

  // Keyboard twin of dragging the button: arrows park it on the other side / move it up and down.
  const onFabKey = (e: React.KeyboardEvent) => {
    if (mode !== null) return;
    const dy = e.key === "ArrowUp" ? -0.1 : e.key === "ArrowDown" ? 0.1 : 0;
    const newSide = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : side;
    if (!dy && newSide === side) return;
    e.preventDefault();
    parked = { side: newSide, yRatio: clamp(fabRest.y / height + dy, minY / height, maxY / height) };
    setSide(newSide);
    sideListeners.forEach((listener) => listener());
    rerender();
  };
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  // The ring and the file sheet each hold focus while open (Escape is handled by the viewer).
  const sheet = useRef<HTMLElement>(null);
  useDialogFocus(box, ringOpen);
  useDialogFocus(sheet, !!active);

  const fabPos = ringOpen ? ringCenter : drag ?? fabRest;
  const sheetWidth = Math.min(Math.max(width * 0.45, 320), 520 * s);
  const fromLeft = side === "left";
  const ease = `${drag ? "0ms" : "420ms"} ${SPRING}`;

  return (
    <div ref={box} tabIndex={-1} className="absolute inset-0" style={{ pointerEvents: "none", zIndex: 150 }}>
      {/* ponytail: flat scrim, no backdrop blur — matches mobile, where the video surface can't be blurred. */}
      <div className="absolute inset-0" onClick={() => onModeChange(null)} aria-hidden="true"
        style={{ background: "rgba(6,8,16,0.72)", opacity: mode ? 1 : 0, transition: "opacity 220ms", pointerEvents: mode ? "auto" : "none" }} />

      <div className="absolute" style={{ left: ringCenter.x, top: ringCenter.y, width: 0, height: 0 }}>
        <div className="absolute" style={{
          width: radius * 2, height: radius * 2, borderRadius: radius, left: -radius, top: -radius, border: `1px dashed ${theme.colors.primary}55`,
          opacity: ringOpen ? 0.9 : 0, transform: `scale(${ringOpen ? 1 : 0.2})`, transition: `opacity 300ms, transform 420ms ${SPRING}`,
        }} />
        {categories.map((c, i) => {
          const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
          const p = ringOpen ? 1 : 0;
          const [g0, g1] = categoryGradients[c.id] ?? ["#888", "#aaa"];
          const name = tb(`categoryNames.${c.id}`, { defaultValue: c.name });
          return (
            <button key={c.id} type="button" onClick={() => onModeChange(c.id)} tabIndex={ringOpen ? 0 : -1}
              className="absolute flex flex-col items-center active:scale-[0.92]"
              style={{
                left: -LABEL_W / 2, top: -ITEM / 2, width: LABEL_W, pointerEvents: ringOpen ? "auto" : "none", opacity: p,
                transform: `translate(${Math.cos(angle) * radius * p}px, ${Math.sin(angle) * radius * p}px) scale(${(0.3 + 0.7 * p) * r})`,
                transition: ringOpen ? `transform 420ms ${SPRING} ${i * 28}ms, opacity 160ms ${i * 28}ms` : `transform 160ms ease-in ${(n - 1 - i) * 12}ms, opacity 160ms ${(n - 1 - i) * 12}ms`,
              }}>
              <div className="items-center justify-center" style={{
                width: ITEM, height: ITEM, borderRadius: ITEM / 2, border: "2px solid rgba(255,255,255,0.35)",
                background: `linear-gradient(to bottom right, ${g0}, ${g1})`, boxShadow: "0 6px 14px rgba(0,0,0,0.45)",
              }}>
                <span aria-hidden="true" style={{ fontSize: 26 }}>{c.icon}</span>
                <span aria-hidden="true" className="absolute items-center justify-center" style={{ top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, padding: "0 5px", background: "#fff", fontSize: 11, fontWeight: 700, color: "#1a1a2e" }}>{c.files.length}</span>
              </div>
              <span className="truncate" style={{ maxWidth: LABEL_W, marginTop: 6, fontSize: 12, fontWeight: 600, color: "#fff", letterSpacing: 0.2, textShadow: "0 0 4px rgba(0,0,0,0.8)" }}>{name}<span className="sr-only">, {c.files.length}</span></span>
            </button>
          );
        })}
      </div>

      <button type="button" aria-label={ringOpen ? t("quickAccess.close") : t("quickAccess.open")}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { dragStart.current = null; setDrag(null); }} onKeyDown={onFabKey}
        tabIndex={active ? -1 : 0} aria-expanded={ringOpen} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        onClick={() => { if (justDragged.current) justDragged.current = false; else toggleRing(fabRest.x, fabRest.y); }}
        className="absolute flex items-center justify-center"
        style={{
          left: 0, top: 0, width: fab, height: fab, borderRadius: fab / 2, touchAction: "none", cursor: drag ? "grabbing" : "pointer",
          pointerEvents: active ? "none" : "auto",
          opacity: active ? 0 : 1,
          transform: `translate(${fabPos.x - fab / 2}px, ${fabPos.y - fab / 2}px) scale(${active ? 0.6 : 1})`,
          transition: `transform ${ease}, opacity 220ms`, visibility: capturing ? "hidden" : undefined,
        }}>
        {/* Faded while idle; the name below stays solid. */}
        <span className="absolute inset-0 flex items-center justify-center" style={{
          borderRadius: "inherit", border: "2px solid rgba(255,255,255,0.4)", boxShadow: "0 8px 18px rgba(0,0,0,0.5)",
          background: `linear-gradient(to bottom right, ${theme.colors.primary}, ${theme.colors.primaryLight})`, opacity: ringOpen ? 1 : 0.6, transition: "opacity 220ms",
        }}>
          <MaterialIcon name={ringOpen ? "close" : "apps"} size={28 * r} color="#fff" />
        </span>
        {/* Box as wide as the button plus its edge margin, so the name never runs off-screen. The dark pill reads on a white page too. */}
        <span className="pointer-events-none absolute flex justify-center" style={{ width: fab + EDGE * 2, left: -EDGE, top: fab + 4, opacity: ringOpen ? 0 : 1, transition: "opacity 220ms" }}>
          <span className="truncate" style={{ fontSize: 11 * r, fontWeight: 700, color: "#fff", background: "rgba(16,18,28,0.85)", borderRadius: 10, padding: "2px 8px" }}>{t("quickAccess.label")}</span>
        </span>
      </button>

      <aside ref={sheet} tabIndex={-1} aria-hidden={!active} className="absolute overflow-hidden" style={{
        top: 0, bottom: 0, width: sheetWidth, [fromLeft ? "left" : "right"]: 0, pointerEvents: active ? "auto" : "none",
        background: "rgba(16,18,28,0.96)", boxShadow: "0 0 32px rgba(0,0,0,0.5)",
        borderRadius: fromLeft ? "0 24px 24px 0" : "24px 0 0 24px", [fromLeft ? "borderRight" : "borderLeft"]: "0.5px solid rgba(255,255,255,0.15)",
        transform: `translateX(${active ? 0 : (sheetWidth + 24) * (fromLeft ? -1 : 1)}px)`, transition: `transform 420ms ${SPRING}`,
      }}>
        {active && (
          <>
            <div className="flex-row items-center" style={{ gap: 12, padding: `${18 * s}px 16px ${22 * s}px`, background: `linear-gradient(to bottom, ${(categoryGradients[active.id]?.[0] ?? "#888")}CC, transparent)` }}>
              <button type="button" onClick={() => onModeChange("ring")} aria-label={t("quickAccess.back")} className="flex items-center justify-center hover:brightness-125"
                style={{ width: 36 * s, height: 36 * s, borderRadius: 18 * s, background: "rgba(0,0,0,0.25)" }}>
                <MaterialIcon name="arrow-back" size={22 * s} color="#fff" />
              </button>
              <span style={{ fontSize: 30 * s }}>{active.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate" style={{ fontSize: 20 * s, fontWeight: 700, color: "#fff" }}>{tb(`categoryNames.${active.id}`, { defaultValue: active.name })}</p>
                <p style={{ fontSize: 12 * s, color: "rgba(255,255,255,0.75)", marginTop: 2 }}>{t("quickAccess.fileCount", { count: active.files.length })}</p>
              </div>
              <button type="button" onClick={() => onModeChange(null)} aria-label={t("quickAccess.close")} className="flex items-center justify-center hover:brightness-125"
                style={{ width: 36 * s, height: 36 * s, borderRadius: 18 * s, background: "rgba(0,0,0,0.25)" }}>
                <MaterialIcon name="close" size={22 * s} color="#fff" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: "0 12px 24px", gap: 6 }}>
              {active.files.map((item) => {
                const playing = currentFileNames.includes(item.name);
                return (
                  <button key={item.uri} type="button" disabled={playing} onClick={() => onOpenFile(item)}
                    className="flex flex-row items-center text-left enabled:hover:bg-white/[0.12]"
                    style={{ gap: 12, padding: `${12 * s}px 14px`, borderRadius: 14, background: "rgba(255,255,255,0.05)", border: playing ? "1px solid rgba(255,255,255,0.25)" : "1px solid transparent" }}>
                    <MaterialIcon name={fileIcon(item.name)} size={22 * s} color={categoryGradients[active.id]?.[1] ?? "#fff"} />
                    <span className="flex-1" style={{ fontSize: 14 * s, color: "#fff", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{fileDisplayName(item.name)}</span>
                    {playing ? (
                      <span style={{ padding: "3px 8px", borderRadius: 10, background: theme.colors.primary, fontSize: 10 * s, fontWeight: 700, color: "#fff", textTransform: "uppercase", letterSpacing: 0.5 }}>
                        {t(/\.mp4$/i.test(item.name) ? "quickAccess.nowPlaying" : "quickAccess.onScreen")}
                      </span>
                    ) : <MaterialIcon name="chevron-right" size={20 * s} color="rgba(255,255,255,0.4)" />}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
