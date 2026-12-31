// Mobile's full-screen slide-up Modal: covers the app, Escape closes it.
import { useRef } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

export default function Sheet({ label, background, onRequestClose, children }: {
  label: string; background: string; onRequestClose: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, true, onRequestClose);
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[1200] outline-none" style={{ background, animation: "viewer-in 250ms ease-out" }}>
      <style>{"@keyframes viewer-in{from{transform:translateY(100%)}to{transform:none}}"}</style>
      {children}
    </div>
  );
}
