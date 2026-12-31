// Shared focus ownership for drawers, sheets, viewers and nested dialogs.
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),iframe,video[controls],[tabindex]:not([tabindex="-1"])';
const dialogs: HTMLElement[] = [];

export function useDialogFocus(ref: RefObject<HTMLElement | null>, active = true, onEscape?: () => void) {
  const escape = useRef(onEscape);
  escape.current = onEscape;
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    // React can run a child's effect before its parent's: keep descendants above parents.
    const child = dialogs.findIndex((dialog) => el.contains(dialog));
    dialogs.splice(child < 0 ? dialogs.length : child, 0, el);
    const ownsFocus = () => dialogs[dialogs.length - 1] === el;
    const items = () => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
      .filter((n) => n.tabIndex >= 0 && n.getClientRects().length > 0 && !n.closest('[inert],[aria-hidden="true"]'));
    // The video player takes the focus itself, so its Back button isn't what Space presses.
    const focusFirst = () => (el.querySelector<HTMLElement>("[data-autofocus]") ?? items()[0] ?? el).focus({ preventScroll: true });
    if (ownsFocus() && !el.contains(document.activeElement)) focusFirst();
    const onFocus = (e: FocusEvent) => {
      if (ownsFocus() && !el.contains(e.target as Node)) focusFirst();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!ownsFocus() || e.defaultPrevented) return;
      if (e.key === "Escape" && escape.current) { e.preventDefault(); escape.current(); return; }
      if (e.key !== "Tab") return;
      const list = items();
      if (list.length === 0) { e.preventDefault(); el.focus(); return; }
      const first = list[0], last = list[list.length - 1], at = document.activeElement;
      if (!el.contains(at) || (e.shiftKey ? at === first || at === el : at === last || at === el)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    // Document listeners also cover empty dialogs and focus moved by other scripts.
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      const wasTop = ownsFocus();
      dialogs.splice(dialogs.indexOf(el), 1);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
      if (!wasTop) return;
      if (previous?.isConnected && !previous.closest('[inert],[aria-hidden="true"]')) previous.focus({ preventScroll: true });
      if (document.activeElement === document.body || el.contains(document.activeElement)) {
        (dialogs[dialogs.length - 1] ?? document.getElementById("main-content"))?.focus({ preventScroll: true });
      }
    };
  }, [active, ref]);
}
