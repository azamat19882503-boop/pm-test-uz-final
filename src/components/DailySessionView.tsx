import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  selectBalancedMixedQuestions,
  SKILL_NODES,
} from '../lib/skillTree.ts';
import { generateDynamicBatch, generateDynamicQuestion } from '../lib/dynamicGenerator.ts';
import { getDueErrorBankItems, getErrorBankAsQuestions } from '../lib/offlineSync.ts';
import { OPTION_LETTERS } from '../lib/examUtils.ts';
import {
  DAILY_FREE_LIMIT,
  DEVICE_TRIAL_LIMIT,
  DEVICE_TRIAL_REPLAY_MESSAGE,
  getDailyFreeUsage,
  getDeviceTrialQuestions,
  getNodeTrialScope,
  getTrialFetchSubject,
  hasDeviceTrialQuestions,
  isFreeStarterNode,
  isUserSubscriptionActive,
  matchesTrialScope,
  recordDailyFreeUsage,
  saveDeviceTrialQuestions,
  type PremiumFeatureInfo,
  type TrialScope,
} from '../lib/accessControl.ts';
import { ScratchpadCanvas } from './ScratchpadCanvas.tsx';
import { ContentProtectionGuard } from './ContentProtectionGuard.tsx';
import { QuestionReportModal } from './QuestionReportModal.tsx';
import { SessionQuestionCard } from './session/SessionQuestionCard.tsx';
import { SessionExplanationBox } from './session/SessionExplanationBox.tsx';
import { SessionSummaryModal } from './session/SessionSummaryModal.tsx';
import { SessionModeSwitcher } from './session/SessionModeSwitcher.tsx';
import { SessionSetupPanel } from './session/SessionSetupPanel.tsx';
import { SessionProgressHeader } from './session/SessionProgressHeader.tsx';
import { SessionHintBar } from './session/SessionHintBar.tsx';
import { SessionMobileThumbBar } from './session/SessionMobileThumbBar.tsx';
import { useSessionAi } from './session/useSessionAi.ts';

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
  const isUnsubscribed = !isSubscriptionActive;
  const isFreeDailyUser = Boolean(userProfile && !isSubscriptionActive);
  const usageUid = userProfile?.uid || 'guest';
  const [dailyCompletedCount, setDailyCompletedCount] = useState<number>(
    () => (userProfile ? getDailyFreeUsage(userProfile.uid).completedCount : 0),
  );
  const [trialVersion, setTrialVersion] = useState(0);
  const dailyLimitReached = isFreeDailyUser && dailyCompletedCount >= DAILY_FREE_LIMIT;

  useEffect(() => {
    setDailyCompletedCount(userProfile?.uid ? getDailyFreeUsage(userProfile.uid).completedCount : 0);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!isSubscriptionActive) {
      setSessionCount(DEVICE_TRIAL_LIMIT);
    }
  }, [isSubscriptionActive]);

  const [mode, setMode] = useState<SessionMode>(
    launchConfig?.mode && launchConfig.mode !== 'omr' ? launchConfig.mode : 'adaptive',
  );
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'aralash'>('aralash');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(launchConfig?.nodeId || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(launchConfig?.templateId || '');
  const [sessionCount, setSessionCount] = useState<5 | 10 | 15>(
    isUnsubscribed ? DEVICE_TRIAL_LIMIT : 10,
  );
  const [sessionUsedDailyQuota, setSessionUsedDailyQuota] = useState(false);

  const selectedNodeDomain = selectedNodeId
    ? SKILL_NODES.find((n) => n.id === selectedNodeId)?.domain
    : undefined;
  const activeTrialScope: TrialScope =
    mode === 'adaptive'
      ? selectedNodeDomain
        ? getNodeTrialScope(selectedNodeDomain)
        : selectedSubject
      : 'aralash';
  const hasDeviceTrial = useMemo(
    () => isUnsubscribed && hasDeviceTrialQuestions(activeTrialScope),
    [isUnsubscribed, activeTrialScope, trialVersion],
  );
  const activeSessionScopeRef = useRef<TrialScope>(activeTrialScope);

  const [phase, setPhase] = useState<'setup' | 'active' | 'summary'>('setup');
  const [startingSession, setStartingSession] = useState(false);
  const [sessionQuestions, setSessionQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);
  const qStartTimeRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());
  const [attemptsLog, setAttemptsLog] = useState<
    { question: Question; selectedIndex: number; isCorrect: boolean; durationSeconds: number }[]
  >([]);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [reportTarget, setReportTarget] = useState<Question | null>(null);
  const [thumbDraftOption, setThumbDraftOption] = useState<number | null>(null);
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

  const ai = useSessionAi({ currentQuestion, selectedOption, submitted, onAiUsed });
  const { resetAiState, handleRequestHint } = ai;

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
      const isQuotaSession = isFreeDailyUser && !isFreeStarterNode(nodeId) && m !== 'error_bank';
      const isTrialSession = isUnsubscribed && m !== 'error_bank';

      if (m === 'omr') return onModeChange?.('omr');
      if (!isTrialSession && isQuotaSession && getDailyFreeUsage(usageUid).completedCount >= DAILY_FREE_LIMIT) {
        setDailyCompletedCount(getDailyFreeUsage(usageUid).completedCount);
        setMode(m);
        setPhase('setup');
        return;
      }

      const rawCount = opts?.count || sessionCount;
      const count = isTrialSession
        ? Math.min(rawCount, DEVICE_TRIAL_LIMIT)
        : isQuotaSession
          ? Math.min(rawCount, DAILY_FREE_LIMIT)
          : rawCount;
      const targetNodeDomain = nodeId
        ? SKILL_NODES.find((n) => n.id === nodeId)?.domain
        : undefined;
      const trialScope: TrialScope =
        m === 'adaptive'
          ? targetNodeDomain
            ? getNodeTrialScope(targetNodeDomain)
            : subj
          : 'aralash';
      const fetchScope = getTrialFetchSubject(trialScope);
      let picked: Question[] = [];

      if (isTrialSession && hasDeviceTrialQuestions(trialScope)) {
        let poolForTrial = publishedQuestions;
        let trialPicked = getDeviceTrialQuestions(poolForTrial, trialScope);
        if (trialPicked.length === 0 && onEnsureSubjectQuestions) {
          setStartingSession(true);
          try {
            const loaded = await onEnsureSubjectQuestions(fetchScope);
            if (loaded.length > 0) {
              poolForTrial = loaded.filter((q) => q.status === 'published');
              trialPicked = getDeviceTrialQuestions(poolForTrial, trialScope);
            }
          } finally {
            setStartingSession(false);
          }
        }
        // Upgrade a legacy single-subject 'aralash' trial once so mixed mode spans all 3 subjects
        if (
          trialScope === 'aralash' &&
          m === 'adaptive' &&
          !nodeId &&
          trialPicked.length > 0 &&
          new Set(trialPicked.map((q) => q.subject)).size < 3
        ) {
          if (new Set(poolForTrial.map((q) => q.subject)).size < 3 && onEnsureSubjectQuestions) {
            setStartingSession(true);
            try {
              const loaded = await onEnsureSubjectQuestions('aralash');
              if (loaded.length > 0) {
                poolForTrial = loaded.filter((q) => q.status === 'published');
              }
            } finally {
              setStartingSession(false);
            }
          }
          const availableSubjects = new Set(poolForTrial.map((q) => q.subject));
          const trialSubjects = new Set(trialPicked.map((q) => q.subject));
          if (availableSubjects.size > trialSubjects.size) {
            const balanced = selectBalancedMixedQuestions(
              poolForTrial,
              theta,
              count,
              userProfile?.wrongQuestionIds || localWrongIds,
            );
            if (balanced.length > 0) {
              trialPicked = saveDeviceTrialQuestions(balanced, 'aralash', { forceReplace: true });
              setTrialVersion((v) => v + 1);
            }
          }
        }
        if (trialPicked.length > 0) {
          picked = trialPicked;
        }
      }

      if (picked.length === 0) {
        if (m === 'dynamic') {
          picked = tplId
            ? Array.from({ length: count }, () => generateDynamicQuestion(tplId))
            : generateDynamicBatch(count, nodeId || undefined);
        } else if (m === 'error_bank') {
          const items = opts?.includeAllErrors ? allActiveErrors : dueErrors.length > 0 ? dueErrors : allActiveErrors;
          picked = getErrorBankAsQuestions(items).slice(0, Math.max(5, count));
        } else {
          let pool = publishedQuestions;
          if (onEnsureSubjectQuestions) {
            const scope: Subject | 'aralash' = nodeId ? fetchScope : subj;
            const hasAllThree = new Set(pool.map((q) => q.subject)).size >= 3;
            const needsDomainFill = Boolean(
              nodeId &&
                targetNodeDomain &&
                isTrialSession &&
                pool.filter((q) => matchesTrialScope(q, trialScope)).length < count,
            );
            if (
              needsDomainFill ||
              (scope === 'aralash' && !hasAllThree) ||
              (scope !== 'aralash' && !pool.some((q) => q.subject === scope))
            ) {
              setStartingSession(true);
              try {
                const loaded = await onEnsureSubjectQuestions(scope);
                if (loaded.length > 0) pool = loaded.filter((q) => q.status === 'published');
              } finally {
                setStartingSession(false);
              }
            }
          }
          const wrongIds = userProfile?.wrongQuestionIds || localWrongIds;
          if (nodeId && targetNodeDomain && isTrialSession) {
            const seenIds = new Set<string>();
            const seededFromTrials: Question[] = [];
            const priorTrialSources: Question[] = [
              ...getDeviceTrialQuestions(pool, 'aralash'),
              ...(fetchScope !== 'aralash' ? getDeviceTrialQuestions(pool, fetchScope) : []),
            ];
            for (const q of priorTrialSources) {
              if (seededFromTrials.length >= count) break;
              if (!seenIds.has(q.id) && matchesTrialScope(q, trialScope)) {
                seenIds.add(q.id);
                seededFromTrials.push(q);
              }
            }
            const remaining = count - seededFromTrials.length;
            const domainPool = pool.filter(
              (q) => matchesTrialScope(q, trialScope) && !seenIds.has(q.id),
            );
            const nodePool = domainPool.filter((q) => classifyQuestionSkill(q).nodeId === nodeId);
            const extraNodePicked =
              remaining > 0 && nodePool.length > 0
                ? selectAdaptiveQuestionOrder(nodePool, theta, remaining, wrongIds)
                : [];
            for (const q of extraNodePicked) seenIds.add(q.id);
            const stillRemaining = count - seededFromTrials.length - extraNodePicked.length;
            const restDomainPool = domainPool.filter((q) => !seenIds.has(q.id));
            const extraDomainPicked =
              stillRemaining > 0 && restDomainPool.length > 0
                ? selectAdaptiveQuestionOrder(restDomainPool, theta, stillRemaining, wrongIds)
                : [];
            picked = [...seededFromTrials, ...extraNodePicked, ...extraDomainPicked].slice(0, count);
          } else if (nodeId) {
            const byNode = pool.filter((q) => classifyQuestionSkill(q).nodeId === nodeId);
            if (byNode.length > 0) pool = byNode;
            picked = selectAdaptiveQuestionOrder(pool, theta, count, wrongIds);
          } else if (subj === 'aralash') {
            picked = selectBalancedMixedQuestions(pool, theta, count, wrongIds);
          } else {
            pool = pool.filter((q) => q.subject === subj);
            picked = selectAdaptiveQuestionOrder(pool, theta, count, wrongIds);
          }
          if (picked.length < Math.min(count, 5) && nodeId) {
            picked = [...picked, ...generateDynamicBatch(Math.min(count, 5) - picked.length, nodeId)];
          }
        }
        if (picked.length > 0 && isTrialSession) {
          picked = saveDeviceTrialQuestions(picked, trialScope);
          setTrialVersion((v) => v + 1);
        }
      }

      if (picked.length === 0) return;
      activeSessionScopeRef.current = trialScope;
      setMode(m);
      setSessionUsedDailyQuota(isQuotaSession);
      onModeChange?.(m);
      setSessionQuestions(picked);
      setCurrentIdx(0);
      setSelectedOption(null);
      setSubmitted(false);
      setAttemptsLog([]);
      resetAiState(false);
      setQuestionElapsedSec(0);
      qStartTimeRef.current = Date.now();
      sessionStartRef.current = Date.now();
      setPhase('active');
    },
    [
      mode, selectedSubject, selectedNodeId, selectedTemplateId, sessionCount,
      isFreeDailyUser, isUnsubscribed, usageUid, allActiveErrors, dueErrors, publishedQuestions,
      onEnsureSubjectQuestions, userProfile?.wrongQuestionIds, localWrongIds, theta, onModeChange, resetAiState,
    ],
  );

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
        setSessionCount(isUnsubscribed ? DEVICE_TRIAL_LIMIT : requestedCount);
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
  }, [launchConfig, startAdaptiveOrMode, onClearLaunchConfig, onModeChange, isUnsubscribed]);

  useEffect(() => {
    if (phase !== 'active' || submitted) return;
    const id = window.setInterval(() => {
      setQuestionElapsedSec(Math.round((Date.now() - qStartTimeRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, submitted, currentIdx]);

  const handleSelectAndCheck = useCallback(
    (optIdx: number) => {
      if (!currentQuestion || submitted) return;
      const elapsed = Math.max(1, Math.round((Date.now() - qStartTimeRef.current) / 1000));
      setSelectedOption(optIdx);
      setSubmitted(true);
      setQuestionElapsedSec(elapsed);
      setAttemptsLog((prev) => [
        ...prev,
        { question: currentQuestion, selectedIndex: optIdx, isCorrect: optIdx === currentQuestion.correctIndex, durationSeconds: elapsed },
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
      resetAiState(true);
      setQuestionElapsedSec(0);
      qStartTimeRef.current = Date.now();
      return;
    }
    const totalDuration = Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000));
    const xpEarned = attemptsLog.reduce(
      (sum, a) => sum + (a.isCorrect ? IRT_META[getQuestionIrtLevel(a.question.difficulty)].xpWeight : 3),
      10,
    );
    await onCompleteSession({
      subject: selectedSubject,
      correctCount: attemptsLog.filter((a) => a.isCorrect).length,
      totalCount: attemptsLog.length,
      xpEarned,
      durationSeconds: totalDuration,
      attempts: attemptsLog.map((a, idx) => ({
        id: `att_${Date.now()}_${idx}`,
        userId: userProfile?.uid || '',
        questionId: a.question.id,
        subject: a.question.subject,
        isCorrect: a.isCorrect,
        selectedIndex: a.selectedIndex,
        durationSeconds: a.durationSeconds,
        irtLevel: getQuestionIrtLevel(a.question.difficulty),
      })),
      wrongIds: attemptsLog.filter((a) => !a.isCorrect).map((a) => a.question.id),
      completedIds: attemptsLog.filter((a) => a.isCorrect).map((a) => a.question.id),
      detailedEntries: attemptsLog.map((a) => ({ question: a.question, isCorrect: a.isCorrect, durationSeconds: a.durationSeconds })),
    });
    if (sessionUsedDailyQuota && userProfile?.uid) {
      setDailyCompletedCount(recordDailyFreeUsage(userProfile.uid, attemptsLog.length).completedCount);
    }
    if (isUnsubscribed && mode !== 'error_bank' && sessionQuestions.length > 0) {
      saveDeviceTrialQuestions(sessionQuestions, activeSessionScopeRef.current);
      setTrialVersion((v) => v + 1);
    }
    setPhase('summary');
  }, [
    submitted, currentIdx, sessionQuestions, attemptsLog, userProfile?.uid,
    sessionUsedDailyQuota, isUnsubscribed, mode, onCompleteSession, selectedSubject, resetAiState,
  ]);

  useEffect(() => {
    if (phase !== 'active' || reportTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if (!submitted) {
        if (['1', '2', '3', '4'].includes(key)) handleSelectAndCheck(Number(key) - 1);
        else if (['a', 'b', 'c', 'd'].includes(key)) {
          const idx = OPTION_LETTERS.indexOf(key.toUpperCase() as (typeof OPTION_LETTERS)[number]);
          if (idx >= 0) handleSelectAndCheck(idx);
        } else if (key === 'h') void handleRequestHint();
      } else if (e.key === 'Enter' || e.key === 'ArrowRight') void handleNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, reportTarget, submitted, handleSelectAndCheck, handleNext, handleRequestHint]);

  const activeNodeDef = selectedNodeId ? SKILL_NODES.find((n) => n.id === selectedNodeId) || null : null;
  const stepProjector = (delta: -1 | 1) => {
    if (delta === 1 && submitted) return void handleNext();
    const nextIdx = currentIdx + delta;
    if (nextIdx < 0 || nextIdx >= sessionQuestions.length) return;
    setCurrentIdx(nextIdx);
    setSelectedOption(null);
    setSubmitted(false);
    setProjectorReveal(false);
    setThumbDraftOption(null);
    setQuestionElapsedSec(0);
    qStartTimeRef.current = Date.now();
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
        {!isProjector && (
          <SessionModeSwitcher
            mode={mode}
            theta={theta}
            dueErrorsCount={dueErrors.length}
            onSelectMode={(nextMode) => { setMode(nextMode); onModeChange?.(nextMode); setPhase('setup'); }}
          />
        )}

        {phase === 'setup' ? (
          <SessionSetupPanel
            mode={mode}
            activeNodeDef={activeNodeDef}
            selectedNodeId={selectedNodeId}
            selectedSubject={selectedSubject}
            sessionCount={sessionCount}
            dueErrorsCount={dueErrors.length}
            allActiveErrorsCount={allActiveErrors.length}
            isFreeDailyUser={isFreeDailyUser}
            isUnsubscribed={isUnsubscribed}
            hasDeviceTrial={hasDeviceTrial}
            dailyLimitReached={dailyLimitReached}
            startingSession={startingSession}
            questionsLoading={questionsLoading}
            onClearNode={() => setSelectedNodeId('')}
            onSelectSubject={(s) => { setSelectedSubject(s); void onEnsureSubjectQuestions?.(s); }}
            onSelectCount={setSessionCount}
            onStart={(opts) => void startAdaptiveOrMode(opts)}
            onStartProjector={() => { void startAdaptiveOrMode(); setProjector(true); }}
            onOpenSubscription={onOpenSubscription}
          />
        ) : phase === 'summary' ? (
          <SessionSummaryModal
            attemptsLog={attemptsLog}
            onRestart={() => void startAdaptiveOrMode()}
            onNavigateAnalytics={onNavigateAnalytics}
            onNavigateRanking={onNavigateRanking}
            dailyLimitMessage={isUnsubscribed && mode !== 'error_bank' ? DEVICE_TRIAL_REPLAY_MESSAGE : undefined}
            allowRestartWithLimitMessage={isUnsubscribed && mode !== 'error_bank'}
            onOpenSubscription={onOpenSubscription}
          />
        ) : (
          currentQuestion && (
            <div className={isProjector ? 'w-full space-y-5' : 'max-w-4xl mx-auto space-y-4 pb-36 md:pb-4'}>
              <SessionProgressHeader
                currentQuestion={currentQuestion}
                currentIdx={currentIdx}
                totalQuestions={sessionQuestions.length}
                currentIrtLevel={currentIrtLevel}
                questionElapsedSec={questionElapsedSec}
                isProjector={isProjector}
                projectorReveal={projectorReveal}
                submitted={submitted}
                showScratchpad={showScratchpad}
                onProjectorPrev={() => stepProjector(-1)}
                onProjectorNext={() => stepProjector(1)}
                onToggleProjectorReveal={() => setProjectorReveal((v) => !v)}
                onToggleProjector={setProjector}
                onToggleScratchpad={() => setShowScratchpad((v) => !v)}
                onReportQuestion={() => setReportTarget(currentQuestion)}
              />

              <SessionQuestionCard
                question={currentQuestion}
                isProjector={isProjector}
                projectorReveal={projectorReveal}
                submitted={submitted}
                selectedOption={selectedOption}
                thumbDraftOption={thumbDraftOption}
                onSelectOption={handleSelectAndCheck}
              >
                {!submitted && (
                  <SessionHintBar
                    hintStep={ai.hintStep}
                    hintText={ai.hintText}
                    hintLoading={ai.hintLoading}
                    hintError={ai.hintError}
                    onRequestHint={() => void ai.handleRequestHint()}
                  />
                )}
                {submitted && (
                  <SessionExplanationBox
                    question={currentQuestion}
                    isLastQuestion={currentIdx >= sessionQuestions.length - 1}
                    isPremium={isSubscriptionActive}
                    onOpenSubscription={onOpenSubscription}
                    aiExplainText={ai.aiExplainText}
                    aiExplainLoading={ai.aiExplainLoading}
                    aiExplainError={ai.aiExplainError}
                    aiExplainDebug={ai.aiExplainDebug}
                    onAskAiExplain={() => void ai.handleAskAiExplain()}
                    twins={ai.twins}
                    twinsLoading={ai.twinsLoading}
                    twinsError={ai.twinsError}
                    twinSelections={ai.twinSelections}
                    onSelectTwinOption={ai.selectTwinOption}
                    onGenerateTwins={() => void ai.handleGenerateTwins()}
                    onNext={() => void handleNext()}
                  />
                )}
              </SessionQuestionCard>

              {showScratchpad && <ScratchpadCanvas questionKey={currentQuestion.id} />}

              {!isProjector && (
                <SessionMobileThumbBar
                  correctIndex={currentQuestion.correctIndex}
                  selectedOption={selectedOption}
                  thumbDraftOption={thumbDraftOption}
                  submitted={submitted}
                  isLastQuestion={currentIdx >= sessionQuestions.length - 1}
                  onDraftSelect={setThumbDraftOption}
                  onConfirm={() => { if (thumbDraftOption !== null) handleSelectAndCheck(thumbDraftOption); }}
                  onNext={() => void handleNext()}
                />
              )}
            </div>
          )
        )}

        {reportTarget && (
          <QuestionReportModal question={reportTarget} onClose={() => setReportTarget(null)} onSubmit={onReportQuestion} />
        )}
      </div>
    </ContentProtectionGuard>
  );
}
