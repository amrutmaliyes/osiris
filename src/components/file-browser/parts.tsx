// Ports of mobile components/file-browser/{styles, categories, Breadcrumbs, FileListItem,
// EmptyState, RootGreeting, GridSectionHeader, GridFooterHelp, CategoryTabs} plus the shared folder tile.
import React, { useEffect, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { Theme } from "@/constants/theme";
import { useAppTheme } from "@/contexts/ThemeContext";
import { MaterialIcon } from "@/components/ui/Icon";
import { ThemedText } from "@/components/ui/ThemedText";
import type { FileItem } from "@/native/directory";
import { getCurrentUserInfo } from "@/utils/currentUser";
import { fileDisplayName } from "@/utils/fileDisplayName";
import { getFolderImage, hasFolderImage } from "@/utils/folderImages";

export type { FileItem };
// Online items may carry a CMS-hosted imageUrl; offline items never do.
export type BrowserItem = FileItem & { imageUrl?: string | null };

/** Folder grids with this many items or fewer are centered. */
export const MAX_CENTERED_FOLDERS = 5;

export { categories, compareNames, type Category } from "./categories";
import { categories, compareNames, type Category } from "./categories";

export const matchesCategory = (category: Category, fileName: string) => {
  const name = fileName.toLowerCase();
  const ext = name.split(".").pop() || "";
  if (!category.extensions?.some((e) => e.replace(/^\./, "").toLowerCase() === ext)) return false;
  if (category.filenamePattern && !category.filenamePattern.test(name)) return false;
  return !(category.excludePattern && category.excludePattern.test(name));
};

export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return parseFloat((bytes / Math.pow(1024, i)).toFixed(1)) + " " + ["B", "KB", "MB", "GB"][i];
};

export const getClassOrder = (name: string): number => {
  const n = name.toLowerCase().replace(/\s+/g, "");
  if (n.includes("prenursery") || n.includes("pre-nursery")) return 0;
  const m = n.match(/class\s*(\d+)/);
  if (m) { const c = parseInt(m[1], 10); if (c >= 1 && c <= 12) return c; }
  return 1000;
};

/** Folders first; class folders in class order; the rest alphabetical. */
export const sortEntries = <T extends FileItem>(items: T[]) => [...items].sort((a, b) => {
  if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
  if (a.isDirectory && b.isDirectory) {
    const ao = getClassOrder(a.name), bo = getClassOrder(b.name);
    if (ao < 1000 && bo < 1000) return ao - bo;
    if (ao < 1000) return -1;
    if (bo < 1000) return 1;
  }
  return compareNames(a.name, b.name);
});

/** Grid geometry from mobile: up to 5 columns of ≥140dp in (width − 32). */
export const gridLayout = (width: number) => {
  const numColumns = Math.min(5, Math.max(2, Math.floor((width - 32) / 140)));
  return { numColumns, itemWidth: (width - 32 - (numColumns - 1) * 12) / numColumns };
};

export function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState(window.innerWidth);
  // Measured before the first paint: innerWidth ignores the board scale, so it is too wide on big screens.
  useLayoutEffect(() => {
    if (!ref.current) return;
    setW(ref.current.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** `onBack` puts the Back button in the bar rather than its own row, so a short window has room for the tiles. */
export function BreadcrumbBar({ stack, onPress, onBack }: { stack: { uri: string; name: string }[]; onPress: (index: number) => void; onBack?: () => void }) {
  const theme = useAppTheme();
  const { t } = useTranslation("dashboard");
  if (stack.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="flex-row items-center" style={{ padding: 16, borderBottom: `1px solid ${theme.colors.border}`, background: theme.colors.surface }}>
      {onBack && (
        <button type="button" onClick={onBack} className="hover:brightness-125 active:opacity-70"
          style={{ paddingTop: 4, paddingBottom: 4, paddingRight: 16, marginRight: 4, borderRight: `1px solid ${theme.colors.border}` }}>
          <ThemedText as="span" style={{ color: theme.colors.primary, fontWeight: 600 }}>← {t("fileBrowser:back")}</ThemedText>
        </button>
      )}
      <div className="flex-row flex-wrap items-center" style={{ paddingLeft: 16, paddingRight: 16 }}>
        {stack.map((item, index) => (
          <React.Fragment key={`${item.uri}-${index}`}>
            {index > 0 && <MaterialIcon name="chevron-right" size={16} color={theme.colors.secondary} style={{ marginLeft: 8, marginRight: 8 }} />}
            <button type="button" onClick={() => onPress(index)} style={{ paddingTop: 4, paddingBottom: 4 }}
              aria-current={index === stack.length - 1 ? "location" : undefined}>
              <ThemedText as="span" type={index === 0 ? "bodyBold" : "body"} color={theme.colors.primary}>{index === 0 ? t("breadcrumb.home") : item.name}</ThemedText>
            </button>
          </React.Fragment>
        ))}
      </div>
    </nav>
  );
}

export function FileListItem({ isFile, onPress, displayName, showChevron = true }: {
  item?: FileItem; isFile: boolean; onPress: () => void; displayName: string; showChevron?: boolean;
}) {
  const theme = useAppTheme();
  const { colors } = theme;
  return (
    <button type="button" onClick={onPress} className="relative w-full text-left hover:brightness-110 active:opacity-70"
      style={{ padding: 16, background: colors.surface, borderBottom: `0.5px solid ${colors.border}` }} aria-label={isFile ? fileDisplayName(displayName) : displayName}>
      <div className="flex-row items-center">
        <div className="items-center justify-center" style={{ width: 40, height: 40, borderRadius: 8, marginRight: 12, background: isFile ? `${colors.primary}10` : `${colors.warning}10` }}>
          <MaterialIcon name={isFile ? "insert-drive-file" : "folder"} size={24} color={isFile ? colors.primary : colors.warning} />
        </div>
        <div className="flex-1" style={{ marginRight: 8, flexShrink: 1 }}>
          <ThemedText type="body" numberOfLines={1} style={{ fontSize: 18, marginBottom: 2 }}>{isFile ? fileDisplayName(displayName) : displayName}</ThemedText>
        </div>
        {!isFile && showChevron && <MaterialIcon name="chevron-right" size={24} color={colors.primaryLight} />}
      </div>
    </button>
  );
}

export function EmptyState({ error, onRetry, heading, subheading, icon = "folder-open", children }: {
  error?: string | null; onRetry?: () => void; heading?: string; subheading?: string; icon?: string; /** Buttons for what to do next. */ children?: React.ReactNode;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation("fileBrowser");
  const { colors } = theme;
  if (error) {
    return (
      <div role="alert" className="flex-1 items-center justify-center" style={{ padding: 20 }}>
        <MaterialIcon name="error-outline" size={48} color={colors.error} style={{ marginBottom: 16 }} />
        <ThemedText type="body" color={colors.error} style={{ textAlign: "center", marginBottom: 16 }}>{error}</ThemedText>
        {onRetry && (
          <button type="button" onClick={onRetry} className="relative hover:brightness-110" style={{ padding: "10px 20px", borderRadius: 8, background: colors.primary }}>
            <ThemedText as="span" type="button">{t("emptyState.retry")}</ThemedText>
          </button>
        )}
      </div>
    );
  }
  return (
    <div role="status" className="flex-1 items-center justify-center">
      <div className="items-center justify-center" style={{ width: 80, height: 80, borderRadius: 40, marginBottom: 16, background: `${colors.primary}10`, border: `0.5px solid ${colors.primary}20` }}>
        <MaterialIcon name={icon} size={48} color={colors.primary} />
      </div>
      <ThemedText type="subtitle" style={{ marginTop: 16, textAlign: "center", paddingLeft: 32, paddingRight: 32 }}>{heading ?? t("emptyState.defaultHeading")}</ThemedText>
      <ThemedText type="body" style={{ marginTop: 8, textAlign: "center", paddingLeft: 32, paddingRight: 32, opacity: 0.8 }}>{subheading ?? t("emptyState.defaultSubheading")}</ThemedText>
      {children && <div className="flex-row" style={{ gap: 12, marginTop: 24 }}>{children}</div>}
    </div>
  );
}

const timeOfDay = () => { const h = new Date().getHours(); return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"; };

export function RootGreeting() {
  const theme = useAppTheme();
  const { t } = useTranslation("fileBrowser");
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    getCurrentUserInfo().then((info) => { if (!cancelled) setName(info?.name ?? null); }).catch(() => { if (!cancelled) setName(null); });
    return () => { cancelled = true; };
  }, []);
  if (!name) return null;
  const period = timeOfDay();
  return (
    <div className="flex-row items-center" style={{ gap: 8, paddingLeft: theme.spacing.md, paddingRight: theme.spacing.md, paddingTop: theme.spacing.md }}>
      <MaterialIcon name={period === "evening" ? "nights-stay" : "wb-sunny"} size={20} color={theme.colors.primary} />
      <ThemedText as="h2" type="heading2">{t(`greeting.${period}`, { name })}</ThemedText>
    </div>
  );
}

export function GridSectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const theme = useAppTheme();
  return (
    <div style={{ paddingLeft: theme.spacing.md, paddingRight: theme.spacing.md, paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.xxs }}>
      <ThemedText as="h3" type="heading3">{title}</ThemedText>
      {subtitle ? <ThemedText type="caption" style={{ color: theme.colors.textSecondary, marginTop: 2 }}>{subtitle}</ThemedText> : null}
    </div>
  );
}

export function GridFooterHelp() {
  const theme = useAppTheme();
  const navigate = useNavigate();
  const { t } = useTranslation("fileBrowser");
  return (
    <button type="button" onClick={() => navigate("/support")}
      className="flex flex-row items-center justify-center hover:brightness-125 active:opacity-70"
      style={{ gap: 6, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.md, marginTop: theme.spacing.sm, width: "100%" }}>
      <MaterialIcon name="help-outline" size={18} color={theme.colors.textSecondary} />
      <ThemedText as="span" type="caption" style={{ color: theme.colors.textSecondary }}>{t("contactSupport")}</ThemedText>
      <MaterialIcon name="chevron-right" size={18} color={theme.colors.textSecondary} />
    </button>
  );
}

export function CategoryTabs({ selectedCategory = "videos", onCategoryChange }: { selectedCategory: string; onCategoryChange: (c: string) => void }) {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("fileBrowser");
  return (
    <div style={{ paddingTop: 12, paddingBottom: 12, borderBottom: `1px solid ${colors.border}`, background: colors.surface }}>
      <div role="tablist" className="flex-row overflow-x-auto [scrollbar-width:none]" style={{ padding: "4px 12px", gap: 12 }}>
        {categories.map((category) => {
          const isActive = selectedCategory === category.id;
          return (
            <button key={category.id} type="button" role="tab" aria-selected={isActive}
              onClick={() => onCategoryChange(category.id === selectedCategory ? "videos" : category.id)}
              className="relative flex shrink-0 flex-col items-center justify-center hover:brightness-110 active:opacity-80"
              style={{ padding: "12px 14px", borderRadius: 12, minWidth: 90, height: 90, border: `1px solid ${isActive ? colors.primary : colors.border}`, background: isActive ? colors.primary : colors.background, boxShadow: theme.shadows.sm }}>
              <div className="items-center justify-center" style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(0,0,0,0.03)", marginBottom: 6 }}>
                <span style={{ fontSize: 28, lineHeight: "32px" }}>{category.icon}</span>
              </div>
              <span className="truncate" style={{ fontSize: 14, fontWeight: 500, textAlign: "center", marginTop: 4, paddingLeft: 4, paddingRight: 4, minWidth: 60, color: isActive ? colors.background : colors.text }}>
                {t(`categoryNames.${category.id}`, { defaultValue: category.name })}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const FLAT_TILE_SHADOW = "0 6px 10px rgba(0,0,0,0.14), 0 1px 18px rgba(0,0,0,0.12), 0 3px 5px -1px rgba(0,0,0,0.2)";

/** Folder tile: flat artwork for class/subject folders (name baked in), card with label otherwise. */
export function FolderTile({ theme, name, imageUrl, width, marginRight, onPress }: {
  theme: Theme; name: string; imageUrl?: string | null; width: number; marginRight: number; onPress: () => void;
}) {
  const { colors } = theme;
  const flat = hasFolderImage(name) || !!imageUrl;
  const src = imageUrl || getFolderImage(name);
  return (
    <div style={{ width, marginRight, marginBottom: 16 }}>
      <button type="button" onClick={onPress} aria-label={name}
        className="relative flex flex-col items-center hover:brightness-110 active:opacity-70"
        style={flat ? { width: "100%" } : { padding: 14, borderRadius: 10, width: "100%", background: colors.surface, border: `0.5px solid ${colors.border}` }}>
        <div className={flat ? "" : "items-center justify-center"} style={flat
          ? { width: "100%", aspectRatio: "16 / 9", borderRadius: 16, background: colors.surface, boxShadow: FLAT_TILE_SHADOW }
          : { width: "100%", aspectRatio: "16 / 9", borderRadius: 10, padding: 4, marginBottom: 8, minHeight: 0, background: `${colors.warning}10` }}>
          <img src={src} alt="" style={{ width: "100%", height: "100%", borderRadius: flat ? 16 : 8, minHeight: 0, objectFit: flat ? "cover" : "contain" }} />
        </div>
        {!flat && <ThemedText type="body" numberOfLines={2} style={{ textAlign: "center", fontSize: 18, lineHeight: "18px", marginTop: 4 }}>{name}</ThemedText>}
      </button>
    </div>
  );
}

// A file shown as a tile in the folder grid: shared artwork with the document's
// own name written on it, so one image serves every board. The artwork keeps
// its lower third dark for this text.
export function DocumentTile({ theme, name, artwork, width, marginRight, onPress }: {
  theme: Theme; name: string; artwork: string; width: number; marginRight: number; onPress: () => void;
}) {
  const title = fileDisplayName(name);
  return (
    <div style={{ width, marginRight, marginBottom: 16 }}>
      <button type="button" onClick={onPress} aria-label={title} className="flex flex-col items-center hover:brightness-110 active:opacity-70" style={{ width: "100%" }}>
        <div style={{ width: "100%", aspectRatio: "16 / 9", borderRadius: 16, background: theme.colors.surface, boxShadow: FLAT_TILE_SHADOW }}>
          <img src={artwork} alt="" style={{ width: "100%", height: "100%", borderRadius: 16, objectFit: "cover" }} />
          <div className="pointer-events-none items-center" style={{ position: "absolute", left: 8, right: 8, bottom: "10%" }}>
            {/* Serif to match the admin "Table of Contents" covers beside it. */}
            <span style={{
              fontFamily: "serif", fontSize: 14, lineHeight: "18px", letterSpacing: 0.5, color: "#f2f4f8", textAlign: "center",
              textShadow: "0 0 4px rgba(5, 11, 24, 0.8)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
            }}>{title}</span>
          </div>
        </div>
      </button>
    </div>
  );
}
