// Port of mobile app/(tabs)/Dashboard (index, DashboardHeader, InstitutionalDetails, PartnerCard).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "@/contexts/AppContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import { MaterialIcon } from "@/components/ui/Icon";
import * as SecureStore from "@/platform/secureStore";
import { getUserByUsername, PartnerDetails, UserData } from "@/utils/database";
import type { Theme } from "@/constants/theme";

const IS_SMALL_SCREEN = () => window.innerWidth < 600;

export default function Dashboard() {
  const { partnerDetails } = useApp();
  const theme = useAppTheme();
  const { t } = useTranslation("dashboard");
  const [user, setUser] = useState<UserData | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const username = await SecureStore.getItemAsync("username");
        if (username) {
          const userData = await getUserByUsername(username);
          if (userData) setUser(userData);
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      }
    })();
  }, []);

  const username = user?.name || user?.username || t("defaultUsername");
  const { colors, typography, spacing } = theme;

  return (
    <div className="h-full overflow-hidden" style={{ background: colors.background }}>
      <AmbientBackdrop />
      <div tabIndex={0} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: spacing.md, paddingBottom: spacing.xl }}>
        <div className="flex-1" style={{ zIndex: 1 }}>
          {/* DashboardHeader */}
          <section className="overflow-hidden" style={{ marginBottom: spacing.lg, borderRadius: 20, marginLeft: spacing.xs, marginRight: spacing.xs, background: colors.surface, boxShadow: theme.shadows.md }}>
            <div className="absolute inset-0" style={{ opacity: 0.9, background: `linear-gradient(to bottom right, ${colors.primary}, ${colors.primary}CC, ${colors.primary}99)` }} />
            <div style={{ padding: spacing.sm }}>
              <h1 style={{ ...typography.heading1, fontSize: 24, marginBottom: spacing.xs, color: colors.text }}>{t("header.welcomeBack", { username })}</h1>
              <p style={{ ...typography.body, fontSize: 16, color: colors.text, opacity: 0.8 }}>{t("header.subtitle")}</p>
            </div>
          </section>

          <InstitutionalDetails theme={theme} />
          {partnerDetails && <PartnerCard theme={theme} partnerDetails={partnerDetails} />}
        </div>
      </div>
    </div>
  );
}

function DetailsShell({ theme, icon, title, children }: { theme: Theme; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  const { colors, typography, spacing } = theme;
  return (
    <section className="overflow-hidden" style={{
      marginBottom: spacing.lg, marginLeft: spacing.xs, marginRight: spacing.xs, borderRadius: 20, background: colors.surface,
      boxShadow: "0 4px 5px rgba(0,0,0,0.14), 0 1px 10px rgba(0,0,0,0.12), 0 2px 4px -1px rgba(0,0,0,0.2)",
    }}>
      <div className="absolute inset-0" style={{ background: `linear-gradient(to bottom right, ${colors.primary}15, ${colors.primary}08, ${colors.surface})` }} />
      <div className="flex flex-row items-center justify-center" style={{ padding: spacing.lg, paddingBottom: spacing.md }}>
        {icon}
        <h2 style={{ ...typography.heading2, fontSize: 22, color: colors.text, fontWeight: 700, letterSpacing: 0.5 }}>{title}</h2>
      </div>
      <div style={{ padding: spacing.md, paddingTop: 0 }}>{children}</div>
    </section>
  );
}

function HeaderIcon({ theme, children, radius = 24 }: { theme: Theme; children: React.ReactNode; radius?: number }) {
  return (
    <div className="items-center justify-center overflow-hidden" style={{ width: 48, height: 48, borderRadius: radius, background: `${theme.colors.primary}20`, marginRight: theme.spacing.md }}>
      {children}
    </div>
  );
}

function DetailCard({ theme, icon, label, value, lines = 1, valueStyle }: {
  theme: Theme; icon: string; label: string; value: string; lines?: number; valueStyle?: React.CSSProperties;
}) {
  const { colors, typography, spacing } = theme;
  return (
    <div className="flex-row items-start" style={{
      background: colors.background, borderRadius: 12, padding: spacing.md, border: `1px solid ${colors.border}40`, boxShadow: theme.shadows.sm,
    }}>
      <div className="items-center justify-center" style={{ width: 36, height: 36, borderRadius: 18, background: `${colors.primary}15`, marginRight: spacing.md }}>
        <MaterialIcon name={icon} size={20} color={colors.primary} />
      </div>
      <div className="flex-1">
        <p style={{ ...typography.caption, fontSize: 12, color: colors.textSecondary, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: spacing.xs / 2 }}>{label}</p>
        <p style={{
          ...typography.body, fontSize: 15, color: colors.text, fontWeight: 600, lineHeight: "20px",
          display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere", ...valueStyle,
        }}>{value}</p>
      </div>
    </div>
  );
}

function InstitutionalDetails({ theme }: { theme: Theme }) {
  const { t } = useTranslation("dashboard");
  const { deviceInfo, deviceId } = useApp();
  if (!deviceInfo) return null;

  const expiry = (() => {
    if (!deviceInfo.expiresAt) return null;
    const diffDays = Math.ceil((new Date(deviceInfo.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (Number.isNaN(diffDays)) return null;
    if (diffDays < 0) return { message: t("institutionalDetails.expired"), isExpired: true };
    if (diffDays === 0) return { message: t("institutionalDetails.expiresToday"), isExpired: false };
    if (diffDays === 1) return { message: t("institutionalDetails.expiresInOneDay"), isExpired: false };
    return { message: t("institutionalDetails.expiresInDays", { count: diffDays }), isExpired: false };
  })();
  const institutionName = deviceInfo.institutionName || deviceInfo.institution_name || "";
  const headOfInstitution = deviceInfo.headOfInstitution || deviceInfo.head_of_institution || "";
  const activationKey = deviceInfo.activationCode || deviceInfo.activation_code || "";
  const { colors, spacing } = theme;

  return (
    <DetailsShell theme={theme} title={t("institutionalDetails.title")}
      icon={<HeaderIcon theme={theme}><MaterialIcon name="business" size={28} color={colors.primary} /></HeaderIcon>}>
      <div className={IS_SMALL_SCREEN() ? "flex-col" : "flex-row"} style={{ gap: spacing.md }}>
        <div className="flex-1" style={{ gap: spacing.sm, flexShrink: 1 }}>
          {!!institutionName && <DetailCard theme={theme} icon="school" label={t("institutionalDetails.institutionName")} value={institutionName} lines={2} />}
          {!!headOfInstitution && <DetailCard theme={theme} icon="person" label={t("institutionalDetails.headOfInstitution")} value={headOfInstitution} lines={2} />}
        </div>
        <div className="flex-1" style={{ gap: spacing.sm, flexShrink: 1 }}>
          {!!deviceId && <DetailCard theme={theme} icon="devices" label={t("institutionalDetails.deviceId")} value={deviceId} />}
          {!!activationKey && <DetailCard theme={theme} icon="vpn-key" label={t("institutionalDetails.activationKey")} value={activationKey} />}
          {expiry && <DetailCard theme={theme} icon="schedule" label={t("institutionalDetails.expiration")} value={expiry.message} lines={99}
            valueStyle={expiry.isExpired ? { color: colors.error, fontWeight: 700 } : undefined} />}
        </div>
      </div>
    </DetailsShell>
  );
}

function PartnerCard({ theme, partnerDetails }: { theme: Theme; partnerDetails: PartnerDetails }) {
  const { t } = useTranslation("dashboard");
  const { colors, spacing } = theme;
  return (
    <DetailsShell theme={theme} title={t("partnerCard.title")}
      icon={<HeaderIcon theme={theme} radius={12}>
        {partnerDetails.logoUrl
          ? <img src={partnerDetails.logoUrl} alt="" style={{ width: 48, height: 48, borderRadius: 12, objectFit: "cover" }} />
          : <MaterialIcon name="handshake" size={28} color={colors.primary} />}
      </HeaderIcon>}>
      <div className="flex-1" style={{ gap: spacing.sm }}>
        <DetailCard theme={theme} icon="business-center" label={t("partnerCard.partnerName")} value={partnerDetails.partnerName} lines={2} />
        {!!partnerDetails.phoneNo && <DetailCard theme={theme} icon="call" label={t("partnerCard.contact")} value={partnerDetails.phoneNo} />}
      </div>
    </DetailsShell>
  );
}
