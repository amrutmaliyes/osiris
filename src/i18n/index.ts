import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "./locales/en/common.json";
import enAuth from "./locales/en/auth.json";
import enDashboard from "./locales/en/dashboard.json";
import enSettings from "./locales/en/settings.json";
import enSubscriptions from "./locales/en/subscriptions.json";
import enTerms from "./locales/en/terms.json";
import enPrivacy from "./locales/en/privacy.json";
import enSupport from "./locales/en/support.json";
import enContent from "./locales/en/content.json";
import enFileBrowser from "./locales/en/fileBrowser.json";
import enFileViewer from "./locales/en/fileViewer.json";
import enProgress from "./locales/en/progress.json";
import enErrors from "./locales/en/errors.json";

import hiCommon from "./locales/hi/common.json";
import hiAuth from "./locales/hi/auth.json";
import hiDashboard from "./locales/hi/dashboard.json";
import hiSettings from "./locales/hi/settings.json";
import hiSubscriptions from "./locales/hi/subscriptions.json";
import hiTerms from "./locales/hi/terms.json";
import hiPrivacy from "./locales/hi/privacy.json";
import hiSupport from "./locales/hi/support.json";
import hiContent from "./locales/hi/content.json";
import hiFileBrowser from "./locales/hi/fileBrowser.json";
import hiFileViewer from "./locales/hi/fileViewer.json";
import hiProgress from "./locales/hi/progress.json";
import hiErrors from "./locales/hi/errors.json";

import knCommon from "./locales/kn/common.json";
import knAuth from "./locales/kn/auth.json";
import knDashboard from "./locales/kn/dashboard.json";
import knSettings from "./locales/kn/settings.json";
import knSubscriptions from "./locales/kn/subscriptions.json";
import knTerms from "./locales/kn/terms.json";
import knPrivacy from "./locales/kn/privacy.json";
import knSupport from "./locales/kn/support.json";
import knContent from "./locales/kn/content.json";
import knFileBrowser from "./locales/kn/fileBrowser.json";
import knFileViewer from "./locales/kn/fileViewer.json";
import knProgress from "./locales/kn/progress.json";
import knErrors from "./locales/kn/errors.json";

import mrCommon from "./locales/mr/common.json";
import mrAuth from "./locales/mr/auth.json";
import mrDashboard from "./locales/mr/dashboard.json";
import mrSettings from "./locales/mr/settings.json";
import mrSubscriptions from "./locales/mr/subscriptions.json";
import mrTerms from "./locales/mr/terms.json";
import mrPrivacy from "./locales/mr/privacy.json";
import mrSupport from "./locales/mr/support.json";
import mrContent from "./locales/mr/content.json";
import mrFileBrowser from "./locales/mr/fileBrowser.json";
import mrFileViewer from "./locales/mr/fileViewer.json";
import mrProgress from "./locales/mr/progress.json";
import mrErrors from "./locales/mr/errors.json";

import teCommon from "./locales/te/common.json";
import teAuth from "./locales/te/auth.json";
import teDashboard from "./locales/te/dashboard.json";
import teSettings from "./locales/te/settings.json";
import teSubscriptions from "./locales/te/subscriptions.json";
import teTerms from "./locales/te/terms.json";
import tePrivacy from "./locales/te/privacy.json";
import teSupport from "./locales/te/support.json";
import teContent from "./locales/te/content.json";
import teFileBrowser from "./locales/te/fileBrowser.json";
import teFileViewer from "./locales/te/fileViewer.json";
import teProgress from "./locales/te/progress.json";
import teErrors from "./locales/te/errors.json";

import taCommon from "./locales/ta/common.json";
import taAuth from "./locales/ta/auth.json";
import taDashboard from "./locales/ta/dashboard.json";
import taSettings from "./locales/ta/settings.json";
import taSubscriptions from "./locales/ta/subscriptions.json";
import taTerms from "./locales/ta/terms.json";
import taPrivacy from "./locales/ta/privacy.json";
import taSupport from "./locales/ta/support.json";
import taContent from "./locales/ta/content.json";
import taFileBrowser from "./locales/ta/fileBrowser.json";
import taFileViewer from "./locales/ta/fileViewer.json";
import taProgress from "./locales/ta/progress.json";
import taErrors from "./locales/ta/errors.json";

export const SUPPORTED_LANGUAGES = ["en", "hi", "kn", "mr", "te", "ta"] as const;
export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  en: "English",
  hi: "हिन्दी",
  kn: "ಕನ್ನಡ",
  mr: "मराठी",
  te: "తెలుగు",
  ta: "தமிழ்",
};

export const NAMESPACES = [
  "common",
  "auth",
  "dashboard",
  "settings",
  "subscriptions",
  "terms",
  "privacy",
  "support",
  "content",
  "fileBrowser",
  "fileViewer",
  "progress",
  "errors",
] as const;

const resources = {
  en: {
    common: enCommon,
    auth: enAuth,
    dashboard: enDashboard,
    settings: enSettings,
    subscriptions: enSubscriptions,
    terms: enTerms,
    privacy: enPrivacy,
    support: enSupport,
    content: enContent,
    fileBrowser: enFileBrowser,
    fileViewer: enFileViewer,
    progress: enProgress,
    errors: enErrors,
  },
  hi: {
    common: hiCommon,
    auth: hiAuth,
    dashboard: hiDashboard,
    settings: hiSettings,
    subscriptions: hiSubscriptions,
    terms: hiTerms,
    privacy: hiPrivacy,
    support: hiSupport,
    content: hiContent,
    fileBrowser: hiFileBrowser,
    fileViewer: hiFileViewer,
    progress: hiProgress,
    errors: hiErrors,
  },
  kn: {
    common: knCommon,
    auth: knAuth,
    dashboard: knDashboard,
    settings: knSettings,
    subscriptions: knSubscriptions,
    terms: knTerms,
    privacy: knPrivacy,
    support: knSupport,
    content: knContent,
    fileBrowser: knFileBrowser,
    fileViewer: knFileViewer,
    progress: knProgress,
    errors: knErrors,
  },
  mr: {
    common: mrCommon,
    auth: mrAuth,
    dashboard: mrDashboard,
    settings: mrSettings,
    subscriptions: mrSubscriptions,
    terms: mrTerms,
    privacy: mrPrivacy,
    support: mrSupport,
    content: mrContent,
    fileBrowser: mrFileBrowser,
    fileViewer: mrFileViewer,
    progress: mrProgress,
    errors: mrErrors,
  },
  te: {
    common: teCommon,
    auth: teAuth,
    dashboard: teDashboard,
    settings: teSettings,
    subscriptions: teSubscriptions,
    terms: teTerms,
    privacy: tePrivacy,
    support: teSupport,
    content: teContent,
    fileBrowser: teFileBrowser,
    fileViewer: teFileViewer,
    progress: teProgress,
    errors: teErrors,
  },
  ta: {
    common: taCommon,
    auth: taAuth,
    dashboard: taDashboard,
    settings: taSettings,
    subscriptions: taSubscriptions,
    terms: taTerms,
    privacy: taPrivacy,
    support: taSupport,
    content: taContent,
    fileBrowser: taFileBrowser,
    fileViewer: taFileViewer,
    progress: taProgress,
    errors: taErrors,
  },
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: "en",
    fallbackLng: "en",
    defaultNS: "common",
    ns: NAMESPACES as unknown as string[],
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    returnEmptyString: false,
  });
}

// <html lang> follows the chosen language so screen readers pick the right voice.
i18n.on("languageChanged", (lng) => { document.documentElement.lang = lng; });

export default i18n;
