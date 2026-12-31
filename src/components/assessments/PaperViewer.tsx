// Port of mobile components/assessments/PaperViewer.tsx: a server-assigned paper shown as a page.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/file-browser/parts";
import { AnnotationLayer, SnapshotArea } from "@/components/file-viewer/AnnotationLayer";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { Ionicons, MaterialCommunityIcons } from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { useViewingSession } from "@/hooks/useViewingSession";
import { API_BASE_URL } from "@/services/api";
import { useCurrentUserId } from "@/utils/currentUser";
import { noteInteraction } from "@/utils/viewing";

/** The paper's image links resolve against the server. */
export const paperPage = (html: string) => `<base href="${new URL(API_BASE_URL).origin}/">${html}`;

export function PaperViewer({ title, html, error, onRetry, onClose, trackingUri = "", headerRight }: {
  title: string;
  /** The paper's page; null while it is being prepared. */
  html: string | null;
  error: string | null; onRetry: () => void; onClose: () => void;
  /** Identifies the paper in progress reports (see paperUri). */
  trackingUri?: string;
  /** Shown at the header's right, e.g. the answer-key toggle. */
  headerRight?: React.ReactNode;
}) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("content");
  // The same pen as the file viewer. Strokes sit on the screen, not the page, so it closes when
  // the page changes (other copy, another paper).
  const [penOn, setPenOn] = useState(false);
  useEffect(() => setPenOn(false), [html]);
  useViewingSession(true, html !== null && !error, useCurrentUserId(), trackingUri, title, "paper");
  // Escape leaves drawing mode before it closes the paper.
  const back = penOn ? () => setPenOn(false) : onClose;
  const ready = !!html && !error;

  // The frame has its own document, so its input reaches the app only through these.
  const onFrameLoad = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    const doc = e.currentTarget.contentDocument;
    for (const event of ["pointerdown", "wheel", "keydown"]) doc?.addEventListener(event, noteInteraction, { passive: true });
    doc?.addEventListener("keydown", (key) => { if (key.key === "Escape") onClose(); });
  };

  return (
    <Sheet label={title} background="#fff" onRequestClose={back}>
      <AnnotationLayer active={penOn} onActiveChange={setPenOn} buttonHidden>
        <div className="h-full" style={{ background: "#fff" }}>
          <div className="shrink-0 flex-row items-center justify-between" style={{ padding: 15, background: "#f8f8f8", borderBottom: "1px solid #eee" }}>
            <button type="button" onClick={onClose} aria-label={t("assessments.close")} className="flex shrink-0" style={{ width: 34, padding: 5 }}>
              <Ionicons name="close" size={24} color="#000" />
            </button>
            {/* Always there (disabled until the page is up), so the header doesn't shift when it loads. */}
            <button type="button" onClick={() => setPenOn(true)} disabled={!ready} aria-label={t("fileViewer:annotate.open")} className="flex shrink-0 flex-row items-center enabled:hover:brightness-110"
              style={{ gap: 4, marginLeft: 6, padding: "6px 10px", borderRadius: 16, background: "#C9A24D", opacity: ready ? 1 : 0.4 }}>
              <MaterialCommunityIcons name="draw" size={16} color="#0B1F45" />
              <ThemedText as="span" type="caption" color="#0B1F45" style={{ fontWeight: 700 }}>{t("fileViewer:annotate.pen")}</ThemedText>
            </button>
            <ThemedText as="h2" type="body" numberOfLines={1} color="#333" style={{ flex: 1, minWidth: 0, margin: "0 12px", textAlign: "center" }}>{title}</ThemedText>
            <div className="shrink-0">{headerRight ?? <div style={{ width: 34, padding: 5 }} />}</div>
          </div>
          {error ? <EmptyState error={error} onRetry={onRetry} />
            : html === null ? <div role="status" className="flex-1 items-center justify-center" style={{ background: colors.background }}><ActivityIndicator size="large" color={colors.primary} /></div>
            : (
              // Snapshot saves the page, not the header above it. No scripts run in the page.
              <SnapshotArea className="min-h-0 flex-1" style={{ background: "#fff" }}>
                <iframe title={title} srcDoc={paperPage(html)} sandbox="allow-same-origin" onLoad={onFrameLoad} className="min-h-0 w-full flex-1" style={{ border: 0, background: "#fff" }} />
              </SnapshotArea>
            )}
        </div>
      </AnnotationLayer>
    </Sheet>
  );
}
