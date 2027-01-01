// Port of mobile app/(tabs)/Dashboard (index, DashboardHeader, InstitutionalDetails, PartnerCard).
import { androidGradient } from "@/components/ui/androidGradient";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApp } from "@/contexts/AppContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import { Link, useLocation, useOutletContext } from "react-router-dom";
import { FontAwesome, MaterialIcon } from "@/components/ui/Icon";
import { localViewerFile, useViewer } from "@/components/file-viewer/useViewer";
import { useIsConnected } from "@/hooks/useIsConnected";
import type { TabsContext } from "@/navigation/TabsLayout";
import { fetchProgressDashboard } from "@/services/progressTracker";
import { useCurrentUserId } from "@/utils/currentUser";
import { fileDisplayName } from "@/utils/fileDisplayName";
import * as SecureStore from "@/platform/secureStore";
import { type ContinueLearningItem, getUserByUsername, PartnerDetails, UserData } from "@/utils/database";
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
      <div tabIndex={0} className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.md, paddingBottom: spacing.xl }}>
        <div className="flex-1" style={{ zIndex: 1 }}>
          {/* DashboardHeader */}
          <section className="overflow-hidden" style={{ marginBottom: spacing.lg, borderRadius: 20, marginLeft: spacing.xs, marginRight: spacing.xs, background: colors.surface, boxShadow: theme.shadows.md }}>
            {androidGradient(`${colors.primary}, ${colors.primary}CC, ${colors.primary}99`, 0.9)}
            <div style={{ padding: spacing.sm }}>
              <h1 style={{ ...typography.heading1, fontSize: 24, marginBottom: spacing.xs, color: colors.text }}>{t("header.welcomeBack", { username })}</h1>
              <p style={{ ...typography.body, fontSize: 16, color: colors.text, opacity: 0.8 }}>{t("header.subtitle")}</p>
            </div>
          </section>

          <ContinueLearning theme={theme} />
          <Shortcuts theme={theme} />
          <InstitutionalDetails theme={theme} />
          {partnerDetails && <PartnerCard theme={theme} partnerDetails={partnerDetails} />}
        </div>
      </div>
    </div>
  );
}

const TYPE_ICONS: Record<string, string> = { video: "play-circle-outline", pdf: "menu-book", quiz: "quiz", image: "image" };

function Row({ theme, title, minWidth, children }: { theme: Theme; title: string; minWidth: number; children: React.ReactNode }) {
  const { colors, spacing } = theme;
  return (
    <section style={{ marginBottom: spacing.lg, marginLeft: spacing.xs, marginRight: spacing.xs }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, color: colors.text, marginBottom: spacing.sm }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))`, gap: spacing.md }}>{children}</div>
    </section>
  );
}

/** The latest unfinished items that can be opened right now; each continues where it was left. */
function ContinueLearning({ theme }: { theme: Theme }) {
  const { t } = useTranslation("progress");
  const { isOnline } = useApp();
  const isConnected = useIsConnected();
  const userId = useCurrentUserId();
  const { key: visit } = useLocation(); // also changes when the viewer closes, so the bars move
  const [items, setItems] = useState<ContinueLearningItem[]>([]);
  const { open, viewer } = useViewer(localViewerFile); // Progress rows hold full paths and stream URLs already.
  const { colors, spacing } = theme;

  useEffect(() => {
    if (!userId) { setItems([]); return; }
    let cancelled = false;
    fetchProgressDashboard(userId).then((d) => { if (!cancelled) setItems(d.continueLearning); })
      .catch((e) => console.error("Failed to load continue learning:", e));
    return () => { cancelled = true; };
  }, [userId, visit]);

  const shown = items.filter((i) => !i.isCompleted && (/^https?:/i.test(i.contentUri) ? isOnline && isConnected : true)).slice(0, 4);
  return (
    <>
      {shown.length > 0 && (
        <Row theme={theme} title={t("continueLearning.title")} minWidth={240}>
          {shown.map((item) => {
            const percent = Math.round(item.progressPercent);
            return (
              <button key={item.contentUri} type="button" className="flex flex-col text-left hover:brightness-125 active:opacity-80"
                onClick={() => open({ uri: item.contentUri, name: item.contentName, steps: item.steps }, undefined, item.startStep ?? item.lastPosition)}
                style={{ padding: spacing.md, borderRadius: 12, background: colors.surface, border: `1px solid ${colors.border}`, minWidth: 0 }}>
                <span className="flex w-full flex-row items-center" style={{ gap: 12 }}>
                  <MaterialIcon name={TYPE_ICONS[item.contentType] ?? "insert-drive-file"} size={28} color={colors.primary} />
                  <span className="min-w-0 flex-1 truncate" style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{fileDisplayName(item.contentName)}</span>
                </span>
                <span aria-hidden="true" className="block w-full overflow-hidden" style={{ height: 6, borderRadius: 3, marginTop: 12, background: colors.border }}>
                  <span className="block" style={{ height: "100%", width: `${Math.max(2, percent)}%`, background: colors.primary }} />
                </span>
                <span style={{ fontSize: 12, marginTop: 6, color: colors.textSecondary }}>{t(`contentTypeLabels.${item.contentType}`)} · {t("continueLearning.percentComplete", { percent })}</span>
              </button>
            );
          })}
        </Row>
      )}
      {viewer}
    </>
  );
}

function Shortcuts({ theme }: { theme: Theme }) {
  const { t } = useTranslation("dashboard");
  const { shortcuts } = useOutletContext<TabsContext>();
  const { colors, spacing } = theme;
  if (!shortcuts.length) return null;
  return (
    <Row theme={theme} title={t("quickAccess.title")} minWidth={150}>
      {shortcuts.map(({ to, label, icon }) => (
        <Link key={label} to={to} className="flex flex-row items-center hover:brightness-125 active:opacity-80"
          style={{ gap: 12, padding: spacing.md, borderRadius: 12, background: colors.surface, border: `1px solid ${colors.border}` }}>
          <FontAwesome name={icon} size={24} color={colors.primary} />
          <span style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{label}</span>
        </Link>
      ))}
    </Row>
  );
}

function DetailsShell({ theme, icon, title, children }: { theme: Theme; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  const { colors, typography, spacing } = theme;
  return (
    <section className="overflow-hidden" style={{
      marginBottom: spacing.lg, marginLeft: spacing.xs, marginRight: spacing.xs, borderRadius: 20, background: colors.surface,
      boxShadow: "0 4px 5px rgba(0,0,0,0.14), 0 1px 10px rgba(0,0,0,0.12), 0 2px 4px -1px rgba(0,0,0,0.2)",
    }}>
      {androidGradient(`${colors.primary}15, ${colors.primary}08, ${colors.surface}`)}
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
        <p style={{ ...typography.caption, fontSize: 12, color: colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: spacing.xs / 2 }}>{label}</p>
        <p style={{
          ...typography.body, fontSize: 15, color: colors.text, lineHeight: "20px", position: "relative", top: -1,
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
