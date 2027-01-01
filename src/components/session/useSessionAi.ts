import { useCallback, useEffect, useRef, useState } from 'react';
import { pickSeedFallbackClones, validateAiCloneQuestions } from '../../lib/dynamicGenerator.ts';
import type { CloneQuestion, Question } from '../../types.ts';
import { fetchWithTimeout, isFetchTimeoutError, readJsonSafe } from '../../lib/http.ts';

const HINT_FETCH_TIMEOUT_MS = 45_000;
const EXPLAIN_FETCH_TIMEOUT_MS = 45_000;
const CLONE_BATCH_FETCH_TIMEOUT_MS = 38_000;
const HINT_ERROR_MESSAGE = "Ustoz yordamini yuklab bo‘lmadi. Iltimos, qayta urinib ko‘ring.";

export interface AiExplainDebugInfo {
  model: string;
  status: number;
}

function buildClientFallbackDetailedExplanation(
  question: Question,
  selectedOptionIdx: number | null,
): string {
  const correctOption = question.options[question.correctIndex] || '';
  const selectedOption =
    selectedOptionIdx !== null ? question.options[selectedOptionIdx] || '' : '';
  const isCorrect =
    selectedOptionIdx !== null && selectedOptionIdx === question.correctIndex;
  const topicLabel = (question.topic || '').trim();
  const baseExplanation = (question.explanation || '').trim();

  const rawSteps = baseExplanation
    .replace(/\s*(?:→|=>|->|⇒)\s*/g, '. ')
    .replace(/\r?\n+/g, '. ')
    .replace(/;\s+/g, '. ')
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.replace(/^[•●▪▸►\-*]\s*/, '').replace(/[.\s]+$/, '').trim())
    .filter((part) => part.length > 0);

  const step1 = topicLabel
    ? `Bu «${topicLabel}» mavzusidagi savolda shartdagi berilgan ma’lumotlarni tartib bilan qo‘llab, to‘g‘ri variantni topishimiz kerak.`
    : 'Bu savolda shartdagi asosiy ma’lumotlarni ajratib olib, tartib bilan to‘g‘ri javobni topishimiz kerak.';

  const step2Lines =
    rawSteps.length > 0
      ? rawSteps.map((s, idx) => `${idx + 1}-qadam: ${s}.`)
      : [
          '1-qadam: Savol shartidagi sonlar va kalit so‘zlarni diqqat bilan o‘qing.',
          `2-qadam: Shartdagi bog‘lanishni qo‘llab hisoblaganda natija «${correctOption}» ga keladi.`,
        ];

  const step3 = isCorrect
    ? `Siz to‘g‘ri variantni («${correctOption}») tanladingiz. Bunday savollarda boshqa o‘quvchilar ko‘pincha shoshilib oraliq natijani belgilab qo‘yishadi.`
    : selectedOption
      ? `Siz tanlagan «${selectedOption}» varianti yakuniy natijaga mos kelmadi. Bunday masalalarda ko‘pincha shoshilib oraliq bosqichni belgilash yoki amallar ketma-ketligida adashish uchraydi — keyingi safar har bir qadamni alohida tekshirib ko‘ring.`
      : 'Bunday savollarda chalg‘ituvchi variantlarga tushmaslik uchun shartdagi asosiy ma’lumotlarni ajratib olib, har bir amalni ketma-ket bajaring.';

  const step4 = `Yuqoridagi qadamlarni qayta solishtirib ko‘rsak, savol shartiga to‘liq mos keladigan to‘g‘ri javob — «${correctOption}».`;

  return [
    `1. Masala shartini tushunish:\n${step1}`,
    `2. Qadam-baqadam yechish:\n${step2Lines.join('\n')}`,
    `3. Xatolik tahlili:\n${step3}`,
    `4. Tekshirish va xulosa:\n${step4}`,
  ].join('\n\n');
}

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
  const hintAbortRef = useRef<AbortController | null>(null);
  const hintRunIdRef = useRef(0);

  const [aiExplainText, setAiExplainText] = useState('');
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainError, setAiExplainError] = useState('');
  const [aiExplainDebug, setAiExplainDebug] = useState<AiExplainDebugInfo | null>(null);
  const explainAbortRef = useRef<AbortController | null>(null);
  const explainRunIdRef = useRef(0);

  const [twins, setTwins] = useState<CloneQuestion[]>([]);
  const [twinsLoading, setTwinsLoading] = useState(false);
  const [twinsError, setTwinsError] = useState('');
  const [twinSelections, setTwinSelections] = useState<Record<number, number>>({});
  const twinsAbortRef = useRef<AbortController | null>(null);
  const twinsRunIdRef = useRef(0);

  useEffect(() => {
    return () => {
      hintRunIdRef.current += 1;
      explainRunIdRef.current += 1;
      twinsRunIdRef.current += 1;
      hintAbortRef.current?.abort();
      explainAbortRef.current?.abort();
      twinsAbortRef.current?.abort();
      hintAbortRef.current = null;
      explainAbortRef.current = null;
      twinsAbortRef.current = null;
    };
  }, []);

  const resetAiState = useCallback((includeTwins = true) => {
    hintRunIdRef.current += 1;
    if (hintAbortRef.current) {
      hintAbortRef.current.abort();
      hintAbortRef.current = null;
    }
    explainRunIdRef.current += 1;
    if (explainAbortRef.current) {
      explainAbortRef.current.abort();
      explainAbortRef.current = null;
    }
    setHintStep(0);
    setHintText('');
    setHintLoading(false);
    setHintError('');
    setAiExplainText('');
    setAiExplainLoading(false);
    setAiExplainError('');
    setAiExplainDebug(null);
    if (includeTwins) {
      twinsRunIdRef.current += 1;
      if (twinsAbortRef.current) {
        twinsAbortRef.current.abort();
        twinsAbortRef.current = null;
      }
      setTwins([]);
      setTwinsLoading(false);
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

    if (hintAbortRef.current) {
      hintAbortRef.current.abort();
      hintAbortRef.current = null;
    }

    const controller = new AbortController();
    hintAbortRef.current = controller;
    const runId = ++hintRunIdRef.current;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, HINT_FETCH_TIMEOUT_MS);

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
        signal: controller.signal,
      });

      const rawText = await res.text();
      let data: { hint?: string; error?: string } | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { hint?: string; error?: string };
        } catch (parseErr) {
          console.error('Hint API non-JSON response:', res.status, parseErr, rawText.slice(0, 200));
        }
      }

      if (hintRunIdRef.current !== runId) return;

      if (!res.ok || !data?.hint) {
        console.error('Hint API failed:', res.status, data?.error || rawText.slice(0, 200));
        const fallbackExplanation = currentQuestion.explanation?.trim();
        if (fallbackExplanation) {
          setHintText(fallbackExplanation);
          setHintStep(nextStep);
          setHintError('');
          return;
        }
        setHintError(data?.error || HINT_ERROR_MESSAGE);
        return;
      }

      setHintText(data.hint);
      setHintStep(nextStep);
    } catch (err) {
      if (hintRunIdRef.current !== runId) return;
      if (timedOut) {
        console.error(`Hint request timed out after ${HINT_FETCH_TIMEOUT_MS}ms`);
      } else {
        console.error('Hint request error:', err);
      }
      const fallbackExplanation = currentQuestion.explanation?.trim();
      if (fallbackExplanation) {
        setHintText(fallbackExplanation);
        setHintStep(nextStep);
        setHintError('');
        return;
      }
      setHintError(HINT_ERROR_MESSAGE);
    } finally {
      window.clearTimeout(timeoutId);
      if (hintAbortRef.current === controller) {
        hintAbortRef.current = null;
      }
      if (hintRunIdRef.current === runId) {
        setHintLoading(false);
      }
    }
  }, [currentQuestion, hintLoading, submitted, hintStep]);

  const handleAskAiExplain = useCallback(async () => {
    if (!currentQuestion || aiExplainLoading) return;
    if (explainAbortRef.current) {
      explainAbortRef.current.abort();
      explainAbortRef.current = null;
    }
    const controller = new AbortController();
    explainAbortRef.current = controller;
    const runId = ++explainRunIdRef.current;

    setAiExplainLoading(true);
    setAiExplainError('');
    setAiExplainDebug(null);
    try {
      const res = await fetchWithTimeout(
        '/api/ai/explain',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: currentQuestion.prompt,
            options: currentQuestion.options,
            selectedOption:
              selectedOption !== null ? currentQuestion.options[selectedOption] : '',
            correctOption: currentQuestion.options[currentQuestion.correctIndex],
            subject: currentQuestion.subject,
            topic: currentQuestion.topic,
            grade: currentQuestion.grade,
            explanation: currentQuestion.explanation,
          }),
          signal: controller.signal,
        },
        EXPLAIN_FETCH_TIMEOUT_MS,
      );
      const data = await readJsonSafe<{
        explanation?: string;
        fallback?: boolean;
        debug?: AiExplainDebugInfo;
        error?: string;
      }>(res);
      if (explainRunIdRef.current !== runId) return;
      if (!res.ok || !data?.explanation) {
        const fallbackText = buildClientFallbackDetailedExplanation(
          currentQuestion,
          selectedOption,
        );
        setAiExplainText(fallbackText);
        setAiExplainError('');
        setAiExplainDebug(
          data?.debug?.model
            ? data.debug
            : { model: 'gemini-2.5-flash', status: res.status || 500 },
        );
        return;
      }
      setAiExplainText(data.explanation);
      setAiExplainDebug(data.fallback && data.debug ? data.debug : null);
      if (!data.fallback) {
        void onAiUsed();
      }
    } catch (err) {
      if (explainRunIdRef.current !== runId) return;
      const fallbackText = buildClientFallbackDetailedExplanation(
        currentQuestion,
        selectedOption,
      );
      setAiExplainText(fallbackText);
      setAiExplainError('');
      setAiExplainDebug({
        model: 'gemini-2.5-flash',
        status: isFetchTimeoutError(err) ? 504 : 0,
      });
    } finally {
      if (explainAbortRef.current === controller) {
        explainAbortRef.current = null;
      }
      if (explainRunIdRef.current === runId) {
        setAiExplainLoading(false);
      }
    }
  }, [currentQuestion, aiExplainLoading, selectedOption, onAiUsed]);

  const handleGenerateTwins = useCallback(async () => {
    if (!currentQuestion || twinsLoading) return;
    if (twinsAbortRef.current) {
      twinsAbortRef.current.abort();
      twinsAbortRef.current = null;
    }
    const controller = new AbortController();
    twinsAbortRef.current = controller;
    const runId = ++twinsRunIdRef.current;

    setTwinsLoading(true);
    setTwinsError('');
    setTwins([]);
    setTwinSelections({});
    try {
      const res = await fetchWithTimeout(
        '/api/ai/clone-batch',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: currentQuestion.prompt,
            subject: currentQuestion.subject,
            topic: currentQuestion.topic,
            difficulty: currentQuestion.difficulty,
          }),
          signal: controller.signal,
        },
        CLONE_BATCH_FETCH_TIMEOUT_MS,
      );
      const rawText = await res.text();
      if (twinsRunIdRef.current !== runId) return;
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
      if (twinsRunIdRef.current !== runId) return;
      if (fallback.length > 0) {
        setTwins(fallback);
      } else {
        setTwinsError('Namuna masalalar hozircha tayyor emas. Qaytadan urinib ko‘ring.');
      }
    } catch (err) {
      if (twinsRunIdRef.current !== runId) return;
      const fallback = await pickSeedFallbackClones(
        currentQuestion.subject,
        currentQuestion.topic,
        currentQuestion.prompt,
        3,
      );
      if (twinsRunIdRef.current !== runId) return;
      if (fallback.length > 0) {
        setTwins(fallback);
      } else {
        setTwinsError(
          isFetchTimeoutError(err) ? err.message : 'Tarmoq xatoligi. Internet aloqasini tekshiring.',
        );
      }
    } finally {
      if (twinsAbortRef.current === controller) {
        twinsAbortRef.current = null;
      }
      if (twinsRunIdRef.current === runId) {
        setTwinsLoading(false);
      }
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
    aiExplainDebug,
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
