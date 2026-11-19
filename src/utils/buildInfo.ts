declare const __BUILD_INFO__: { version: string; commit: string; dirty: boolean; builtAt: string | null };

export interface BuildInfo {
  /** e.g. "1.0.0" */
  version: string;
  /** Native versionCode/buildNumber, as a string */
  buildNumber: string;
  /** Short git commit hash the build was made from, or "unknown" */
  commit: string;
  /** Whether the working tree had uncommitted changes at build time */
  dirty: boolean;
  /** ISO timestamp of when app.config.js was evaluated for this build */
  builtAt: string | null;
}

export const getBuildInfo = (): BuildInfo => ({ buildNumber: "unknown", ...__BUILD_INFO__ });

/** e.g. "1.0.0 (a1b2c3d+, build 2026-08-24 18:21)" */
export const formatBuildLabel = (info: BuildInfo): string => {
  const commitPart = info.commit === 'unknown' ? info.commit : `${info.commit}${info.dirty ? '+' : ''}`;
  const datePart = info.builtAt
    ? new Date(info.builtAt).toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'unknown';
  return `${info.version} (${commitPart}, built ${datePart})`;
};

/** e.g. "v1.3 · a1b2c3d+" — short form for an always-on-screen corner badge. */
export const formatCompactBuildLabel = (info: BuildInfo): string => {
  const commitPart = info.commit === 'unknown' ? info.commit : `${info.commit}${info.dirty ? '+' : ''}`;
  return `v${info.version} · ${commitPart}`;
};
