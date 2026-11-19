import i18n, { LANGUAGE_LABELS, LanguageCode, SUPPORTED_LANGUAGES } from "@/i18n";
import * as SecureStore from "@/platform/secureStore";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { logger } from "@/utils/logger";

const LANGUAGE_PREFERENCE_KEY = "language_preference";

type LanguageContextType = {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  availableLanguages: { code: LanguageCode; label: string }[];
  isReady: boolean;
};

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function isSupportedLanguage(code: string | null | undefined): code is LanguageCode {
  return !!code && (SUPPORTED_LANGUAGES as readonly string[]).includes(code);
}

function detectDeviceLanguage(): LanguageCode {
  try {
    const code = navigator.language?.split('-')[0];
    if (isSupportedLanguage(code)) return code;
  } catch (error) {
    logger.warn("Failed to detect device locale", { message: error instanceof Error ? error.message : String(error) });
  }
  return "en";
}

// Mirrors ThemeProvider's persistence pattern (hooks/useTheme.ts): the app
// defaults to the device locale (when supported) on first launch, but any
// explicit choice made via setLanguage overrides that permanently.
export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [language, setLanguageState] = useState<LanguageCode>("en");
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    (async () => {
      let next: LanguageCode = "en";
      try {
        const stored = await SecureStore.getItemAsync(LANGUAGE_PREFERENCE_KEY);
        next = isSupportedLanguage(stored) ? stored : detectDeviceLanguage();
      } catch (error) {
        logger.warn("Failed to read language preference", { message: error instanceof Error ? error.message : String(error) });
        next = detectDeviceLanguage();
      }

      if (i18n.language !== next) {
        await i18n.changeLanguage(next);
      }
      setLanguageState(next);
      setIsReady(true);
    })();
  }, []);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    i18n.changeLanguage(lang);
    SecureStore.setItemAsync(LANGUAGE_PREFERENCE_KEY, lang).catch((error) => {
      logger.warn("Failed to persist language preference", { message: error instanceof Error ? error.message : String(error) });
    });
  }, []);

  const availableLanguages = useMemo(
    () => SUPPORTED_LANGUAGES.map((code) => ({ code, label: LANGUAGE_LABELS[code] })),
    []
  );

  const contextValue = useMemo(
    () => ({ language, setLanguage, availableLanguages, isReady }),
    [language, setLanguage, availableLanguages, isReady]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
};

export default LanguageContext;
