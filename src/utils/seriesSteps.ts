// A lesson split into short clips ships as "Series Step 1 - My Family.mp4", "Series Step 2 - My Family.mp4"…
// The lists show such a series as one file named after the chapter, carrying its clips in `steps`.
// Kept the same in the mobile and desktop apps.
const STEP_NAME = /^series\s+step\s+(\d+)\s*[-\u2010-\u2015]\s*(.+)(\.(?:mp4|mkv))$/i;

type StepFile<T> = { name: string; isDirectory?: boolean; size?: number; steps?: T[] };

/** Replaces the clips of each series (two or more) with one entry, where the first of them stood. */
export function groupSeriesSteps<T extends StepFile<T>>(files: T[]): T[] {
  const series = new Map<string, { step: number; chapter: string; file: T }[]>();
  const keyOf = new Map<T, string>();
  for (const file of files) {
    const match = file.isDirectory ? null : file.name.trim().match(STEP_NAME);
    if (!match) continue;
    const key = match[2].replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
    keyOf.set(file, key);
    series.set(key, [...(series.get(key) ?? []), { step: Number(match[1]), chapter: match[2].trim() + match[3], file }]);
  }
  const shown = new Set<string>();
  return files.flatMap((file) => {
    const key = keyOf.get(file);
    const clips = key === undefined ? undefined : series.get(key);
    if (key === undefined || !clips || clips.length < 2) return [file];
    if (shown.has(key)) return [];
    shown.add(key);
    const sorted = [...clips].sort((a, b) => a.step - b.step);
    const entry: T = { ...sorted[0].file, name: sorted[0].chapter, steps: sorted.map((c) => c.file) };
    if (file.size !== undefined) entry.size = sorted.reduce((sum, c) => sum + (c.file.size ?? 0), 0);
    return [entry];
  });
}

type ProgressRow = {
  contentUri: string; contentName: string; progressPercent: number; isCompleted: number | boolean;
  timeSpentSeconds: number; lastUpdatedAt: string; /** JSON of every clip, { uri, name }, when the row is a clip of a series. */ series?: string | null;
};
export type SeriesProgress = { steps?: { uri: string; name: string }[]; /** The clip to go on with. */ startStep?: number };

/** Replaces the progress rows of a series' clips with one, counted over all its clips, opened or not. */
export function mergeSeriesProgress<T extends ProgressRow>(rows: T[]): (T & SeriesProgress)[] {
  const merged = new Map<string, { steps: { uri: string; name: string }[]; rows: T[] }>();
  const out: (T | { steps: { uri: string; name: string }[]; rows: T[] })[] = [];
  for (const row of rows) {
    if (!row.series) { out.push(row); continue; }
    const steps = JSON.parse(row.series) as { uri: string; name: string }[];
    const entry = merged.get(steps[0].uri);
    if (entry) { entry.rows.push(row); continue; }
    const added = { steps, rows: [row] };
    merged.set(steps[0].uri, added);
    out.push(added);
  }
  return out.map((entry) => {
    if (!("rows" in entry)) return entry;
    const { steps } = entry;
    const at = steps.map((s) => entry.rows.find((r) => r.contentUri === s.uri));
    const open = at.findIndex((r) => !r?.isCompleted);
    // Times are whole seconds: leaving one clip and opening the next often tie, and the later clip is the one left.
    const last = at.reduce((best, r, i) => (r && r.lastUpdatedAt >= (at[best]?.lastUpdatedAt ?? "") ? i : best), 0);
    return {
      ...entry.rows[0],
      contentUri: steps[0].uri,
      contentName: groupSeriesSteps(steps)[0].name,
      progressPercent: at.reduce((sum, r) => sum + (r ? Number(r.progressPercent) : 0), 0) / steps.length,
      isCompleted: open === -1,
      timeSpentSeconds: entry.rows.reduce((sum, r) => sum + Number(r.timeSpentSeconds), 0),
      lastUpdatedAt: at[last]?.lastUpdatedAt ?? entry.rows[0].lastUpdatedAt,
      steps,
      startStep: !at[last]?.isCompleted ? last : last + 1 < steps.length ? last + 1 : Math.max(0, open),
    };
  });
}
