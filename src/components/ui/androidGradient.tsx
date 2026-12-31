// expo-linear-gradient on Android runs start→end in pixels (top-left → bottom-right corner), so on a
// wide card it is nearly horizontal; CSS "to bottom right" would run nearly vertical instead.
export const androidGradient = (stops: string, opacity?: number) => (
  <div className="absolute inset-0" style={{ containerType: "size", opacity }}>
    <div className="absolute inset-0" style={{ background: `linear-gradient(calc(90deg + atan2(100cqh, 100cqw)), ${stops})` }} />
  </div>
);
