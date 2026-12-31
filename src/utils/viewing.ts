// What counts as really using an item: active time, and which parts were seen. No imports, so
// scripts/check-viewing.mjs can test it and the desktop app can share it unchanged.

/** A screen nobody touches for this long stops counting, until the next touch. */
export const IDLE_LIMIT_MS = 5 * 60 * 1000;
/** This much of a video or book seen makes it completed (the rest is credits and back covers). */
export const COMPLETE_AT = 90;

const timers = new Set<() => void>();

/** Call on any touch, key press or page change inside a viewer. */
export const noteInteraction = () => timers.forEach((settle) => settle());

/** Counts time while the screen is active and in use. */
export const createActiveTimer = (now: () => number = Date.now) => {
  let last = now();
  let total = 0;
  let running = true;
  const settle = () => {
    const t = now();
    if (running) total += Math.min(Math.max(t - last, 0), IDLE_LIMIT_MS);
    last = t;
  };
  timers.add(settle);
  return {
    setRunning: (value: boolean) => { settle(); running = value; },
    /** Ends the timer and returns its total. */
    stop: () => { settle(); timers.delete(settle); return total; },
  };
};

/** A stretch of an item that was seen: seconds of a video, or pages of a book (page 3 is 2 → 3). */
export type SeenPart = { from: number; to: number; total: number };

const CELLS = 100;

/**
 * The seen map is one '0' or '1' per percent of the item, so skipping to the end adds almost
 * nothing and watching the same minute twice adds nothing.
 */
export const markSeen = (map: string | null | undefined, { from, to, total }: SeenPart): string => {
  const cells = (map?.length === CELLS ? map : '0'.repeat(CELLS)).split('');
  if (!(total > 0) || !(to > from)) return cells.join('');
  const cell = (at: number) => (Math.min(Math.max(at, 0), total) / total) * CELLS;
  // The small tolerance stops rounding noise from ticking a neighbouring cell.
  for (let i = Math.floor(cell(from) + 1e-6); i < Math.ceil(cell(to) - 1e-6); i++) cells[i] = '1';
  return cells.join('');
};

export const seenPercent = (map: string): number => map.split('1').length - 1;
