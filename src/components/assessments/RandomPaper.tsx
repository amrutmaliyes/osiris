// Port of mobile components/assessments/RandomPaper.tsx.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { MaterialIcon } from "@/components/ui/Icon";
import InputField from "@/components/ui/InputField";
import TextArea from "@/components/ui/TextArea";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { appAlert } from "@/platform/alert";
import { type AssignmentCatalog, assignmentService, type GeneratedPaper, getApiErrorCode, type QuestionType } from "@/services/api";
import { availableFor, type CategoryChoice } from "@/utils/categoryChoices";
import { AddCategorySelect, PaperScopeFields, usePaperScope } from "./PaperScope";

type Row = { key: string; questionType: QuestionType | null; categoryId?: number; quantity: string };
const MAX_PER_ROW = 50; // Same cap as POST /assignments/generate.
const DEFAULT_COUNT = 5;

// The app's version of the admin panel's automated paper: the details, who it's
// for (once, for the whole paper), then categories with a number of questions each.
export function RandomPaper({ catalog, dirty, defaultSchoolName, onCreated, onResetError }: {
  catalog: AssignmentCatalog; dirty: React.MutableRefObject<boolean>; defaultSchoolName: string; onCreated: (paper: GeneratedPaper) => void; onResetError: (code: string | undefined) => Promise<boolean>;
}) {
  const { colors, spacing } = useAppTheme();
  const { t } = useTranslation('content');

  const [examName, setExamName] = useState('');
  const [schoolName, setSchoolName] = useState(defaultSchoolName);
  const [duration, setDuration] = useState('');
  const [instructions, setInstructions] = useState('');
  const scope = usePaperScope(catalog);
  const { choices, counted, labelFor, paperChapterIds } = scope;
  const [rows, setRows] = useState<Row[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const edited = !!(examName || duration || instructions || rows.length) || schoolName !== defaultSchoolName || scope.edited;
  useEffect(() => { dirty.current = edited; });

  const maxFor = (row: Pick<Row, 'key' | 'categoryId'>) => Math.min(MAX_PER_ROW, availableFor(row, rows, choices));
  const isValid = (row: Row) => Number(row.quantity) >= 1 && Number(row.quantity) <= maxFor(row);
  const total = rows.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);

  const addRow = (choice: CategoryChoice) => {
    const { questionType, categoryId } = choice;
    const quantity = String(Math.min(DEFAULT_COUNT, Math.max(1, maxFor(choice))));
    setRows((r) => [...r, { key: choice.key, questionType, categoryId, quantity }]);
  };
  const setQuantity = (key: string, quantity: string) =>
    setRows((r) => r.map((row) => (row.key === key ? { ...row, quantity } : row)));

  const generate = async () => {
    setSubmitting(true);
    const result = await assignmentService.generate({
      title: examName.trim(),
      chapterIds: paperChapterIds,
      types: rows.map(({ questionType, categoryId, quantity }) => ({ questionType, categoryId, quantity: Number(quantity) })),
      schoolName: schoolName.trim() || undefined,
      instructions: instructions.trim() || undefined,
      durationMinutes: Number(duration) > 0 ? Math.floor(Number(duration)) : undefined,
    });
    setSubmitting(false);
    if (result.error || !result.data) {
      const code = getApiErrorCode(result.error);
      if (!(await onResetError(code)))
        appAlert.error(t('teacher.failedTitle'), code === 'NO_QUESTIONS' ? t('teacher.noQuestions') : result.error?.message);
      return;
    }
    const { shortfalls, ...paper } = result.data;
    if (!shortfalls.length) return onCreated(paper);
    const lines = shortfalls.map((s) => t('teacher.shortfallLine', {
      type: s.categoryName ?? (s.questionType ? t(`teacher.types.${s.questionType}`) : t('teacher.anyCategory')), found: s.found, requested: s.requested,
    }));
    appAlert.warning(t('teacher.shortfallTitle'), lines.join('\n'), [{ text: 'OK', onPress: () => onCreated(paper) }], { cancelable: false });
  };

  const section = { marginBottom: spacing.lg, gap: spacing.sm };
  const stepper: React.CSSProperties = { width: 36, height: 36, borderRadius: 18, border: `1px solid ${colors.border}` };
  const step = (row: Row, by: number, icon: string, label: string) => (
    <button type="button" aria-label={label} className="flex shrink-0 items-center justify-center hover:brightness-125" style={stepper}
      onClick={() => setQuantity(row.key, String(Math.max(1, Math.min(maxFor(row), (Number(row.quantity) || 0) + by))))}>
      <MaterialIcon name={icon} size={18} color={colors.primary} />
    </button>
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.md, paddingBottom: spacing.xl }}>
      <div className="shrink-0" style={section}>
        <ThemedText as="h2" type="body">{t("teacher.paperDetails")}</ThemedText>
        <InputField label={t("teacher.examName")} value={examName} onChangeText={setExamName} maxLength={200} />
        <InputField label={t("teacher.schoolName")} value={schoolName} onChangeText={setSchoolName} maxLength={200} />
        <InputField label={t("teacher.duration")} value={duration} onChangeText={(v) => setDuration(v.replace(/\D/g, ""))} inputMode="numeric" maxLength={3} />
        <TextArea label={t("teacher.instructions")} value={instructions} onChangeText={setInstructions} maxLength={2000} />
      </div>

      <div className="shrink-0" style={section}>
        <ThemedText as="h2" type="body">{t("teacher.paperFor")}</ThemedText>
        <PaperScopeFields scope={scope} />
      </div>

      <div className="shrink-0" style={section}>
        <ThemedText as="h2" type="body">{t("teacher.categoriesTotal", { count: total })}</ThemedText>
        <ThemedText type="caption" style={{ color: colors.textSecondary }}>{t("teacher.categoriesHint")}</ThemedText>
        {rows.map((row) => {
          const label = labelFor(row);
          const valid = isValid(row);
          return (
            <div key={row.key} className="flex-row items-center" style={{ gap: spacing.sm, padding: "6px 0", borderBottom: `0.5px solid ${colors.border}` }}>
              <div className="min-w-0 flex-1">
                <ThemedText type="body">{label}</ThemedText>
                {counted ? (
                  <ThemedText type="caption" style={{ color: valid ? colors.textSecondary : colors.error }}>{t("teacher.available", { count: availableFor(row, rows, choices) })}</ThemedText>
                ) : !valid && <ThemedText type="caption" style={{ color: colors.error }}>1–{MAX_PER_ROW}</ThemedText>}
              </div>
              {step(row, -1, "remove", `${t("teacher.fewer")}: ${label}`)}
              <input value={row.quantity} onChange={(e) => setQuantity(row.key, e.target.value.replace(/\D/g, ""))} onFocus={(e) => e.target.select()} inputMode="numeric" maxLength={2}
                aria-label={`${t("teacher.questions")}: ${label}`} aria-invalid={!valid || undefined} className="shrink-0 bg-transparent outline-none focus-visible:outline-2"
                style={{ boxSizing: "border-box", width: 48, padding: "6px 0", textAlign: "center", fontSize: 14, fontWeight: 600, borderRadius: 6, border: `1px solid ${valid ? colors.border : colors.error}`, color: colors.text }} />
              {step(row, 1, "add", `${t("teacher.more")}: ${label}`)}
              <button type="button" onClick={() => setRows((r) => r.filter((x) => x.key !== row.key))} aria-label={`${t("teacher.remove")}: ${label}`} className="flex shrink-0 hover:brightness-150" style={{ padding: 6 }}>
                <MaterialIcon name="delete-outline" size={20} color={colors.textSecondary} />
              </button>
            </div>
          );
        })}
        <AddCategorySelect scope={scope} usedKeys={rows.map((row) => row.key)} onAdd={addRow} />
      </div>

      <Button title={t("teacher.generate")} onPress={() => void generate()} loading={submitting}
        disabled={submitting || !examName.trim() || !rows.length || !rows.every(isValid) || !paperChapterIds.length} />
    </div>
  );
}
