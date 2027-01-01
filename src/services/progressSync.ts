import { useSyncExternalStore } from 'react';
import { apiReachable } from '@/hooks/useIsConnected';
import { progressService } from '@/services/api';
import { getContentSyncPath, mergeContentRows } from '@/utils/contentFolder';
import {
  PROGRESS_EVENT_CURSOR,
  countUnsentActivity,
  getActivationData,
  getActiveContentPath,
  getActivityAfter,
  getContentProgressRows,
  getDailyUsageChangedSince,
  getSetting,
  setSetting,
} from '@/utils/database';
import { setPeopleSignIn } from '@/utils/currentUser';
import { logger } from '@/utils/logger';

const CURSOR_KEY = 'progress_sync_cursor';
const CONTENT_CURSOR_KEY = 'progress_content_cursor';
const INSTALL_KEY = 'progress_install_id';
const LAST_SYNC_KEY = 'progress_last_synced_at';
const BATCH = 400; // server cap per request
const DETAIL_BATCH = 100; // items or events per request

export type ProgressSyncResult =
  | { status: 'synced' }
  | { status: 'skipped'; reason: 'not-activated' | 'offline' }
  | { status: 'failed'; message: string };

let inFlight: Promise<ProgressSyncResult> | null = null;

/** Percent sent by the sync that is running, or null when none is. */
let percent: number | null = null;
const listeners = new Set<() => void>();
const setPercent = (next: number | null) => {
  percent = next;
  listeners.forEach((l) => l());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useSyncPercent = () => useSyncExternalStore(subscribe, () => percent);

/**
 * Item progress and activity for the school progress API, sent after the daily totals.
 * Cursors are saved in the local database after each batch the server confirms. So a sync that
 * is cut off (app closed, internet lost) continues from there next time, and an older server
 * (which ignores these fields) loses nothing: everything goes out once it is updated.
 */
const syncDetails = async (
  deviceId: string,
  productKey: string,
  root: string | null,
  contents: ReturnType<typeof mergeContentRows>,
  sent: (rows: number) => void
): Promise<string | null> => {
  const base = { device_id: deviceId, product_key: productKey, school: {}, days: [] };

  for (let i = 0; i < contents.length; i += DETAIL_BATCH) {
    const batch = contents.slice(i, i + DETAIL_BATCH);
    const result = await progressService.sync({
      ...base,
      contents: batch.map((c) => ({
        person_id: c.personId,
        path: c.path,
        name: c.name,
        type: c.type,
        progress_percent: c.progressPercent,
        completed: c.isCompleted === 1,
        last_position: c.lastPosition,
        total_units: c.totalUnits,
        time_spent_seconds: Math.round(c.secondsSpent),
        last_opened_at: c.updatedAt,
        completed_at: c.completedAt,
        series_steps: c.seriesSteps,
      })),
    });
    if (result.error || !result.data) return result.error?.message ?? 'No response';
    if (result.data.contents_synced === undefined) return null;
    await setSetting(CONTENT_CURSOR_KEY, batch[batch.length - 1].updatedAt);
    sent(batch.length);
  }

  for (;;) {
    const events = await getActivityAfter(Number((await getSetting(PROGRESS_EVENT_CURSOR)) ?? 0), DETAIL_BATCH);
    if (!events.length) return null;
    const result = await progressService.sync({
      ...base,
      events: events.map((e) => ({
        ...(e.detail ? JSON.parse(e.detail) : null),
        person_id: e.personId,
        id: e.id,
        at: e.createdAt,
        event: e.eventType,
        path: getContentSyncPath(e.uri, root, e.name),
        seconds_spent: e.secondsSpent === null ? null : Math.round(e.secondsSpent),
        progress_percent: e.eventType === 'closed' ? e.eventValue : null,
        score: e.eventType === 'quiz_completed' ? e.eventValue : null,
        total_questions: e.eventType === 'quiz_completed' ? e.totalUnits : null,
      })),
    });
    if (result.error || !result.data) return result.error?.message ?? 'No response';
    if (result.data.events_synced === undefined) return null;
    await setSetting(PROGRESS_EVENT_CURSOR, String(events[events.length - 1].id));
    sent(events.length);
  }
};

/**
 * A reinstalled app counts the day from zero again. With its own id the server adds that to what the
 * earlier installation sent, instead of replacing it. An app that already sent days without an id
 * (updated from 1.15 or older) goes on without one, or those days would count twice.
 */
const getInstallId = async (): Promise<string> => {
  const saved = await getSetting(INSTALL_KEY);
  if (saved !== null) return saved;
  const id = (await getSetting(CURSOR_KEY)) ? '' : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  await setSetting(INSTALL_KEY, id);
  return id;
};

const run = async (): Promise<ProgressSyncResult> => {
  const activation = await getActivationData();
  if (!activation?.deviceId || !activation.activationCode || !activation.isActive) {
    return { status: 'skipped', reason: 'not-activated' };
  }
  if (!navigator.onLine || !(await apiReachable())) return { status: 'skipped', reason: 'offline' };
  // Only now: this opens the "Syncing…" pop-up, and Android can freeze when one closes while still opening.
  setPercent(0);

  const installId = await getInstallId();
  const cursor = await getSetting(CURSOR_KEY);
  const days = await getDailyUsageChangedSince(cursor);
  const root = (await getActiveContentPath())?.path ?? null;
  const contents = mergeContentRows(await getContentProgressRows(), root, await getSetting(CONTENT_CURSOR_KEY));
  const total = days.length + contents.length + (await countUnsentActivity());
  let done = 0;
  // Never 100 before the end: activity added meanwhile is sent too.
  const sent = (rows: number) => {
    done += rows;
    setPercent(Math.min(99, Math.floor((done / Math.max(total, 1)) * 100)));
  };
  const school = {
    institution: activation.institutionName,
    head_of_institution: activation.headOfInstitution,
    phone_number: activation.contactNo,
    address: activation.address ?? undefined,
  };
  let peopleSignIn: boolean | undefined;
  // At least one request even with no days, so school details still go through.
  for (let i = 0; i === 0 || i < days.length; i += BATCH) {
    const batch = days.slice(i, i + BATCH);
    const result = await progressService.sync({
      device_id: activation.deviceId,
      product_key: activation.activationCode,
      install_id: installId,
      school,
      days: batch.map((d) => ({
        date: d.date,
        minutes_watched: d.minutesWatched,
        minutes_read: d.minutesRead,
        quiz_questions_answered: d.quizQuestionsAnswered,
        completed_items: d.completedItems,
        sessions: d.sessions,
      })),
    });
    if (result.error || !result.data) {
      logger.warn('Progress sync failed', { status: result.status, error: result.error });
      return { status: 'failed', message: result.error?.message ?? 'No response' };
    }
    peopleSignIn = result.data.people_sign_in ?? peopleSignIn;
    // Advance per batch, so a failure part-way resends only what didn't land.
    const newest = batch.reduce((max, d) => (d.updatedAt > max ? d.updatedAt : max), cursor ?? '');
    if (newest) await setSetting(CURSOR_KEY, newest);
    sent(batch.length);
  }
  if (peopleSignIn !== undefined) await setPeopleSignIn(peopleSignIn);
  const detailError = await syncDetails(activation.deviceId, activation.activationCode, root, contents, sent);
  if (detailError) {
    logger.warn('Progress detail sync failed', { message: detailError });
    return { status: 'failed', message: detailError };
  }
  await setSetting(LAST_SYNC_KEY, new Date().toISOString());
  logger.info('Progress synced', { days: days.length });
  return { status: 'synced' };
};

/**
 * Sends everything saved since the last sync. Only the Sync button calls this: until someone
 * presses it, all activity stays in the local database. Pressing twice shares one run.
 */
export const syncProgressNow = (): Promise<ProgressSyncResult> => {
  if (inFlight) return inFlight;
  inFlight = run()
    .catch((e): ProgressSyncResult => {
      logger.warn('Progress sync error', { message: String(e) });
      return { status: 'failed', message: String(e) };
    })
    .finally(() => {
      inFlight = null;
      setPercent(null);
    });
  return inFlight;
};

export const getLastProgressSync = () => getSetting(LAST_SYNC_KEY);
