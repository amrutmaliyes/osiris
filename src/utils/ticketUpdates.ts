// Port of mobile utils/ticketUpdates.ts.
import { MyTicket, supportService } from '@/services/api';
import { findUpdated, parseSeen, toSeen } from './ticketRules';
import * as SecureStore from '@/platform/secureStore';
import { useSyncExternalStore } from 'react';

// In-app ticket notifications. One shared store so the menu button dot, the
// drawer's Support badge and the Support screen agree. A ticket counts as
// "updated" when its status differs from the one the Support screen last
// showed (see ticketRules).

const SEEN_KEY = 'tickets.seenStatuses';

export interface TicketState {
  tickets: MyTicket[];
  /** Tickets changed by support since they were last shown on the Support screen. */
  updatedIds: number[];
  /** True once a fetch has succeeded at least once. */
  loaded: boolean;
  /** The latest fetch failed (offline, server down); tickets keep their last value. */
  error: boolean;
}

let state: TicketState = { tickets: [], updatedIds: [], loaded: false, error: false };
const listeners = new Set<() => void>();
const set = (next: Partial<TicketState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

const readSeen = async () => parseSeen(await SecureStore.getItemAsync(SEEN_KEY).catch(() => null));

let inFlight: Promise<void> | null = null;

/** Fetch this device's tickets. Concurrent callers share one request. */
export function refreshTickets(): Promise<void> {
  inFlight ??= (async () => {
    const result = await supportService.mine();
    if (result.error || !result.data) {
      set({ error: true });
      return;
    }
    set({ tickets: result.data, updatedIds: findUpdated(result.data, await readSeen()), loaded: true, error: false });
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Called once the Support screen has shown the tickets: clears the badges. */
export async function markTicketsSeen() {
  // ponytail: one SecureStore entry for all tickets; the API caps the list at 50, well under its size limit.
  // Merged, not replaced: a fetch that briefly returns fewer tickets must not
  // forget what was already shown and re-flag those tickets later.
  const seen = { ...(await readSeen()), ...toSeen(state.tickets) };
  await SecureStore.setItemAsync(SEEN_KEY, JSON.stringify(seen)).catch(() => {});
  set({ updatedIds: [] });
}

/** Current state outside render, e.g. right after awaiting refreshTickets(). */
export const getTicketState = () => state;

export function useTicketUpdates(): TicketState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state
  );
}
