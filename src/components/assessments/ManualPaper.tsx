// Port of mobile components/assessments/ManualPaper.tsx.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWidth } from "@/components/file-browser/parts";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import Button from "@/components/ui/Button";
import { MaterialIcon } from "@/components/ui/Icon";
import InputField from "@/components/ui/InputField";
import TextArea from "@/components/ui/TextArea";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { appAlert } from "@/platform/alert";
import {
  type AssignmentCatalog, assignmentService, type BankQuestion, type GeneratedPaper, getApiErrorCode, type QuestionSearch, type QuestionType,
} from "@/services/api";
import type { CategoryChoice } from "@/utils/categoryChoices";
import { SearchBox } from "./AssessmentSelect";
import { AddCategorySelect, PaperScopeFields, usePaperScope } from "./PaperScope";

type Section = { key: string; questionType: QuestionType | null; categoryId?: number; title: string };
type Picked = { question: BankQuestion; sectionKey: string; marks: string };
const PAGE_SIZE = 20;
type Results = { base: string; request: string; items: BankQuestion[]; hasMore: boolean; failed?: boolean };

// The same steps as a random paper (RandomPaper): details, who it's for, then
// categories. Here each category's questions are picked by hand, not drawn.
// The paper is built on the device and saved in one request when finalized.
export function ManualPaper({ catalog, dirty, defaultSchoolName, onCreated, onCancel, onResetError }: {
  catalog: AssignmentCatalog; dirty: React.MutableRefObject<boolean>; defaultSchoolName: string; onCreated: (paper: GeneratedPaper) => void; onCancel: () => void;
  onResetError: (code: string | undefined) => Promise<boolean>;
}) {
  const { colors, spacing } = useAppTheme();
  const { t } = useTranslation('content');
  const typeLabel = (type: QuestionType) => t(`teacher.types.${type}`);
  // Wide windows get the admin page's two columns; narrow ones stack the cards.
  const root = useRef<HTMLDivElement>(null);
  const width = useWidth(root);
  const wide = width >= 900;
  const pair: React.CSSProperties = { flexDirection: wide ? "row" : "column", gap: spacing.md };

  // ── Exam Details ──
  const [title, setTitle] = useState('');
  const [schoolName, setSchoolName] = useState(defaultSchoolName);
  const [duration, setDuration] = useState('');
  const [instructions, setInstructions] = useState('');

  // ── Who it's for, and categories: each one is a section ──
  const scope = usePaperScope(catalog);
  const [sections, setSections] = useState<Section[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // ── Find Questions ──
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [paging, setPaging] = useState({ base: '', offset: 0 });
  const [results, setResults] = useState<Results | null>(null);

  // ── Selected ──
  const [picked, setPicked] = useState<Picked[]>([]);
  const [finalizing, setFinalizing] = useState(false);
  const edited = !!(title || duration || instructions || sections.length) || schoolName !== defaultSchoolName || scope.edited;
  useEffect(() => { dirty.current = edited; });

  // The active category's questions, for who the paper is for.
  const active = sections.find((s) => s.key === activeKey);
  const filters: QuestionSearch | null = active ? {
    questionType: active.questionType ?? undefined,
    categoryId: active.categoryId,
    syllabusId: scope.syllabusId ?? undefined,
    classId: scope.classId ?? undefined,
    subjectId: scope.subjectId ?? undefined,
    chapterIds: scope.chapterIds.length ? scope.chapterIds.join(',') : undefined,
    search: search.trim() || undefined,
  } : null;
  const base = JSON.stringify(filters);
  // A page belongs to the filters it was reached with; any change starts at the first page.
  const offset = paging.base === base ? paging.offset : 0;
  // `attempt` makes a retry a new request.
  const request = filters ? JSON.stringify({ attempt, base, filters: { ...filters, limit: PAGE_SIZE, offset } }) : '';

  useEffect(() => {
    if (!request) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const { base, filters } = JSON.parse(request);
      const result = await assignmentService.questions(filters);
      if (stale) return;
      if (result.error || !result.data) {
        setResults({ base, request, items: [], hasMore: false, failed: true });
        if (!(await onResetError(getApiErrorCode(result.error)))) appAlert.error(t('teacher.searchFailed'), result.error?.message);
        return;
      }
      const { items, hasMore } = result.data;
      // Servers that predate `limit` send more than a page.
      setResults({ base, request, items: items.slice(0, PAGE_SIZE), hasMore: hasMore || items.length > PAGE_SIZE });
    }, offset ? 0 : 300);
    return () => { stale = true; clearTimeout(timer); };
    // Only a changed request searches again; t and onResetError change on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const loading = results?.request !== request;
  // The current page stays up, dimmed, while the next one loads.
  const shown = results?.base === base && !(loading && results.failed) ? results : null;
  const turnPage = (by: number) => {
    if (!loading) setPaging({ base, offset: Math.max(0, offset + by * PAGE_SIZE) });
  };
  const pickedIds = useMemo(() => new Set(picked.map((p) => p.question.id)), [picked]);
  const notYetAdded = (shown?.items ?? []).filter((q) => !pickedIds.has(q.id));
  const marksOf = (p: Picked) => (Number(p.marks) > 0 ? Number(p.marks) : p.question.marks);
  const totalMarks = picked.reduce((sum, p) => sum + marksOf(p), 0);

  const selectSection = (key: string | null) => {
    setActiveKey(key);
    setSearch('');
  };
  const addSections = (choices: CategoryChoice[]) => {
    setSections((s) => [
      ...s,
      ...choices.map((choice) => ({
        key: choice.key, questionType: choice.questionType, categoryId: choice.categoryId, title: scope.labelFor(choice),
      })),
    ]);
    selectSection(choices[0].key);
  };
  // Its questions go with it.
  const removeSection = (key: string) => {
    const rest = sections.filter((s) => s.key !== key);
    setSections(rest);
    setPicked((p) => p.filter((x) => x.sectionKey !== key));
    if (activeKey === key) selectSection(rest[0]?.key ?? null);
  };

  const add = (questions: BankQuestion[]) => {
    if (!active) return;
    setPicked((p) => [
      ...p,
      ...questions.filter((q) => !pickedIds.has(q.id)).map((q) => ({ question: q, sectionKey: active.key, marks: '' })),
    ]);
  };
  const remove = (id: number) => setPicked((p) => p.filter((x) => x.question.id !== id));
  const setMarks = (id: number, marks: string) =>
    setPicked((p) => p.map((x) => (x.question.id === id ? { ...x, marks: marks.replace(/[^\d.]/g, '') } : x)));

  const finalize = async () => {
    if (!title.trim()) return appAlert.error(t('teacher.failedTitle'), t('teacher.examNameRequired'));
    setFinalizing(true);
    const result = await assignmentService.createManual({
      title: title.trim(),
      schoolName: schoolName.trim() || undefined,
      instructions: instructions.trim() || undefined,
      durationMinutes: Number(duration) > 0 ? Math.floor(Number(duration)) : undefined,
      // The server heads an "any category" section itself, as it does on a random paper.
      sections: sections.map((s) => ({ questionType: s.questionType, title: s.questionType ? s.title : undefined })),
      // Grouped by section, like the Selected card shows them.
      items: sections.flatMap((s, section) =>
        picked.filter((p) => p.sectionKey === s.key).map((p) => ({
          questionId: p.question.id,
          section,
          marks: Number(p.marks) > 0 ? Number(p.marks) : undefined,
        })),
      ),
    });
    setFinalizing(false);
    if (result.error || !result.data) {
      if (!(await onResetError(getApiErrorCode(result.error)))) appAlert.error(t('teacher.failedTitle'), result.error?.message);
      return;
    }
    onCreated(result.data);
  };

  const muted = { color: colors.textSecondary };
  const field: React.CSSProperties = wide ? { flex: 1, minWidth: 0 } : {};
  const card = (heading: string, description: string | null, children: React.ReactNode, half = false) => (
    <section className="shrink-0" style={{ padding: spacing.md, borderRadius: 12, border: `0.5px solid ${colors.border}`, background: colors.surface, ...(half && wide ? { flex: 1, minWidth: 0 } : {}) }}>
      <ThemedText as="h2" type="heading3" style={{ fontWeight: 600 }}>{heading}</ThemedText>
      {description && <ThemedText type="caption" style={muted}>{description}</ThemedText>}
      <div style={{ marginTop: spacing.md, gap: spacing.sm }}>{children}</div>
    </section>
  );
  const iconButton = (label: string, onPress: () => void) => (
    <button type="button" onClick={onPress} aria-label={label} className="flex shrink-0 hover:brightness-150" style={{ padding: 4 }}>
      <MaterialIcon name="delete-outline" size={20} color={colors.textSecondary} />
    </button>
  );

  const pickedRow = (p: Picked) => (
    <div key={p.question.id} className="flex-row items-center" style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: 8, border: `0.5px solid ${colors.border}` }}>
      <ThemedText type="body" style={{ flex: 1, minWidth: 0 }}>{p.question.questionText}</ThemedText>
      <input value={p.marks} placeholder={String(p.question.marks)} onChange={(e) => setMarks(p.question.id, e.target.value)} inputMode="decimal" maxLength={5} aria-label={t("teacher.marksLabel")}
        className="shrink-0 bg-transparent outline-none placeholder:text-[var(--color-text-secondary)] focus-visible:outline-2"
        style={{ boxSizing: "border-box", width: 56, padding: "4px 8px", borderRadius: 6, border: `1px solid ${colors.border}`, color: colors.text, textAlign: "center", fontSize: 14 }} />
      {iconButton(t("teacher.remove"), () => remove(p.question.id))}
    </div>
  );

  return (
    <div ref={root} className="min-h-0 flex-1">
      <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl }}>
        {card(t("teacher.examDetails"), t("teacher.examDetailsHint"), (
          <>
            <div style={pair}>
              <InputField label={t("teacher.examName")} value={title} onChangeText={setTitle} maxLength={200} containerStyle={field} />
              <InputField label={t("teacher.schoolName")} value={schoolName} onChangeText={setSchoolName} maxLength={200} containerStyle={field} />
            </div>
            <div style={pair}>
              <InputField label={t("teacher.duration")} value={duration} onChangeText={(v) => setDuration(v.replace(/\D/g, ""))} inputMode="numeric" maxLength={3} containerStyle={field} />
              {wide && <div className="flex-1" />}
            </div>
            <TextArea label={t("teacher.instructions")} value={instructions} onChangeText={setInstructions} maxLength={2000} />
          </>
        ))}

        {card(t("teacher.paperFor"), null, <PaperScopeFields scope={scope} />)}

        {card(t("teacher.categoriesTotal", { count: picked.length }), t("teacher.categoriesHint"), (
          <>
            {sections.map((s) => {
              const selected = s.key === activeKey;
              return (
                <div key={s.key} className="flex-row items-center" style={{ gap: spacing.sm, padding: spacing.sm, borderRadius: 8, border: `1px solid ${selected ? colors.primary : colors.border}`, background: selected ? colors.background : undefined }}>
                  <button type="button" onClick={() => selectSection(s.key)} aria-pressed={selected} className="flex min-w-0 flex-1 flex-col text-left">
                    <ThemedText as="span" type="body">{s.title}</ThemedText>
                    {scope.counted && <ThemedText as="span" type="caption" style={muted}>{t("teacher.available", { count: scope.choices.find((c) => c.key === s.key)?.count ?? 0 })}</ThemedText>}
                  </button>
                  <ThemedText type="bodyBold" aria-label={`${t("teacher.questions")}: ${s.title}`}>{picked.filter((p) => p.sectionKey === s.key).length}</ThemedText>
                  {iconButton(`${t("teacher.remove")}: ${s.title}`, () => removeSection(s.key))}
                </div>
              );
            })}
            {sections.length > 0 && <ThemedText type="caption" style={muted}>{t("teacher.categoryTapHint")}</ThemedText>}
            <AddCategorySelect scope={scope} usedKeys={sections.map((s) => s.key)} onAdd={addSections} />
          </>
        ))}

        {active && (
          <div className="shrink-0" style={{ ...pair, alignItems: wide ? "flex-start" : undefined }}>
            {card(t("teacher.findQuestions"), active.title, (
              <>
                <SearchBox value={search} onChange={setSearch} />
                {notYetAdded.length > 0 && <Button title={t("teacher.addAll", { count: notYetAdded.length })} onPress={() => add(notYetAdded)} size="small" variant="outline" fullWidth={false} />}
                {/* A new page starts at its top. */}
                <div key={results?.request} aria-busy={loading || undefined} className="overflow-y-auto"
                  style={{ borderRadius: 8, border: `0.5px solid ${colors.border}`, maxHeight: "min(480px, calc(var(--app-h) * 0.5))", opacity: loading && shown ? 0.5 : 1 }}>
                  {!shown ? <div className="items-center" style={{ padding: spacing.md }}><ActivityIndicator color={colors.primary} /></div>
                    : shown.failed ? <div style={{ padding: spacing.md }}><Button title={t("common:retry")} onPress={() => setAttempt((n) => n + 1)} size="small" variant="outline" /></div>
                    : !shown.items.length ? <ThemedText type="caption" style={{ ...muted, textAlign: "center", padding: spacing.md }}>{t("teacher.noResults")}</ThemedText>
                    : shown.items.map((q, i) => {
                      const added = pickedIds.has(q.id);
                      return (
                        <div key={q.id} className="shrink-0 flex-row items-start" style={{ gap: spacing.sm, padding: spacing.sm, borderTop: i > 0 ? `0.5px solid ${colors.border}` : undefined }}>
                          <div className="min-w-0 flex-1">
                            <div className="self-start" style={{ padding: "2px 8px", borderRadius: 10, background: colors.border, marginBottom: 4 }}>
                              <ThemedText type="caption" style={{ color: colors.text }}>{q.categoryName ?? typeLabel(q.questionType)}</ThemedText>
                            </div>
                            <ThemedText type="body">{q.questionText}</ThemedText>
                            <ThemedText type="caption" style={{ ...muted, whiteSpace: "pre-wrap" }}>{[t("assessments.marks", { count: q.marks }), q.chapterName].join("  ·  ")}</ThemedText>
                          </div>
                          <Button title={added ? t("teacher.added") : t("teacher.add")} onPress={() => add([q])} disabled={added} size="small" variant={added ? "text" : "outline"} fullWidth={false} />
                        </div>
                      );
                    })}
                </div>
                {shown && (offset > 0 || shown.hasMore) && (
                  <div className="flex-row items-center justify-between" style={{ gap: spacing.sm }}>
                    <Button title={t("teacher.previousPage")} onPress={() => turnPage(-1)} disabled={offset === 0} size="small" variant="outline" fullWidth={false} />
                    <ThemedText type="caption" style={muted}>{shown.items.length > 0 && !loading ? `${offset + 1}–${offset + shown.items.length}` : "…"}</ThemedText>
                    <Button title={t("common:next")} onPress={() => turnPage(1)} disabled={!shown.hasMore} size="small" variant="outline" fullWidth={false} />
                  </div>
                )}
              </>
            ), true)}

            {card(t("teacher.selectedSummary", { questions: picked.length, marks: totalMarks }), null, sections.map((s) => {
              const items = picked.filter((p) => p.sectionKey === s.key);
              return (
                <div key={s.key} style={{ gap: 6 }}>
                  <ThemedText type="caption" style={{ ...muted, letterSpacing: 0.5 }}>{s.title.toUpperCase()}</ThemedText>
                  {items.length === 0 ? <ThemedText type="caption" style={muted}>{t("teacher.noQuestionsYet")}</ThemedText> : items.map(pickedRow)}
                </div>
              );
            }), true)}
          </div>
        )}
      </div>

      <div className="shrink-0 flex-row justify-end" style={{ gap: spacing.sm, padding: spacing.md, borderTop: `0.5px solid ${colors.border}` }}>
        <Button title={t("common:cancel")} onPress={onCancel} variant="outline" size="small" fullWidth={false} />
        <Button title={t("teacher.finalize")} onPress={() => void finalize()} loading={finalizing} disabled={finalizing || picked.length === 0} size="small" fullWidth={false} />
      </div>
    </div>
  );
}
