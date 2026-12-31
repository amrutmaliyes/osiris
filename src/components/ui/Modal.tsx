// RN <Modal transparent animationType="fade"> equivalent: dimmed overlay,
// click outside / Escape closes, focus moves into the dialog and is restored.
import React, { useRef } from "react";
import { useDialogFocus } from "@/hooks/useDialogFocus";

export default function Modal({ visible, onRequestClose, children, labelledBy, label, overlay = "rgba(0,0,0,0.5)" }: {
  visible: boolean; onRequestClose: () => void; children: React.ReactNode; labelledBy?: string; label?: string; overlay?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, visible, onRequestClose);
  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-[1500] flex flex-row items-center justify-center p-6" style={{ background: overlay, animation: "modal-fade 150ms ease-out" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onRequestClose(); }}>
      <style>{"@keyframes modal-fade{from{opacity:0}to{opacity:1}}"}</style>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-label={label} tabIndex={-1} className="flex flex-row w-full justify-center overflow-y-auto outline-none" style={{ maxHeight: "calc(var(--app-h) - 48px)" }}
        onMouseDown={(e) => { if (e.target === e.currentTarget) onRequestClose(); }}>{children}</div>
    </div>
  );
}
