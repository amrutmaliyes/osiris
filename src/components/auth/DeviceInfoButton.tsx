// Port of mobile components/auth/DeviceInfoButton.tsx.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { useApp } from "@/contexts/AppContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import { ActivationData, getActivationData } from "@/utils/database";
import { formatBuildLabel, getBuildInfo } from "@/utils/buildInfo";

export default function DeviceInfoButton({ deviceId: deviceIdProp, style }: { deviceId?: string; style?: React.CSSProperties }) {
  const { t } = useTranslation("auth");
  const { colors, typography, shadows } = useAppTheme();
  const { deviceId: contextDeviceId } = useApp();
  const deviceId = deviceIdProp || contextDeviceId;
  const [activationInfo, setActivationInfo] = useState<ActivationData | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    getActivationData().then((data) => { if (data) setActivationInfo(data); });
  }, []);

  if (!deviceId) return null;

  const label = { ...typography.caption, color: colors.textSecondary, marginBottom: 4, textTransform: "uppercase" as const, letterSpacing: 0.5 };
  const value = { ...typography.body, color: colors.text, fontFamily: '"Droid Sans Mono", monospace', overflowWrap: "anywhere" as const };

  return (
    <>
      <button type="button" onClick={() => setIsVisible(true)} aria-label={t("deviceInfo.accessibilityLabel")}
        className="absolute z-10 flex flex-row items-center justify-center hover:brightness-125"
        style={{ top: 16, right: 16, width: 28, height: 28, borderRadius: 14, border: `1.5px solid ${colors.primary}`, ...style }}>
        <span style={{ color: colors.primary, fontSize: 14, fontWeight: 700, lineHeight: "18px" }}>i</span>
      </button>

      <Modal visible={isVisible} onRequestClose={() => setIsVisible(false)} labelledBy="device-info-title">
        <div className="w-full" style={{ background: colors.surface, borderRadius: 12, padding: 24, maxWidth: 400, boxShadow: shadows.md }}>
          <h2 id="device-info-title" style={{ ...typography.heading3, color: colors.text, marginBottom: 20, textAlign: "center" }}>{t("deviceInfo.title")}</h2>
          <div style={{ height: 1, background: colors.divider, marginBottom: 16 }} />
          <div style={{ marginBottom: 16 }}><p style={label}>{t("deviceInfo.appVersion")}</p><p style={value}>{formatBuildLabel(getBuildInfo())}</p></div>
          <div style={{ marginBottom: 16 }}><p style={label}>{t("deviceInfo.deviceId")}</p><p style={value}>{deviceId}</p></div>
          {activationInfo ? (
            <>
              <div style={{ marginBottom: 16 }}><p style={label}>{t("deviceInfo.serialNumber")}</p><p style={value}>{activationInfo.serialKey || activationInfo.serial_key || "—"}</p></div>
              <div style={{ marginBottom: 16 }}><p style={label}>{t("deviceInfo.activationKey")}</p><p style={value}>{activationInfo.activationCode || activationInfo.activation_code || "—"}</p></div>
            </>
          ) : (
            <div style={{ marginBottom: 16 }}><p style={label}>{t("deviceInfo.noActivationData")}</p></div>
          )}
          <Button title={t("common:close")} onPress={() => setIsVisible(false)} variant="outline" fullWidth style={{ marginTop: 8 }} />
        </div>
      </Modal>
    </>
  );
}
