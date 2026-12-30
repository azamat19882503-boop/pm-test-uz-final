import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Question } from '../types.ts';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import {
  buildExamQuestions,
  EXAM_CARDS,
  getSectionsForExam,
  loadHistory,
  loadNotes,
  saveHistory,
  saveNotes,
  type CatalogFilter,
  type ExamCardConfig,
  type VariantBestRecord,
} from './exam/examConfig.ts';
import { ExamCatalogGrid } from './exam/ExamCatalogGrid.tsx';
import { ExamHeaderBar } from './exam/ExamHeaderBar.tsx';
import { ExamResultBanner } from './exam/ExamResultBanner.tsx';
import { ExamQuestionList } from './exam/ExamQuestionList.tsx';
import { ExamMobileDrawer, ExamSidebarPalette } from './exam/ExamSidebarPalette.tsx';

interface FullExamSheetViewProps {
  questions: Question[];
  onAddXp?: (xp: number) => void;
  onExamCompleted?: (result: {
    section: string;
    correctCount: number;
    totalQuestions: number;
    durationSeconds: number;
  }) => void;
}

export function FullExamSheetView({
  questions,
  onAddXp,
  onExamCompleted,
}: FullExamSheetViewProps) {
  const [mode, setMode] = useState<'list' | 'exam'>('list');
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>('all');
  const [activeCardId, setActiveCardId] = useState<string>(EXAM_CARDS[0].id);
  const [subVariant, setSubVariant] = useState<1 | 2 | 3>(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [highlightedSlot, setHighlightedSlot] = useState<number | null>(null);

  const [secondsLeft, setSecondsLeft] = useState(60 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [history, setHistory] = useState<Record<string, VariantBestRecord>>(() => loadHistory());
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() => loadNotes());

  const topRef = useRef<HTMLDivElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const activeConfig = useMemo(
    () => EXAM_CARDS.find((c) => c.id === activeCardId) || EXAM_CARDS[0],
    [activeCardId],
  );

  const effectiveVariant: 1 | 2 | 3 = activeConfig.multiVariant ? subVariant : activeConfig.variant;
  const attemptStorageKey = activeConfig.multiVariant
    ? `${activeConfig.id}_v${effectiveVariant}`
    : activeConfig.id;

  const publishedPool = useMemo(
    () => questions.filter((q) => q.status === 'published' || !q.status),
    [questions],
  );

  const examQuestions = useMemo(
    () => buildExamQuestions(publishedPool, activeConfig, effectiveVariant),
    [publishedPool, activeConfig, effectiveVariant],
  );

  const sections = useMemo(() => getSectionsForExam(activeConfig), [activeConfig]);
  const totalSlots = examQuestions.length;
  const endNumber = activeConfig.startNumber + totalSlots - 1;
  const answeredCount = useMemo(
    () => Object.keys(answers).filter((k) => Number(k) < totalSlots).length,
    [answers, totalSlots],
  );

  const currentNote = notesMap[attemptStorageKey] || '';

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    saveNotes(notesMap);
  }, [notesMap]);

  useEffect(() => {
    if (!timerRunning || submitted) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, submitted]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const scoreSummary = useMemo(() => {
    let totalCorrect = 0;
    const sectionScores = { A: 0, B: 0, C: 0 };
    for (let i = 0; i < totalSlots; i++) {
      if (answers[i] === examQuestions[i].correctIndex) {
        totalCorrect += 1;
        const sec = sections.find((s) => i >= s.startIndex && i < s.endIndex);
        if (sec) sectionScores[sec.id] += 1;
      }
    }
    const percent = totalSlots > 0 ? Math.round((totalCorrect / totalSlots) * 100) : 0;
    return { totalCorrect, percent, sectionScores };
  }, [answers, examQuestions, sections, totalSlots]);

  const handleSelectOption = (slotIndex: number, optionIndex: number) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [slotIndex]: optionIndex }));
    setConfirmFinishOpen(false);
  };

  const finalizeExam = useCallback(() => {
    setSubmitted(true);
    setTimerRunning(false);
    setConfirmFinishOpen(false);

    let correct = 0;
    for (let i = 0; i < examQuestions.length; i++) {
      if (answers[i] === examQuestions[i].correctIndex) correct += 1;
    }

    setHistory((prev) => {
      const existing = prev[attemptStorageKey];
      if (!existing || correct >= existing.bestCorrect) {
        return {
          ...prev,
          [attemptStorageKey]: {
            bestCorrect: correct,
            total: examQuestions.length,
            completedAt: new Date().toISOString().slice(0, 10),
          },
        };
      }
      return prev;
    });

    if (onAddXp && correct > 0) {
      onAddXp(correct * 5);
    }

    if (onExamCompleted && examQuestions.length > 0) {
      const variantSuffix = activeConfig.multiVariant ? ` (${effectiveVariant}-variant)` : '';
      const elapsedSec = Math.max(0, activeConfig.durationMinutes * 60 - secondsLeft);
      onExamCompleted({
        section: `${activeConfig.stage}-bosqich: ${activeConfig.title}${variantSuffix}`.slice(0, 80),
        correctCount: correct,
        totalQuestions: examQuestions.length,
        durationSeconds: elapsedSec,
      });
    }

    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [
    activeConfig,
    answers,
    attemptStorageKey,
    effectiveVariant,
    examQuestions,
    onAddXp,
    onExamCompleted,
    secondsLeft,
  ]);

  const handleFinishClick = () => {
    if (submitted) return;
    if (answeredCount < totalSlots && !confirmFinishOpen) {
      setConfirmFinishOpen(true);
      return;
    }
    finalizeExam();
  };

  const handleRestart = () => {
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(activeConfig.durationMinutes * 60);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOpenCard = (card: ExamCardConfig) => {
    setActiveCardId(card.id);
    setSubVariant(1);
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(card.durationMinutes * 60);
    setMode('exam');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSwitchSubVariant = (v: 1 | 2 | 3) => {
    if (v === subVariant) return;
    setSubVariant(v);
    setAnswers({});
    setSubmitted(false);
    setConfirmFinishOpen(false);
    setTimerRunning(false);
    setSecondsLeft(activeConfig.durationMinutes * 60);
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleJumpToQuestion = (slotIndex: number) => {
    const el = document.getElementById(`full-exam-q-${slotIndex}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedSlot(slotIndex);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedSlot(null);
      highlightTimerRef.current = null;
    }, 1200);
  };

  const handleNoteChange = (val: string) => {
    setNotesMap((prev) => ({ ...prev, [attemptStorageKey]: val }));
  };

  const elapsedSeconds = Math.max(0, activeConfig.durationMinutes * 60 - secondsLeft);

  const visibleCards = useMemo(
    () =>
      catalogFilter === 'all'
        ? EXAM_CARDS
        : EXAM_CARDS.filter((c) => c.filterGroup === catalogFilter),
    [catalogFilter],
  );

  if (mode === 'list') {
    return (
      <ExamCatalogGrid
        catalogFilter={catalogFilter}
        visibleCards={visibleCards}
        history={history}
        onChangeFilter={setCatalogFilter}
        onOpenCard={handleOpenCard}
      />
    );
  }

  const outerCls = fullscreen
    ? 'fixed inset-0 z-50 bg-[#EEF2F7] flex flex-col overflow-hidden'
    : 'max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5';

  const cardShellCls = fullscreen
    ? 'flex flex-col flex-1 min-h-0 overflow-hidden bg-[#EEF2F7]'
    : 'flex flex-col rounded-2xl border border-[#D6E4F7] bg-[#EEF2F7] shadow-[0_12px_36px_-22px_rgba(37,99,235,0.24)]';

  return (
    <div className={outerCls}>
      <div className={cardShellCls}>
        <ExamHeaderBar
          activeConfig={activeConfig}
          subVariant={subVariant}
          endNumber={endNumber}
          fullscreen={fullscreen}
          secondsLeft={secondsLeft}
          timerRunning={timerRunning}
          submitted={submitted}
          onBackToList={() => setMode('list')}
          onSwitchSubVariant={handleSwitchSubVariant}
          onToggleFullscreen={() => setFullscreen((prev) => !prev)}
          onToggleTimer={() => {
            if (submitted) return;
            if (secondsLeft === 0) setSecondsLeft(activeConfig.durationMinutes * 60);
            setTimerRunning((prev) => !prev);
          }}
          onResetTimer={() => {
            setTimerRunning(false);
            setSecondsLeft(activeConfig.durationMinutes * 60);
          }}
        />

        <div
          className={`px-3 sm:px-5 lg:px-6 py-4 sm:py-5 ${
            fullscreen ? 'flex-1 min-h-0 overflow-y-auto' : 'rounded-b-2xl'
          }`}
        >
          <div ref={topRef} className="scroll-mt-24" />

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_308px] gap-5 items-start">
            <ContentProtectionGuard>
              <div className="bg-white rounded-2xl border border-[#DCE5F2] shadow-[0_8px_28px_-20px_rgba(15,33,64,0.2)] p-4 sm:p-6 space-y-6">
                {submitted && (
                  <ExamResultBanner
                    totalCorrect={scoreSummary.totalCorrect}
                    totalSlots={totalSlots}
                    percent={scoreSummary.percent}
                    sectionScores={scoreSummary.sectionScores}
                    sections={sections}
                    elapsedSeconds={elapsedSeconds}
                    onRestart={handleRestart}
                  />
                )}

                <ExamQuestionList
                  attemptStorageKey={attemptStorageKey}
                  startNumber={activeConfig.startNumber}
                  sections={sections}
                  examQuestions={examQuestions}
                  answers={answers}
                  submitted={submitted}
                  highlightedSlot={highlightedSlot}
                  onSelectOption={handleSelectOption}
                />
              </div>
            </ContentProtectionGuard>

            <ExamSidebarPalette
              fullscreen={fullscreen}
              startNumber={activeConfig.startNumber}
              endNumber={endNumber}
              examQuestions={examQuestions}
              answers={answers}
              answeredCount={answeredCount}
              submitted={submitted}
              confirmFinishOpen={confirmFinishOpen}
              scoreCorrect={scoreSummary.totalCorrect}
              scorePercent={scoreSummary.percent}
              currentNote={currentNote}
              onJumpToQuestion={handleJumpToQuestion}
              onFinishClick={handleFinishClick}
              onConfirmFinalize={finalizeExam}
              onCancelConfirm={() => setConfirmFinishOpen(false)}
              onRestart={handleRestart}
              onNoteChange={handleNoteChange}
            />
          </div>
        </div>
      </div>

      <ExamMobileDrawer
        open={mobilePanelOpen}
        startNumber={activeConfig.startNumber}
        endNumber={endNumber}
        examQuestions={examQuestions}
        answers={answers}
        answeredCount={answeredCount}
        submitted={submitted}
        currentNote={currentNote}
        onOpen={() => setMobilePanelOpen(true)}
        onClose={() => setMobilePanelOpen(false)}
        onJumpToQuestion={handleJumpToQuestion}
        onFinishClick={handleFinishClick}
        onRestart={handleRestart}
        onNoteChange={handleNoteChange}
      />
    </div>
  );
}
