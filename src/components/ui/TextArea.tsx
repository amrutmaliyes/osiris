// Port of mobile components/ui/TextArea.tsx.
import { useId, useState } from "react";
import { useAppTheme } from "@/contexts/ThemeContext";

export default function TextArea({ label, value, onChangeText, maxLength, minHeight = 120 }: {
  label: string; value: string; onChangeText: (text: string) => void; maxLength?: number; minHeight?: number;
}) {
  const { colors } = useAppTheme();
  const [isFocused, setIsFocused] = useState(false);
  const id = useId();
  return (
    <div className="w-full" style={{ marginBottom: 16 }}>
      <label htmlFor={id} className="truncate" style={{ fontSize: 14, fontWeight: 500, color: colors.textSecondary, marginBottom: 8 }}>{label}</label>
      <textarea id={id} value={value} maxLength={maxLength} spellCheck={false} autoComplete="off"
        onChange={(e) => onChangeText(e.target.value)} onFocus={() => setIsFocused(true)} onBlur={() => setIsFocused(false)}
        className="w-full resize-none outline-none"
        style={{ boxSizing: "border-box", minHeight, borderRadius: 8, border: `1px solid ${isFocused ? colors.primary : colors.border}`, background: colors.surface,
          color: colors.text, caretColor: colors.primary, padding: 16, fontSize: 16, lineHeight: "24px" }} />
    </div>
  );
}
