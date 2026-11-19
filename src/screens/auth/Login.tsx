// Port of mobile app/(auth)/login.tsx.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import DecorativeBackground from "@/components/ui/DecorativeBackground";
import DeviceInfoButton from "@/components/auth/DeviceInfoButton";
import InputField from "@/components/ui/InputField";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { MaterialIcon } from "@/components/ui/Icon";
import { useTheme } from "@/contexts/ThemeContext";
import { useApp } from "@/contexts/AppContext";
import { Switch } from "@/navigation/TabsLayout";
import { Alert } from "@/platform/alert";
import * as SecureStore from "@/platform/secureStore";
import { deviceService } from "@/services/api";
import { getActivationData, getUserByUsername, saveUser } from "@/utils/database";
import { logger } from "@/utils/logger";

// Holds {username, password} only while "Remember me" is on. Desktop's store is the app-private
// webview storage (mobile: Android keystore); the users table already keeps the same password.
const REMEMBERED_CREDENTIALS_KEY = "remembered_credentials";

// The admin panel can change a key's username/password, but the device only stores the
// copy it got at activation. On a failed local check, pull the current one (needs internet).
async function refreshCredentialsFromServer(): Promise<boolean> {
  const activation = await getActivationData();
  if (!activation?.activationCode || !activation.deviceId) return false;
  const response = await deviceService.checkStatus(activation.deviceId, activation.activationCode);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const device = (response.data as { data?: { device?: any } } | undefined)?.data?.device;
  if (!device?.username || !device?.password) return false;
  return saveUser({ name: device.head_of_institution || "Admin User", username: device.username, password: device.password, role: "Admin" });
}

export default function Login() {
  const navigate = useNavigate();
  const { t } = useTranslation("auth");
  const { theme, toggleTheme, isDark } = useTheme();
  const { colors, typography, shadows } = theme;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [isSharing, setIsSharing] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const { setIsLoggedIn, partnerDetails } = useApp();
  const [rememberMe, setRememberMe] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(REMEMBERED_CREDENTIALS_KEY);
        if (saved) {
          const creds = JSON.parse(saved);
          setUsername(creds.username);
          setPassword(creds.password);
          return;
        }
        const lastUsername = await SecureStore.getItemAsync("username");
        if (lastUsername) setUsername(lastUsername);
      } catch (err) {
        logger.warn("Failed to load remembered credentials", { message: String(err) });
      }
    })();
  }, []);

  const handleForgotPassword = () => {
    const contact = partnerDetails?.phoneNo ? t("login.forgotPasswordContact", { name: partnerDetails.partnerName, phone: partnerDetails.phoneNo }) : "";
    Alert.alert(t("login.forgotPasswordTitle"), [t("login.forgotPasswordMessage"), contact].filter(Boolean).join("\n\n"));
  };

  const handleShareLogs = async () => {
    try {
      setIsSharing(true);
      await logger.shareLogs();
    } catch (err) {
      setError(t("login.shareLogsFailed"));
      logger.error("Log sharing failed", { message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadLogs = async () => {
    try {
      setIsSharing(true);
      if (await logger.downloadLogs()) {
        Alert.alert(t("login.logsDownloaded"));
      }
    } catch (err) {
      setError(t("login.downloadLogsFailed"));
      logger.error("Log download failed", { message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSharing(false);
    }
  };

  const handleLogin = async () => {
    if (!username || !password) {
      setError(t("login.errors.missingFields"));
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      let user = await getUserByUsername(username);
      if ((!user || user.password !== password) && (await refreshCredentialsFromServer().catch(() => false))) {
        user = await getUserByUsername(username);
      }
      if (!user || user.password !== password) {
        logger.warn("Login failed: invalid credentials", { username });
        setError(t("login.errors.invalidCredentials"));
        return;
      }
      await SecureStore.setItemAsync("username", username);
      if (rememberMe) await SecureStore.setItemAsync(REMEMBERED_CREDENTIALS_KEY, JSON.stringify({ username, password }));
      else await SecureStore.deleteItemAsync(REMEMBERED_CREDENTIALS_KEY);
      await setIsLoggedIn(true);
      logger.info("Login succeeded", { username });
      navigate("/Dashboard", { replace: true });
    } catch (err) {
      logger.error("Login error", { message: err instanceof Error ? err.message : String(err) });
      setError(t("login.errors.generic"));
    } finally {
      setIsLoading(false);
    }
  };

  const corner = { position: "absolute" as const, top: 50, zIndex: 100, padding: 10, borderRadius: 20, background: isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)" };

  return (
    <DecorativeBackground>
      <main id="main-content" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto outline-none [justify-content:safe_center]" style={{ padding: 24 }}>
        <button type="button" onClick={toggleTheme} aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"} style={{ ...corner, right: 20 }} className="flex flex-row">
          <MaterialIcon name={isDark ? "light-mode" : "dark-mode"} size={24} color={colors.text} />
        </button>
        <DeviceInfoButton style={{ top: 50, right: "auto", left: 20 }} />
        <form className="flex w-full flex-col self-center" noValidate onSubmit={(e) => { e.preventDefault(); void handleLogin(); }}
          style={{ maxWidth: 800, background: colors.surface, borderRadius: 12, padding: 24, boxShadow: shadows.md }}>
          <div className="flex flex-col items-center" style={{ marginBottom: 24 }}>
            <h1 style={{ ...typography.heading2, color: colors.text, marginBottom: 8, textAlign: "center" }}>{t("login.welcomeBack")}</h1>
            <p style={{ ...typography.body, color: colors.textSecondary, textAlign: "center", marginBottom: 24 }}>{t("login.subtitle")}</p>
          </div>
          <div className="flex flex-col" style={{ width: "100%", marginBottom: 16 }}>
            <InputField label={t("login.username")} placeholder={t("login.usernamePlaceholder")} value={username} onChangeText={setUsername}
              containerStyle={{ marginBottom: 16 }} autoComplete="username" enterKeyHint="next"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); passwordInputRef.current?.focus(); } }} />
            <InputField ref={passwordInputRef} label={t("login.password")} placeholder={t("login.passwordPlaceholder")} value={password} onChangeText={setPassword}
              secureTextEntry autoComplete="current-password" enterKeyHint="done" containerStyle={{ marginBottom: 16 }} error={error} />
            <div className="flex flex-row items-center justify-between">
              <label className="flex cursor-pointer flex-row items-center" style={{ gap: 8 }}>
                <Switch value={rememberMe} onValueChange={setRememberMe} trackOn={colors.primary} trackOff={colors.border} thumb="#ffffff" />
                <span style={{ ...typography.body, color: colors.text }}>{t("login.rememberMe")}</span>
              </label>
              <button type="button" onClick={handleForgotPassword} className="hover:underline" style={{ ...typography.body, color: colors.primary, padding: 8 }}>
                {t("login.forgotPassword")}
              </button>
            </div>
            <Button type="submit" title={isLoading ? t("login.signingIn") : t("login.signIn")} loading={isLoading} disabled={isLoading} variant="primary" style={{ marginTop: 24, width: "100%" }} />
            <div className="flex flex-row items-center justify-center">
              <span style={{ color: colors.textSecondary, fontSize: 12, marginRight: 4 }}>{t("login.debugLogs")}</span>
              {isSharing ? (
                <span style={{ padding: 6 }}><ActivityIndicator color={colors.primary} /></span>
              ) : (
                <>
                  <button type="button" onClick={handleShareLogs} style={{ padding: 6 }} aria-label={t("login.shareDebugLogs")}>
                    <MaterialIcon name="share" size={18} color={colors.textSecondary} />
                  </button>
                  <button type="button" onClick={handleDownloadLogs} style={{ padding: 6 }} aria-label={t("login.downloadDebugLogs")}>
                    <MaterialIcon name="file-download" size={18} color={colors.textSecondary} />
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      </main>
    </DecorativeBackground>
  );
}
