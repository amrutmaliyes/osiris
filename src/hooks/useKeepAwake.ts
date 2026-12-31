import { useEffect } from "react";

/** Mobile's useKeepAwake(): keeps the screen on while mounted. Webview support varies, so failures are only logged. */
export function useKeepAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const l = await navigator.wakeLock.request("screen");
        if (released) void l.release(); else lock = l;
      } catch (e) {
        console.warn("[keepAwake] Wake lock unavailable", e);
      }
    };
    // The browser drops the lock when the page is hidden; take it again on return.
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release().catch(() => undefined);
    };
  }, []);
}
