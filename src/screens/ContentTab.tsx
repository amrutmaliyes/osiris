// Port of mobile app/(tabs)/{explore,Skills,TableOfContents,DigitalLibrary}.tsx — the same screen
// over different folders. Online toggle off: the tab's folder inside the content folder picked in
// Settings. On: the tunnel folder, or a no-internet state when there's no connection.
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useApp } from "@/contexts/AppContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import { EmptyState } from "@/components/file-browser/parts";
import { OnlineFileBrowser } from "@/components/file-browser/browsers";
import { OfflineSectionBrowser } from "@/components/file-browser/OfflineSectionBrowser";
import { onlineViewerFile, useViewer } from "@/components/file-viewer/useViewer";
import { useIsConnected } from "@/hooks/useIsConnected";
import tocDocumentArt from "@/assets/images/toc-document.jpg";

const TABS = {
  content: { heading: "explore.noInternetHeading", subheading: "explore.noInternetSubheading" },
  skills: { heading: "skills.onlineOnlyHeading", subheading: "skills.onlineOnlySubheading" },
  overview: { heading: "tableOfContents.noInternetHeading", subheading: "tableOfContents.noInternetSubheading" },
  DigitalLibrary: { heading: "digitalLibrary.onlineOnlyHeading", subheading: "digitalLibrary.onlineOnlySubheading" },
} as const;
type Folder = keyof typeof TABS;
const RESOLVERS = Object.fromEntries(Object.keys(TABS).map((f) => [f, onlineViewerFile(f)])) as Record<Folder, ReturnType<typeof onlineViewerFile>>;

export default function ContentTab({ folder }: { folder: Folder }) {
  const theme = useAppTheme();
  const { t } = useTranslation("content");
  const { isOnline } = useApp();
  const isConnected = useIsConnected();
  const { key: focusKey } = useLocation(); // remount on every visit so the tab starts at its root
  const { open, viewer } = useViewer(RESOLVERS[folder]);
  return (
    <div className="h-full overflow-hidden" style={{ background: theme.colors.background }}>
      <AmbientBackdrop />
      {!isOnline ? <OfflineSectionBrowser section={folder} />
        : !isConnected ? <EmptyState heading={t(TABS[folder].heading)} subheading={t(TABS[folder].subheading)} icon="wifi-off" />
        : <OnlineFileBrowser key={focusKey} folder={folder} onFilePress={open}
            // Table-of-contents PDFs sit straight inside each board's folder; show
            // them as illustrated tiles rather than a bare list row.
            documentArtwork={folder === "overview" ? tocDocumentArt : undefined} />}
      {viewer}
    </div>
  );
}
