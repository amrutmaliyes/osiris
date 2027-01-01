// Port of mobile components/assessments/PaperScope.tsx.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { compareNames } from "@/components/file-browser/categories";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import type { AssignmentCatalog } from "@/services/api";
import { categoriesForClass } from "@/utils/assessmentClassMapping";
import { categoryChoices, type CategoryChoice } from "@/utils/categoryChoices";
import { AssessmentSelect } from "./AssessmentSelect";

// The steps random and manual papers share: who the paper is for, then the
// categories that have questions for them.

export function usePaperScope(catalog: AssignmentCatalog) {
  const { t } = useTranslation('content');
  const [syllabusId, setSyllabusId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [chapterIds, setChapterIds] = useState<number[]>([]); // Empty = all in scope.

  const scopedChapters = catalog.chapters.filter((c) =>
    (syllabusId === null || c.syllabusId === syllabusId) &&
    (classId === null || c.classId === classId) &&
    (subjectId === null || c.subjectId === subjectId));
  const hasFullScope = syllabusId !== null && classId !== null && subjectId !== null;
  const paperChapterIds = chapterIds.length ? chapterIds : scopedChapters.map((c) => c.id);

  // A server that doesn't send counts yet: offer everything for the class, uncounted.
  const counted = !!catalog.questionCounts;
  const className = catalog.classes.find((c) => c.id === classId)?.name;
  const choices: CategoryChoice[] = catalog.questionCounts
    ? categoryChoices(catalog.categories ?? [], catalog.questionCounts, new Set(paperChapterIds))
    : categoriesForClass(catalog.categories ?? [], className)
        .map(({ id, questionType }) => ({ key: `category-${id}`, questionType, categoryId: id, count: Infinity }));
  const labelFor = ({ categoryId }: { categoryId?: number }) =>
    catalog.categories?.find((c) => c.id === categoryId)?.name ?? t('teacher.anyCategory');
  const changeScope = (set: (value: number | null) => void) => (value: number | string | null) => {
    set(value === null ? null : Number(value));
    setChapterIds([]);
  };

  return {
    catalog, syllabusId, classId, subjectId, chapterIds, setChapterIds,
    selectSyllabus: changeScope(setSyllabusId),
    selectClass: changeScope(setClassId),
    selectSubject: changeScope(setSubjectId),
    edited: syllabusId !== null || classId !== null || subjectId !== null || chapterIds.length > 0,
    scopedChapters, hasFullScope, paperChapterIds, counted, choices, labelFor,
  };
}

export type PaperScope = ReturnType<typeof usePaperScope>;

export function PaperScopeFields({ scope }: { scope: PaperScope }) {
  const { colors, spacing } = useAppTheme();
  const { t } = useTranslation("content");
  const options = (items: { id: number; name: string }[]) =>
    [...items].sort((a, b) => compareNames(a.name, b.name)).map(({ id, name }) => ({ id, label: name }));
  const chip = (key: string | number, label: string, selected: boolean, onPress: () => void) => (
    <button key={key} type="button" aria-pressed={selected} onClick={onPress} className="hover:brightness-125"
      style={{ padding: spacing.sm, borderRadius: 12, border: `1px solid ${selected ? colors.primary : colors.border}`, background: selected ? colors.surface : undefined }}>
      <ThemedText as="span" type="caption">{label}</ThemedText>
    </button>
  );
  const wrap = { gap: spacing.sm };
  return (
    <>
      <div className="flex-row flex-wrap items-center" style={wrap}>
        <AssessmentSelect title={t("teacher.board")} anyLabel={t("teacher.anyBoard")} value={scope.syllabusId} options={options(scope.catalog.syllabi)} onChange={scope.selectSyllabus} />
        <AssessmentSelect title={t("teacher.class")} anyLabel={t("teacher.anyClass")} value={scope.classId} options={options(scope.catalog.classes)} onChange={scope.selectClass} />
        <AssessmentSelect title={t("teacher.subject")} anyLabel={t("teacher.anySubject")} value={scope.subjectId} options={options(scope.catalog.subjects)} onChange={scope.selectSubject} />
      </div>
      {scope.hasFullScope && scope.scopedChapters.length > 0 && (
        <>
          <ThemedText type="caption" style={{ color: colors.textSecondary }}>{t("teacher.chapters")}</ThemedText>
          <div className="flex-row flex-wrap items-center" style={wrap}>
            {chip("all", t("teacher.allChapters"), scope.chapterIds.length === 0, () => scope.setChapterIds([]))}
            {scope.scopedChapters.map((c) => {
              const selected = scope.chapterIds.includes(c.id);
              return chip(c.id, c.name, selected, () => scope.setChapterIds((ids) => (selected ? ids.filter((id) => id !== c.id) : [...ids, c.id])));
            })}
          </div>
        </>
      )}
    </>
  );
}

/** A searchable list of the categories not on the paper yet, with how many questions each has. Adds everything ticked, in the order it was ticked. */
export function AddCategorySelect({ scope, usedKeys, onAdd }: { scope: PaperScope; usedKeys: string[]; onAdd: (choices: CategoryChoice[]) => void }) {
  const { colors } = useAppTheme();
  const { t } = useTranslation("content");
  const unused = scope.choices.filter((choice) => !usedKeys.includes(choice.key));
  if (scope.choices.length === 0) return <ThemedText type="caption" style={{ color: colors.textSecondary }}>{t("teacher.noCategoryQuestions")}</ThemedText>;
  if (unused.length === 0) return null;
  return (
    <div className="flex-row flex-wrap items-center">
      <AssessmentSelect title={t("teacher.addCategory")}
        options={unused.map((c) => ({ id: c.key, label: scope.labelFor(c), count: scope.counted ? c.count : undefined }))}
        multi={{
          confirmLabel: (count) => t("teacher.addCategories", { count }),
          onConfirm: (keys) => onAdd(keys.flatMap((key) => unused.find((c) => c.key === key) ?? [])),
        }} />
    </div>
  );
}
