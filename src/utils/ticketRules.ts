// Pure ticket rules, kept import-free so scripts/check-ticket-updates.mjs can run them in Node.

export interface TicketStatusOnly {
  id: number;
  status: string;
}

/** Last status this device showed for each ticket id. */
export type SeenStatuses = Record<string, string>;

/**
 * Tickets whose status changed since the Support screen last showed them.
 * A ticket never shown before is compared with "open", the status every
 * ticket starts in, so a fresh ticket never counts but one already moved on
 * by support does. Admin notes are internal and never count.
 */
export const findUpdated = (tickets: TicketStatusOnly[], seen: SeenStatuses): number[] =>
  tickets.filter((t) => (seen[t.id] ?? 'open') !== t.status).map((t) => t.id);

/** What to remember once tickets have been shown. */
export const toSeen = (tickets: TicketStatusOnly[]): SeenStatuses =>
  Object.fromEntries(tickets.map((t) => [t.id, t.status]));

/** Parse the stored value; anything unreadable counts as "nothing seen yet". */
export const parseSeen = (raw: string | null): SeenStatuses => {
  try {
    const v = JSON.parse(raw ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
