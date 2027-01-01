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
 * An assessment paper isn't a file, so it is recorded as "paper:<board>/<class>/<subject>/<title>".
 * The number keeps two papers with the same title apart.
 */
export const paperUri = (id: number, title: string, folders: (string | undefined)[] = []): string =>
  `paper:${[...folders.filter(Boolean), `${title} #${id}`].map((p) => String(p).replace(/\//g, "-")).join("/")}`;
const getPaperRelativePath = (uri: string): string | null =>
  uri.startsWith("paper:") ? `assessments/${uri.slice("paper:".length)}` : null;

/**
 * Where an item sits in the library, the same offline and online: "content/<board>/<class>/…/<file>".
 * An item outside the content folder becomes "other/<name>", so no path on the device leaves it.
 */
export const getContentSyncPath = (uri: string, contentLibraryRoot: string | null | undefined, name: string): string => {
  const rel = getPaperRelativePath(uri) ?? getOnlineRelativePath(uri) ?? getPathRelativeToContentRoot(uri, contentLibraryRoot);
  const segments = (rel ?? "").split("/").filter(Boolean);
  if (!segments.length) return `other/${name.replace(/\//g, "-") || "Untitled"}`;
  const first = normalizeSectionName(segments[0]);
  const section = Object.entries(CONTENT_SECTIONS).find(([, names]) => (names as readonly string[]).includes(first));
  if (segments.length > 1 && section) return [section[0], ...segments.slice(1)].join("/");
  return ["content", ...segments].join("/");
};

export type ContentSyncRow = {
  uri: string;
  name: string;
  type: string;
  progressPercent: number;
  isCompleted: number;
  lastPosition: number | null;
  totalUnits: number | null;
  secondsSpent: number;
  completedAt: string | null;
  updatedAt: string;
  /** Server id of the teacher or student, null when nobody was signed in. */
  personId: number | null;
  /** How many clips the step series has, null when the item isn't a clip of one. */
  seriesSteps: number | null;
};

/**
 * One entry per item and person: the offline and online copies, and every shared login on the
 * device, are the same item to the server. `changedSince` limits which items come back, but their totals use every row,
 * so pass all rows. Oldest change first, so the caller can move its cursor batch by batch.
 */
export const mergeContentRows = (
  rows: ContentSyncRow[],
  contentLibraryRoot: string | null | undefined,
  changedSince: string | null
): (ContentSyncRow & { path: string })[] => {
  const byPath = new Map<string, ContentSyncRow & { path: string }>();
  for (const row of rows) {
    const path = getContentSyncPath(row.uri, contentLibraryRoot, row.name);
    const key = `${row.personId ?? 0}|${path.toLowerCase()}`;
    const seen = byPath.get(key);
    if (!seen) {
      byPath.set(key, { ...row, path });
      continue;
    }
    const latest = row.updatedAt >= seen.updatedAt ? row : seen;
    byPath.set(key, {
      ...latest,
      path: seen.path,
      progressPercent: Math.max(seen.progressPercent, row.progressPercent),
      isCompleted: Math.max(seen.isCompleted, row.isCompleted),
      secondsSpent: seen.secondsSpent + row.secondsSpent,
      completedAt: [seen.completedAt, row.completedAt].filter((v): v is string => !!v).sort()[0] ?? null,
    });
  }
  return [...byPath.values()]
    .filter((r) => changedSince === null || r.updatedAt >= changedSince)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0));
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
  const rel = getPaperRelativePath(contentUri) ?? getOnlineRelativePath(contentUri) ?? getPathRelativeToContentRoot(contentUri, contentLibraryRoot);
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
