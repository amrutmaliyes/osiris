// Port of mobile components/assessments/AssessmentSelect.tsx: a searchable dropdown that opens at its button.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { useDialogFocus } from "@/hooks/useDialogFocus";

type Option = { id: number | string; label: string; /** Shown at the end of the row. */ count?: number };
/** The button's box and the window, in layout px (see the board scale in main.tsx). */
type Anchor = { left: number; top: number; bottom: number; width: number; winW: number; winH: number };

const PANEL_WIDTH = 320;
const PANEL_HEIGHT = 360;
/** On small screens the panel may cover its button rather than get shorter than this. */
const MIN_HEIGHT = 260;
const ROW_HEIGHT = 40;
const GAP = 6;
const EDGE = 8;

/** `anyLabel` adds an "Any …" first option. */
export function AssessmentSelect({ title, value, options, onChange, anyLabel, multi }: {
  title: string; value?: number | string | null; options: Option[]; onChange?: (value: number | string | null) => void; anyLabel?: string;
  /** Tick any number of options, then confirm them together, in the order they were ticked. */
  multi?: { confirmLabel: (count: number) => string; onConfirm: (ids: (number | string)[]) => void };
}) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("content");
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null); // Set while open.
  const [filter, setFilter] = useState("");
  const [ticked, setTicked] = useState<(number | string)[]>([]);
  const isOpen = !!anchor;
  const close = () => setAnchor(null);
  useDialogFocus(panel, isOpen, close);
  // The button moves when the window is resized.
  useEffect(() => {
    if (!isOpen) return;
    addEventListener("resize", close);
    return () => removeEventListener("resize", close);
  }, [isOpen]);

  const open = () => {
    const el = trigger.current!, r = el.getBoundingClientRect(), k = el.offsetWidth / r.width;
    setFilter("");
    setTicked([]);
    setAnchor({ left: r.left * k, top: r.top * k, bottom: r.bottom * k, width: el.offsetWidth, winW: innerWidth * k, winH: innerHeight * k });
  };
  const toggle = (id: number | string) =>
    setTicked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  // Up and Down move through the rows from the search box; Enter there takes the first match.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-option]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const inSearch = e.target instanceof HTMLInputElement;
    if (e.key === "ArrowDown") (rows[at + 1] ?? rows[at])?.focus();
    else if (e.key === "ArrowUp") (at > 0 ? rows[at - 1] : e.currentTarget.querySelector("input"))?.focus();
    else if (e.key === "Enter" && inSearch && filter.trim()) rows[0]?.click();
    else return;
    e.preventDefault();
  };

  const all: (Omit<Option, "id"> & { id: number | string | null })[] = anyLabel ? [{ id: null, label: anyLabel }, ...options] : options;
  const current = all.find((o) => o.id === value)?.label ?? anyLabel ?? title;
  const visibleOptions = all.filter((o) => o.label.toLowerCase().includes(filter.trim().toLowerCase()));

  const dropdown = ({ left, top, bottom, width: triggerWidth, winW, winH }: Anchor) => {
    const below = winH - bottom - GAP - EDGE, above = top - GAP - EDGE;
    // Roughly how tall the whole list is, so a short one still opens below.
    const needed = Math.min(PANEL_HEIGHT, (all.length + 1) * ROW_HEIGHT + (multi ? 52 : 0));
    const up = below < needed && above > below;
    const width = Math.min(Math.max(PANEL_WIDTH, triggerWidth), winW - 2 * EDGE);
    return createPortal(
      <div className="fixed inset-0 z-[1500]" onMouseDown={(e) => { if (!panel.current?.contains(e.target as Node)) close(); }}>
        {/* The spacer gives way when the panel doesn't fit, so the on-screen keyboard (which shrinks --app-h) pushes the panel up. */}
        <div style={{ position: "absolute", top: 0, left: Math.max(EDGE, Math.min(left, winW - width - EDGE)), width, height: "var(--app-h)", flexDirection: up ? "column-reverse" : "column" }}>
          <div style={{ flexShrink: 1, minHeight: EDGE, height: up ? `calc(var(--app-h) - ${top - GAP}px)` : bottom + GAP }} />
          <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown} className="overflow-hidden outline-none"
            style={{ maxHeight: `min(${Math.min(PANEL_HEIGHT, Math.max(MIN_HEIGHT, up ? above : below))}px, calc(var(--app-h) - ${2 * EDGE}px))`, borderRadius: 10, border: `1px solid ${colors.border}`, background: colors.surface, boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}>
            <SearchBox value={filter} onChange={setFilter} style={{ padding: "2px 12px", border: 0, borderRadius: 0, borderBottom: `1px solid ${colors.border}`, background: undefined }} />
            <div className="min-h-0 shrink overflow-y-auto">
              {visibleOptions.length === 0 && <ThemedText type="caption" style={{ padding: 16, textAlign: "center", color: colors.textSecondary }}>{t("teacher.noMatches")}</ThemedText>}
              {visibleOptions.map(({ id, label, count }) => {
                const checked = multi ? id !== null && ticked.includes(id) : id === (value ?? null);
                return (
                  <button key={String(id)} type="button" data-option {...(multi ? { role: "checkbox", "aria-checked": checked } : { "aria-pressed": checked })}
                    onClick={() => { if (multi) { if (id !== null) toggle(id); return; } onChange?.(id); close(); }}
                    className="flex w-full flex-row items-center text-left hover:brightness-125 focus-visible:brightness-125"
                    style={{ gap: 10, minHeight: ROW_HEIGHT, padding: "8px 12px", outlineOffset: -2, background: checked ? colors.background : colors.surface }}>
                    {multi && <MaterialIcon name={checked ? "check-box" : "check-box-outline-blank"} size={20} color={checked ? colors.primary : colors.textSecondary} />}
                    <ThemedText as="span" type="body" style={{ flex: 1 }}>{label}</ThemedText>
                    {count !== undefined && <ThemedText as="span" type="caption" style={{ color: colors.textSecondary }}>{count}</ThemedText>}
                    {!multi && checked && <MaterialIcon name="check" size={18} color={colors.primary} />}
                  </button>
                );
              })}
            </div>
            {multi && (
              <div style={{ padding: 8, borderTop: `1px solid ${colors.border}` }}>
                <Button title={ticked.length ? multi.confirmLabel(ticked.length) : title} size="small" disabled={!ticked.length}
                  onPress={() => { multi.onConfirm(ticked); close(); }} />
              </div>
            )}
          </div>
        </div>
      </div>, document.body);
  };

  return (
    <>
      <button ref={trigger} type="button" onClick={open} aria-label={`${title}: ${current}`} aria-haspopup="dialog" aria-expanded={isOpen} className="flex flex-row items-center hover:brightness-125"
        style={{ gap: 4, minWidth: multi ? 220 : 130, maxWidth: 220, padding: "8px 12px", borderRadius: 8, border: `1px solid ${isOpen ? colors.primary : colors.border}`, background: colors.background }}>
        <ThemedText as="span" type="caption" numberOfLines={1} style={{ flex: "1 1 auto", textAlign: "left", color: colors.text }}>{current}</ThemedText>
        <MaterialIcon name={isOpen ? "expand-less" : "expand-more"} size={18} color={isOpen ? colors.primary : colors.textSecondary} />
      </button>
      {anchor && dropdown(anchor)}
    </>
  );
}

export function SearchBox({ value, onChange, style }: { value: string; onChange: (text: string) => void; style?: React.CSSProperties }) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("content");
  return (
    <div className="flex-row items-center" style={{ gap: 6, padding: "0 10px", borderRadius: 8, border: `1px solid ${colors.border}`, background: colors.background, ...style }}>
      <MaterialIcon name="search" size={18} color={colors.textSecondary} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("teacher.searchPlaceholder")} aria-label={t("teacher.search")} autoComplete="off" spellCheck={false}
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--color-text-secondary)]" style={{ padding: "8px 0", fontSize: 14, color: colors.text }} />
    </div>
  );
}
