import React from "react";
import { useTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";

// Port of mobile components/ui/DecorativeBackground.tsx.
export default function DecorativeBackground({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  const { colors } = useTheme();
  return (
    <div className="relative flex h-(--app-h) flex-1 flex-col overflow-hidden" style={{ background: colors.background, ...style }}>
      <AmbientBackdrop />
      {children}
    </div>
  );
}
