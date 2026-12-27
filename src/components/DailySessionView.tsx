import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Crown,
  Eye,
  EyeOff,
  HelpCircle,
  Minimize2,
  Monitor,
  PenTool,
  RefreshCw,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import type {
  ErrorBankItem,
  Question,
  QuestionAttempt,
  ReportReason,
  SessionMode,
  Subject,
  UserProfile,
} from '../types.ts';
import type { PresetFilter } from '../lib/curriculum.ts';
import {
  classifyQuestionSkill,
  getQuestionIrtLevel,
  getTargetIrtLevelFromTheta,
  IRT_META,
  selectAdaptiveQuestionOrder,
  SKILL_NODES,
} from '../lib/skillTree.ts';
import {
  generateDynamicBatch,
  generateDynamicQuestion,
  pickSeedFallbackClones,
  validateAiCloneQuestions,
} from '../lib/dynamicGenerator.ts';
import { getDueErrorBankItems, getErrorBankAsQuestions } from '../lib/offlineSync.ts';
import { ScratchpadCanvas } from './ScratchpadCanvas.tsx';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { QuestionReportModal } from './QuestionReportModal.tsx';
import { AudioHintButton } from './AudioHintButton.tsx';
import { SessionQuestionCard } from './session/SessionQuestionCard.tsx';
import { SessionExplanationBox } from './session/SessionExplanationBox.tsx';
import { SessionSummaryModal } from './session/SessionSummaryModal.tsx';
import { OPTION_LETTERS } from '../lib/examUtils.ts';
import type { CloneQuestion } from '../types.ts';
import {
  DAILY_FREE_LIMIT,
  DAILY_FREE_LIMIT_MESSAGE,
  getDailyFreeUsage,
  isFreeStarterNode,
  isUserSubscriptionActive,
  recordDailyFreeUsage,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';

export interface SessionLaunchConfig {
  mode?: SessionMode;
  nodeId?: string;
  templateId?: string;
  includeAllErrors?: boolean;
  preset?: PresetFilter | null;
  openSetup?: boolean;
}

interface DailySessionViewProps {
  questions: Question[];
  questionsLoading?: boolean;
  onEnsureSubjectQuestions?: (subject: Subject | 'aralash') => Promise<Question[]>;
  launchConfig: SessionLaunchConfig | null;
  onClearLaunchConfig: () => void;
  userProfile: UserProfile | null;
  localWrongIds: string[];
  localXp: number;
  localStreak: number;
  theta: number;
  errorBank: ErrorBankItem[];
  onCompleteSession: (result: {
    subject: Subject | 'aralash';
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    durationSeconds: number;
    attempts: Omit<QuestionAttempt, 'createdAt'>[];
    wrongIds: string[];
    completedIds: string[];
    detailedEntries: { question: Question; isCorrect: boolean; durationSeconds: number }[];
  }) => Promise<void>;
  onReportQuestion: (params: {
    question: Question;
    reason: ReportReason;
    note: string;
  }) => Promise<'sent' | 'queued'>;
  onAiUsed: () => Promise<void>;
  onNavigateAnalytics: () => void;
  onNavigateRanking: () => void;
  onModeChange?: (mode: SessionMode) => void;
  projectorMode?: boolean;
  onProjectorModeChange?: (active: boolean) => void;
  onActiveQuizMobileChange?: (active: boolean) => void;
  isPremiumOverride?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function DailySessionView({
  questions,
  questionsLoading = false,
  onEnsureSubjectQuestions,
  launchConfig,
  onClearLaunchConfig,
  userProfile,
  localWrongIds,
  theta,
  errorBank,
  onCompleteSession,
  onReportQuestion,
  onAiUsed,
  onNavigateAnalytics,
  onNavigateRanking,
  onModeChange,
  projectorMode: projectorProp,
  onProjectorModeChange,
  onActiveQuizMobileChange,
  isPremiumOverride = false,
  onOpenSubscription,
}: DailySessionViewProps) {
  const isSubscriptionActive = isUserSubscriptionActive(userProfile) || isPremiumOverride;
  const isFreeDailyUser = Boolean(userProfile && !isSubscriptionActive);
  const usageUid = userProfile?.uid || 'guest';
  const [dailyCompletedCount, setDailyCompletedCount] = useState<number>(
    () => (userProfile ? getDailyFreeUsage(userProfile.uid).completedCount : 0),
  );
  const dailyLimitReached = isFreeDailyUser && dailyCompletedCount >= DAILY_FREE_LIMIT;

  useEffect(() => {
    if (userProfile?.uid) {
      setDailyCompletedCount(getDailyFreeUsage(userProfile.uid).completedCount);
    } else {
      setDailyCompletedCount(0);
    }
  }, [userProfile?.uid]);

  const [mode, setMode] = useState<SessionMode>(
    launchConfig?.mode && launchConfig.mode !== 'omr' ? launchConfig.mode : 'adaptive',
  );
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'aralash'>('aralash');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(launchConfig?.nodeId || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(launchConfig?.templateId || '');
  const [sessionCount, setSessionCount] = useState<5 | 10 | 15>(
    isFreeDailyUser ? DAILY_FREE_LIMIT : 10,
  );
  const [sessionUsedDailyQuota, setSessionUsedDailyQuota] = useState(false);

  const [phase, setPhase] = useState<'setup' | 'active' | 'summary'>('setup');
  const [startingSession, setStartingSession] = useState(false);
  const [sessionQuestions, setSessionQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Per-question live timing & session records
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);
  const qStartTimeRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());
  const [attemptsLog, setAttemptsLog] = useState<
    { question: Question; selectedIndex: number; isCorrect: boolean; durationSeconds: number }[]
  >([]);

  // Anti-stress & tablet scratchpad
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [reportTarget, setReportTarget] = useState<Question | null>(null);

  // Mobile Thumb Quiz Bar staged selection
  const [thumbDraftOption, setThumbDraftOption] = useState<number | null>(null);

  // Classroom / Projector Mode (1.5x text, full-width options, hidden menus, teacher reveal toggle)
  const [localProjector, setLocalProjector] = useState(false);
  const [projectorReveal, setProjectorReveal] = useState(false);
  const isProjector = projectorProp !== undefined ? projectorProp : localProjector;
  const setProjector = useCallback(
    (next: boolean) => {
      if (onProjectorModeChange) onProjectorModeChange(next);
      else setLocalProjector(next);
      if (!next) setProjectorReveal(false);
    },
    [onProjectorModeChange],
  );

  // Socratic AI Hint state
  const [hintStep, setHintStep] = useState(0);
  const [hintText, setHintText] = useState('');
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState('');

  // Full AI Tutor Explanation after answering
  const [aiExplainText, setAiExplainText] = useState('');
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainError, setAiExplainError] = useState('');

  // 3x "Namuna" batch generator state
  const [twins, setTwins] = useState<CloneQuestion[]>([]);
  const [twinsLoading, setTwinsLoading] = useState(false);
  const [twinsError, setTwinsError] = useState('');
  const [twinSelections, setTwinSelections] = useState<Record<number, number>>({});

  const publishedQuestions = useMemo(
    () => questions.filter((q) => q.status === 'published'),
    [questions],
  );
  const dueErrors = useMemo(() => getDueErrorBankItems(errorBank, false), [errorBank]);
  const allActiveErrors = useMemo(() => getDueErrorBankItems(errorBank, true), [errorBank]);

  const currentQuestion = sessionQuestions[currentIdx] || null;
  const currentIrtLevel = currentQuestion
    ? getQuestionIrtLevel(currentQuestion.difficulty)
    : getTargetIrtLevelFromTheta(theta);

  useEffect(() => {
    onActiveQuizMobileChange?.(phase === 'active' && !isProjector);
    return () => onActiveQuizMobileChange?.(false);
  }, [phase, isProjector, onActiveQuizMobileChange]);

  useEffect(() => {
    if (!isProjector) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProjector(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isProjector, setProjector]);

  useEffect(() => {
    setThumbDraftOption(null);
    setProjectorReveal(false);
  }, [currentIdx, phase]);

  const startAdaptiveOrMode = useCallback(
    async (opts?: {
      nextMode?: SessionMode;
      nodeId?: string;
      templateId?: string;
      includeAllErrors?: boolean;
      subject?: Subject | 'aralash';
      count?: number;
    }) => {
      const m = opts?.nextMode || mode;
      const subj = opts?.subject || selectedSubject;
      const nodeId = opts?.nodeId !== undefined ? opts.nodeId : selectedNodeId;
      const tplId = opts?.templateId !== undefined ? opts.templateId : selectedTemplateId;
      const starterTopicFree = isFreeStarterNode(nodeId);
      const isQuotaSession = isFreeDailyUser && !starterTopicFree && m !== 'error_bank';

      if (m === 'omr') {
        onModeChange?.('omr');
        return;
      }

      if (isQuotaSession && getDailyFreeUsage(usageUid).completedCount >= DAILY_FREE_LIMIT) {
        setDailyCompletedCount(getDailyFreeUsage(usageUid).completedCount);
        setMode(m);
        setPhase('setup');
        return;
      }

      const rawCount = opts?.count || sessionCount;
      const count = isQuotaSession ? Math.min(rawCount, DAILY_FREE_LIMIT) : rawCount;

      let picked: Question[] = [];
      if (m === 'dynamic') {
        picked = tplId
          ? Array.from({ length: count }, () => generateDynamicQuestion(tplId))
          : generateDynamicBatch(count, nodeId || undefined);
      } else if (m === 'error_bank') {
        const items = opts?.includeAllErrors
          ? allActiveErrors
          : dueErrors.length > 0
            ? dueErrors
            : allActiveErrors;
        picked = getErrorBankAsQuestions(items).slice(0, Math.max(5, count));
      } else {
        let pool = publishedQuestions;
        if (onEnsureSubjectQuestions) {
          const requiredScope: Subject | 'aralash' = nodeId ? 'aralash' : subj;
          const shouldLoad =
            requiredScope === 'aralash' || !pool.some((q) => q.subject === requiredScope);
          if (shouldLoad) {
            setStartingSession(true);
            try {
              const loaded = await onEnsureSubjectQuestions(requiredScope);
              if (loaded.length > 0) {
                pool = loaded.filter((q) => q.status === 'published');
              }
            } finally {
              setStartingSession(false);
            }
          }
        }
        if (nodeId) {
          const byNode = pool.filter((q) => classifyQuestionSkill(q).nodeId === nodeId);
          if (byNode.length > 0) pool = byNode;
        } else if (subj !== 'aralash') {
          pool = pool.filter((q) => q.subject === subj);
        }
        const wrongPoolIds = userProfile?.wrongQuestionIds || localWrongIds;
        picked = selectAdaptiveQuestionOrder(pool, theta, count, wrongPoolIds);
        // If micro-topic has fewer than count questions, top up with dynamic generator templates
        if (picked.length < Math.min(count, 5) && nodeId) {
          const extra = generateDynamicBatch(Math.min(count, 5) - picked.length, nodeId);
          picked = [...picked, ...extra];
        }
      }

      if (picked.length === 0) return;

      setMode(m);
      setSessionUsedDailyQuota(isQuotaSession);
      onModeChange?.(m);
      setSessionQuestions(picked);
      setCurrentIdx(0);
      setSelectedOption(null);
      setSubmitted(false);
      setAttemptsLog([]);
      setHintStep(0);
      setHintText('');
      setHintError('');
      setAiExplainText('');
      setAiExplainError('');
      setQuestionElapsedSec(0);
      qStartTimeRef.current = Date.now();
      sessionStartRef.current = Date.now();
      setPhase('active');
    },
    [
      mode,
      selectedSubject,
      selectedNodeId,
      selectedTemplateId,
      sessionCount,
      isFreeDailyUser,
      usageUid,
      allActiveErrors,
      dueErrors,
      publishedQuestions,
      onEnsureSubjectQuestions,
      userProfile?.wrongQuestionIds,
      localWrongIds,
      theta,
      onModeChange,
    ],
  );

  // Auto-launch when navigated from Skill Tree, Analytics, or Home shortcuts
  useEffect(() => {
    if (!launchConfig) return;
    if (launchConfig.nodeId) setSelectedNodeId(launchConfig.nodeId);
    if (launchConfig.templateId) setSelectedTemplateId(launchConfig.templateId);
    if (launchConfig.preset?.subject) setSelectedSubject(launchConfig.preset.subject);

    if (launchConfig.openSetup && launchConfig.mode && launchConfig.mode !== 'omr') {
      setMode(launchConfig.mode);
      onModeChange?.(launchConfig.mode);
      setPhase('setup');
    } else if (launchConfig.mode) {
      const requestedCount = launchConfig.preset?.questionCount;
      if (requestedCount === 5 || requestedCount === 15) {
        setSessionCount(isFreeDailyUser && !isFreeStarterNode(launchConfig.nodeId || '') ? 5 : requestedCount);
      }
      void startAdaptiveOrMode({
        nextMode: launchConfig.mode,
        nodeId: launchConfig.nodeId || '',
        templateId: launchConfig.templateId || '',
        includeAllErrors: launchConfig.includeAllErrors,
        subject: launchConfig.preset?.subject,
        count: requestedCount,
      });
    }
    onClearLaunchConfig();
  }, [launchConfig, startAdaptiveOrMode, onClearLaunchConfig, onModeChange, isFreeDailyUser]);

  // Live per-question stopwatch
  useEffect(() => {
    if (phase !== 'active' || submitted) return;
    const id = window.setInterval(() => {
      setQuestionElapsedSec(Math.round((Date.now() - qStartTimeRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, submitted, currentIdx]);

  const buildFallbackHint = (q: Question, step: number): string => {
    if (q.socraticHint && step === 1) return q.socraticHint;
    const rawExp = (q.explanation || '').trim();
    const correctOpt = (q.options[q.correctIndex] || '').trim();
    const correctLetter = ['A', 'B', 'C', 'D'][q.correctIndex] || '';

    const sanitizeHint = (txt: string): string => {
      let cleaned = txt
        .replace(/(?:to['‘’`]?g['‘’`]?ri\s+)?javob\s*[:\-–].*$/i, '')
        .trim();
      if (correctOpt && correctOpt.length >= 2) {
        const escaped = correctOpt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        cleaned = cleaned.replace(new RegExp(`(?<!\\w)${escaped}(?!\\w)`, 'gi'), '...');
      }
      if (correctLetter) {
        cleaned = cleaned.replace(new RegExp(`\\b${correctLetter}\\)\\s*`, 'g'), '');
      }
      return cleaned.trim();
    };

    const sentences = rawExp
      .split(/(?<=[.!?])\s+/)
      .map((s) => sanitizeHint(s))
      .filter((s) => s.length >= 12);

    if (step === 1) {
      if (q.socraticHint) return q.socraticHint;
      if (sentences.length > 0) {
        return `Birinchi qadam: ${sentences[0]} Davomini o‘zingiz hisoblab ko‘ring.`;
      }
      if (q.subject === 'matematika') {
        return `Mavzu: ${q.topic}. Savolda berilgan sonlarni alohida yozib oling va qaysi amal birinchi bajarilishini aniqlang.`;
      }
      if (q.subject === 'mantiq') {
        return `Mavzu: ${q.topic}. Shartdagi bog‘liqlik yoki ketma-ketlik qoidasini topishga harakat qiling va ortiqcha variantlarni chiqarib tashlang.`;
      }
      return `Mavzu: ${q.topic}. Gapning ma’nosiga va asosiy kalit so‘ziga e’tibor berib, eng mos variantni solishtiring.`;
    }

    if (sentences.length >= 2) {
      return `Yana bir ishora: ${sentences.slice(0, 2).join(' ')} Yakuniy natijani o‘zingiz tekshirib tanlang.`;
    }
    if (sentences.length === 1) {
      return `${sentences[0]} Endi barcha 4 ta variantni shu qoidaga solishtirib, to‘g‘risini belgilang.`;
    }
    return `Har bir variantni savol shartiga birma-bir qo‘yib tekshiring — mos kelmaydiganlarini chiqarib tashlasangiz, to‘g‘ri javob qoladi.`;
  };

  const handleRequestHint = useCallback(async () => {
    if (!currentQuestion || hintLoading || submitted) return;
    const nextStep = Math.min(2, hintStep + 1);
    setHintError('');

    // Use verified built-in Socratic hint first on step 1 for dynamic offline questions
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

  const handleAskAiExplain = async () => {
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
  };

  const handleGenerateTwins = async () => {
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

      // Corrupt JSON, empty/duplicate options, or server error -> seamlessly use seedData fallback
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
  };

  const handleSelectAndCheck = useCallback(
    (optIdx: number) => {
      if (!currentQuestion || submitted) return;
      const elapsed = Math.max(1, Math.round((Date.now() - qStartTimeRef.current) / 1000));
      setSelectedOption(optIdx);
      setSubmitted(true);
      setQuestionElapsedSec(elapsed);

      const isCorrect = optIdx === currentQuestion.correctIndex;
      setAttemptsLog((prev) => [
        ...prev,
        {
          question: currentQuestion,
          selectedIndex: optIdx,
          isCorrect,
          durationSeconds: elapsed,
        },
      ]);
    },
    [currentQuestion, submitted],
  );

  const handleNext = useCallback(async () => {
    if (!submitted) return;
    if (currentIdx < sessionQuestions.length - 1) {
      setCurrentIdx((i) => i + 1);
      setSelectedOption(null);
      setSubmitted(false);
      setHintStep(0);
      setHintText('');
      setHintError('');
      setAiExplainText('');
      setAiExplainError('');
      setTwins([]);
      setTwinsError('');
      setTwinSelections({});
      setQuestionElapsedSec(0);
      qStartTimeRef.current = Date.now();
      return;
    }

    // Complete session
    const totalDuration = Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000));
    const correctCount = attemptsLog.filter((a) => a.isCorrect).length;
    const wrongIds = attemptsLog.filter((a) => !a.isCorrect).map((a) => a.question.id);
    const completedIds = attemptsLog.filter((a) => a.isCorrect).map((a) => a.question.id);
    const xpEarned = attemptsLog.reduce((sum, a) => {
      const w = IRT_META[getQuestionIrtLevel(a.question.difficulty)].xpWeight;
      return sum + (a.isCorrect ? w : 3);
    }, 10);

    const attempts: Omit<QuestionAttempt, 'createdAt'>[] = attemptsLog.map((a, idx) => ({
      id: `att_${Date.now()}_${idx}`,
      userId: userProfile?.uid || '',
      questionId: a.question.id,
      subject: a.question.subject,
      isCorrect: a.isCorrect,
      selectedIndex: a.selectedIndex,
      durationSeconds: a.durationSeconds,
      irtLevel: getQuestionIrtLevel(a.question.difficulty),
    }));

    await onCompleteSession({
      subject: selectedSubject,
      correctCount,
      totalCount: attemptsLog.length,
      xpEarned,
      durationSeconds: totalDuration,
      attempts,
      wrongIds,
      completedIds,
      detailedEntries: attemptsLog.map((a) => ({
        question: a.question,
        isCorrect: a.isCorrect,
        durationSeconds: a.durationSeconds,
      })),
    });

    if (sessionUsedDailyQuota && userProfile?.uid) {
      const updatedUsage = recordDailyFreeUsage(userProfile.uid, attemptsLog.length);
      setDailyCompletedCount(updatedUsage.completedCount);
    }

    setPhase('summary');
  }, [
    submitted,
    currentIdx,
    sessionQuestions.length,
    attemptsLog,
    userProfile?.uid,
    sessionUsedDailyQuota,
    onCompleteSession,
    selectedSubject,
  ]);

  // Keyboard shortcuts: 1-4 / A-D select, Enter/ArrowRight next, H hint
  useEffect(() => {
    if (phase !== 'active' || reportTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();

      if (!submitted) {
        if (['1', '2', '3', '4'].includes(key)) {
          handleSelectAndCheck(Number(key) - 1);
        } else if (['a', 'b', 'c', 'd'].includes(key)) {
          const idx = OPTION_LETTERS.indexOf(key.toUpperCase() as (typeof OPTION_LETTERS)[number]);
          if (idx >= 0) handleSelectAndCheck(idx);
        } else if (key === 'h') {
          void handleRequestHint();
        }
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
        void handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, mode, reportTarget, submitted, handleSelectAndCheck, handleNext, handleRequestHint]);

  const activeNodeDef = selectedNodeId
    ? SKILL_NODES.find((n) => n.id === selectedNodeId) || null
    : null;

  const modeTabs: { id: SessionMode; label: string; badge?: string }[] = [
    { id: 'adaptive', label: 'Adaptiv mashq' },
    { id: 'dynamic', label: 'Cheksiz mashq' },
    {
      id: 'error_bank',
      label: 'Xatolar savatchasi',
      badge: dueErrors.length > 0 ? String(dueErrors.length) : undefined,
    },
  ];

  const handleProjectorPrev = () => {
    if (currentIdx <= 0) return;
    setCurrentIdx((i) => i - 1);
    setSelectedOption(null);
    setSubmitted(false);
    setProjectorReveal(false);
    setThumbDraftOption(null);
    setQuestionElapsedSec(0);
    qStartTimeRef.current = Date.now();
  };

  const handleProjectorNext = () => {
    if (submitted) {
      void handleNext();
      return;
    }
    if (currentIdx < sessionQuestions.length - 1) {
      setCurrentIdx((i) => i + 1);
      setSelectedOption(null);
      setSubmitted(false);
      setProjectorReveal(false);
      setThumbDraftOption(null);
      setQuestionElapsedSec(0);
      qStartTimeRef.current = Date.now();
    }
  };

  return (
    <ContentProtectionGuard>
    <div
      className={
        isProjector && phase === 'active'
          ? 'w-full min-h-screen overflow-x-hidden bg-[#F4F8FF] px-3 sm:px-8 lg:px-14 py-5 sm:py-6 space-y-5'
          : 'max-w-[1280px] mx-auto overflow-x-hidden px-3 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6'
      }
    >
      {/* Mode Switcher Bar (hidden in Projector Mode so header stays clean) */}
      {!isProjector && (
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border-[1.5px] border-[#D6E4F7] shadow-sm max-w-full">
            {modeTabs.map((tab) => {
              const active = mode === tab.id;
              const activeCls =
                tab.id === 'dynamic'
                  ? 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm'
                  : tab.id === 'error_bank'
                    ? 'bg-gradient-to-r from-[#EA580C] to-[#E11D48] text-white shadow-sm'
                    : 'bg-gradient-to-r from-[#2563EB] to-[#0284C7] text-white shadow-sm';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    onModeChange?.(tab.id);
                    setPhase('setup');
                  }}
                  className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer max-w-full break-words leading-tight ${
                    active
                      ? activeCls
                      : 'text-[#425470] hover:bg-[#EFF6FF] hover:text-[#0F2140]'
                  }`}
                >
                  {tab.id === 'dynamic' && <RefreshCw className="w-3.5 h-3.5" />}
                  {tab.id === 'error_bank' && <RotateCcw className="w-3.5 h-3.5" />}
                  {tab.id === 'adaptive' && <TrendingUp className="w-3.5 h-3.5" />}
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                        active ? 'bg-white text-[#E11D48]' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="text-xs font-semibold text-[#425470] tabular-nums bg-white px-3.5 py-2 rounded-xl border border-[#D6E4F7]">
            Bilim darajangiz:{' '}
            <strong className="text-[#1D4ED8] font-mono">
              {IRT_META[getTargetIrtLevelFromTheta(theta)].label}
            </strong>
          </div>
        </div>
      )}

      {phase === 'setup' ? (
        <div className="card-soft rounded-3xl overflow-hidden max-w-3xl mx-auto">
          <div
            aria-hidden="true"
            className={`h-1.5 w-full ${
              mode === 'dynamic'
                ? 'bg-gradient-to-r from-[#0D9488] to-[#10B981]'
                : mode === 'error_bank'
                  ? 'bg-gradient-to-r from-[#EA580C] to-[#E11D48]'
                  : 'bg-gradient-to-r from-[#2563EB] via-[#0284C7] to-[#0D9488]'
            }`}
          />
          <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140]">
              {mode === 'dynamic'
                ? 'Cheksiz mashq (yangi sonlar)'
                : mode === 'error_bank'
                  ? 'Qayta ishlash savatchasi (3 / 7 / 14 kun)'
                  : 'Adaptiv mashg‘ulot'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {mode === 'dynamic'
                ? 'Har safar sonlar va shartlar avtomatik o‘zgaradi — javobni yodlab olishning oldini oladi va offline ishlaydi.'
                : mode === 'error_bank'
                  ? `Sizda ${dueErrors.length} ta bugun qaytariladigan va jami ${allActiveErrors.length} ta faol xato savol mavjud.`
                  : 'Savol qiyinligi (A · B · C) javoblaringizga qarab avtomatik moslashadi. Klaviatura: 1–4 / A–D, H — yordam.'}
            </p>
          </div>

          {activeNodeDef && mode !== 'error_bank' && (
            <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-between gap-3">
              <div className="text-xs text-[#1E3A8A]">
                <div className="font-semibold">{activeNodeDef.pathLabel}</div>
                <div className="opacity-80">{activeNodeDef.title}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId('')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer shrink-0"
              >
                Tozalash
              </button>
            </div>
          )}

          {mode === 'adaptive' && !activeNodeDef && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#10203A]">Yo‘nalish</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'aralash' as const, label: 'Aralash' },
                  { id: 'matematika' as const, label: 'Matematika' },
                  { id: 'mantiq' as const, label: 'Mantiq' },
                  { id: 'ingliz_tili' as const, label: 'Ingliz tili' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedSubject(s.id);
                      void onEnsureSubjectQuestions?.(s.id);
                    }}
                    className={`h-11 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      selectedSubject === s.id
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#10203A] border-[#DDE6F2] hover:bg-slate-50'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode !== 'error_bank' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#10203A]">Savollar soni</div>
              <div className="grid grid-cols-3 gap-2 max-w-sm">
                {([5, 10, 15] as const).map((cnt) => {
                  const lockedByFreePlan =
                    isFreeDailyUser && !isFreeStarterNode(selectedNodeId) && cnt > DAILY_FREE_LIMIT;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      disabled={lockedByFreePlan}
                      onClick={() => setSessionCount(cnt)}
                      className={`h-11 rounded-xl border font-mono text-sm font-bold transition-colors ${
                        lockedByFreePlan
                          ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                          : sessionCount === cnt
                            ? 'bg-[#10203A] text-white border-[#10203A] cursor-pointer'
                            : 'bg-white text-[#10203A] border-[#DDE6F2] hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      {cnt} ta
                    </button>
                  );
                })}
              </div>
              {isFreeDailyUser && !isFreeStarterNode(selectedNodeId) && !dailyLimitReached && (
                <p className="text-xs text-[#425470]">
                  Bepul tarifda kuniga 1 marta <strong className="text-[#0F2140]">5 ta savol</strong> ochiladi.
                </p>
              )}
            </div>
          )}

          {dailyLimitReached && mode !== 'error_bank' && !isFreeStarterNode(selectedNodeId) && (
            <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 space-y-3">
              <p className="text-sm font-semibold text-[#92400E] leading-relaxed">
                {DAILY_FREE_LIMIT_MESSAGE}
              </p>
              {onOpenSubscription && (
                <button
                  type="button"
                  onClick={() => onOpenSubscription()}
                  className="btn-gold-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Crown className="w-4 h-4 shrink-0" />
                  <span>Obunani faollashtirish</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {mode === 'error_bank' ? (
              allActiveErrors.length === 0 ? (
                <div className="text-sm text-emerald-700 font-medium">
                  Hozircha xato savollar yo‘q! Adaptiv mashqni boshlab ko‘ring.
                </div>
              ) : (
                <>
                  {dueErrors.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startAdaptiveOrMode({ nextMode: 'error_bank', includeAllErrors: false })}
                      className="h-12 px-6 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      Bugungi navbatni boshlash ({dueErrors.length})
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startAdaptiveOrMode({ nextMode: 'error_bank', includeAllErrors: true })}
                    className="btn-primary-soft h-12 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    Barcha faol xatolarni qaytarish ({allActiveErrors.length})
                  </button>
                </>
              )
            ) : dailyLimitReached && !isFreeStarterNode(selectedNodeId) ? null : (
              <>
                <button
                  type="button"
                  disabled={startingSession || questionsLoading}
                  onClick={() => void startAdaptiveOrMode()}
                  className="btn-primary-soft h-12 px-7 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {startingSession || questionsLoading ? 'Savollar yuklanmoqda...' : 'Mashqni boshlash'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={startingSession || questionsLoading}
                  onClick={() => {
                    void startAdaptiveOrMode();
                    setProjector(true);
                  }}
                  className="h-12 px-5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1E3A8A] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Monitor className="w-4 h-4 text-[#2563EB]" />
                  <span>Sinf doskasi (Proyektor) rejimi</span>
                </button>
              </>
            )}
          </div>
          </div>
        </div>
      ) : phase === 'summary' ? (
        <SessionSummaryModal
          attemptsLog={attemptsLog}
          onRestart={() => startAdaptiveOrMode()}
          onNavigateAnalytics={onNavigateAnalytics}
          onNavigateRanking={onNavigateRanking}
          dailyLimitMessage={
            sessionUsedDailyQuota && dailyLimitReached ? DAILY_FREE_LIMIT_MESSAGE : undefined
          }
          onOpenSubscription={onOpenSubscription}
        />
      ) : (
        /* Active Question Workspace */
        currentQuestion && (
          <div className={isProjector ? 'w-full space-y-5' : 'max-w-4xl mx-auto space-y-4 pb-36 md:pb-4'}>
            {/* Progress & Live Metrics Bar (switches to full Teacher Control Bar in Projector Mode) */}
            {isProjector ? (
              <div className="rounded-2xl bg-white border border-[#D6E4F7] shadow-sm px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-[#1D4ED8]">
                    <Monitor className="w-4 h-4" />
                    Sinf doskasi rejimi
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono text-base font-extrabold text-[#10203A] tabular-nums">
                    Savol {currentIdx + 1} / {sessionQuestions.length}
                  </span>
                  <span className="text-slate-300 hidden sm:inline">·</span>
                  <span className="text-sm font-semibold text-slate-600 hidden sm:inline">
                    {currentQuestion.topic}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIdx <= 0}
                    onClick={handleProjectorPrev}
                    className="h-10 px-3.5 rounded-xl border border-[#DDE6F2] bg-white hover:bg-slate-50 text-sm font-bold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Oldingi
                  </button>

                  <button
                    type="button"
                    onClick={() => setProjectorReveal((v) => !v)}
                    className={`h-10 px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      projectorReveal || submitted
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-amber-500 hover:bg-amber-600 text-white'
                    }`}
                  >
                    {projectorReveal || submitted ? (
                      <>
                        <EyeOff className="w-4 h-4" />
                        Javobni yashirish
                      </>
                    ) : (
                      <>
                        <Eye className="w-4 h-4" />
                        Javobni ko‘rsatish
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!submitted && currentIdx >= sessionQuestions.length - 1}
                    onClick={handleProjectorNext}
                    className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {currentIdx < sessionQuestions.length - 1 ? 'Keyingi' : 'Natija'}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowScratchpad((v) => !v)}
                    className={`h-10 px-3.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      showScratchpad
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                        : 'bg-white border-[#DDE6F2] text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <PenTool className="w-4 h-4" />
                    Qoralama
                  </button>

                  <button
                    type="button"
                    onClick={() => setProjector(false)}
                    className="h-10 px-3.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-sm font-bold text-[#10203A] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Minimize2 className="w-4 h-4" />
                    Chiqish
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-bold text-[#10203A] tabular-nums">
                    {currentIdx + 1} / {sessionQuestions.length}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-xs font-semibold text-[#2563EB]">
                    {IRT_META[currentIrtLevel].label}
                  </span>
                  {currentQuestion.isDynamic && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs font-semibold text-[#0D9488]">Cheksiz mashq</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className={`h-8 px-2.5 rounded-lg border text-xs font-mono font-semibold tabular-nums inline-flex items-center gap-1.5 ${
                      questionElapsedSec > IRT_META[currentIrtLevel].targetSeconds * 1.4
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-white border-[#DDE6F2] text-slate-700'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {questionElapsedSec}s
                  </div>

                  <button
                    type="button"
                    onClick={() => setProjector(true)}
                    className="hidden sm:inline-flex h-8 px-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-semibold items-center gap-1.5 cursor-pointer"
                    title="Darsda katta ekranda/proyektorda ko‘rsatish"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Sinf doskasi (Proyektor)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowScratchpad((v) => !v)}
                    className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      showScratchpad
                        ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8]'
                        : 'bg-white border-[#DDE6F2] text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Qoralama
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportTarget(currentQuestion)}
                    className="h-8 px-3 rounded-lg border border-[#DDE6F2] bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Savolda xatolik bor</span>
                  </button>
                </div>
              </div>
            )}

            {/* Progress Bar */}
            <div className="h-2.5 rounded-full bg-[#DCE8F8] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#0D9488] to-[#10B981] transition-all duration-300"
                style={{ width: `${Math.max(4, ((currentIdx + (submitted ? 1 : 0)) / sessionQuestions.length) * 100)}%` }}
              />
            </div>

            {/* Question Card */}
            <SessionQuestionCard
              question={currentQuestion}
              isProjector={isProjector}
              projectorReveal={projectorReveal}
              submitted={submitted}
              selectedOption={selectedOption}
              thumbDraftOption={thumbDraftOption}
              onSelectOption={handleSelectAndCheck}
            >

              {/* Socratic Hint Bar (before answer) */}
              {!submitted && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRequestHint()}
                      disabled={hintLoading || hintStep >= 2}
                      className="h-9 px-3.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      <span>
                        {hintLoading
                          ? 'Tayyorlanmoqda...'
                          : hintStep === 0
                            ? 'Yordam olish'
                            : hintStep === 1
                              ? 'Yana yordam olish (2/2)'
                              : 'Yordam berildi'}
                      </span>
                    </button>
                    <span className="text-[11px] text-slate-400 hidden sm:inline">
                      Klaviatura: <span className="font-mono">1–4</span> yoki <span className="font-mono">A–D</span>
                    </span>
                  </div>

                  {hintText && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs sm:text-sm text-amber-950 leading-relaxed flex items-start gap-2.5">
                      <HelpCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div className="flex-1 space-y-2">
                        <div>
                          <div className="font-semibold text-amber-900 text-xs mb-0.5">
                            Ustoz yordami (javobni ochmasdan):
                          </div>
                          {hintText}
                        </div>
                        <AudioHintButton text={hintText} label="Yordamni tinglash" compact />
                      </div>
                    </div>
                  )}

                  {hintError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                      {hintError}
                    </div>
                  )}
                </div>
              )}

              {/* Answer Explanation & Next Action */}
              {submitted && (
                <SessionExplanationBox
                  question={currentQuestion}
                  isLastQuestion={currentIdx >= sessionQuestions.length - 1}
                  isPremium={isSubscriptionActive}
                  onOpenSubscription={onOpenSubscription}
                  aiExplainText={aiExplainText}
                  aiExplainLoading={aiExplainLoading}
                  aiExplainError={aiExplainError}
                  onAskAiExplain={() => void handleAskAiExplain()}
                  twins={twins}
                  twinsLoading={twinsLoading}
                  twinsError={twinsError}
                  twinSelections={twinSelections}
                  onSelectTwinOption={(tIdx, oIdx) =>
                    setTwinSelections((prev) => ({ ...prev, [tIdx]: oIdx }))
                  }
                  onGenerateTwins={() => void handleGenerateTwins()}
                  onNext={() => void handleNext()}
                />
              )}
            </SessionQuestionCard>

            {showScratchpad && <ScratchpadCanvas questionKey={currentQuestion.id} />}

            {/* Mobile Thumb Quiz Bar (< 768px): one-handed A/B/C/D + Confirm/Next */}
            {!isProjector && (
              <div
                data-allow-interact="true"
                className="no-print md:hidden fixed inset-x-0 bottom-0 z-50 max-w-full overflow-x-hidden bg-white/95 backdrop-blur-md border-t border-[#D6E4F7] shadow-[0_-10px_28px_-12px_rgba(15,33,64,0.28)] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] space-y-2"
              >
                <div className="grid grid-cols-4 gap-2 min-w-0">
                  {OPTION_LETTERS.map((letter, idx) => {
                    const isCorrectOpt = idx === currentQuestion.correctIndex;
                    const isPicked = submitted ? selectedOption === idx : thumbDraftOption === idx;
                    let btnCls = 'bg-[#F4F7FC] border-[#CBD5E1] text-[#0F2140] active:scale-95';
                    if (submitted) {
                      if (isCorrectOpt) btnCls = 'bg-emerald-600 border-emerald-600 text-white';
                      else if (isPicked && !isCorrectOpt) btnCls = 'bg-red-600 border-red-600 text-white';
                      else btnCls = 'bg-slate-100 border-slate-200 text-slate-400';
                    } else if (isPicked) {
                      btnCls = 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm';
                    }
                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={submitted}
                        onClick={() => setThumbDraftOption(idx)}
                        className={`min-w-0 min-h-11 py-2 px-1 rounded-xl border-2 font-mono text-base font-extrabold transition-all cursor-pointer disabled:cursor-default ${btnCls}`}
                        aria-label={`${letter} variantini tanlash`}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!submitted && thumbDraftOption === null}
                  onClick={() => {
                    if (submitted) {
                      void handleNext();
                    } else if (thumbDraftOption !== null) {
                      handleSelectAndCheck(thumbDraftOption);
                    }
                  }}
                  className={`w-full h-12 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    submitted
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                      : 'btn-primary-soft'
                  }`}
                >
                  <span>
                    {submitted
                      ? currentIdx < sessionQuestions.length - 1
                        ? 'Keyingi savol'
                        : 'Natijani ko‘rish'
                      : thumbDraftOption !== null
                        ? `Tasdiqlash (${OPTION_LETTERS[thumbDraftOption]})`
                        : 'Variantni tanlang'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )
      )}

      {reportTarget && (
        <QuestionReportModal
          question={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmit={onReportQuestion}
        />
      )}
    </div>
    </ContentProtectionGuard>
  );
}
