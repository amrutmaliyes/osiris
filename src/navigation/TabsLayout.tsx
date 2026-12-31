// Port of mobile app/_layout.tsx (drawer header) + app/(tabs)/_layout.tsx (bottom tabs)
// + components/layout/CustomDrawerContent.tsx.
import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useApp } from "@/contexts/AppContext";
import { useTheme } from "@/contexts/ThemeContext";
import { FontAwesome, MaterialIcon } from "@/components/ui/Icon";
import * as SecureStore from "@/platform/secureStore";
import { getUserByUsername, UserData } from "@/utils/database";
import { getBuildInfo } from "@/utils/buildInfo";
import { refreshTickets, useTicketUpdates } from "@/utils/ticketUpdates";
import { TicketUpdateDot } from "@/components/support/TicketUpdateDot";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { PersonBar } from "@/components/people/PersonBar";
import { setCurrentPerson } from "@/utils/currentUser";
import headerLogo from "@/assets/images/splash-icon.png";

export type TabsContext = { openDrawer: () => void; /** The content tabs, linking to where each was left. */ shortcuts: { to: string; label: string; icon: string }[] };

type Tab = { path: string; label: string; icon: string; feature?: string };

export default function TabsLayout() {
  const { t } = useTranslation("content");
  const { theme } = useTheme();
  const { colors, typography } = theme;
  const { partnerDetails, enabledFeatures, isOnline, toggleOnlineStatus, deviceInfo, institutionLogo } = useApp();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Where each tab was left (its folder is in the query), so coming back to it resumes there.
  const { pathname, search } = useLocation();
  const lastSearch = useRef<Record<string, string>>({});
  lastSearch.current[pathname] = search;
  const linkTo = (path: string) => path + (lastSearch.current[path] ?? "");

  // null = never synced → show everything, so a fresh install isn't missing tabs.
  const isFeatureOn = useCallback((key?: string) => !key || enabledFeatures === null || enabledFeatures.includes(key), [enabledFeatures]);

  const tabs: Tab[] = [
    { path: "/Home", label: t("tabs.home"), icon: "home" },
    { path: "/Dashboard", label: t("tabs.dashboard"), icon: "pie-chart" },
    { path: "/explore", label: t("tabs.explore"), icon: "book", feature: "explore" },
    { path: "/Skills", label: t("tabs.coreSkills"), icon: "graduation-cap", feature: "skills" },
    { path: "/Assessments", label: t("tabs.assessments"), icon: "clipboard", feature: "assessments" },
    { path: "/progress", label: t("tabs.progress"), icon: "bar-chart" },
    { path: "/TableOfContents", label: t("tabs.overview"), icon: "list-alt", feature: "overview" },
    { path: "/DigitalLibrary", label: t("tabs.digitalLibrary"), icon: "archive", feature: "digitalLibrary" },
  ].filter((tab) => isFeatureOn(tab.feature));
  const shortcuts = tabs.filter((tab) => tab.feature).map((tab) => ({ to: linkTo(tab.path), label: tab.label, icon: tab.icon }));

  const handleToggleOnline = (value: boolean) => {
    toggleOnlineStatus(value);
    navigate(value ? "/explore" : "/Dashboard");
  };

  const institutionName = deviceInfo?.institutionName || deviceInfo?.institution_name || "PowerBrave E-Learning";

  return (
    <div className="flex h-(--app-h) flex-col overflow-hidden" style={{ background: colors.background }}>
      <header className="relative flex flex-row shrink-0 items-center justify-between" style={{ height: 60, background: colors.background }}>
        <div className="flex flex-row items-center">
          <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Show navigation menu" aria-expanded={drawerOpen}
            className="relative flex flex-row items-center justify-center hover:bg-white/10" style={{ width: 50, height: 40, borderRadius: 10 }}>
            {/* @react-navigation HeaderButton: paddingHorizontal 8 + icon marginHorizontal 5 around a 24 dp icon. */}
            <MaterialIcon name="menu" size={24} color={colors.text} />
            <TicketUpdateDot />
          </button>
          <img src={headerLogo} alt="PowerBrave E-Learning" // splash-icon.png is a ~4:1 wordmark, so width is what sets its visible size.
            style={{ height: 40, width: 150, marginLeft: 8, objectFit: "contain" }} />
        </div>
        <div className="pointer-events-none absolute left-1/2 flex max-w-[50%] -translate-x-1/2 flex-row items-center">
          {institutionLogo && <img src={institutionLogo} alt="" style={{ width: 32, height: 32, borderRadius: 6, marginRight: 8, objectFit: "contain" }} />}
          <p className="truncate text-center" style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{institutionName}</p>
        </div>
        <label className="flex flex-row cursor-pointer items-center" style={{ marginRight: 16, gap: 4 }}>
          <span style={{ ...typography.caption, color: isOnline ? colors.success : colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.5 }}>
            {isOnline ? t("common:online") : t("common:offline")}
          </span>
          <Switch value={isOnline} onValueChange={handleToggleOnline}
            trackOn={colors.primary} trackOff={colors.textSecondary} thumb="#ffffff" />
        </label>
      </header>

      <PersonBar />
      <main id="main-content" tabIndex={-1} className="relative min-h-0 flex-1 overflow-auto outline-none">
        <Outlet context={{ openDrawer: () => setDrawerOpen(true), shortcuts } satisfies TabsContext} />
      </main>

      <nav aria-label="Main navigation" className="relative flex flex-row shrink-0 items-stretch"
        style={{ height: 70, paddingTop: 10, paddingBottom: 10, background: colors.surface, borderTop: "1px solid rgba(216,216,216,0.78)", boxShadow: "0 -2px 5px rgba(0,0,0,0.12)" }}>
        {partnerDetails?.logoUrl && (
          <button type="button" onClick={() => navigate("/support")} aria-label={partnerDetails.partnerName || t("tabs.partner")}
            className="flex flex-row flex-1 items-center justify-center">
            <img src={partnerDetails.logoUrl} alt="" style={{ width: 46, height: 46, borderRadius: 9, objectFit: "cover" }} />
          </button>
        )}
        {tabs.map((tab) => (
          // The open tab links to its own root. @react-navigation bottom-tabs "below-icon" item: padding 5, top-anchored; 28 dp icon wrapper (+ marginTop 4), label under it.
          <NavLink key={tab.path} to={tab.path === pathname ? tab.path : linkTo(tab.path)} className="flex min-w-0 flex-1 flex-col items-center justify-start" style={{ padding: 5 }}>
            {({ isActive }) => {
              const color = isActive ? colors.primary : colors.text;
              return (
                <>
                  <span className="flex shrink-0 flex-row items-center justify-center" style={{ height: 28, marginTop: 3, marginBottom: 1 }}>
                    <FontAwesome name={tab.icon} size={24} color={color} />
                  </span>
                  <span className="max-w-full shrink-0 truncate" style={{ fontSize: 12, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5, color }}>
                    {tab.label}
                  </span>
                </>
              );
            }}
          </NavLink>
        ))}
      </nav>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}

export function Switch({ value, onValueChange, trackOn, trackOff, thumb }: {
  value: boolean; onValueChange: (v: boolean) => void; trackOn: string; trackOff: string; thumb: string;
}) {
  // RN Android Switch (SwitchCompat), measured from login.png: 45 dp box, 28×14 track,
  // 20 dp thumb overhanging the track ends by 3.
  return (
    <span className="relative inline-block shrink-0" style={{ width: 45, height: 24 }}>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onValueChange(e.target.checked)}
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0" />
      <span className="absolute rounded-full transition-colors" style={{ left: 11, width: 28, top: 5, height: 14, background: value ? trackOn : trackOff }} />
      <span className="absolute rounded-full transition-all peer-focus-visible:outline peer-focus-visible:outline-2"
        style={{ top: 2, width: 20, height: 20, left: value ? 22 : 8, background: thumb, boxShadow: "0 1px 3px rgba(0,0,0,0.4)" }} />
    </span>
  );
}

function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { colors, typography } = theme;
  const { deviceInfo, isLoggedIn, setIsLoggedIn } = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [user, setUser] = useState<UserData | null>(null);
  const [storedUsername, setStoredUsername] = useState("");
  const { updatedIds } = useTicketUpdates();

  // Opening the menu is a natural moment to check for ticket replies.
  useEffect(() => {
    if (open) refreshTickets();
  }, [open]);

  useEffect(() => {
    (async () => {
      try {
        const username = await SecureStore.getItemAsync("username");
        if (username) {
          setStoredUsername(username);
          const userData = await getUserByUsername(username);
          if (userData) setUser(userData);
        } else {
          setStoredUsername("");
          setUser(null);
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      }
    })();
  }, [isLoggedIn]);

  // Closed: inert (out of the Tab order and the accessibility tree). Open: focus trapped, Escape closes.
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (panel.current) panel.current.inert = !open; }, [open]);
  useDialogFocus(panel, open, onClose);

  // badge: count shown as a pill after the label (e.g. ticket updates); hidden when 0.
  const menuItems: { label: string; icon: string; route: string; isLogout?: boolean; badge?: number }[] = [
    { label: t("content:tabs.home"), icon: "🏠", route: "/Dashboard" },
    { label: t("content:tabs.settings"), icon: "⚙️", route: "/Settings" },
    { label: t("content:tabs.support"), icon: "💬", route: "/support", badge: updatedIds.length },
    { label: t("content:tabs.privacyPolicy"), icon: "🔒", route: "/Privacy" },
    { label: t("content:tabs.termsOfService"), icon: "📝", route: "/Terms" },
    { label: t("common:logout"), icon: "🚪", route: "/login", isLogout: true },
  ];

  const go = async (item: (typeof menuItems)[number]) => {
    onClose();
    if (item.isLogout) {
      // Clearing the flag is the logout (same as mobile).
      void setCurrentPerson(null);
      await setIsLoggedIn(false);
      navigate("/login", { replace: true });
    } else {
      navigate(item.route);
    }
  };

  return (
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Navigation menu" className={`fixed inset-0 z-[500] ${open ? "" : "pointer-events-none"}`}>
      <div className="absolute inset-0 transition-opacity" style={{ background: "rgba(0,0,0,0.5)", opacity: open ? 1 : 0 }} onClick={onClose} />
      <aside aria-label="Navigation menu" className="absolute inset-y-0 left-0 flex flex-col transition-transform duration-200"
        style={{ width: 360, background: colors.background, transform: open ? "none" : "translateX(-100%)" }}>
        <div className="flex flex-col" style={{ padding: 24, borderBottom: `1px solid ${colors.border}`, marginBottom: 16 }}>
          {deviceInfo?.institutionName && (
            <p style={{ ...typography.heading2, color: colors.text, marginBottom: 16, textAlign: "center", fontWeight: "bold" }}>{deviceInfo.institutionName}</p>
          )}
          <div className="flex flex-row items-center justify-center" style={{ width: 80, height: 80, borderRadius: 40, background: colors.primary, marginBottom: 16 }}>
            <span style={{ ...typography.heading2, color: colors.background }}>👤</span>
          </div>
          <p style={{ ...typography.heading3, color: colors.text, marginBottom: 4 }}>{user?.username || storedUsername || "User"}</p>
          {user?.name && <p style={{ ...typography.caption, color: colors.textSecondary }}>{user.name}</p>}
        </div>
        <nav className="flex-1 overflow-auto">
          {menuItems.map((item) => {
            const active = !item.isLogout && pathname.startsWith(item.route);
            return (
              <button key={item.route} type="button" onClick={() => void go(item)} aria-current={active ? "page" : undefined}
                className="flex flex-row w-full items-center text-left hover:bg-white/5"
                style={{ padding: "16px 24px", margin: "4px 0", ...(active ? { background: `${colors.primaryLight}20`, borderLeft: `4px solid ${colors.primary}`, paddingLeft: 20 } : {}) }}>
                <span aria-hidden="true" style={{ width: 24, marginRight: 16 }}>{item.icon}</span>
                <span style={active ? { ...typography.bodyBold, color: colors.primary } : { ...typography.body, color: colors.textSecondary }}>{item.label}</span>
                {item.badge ? (
                  <span role="img" className="flex flex-row items-center justify-center" aria-label={t("support:myTickets.updatesA11y", { count: item.badge })}
                    style={{ marginLeft: "auto", minWidth: 22, height: 22, borderRadius: 11, paddingLeft: 6, paddingRight: 6, background: colors.error }}>
                    <span aria-hidden="true" style={{ ...typography.caption, color: "#fff", fontWeight: 700 }}>{item.badge}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div style={{ padding: 24, borderTop: `1px solid ${colors.border}` }}>
          <p style={{ ...typography.caption, color: colors.textSecondary, opacity: 0.6, textAlign: "center" }}>v{getBuildInfo().version}</p>
        </div>
      </aside>
    </div>
  );
}
