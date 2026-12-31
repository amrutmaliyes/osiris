// Ports of mobile app/(tabs)/{Terms,Privacy,Subscriptions}/index.tsx.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useOutletContext } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { legalService, type LegalDocument } from "@/services/api";
import * as SecureStore from "@/platform/secureStore";
import { logger } from "@/utils/logger";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import { MaterialIcon } from "@/components/ui/Icon";

const SECTIONS = {
  terms: ["acceptance", "serviceDescription", "userResponsibilities", "limitationOfLiability", "changesToTerms"],
  privacy: ["informationWeCollect", "howWeUseInformation", "informationSharing"],
} as const;

/**
 * Text published from the admin panel (Legal page), or null to show the bundled copy.
 * Shows the last cached copy right away (works offline), then refreshes it from the server
 * each time the screen is opened.
 */
function useLegalDocument(slug: keyof typeof SECTIONS): LegalDocument | null {
  const { language } = useLanguage();
  const { key: focusKey } = useLocation();
  const [doc, setDoc] = useState<LegalDocument | null>(null);
  useEffect(() => {
    let cancelled = false;
    const cacheKey = `legal-${slug}-${language}`;
    (async () => {
      try {
        const cached = await SecureStore.getItemAsync(cacheKey).then((v) => (v ? JSON.parse(v) as LegalDocument : null), () => null);
        if (!cancelled) setDoc(cached);
        const result = await legalService.get(slug, language);
        if (cancelled) return;
        if (result.data) {
          setDoc(result.data);
          await SecureStore.setItemAsync(cacheKey, JSON.stringify(result.data));
        } else if (result.status === 404) {
          // Admin removed the text: go back to the bundled copy.
          setDoc(null);
          await SecureStore.deleteItemAsync(cacheKey);
        }
        // Any other error (offline, server down): keep the cached copy.
      } catch (error) {
        logger.warn("Failed to load legal document", { slug, message: String(error) });
      }
    })();
    return () => { cancelled = true; };
  }, [slug, language, focusKey]);
  return doc;
}

/** Same rules as the admin panel preview: "# " starts a heading, a blank line starts a paragraph. */
function LegalText({ content, headingStyle, bodyStyle }: { content: string; headingStyle: React.CSSProperties; bodyStyle: React.CSSProperties }) {
  const blocks = content.split(/\n\s*\n|(?=^# )/m).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {blocks.map((block, i) => {
        const [first, ...rest] = block.split("\n");
        if (!first.startsWith("# ")) return <p key={i} style={{ ...bodyStyle, whiteSpace: "pre-line" }}>{block}</p>;
        return (
          <section key={i}>
            <h2 style={headingStyle}>{first.slice(2)}</h2>
            {rest.length ? <p style={{ ...bodyStyle, whiteSpace: "pre-line" }}>{rest.join("\n")}</p> : null}
          </section>
        );
      })}
    </>
  );
}

/** Terms (with its own header bar and drawer button) and Privacy share one layout. */
// Keyed so Terms <-> Privacy remounts (fresh scroll position and document), like mobile's separate screens.
export const LegalScreen = ({ ns }: { ns: keyof typeof SECTIONS }) => <LegalScreenBody key={ns} ns={ns} />;

function LegalScreenBody({ ns }: { ns: keyof typeof SECTIONS }) {
  const theme = useAppTheme();
  const { colors, spacing, typography } = theme;
  const { t } = useTranslation(ns);
  const { openDrawer } = useOutletContext<{ openDrawer: () => void }>();
  const sections = SECTIONS[ns];
  const remote = useLegalDocument(ns);
  const headingStyle = { ...typography.heading3, marginBottom: spacing.md, color: colors.text };
  return (
    <div className="h-full overflow-hidden" style={{ background: colors.background }}>
      <AmbientBackdrop />
      {ns === "terms" && (
        <header className="flex-row items-center" style={{ padding: spacing.lg, background: colors.surface, borderBottom: `1px solid ${colors.border}` }}>
          <button type="button" onClick={openDrawer} aria-label="Show navigation menu" className="flex items-center justify-center rounded-full hover:bg-white/10" style={{ width: 40, height: 40, marginLeft: 5 }}>
            <MaterialIcon name="menu" size={24} color={colors.text} />
          </button>
          <p style={{ ...typography.heading2, marginLeft: spacing.md + 4, color: colors.text }}>{t("headerTitle")}</p>
        </header>
      )}
      <article tabIndex={0} className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.lg }}>
        <h1 style={{ ...typography.heading1, textAlign: "center", marginBottom: spacing.xl, color: colors.text }}>{t("title")}</h1>
        {remote ? (
          <LegalText content={remote.content} headingStyle={headingStyle} bodyStyle={{ ...typography.body, marginBottom: spacing.xl, color: colors.textSecondary }} />
        ) : sections.map((key, i) => (
          <section key={key}>
            <h2 style={headingStyle}>{t(`sections.${key}.heading`)}</h2>
            {/* Mobile drops the last section's bottom margin on Terms only. */}
            <p style={{ ...typography.body, marginBottom: ns === "terms" && i === sections.length - 1 ? 0 : spacing.xl, color: colors.textSecondary }}>{t(`sections.${key}.body`)}</p>
          </section>
        ))}
        <p style={{ ...typography.caption, color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl }}>
          {t("lastUpdated", { year: new Date(remote?.updatedAt ?? Date.now()).getFullYear() })}
        </p>
      </article>
    </div>
  );
}

export function Subscriptions() {
  const theme = useAppTheme();
  const { colors, spacing, typography } = theme;
  const { t } = useTranslation("subscriptions");
  return (
    <div className="h-full overflow-hidden" style={{ background: colors.background }}>
      <AmbientBackdrop />
      <div className="flex-1 justify-center" style={{ padding: spacing.lg }}>
        <h1 style={{ ...typography.heading2, textAlign: "center", marginBottom: spacing.md, color: colors.text }}>{t("title")}</h1>
        <p style={{ ...typography.body, textAlign: "center", color: colors.textSecondary }}>{t("subtitle")}</p>
      </div>
    </div>
  );
}
