// React Native's Alert.alert as a desktop modal, so ported screens keep the
// same titles, messages and button flows. Mount <AlertHost /> once at the root.
import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

export type AlertButton = { text?: string; onPress?: () => void; style?: "default" | "cancel" | "destructive" };
type AlertState = { title: string; message?: string; buttons: AlertButton[]; cancelable: boolean };

let push: ((a: AlertState) => void) | null = null;
const pending: AlertState[] = [];

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: { cancelable?: boolean }) {
    const a = { title, message, buttons: buttons?.length ? buttons : [{ text: "OK" }], cancelable: options?.cancelable ?? true };
    if (push) push(a); else pending.push(a);
  },
};

export function AlertHost() {
  const [queue, setQueue] = useState<AlertState[]>(pending.splice(0));
  const firstButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    push = (a) => setQueue((q) => [...q, a]);
    return () => { push = null; };
  }, []);
  const current = queue[0];
  const overlay = useRef<HTMLDivElement>(null);
  useDialogFocus(overlay, !!current); // trap Tab, restore focus once the queue empties
  useEffect(() => { firstButton.current?.focus(); }, [current]);
  if (!current) return null;
  const close = (b?: AlertButton) => { setQueue((q) => q.slice(1)); b?.onPress?.(); };
  return (
    <div ref={overlay} tabIndex={-1}
      className="fixed inset-0 z-[2000] flex flex-row items-center justify-center bg-black/50 p-6"
      onMouseDown={(e) => { if (e.target === e.currentTarget && current.cancelable) close(); }}
      onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && current.cancelable) { e.preventDefault(); close(); } }}
    >
      {/* Android's native Material AlertDialog (system chrome, independent of the app theme). */}
      <div role="alertdialog" aria-modal="true" aria-labelledby="alert-title" aria-describedby={current.message ? "alert-message" : undefined}
        className="w-full overflow-y-auto" style={{ maxHeight: "calc(var(--app-h) - 48px)", maxWidth: 496, borderRadius: 2, background: "#424242", padding: "20px 24px 8px", boxShadow: "0 11px 15px -7px rgba(0,0,0,.2), 0 24px 38px 3px rgba(0,0,0,.14), 0 9px 46px 8px rgba(0,0,0,.12)" }}>
        <h2 id="alert-title" style={{ fontSize: 20, fontWeight: 500, lineHeight: "28px", color: "#FFFFFF", marginBottom: 6 }}>{current.title}</h2>
        {current.message && <p id="alert-message" className="whitespace-pre-line" style={{ fontSize: 16, lineHeight: "20px", color: "#FFFFFF" }}>{current.message}</p>}
        <div className="flex flex-row justify-end" style={{ gap: 8, marginTop: 28, marginRight: -16 }}>
          {current.buttons.map((b, i) => (
            <button key={i} ref={i === 0 ? firstButton : undefined} type="button" onClick={() => close(b)}
              className="hover:bg-white/10" style={{ minHeight: 36, minWidth: 64, padding: "0 8px", borderRadius: 2, fontSize: 14, fontWeight: 500, letterSpacing: 0.5, textTransform: "uppercase", color: b.style === "destructive" ? "#FF8A80" : "#80CBC4" }}>
              {b.text ?? "OK"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
