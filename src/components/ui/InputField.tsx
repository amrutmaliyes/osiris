// Port of mobile components/ui/InputField.tsx: caption label, 56px field,
// 12px radius, border error > focus(primary) > border, caption error below.
import React, { forwardRef, useId, useState } from "react";
import { useAppTheme } from "@/contexts/ThemeContext";

export interface InputFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "style" | "onChange"> {
  label?: string;
  error?: string;
  containerStyle?: React.CSSProperties;
  style?: React.CSSProperties;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  onChangeText?: (text: string) => void;
  onSubmitEditing?: () => void;
  secureTextEntry?: boolean;
}

const InputField = forwardRef<HTMLInputElement, InputFieldProps>(({
  label, error, containerStyle, style, leftIcon, rightIcon, onChangeText, onSubmitEditing,
  secureTextEntry, onFocus, onBlur, id, ...props
}, ref) => {
  const theme = useAppTheme();
  const { colors, typography } = theme;
  const [isFocused, setIsFocused] = useState(false);
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div className="flex flex-col" style={{ marginBottom: 16, width: "100%", ...containerStyle }}>
      {label && (
        <label htmlFor={inputId} className="block truncate" style={{ ...typography.caption, color: colors.textSecondary, marginBottom: 8 }}>
          {label}
        </label>
      )}
      <div className="relative flex flex-row items-center" style={{
        borderWidth: 1, borderStyle: "solid", borderRadius: 12, height: 56, background: colors.surface,
        borderColor: error ? colors.error : isFocused ? colors.primary : colors.border,
      }}>
        {leftIcon && <span className="absolute left-4 z-[1]">{leftIcon}</span>}
        <input
          ref={ref}
          id={inputId}
          type={secureTextEntry ? "password" : "text"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--color-text-secondary)]"
          style={{
            ...typography.body, color: colors.text, caretColor: colors.primary,
            paddingLeft: leftIcon ? 44 : 16, paddingRight: rightIcon ? 44 : 16, ...style,
          }}
          onChange={(e) => onChangeText?.(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") onSubmitEditing?.(); }}
          onFocus={(e) => { setIsFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setIsFocused(false); onBlur?.(e); }}
          {...props}
        />
        {rightIcon && <span className="absolute right-4 z-[1]">{rightIcon}</span>}
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" style={{ ...typography.caption, color: colors.error, marginTop: 4, marginLeft: 4 }}>
          {error}
        </p>
      )}
    </div>
  );
});

InputField.displayName = "InputField";
export default InputField;
