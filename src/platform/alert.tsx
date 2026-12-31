// Port of mobile components/ui/AppDialog.tsx: the app's own alert dialog. `type` picks the icon and
// accent. One <AlertHost /> is mounted at the root; dialogs raised while one is open wait their turn.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "@/contexts/ThemeContext";
import { MaterialIcon } from "@/components/ui/Icon";
import { useDialogFocus } from "@/hooks/useDialogFocus";

export type AppDialogType = "info" | "success" | "error" | "warning";
export type AlertButton = { text?: string; onPress?: () => void; style?: "default" | "cancel" | "destructive" };
type AlertOptions = { type?: AppDialogType; /** false: Escape / a click outside can't dismiss it. */ cancelable?: boolean };
type DialogRequest = { title: string; message?: string; buttons?: AlertButton[]; options?: AlertOptions };

const queue: DialogRequest[] = [];
let notify: (() => void) | null = null;

export function appAlert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
  queue.push({ title, message, buttons, options });
  notify?.();
}
const typed = (type: AppDialogType) => (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) =>
  appAlert(title, message, buttons, { ...options, type });
appAlert.success = typed("success");
appAlert.error = typed("error");
appAlert.warning = typed("warning");

const ICONS: Record<AppDialogType, string> = { info: "info-outline", success: "check-circle-outline", error: "error-outline", warning: "warning-amber" };

export function AlertHost() {
  const { colors } = useAppTheme();
  const { t } = useTranslation("common");
  const [current, setCurrent] = useState<DialogRequest | null>(null);
  useEffect(() => {
    notify = () => setCurrent((open) => open ?? queue.shift() ?? null);
    notify(); // Anything raised before the host mounted.
    return () => { notify = null; };
  }, []);

  const type = current?.options?.type ?? "info";
  const buttons: AlertButton[] = current?.buttons?.length ? current.buttons : [{ text: t("ok") }];
  // Cancel first (left / top), then the rest; the last one is the primary action.
  const ordered = [...buttons.filter((b) => b.style === "cancel"), ...buttons.filter((b) => b.style !== "cancel")];
  const stacked = ordered.length > 2;

  // Close first, then run the action, so a dialog it raises opens next in line.
  const press = (button?: AlertButton) => { setCurrent(queue.shift() ?? null); button?.onPress?.(); };
  const dismiss = () => {
    if (current?.options?.cancelable === false) return;
    press(buttons.find((b) => b.style === "cancel") ?? (buttons.length === 1 ? buttons[0] : undefined));
  };

  const overlay = useRef<HTMLDivElement>(null);
  const primaryButton = useRef<HTMLButtonElement>(null);
  useDialogFocus(overlay, !!current, dismiss);
  useEffect(() => { primaryButton.current?.focus(); }, [current]);
  if (!current) return null;

  const accent = colors[type];
  return (
    <div ref={overlay} tabIndex={-1} className="fixed inset-0 z-[2000] flex flex-col items-center justify-center outline-none"
      style={{ padding: 24, background: "rgba(3, 12, 30, 0.6)", animation: "alert-fade 150ms" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) dismiss(); }}>
      <style>{"@keyframes alert-fade{from{opacity:0}}@keyframes alert-zoom{from{transform:scale(0)}}"}</style>
      <div role="alertdialog" aria-modal="true" aria-labelledby="alert-title" aria-describedby={current.message ? "alert-message" : undefined}
        className="w-full items-center overflow-y-auto"
        style={{ maxWidth: 440, maxHeight: "calc(var(--app-h) - 48px)", borderRadius: 20, border: `0.5px solid ${colors.border}`, background: colors.surface, padding: "24px 24px 20px", boxShadow: "0 8px 20px rgba(0,0,0,0.3)", animation: "alert-zoom 180ms" }}>
        <div className="shrink-0 items-center justify-center" style={{ width: 56, height: 56, borderRadius: 28, marginBottom: 14, background: `${accent}22` }}>
          <MaterialIcon name={ICONS[type]} size={30} color={accent} />
        </div>
        <h2 id="alert-title" style={{ fontSize: 18, fontWeight: 700, textAlign: "center", color: colors.text }}>{current.title}</h2>
        {!!current.message && <p id="alert-message" className="whitespace-pre-line" style={{ fontSize: 15, lineHeight: "22px", textAlign: "center", marginTop: 8, color: colors.textSecondary }}>{current.message}</p>}
        <div className="self-stretch" style={{ flexDirection: stacked ? "column-reverse" : "row", gap: 10, marginTop: 22 }}>
          {ordered.map((button, i) => {
            const isPrimary = i === ordered.length - 1;
            const destructive = button.style === "destructive";
            const filled = isPrimary || destructive;
            const fill = destructive ? colors.error : colors.primary;
            return (
              <button key={`${button.text}-${i}`} ref={isPrimary ? primaryButton : undefined} type="button" onClick={() => press(button)}
                className="flex items-center justify-center hover:brightness-110 active:scale-[0.98] active:opacity-85"
                style={{ flex: stacked ? undefined : 1, minHeight: 46, borderRadius: 12, padding: "0 16px", border: `1.5px solid ${filled ? fill : colors.border}`, background: filled ? fill : "transparent",
                  fontSize: 15, fontWeight: 700, textAlign: "center", color: filled ? (destructive ? "#fff" : "#0B1F47") : colors.text }}>
                {button.text ?? t("ok")}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
