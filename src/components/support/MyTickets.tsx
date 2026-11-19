// Port of mobile components/support/MyTickets.tsx.
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useAppTheme } from "@/contexts/ThemeContext";
import type { TicketStatus } from "@/services/api";
import { getTicketState, markTicketsSeen, refreshTickets, useTicketUpdates } from "@/utils/ticketUpdates";

const pad = (n: number) => String(n).padStart(2, "0");
// DD-MM-YYYY, the same format as the admin portal.
const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
};

// The device's raised tickets with a status badge. Tickets whose status
// changed since the last visit get an "Updated" marker for this visit; the
// menu badges clear as soon as the list has been shown. The admin's note is
// internal and never reaches the app.
interface MyTicketsProps {
  /** Shown at the right of the "My tickets" heading, e.g. the Raise ticket button. */
  headerAction?: ReactNode;
  /** Shown between the heading and the list, e.g. the open new-ticket form. */
  beforeList?: ReactNode;
}

export function MyTickets({ headerAction, beforeList }: MyTicketsProps) {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("support");
  const { tickets, loaded, error } = useTicketUpdates();
  const { key: focusKey } = useLocation(); // changes on every visit, like useFocusEffect
  // Captured before markTicketsSeen clears the shared set, so the markers stay
  // visible while the user is looking at them.
  const [highlighted, setHighlighted] = useState<number[]>([]);

  const load = useCallback(async () => {
    await refreshTickets();
    const { updatedIds, loaded } = getTicketState();
    setHighlighted((prev) => [...new Set([...prev, ...updatedIds])]);
    // Only clear the badges once the list could actually be shown.
    if (loaded) await markTicketsSeen();
  }, []);

  useEffect(() => {
    setHighlighted([]);
    load();
  }, [focusKey, load]);

  const statusColor: Record<TicketStatus, string> = {
    open: colors.warning,
    in_progress: colors.info,
    resolved: colors.success,
  };

  if (!loaded) {
    if (!error) return null;
    return (
      <div className="flex-row items-center" style={{ gap: 12, marginBottom: 16 }}>
        <p style={{ color: colors.textSecondary }}>{t("myTickets.loadFailed")}</p>
        <button type="button" onClick={() => void load()}>
          <span style={{ color: colors.primary, fontWeight: 600 }}>{t("myTickets.retry")}</span>
        </button>
      </div>
    );
  }
  if (tickets.length === 0) return null;

  return (
    <section style={{ marginBottom: 20, gap: 10 }}>
      <div className="flex-row items-center justify-between" style={{ gap: 12, minHeight: 44 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: colors.text }}>{t("myTickets.title")}</h2>
        {headerAction}
      </div>
      {beforeList}
      {tickets.map((ticket) => {
        const color = statusColor[ticket.status] ?? colors.textSecondary;
        const isUpdated = highlighted.includes(ticket.id);
        return (
          <div key={ticket.id} style={{ border: `1px solid ${isUpdated ? colors.primary : colors.border}`, borderRadius: 12, padding: 14, gap: 6, background: colors.surface }}>
            <div className="flex-row items-start" style={{ gap: 10 }}>
              <p className="flex-1 line-clamp-2" style={{ fontSize: 16, fontWeight: 600, color: colors.text }}>{ticket.subject}</p>
              <div style={{ border: `1px solid ${color}`, background: `${color}22`, borderRadius: 999, padding: "3px 10px" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color }}>{t(`myTickets.status.${ticket.status}`)}</span>
              </div>
            </div>
            <div className="flex-row flex-wrap items-center" style={{ gap: 8 }}>
              <p style={{ fontSize: 13, color: colors.textSecondary }}>
                {ticket.reference} · {t("myTickets.raisedOn", { date: formatDate(ticket.createdAt) })}
              </p>
              {isUpdated ? (
                <div style={{ background: colors.error, borderRadius: 999, padding: "2px 8px" }}>
                  <span style={{ color: "#fff", fontSize: 11, fontWeight: 700 }}>{t("myTickets.updated")}</span>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </section>
  );
}
