// Mobile's player controls (pb_exo_styled_player_control_view.xml), drawn over the video. The `›`
// overflow is empty on a phone, which has volume keys; here it holds the volume.
import { forwardRef, useEffect, useReducer, useState, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Ionicons, MaterialCommunityIcons, MaterialIcons } from "@/components/ui/Icon";
import type { SeriesControls } from "./VideoPlayer";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
const EVENTS = ["play", "pause", "timeupdate", "seeking", "durationchange", "progress", "ratechange", "volumechange", "ended"];

const clock = (s: number) => {
  const n = Number.isFinite(s) ? Math.round(s) : 0;
  const two = (v: number) => String(v).padStart(2, "0");
  return `${n >= 3600 ? `${Math.floor(n / 3600)}:` : ""}${two(Math.floor(n / 60) % 60)}:${two(n % 60)}`;
};

type Props = {
  video: RefObject<HTMLVideoElement | null>;
  hidden: boolean;
  /** Loading: only the bottom bar shows, so Back still works. */
  busy: boolean;
  onUse: () => void;
  onClose?: () => void;
  series?: SeriesControls;
};

const VideoControls = forwardRef<HTMLDivElement, Props>(({ video, hidden, busy, onUse, onClose, series }, ref) => {
  const { t } = useTranslation("fileViewer");
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [menu, setMenu] = useState<"settings" | "speed" | "audio" | null>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    EVENTS.forEach((e) => v.addEventListener(e, redraw));
    redraw();
    return () => EVENTS.forEach((e) => v.removeEventListener(e, redraw));
  }, [video]);

  const v = video.current;
  const at = v?.currentTime ?? 0;
  const total = v && Number.isFinite(v.duration) ? v.duration : 0;
  const paused = v?.paused ?? true;
  const rate = v?.playbackRate ?? 1;
  const loaded = v?.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
  const pct = (s: number) => `${total ? Math.min(100, (s / total) * 100) : 0}%`;
  const speedName = (s: number) => (s === 1 ? t("video.normal") : `${s}x`);
  const seek = (to: number) => { if (v && total) v.currentTime = Math.min(total, Math.max(0, to)); };
  const toggle = () => { if (v) { if (v.paused) void v.play(); else v.pause(); } };

  const button = (label: string, onClick: () => void, icon: ReactNode, size: number, props: { disabled?: boolean; expanded?: boolean } = {}) => (
    <button type="button" aria-label={label} title={label} disabled={props.disabled} aria-expanded={props.expanded}
      onClick={() => { onClick(); onUse(); }} className="items-center justify-center" style={{ display: "flex", position: "relative", width: size, height: size, flexShrink: 0, opacity: props.disabled ? 0.33 : 1 }}>{icon}</button>
  );
  const skip = (label: string, by: number, mirrored: boolean) => button(label, () => seek(at + by), <>
    <span style={{ display: "flex", transform: mirrored ? "scaleX(-1)" : undefined }}><MaterialIcons name="replay" size={36} color="#fff" /></span>
    <span aria-hidden className="absolute" style={{ left: 0, right: 0, top: 27, textAlign: "center", color: "#fff", fontSize: 10, lineHeight: "12px", fontWeight: 700 }}>{Math.abs(by)}</span>
  </>, 62);
  const row = (key: string, content: ReactNode, onClick: () => void, checked?: boolean) => (
    <button key={key} type="button" role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} onClick={() => { onClick(); onUse(); }}
      className="flex flex-row items-center hover:bg-white/10" style={{ height: 52, width: "100%", textAlign: "left", color: "#fff", fontSize: 14 }}>
      {checked !== undefined && <span style={{ width: 40, display: "flex", justifyContent: "center" }}>{checked && <MaterialCommunityIcons name="check" size={24} color="#fff" />}</span>}
      {content}
    </button>
  );
  const setting = (icon: string, name: string, value: string) => <>
    <span style={{ width: 42, display: "flex", justifyContent: "center" }}><MaterialCommunityIcons name={icon} size={24} color="#fff" /></span>
    <span style={{ display: "flex", flexDirection: "column" }}>
      <span style={{ fontSize: 14, lineHeight: "18px" }}>{name}</span>
      <span style={{ fontSize: 12, lineHeight: "16px", opacity: 0.7 }}>{value}</span>
    </span>
  </>;

  return (
    <div ref={ref} className="absolute inset-0" onKeyDown={(e) => {
      if (e.key === "Escape" && menu) { e.stopPropagation(); setMenu(null); }
    }} style={{ zIndex: 16, pointerEvents: "none", opacity: hidden ? 0 : 1, visibility: hidden ? "hidden" : "visible", transition: "opacity 250ms, visibility 250ms" }}>
      {!busy && <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.6)" }} />}
      {!busy && (
        <div className="absolute flex-row items-center" style={{ left: "50%", top: "50%", transform: "translate(-50%, -50%)", pointerEvents: hidden ? "none" : "auto" }}>
          {button(t(series?.onPrevious ? "video.previous" : "video.restart"), series?.onPrevious ?? (() => seek(0)), <MaterialCommunityIcons name="skip-previous" size={48} color="#fff" />, 62)}
          {skip(t("video.rewind"), -5, false)}
          {button(t(paused ? "video.play" : "video.pause"), toggle, <MaterialCommunityIcons name={paused ? "play-circle" : "pause-circle"} size={48} color="#fff" />, 62)}
          {skip(t("video.forward"), 15, true)}
          {series?.onEnd ? (
            <button type="button" onClick={series.onEnd} className="items-center justify-center" style={{ display: "flex", minWidth: 62, height: 62, padding: "0 12px", color: "#fff", fontSize: 18, fontWeight: 700 }}>{t("video.end")}</button>
          ) : button(t("video.next"), () => series?.onNext?.(), <MaterialCommunityIcons name="skip-next" size={48} color="#fff" />, 62, { disabled: !series?.onNext })}
        </div>
      )}

      <div className="absolute flex-row items-center justify-between" style={{ left: 0, right: 0, bottom: 0, height: 60, background: "rgba(0,0,0,0.69)", pointerEvents: hidden ? "none" : "auto" }}>
        {more ? <span /> : (
          <p style={{ paddingLeft: 14, color: "#fff", fontSize: 14, fontWeight: 700 }}>
            {clock(at)}<span style={{ opacity: 0.7, fontWeight: 500 }}>{"\u2002·\u2002"}{clock(total)}</span>
          </p>
        )}
        <div className="flex-row items-center">
          {more ? <>
            {button(t("video.less"), () => setMore(false), <MaterialCommunityIcons name="chevron-left" size={24} color="#fff" />, 52, { expanded: true })}
            {button(t(v?.muted ? "video.unmute" : "video.mute"), () => { if (v) v.muted = !v.muted; }, <MaterialCommunityIcons name={v?.muted || v?.volume === 0 ? "volume-off" : "volume-high"} size={24} color="#fff" />, 40)}
            <input type="range" aria-label={t("video.more")} min={0} max={1} step={0.05} value={v?.muted ? 0 : v?.volume ?? 1} className="video-range" style={{ width: 120, marginRight: 14, "--fill": `${(v?.muted ? 0 : v?.volume ?? 1) * 100}%` } as React.CSSProperties}
              onChange={(e) => { if (v) { v.muted = false; v.volume = Number(e.target.value); } onUse(); }} />
          </> : <>
            {onClose && (
              <button type="button" onClick={onClose} aria-label={t("video.goBack")} className="flex flex-row items-center" style={{ padding: "6px 10px 6px 6px" }}>
                <Ionicons name="arrow-back" size={18} color="#fff" />
                <span style={{ color: "#fff", fontSize: 12, fontWeight: 700, marginLeft: 5 }}>{t("video.back")}</span>
              </button>
            )}
            {button(t("video.settings"), () => setMenu(menu ? null : "settings"), <MaterialCommunityIcons name="cog" size={24} color="#fff" />, 52, { expanded: !!menu })}
            {button(t("video.more"), () => { setMenu(null); setMore(true); }, <MaterialCommunityIcons name="chevron-right" size={24} color="#fff" />, 52, { expanded: false })}
          </>}
        </div>
      </div>

      <input type="range" aria-label={t("video.seek")} aria-valuetext={`${clock(at)} / ${clock(total)}`} min={0} max={total || 1} step={0.1} value={at} disabled={!total}
        onChange={(e) => { seek(Number(e.target.value)); redraw(); onUse(); }} className="video-range absolute"
        style={{ left: 7, right: 7, bottom: 49, width: "auto", pointerEvents: hidden ? "none" : "auto", "--fill": pct(at), "--loaded": pct(Math.max(at, loaded)) } as React.CSSProperties} />

      {menu && <>
        <div className="absolute inset-0" style={{ pointerEvents: "auto" }} onClick={() => setMenu(null)} />
        <div role="menu" aria-label={t("video.settings")} className="absolute" style={{ right: 0, bottom: 14, width: 150, maxHeight: "calc(100% - 28px)", overflowY: "auto", background: "rgba(0,0,0,0.8)", pointerEvents: "auto" }}>
          {menu === "settings" && row("speed", setting("play-speed", t("video.speed"), speedName(rate)), () => setMenu("speed"))}
          {menu === "settings" && row("audio", setting("speaker", t("video.audio"), t("video.auto")), () => setMenu("audio"))}
          {menu === "speed" && SPEEDS.map((s) => row(String(s), speedName(s), () => { if (v) v.playbackRate = s; setMenu(null); }, s === rate))}
          {/* ponytail: lessons have one sound track; list v.audioTracks here if that changes. */}
          {menu === "audio" && row("auto", t("video.auto"), () => setMenu(null), true)}
        </div>
      </>}
    </div>
  );
});
VideoControls.displayName = "VideoControls";
export default VideoControls;
