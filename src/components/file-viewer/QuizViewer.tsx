// Port of mobile QuizViewer.tsx + QuizFeedbackModal.tsx + QuizCompleteModal.tsx.
// Like mobile, it follows the *system* color scheme (useColorScheme), not the app theme.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { getTheme, type Theme } from "@/constants/theme";
import { useAppTheme } from "@/contexts/ThemeContext";
import { FontAwesome5, MaterialIcon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { trackProgressEvent } from "@/services/progressTracker";

type Question = { id: string; text: string; options: string[]; correctAnswer: string; description: string };

/** <quiz><question id><text/><options><option/>…</options>|<option/>…<correctAnswer/><description/></question></quiz> */
export const parseQuiz = (xml: string): Question[] => {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const err = doc.querySelector("parsererror");
  if (err) throw new Error(err.textContent?.split("\n")[0] || "Invalid XML");
  const child = (el: Element, name: string) => Array.from(el.children).filter((c) => c.tagName === name);
  return child(doc.documentElement.tagName === "quiz" ? doc.documentElement : doc.createElement("quiz"), "question").map((q) => {
    const optionsEl = child(q, "options")[0];
    const options = (optionsEl ? child(optionsEl, "option") : child(q, "option")).map((o) => (o.textContent || "").trim()).filter(Boolean);
    return {
      id: q.getAttribute("id") || `q${Math.random().toString(36).slice(2, 11)}`,
      text: child(q, "text")[0]?.textContent || "No question text",
      options,
      correctAnswer: (child(q, "correctAnswer")[0]?.textContent || "").trim(),
      description: (child(q, "description")[0]?.textContent || "").trim(),
    };
  });
};

const useSystemDark = () => {
  const q = window.matchMedia("(prefers-color-scheme: dark)");
  const [dark, setDark] = useState(q.matches);
  useEffect(() => { const f = (e: MediaQueryListEvent) => setDark(e.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, [q]);
  return dark;
};

type Props = { xmlContent: string; userId?: number | null; contentUri?: string; contentName?: string; onClose: () => void };

export default function QuizViewer({ xmlContent, userId, contentUri, contentName, onClose }: Props) {
  const { t } = useTranslation("fileViewer");
  const systemDark = useSystemDark();
  const qt = useMemo(() => getTheme(systemDark), [systemDark]);
  const { colors: c, typography: ty, shadows } = qt;
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [bounce, setBounce] = useState(false);
  const trackingUri = contentUri || "";
  const trackingName = contentName || trackingUri.split("/").pop() || "Quiz";

  useEffect(() => {
    try {
      if (!xmlContent) { setError(t("quiz.noContent")); return; }
      setQuestions(parseQuiz(xmlContent));
    } catch (e) {
      console.error("Error loading quiz:", e);
      setError(t("quiz.failedToLoadPrefix", { message: e instanceof Error ? e.message : t("errorModal.unknownError") }));
    }
  }, [xmlContent, t]);

  const current = questions?.[index];
  const total = questions?.length || 0;
  const isLast = index === total - 1;

  const track = useCallback((e: Omit<Parameters<typeof trackProgressEvent>[0], "userId" | "contentUri" | "contentName" | "contentType">) => {
    if (userId) trackProgressEvent({ userId, contentUri: trackingUri, contentName: trackingName, contentType: "quiz", ...e }).catch((err) => console.warn("[QuizViewer] Failed to track", err));
  }, [userId, trackingUri, trackingName]);

  const select = (option: string) => {
    if (!current || !questions) return;
    const correct = option === current.correctAnswer;
    setSelected(option); setIsCorrect(correct); setShowResult(true); setBounce(true);
    if (correct) setScore((s) => s + 1);
    track({ eventType: "quiz_answer", progressPercent: Math.min(100, ((index + 1) / total) * 100), lastPosition: index + 1, totalUnits: total, quizQuestionsAnswered: 1, eventValue: correct ? 1 : 0 });
    setTimeout(() => {
      if (index === total - 1) {
        setShowComplete(true);
        track({ eventType: "quiz_completed", progressPercent: 100, lastPosition: total, totalUnits: total, isCompleted: true, completedItems: 1, eventValue: correct ? score + 1 : score });
      } else setShowFeedback(true);
    }, 500);
  };
  const next = () => {
    if (index < total - 1) { setIndex((i) => i + 1); setSelected(null); setShowResult(false); setIsCorrect(false); setShowFeedback(false); setBounce(false); }
    else setShowComplete(true);
  };
  const restart = () => { setIndex(0); setSelected(null); setShowResult(false); setIsCorrect(false); setScore(0); setShowComplete(false); setShowFeedback(false); setBounce(false); };

  const center = "h-full items-center justify-center";
  if (error) return <div role="alert" className={center} style={{ padding: 24, background: c.background }}><MaterialIcon name="error-outline" size={48} color={c.error} /><p style={{ ...ty.body, color: c.error, textAlign: "center", marginTop: 16 }}>{error}</p></div>;
  if (!questions) return <div role="status" className={center} style={{ background: c.background }}><FontAwesome5 name="spinner" size={24} color={c.text} /><p style={{ ...ty.body, marginTop: 16 }}>{t("quiz.loading")}</p></div>;
  if (!current) return <div className={center} style={{ padding: 24, background: c.background }}><p style={{ ...ty.body, color: c.error, textAlign: "center", marginTop: 16 }}>{t("quiz.noData")}</p></div>;

  const navBtn = (disabled: boolean, bg: string): React.CSSProperties => ({ background: bg, padding: "12px 24px", borderRadius: 25, minWidth: 120, opacity: disabled ? 0.5 : 1 });
  const navText = { ...ty.button, color: c.text, marginLeft: 8, marginRight: 8 };

  return (
    <div className="h-full overflow-hidden" style={{ background: c.background }}>
      <div className="absolute rounded-full" style={{ width: 200, height: 200, background: `${c.primary}10`, top: -50, right: -50 }} />
      <div className="absolute rounded-full" style={{ width: 150, height: 150, background: `${c.secondary}10`, bottom: -30, left: -30 }} />
      <header className="flex-row items-center justify-between" style={{ background: c.primary, padding: "16px 24px", borderBottomLeftRadius: 24, borderBottomRightRadius: 24, marginBottom: 24, boxShadow: shadows.md }}>
        <button type="button" onClick={onClose} aria-label={t("video.close")} className="flex items-center justify-center" style={{ width: 40, height: 40, borderRadius: 20, background: "rgba(255,255,255,0.2)" }}>
          <MaterialIcon name="close" size={28} color="#fff" />
        </button>
        <div className="flex-1 items-center" style={{ marginLeft: 16, marginRight: 16 }}>
          <h1 style={{ ...ty.heading3, color: c.text, textAlign: "center", marginBottom: 8 }}>{t("quiz.title")}</h1>
          <p style={{ ...ty.body, color: c.text, marginBottom: 8 }}>{t("quiz.question", { current: index + 1, total })}</p>
          <div className="w-full overflow-hidden" role="progressbar" aria-label={t("quiz.question", { current: index + 1, total })} aria-valuenow={index + 1} aria-valuemin={0} aria-valuemax={total} style={{ height: 6, background: "rgba(255, 255, 255, 0.3)", borderRadius: 3 }}>
            <div style={{ height: "100%", background: c.warning, width: `${((index + 1) / total) * 100}%` }} />
          </div>
        </div>
        <div role="img" className="flex-row items-center" aria-label={`Score ${score}`} style={{ background: "rgba(255, 255, 255, 0.2)", padding: "8px 12px", borderRadius: 15 }}>
          <FontAwesome5 name="star" size={20} color="#FFD700" />
          <span style={{ ...ty.bodyBold, color: c.warning, marginLeft: 8 }}>{score}</span>
        </div>
      </header>

      {isLast && showResult && (
        <div className="pointer-events-none absolute inset-0" style={{ zIndex: 1000 }} aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) => <div key={i} className="absolute" style={{ background: `hsl(${Math.random() * 360}, 100%, 50%)`, left: `${Math.random() * 100}%`, top: `${Math.random() * 100}%`, transform: `rotate(${Math.random() * 360}deg)`, width: Math.random() * 20 + 10, height: Math.random() * 10 + 5, borderRadius: 5 }} />)}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ paddingBottom: 32, paddingLeft: 16, paddingRight: 16 }}>
        <div className="items-center" style={{ background: c.surface, borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: shadows.sm, transition: "transform 300ms cubic-bezier(.34,1.56,.64,1)", transform: bounce ? "scale(1.05) translateY(-10px)" : "none" }}>
          <div className="items-center justify-center" style={{ width: 60, height: 60, borderRadius: 30, background: c.primary, marginBottom: 16 }}>
            <span style={{ ...ty.heading1, color: c.text }}>?</span>
          </div>
          <p style={{ ...ty.body, fontSize: 20, textAlign: "center", color: c.text }}>{current.text}</p>
        </div>
        <div className="flex-row justify-between" style={{ marginBottom: 24, paddingLeft: 16, paddingRight: 16 }}>
          <button type="button" className="flex flex-row items-center justify-center" style={navBtn(index === 0, c.primary)} disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
            <MaterialIcon name="arrow-back" size={20} color="#fff" /><span style={navText}>{t("quiz.previous")}</span>
          </button>
          <button type="button" className="flex flex-row items-center justify-center" style={navBtn(isLast, c.success)} disabled={!showResult || isLast} onClick={next}>
            <span style={navText}>{t("quiz.next")}</span><MaterialIcon name="arrow-forward" size={20} color="#fff" />
          </button>
        </div>
        <div role="radiogroup" aria-label={current.text} style={{ marginTop: 24, paddingLeft: 16, paddingRight: 16 }}>
          {current.options.map((option, i) => {
            const correct = option === current.correctAnswer;
            const border = showResult && correct ? "#4CAF50" : showResult && selected === option && !isCorrect ? c.error : c.border;
            return (
              <button key={i} type="button" role="radio" aria-checked={selected === option} disabled={showResult} onClick={() => select(option)}
                className="w-full text-left enabled:hover:brightness-110"
                style={{ background: c.surface, borderRadius: 8, padding: 16, marginBottom: 12, border: `1px solid ${border}`, boxShadow: shadows.sm, cursor: showResult ? "default" : "pointer" }}>
                <span style={{ ...ty.body, color: c.text }}>{option}</span>
              </button>
            );
          })}
        </div>
      </div>

      <FeedbackModal visible={showFeedback && !showComplete} isCorrect={isCorrect} correctAnswer={current.correctAnswer} isLastQuestion={isLast}
        onClose={() => setShowFeedback(false)} onNext={next} onRestart={restart} />
      <CompleteModal visible={showComplete} score={score} totalQuestions={total} onClose={() => setShowComplete(false)} onRestart={restart} />
    </div>
  );
}

// The quiz modals use the app theme (mobile's useAppTheme), unlike the quiz body.
function ModalCard({ theme, children, title, onClose }: { theme: Theme; children: React.ReactNode; title: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div style={{ width: "90%", maxWidth: 400, borderRadius: 12, padding: 20, background: theme.colors.background, boxShadow: theme.shadows.lg }}>
      <div className="flex-row items-center justify-between" style={{ marginBottom: 16 }}>
        <h2 id="quiz-modal-title" className="flex-1" style={{ ...theme.typography.heading3, color: theme.colors.text }}>{title}</h2>
        <button type="button" onClick={onClose} aria-label={t("common:close")} className="flex" style={{ padding: 4 }}><MaterialIcon name="close" size={24} color={theme.colors.text} /></button>
      </div>
      {children}
    </div>
  );
}

function FeedbackModal({ visible, isCorrect, correctAnswer, isLastQuestion, onClose, onNext, onRestart }: {
  visible: boolean; isCorrect: boolean; correctAnswer: string; isLastQuestion: boolean; onClose: () => void; onNext: () => void; onRestart: () => void;
}) {
  const theme = useAppTheme();
  const { t } = useTranslation("fileViewer");
  return (
    <Modal visible={visible} onRequestClose={onClose} overlay="rgba(0, 0, 0, 0.7)" labelledBy="quiz-modal-title">
      <ModalCard theme={theme} title={isCorrect ? t("quiz.correct") : t("quiz.incorrect")} onClose={onClose}>
        <div style={{ marginTop: 8 }}>
          {!isCorrect && <p style={{ ...theme.typography.body, marginBottom: 12 }}>{t("quiz.correctAnswer", { answer: correctAnswer })}</p>}
          <button type="button" onClick={() => { if (isLastQuestion) onRestart(); else onNext(); onClose(); }}
            style={{ padding: 14, borderRadius: 8, marginTop: 8, background: theme.colors.primary, width: "100%" }}>
            {/* Mobile colors this with theme.colors.onPrimary, which doesn't exist — RN falls back to black. */}
            <span style={{ ...theme.typography.button, color: "#000" }}>{isLastQuestion ? t("quiz.restartQuiz") : t("quiz.nextQuestion")}</span>
          </button>
        </div>
      </ModalCard>
    </Modal>
  );
}

function CompleteModal({ visible, score, totalQuestions, onClose, onRestart }: { visible: boolean; score: number; totalQuestions: number; onClose: () => void; onRestart: () => void }) {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("fileViewer");
  return (
    <Modal visible={visible} onRequestClose={onClose} overlay="rgba(0, 0, 0, 0.7)" labelledBy="quiz-modal-title">
      <ModalCard theme={{ ...theme, typography: { ...theme.typography, heading3: { fontSize: 20, fontWeight: 700 } } }} title={t("quiz.complete")} onClose={onClose}>
        <div className="items-center" style={{ marginTop: 8 }}>
          <div style={{ marginBottom: 20 }}><FontAwesome5 name="trophy" size={60} color="#FFD700" solid /></div>
          <p style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, textAlign: "center", color: colors.text }}>{t("quiz.youDidAmazing")}</p>
          <div className="flex-row items-baseline" style={{ marginTop: 20, marginBottom: 20 }}>
            <p style={{ fontSize: 32, fontWeight: 700, color: colors.text }}>{score} <span style={{ fontSize: 20, opacity: 0.7, color: colors.textSecondary }}>/ {totalQuestions}</span></p>
            <p style={{ fontSize: 20, marginLeft: 8, fontWeight: 600, color: colors.primary }}>({totalQuestions ? Math.round((score / totalQuestions) * 100) : 0}%)</p>
          </div>
          <button type="button" onClick={onRestart} className="flex w-full flex-row items-center justify-center" style={{ padding: 14, borderRadius: 8, marginTop: 20, background: colors.primary }}>
            <MaterialIcon name="replay" size={20} color="white" style={{ marginRight: 8 }} />
            <span style={{ color: "white", fontSize: 16, fontWeight: 600 }}>{t("quiz.tryAgain")}</span>
          </button>
        </div>
      </ModalCard>
    </Modal>
  );
}
