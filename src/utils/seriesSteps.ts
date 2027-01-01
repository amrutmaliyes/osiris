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
