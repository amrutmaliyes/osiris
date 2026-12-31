// Port of mobile app/(auth)/enter-activation.tsx.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import DecorativeBackground from "@/components/ui/DecorativeBackground";
import DeviceInfoButton from "@/components/auth/DeviceInfoButton";
import InputField from "@/components/ui/InputField";
import { useAppTheme } from "@/contexts/ThemeContext";
import { useApp } from "@/contexts/AppContext";
import useInternetStatus from "@/hooks/useInternetStatus";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { appAlert } from "@/platform/alert";
import { deviceService, getApiErrorCode, PartnerDetailsPayload, toPartnerDetails } from "@/services/api";
import { saveActivationData, saveCatalog, saveEnabledFeatures, savePartnerDetails, saveUser } from "@/utils/database";
import { logger } from "@/utils/logger";

interface CatalogItem { id: number; name: string }
interface DeviceStatus {
  status: "active" | "expired" | "inactive";
  expiry_date?: string;
  device?: {
    institution?: string; head_of_institution?: string; phone_number?: string; address?: string | null; serial_key?: string;
    device_id?: string; mac_id?: string; product_key?: string; username?: string; password?: string;
  };
  catalog?: { syllabi: CatalogItem[]; languages: CatalogItem[]; classes: CatalogItem[] };
  enabledFeatures?: string[];
  isPartner?: boolean;
  partnerDetails?: PartnerDetailsPayload | null;
}

export default function EnterActivation() {
  const navigate = useNavigate();
  const { t } = useTranslation("auth");
  const { colors, typography, shadows } = useAppTheme();
  const [activationCode, setActivationCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const { deviceId, checkActivationStatus } = useApp();
  const handleResetError = useDeviceResetGuard();
  const isOnline = useInternetStatus();
  const isDeviceReady = !!deviceId;

  useEffect(() => {
    if (isOnline === false) {
      appAlert.warning(t("enterActivation.noInternetTitle"), t("enterActivation.noInternetMessage"), [{ text: t("common:ok") }], { cancelable: false });
    }
  }, [isOnline, t]);

  const handleActivate = async () => {
    if (!activationCode.trim()) { setError(t("enterActivation.errors.codeRequired")); return; }
    if (!isDeviceReady || !deviceId) { setError(t("enterActivation.errors.deviceNotReady")); return; }

    setIsLoading(true);
    setError("");
    try {
      const response = await deviceService.checkStatus(deviceId, activationCode);
      if (response.error) {
        if (await handleResetError(getApiErrorCode(response.error))) return;
        throw new Error(response.error.message || t("enterActivation.errors.statusFailed"));
      }
      const envelope = response.data as { success: boolean; data: DeviceStatus } | undefined;
      const status = envelope?.data;
      if (!status) throw new Error(t("enterActivation.errors.noStatus"));

      if (status.status === "expired") {
        logger.warn("Activation attempt: code expired", { deviceId });
        setError(t("enterActivation.errors.expired"));
        return;
      }
      if (status.status !== "active") {
        logger.warn("Activation attempt: code invalid", { deviceId, status: status.status });
        setError(t("enterActivation.errors.invalid"));
        return;
      }

      const device = status.device;
      const saved = await saveActivationData({
        activationCode: device?.product_key || activationCode,
        deviceId: device?.device_id || deviceId,
        institutionName: device?.institution || "",
        headOfInstitution: device?.head_of_institution || "",
        contactNo: device?.phone_number || "",
        serialKey: device?.serial_key || "",
        address: device?.address || "",
        isActive: true,
        activatedAt: new Date().toISOString(),
      });
      if (!saved) throw new Error(t("enterActivation.errors.saveFailed"));

      await savePartnerDetails(toPartnerDetails(status.partnerDetails));
      if (device?.username && device?.password) {
        const userSaved = await saveUser({ name: device.head_of_institution || "Admin User", username: device.username, password: device.password, role: "Admin" });
        if (!userSaved) console.warn("Failed to save user credentials, but continuing with activation");
      }
      if (status.catalog) {
        await saveCatalog({ syllabi: status.catalog.syllabi ?? [], languages: status.catalog.languages ?? [], classes: status.catalog.classes ?? [] });
      }
      await saveEnabledFeatures(status.enabledFeatures ?? null);

      logger.info("Device activated successfully", { deviceId, institution: device?.institution });
      await checkActivationStatus();
      navigate("/login", { replace: true });
    } catch (err) {
      logger.error("Activation error", { deviceId, message: err instanceof Error ? err.message : String(err) });
      const errorMessage = err instanceof Error ? err.message : t("enterActivation.errors.generic");
      appAlert.error(t("enterActivation.failedTitle"), errorMessage);
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <DecorativeBackground>
      <main id="main-content" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none [justify-content:safe_center]" style={{ padding: 24 }}>
        <form className="relative flex w-full flex-col self-center" noValidate onSubmit={(e) => { e.preventDefault(); void handleActivate(); }}
          style={{ background: colors.surface, borderRadius: 12, padding: 24, maxWidth: 800, boxShadow: shadows.md }}>
          <DeviceInfoButton deviceId={deviceId} />
          <div className="flex flex-col items-center" style={{ marginBottom: 24 }}>
            <h1 style={{ ...typography.heading2, color: colors.text, marginBottom: 8, textAlign: "center" }}>{t("enterActivation.title")}</h1>
            <p style={{ ...typography.body, color: colors.textSecondary, textAlign: "center", marginBottom: 24 }}>{t("enterActivation.subtitle")}</p>
          </div>
          <div className="flex flex-col" style={{ width: "100%", marginBottom: 16 }}>
            <InputField label={t("enterActivation.activationCode")} placeholder={t("enterActivation.activationCodePlaceholder")} value={activationCode}
              onChangeText={setActivationCode} containerStyle={{ marginBottom: 16 }} autoCapitalize="characters" autoFocus />
            {error ? <p role="alert" style={{ ...typography.caption, color: colors.error, marginTop: 4, textAlign: "center", marginBottom: 16 }}>{error}</p> : null}
            <Button type="submit" title={isLoading ? t("enterActivation.activating") : t("enterActivation.activate")}
              disabled={isLoading || !activationCode.trim()} loading={isLoading} style={{ marginTop: 24, width: "100%" }} />
            <Button title={t("enterActivation.back")} onPress={() => navigate("/activation-choice", { replace: true })} variant="text" fullWidth
              style={{ marginTop: 16, alignSelf: "center" }} disabled={isLoading} />
          </div>
        </form>
      </main>
    </DecorativeBackground>
  );
}
