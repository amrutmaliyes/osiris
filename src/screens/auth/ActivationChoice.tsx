// Port of mobile app/(auth)/activation-choice.tsx.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import DecorativeBackground from "@/components/ui/DecorativeBackground";
import DeviceInfoButton from "@/components/auth/DeviceInfoButton";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { MaterialIcon } from "@/components/ui/Icon";
import { useAppTheme } from "@/contexts/ThemeContext";
import useInternetStatus from "@/hooks/useInternetStatus";
import { appAlert } from "@/platform/alert";
import { logger } from "@/utils/logger";

export default function ActivationChoice() {
  const navigate = useNavigate();
  const { t } = useTranslation("auth");
  const { colors, typography, shadows } = useAppTheme();
  const isOnline = useInternetStatus();
  const [isSharing, setIsSharing] = useState(false);

  useEffect(() => {
    if (isOnline === false) {
      appAlert.warning(t("activationChoice.noInternetTitle"), t("activationChoice.noInternetMessage"), [{ text: t("common:ok") }], { cancelable: false });
    }
  }, [isOnline, t]);

  const handleShareLogs = async () => {
    try {
      setIsSharing(true);
      await logger.shareLogs();
    } catch (error) {
      appAlert.error(t("common:error"), t("activationChoice.shareLogsFailed"));
      console.error("Log sharing failed:", error);
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadLogs = async () => {
    try {
      setIsSharing(true);
      if (await logger.downloadLogs()) {
        appAlert.success(t("activationChoice.logsDownloaded"));
      }
    } catch (error) {
      appAlert.error(t("common:error"), t("activationChoice.downloadLogsFailed"));
      console.error("Log download failed:", error);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <DecorativeBackground>
      <main id="main-content" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none [justify-content:safe_center]" style={{ padding: 24 }}>
        <div className="relative flex w-full flex-col self-center" style={{ background: colors.surface, borderRadius: 12, padding: 24, maxWidth: 800, boxShadow: shadows.md }}>
          <DeviceInfoButton />
          <p style={{ ...typography.body, color: colors.textSecondary, textAlign: "center", marginBottom: 32 }}>{t("activationChoice.subtitle")}</p>
          <div style={{ marginBottom: 16 }}>
            <Button title={t("activationChoice.newActivation")} onPress={() => navigate("/new-activation", { replace: true })} variant="primary" fullWidth />
          </div>
          <div style={{ marginBottom: 16 }}>
            <Button title={t("activationChoice.haveKey")} onPress={() => navigate("/enter-activation", { replace: true })} variant="outline" fullWidth />
          </div>
          <div className="flex flex-row items-center justify-center">
            <span style={{ color: colors.textSecondary, fontSize: 12, marginRight: 4 }}>{t("activationChoice.debugLogs")}</span>
            {isSharing ? (
              <span style={{ padding: 6 }}><ActivityIndicator color={colors.primary} /></span>
            ) : (
              <>
                <button type="button" onClick={handleShareLogs} style={{ padding: 6 }} aria-label={t("activationChoice.shareDebugLogs")}>
                  <MaterialIcon name="share" size={18} color={colors.textSecondary} />
                </button>
                <button type="button" onClick={handleDownloadLogs} style={{ padding: 6 }} aria-label={t("activationChoice.downloadDebugLogs")}>
                  <MaterialIcon name="file-download" size={18} color={colors.textSecondary} />
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    </DecorativeBackground>
  );
}
