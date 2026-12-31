// Port of mobile components/assessments/AssessmentSelect.tsx: a dropdown that shows the choice and opens a list.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MaterialIcon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";

type Option = { id: number | string; label: string };

/** `anyLabel` adds an "Any …" first option. */
export function AssessmentSelect({ title, value, options, onChange, anyLabel, searchable = false }: {
  title: string; value: number | string | null; options: Option[]; onChange: (value: number | string | null) => void; anyLabel?: string;
  /** Search box even on a short list; long lists always have one. */
  searchable?: boolean;
}) {
  const { colors, spacing } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const all: { id: number | string | null; label: string }[] = anyLabel ? [{ id: null, label: anyLabel }, ...options] : options;
  const current = all.find((o) => o.id === value)?.label ?? anyLabel ?? title;
  const visibleOptions = all.filter((o) => o.label.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <>
      <button type="button" onClick={() => { setFilter(""); setOpen(true); }} aria-label={`${title}: ${current}`} aria-haspopup="dialog" className="flex flex-row items-center hover:brightness-125"
        style={{ gap: 4, minWidth: searchable ? 220 : 130, maxWidth: 220, padding: "8px 12px", borderRadius: 8, border: `1px solid ${colors.border}`, background: colors.background }}>
        <ThemedText as="span" type="caption" numberOfLines={1} style={{ flex: "1 1 auto", textAlign: "left", color: colors.text }}>{current}</ThemedText>
        <MaterialIcon name="expand-more" size={18} color={colors.textSecondary} />
      </button>
      <Modal visible={open} onRequestClose={() => setOpen(false)} label={title}>
        <div className="w-full overflow-hidden" style={{ maxHeight: "calc((var(--app-h) - 48px) * 0.7)", borderRadius: 12, background: colors.surface, padding: `${spacing.sm}px 0` }}>
          <ThemedText type="bodyBold" style={{ padding: `${spacing.sm}px ${spacing.md}px` }}>{title}</ThemedText>
          {(searchable || options.length > 15) && (
            <div style={{ margin: `0 ${spacing.md}px ${spacing.sm}px` }}>
              <SearchBox value={filter} onChange={setFilter} />
            </div>
          )}
          <div className="min-h-0 overflow-y-auto">
            {visibleOptions.map((o) => (
              <button key={String(o.id)} type="button" aria-pressed={o.id === value} onClick={() => { onChange(o.id); setOpen(false); }}
                className="flex w-full flex-row items-center text-left hover:brightness-125" style={{ padding: `12px ${spacing.md}px`, background: colors.surface }}>
                <ThemedText as="span" type="body" style={{ flex: 1 }}>{o.label}</ThemedText>
                {o.id === value && <MaterialIcon name="check" size={18} color={colors.primary} />}
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </>
  );
}

export function SearchBox({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("content");
  return (
    <div className="flex-row items-center" style={{ gap: 6, padding: "0 10px", borderRadius: 8, border: `1px solid ${colors.border}`, background: colors.background }}>
      <MaterialIcon name="search" size={18} color={colors.textSecondary} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("teacher.searchPlaceholder")} aria-label={t("teacher.search")} autoComplete="off" spellCheck={false}
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--color-text-secondary)]" style={{ padding: "8px 0", fontSize: 14, color: colors.text }} />
    </div>
  );
}
