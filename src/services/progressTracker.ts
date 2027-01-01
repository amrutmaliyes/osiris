import {
  MEANINGFUL_ACTIVITY,
  addUserRecentActivity,
  getActiveContentPath,
  getUserProgressDashboard,
  incrementUserDailyProgress,
  upsertUserContentProgress,
  type ProgressContentType,
} from "@/utils/database";
import { noteInteraction, type SeenPart } from "@/utils/viewing";

type TrackProgressEvent = {
  userId: number;
  contentUri: string;
  contentName: string;
  contentType: ProgressContentType;
  eventType:
    | "opened"
    | "checkpoint"
    | "completed"
    | "closed"
    | "quiz_answer"
    | "quiz_completed"
    | "error";
  progressPercent?: number;
  lastPosition?: number;
  totalUnits?: number;
  isCompleted?: boolean;
  /** Active time spent, sent once when the item is closed (see useViewingSession). */
  secondsSpent?: number;
  quizQuestionsAnswered?: number;
  sessions?: number;
  eventValue?: number;
  /** A part of a video or book that was really seen; completes the item once enough was. */
  seen?: SeenPart;
  /** Every clip of the step series the item belongs to, sent when it is opened. */
  series?: { uri: string; name: string }[];
  detail?: Record<string, unknown>;
};

const WRITE_THROTTLE_MS = 9000;
const writeCooldownMap = new Map<string, number>();

const shouldThrottle = (key: string): boolean => {
  const lastWrite = writeCooldownMap.get(key) ?? 0;
  const now = Date.now();
  if (now - lastWrite < WRITE_THROTTLE_MS) {
    return true;
  }
  writeCooldownMap.set(key, now);
  return false;
};

export const trackProgressEvent = async (event: TrackProgressEvent): Promise<void> => {
  const progressKey = `${event.userId}:${event.contentUri}:${
    event.eventType === "checkpoint" ? "checkpoint" : event.eventType
  }`;
  const isCheckpoint = event.eventType === "checkpoint";

  // Paging and answering are signs of use; a playing video is not (it is timed by the player).
  if (event.contentType !== "video" && event.eventType !== "closed") noteInteraction();

  if (isCheckpoint && !event.seen && shouldThrottle(progressKey)) {
    return;
  }

  const result = await upsertUserContentProgress({
    userId: event.userId,
    contentUri: event.contentUri,
    contentName: event.contentName,
    contentType: event.contentType,
    progressPercent: event.progressPercent,
    lastPosition: event.lastPosition,
    totalUnits: event.totalUnits,
    isCompleted: event.isCompleted,
    addSeconds: event.secondsSpent,
    seen: event.seen,
    series: event.series,
  });
  const finishedNow = !!event.seen && !!result?.newlyCompleted;

  const minutes = (event.secondsSpent ?? 0) / 60;
  // Re-finishing something already completed (rewatch, paging back to the last page) isn't a new completion.
  // Counted here, not by the viewers: a quiz is already complete at its last answer, before quiz_completed.
  const completedItems = result?.countsAsCompleted ? 1 : 0;
  if (minutes || event.quizQuestionsAnswered || completedItems || event.sessions) {
    await incrementUserDailyProgress({
      userId: event.userId,
      minutesWatched: event.contentType === "video" ? minutes : 0,
      minutesRead: event.contentType === "video" ? 0 : minutes,
      quizQuestionsAnswered: event.quizQuestionsAnswered,
      completedItems,
      sessions: event.sessions,
    });
  }

  // Closes and single answers aren't shown in Recent Activity; the school reports need them.
  const eventType = finishedNow ? "completed" : event.eventType;
  if (MEANINGFUL_ACTIVITY.includes(eventType) || eventType === "closed" || eventType === "quiz_answer") {
    await addUserRecentActivity({
      userId: event.userId,
      contentUri: event.contentUri,
      contentName: event.contentName,
      contentType: event.contentType,
      eventType,
      eventValue: event.eventValue ?? event.progressPercent ?? (eventType === "closed" || finishedNow ? result?.progressPercent : undefined) ?? 0,
      secondsSpent: event.secondsSpent,
      totalUnits: event.totalUnits,
      detail: event.detail,
    });
  }
};

export const fetchProgressDashboard = async (userId: number) => {
  const active = await getActiveContentPath();
  return getUserProgressDashboard(userId, active?.path ?? null);
};
