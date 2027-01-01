// Ports of mobile AppVersionBadge, TransitionLoader and SplashScreen.
import { useEffect, useState } from "react";
import { getBuildInfo } from "@/utils/buildInfo";
import { useTheme } from "@/contexts/ThemeContext";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import splashImage from "@/assets/images/splash-img.jpg";

/** Always-on-screen build identifier, bottom-right, clear of the tab bar. */
export function AppVersionBadge() {
  return (
    <div className="pointer-events-none fixed z-[999]" aria-hidden="true"
      style={{ bottom: 76, right: 6, background: "rgba(0,0,0,0.55)", padding: "2px 6px", borderRadius: 4 }}>
      <span style={{ color: "rgba(255,255,255,0.85)", fontSize: 10, fontFamily: '"Droid Sans Mono", monospace' }}>v{getBuildInfo().version}</span>
    </div>
  );
}

export function TransitionLoader() {
  const { colors } = useTheme();
  return (
    <div className="fixed inset-0 z-[1000] flex flex-row items-center justify-center" style={{ background: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} label="Loading" />
    </div>
  );
}

/** Full-bleed splash image for 2s, then an 800ms fade-out. */
export function SplashScreen({ onAnimationComplete }: { onAnimationComplete: () => void }) {
  const { colors } = useTheme();
  const [fading, setFading] = useState(false);
  useEffect(() => {
    const t1 = setTimeout(() => setFading(true), 2000);
    const t2 = setTimeout(onAnimationComplete, 2800);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onAnimationComplete]);
  return (
    <div className="fixed inset-0 z-10 overflow-hidden" style={{ background: colors.background }}>
      <img src={splashImage} alt="PowerBrave E-Learning" className="splash-image absolute inset-0 h-full w-full"
        style={{ background: "#091525", opacity: fading ? 0 : 1, transition: "opacity 800ms cubic-bezier(0.5,1,0.89,1)" }} />
    </div>
  );
}
