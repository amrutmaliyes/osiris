import { MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";

/** One paper in the assigned and "My generated papers" lists; `action` sits at its right end. */
export function PaperRow({ title, meta, onPress, action }: { title: string; meta: string; onPress: () => void; action?: React.ReactNode }) {
  const { colors, spacing } = useAppTheme();
  return (
    <div className="shrink-0 flex-row items-center hover:brightness-110" style={{ gap: spacing.sm, padding: spacing.md, borderRadius: 12, border: `0.5px solid ${colors.border}`, background: colors.surface }}>
      {/* The button's ::after covers the whole card; the action sits above it. */}
      <button type="button" onClick={onPress} aria-label={title} className="flex min-w-0 flex-1 flex-row items-center text-left active:opacity-70 after:absolute after:inset-0 after:rounded-xl" style={{ gap: spacing.sm, position: "static" }}>
        <MaterialIcon name="assignment" size={28} color={colors.primary} />
        <div className="min-w-0 flex-1">
          <ThemedText type="body" numberOfLines={2}>{title}</ThemedText>
          <ThemedText type="caption" numberOfLines={1} style={{ color: colors.textSecondary, marginTop: 2, whiteSpace: "pre" }}>{meta}</ThemedText>
        </div>
      </button>
      {action && <div className="relative z-[1]">{action}</div>}
    </div>
  );
}
