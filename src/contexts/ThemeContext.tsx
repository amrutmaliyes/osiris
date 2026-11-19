// Mirror of mobile hooks/useTheme.ts: dark by default, explicit choice persisted.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getTheme, type Theme } from "@/constants/theme";

const THEME_PREFERENCE_KEY = "secure:theme_preference";

type ThemeContextValue = {
  theme: Theme;
  colors: Theme["colors"];
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (isDark: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const readStored = () => {
  try { return localStorage.getItem(THEME_PREFERENCE_KEY) !== "light"; } catch { return true; }
};
const persist = (isDark: boolean) => {
  try { localStorage.setItem(THEME_PREFERENCE_KEY, isDark ? "dark" : "light"); } catch { /* not persisted */ }
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState(readStored);
  const theme = useMemo(() => getTheme(isDark), [isDark]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = isDark ? "dark" : "light";
    Object.entries(theme.colors).forEach(([key, value]) => {
      root.style.setProperty(`--color-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
    });
  }, [theme, isDark]);

  const toggleTheme = useCallback(() => setIsDark((prev) => { persist(!prev); return !prev; }), []);
  const setTheme = useCallback((dark: boolean) => { persist(dark); setIsDark(dark); }, []);

  const value = useMemo(
    () => ({ theme, colors: theme.colors, isDark, toggleTheme, setTheme }),
    [theme, isDark, toggleTheme, setTheme]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}

export const useAppTheme = (): Theme => useTheme().theme;
