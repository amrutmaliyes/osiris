// Port of mobile components/file-viewer/SnapshotHistory.tsx.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useWidth } from "@/components/file-browser/parts";
import { MaterialCommunityIcons } from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import { appAlert } from "@/platform/alert";
import { logger } from "@/utils/logger";
import { formatDateTime } from "@/utils/formatDate";

const takenAt = (path: string) => {
  const ms = Number(path.match(/snapshot-(\d+)\.png$/)?.[1]);
  return ms ? formatDateTime(ms) : "";
};

const INK = "#E6ECFA";

function Action({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  const color = danger ? "#FF8A8A" : INK;
  return (
    <button type="button" onClick={onPress} className="flex flex-row items-center hover:bg-white/10 active:opacity-70" style={{ gap: 6, padding: "8px 12px", borderRadius: 18, border: "2px solid transparent" }}>
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <span style={{ color, fontSize: 14, fontWeight: 600 }}>{label}</span>
    </button>
  );
}

/** The pen's History: every snapshot saved on this device, to look at again, share or delete. */
export function SnapshotHistory({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("fileViewer");
  const [items, setItems] = useState<string[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const columns = Math.max(2, Math.floor(useWidth(root) / 260));

  // Newest first already.
  useEffect(() => {
    invoke<string[]>("list_snapshots").then(setItems, (error) => {
      logger.warn("Snapshots not listed", { message: String(error) });
      setItems([]);
    });
  }, []);

  // Mobile's share sheet: the picture opens in the system's viewer, to send on from there.
  const share = (path: string) =>
    invoke("open_file_in_system", { path }).catch((error) => logger.warn("Snapshot share failed", { message: String(error) }));

  const remove = (path: string) => appAlert(t("annotate.deleteSnapshot"), undefined, [
    { text: t("annotate.cancel"), style: "cancel" },
    {
      text: t("annotate.delete"), style: "destructive",
      onPress: () => void invoke("delete_snapshot", { path }).then(() => {
        setOpen(null);
        setItems((prev) => prev?.filter((p) => p !== path) ?? null);
      }, (error) => logger.warn("Snapshot not deleted", { message: String(error) })),
    },
  ]);

  return (
    <Sheet label={t("annotate.history")} background="#0B1F45" onRequestClose={open ? () => setOpen(null) : onClose}>
      <div ref={root} className="h-full">
        <div className="shrink-0 flex-row items-center justify-between" style={{ gap: 12, padding: "10px 16px", borderBottom: "1px solid rgba(201,162,77,0.3)" }}>
          {open ? <Action icon="arrow-left" label={t("annotate.back")} onPress={() => setOpen(null)} /> : <Action icon="close" label={t("annotate.close")} onPress={onClose} />}
          <h2 className="min-w-0 flex-1 truncate" style={{ textAlign: "center", color: INK, fontSize: 17, fontWeight: 700 }}>{open ? takenAt(open) : t("annotate.history")}</h2>
          {open && (
            <div className="flex-row" style={{ gap: 8 }}>
              <Action icon="share-variant" label={t("annotate.share")} onPress={() => void share(open)} />
              <Action icon="delete-outline" label={t("annotate.delete")} onPress={() => remove(open)} danger />
            </div>
          )}
        </div>
        {open ? <img src={convertFileSrc(open)} alt={takenAt(open)} className="min-h-0 flex-1" style={{ margin: 12, objectFit: "contain" }} />
          : items?.length === 0 ? (
            <div className="flex-1 items-center justify-center" style={{ gap: 10 }}>
              <MaterialCommunityIcons name="image-off-outline" size={44} color={INK} />
              <p style={{ color: INK, fontSize: 15, opacity: 0.8 }}>{t("annotate.historyEmpty")}</p>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 12, padding: 12 }}>
                {items?.map((path) => (
                  <button key={path} type="button" onClick={() => setOpen(path)} className="hover:bg-white/10" style={{ borderRadius: 12, padding: 6, border: "3px solid transparent", background: "rgba(255,255,255,0.06)" }}>
                    <img src={convertFileSrc(path)} alt="" loading="lazy" style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 8, background: "#000", objectFit: "contain" }} />
                    <span className="block truncate text-left" style={{ color: INK, fontSize: 12, marginTop: 6, opacity: 0.8 }}>{takenAt(path)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
      </div>
    </Sheet>
  );
}
