// Port of mobile app/(auth)/new-activation.tsx.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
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
import { openDatabase, saveActivationData, saveUser, saveCatalog, saveEnabledFeatures, savePartnerDetails } from "@/utils/database";
import { deviceService, getApiErrorCode, ApiResponse, PartnerDetailsPayload, toPartnerDetails } from "@/services/api";

interface CatalogItem { id: number; name: string }
interface OnboardData {
  message: string;
  credentials?: { username: string; password: string };
  catalog?: { syllabi: CatalogItem[]; languages: CatalogItem[]; classes: CatalogItem[] };
  enabledFeatures?: string[];
  isPartner?: boolean;
  partnerDetails?: PartnerDetailsPayload | null;
}
type ActivationResponse = ApiResponse<{ success: boolean; data: OnboardData }>;

export default function NewActivation() {
  const navigate = useNavigate();
  const { t } = useTranslation("auth");
  const { colors, typography, shadows } = useAppTheme();
  const { deviceId: contextDeviceId, checkActivationStatus } = useApp();
  const handleResetError = useDeviceResetGuard();

  const [institutionName, setInstitutionName] = useState("");
  const [headOfInstitution, setHeadOfInstitution] = useState("");
  const [contactNo, setContactNo] = useState("");
  const [serialKey, setSerialKey] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [address, setAddress] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const isOnline = useInternetStatus();

  useEffect(() => {
    if (isOnline === false) {
      appAlert.warning(t("newActivation.noInternetTitle"), t("newActivation.noInternetMessage"), [{ text: t("common:ok") }], { cancelable: false });
    }
  }, [isOnline, t]);

  const validateForm = () => {
    if (!institutionName.trim()) { setError(t("newActivation.errors.institutionNameRequired")); return false; }
    if (!headOfInstitution.trim()) { setError(t("newActivation.errors.headOfInstitutionRequired")); return false; }
    if (!contactNo.trim()) { setError(t("newActivation.errors.contactNoRequired")); return false; }
    if (!serialKey.trim()) { setError(t("newActivation.errors.serialKeyRequired")); return false; }
    if (!activationCode.trim()) { setError(t("newActivation.errors.activationCodeRequired")); return false; }
    setError("");
    return true;
  };

  const handleSubmit = async () => {
    if (!validateForm()) return;
    setIsLoading(true);
    setError("");
    try {
      // Always send an id, like mobile: the context may still be resolving it.
      const deviceId = contextDeviceId
        || (await invoke<string>("get_mac_address").catch(() => ""))
        || `DEV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const response = (await deviceService.activate({
        institution: institutionName,
        serial_key: serialKey,
        device_id: deviceId,
        product_key: activationCode,
        head_of_institution: headOfInstitution,
        phone_number: contactNo,
        address: address.trim() || undefined,
        mac_id: deviceId,
      })) as ActivationResponse;

      if (response.error) {
        if (await handleResetError(getApiErrorCode(response.error))) return;
        throw new Error(response.error.message || t("newActivation.errors.unknown"));
      }
      if (!response.data) throw new Error(t("newActivation.errors.noData"));

      const innerData = response.data.data;
      await openDatabase();

      const activationSaved = await saveActivationData({
        activationCode, deviceId, institutionName, headOfInstitution, contactNo, serialKey, address: address.trim(),
        isActive: true, activatedAt: new Date().toISOString(),
      });
      if (!activationSaved) throw new Error(t("newActivation.errors.saveFailed"));

      const credentials = innerData?.credentials;
      if (credentials?.username && credentials?.password) {
        const userSaved = await saveUser({ name: headOfInstitution || "Admin User", username: credentials.username, password: credentials.password, role: "Admin" });
        if (!userSaved) console.warn("Failed to save admin user, but continuing with activation");
      }

      await savePartnerDetails(toPartnerDetails(innerData?.partnerDetails));
      const catalog = innerData?.catalog;
      if (catalog) {
        await saveCatalog({ syllabi: catalog.syllabi ?? [], languages: catalog.languages ?? [], classes: catalog.classes ?? [] });
      }
      await saveEnabledFeatures(innerData?.enabledFeatures ?? null);

      await checkActivationStatus();
      navigate("/login", { replace: true });
    } catch (err) {
      console.error("Activation error:", err);
      setError(err instanceof Error ? err.message : t("newActivation.errors.generic"));
    } finally {
      setIsLoading(false);
    }
  };

  const input = { flex: 1, marginBottom: 0, minHeight: 60 };

  return (
    <DecorativeBackground>
      <main id="main-content" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none [justify-content:safe_center]" style={{ padding: 8 }}>
        <form className="relative flex w-full flex-col self-center" noValidate onSubmit={(e) => { e.preventDefault(); void handleSubmit(); }}
          style={{ background: colors.surface, borderRadius: 12, padding: 16, maxWidth: 800, boxShadow: shadows.md }}>
          <DeviceInfoButton deviceId={contextDeviceId} />
          <div className="flex flex-col items-center" style={{ marginBottom: 16 }}>
            <h1 style={{ ...typography.heading3, color: colors.text, marginBottom: 4, textAlign: "center" }}>{t("newActivation.title")}</h1>
            <p style={{ ...typography.body, color: colors.textSecondary, textAlign: "center", marginTop: 4, fontSize: 14, lineHeight: "18px" }}>{t("newActivation.subtitle")}</p>
          </div>
          <div className="flex flex-col" style={{ width: "100%", marginBottom: 24 }}>
            <div className="flex flex-row w-full justify-between" style={{ marginBottom: 16 }}>
              <InputField label={t("newActivation.institutionName")} placeholder={t("newActivation.institutionNamePlaceholder")} value={institutionName} onChangeText={setInstitutionName} containerStyle={input} autoCapitalize="words" />
              <div style={{ width: 16 }} />
              <InputField label={t("newActivation.headOfInstitution")} placeholder={t("newActivation.headOfInstitutionPlaceholder")} value={headOfInstitution} onChangeText={setHeadOfInstitution} containerStyle={input} autoCapitalize="words" />
            </div>
            <div className="flex flex-row w-full justify-between" style={{ marginBottom: 16 }}>
              <InputField label={t("newActivation.contactNumber")} placeholder={t("newActivation.contactNumberPlaceholder")} value={contactNo} onChangeText={setContactNo} containerStyle={input} inputMode="tel" />
              <div style={{ width: 16 }} />
              <InputField label={t("newActivation.serialKey")} placeholder={t("newActivation.serialKeyPlaceholder")} value={serialKey} onChangeText={setSerialKey} containerStyle={input} autoCapitalize="characters" />
            </div>
            <div className="flex flex-row w-full justify-between" style={{ marginBottom: 16 }}>
              <InputField label={t("newActivation.activationCode")} placeholder={t("newActivation.activationCodePlaceholder")} value={activationCode} onChangeText={setActivationCode} containerStyle={input} autoCapitalize="characters" />
              <div style={{ width: 16 }} />
              <InputField label={t("newActivation.address")} placeholder={t("newActivation.addressPlaceholder")} value={address} onChangeText={setAddress} containerStyle={input} autoCapitalize="words" />
            </div>
            {error ? <p role="alert" style={{ ...typography.caption, color: colors.error, marginTop: 4, textAlign: "center" }}>{error}</p> : null}
            <div style={{ marginTop: 8 }}>
              <Button type="submit" title={isLoading ? t("newActivation.activating") : t("newActivation.activate")} variant="primary" fullWidth loading={isLoading} disabled={isLoading} />
            </div>
            <Button title={t("common:back")} onPress={() => navigate("/activation-choice", { replace: true })} variant="text" fullWidth
              style={{ marginTop: 8, alignSelf: "center" }} disabled={isLoading} />
          </div>
        </form>
      </main>
    </DecorativeBackground>
  );
}
