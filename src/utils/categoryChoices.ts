import type { AssignmentCategory, QuestionCount, QuestionType } from '@/services/api';

export interface CategoryChoice {
  key: string;
  /** Null on the "any category" choice, which covers every question, categorised or not. */
  questionType: QuestionType | null;
  /** Absent on the "any category" choice. */
  categoryId?: number;
  count: number;
}

// What a random paper can draw from the given chapters: each category that has
// questions, then one "any category". Counted by category and type
// together, exactly as the API draws them. The admin panel has the same rules in
// src/lib/category-choices.ts.
export function categoryChoices(
  categories: AssignmentCategory[],
  counts: QuestionCount[],
  chapterIds: Set<number>,
): CategoryChoice[] {
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const row of counts) {
    if (!chapterIds.has(row.chapterId)) continue;
    const key = `${row.categoryId}:${row.questionType}`;
    byCategory.set(key, (byCategory.get(key) ?? 0) + row.count);
    total += row.count;
  }
  return [
    ...categories.flatMap(({ id, questionType }) => {
      const count = byCategory.get(`${id}:${questionType}`);
      return count ? [{ key: `category-${id}`, questionType, categoryId: id, count }] : [];
    }),
    ...(total ? [{ key: 'any', questionType: null, count: total }] : []),
  ];
}

// How many questions a row can ask for. Categories draw first, so "any category"
// gets what they leave.
export function availableFor(
  row: { key: string; categoryId?: number },
  rows: { categoryId?: number; quantity: string }[],
  choices: CategoryChoice[],
): number {
  const count = choices.find((choice) => choice.key === row.key)?.count ?? 0;
  if (row.categoryId !== undefined) return count;
  const taken = rows
    .filter((other) => other.categoryId !== undefined)
    .reduce((sum, other) => sum + (Number(other.quantity) || 0), 0);
  return Math.max(0, count - taken);
}

// New rows for the categories just picked, in that order, each starting at a default
// quantity. "Any category" is sized last, since the categories draw first.
export function startingRows(
  picked: CategoryChoice[],
  rows: { categoryId?: number; quantity: string }[],
  choices: CategoryChoice[],
  defaultQuantity = 5,
) {
  const start = (choice: CategoryChoice, all: typeof rows) =>
    String(Math.min(defaultQuantity, Math.max(1, availableFor(choice, all, choices))));
  const added = picked.map((choice) => ({
    key: choice.key, questionType: choice.questionType, categoryId: choice.categoryId, quantity: start(choice, rows),
  }));
  return added.map((row, i) =>
    row.categoryId === undefined ? { ...row, quantity: start(picked[i], [...rows, ...added]) } : row);
}
