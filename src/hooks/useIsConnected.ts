import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const CHECK_INTERVAL = 15000;

/** Any HTTP answer from the API host proves the internet path; a transport error means unreachable. */
export const apiReachable = () =>
  invoke("api_request", { method: "HEAD", path: "", params: null, data: null, headers: null, multipart: null, timeoutMs: 5000 })
    .then(() => true, () => false);

/**
 * Real connectivity, like mobile's NetInfo `isConnected && isInternetReachable !== false`
 * (not the header's online toggle): LAN up but internet down reads as disconnected.
 */
export function useIsConnected() {
  const [connected, setConnected] = useState(navigator.onLine);
  useEffect(() => {
    let alive = true;
    const update = async () => {
      if (!navigator.onLine) return setConnected(false);
      const ok = await apiReachable();
      if (alive && navigator.onLine) setConnected(ok);
    };
    void update();
    const id = setInterval(update, CHECK_INTERVAL);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      alive = false;
      clearInterval(id);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return connected;
}
