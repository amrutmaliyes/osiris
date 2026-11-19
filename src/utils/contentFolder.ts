/**
 * Groups progress by the first folder under the Explore library root.
 * Handles both file paths and Android SAF content:// URIs (document IDs), not raw URI segments.
 */

/**
 * Offline, the folder picked in Settings mirrors the server's tunnel root: one subfolder per
 * tab. Each tab accepts its server folder name or its tab label (case/spacing ignored).
 * Lives here (no imports) so contentSections and the progress grouping can both use it.
 */
export const CONTENT_SECTIONS = {
  content: ['content', 'explore'],
  skills: ['skills', 'coreskills'],
  assessments: ['assessments'],
  overview: ['overview'],
  DigitalLibrary: ['digitallibrary'],
} as const;

export type ContentSection = keyof typeof CONTENT_SECTIONS;

export const normalizeSectionName = (name: string) => name.toLowerCase().replace(/[\s_-]/g, '');

const SECTION_NAMES: ReadonlySet<string> = new Set(Object.values(CONTENT_SECTIONS).flat());

const DOCUMENT_MARKER = "/document/";
const TREE_MARKER = "/tree/";

const stripFileScheme = (pathOrUri: string): string => {
  let s = pathOrUri.trim();
  if (s.toLowerCase().startsWith("file://")) {
    s = s.slice("file://".length);
  }
  try {
    s = decodeURIComponent(s);
  } catch {
    /* ignore */
  }
  return s.replace(/\\/g, "/").replace(/\/+/g, "/");
};

/**
 * Decode Android Storage Access Framework tree/document ID from a content URI.
 * Example: .../document/primary%3ADownload%2FLib%2FClass9%2Fvid.mp4 → primary:Download/Lib/Class9/vid.mp4
 */
export const decodeContentUriDocumentPath = (uri: string): string | null => {
  const u = uri.trim();
  if (!u.toLowerCase().startsWith("content://")) {
    return null;
  }

  let encoded: string | undefined;
  const docIdx = u.indexOf(DOCUMENT_MARKER);
  if (docIdx !== -1) {
    encoded = u.slice(docIdx + DOCUMENT_MARKER.length);
  } else {
    const treeIdx = u.indexOf(TREE_MARKER);
    if (treeIdx !== -1) {
      encoded = u.slice(treeIdx + TREE_MARKER.length);
    }
  }

  if (!encoded) {
    return null;
  }

  encoded = encoded.split("?")[0].split("#")[0];
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
};

/** Canonical path for comparison: SAF document path, or normalized file path. */
const getComparableLibraryPath = (uri: string): string | null => {
  const docPath = decodeContentUriDocumentPath(uri);
  if (docPath) {
    return docPath.replace(/\/+$/, "");
  }
  const plain = stripFileScheme(uri);
  if (!plain) {
    return null;
  }
  return plain.replace(/\/+$/, "");
};

/** Path under the library root (Explore starting folder), preserving casing. */
export const getPathRelativeToContentRoot = (
  contentUri: string,
  contentLibraryRoot: string | null | undefined
): string | null => {
  if (!contentLibraryRoot?.trim()) {
    return null;
  }

  const full = getComparableLibraryPath(contentUri);
  const root = getComparableLibraryPath(contentLibraryRoot);
  if (!full || !root) {
    return null;
  }

  const fullLower = full.toLowerCase();
  const rootLower = root.toLowerCase();

  if (fullLower === rootLower) {
    return "";
  }

  const prefix = `${rootLower}/`;
  if (!fullLower.startsWith(prefix)) {
    return null;
  }

  return full.slice(root.length + 1);
};

/**
 * Online items are recorded as backend stream URLs (…/online-video/stream?path=…&folder=…).
 * Returns "<folder>/<path>", the same shape as an offline path under the content root.
 * Parsed by hand: React Native's URL has no working searchParams.
 */
const getOnlineRelativePath = (uri: string): string | null => {
  if (!/^https?:\/\//i.test(uri)) return null;
  const params = new Map<string, string>();
  for (const pair of (uri.split("?")[1] ?? "").split("#")[0].split("&")) {
    const [key, value = ""] = pair.split("=");
    try {
      params.set(decodeURIComponent(key), decodeURIComponent(value.replace(/\+/g, " ")));
    } catch {
      params.set(key, value);
    }
  }
  const path = params.get("path");
  return path ? `${params.get("folder") || "content"}/${path}` : null;
};

/**
 * Progress groups items by the first real folder they sit in, e.g. the board or class. The
 * tab folder (content, skills, DigitalLibrary…) is skipped, so offline and online items of the
 * same board land in the same group. Loose files and unknown locations go under "Other".
 */
export const getTopFolderUnderContentRoot = (
  contentUri: string,
  contentLibraryRoot: string | null | undefined
): string => {
  const rel = getOnlineRelativePath(contentUri) ?? getPathRelativeToContentRoot(contentUri, contentLibraryRoot);
  if (rel === null) {
    return "Other";
  }

  let segments = rel.split("/").filter(Boolean);
  if (segments.length > 0 && SECTION_NAMES.has(normalizeSectionName(segments[0]))) {
    segments = segments.slice(1);
  }
  // The last segment is the file itself; it needs at least one folder above it.
  if (segments.length < 2) {
    return "Other";
  }

  return segments[0];
};

export const sortFolderLabels = (labels: string[]): string[] =>
  [...labels].sort((a, b) => {
    if (a === "Other") return 1;
    if (b === "Other") return -1;
    return a.localeCompare(b, undefined, { sensitivity: "base" });
  });
