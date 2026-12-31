// Port of mobile components/support/TicketUpdateDot.tsx.
import { useEffect } from "react";
import { useAppTheme } from "@/contexts/ThemeContext";
import { refreshTickets, useTicketUpdates } from "@/utils/ticketUpdates";

// Red dot over the menu button when support has updated one of this device's
// tickets. Also keeps the ticket store fresh: on mount and whenever the window
// becomes visible again (mobile: app returns to the foreground). Failures
// (offline) are silent; the dot keeps its last value.
export function TicketUpdateDot() {
  const { colors } = useAppTheme();
  const { updatedIds } = useTicketUpdates();

  useEffect(() => {
    refreshTickets();
    const onVisibility = () => { if (document.visibilityState === "visible") refreshTickets(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (updatedIds.length === 0) return null;
  // Mobile: top 10 / right 6 of the 50 dp toggle.
  return (
    <span className="pointer-events-none absolute"
      style={{ top: 10, right: 6, width: 10, height: 10, borderRadius: 5, border: `1.5px solid ${colors.background}`, background: colors.error }} />
  );
}
