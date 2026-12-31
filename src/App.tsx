// Port of mobile app/_layout.tsx: splash, auth guard, auth stack vs tabbed shell.
import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import "./input.css";
import "@/i18n";
import { AppProvider, useApp } from "@/contexts/AppContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider, useTheme } from "@/contexts/ThemeContext";
import { AlertHost } from "@/platform/alert";
import TouchKeyboard from "@/components/ui/TouchKeyboard";
import { AppVersionBadge, SplashScreen, TransitionLoader } from "@/components/common/AppChrome";
import { isAppActivated, openDatabase } from "@/utils/database";
import { logger } from "@/utils/logger";
import TabsLayout from "@/navigation/TabsLayout";
import ActivationChoice from "@/screens/auth/ActivationChoice";
import NewActivation from "@/screens/auth/NewActivation";
import EnterActivation from "@/screens/auth/EnterActivation";
import Login from "@/screens/auth/Login";
import { tabRoutes } from "@/screens/routes";

const AUTH_ROUTES = ["/activation-choice", "/new-activation", "/enter-activation", "/login"];

function AppContent() {
  const { theme } = useTheme();
  const { isLoggedIn, isLoading } = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [appIsReady, setAppIsReady] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);

  useEffect(() => {
    openDatabase()
      .catch((e) => console.error("Failed to initialize app:", e))
      .finally(() => setAppIsReady(true));
  }, []);

  const checkAuthStatus = useCallback(async () => {
    if (AUTH_ROUTES.includes(pathname)) return;
    setIsTransitioning(true);
    try {
      const activated = await isAppActivated();
      if (!activated) {
        logger.info("Auth guard: not activated, redirecting", { currentRoute: pathname, target: "/activation-choice" });
        navigate("/activation-choice", { replace: true });
      } else if (isLoggedIn) {
        if (pathname === "/") navigate("/Dashboard", { replace: true });
      } else {
        logger.info("Auth guard: activated but not logged in, redirecting", { currentRoute: pathname, target: "/login" });
        navigate("/login", { replace: true });
      }
    } catch (error) {
      logger.error("Auth guard: error checking auth status", { message: error instanceof Error ? error.message : String(error) });
      navigate("/login", { replace: true });
    } finally {
      setIsTransitioning(false);
    }
  }, [pathname, isLoggedIn, navigate]);

  useEffect(() => {
    if (splashDone && appIsReady && !isLoading) void checkAuthStatus();
  }, [splashDone, appIsReady, isLoading, checkAuthStatus]);

  const onSplashDone = useCallback(() => setSplashDone(true), []);

  if (!appIsReady) return <div className="h-(--app-h) w-(--app-w)" style={{ background: "#071A3A" }} />;
  if (!splashDone) return <SplashScreen onAnimationComplete={onSplashDone} />;

  return (
    <div style={{ background: theme.colors.background, minHeight: "var(--app-h)" }}>
      <Routes>
        <Route path="/activation-choice" element={<ActivationChoice />} />
        <Route path="/new-activation" element={<NewActivation />} />
        <Route path="/enter-activation" element={<EnterActivation />} />
        <Route path="/login" element={<Login />} />
        <Route element={isLoggedIn ? <TabsLayout /> : <TransitionLoader />}>
          {tabRoutes.map(({ path, element }) => <Route key={path} path={path} element={element} />)}
          <Route path="/Partner" element={<Navigate to="/support" replace />} />
        </Route>
        <Route path="*" element={<TransitionLoader />} />
      </Routes>
      {isTransitioning && <TransitionLoader />}
      <AppVersionBadge />
      <AlertHost />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppProvider>
        <ThemeProvider>
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
          <TouchKeyboard />
        </ThemeProvider>
      </AppProvider>
    </LanguageProvider>
  );
}
