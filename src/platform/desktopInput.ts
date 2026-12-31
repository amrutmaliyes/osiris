// Desktop input for the touch-first UI, app-wide:
// - A plain vertical mouse wheel scrolls horizontal rows (folder chips, category tabs, attachments)
//   when the pointer is over one that can still move that way; vertical scrollers keep the wheel.
// - Arrow/Home/End keys move between the items of a [role=tablist] / [role=radiogroup]. Tabs are
//   activated as they get focus; radios only take focus, since picking one acts at once here
//   (a quiz answer is graded, a language switches the UI).
const scrolls = (overflow: string) => overflow === "auto" || overflow === "scroll";

addEventListener("wheel", (e) => {
  if (e.ctrlKey || e.shiftKey || e.defaultPrevented || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  const delta = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1);
  for (let el = e.target instanceof Element ? e.target as HTMLElement : null; el && el !== document.body; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (scrolls(s.overflowY) && el.scrollHeight > el.clientHeight + 1) return;
    if (scrolls(s.overflowX) && el.scrollWidth > el.clientWidth + 1) {
      const max = el.scrollWidth - el.clientWidth;
      if ((delta < 0 && el.scrollLeft <= 0) || (delta > 0 && el.scrollLeft >= max - 1)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      el.scrollLeft += delta * (rect.width ? el.offsetWidth / rect.width : 1);
      return;
    }
  }
}, { passive: false, capture: true });

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  const role = target.getAttribute?.("role");
  if ((role !== "tab" && role !== "radio") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const group = target.closest('[role="tablist"],[role="radiogroup"]');
  if (!group) return;
  const items = [...group.querySelectorAll<HTMLElement>(`[role="${role}"]:not([disabled])`)];
  const i = items.indexOf(target);
  const next = e.key === "Home" ? items[0] : e.key === "End" ? items[items.length - 1]
    : STEP[e.key] ? items[(i + STEP[e.key] + items.length) % items.length] : null;
  if (!next) return;
  e.preventDefault();
  next.focus();
  if (role === "tab") next.click();
});
