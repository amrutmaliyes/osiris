// Port of mobile components/progress/SyncDialog.tsx.
import { useTranslation } from "react-i18next";
import Modal from "@/components/ui/Modal";
import { useAppTheme } from "@/contexts/ThemeContext";
import { useKeepAwake } from "@/hooks/useKeepAwake";

function Body({ percent }: { percent: number }) {
  useKeepAwake(); // a sleeping computer would cut the upload off
  const { t } = useTranslation("progress");
  const { colors } = useAppTheme();
  return (
    <div className="w-full" style={{ maxWidth: 460, borderRadius: 16, border: `1px solid ${colors.border}`, padding: 24, gap: 12, background: colors.surface }}>
      <h2 id="sync-title" style={{ fontSize: 20, fontWeight: 700, color: colors.text }}>{t("sync.syncing")}</h2>
      <p style={{ fontSize: 15, lineHeight: "22px", color: colors.textSecondary }}>{t("sync.keepOpen")}</p>
      <div role="progressbar" aria-labelledby="sync-title" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="overflow-hidden" style={{ height: 12, borderRadius: 6, marginTop: 4, background: colors.border }}>
        <div style={{ height: "100%", borderRadius: 6, background: colors.primary, width: `${percent}%` }} />
      </div>
      <p style={{ fontSize: 16, fontWeight: 700, textAlign: "center", fontVariantNumeric: "tabular-nums", color: colors.text }}>{percent}%</p>
    </div>
  );
}

/** Covers the whole app while activity is being sent. It can't be dismissed, not even with Escape. */
export default function SyncDialog({ visible, percent }: { visible: boolean; percent: number }) {
  return <Modal visible={visible} onRequestClose={() => {}} labelledBy="sync-title" overlay="rgba(0,0,0,0.65)"><Body percent={percent} /></Modal>;
}
