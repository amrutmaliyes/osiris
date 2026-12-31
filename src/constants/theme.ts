// Mirror of the mobile theme (osiris-mobile-application/constants/theme/*).
// Values are mobile dp; desktop renders them 1:1 as CSS px.
import type { CSSProperties } from "react";

export const lightColors = {
  primary: "#C9A24D",
  primaryLight: "#DFC27A",
  secondary: "#2D79D5",
  secondaryLight: "#6EB1FF",
  background: "#F2F6FF",
  surface: "#FFFFFF",
  text: "#0B1F47",
  textSecondary: "#415781",
  border: "#C9D6F0",
  divider: "#D7E0F5",
  error: "#FF3B30",
  success: "#34C759",
  warning: "#FF9500",
  info: "#3FA3F1",
  tint: "#C9A24D",
  icon: "#5B6C95",
  tabIconDefault: "#5B6C95",
  tabIconSelected: "#C9A24D",
  shadow: "#000000",
} as const;

export const darkColors = {
  primary: "#D4B56A",
  primaryLight: "#E3CA8E",
  secondary: "#4A99F5",
  secondaryLight: "#81C0FF",
  background: "#071A3A",
  surface: "#0D2B59",
  text: "#EAF2FF",
  textSecondary: "#AFC1E8",
  border: "#23457D",
  divider: "#1B3A6B",
  error: "#FF453A",
  success: "#30D158",
  warning: "#FF9F0A",
  info: "#58B8FF",
  tint: "#D4B56A",
  icon: "#AFC1E8",
  tabIconDefault: "#AFC1E8",
  tabIconSelected: "#D4B56A",
  shadow: "#000000",
} as const;

export type ThemeColors = { readonly [K in keyof typeof lightColors]: string };

export const spacing = {
  none: 0, xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, "2xl": 40, "3xl": 48, "4xl": 64,
} as const;

export const borderRadius = { none: 0, sm: 4, md: 8, lg: 12, xl: 16, full: 9999 } as const;

// Android draws mobile's shadows from `elevation` (1 / 3 / 5): Material elevation equivalents.
export const shadows = {
  sm: "0 1px 1px rgba(0,0,0,0.14), 0 2px 1px -1px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.2)",
  md: "0 3px 4px rgba(0,0,0,0.14), 0 3px 3px -2px rgba(0,0,0,0.12), 0 1px 8px rgba(0,0,0,0.2)",
  lg: "0 5px 8px rgba(0,0,0,0.14), 0 1px 14px rgba(0,0,0,0.12), 0 3px 5px -1px rgba(0,0,0,0.2)",
} as const;

export const fontSizes = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30 } as const;

// Android renders mobile's "bold" family (sans-serif-medium) at weight 500.
const bold = 500;

export const getTypography = (colors: ThemeColors) => {
  const t = (fontSize: number, lh: number, fontWeight: number, color: string): CSSProperties => ({
    fontSize, lineHeight: `${fontSize * lh}px`, fontWeight, color,
  });
  // In these tight line heights Android sets the text 1px higher than a browser does.
  const lift: CSSProperties = { position: "relative", top: -1 };
  return {
    heading1: { ...t(fontSizes["3xl"], 1.2, bold, colors.text), ...lift },
    heading2: { ...t(fontSizes["2xl"], 1.25, bold, colors.text), ...lift },
    heading3: { ...t(fontSizes.xl, 1.3, bold, colors.text), ...lift },
    body: t(fontSizes.base, 1.5, 400, colors.text),
    bodyBold: t(fontSizes.base, 1.5, bold, colors.text),
    caption: t(fontSizes.sm, 1.5, 400, colors.textSecondary),
    button: { fontSize: fontSizes.base, fontWeight: bold, color: colors.background, textAlign: "center" } as CSSProperties,
  };
};

export const getTheme = (isDark: boolean) => {
  const colors: ThemeColors = isDark ? darkColors : lightColors;
  return { colors, typography: getTypography(colors), spacing, shadows, isDark };
};

export type Theme = ReturnType<typeof getTheme>;
