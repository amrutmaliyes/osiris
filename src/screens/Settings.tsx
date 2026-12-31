// Port of mobile app/(tabs)/Settings/index.tsx.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { useApp } from "@/contexts/AppContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { MaterialIcon } from "@/components/ui/Icon";
import InputField from "@/components/ui/InputField";
import { useDeviceResetGuard } from "@/hooks/useDeviceResetGuard";
import { appAlert } from "@/platform/alert";
import { deviceService, toPartnerDetails } from "@/services/api";
import { formatBuildLabel, getBuildInfo } from "@/utils/buildInfo";
import {
  ActivationData, ContentPath, getActiveContentPath, getActivationData, getEnabledFeatures, saveActivationData,
  saveCatalog, saveContentPath, saveEnabledFeatures, savePartnerDetails, saveUser,
} from "@/utils/database";
import { ContentSection, findSectionFolders } from "@/utils/contentSections";
import { pickInstitutionLogo, removeInstitutionLogo } from "@/utils/institutionLogo";
import { logger } from "@/utils/logger";
import { formatDate } from "@/utils/formatDate";

type SettingsTab = "content" | "profile" | "language";

const SECTION_LABELS: [ContentSection, string][] = [
  ["content", "content:tabs.explore"],
  ["skills", "content:tabs.coreSkills"],
  ["assessments", "content:tabs.assessments"],
  ["overview", "content:tabs.overview"],
  ["DigitalLibrary", "content:tabs.digitalLibrary"],
];

export default function Settings() {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation(["settings", "common", "content"]);
  const navigate = useNavigate();
  const { deviceId, checkActivationStatus, institutionLogo, setInstitutionLogo } = useApp();
  const { language, setLanguage, availableLanguages } = useLanguage();
  const handleResetError = useDeviceResetGuard();
  const [activeTab, setActiveTab] = useState<SettingsTab>("content");
  const buildInfo = useMemo(() => getBuildInfo(), []);
  const [currentPath, setCurrentPath] = useState<ContentPath | null>(null);
  const [activation, setActivation] = useState<ActivationData | null>(null);
  const [foundSections, setFoundSections] = useState<Partial<Record<ContentSection, string>> | null>(null);
  const [institutionName, setInstitutionName] = useState("");
  const [headOfInstitution, setHeadOfInstitution] = useState("");
  const [contactNo, setContactNo] = useState("");
  const [address, setAddress] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isPicking, setIsPicking] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [isExportingLogs, setIsExportingLogs] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const loadSettingsData = useCallback(async () => {
    try {
      const [path, a] = await Promise.all([getActiveContentPath(), getActivationData()]);
      if (path) setCurrentPath(path);
      if (a) {
        setActivation(a);
        setInstitutionName(a.institutionName || "");
        setHeadOfInstitution(a.headOfInstitution || "");
        setContactNo(a.contactNo || "");
        setAddress(a.address || "");
      }
    } catch (error) {
      console.error("Error in loadSettingsData:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => { void loadSettingsData(); }, [loadSettingsData]);

  // Which tab folders the picked content folder holds — shown under the path.
  useEffect(() => {
    if (!currentPath?.path) return;
    let cancelled = false;
    setFoundSections(null);
    findSectionFolders(currentPath.path).catch(() => ({})).then((found) => { if (!cancelled) setFoundSections(found); });
    return () => { cancelled = true; };
  }, [currentPath?.path]);

  const handlePickLogo = async () => {
    try {
      const uri = await pickInstitutionLogo();
      if (uri) setInstitutionLogo(uri);
    } catch (error) {
      logger.error("Failed to save institution logo", { message: String(error) });
      appAlert.error(t("common:error"), t("settings:institutionalDetails.logoSaveFailed"));
    }
  };
  const handleRemoveLogo = async () => {
    await removeInstitutionLogo().catch(() => undefined);
    setInstitutionLogo(null);
  };

  const handleSelectDirectory = async () => {
    try {
      setIsPicking(true);
      let picked: string | string[] | null;
      try {
        picked = await open({ directory: true, multiple: false, title: t("settings:contentDirectory.selectDirectory") });
      } catch (e) {
        appAlert.error(t("settings:folderPickerError.title"), e instanceof Error ? e.message : t("settings:folderPickerError.defaultMessage"));
        return;
      }
      if (typeof picked !== "string") return; // cancelled
      if (!(await saveContentPath(picked, picked))) throw new Error("Failed to save directory path");
      const now = new Date().toISOString();
      setCurrentPath({ id: Date.now(), path: picked, name: picked.split(/[\\/]/).pop() || picked, isActive: true, createdAt: now, updatedAt: now });
      appAlert.success(t("settings:directorySaved.title"), t("settings:directorySaved.message"));
    } catch (error) {
      console.error("Error in handleSelectDirectory:", error);
      appAlert.error(t("common:error"), t("settings:directorySaveFailed"));
    } finally {
      setIsPicking(false);
    }
  };

  const handleSync = async () => {
    if (!deviceId) { appAlert.error(t("common:error"), t("settings:syncDevice.noDeviceId")); return; }
    const current = await getActivationData();
    if (!current?.activationCode) { appAlert.error(t("common:error"), t("settings:syncDevice.noActivationData")); return; }
    setIsSyncing(true);
    logger.info("Sync started", { deviceId });
    try {
      const response = await deviceService.checkStatus(deviceId, current.activationCode);
      if (response.error) {
        const code = typeof response.error.code === "string" ? response.error.code : "";
        if (await handleResetError(code)) return;
        const messages: Record<string, string> = {
          DEVICE_NOT_ACTIVATED: t("settings:errors.deviceNotActivated"),
          UNAUTHORIZED: t("settings:errors.unauthorized"),
        };
        throw new Error(messages[code] || response.error.message || t("settings:syncDevice.genericError"));
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (response.data as { success: boolean; data: any } | undefined)?.data;
      if (!data) throw new Error(t("settings:syncDevice.noDataReceived"));
      const device = data.device;
      await saveActivationData({
        activationCode: device?.product_key || current.activationCode,
        deviceId: device?.device_id || deviceId,
        institutionName: device?.institution || current.institutionName || "",
        headOfInstitution: device?.head_of_institution || current.headOfInstitution || "",
        contactNo: device?.phone_number || current.contactNo || "",
        serialKey: device?.serial_key || current.serialKey || "",
        address: device?.address || current.address || "",
        isActive: true,
        activatedAt: current.activatedAt,
      });
      if (device?.username && device?.password) {
        await saveUser({ name: device.head_of_institution || "Admin User", username: device.username, password: device.password, role: "Admin" });
      }
      await savePartnerDetails(toPartnerDetails(data.partnerDetails));
      if (data.catalog) await saveCatalog({ syllabi: data.catalog.syllabi ?? [], languages: data.catalog.languages ?? [], classes: data.catalog.classes ?? [] });
      const previous = await getEnabledFeatures();
      const next = data.enabledFeatures ?? null;
      await saveEnabledFeatures(next);
      await loadSettingsData();
      const sorted = (v: string[] | null) => (v ? [...v].sort() : null);
      if (JSON.stringify(sorted(previous)) !== JSON.stringify(sorted(next))) {
        logger.info("Enabled features changed via sync — reloading menu", { deviceId });
        appAlert.warning(t("settings:syncDevice.featuresChangedTitle"), t("settings:syncDevice.featuresChangedMessage"), [{
          text: "OK", onPress: () => { setIsReloading(true); setTimeout(() => { void checkActivationStatus().finally(() => setIsReloading(false)); }, 400); },
        }]);
      } else {
        await checkActivationStatus();
        logger.info("Sync complete", { deviceId });
        appAlert.success(t("settings:syncDevice.successTitle"), t("settings:syncDevice.successMessage"));
      }
    } catch (error) {
      logger.error("Sync error", { deviceId, message: error instanceof Error ? error.message : String(error) });
      appAlert.error(t("settings:syncDevice.failedTitle"), error instanceof Error ? error.message : t("settings:syncDevice.genericError"));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportLogs = async () => {
    setIsExportingLogs(true);
    try {
      await logger.shareLogs();
    } catch (error) {
      logger.error("Log export failed", { message: error instanceof Error ? error.message : String(error) });
      appAlert.error(t("common:error"), t("settings:exportLogs.failed"));
    } finally {
      setIsExportingLogs(false);
    }
  };

  const handleDownloadLogs = async () => {
    setIsExportingLogs(true);
    try {
      if (await logger.downloadLogs()) {
        appAlert.success(t("settings:exportLogs.downloaded"));
      }
    } catch (error) {
      logger.error("Log download failed", { message: error instanceof Error ? error.message : String(error) });
      appAlert.error(t("common:error"), t("settings:exportLogs.downloadFailed"));
    } finally {
      setIsExportingLogs(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!activation) { appAlert.error(t("common:error"), t("settings:institutionalDetails.noActivationData")); return; }
    const name = institutionName.trim();
    if (!name) { appAlert.error(t("common:error"), t("settings:institutionalDetails.institutionNameRequired")); return; }
    const head = headOfInstitution.trim();
    const contact = contactNo.trim();
    const trimmedAddress = address.trim();
    setIsSavingProfile(true);
    try {
      if (!(await saveActivationData({ ...activation, institutionName: name, headOfInstitution: head, contactNo: contact, address: trimmedAddress }))) throw new Error("Failed to save institutional details.");
      setActivation((p) => (p ? { ...p, institutionName: name, headOfInstitution: head, contactNo: contact, address: trimmedAddress } : p));
      await checkActivationStatus();
      appAlert.success(t("settings:institutionalDetails.savedTitle"), t("settings:institutionalDetails.savedMessage"));
    } catch (error) {
      console.error("Error saving profile:", error);
      appAlert.error(t("common:error"), t("settings:institutionalDetails.saveFailed"));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const loading = (text: string) => (
    <div role="status" className="h-full items-center justify-center" style={{ background: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} />
      <p style={{ marginTop: 10, color: colors.text }}>{text}</p>
    </div>
  );
  if (isReloading) return loading(t("settings:syncDevice.applyingChanges"));
  if (isLoading) return loading(t("settings:loadingSettings"));

  const card: React.CSSProperties = { background: colors.surface, borderRadius: 12, padding: 20, boxShadow: theme.shadows.sm };
  const title: React.CSSProperties = { fontSize: 20, fontWeight: 600, color: colors.text, marginBottom: 8 };
  const subtitle: React.CSSProperties = { fontSize: 14, color: colors.textSecondary, marginBottom: 20 };
  const btn = (busy: boolean, extra?: React.CSSProperties): React.CSSProperties => ({ padding: "12px 20px", borderRadius: 8, background: colors.primary, opacity: busy ? 0.7 : 1, ...extra });
  const btnText: React.CSSProperties = { color: "white", fontSize: 16, fontWeight: 500, marginLeft: 8 };
  const btnClass = "flex flex-row items-center justify-center enabled:hover:brightness-110";
  const ActionButton = ({ onPress, busy, icon, label, style }: { onPress: () => void; busy: boolean; icon: string; label: string; style?: React.CSSProperties }) => (
    <button type="button" onClick={onPress} disabled={busy} className={btnClass} style={btn(busy, style)}>
      <MaterialIcon name={busy ? "hourglass-empty" : icon} size={20} color="white" style={{ marginRight: 8 }} />
      <span style={btnText}>{label}</span>
    </button>
  );
  const row: React.CSSProperties = { paddingTop: 10, paddingBottom: 10, borderBottom: `0.5px solid ${colors.border}` };

  return (
    <div className="h-full overflow-hidden">
      <AmbientBackdrop />
      <div role="tablist" className="flex-row" style={{ marginLeft: 16, marginRight: 16, marginTop: 16, padding: 4, background: colors.surface, borderRadius: 10 }}>
        {(["content", "profile", "language"] as const).map((tab) => (
          <button key={tab} id={`settings-tab-${tab}`} type="button" role="tab" aria-selected={activeTab === tab} aria-controls="settings-panel" onClick={() => setActiveTab(tab)} className="flex-1 hover:brightness-110"
            style={{ paddingTop: 10, paddingBottom: 10, borderRadius: 8, background: activeTab === tab ? colors.primary : undefined, flexShrink: 1 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: activeTab === tab ? "white" : colors.textSecondary }}>{t(`settings:tabs.${tab}`)}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${activeTab}`} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: 16, gap: 16 }}>
        {activeTab === "content" ? (
          <>
            <section style={card}>
              <h2 style={title}>{t("settings:contentDirectory.title")}</h2>
              {!currentPath ? (
                <>
                  <p style={subtitle}>{t("settings:contentDirectory.noDirectorySelected")}</p>
                  <ActionButton onPress={() => void handleSelectDirectory()} busy={isPicking} icon="folder-open" label={isPicking ? t("settings:contentDirectory.processing") : t("settings:contentDirectory.selectDirectory")} />
                </>
              ) : (
                <>
                  <div className="flex-row items-center" style={{ marginBottom: 20, padding: 12, background: `${colors.primary}10`, borderRadius: 8, border: `1px solid ${colors.primary}20` }}>
                    <MaterialIcon name="folder" size={24} color={colors.primary} />
                    <div className="flex-1" style={{ marginLeft: 12, flexShrink: 1 }}>
                      <p style={{ fontSize: 16, fontWeight: 500, color: colors.text, marginBottom: 4, overflowWrap: "anywhere" }}>{currentPath.name}</p>
                      <p title={currentPath.path} style={{ fontSize: 12, color: colors.textSecondary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{currentPath.path}</p>
                    </div>
                  </div>
                  {foundSections && (
                    <div style={{ marginTop: 12, gap: 6 }}>
                      <p style={{ fontSize: 12, color: colors.textSecondary }}>{t("settings:contentDirectory.sectionsHint")}</p>
                      {SECTION_LABELS.map(([section, labelKey]) => {
                        // No tab folders at all = an older setup where the whole folder is Explore.
                        const found = !!foundSections[section] || (section === "content" && Object.keys(foundSections).length === 0);
                        return (
                          <div key={section} className="flex-row items-center" style={{ gap: 8 }}>
                            <MaterialIcon name={found ? "check-circle" : "remove-circle-outline"} size={18} color={found ? colors.primary : colors.textSecondary} />
                            <span style={{ fontSize: 14, color: found ? colors.text : colors.textSecondary }}>{t(labelKey)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex-row justify-between" style={{ marginTop: 16 }}>
                    <ActionButton onPress={() => void handleSelectDirectory()} busy={isPicking} icon="folder-open" label={isPicking ? t("settings:contentDirectory.processing") : t("settings:contentDirectory.change")} style={{ flex: 1, marginRight: 8 }} />
                    <button type="button" onClick={() => navigate("/", { replace: true })} disabled={isPicking} className={btnClass}
                      style={{ ...btn(false), flex: 1, background: "transparent", border: `1px solid ${colors.primary}` }}>
                      <MaterialIcon name="check-circle" size={20} color={colors.primary} />
                      <span style={{ ...btnText, color: colors.primary }}>{t("common:done")}</span>
                    </button>
                  </div>
                </>
              )}
            </section>

            <section style={card}>
              <h2 style={title}>{t("settings:syncDevice.title")}</h2>
              <p style={subtitle}>{t("settings:syncDevice.description")}</p>
              <div className="flex-row items-center" style={{ marginBottom: 16, padding: 12, background: `${colors.primary}10`, borderRadius: 8, border: `1px solid ${colors.primary}20` }}>
                <MaterialIcon name="info-outline" size={20} color={colors.primary} />
                <p className="flex-1" style={{ marginLeft: 12, fontSize: 13, color: colors.textSecondary, lineHeight: "18px" }}>{t("settings:syncDevice.info")}</p>
              </div>
              <ActionButton onPress={() => void handleSync()} busy={isSyncing} icon="sync" label={isSyncing ? t("settings:syncDevice.syncing") : t("settings:syncDevice.syncNow")} />
            </section>

            <section style={card}>
              <h2 style={title}>{t("settings:exportLogs.title")}</h2>
              <p style={{ ...subtitle, marginBottom: 12 }}>{t("settings:exportLogs.description")}</p>
              <div className="flex flex-row flex-wrap" style={{ gap: 8, opacity: isExportingLogs ? 0.6 : 1 }}>
                <button type="button" onClick={() => void handleExportLogs()} disabled={isExportingLogs} className={btnClass}
                  style={{ ...btn(false), padding: "7px 14px", borderRadius: 18 }}>
                  <MaterialIcon name="share" size={16} color="white" />
                  <span style={{ ...btnText, fontSize: 14, marginLeft: 6 }}>{t("settings:exportLogs.button")}</span>
                </button>
                <button type="button" onClick={() => void handleDownloadLogs()} disabled={isExportingLogs} className={btnClass}
                  style={{ ...btn(false), padding: "7px 14px", borderRadius: 18, background: "transparent", border: `1px solid ${colors.primary}` }}>
                  <MaterialIcon name="file-download" size={16} color={colors.primary} />
                  <span style={{ ...btnText, fontSize: 14, marginLeft: 6, color: colors.primary }}>{t("settings:exportLogs.downloadButton")}</span>
                </button>
              </div>
            </section>

            <section style={card}>
              <h2 style={title}>{t("settings:appInfo.title")}</h2>
              <p style={subtitle}>{formatBuildLabel(buildInfo)}</p>
            </section>
          </>
        ) : activeTab === "profile" ? (
          <>
            <section style={card}>
              <h2 style={title}>{t("settings:institutionalDetails.title")}</h2>
              <p style={subtitle}>{t("settings:institutionalDetails.description")}</p>
              <div className="flex-row items-center" style={{ gap: 12, marginBottom: 16 }}>
                <div className="items-center justify-center" style={{ width: 64, height: 64, borderRadius: 8, background: `${colors.primary}10`, border: `1px solid ${colors.primary}20` }}>
                  {institutionLogo
                    ? <img src={institutionLogo} alt="" style={{ width: 64, height: 64, borderRadius: 8, objectFit: "contain" }} />
                    : <MaterialIcon name="school" size={28} color={colors.textSecondary} />}
                </div>
                <div className="flex-1 items-start">
                  <p style={{ fontSize: 13, color: colors.textSecondary }}>{t("settings:institutionalDetails.logo")}</p>
                  <button type="button" onClick={() => void handlePickLogo()} className="hover:underline" style={{ color: colors.primary, fontSize: 14, fontWeight: 600, padding: "4px 0" }}>
                    {t(institutionLogo ? "settings:institutionalDetails.changeLogo" : "settings:institutionalDetails.uploadLogo")}
                  </button>
                  {institutionLogo && (
                    <button type="button" onClick={() => void handleRemoveLogo()} className="hover:underline" style={{ color: colors.error, fontSize: 14, fontWeight: 600, padding: "4px 0" }}>
                      {t("settings:institutionalDetails.removeLogo")}
                    </button>
                  )}
                </div>
              </div>
              <InputField label={t("settings:institutionalDetails.institutionName")} value={institutionName} onChangeText={setInstitutionName}
                placeholder={t("settings:institutionalDetails.institutionNamePlaceholder")} leftIcon={<MaterialIcon name="school" size={20} color={colors.textSecondary} />} />
              <InputField label={t("settings:institutionalDetails.headOfInstitution")} value={headOfInstitution} onChangeText={setHeadOfInstitution}
                placeholder={t("settings:institutionalDetails.headOfInstitutionPlaceholder")} leftIcon={<MaterialIcon name="person" size={20} color={colors.textSecondary} />} />
              <InputField label={t("settings:institutionalDetails.contactNo")} value={contactNo} onChangeText={setContactNo} inputMode="tel"
                placeholder={t("settings:institutionalDetails.contactNoPlaceholder")} leftIcon={<MaterialIcon name="call" size={20} color={colors.textSecondary} />} />
              <InputField label={t("settings:institutionalDetails.address")} value={address} onChangeText={setAddress}
                placeholder={t("settings:institutionalDetails.addressPlaceholder")} leftIcon={<MaterialIcon name="place" size={20} color={colors.textSecondary} />} />
              <ActionButton onPress={() => void handleSaveProfile()} busy={isSavingProfile} icon="save" label={isSavingProfile ? t("settings:institutionalDetails.saving") : t("settings:institutionalDetails.saveChanges")} style={{ marginTop: 4 }} />
            </section>

            <section style={card}>
              <h2 style={title}>{t("settings:deviceInfo.title")}</h2>
              <p style={subtitle}>{t("settings:deviceInfo.description")}</p>
              {[[t("settings:deviceInfo.deviceId"), deviceId || "—"], [t("settings:deviceInfo.activationKey"), activation?.activationCode || "—"],
                ...(activation?.expiresAt ? [[t("settings:deviceInfo.expires"), formatDate(activation.expiresAt)]] : [])].map(([label, value], i, all) => (
                <div key={label} className="flex-row items-center justify-between" style={{ ...row, ...(i === all.length - 1 && activation?.expiresAt ? { borderBottom: 0 } : {}) }}>
                  <p style={{ fontSize: 13, color: colors.textSecondary }}>{label}</p>
                  <p style={{ fontSize: 13, fontWeight: 500, color: colors.text, marginLeft: 12, flexShrink: 1, textAlign: "right", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</p>
                </div>
              ))}
            </section>
          </>
        ) : (
          <section style={card}>
            <h2 style={title}>{t("settings:languageSection.title")}</h2>
            <p style={subtitle}>{t("settings:languageSection.description")}</p>
            <div role="radiogroup" aria-label={t("settings:languageSection.title")}>
              {availableLanguages.map((option) => {
                const active = option.code === language;
                return (
                  <button key={option.code} type="button" role="radio" aria-checked={active} onClick={() => setLanguage(option.code)}
                    className="flex w-full flex-row items-center justify-between hover:brightness-110"
                    style={{ padding: 16, borderRadius: 10, border: `1px solid ${active ? colors.primary : colors.border}`, background: active ? `${colors.primary}10` : undefined, marginBottom: 12 }}>
                    <span style={{ fontSize: 16, fontWeight: 500, color: colors.text }}>{option.label}</span>
                    {active && <MaterialIcon name="check-circle" size={22} color={colors.primary} />}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
