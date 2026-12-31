import { useCallback, useEffect, useRef } from 'react';
import { trackProgressEvent } from '@/services/progressTracker';
import type { ProgressContentType } from '@/utils/database';
import { createActiveTimer, noteInteraction } from '@/utils/viewing';

/**
 * One progress session per opened item: "opened" once, then on any exit (close, switching item,
 * another person signing in, unmount) "closed" with the active time spent. Name and type are read
 * from a ref because they can change after decryption, which must not split the session.
 * A video's time is what its player reports through the returned callback; anything else counts
 * while the window is in use (see createActiveTimer) and `shown`: the item itself is on screen, not
 * still loading or failed. Mobile's AppState is the window's visibility here.
 */
export function useViewingSession(open: boolean, shown: boolean, userId: number | null | undefined, uri: string, name: string, type: ProgressContentType) {
  const meta = useRef({ name, type });
  meta.current = { name, type };
  const played = useRef(0);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const updateTimer = useRef(() => {});
  useEffect(() => {
    if (!open || !uri || !userId) return;
    const track = (rest: { eventType: 'opened' | 'closed'; sessions?: number; secondsSpent?: number }) =>
      trackProgressEvent({ userId, contentUri: uri, contentName: meta.current.name, contentType: meta.current.type, ...rest })
        .catch((e) => console.warn(`[viewing] ${rest.eventType} tracking failed ${e}`));
    played.current = 0;
    void track({ eventType: 'opened', sessions: 1 });

    const timer = createActiveTimer();
    updateTimer.current = () => timer.setRunning(document.visibilityState === 'visible' && shownRef.current);
    updateTimer.current();
    const onVisibility = () => updateTimer.current();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      updateTimer.current = () => {};
      const active = timer.stop() / 1000;
      void track({ eventType: 'closed', secondsSpent: meta.current.type === 'video' ? played.current : active });
    };
  }, [open, uri, userId]);
  useEffect(() => updateTimer.current(), [shown]);
  return useCallback((seconds: number) => { played.current += seconds; }, []);
}

// Any use of the window counts as activity, like mobile's touches inside a viewer.
for (const event of ['pointerdown', 'pointerup', 'keydown', 'wheel']) addEventListener(event, noteInteraction, { capture: true, passive: true });
