import {
  MEANINGFUL_ACTIVITY,
  addUserRecentActivity,
  getActiveContentPath,
  getUserProgressDashboard,
  incrementUserDailyProgress,
  upsertUserContentProgress,
  type ProgressContentType,
} from "@/utils/database";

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
  /** Foreground time spent, sent once when the item is closed (see FileViewer). */
  secondsSpent?: number;
  quizQuestionsAnswered?: number;
  completedItems?: number;
  sessions?: number;
  eventValue?: number;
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

  if (isCheckpoint && shouldThrottle(progressKey)) {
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
  });

  const minutes = (event.secondsSpent ?? 0) / 60;
  // Re-finishing something already completed (rewatch, paging back to the last page) isn't a new completion.
  const completedItems = event.completedItems && result?.newlyCompleted ? event.completedItems : 0;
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

  if (MEANINGFUL_ACTIVITY.includes(event.eventType)) {
    await addUserRecentActivity({
      userId: event.userId,
      contentUri: event.contentUri,
      contentName: event.contentName,
      contentType: event.contentType,
      eventType: event.eventType,
      eventValue: event.eventValue ?? event.progressPercent ?? 0,
    });
  }
};

export const fetchProgressDashboard = async (userId: number) => {
  const active = await getActiveContentPath();
  return getUserProgressDashboard(userId, active?.path ?? null);
};
