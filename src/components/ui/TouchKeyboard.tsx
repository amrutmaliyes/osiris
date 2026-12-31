// The app's own on-screen keyboard, for classroom boards. Windows shows its touch keyboard only when it
// believes no keyboard is attached, and OPS modules often report one that isn't there.
// Opens when a text field is tapped by finger or pen (never by mouse) and hides once real keys are typed.
// ponytail: Latin letters only; use Windows' own keyboard (taskbar) for other scripts until schools ask.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MaterialIcon } from "./Icon";

type Field = HTMLInputElement | HTMLTextAreaElement;
const FIELDS = "textarea,input:not([type]),input[type=text],input[type=password],input[type=email],input[type=tel],input[type=number],input[type=search],input[type=url]";
const fieldAt = (node: EventTarget | null): Field | null => {
  if (!(node instanceof Element)) return null;
  const el = (node.closest("label") as HTMLLabelElement | null)?.control ?? node;
  return el.matches(FIELDS) && !(el as Field).disabled && !(el as Field).readOnly ? el as Field : null;
};

const LETTERS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm,."];
const SYMBOLS = ["1234567890", "!@#$%^&*()", "-_=+/\\|:;", "'\"?<>[]{}"];
const REPEAT_AFTER_MS = 450, REPEAT_EVERY_MS = 60;
/** Time for a tap on a button to land before the page grows back under it. */
const CLOSE_DELAY_MS = 300;

export default function TouchKeyboard() {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const [shift, setShift] = useState<"off" | "once" | "lock">("off");
  const field = useRef<Field | null>(null);
  const isOpen = useRef(false);
  isOpen.current = open;

  useEffect(() => {
    let touching = false;
    let closing: ReturnType<typeof setTimeout> | undefined;
    const use = (el: Field) => {
      clearTimeout(closing);
      el.inputMode = "none"; // or Windows' keyboard would open over this one where it does work
      if (el !== field.current) { setSymbols(false); setShift(el.autocapitalize === "characters" ? "lock" : "off"); }
      field.current = el;
      setOpen(true);
    };
    const onPointerDown = (e: PointerEvent) => {
      touching = e.pointerType === "touch" || e.pointerType === "pen";
      const el = touching && fieldAt(e.target);
      if (el) el.inputMode = "none";
    };
    // On click, not pointerdown: a swipe that starts on a field only scrolls.
    const onClick = (e: MouseEvent) => { const el = touching && fieldAt(e.target); if (el) use(el); };
    const onFocusIn = (e: FocusEvent) => { const el = isOpen.current && fieldAt(e.target); if (el) use(el); };
    const onFocusOut = () => {
      clearTimeout(closing);
      closing = setTimeout(() => { if (!fieldAt(document.activeElement)) setOpen(false); }, CLOSE_DELAY_MS);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.isTrusted && (e.key.length === 1 || e.key === "Backspace")) setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(closing);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  // input.css shrinks the app (dialogs included) to the space above the keyboard.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-touch-keyboard", open);
    if (open) field.current?.scrollIntoView({ block: "center" });
    else field.current = null;
  }, [open]);

  const repeat = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopRepeat = () => clearTimeout(repeat.current);
  useEffect(() => stopRepeat, [open]);

  if (!open) return null;

  // execCommand edits like real typing: at the caret, over the selection, within maxLength, with React's onChange.
  const edit = (command: "insertText" | "delete", text?: string) => {
    if (document.activeElement !== field.current) field.current?.focus();
    document.execCommand(command, false, text);
  };
  const type = (char: string) => { edit("insertText", char); if (shift === "once") setShift("off"); };
  const erase = (wait = REPEAT_AFTER_MS) => { edit("delete"); repeat.current = setTimeout(() => erase(REPEAT_EVERY_MS), wait); };
  const enter = () => {
    const el = field.current;
    if (!el) return;
    if (el instanceof HTMLTextAreaElement) { edit("insertText", "\n"); return; }
    // As the browser does for a real Enter: the field's own handler first, then the form.
    if (!el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))) return;
    setOpen(false);
    el.form?.requestSubmit();
  };

  const key = (label: string, press: () => void, content: React.ReactNode = label, grow = 1, on = false) => (
    <button key={label} type="button" tabIndex={-1} aria-label={label} aria-pressed={on || undefined}
      onPointerDown={(e) => { if (e.button === 0) press(); }} onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}
      className="flex min-w-0 items-center justify-center active:brightness-150"
      style={{ flex: `${grow} 1 0`, borderRadius: 8, fontSize: 20, fontWeight: 600, color: on ? "#071A3A" : "var(--color-text)", background: on ? "var(--color-primary)" : "var(--color-surface)", border: "1px solid var(--color-border)" }}>{content}</button>
  );
  const icon = (name: string, color = "var(--color-text)") => <MaterialIcon name={name} size={24} color={color} />;
  const upper = shift !== "off" && !symbols;
  const chars = (row: string) => [...row].map((c) => { const char = upper ? c.toUpperCase() : c; return key(char, () => type(char)); });
  const [digits, top, middle, bottom] = symbols ? SYMBOLS : LETTERS;
  const row = (children: React.ReactNode) => <div className="min-h-0 flex-1 flex-row" style={{ gap: 6 }}>{children}</div>;

  return createPortal(
    // Keeping mousedown from its default leaves the focus, and the caret, in the field.
    <div role="group" aria-label="On-screen keyboard" onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}
      className="fixed select-none items-center" style={{ left: 0, right: 0, bottom: 0, zIndex: 3000, height: "var(--keyboard-h)", padding: 8, background: "var(--color-background)", borderTop: "1px solid var(--color-border)", touchAction: "manipulation" }}>
      <div className="min-h-0 w-full flex-1" style={{ gap: 6, maxWidth: 960 }}>
        {row(<>{chars(digits)}{key("Backspace", () => erase(), icon("backspace"), 1.5)}</>)}
        {row(chars(top))}
        {row(<>{chars(middle)}{key("Enter", enter, icon("keyboard-return"), 1.5)}</>)}
        {row(<>
          {!symbols && key("Shift", () => setShift(shift === "off" ? "once" : shift === "once" ? "lock" : "off"), icon(shift === "lock" ? "keyboard-capslock" : "arrow-upward", upper ? "#071A3A" : undefined), 1.5, upper)}
          {chars(bottom)}
        </>)}
        {row(<>
          {key(symbols ? "ABC" : "?#&", () => setSymbols(!symbols), undefined, 1.5)}
          {key("@", () => type("@"))}
          {key("Space", () => type(" "), " ", 5)}
          {key(".com", () => type(".com"), undefined, 1.5)}
          {key(t("close"), () => setOpen(false), icon("keyboard-hide"), 1.5)}
        </>)}
      </div>
    </div>, document.body);
}
