import { useCallback, useState } from 'react';
import { pickSeedFallbackClones, validateAiCloneQuestions } from '../../lib/dynamicGenerator.ts';
import type { CloneQuestion, Question } from '../../types.ts';
import { buildFallbackHint } from './sessionHelpers.ts';

interface UseSessionAiParams {
  currentQuestion: Question | null;
  selectedOption: number | null;
  submitted: boolean;
  onAiUsed: () => Promise<void>;
}

export function useSessionAi({
  currentQuestion,
  selectedOption,
  submitted,
  onAiUsed,
}: UseSessionAiParams) {
  const [hintStep, setHintStep] = useState(0);
  const [hintText, setHintText] = useState('');
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState('');

  const [aiExplainText, setAiExplainText] = useState('');
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainError, setAiExplainError] = useState('');

  const [twins, setTwins] = useState<CloneQuestion[]>([]);
  const [twinsLoading, setTwinsLoading] = useState(false);
  const [twinsError, setTwinsError] = useState('');
  const [twinSelections, setTwinSelections] = useState<Record<number, number>>({});

  const resetAiState = useCallback((includeTwins = true) => {
    setHintStep(0);
    setHintText('');
    setHintError('');
    setAiExplainText('');
    setAiExplainError('');
    if (includeTwins) {
      setTwins([]);
      setTwinsError('');
      setTwinSelections({});
    }
  }, []);

  const handleRequestHint = useCallback(async () => {
    if (!currentQuestion || hintLoading || submitted) return;
    const nextStep = Math.min(2, hintStep + 1);
    setHintError('');

    if (currentQuestion.socraticHint && nextStep === 1) {
      setHintText(currentQuestion.socraticHint);
      setHintStep(1);
      return;
    }

    setHintLoading(true);
    try {
      const res = await fetch('/api/ai/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: currentQuestion.prompt,
          subject: currentQuestion.subject,
          topic: currentQuestion.topic,
          options: currentQuestion.options,
          correctIndex: currentQuestion.correctIndex,
          hintStep: nextStep,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.hint) {
        setHintText(buildFallbackHint(currentQuestion, nextStep));
        setHintStep(nextStep);
        return;
      }
      setHintText(data.hint);
      setHintStep(nextStep);
    } catch {
      setHintText(buildFallbackHint(currentQuestion, nextStep));
      setHintStep(nextStep);
    } finally {
      setHintLoading(false);
    }
  }, [currentQuestion, hintLoading, submitted, hintStep]);

  const handleAskAiExplain = useCallback(async () => {
    if (!currentQuestion || aiExplainLoading) return;
    setAiExplainLoading(true);
    setAiExplainError('');
    try {
      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: currentQuestion.prompt,
          selectedOption:
            selectedOption !== null ? currentQuestion.options[selectedOption] : '',
          correctOption: currentQuestion.options[currentQuestion.correctIndex],
          subject: currentQuestion.subject,
          topic: currentQuestion.topic,
          grade: currentQuestion.grade,
          explanation: currentQuestion.explanation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiExplainError(data?.error || 'Tushuntirish olib bo‘lmadi.');
        return;
      }
      setAiExplainText(data.explanation);
      void onAiUsed();
    } catch {
      setAiExplainError('Tarmoq xatoligi. Internet aloqasini tekshiring.');
    } finally {
      setAiExplainLoading(false);
    }
  }, [currentQuestion, aiExplainLoading, selectedOption, onAiUsed]);

  const handleGenerateTwins = useCallback(async () => {
    if (!currentQuestion || twinsLoading) return;
    setTwinsLoading(true);
    setTwinsError('');
    setTwins([]);
    setTwinSelections({});
    try {
      const res = await fetch('/api/ai/clone-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: currentQuestion.prompt,
          subject: currentQuestion.subject,
          topic: currentQuestion.topic,
          difficulty: currentQuestion.difficulty,
        }),
      });
      const rawText = await res.text();
      const validated = res.ok ? validateAiCloneQuestions(rawText) : [];
      if (validated.length > 0) {
        setTwins(validated);
        return;
      }

      const fallback = await pickSeedFallbackClones(
        currentQuestion.subject,
        currentQuestion.topic,
        currentQuestion.prompt,
        3,
      );
      if (fallback.length > 0) {
        setTwins(fallback);
      } else {
        setTwinsError('Namuna masalalar hozircha tayyor emas. Qaytadan urinib ko‘ring.');
      }
    } catch {
      const fallback = await pickSeedFallbackClones(
        currentQuestion.subject,
        currentQuestion.topic,
        currentQuestion.prompt,
        3,
      );
      if (fallback.length > 0) {
        setTwins(fallback);
      } else {
        setTwinsError('Tarmoq xatoligi. Internet aloqasini tekshiring.');
      }
    } finally {
      setTwinsLoading(false);
    }
  }, [currentQuestion, twinsLoading]);

  const selectTwinOption = useCallback((tIdx: number, oIdx: number) => {
    setTwinSelections((prev) => ({ ...prev, [tIdx]: oIdx }));
  }, []);

  return {
    hintStep,
    hintText,
    hintLoading,
    hintError,
    aiExplainText,
    aiExplainLoading,
    aiExplainError,
    twins,
    twinsLoading,
    twinsError,
    twinSelections,
    resetAiState,
    handleRequestHint,
    handleAskAiExplain,
    handleGenerateTwins,
    selectTwinOption,
  };
}
