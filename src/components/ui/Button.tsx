// Port of mobile components/ui/Button.tsx (same variants, sizes and colors).
import React from "react";
import { useAppTheme } from "@/contexts/ThemeContext";
import ActivityIndicator from "./ActivityIndicator";

type ButtonVariant = "primary" | "secondary" | "outline" | "text";
type ButtonSize = "small" | "medium" | "large";

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: React.CSSProperties;
  textStyle?: React.CSSProperties;
  type?: "button" | "submit";
  ariaLabel?: string;
}

const SIZES: Record<ButtonSize, { padding: string; height: number; fontSize: number }> = {
  small: { padding: "8px 16px", height: 36, fontSize: 14 },
  medium: { padding: "12px 20px", height: 48, fontSize: 16 },
  large: { padding: "16px 24px", height: 56, fontSize: 18 },
};

const Button: React.FC<ButtonProps> = ({
  title, onPress, variant = "primary", size = "medium", disabled = false, loading = false,
  fullWidth = true, leftIcon, rightIcon, style, textStyle, type = "button", ariaLabel,
}) => {
  const { colors } = useAppTheme();
  const filled = variant === "primary" || variant === "secondary";
  const bg = variant === "primary" ? colors.primary : variant === "secondary" ? colors.secondary : "transparent";
  const fg = filled ? colors.background : colors.primary;
  const s = SIZES[size];

  return (
    <button
      type={type}
      onClick={onPress}
      disabled={disabled || loading}
      aria-label={ariaLabel}
      aria-busy={loading || undefined}
      className="flex flex-row shrink-0 items-center justify-center transition-opacity active:opacity-80 enabled:hover:brightness-110 disabled:cursor-not-allowed"
      style={{
        borderRadius: 8, padding: s.padding, height: s.height, boxSizing: "border-box",
        opacity: disabled ? 0.6 : 1, width: fullWidth ? "100%" : undefined, alignSelf: fullWidth ? undefined : "flex-start",
        background: bg, border: variant === "outline" ? `1px solid ${colors.primary}` : "none",
        ...style,
      }}
    >
      {loading ? (
        <ActivityIndicator color={filled ? colors.background : colors.primary} />
      ) : (
        <>
          {leftIcon && <span className="mr-2 flex flex-row">{leftIcon}</span>}
          <span style={{ fontSize: s.fontSize, fontWeight: 600, color: fg, textAlign: "center", opacity: disabled ? 0.6 : 1 /* Android fades the label and its button separately */, ...textStyle }}>{title}</span>
          {rightIcon && <span className="ml-2 flex flex-row">{rightIcon}</span>}
        </>
      )}
    </button>
  );
};

export default Button;
