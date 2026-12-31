// The app's theme, always dark: the same colours mobile uses by default. (Mobile can also be
// switched to light on its login screen; desktop deliberately can't.)
import React, { createContext, useContext, useEffect } from "react";
import { getTheme, type Theme } from "@/constants/theme";

type ThemeContextValue = { theme: Theme; colors: Theme["colors"]; isDark: boolean };

const theme = getTheme(true);
const value: ThemeContextValue = { theme, colors: theme.colors, isDark: true };
const ThemeContext = createContext(value);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = "dark";
    root.style.colorScheme = "dark";
    Object.entries(theme.colors).forEach(([key, color]) => {
      root.style.setProperty(`--color-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, color);
    });
  }, []);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
export const useAppTheme = (): Theme => useTheme().theme;
