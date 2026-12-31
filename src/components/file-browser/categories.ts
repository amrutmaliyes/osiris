import type { FileItem } from '@/native/directory';

// Content names mix "-", "–" and "—" before their numbers; unify them so "… – 2" sorts before "… - 11".
const unifyDashes = (name: string) => name.replace(/[\u2010-\u2015]/g, '-');

/** Natural name order: "2" before "11", dash style ignored. */
export const compareNames = (a: string, b: string) =>
  unifyDashes(a).localeCompare(unifyDashes(b), undefined, { numeric: true, sensitivity: 'base' });

export type Category = {
  id: string;
  name: string;
  icon: string; // Emoji string
  extensions?: string[];
  filenamePattern?: RegExp;
  excludePattern?: RegExp;
};

// Order below is match PRIORITY, not display order (see `categoryOrder` in
// SequentialChNavigation.tsx for what's shown and in what sequence). Every
// category with a `filenamePattern` must come before the catch-all buckets
// (`notes`, `quiz`, `visualmodule`) that share its extensions, or the catch-all
// will claim the file first.
export const categories: Category[] = [
  {
    id: 'lessonplan',
    name: 'Lesson Plan',
    icon: '📋',
    // Requires the literal "_LessonPlan" suffix (case-insensitive — the
    // matcher lowercases filenames first, so casing itself can't be
    // enforced) rather than tolerating "-lesson-plan" or "Lesson Plan".
    filenamePattern: /_lessonplan/i,
    extensions: ['.pdf']
  },
  {
    id: 'mindmap',
    name: 'Mind Map',
    icon: '🧠',
    // Requires the literal "_MindMap" suffix, same reasoning as above.
    filenamePattern: /_mindmap/i,
    extensions: ['.pdf', '.png', '.jpg', '.jpeg', '.mp4']
  },
  {
    id: 'snippet',
    name: 'Snippet',
    icon: '✂️',
    filenamePattern: /snippet/i,
    extensions: ['.mp4']
  },
  {
    id: 'claymation',
    name: 'Claymation',
    icon: '🧱',
    // "animated" was the old category's rule; content also ships as
    // "Claymation" / "ClayMotion", which used to fall through to Visual Module.
    filenamePattern: /(animated|clay[\s_-]*m[ao]tion)/i,
    extensions: ['.mp4', '.gif', '.webp', '.apng', '.lottie']
  },
  {
    id: 'textbooks',
    name: 'Text Books',
    icon: '📚',
    filenamePattern: /textbook/i,
    extensions: ['.pdf']
  },
  {
    id: 'assessments',
    name: 'Assessments',
    icon: '📝',
    filenamePattern: /assessment/i,
    extensions: ['.pdf']
  },
  {
    id: 'exercise',
    name: 'Exercise',
    icon: '💪',
    filenamePattern: /exercise/i,
    extensions: ['.pdf']
  },
  {
    id: 'keypoints',
    name: 'Key Points',
    icon: '⭐',
    filenamePattern: /keypoints/i,
    extensions: ['.pdf']
  },
  {
    id: 'notes',
    name: 'Notes',
    icon: '📓',
    // Defensive backstop — with the ordering above, every other .pdf category
    // already claims its files first, but this keeps `notes` from swallowing
    // them even if the array order ever changes.
    excludePattern: /(keypoints|assessment|textbook|lesson[\s_-]*plan|exercise)/i,
    extensions: ['.pdf']
  },
  {
    id: 'quiz',
    name: 'Quiz',
    icon: '❓',
    extensions: ['.xml']
  },
  {
    id: 'visualmodule',
    name: 'Visual Module',
    icon: '🖼️',
    // Same matching rule the old "Videos" category used below (now
    // disabled) — Visual Module fills that role going forward.
    extensions: ['.mp4'],
    excludePattern: /(animated|clay[\s_-]*m[ao]tion|mind[\s_-]*map|snippet|\.(gif|webp|apng|lottie|pdf|xml))/i
  },

  // --- Disabled for now — kept here for a quick re-enable. Also removed
  // from `categoryOrder` in SequentialChNavigation.tsx, so none of these
  // currently render even if a file happens to match. Their old extension
  // range is now covered by `visualmodule` (was `videos`) and `claymation`
  // (was `animated`) above; `activities`-matching pdfs fall into `notes`. ---
  // {
  //   id: 'activities',
  //   name: 'Activities',
  //   icon: '🎯',
  //   filenamePattern: /activities/i,
  //   extensions: ['.pdf']
  // },
  // {
  //   id: 'videos',
  //   name: 'Videos',
  //   icon: '🎬',
  //   extensions: ['.mp4'],
  //   excludePattern: /(animated|mind[\s_-]*map|visual[\s_-]*module|claymation|snippet|\.(gif|webp|apng|lottie|pdf|xml))/i
  // },
  // {
  //   id: 'animated',
  //   name: 'Animated',
  //   icon: '🎞️',
  //   filenamePattern: /animated/i,
  //   extensions: ['.mp4', '.gif', '.webp', '.apng', '.lottie']
  // },
];

// What's shown, and in what sequence ('learningkit' removed; 'activities'/
// 'videos'/'animated' disabled — see the commented-out entries above).
export const categoryOrder = [
  'lessonplan', 'textbooks', 'mindmap', 'visualmodule', 'claymation', 'snippet',
  'notes', 'assessments', 'quiz', 'exercise', 'keypoints',
];

export const categoryGradients: Record<string, [string, string]> = {
  lessonplan: ['#7986CB', '#9FA8DA'],
  mindmap: ['#FFA726', '#FFB74D'],
  visualmodule: ['#26C6DA', '#4DD0E1'],
  claymation: ['#8D6E63', '#A1887F'],
  snippet: ['#EC407A', '#F06292'],
  textbooks: ['#4ECDC4', '#6EDDD6'],
  notes: ['#95E1D3', '#AAE8DC'],
  assessments: ['#F38181', '#F5A0A0'],
  quiz: ['#AA96DA', '#C5B8E8'],
  exercise: ['#66BB6A', '#81C784'],
  keypoints: ['#FFD93D', '#FFE66D'],
  // Disabled categories — kept for a quick re-enable.
  // animated: ['#FF6B6B', '#FF8E8E'],
  // activities: ['#6BCB77', '#8DD896'],
};

export type ChapterCategory = {
  id: string;
  name: string;
  icon: string;
  files: FileItem[];
  isVirtual: true;
};

/** Buckets a chapter folder's loose files into the non-empty categories, in `categoryOrder`. */
export const groupChapterFiles = (files: FileItem[]): ChapterCategory[] => {
  const buckets: Record<string, FileItem[]> = {};
  files.forEach(file => {
    const fileName = file.name.toLowerCase();
    const fileExt = fileName.split('.').pop() || '';
    const match = categories.find(c =>
      (c.extensions ?? []).some(ext => ext.replace(/^\./, '').toLowerCase() === fileExt) &&
      (!c.filenamePattern || c.filenamePattern.test(fileName)) &&
      (!c.excludePattern || !c.excludePattern.test(fileName))
    );
    if (match) (buckets[match.id] ??= []).push(file);
  });
  return categoryOrder.flatMap(id => {
    const c = categories.find(cat => cat.id === id);
    return c && buckets[id]?.length
      ? [{ id, name: c.name, icon: c.icon, files: buckets[id], isVirtual: true as const }]
      : [];
  });
};
