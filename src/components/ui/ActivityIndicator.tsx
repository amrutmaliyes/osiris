// Android-style indeterminate spinner (RN ActivityIndicator: small 20px, large 36px).
export default function ActivityIndicator({ color, size = "small", label }: { color: string; size?: "small" | "large"; label?: string }) {
  const px = size === "large" ? 36 : 20;
  return (
    <svg width={px} height={px} viewBox="0 0 48 48" role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ animation: "ai-spin 1.4s linear infinite", display: "block" }}>
      <style>{`@keyframes ai-spin{to{transform:rotate(360deg)}}@keyframes ai-dash{0%{stroke-dasharray:1 150;stroke-dashoffset:0}50%{stroke-dasharray:90 150;stroke-dashoffset:-35}100%{stroke-dasharray:90 150;stroke-dashoffset:-124}}`}</style>
      <circle cx="24" cy="24" r="20" fill="none" stroke={color} strokeWidth="4.5" strokeLinecap="round" style={{ animation: "ai-dash 1.4s ease-in-out infinite" }} />
    </svg>
  );
}
