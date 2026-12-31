// Port of mobile components/common/AmbientBackdrop.tsx: glowing orbs behind a
// twinkling constellation of education glyphs, with occasional shooting stars,
// under a theme-tinted scrim. Animated.loop triangles become CSS keyframes.
import React from "react";
import { useTheme } from "@/contexts/ThemeContext";

type IconKind = "book" | "graduation" | "pencil" | "lightbulb" | "atom" | "globe" | "star";
type Tone = "primary" | "secondary" | "primaryLight" | "secondaryLight";

const NODES: { x: number; y: number; icon: IconKind; size: number; tone: Tone }[] = [
  { x: 6, y: 10, icon: "star", size: 18, tone: "primary" },
  { x: 18, y: 34, icon: "atom", size: 24, tone: "secondary" },
  { x: 33, y: 14, icon: "lightbulb", size: 20, tone: "primaryLight" },
  { x: 46, y: 42, icon: "book", size: 30, tone: "secondary" },
  { x: 60, y: 12, icon: "graduation", size: 22, tone: "primary" },
  { x: 74, y: 32, icon: "globe", size: 26, tone: "secondaryLight" },
  { x: 88, y: 10, icon: "star", size: 16, tone: "secondary" },
  { x: 94, y: 40, icon: "pencil", size: 22, tone: "primary" },
  { x: 10, y: 56, icon: "book", size: 24, tone: "secondaryLight" },
  { x: 26, y: 70, icon: "atom", size: 18, tone: "primary" },
  { x: 40, y: 60, icon: "star", size: 20, tone: "secondary" },
  { x: 54, y: 78, icon: "lightbulb", size: 26, tone: "primaryLight" },
  { x: 68, y: 58, icon: "graduation", size: 24, tone: "secondary" },
  { x: 82, y: 72, icon: "book", size: 20, tone: "primary" },
  { x: 92, y: 88, icon: "atom", size: 16, tone: "secondaryLight" },
  { x: 60, y: 94, icon: "pencil", size: 20, tone: "primary" },
  { x: 44, y: 92, icon: "globe", size: 24, tone: "secondary" },
  { x: 28, y: 88, icon: "star", size: 16, tone: "primaryLight" },
  { x: 14, y: 80, icon: "lightbulb", size: 18, tone: "secondary" },
  { x: 2, y: 94, icon: "book", size: 18, tone: "primary" },
];

const LINKS: [number, number][] = [
  [0, 1], [1, 2], [0, 2], [4, 5], [5, 6], [6, 7], [4, 7], [3, 10], [10, 12], [12, 3], [8, 9],
  [9, 18], [18, 8], [13, 14], [15, 16], [16, 17], [17, 18], [2, 3], [5, 12], [9, 3], [12, 13],
];

const stroke = (c: string, w = 1.6) => ({ stroke: c, strokeWidth: w, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" });

const ICON_PATHS: Record<IconKind, (c: string) => React.ReactNode> = {
  book: (c) => <path d="M4 19.5C4 18.837 4.26339 18.2011 4.73223 17.7322C5.20107 17.2634 5.83696 17 6.5 17H20M4 19.5C4 20.163 4.26339 20.7989 4.73223 21.2678C5.20107 21.7366 5.83696 22 6.5 22H20V5H6.5C5.83696 5 5.20107 5.26339 4.73223 5.73223C4.26339 6.20107 4 6.83696 4 7.5V19.5Z" {...stroke(c)} />,
  graduation: (c) => (<>
    <path d="M12 3L1 9L12 15L23 9L12 3Z" {...stroke(c)} />
    <path d="M3 13V18C3 18.5304 3.21071 19.0391 3.58579 19.4142C3.96086 19.7893 4.46957 20 5 20H19C19.5304 20 20.0391 19.7893 20.4142 19.4142C20.7893 19.0391 21 18.5304 21 18V13" {...stroke(c)} />
  </>),
  pencil: (c) => (<>
    <path d="M12 20h9" {...stroke(c)} />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" {...stroke(c)} />
  </>),
  lightbulb: (c) => <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3 11.2c.6.45 1 1.16 1 1.9V17h4v-.9c0-.74.4-1.45 1-1.9A6 6 0 0 0 12 3Z" {...stroke(c)} />,
  atom: (c) => (<>
    <circle cx={12} cy={12} r={1.6} fill={c} />
    <ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={c} strokeWidth={1.3} fill="none" />
    <ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={c} strokeWidth={1.3} fill="none" transform="rotate(60 12 12)" />
    <ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={c} strokeWidth={1.3} fill="none" transform="rotate(120 12 12)" />
  </>),
  globe: (c) => (<>
    <circle cx={12} cy={12} r={9} stroke={c} strokeWidth={1.6} fill="none" />
    <path d="M3 12h18" stroke={c} strokeWidth={1.4} strokeLinecap="round" />
    <path d="M12 3c2.5 2.5 4 5.5 4 9s-1.5 6.5-4 9c-2.5-2.5-4-5.5-4-9s1.5-6.5 4-9Z" stroke={c} strokeWidth={1.4} fill="none" />
  </>),
  star: (c) => <path d="M12 2.5l2.9 6.6 7.1.6-5.4 4.7 1.7 7-6.3-3.8-6.3 3.8 1.7-7L2 9.7l7.1-.6L12 2.5Z" fill={c} />,
};

const SINE = "cubic-bezier(0.37,0,0.63,1)";
// A triangle-wave loop: ease-in-out-sine, alternate, infinite.
const loop = (name: string, ms: number) => `${name} ${ms}ms ${SINE} infinite alternate`;
// Mobile's loops wait out their delay on every round, not just the first: wait, there, back.
const DIM = "opacity: .55; transform: scale(.92)";
const twinkle = (i: number) => {
  const ms = 1700 + ((i * 421) % 1700), delay = (i * 313) % 2600, round = delay + 2 * ms;
  return {
    animation: `ab-twinkle-${i} ${round}ms ${SINE} infinite`,
    keyframes: `@keyframes ab-twinkle-${i} { 0%, ${(100 * delay / round).toFixed(3)}%, 100% { ${DIM} } ${(100 * (delay + ms) / round).toFixed(3)}% { opacity: 1; transform: scale(1.08) } }`,
  };
};
const TWINKLES = NODES.map((_, i) => twinkle(i));

const KEYFRAMES = `
@keyframes ab-x { from { transform: translateX(calc(-1px * var(--r))) } to { transform: translateX(calc(1px * var(--r))) } }
@keyframes ab-y { 0%, 20%, 100% { transform: translateY(calc(-.6px * var(--r))) } 60% { transform: translateY(calc(.6px * var(--r))) } }
@keyframes ab-orb { from { transform: translate(calc(-1px * var(--r)), calc(.6px * var(--r))) } to { transform: translate(calc(1px * var(--r)), calc(-.6px * var(--r))) } }
@keyframes ab-field { from { transform: translate(-14px, 8px) } to { transform: translate(14px, -8px) } }
.ab-still * { animation-play-state: paused !important }
@media (prefers-reduced-motion: reduce) { .ab-root * { animation-play-state: paused !important } }
${TWINKLES.map((t) => t.keyframes).join("\n")}`;

const SHOOTING = [
  { id: "a", delay: 3000, cycle: 13000, from: { x: -0.06, y: 0.08 }, to: { x: 0.5, y: 0.42 } },
  { id: "b", delay: 9500, cycle: 17000, from: { x: 0.55, y: -0.04 }, to: { x: 1.08, y: 0.5 } },
];
const FLIGHT_MS = 1100;

export default function AmbientBackdrop({ animationEnabled = true }: { animationEnabled?: boolean }) {
  const { colors, isDark } = useTheme();
  const linkColor = isDark ? `${colors.primaryLight}55` : `${colors.secondary}55`;
  const tone = (t: Tone) => colors[t];

  return (
    <div className={`ab-root pointer-events-none absolute inset-0 overflow-hidden ${animationEnabled ? "" : "ab-still"}`} aria-hidden="true">
      <style>{KEYFRAMES + SHOOTING.map((s) => {
        // Opacity follows the eased flight (12% and 82% of the way). One flight per cycle: travel in FLIGHT_MS, then stay hidden until the cycle ends.
        const end = ((FLIGHT_MS / s.cycle) * 100).toFixed(2);
        return `@keyframes ab-shoot-${s.id} { 0% { opacity: 0; transform: translate(calc(var(--app-w) * ${s.from.x}), calc(var(--app-h) * ${s.from.y})) rotate(var(--a)) }
          ${(+end * 0.062).toFixed(2)}% { opacity: 1 } ${(+end * 0.576).toFixed(2)}% { opacity: 1 }
          ${end}% { opacity: 0; transform: translate(calc(var(--app-w) * ${s.to.x}), calc(var(--app-h) * ${s.to.y})) rotate(var(--a)) }
          100% { opacity: 0; transform: translate(calc(var(--app-w) * ${s.to.x}), calc(var(--app-h) * ${s.to.y})) rotate(var(--a)) } }`;
      }).join("\n")}</style>
      <div className="absolute inset-0" style={{ background: colors.background }} />

      <Orb color={colors.primary} opacity={isDark ? 0.3 : 0.22} size="calc(var(--app-max) * 0.9)" left="calc(var(--app-max) * -0.35)" top="calc(var(--app-max) * -0.35)" ms={26000} r={22} />
      <Orb color={colors.secondary} opacity={isDark ? 0.26 : 0.2} size="calc(var(--app-max) * 0.85)" left="calc(var(--app-w) - var(--app-max) * 0.55)" top="calc(var(--app-h) - var(--app-max) * 0.55)" ms={31000} r={24} />

      <div className="absolute inset-0" style={{ animation: loop("ab-field", 20000) }}>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {LINKS.map(([a, b], i) => (
            <line key={i} x1={NODES[a].x} y1={NODES[a].y} x2={NODES[b].x} y2={NODES[b].y}
              stroke={linkColor} strokeWidth={0.35} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {NODES.map((n, i) => {
          const orbitMs = 3600 + ((i * 577) % 2600);
          return (
            <div key={i} className="absolute" style={{ left: `${n.x}%`, top: `${n.y}%`, ["--r" as string]: 5 + (i % 4) * 2, animation: loop("ab-x", orbitMs) }}>
              <div style={{ animation: `ab-y ${orbitMs * 2.5}ms ${SINE} infinite` }}>
                <svg width={n.size} height={n.size} viewBox="0 0 24 24" style={{ display: "block", animation: TWINKLES[i].animation }}>
                  {ICON_PATHS[n.icon](`${tone(n.tone)}${isDark ? "D0" : "A8"}`)}
                </svg>
              </div>
            </div>
          );
        })}
      </div>

      {SHOOTING.map((s, i) => {
        const color = i % 2 === 0 ? colors.primaryLight : colors.secondaryLight;
        const angle = Math.atan2((s.to.y - s.from.y) * window.innerHeight, (s.to.x - s.from.x) * window.innerWidth) * 180 / Math.PI;
        return (
          <svg key={s.id} width={110} height={8} viewBox="0 0 110 8" className="absolute left-0 top-0"
            style={{ ["--a" as string]: `${angle}deg`, opacity: 0, animation: `ab-shoot-${s.id} ${s.cycle}ms cubic-bezier(0.5,1,0.89,1) ${s.delay}ms infinite` }}>
            <defs>
              <linearGradient id={`trail-${s.id}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor={color} stopOpacity={0} />
                <stop offset="1" stopColor={color} stopOpacity={1} />
              </linearGradient>
            </defs>
            <rect x={0} y={3} width={100} height={2} rx={1} fill={`url(#trail-${s.id})`} />
            <circle cx={103} cy={4} r={2.6} fill={color} />
          </svg>
        );
      })}

      <div className="absolute inset-0" style={{ background: colors.background, opacity: isDark ? 0.22 : 0.3 }} />
    </div>
  );
}

function Orb({ color, opacity, size, left, top, ms, r }: { color: string; opacity: number; size: string; left: string; top: string; ms: number; r: number }) {
  const alpha = Math.round(opacity * 255).toString(16).padStart(2, "0");
  return (
    <div className="absolute rounded-full" style={{
      width: size, height: size, left, top, ["--r" as string]: r,
      background: `radial-gradient(circle closest-side, ${color}${alpha}, ${color}00)`,
      animation: loop("ab-orb", ms),
    }} />
  );
}
