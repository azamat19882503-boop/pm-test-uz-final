import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  ClipboardList,
  Database,
  Loader2,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCog,
  X,
} from 'lucide-react';
import type {
  Difficulty,
  GradeLevel,
  HomeworkAssignment,
  LeaderboardEntry,
  Question,
  QuestionReport,
  QuestionStatus,
  ReportStatus,
  Subject,
  UserProfile,
} from '../types.ts';
import { SUBJECT_LABELS } from '../lib/gamification.ts';
import {
  computePromptSimilarity,
  DEFAULT_DEDUPE_THRESHOLD,
  normalizeForCompare,
} from '../lib/questionDedupe.ts';
import {
  fetchAdminUids,
  fetchPaymentReceiptsForAdmin,
  grantAdminRoleInDb,
  revokeAdminRoleInDb,
} from '../lib/firebase.ts';
import { PRIMARY_ADMIN_EMAILS } from '../lib/adminConfig.ts';
import { adminFetch } from '../lib/adminApi.ts';
import { isFetchTimeoutError, readJsonSafe } from '../lib/http.ts';
import { PLATFORM_CONFIG } from '../lib/platformConfig.ts';
import type { AdminStatsSummary } from './admin/AdminAnalyticsTab.tsx';
import {
  AdminQuestionModal,
  EMPTY_QUESTION_FORM,
  type QuestionFormState,
} from './admin/AdminQuestionModal.tsx';
import type { AdminOverviewResponse, TelegramDraftItem, TrafficRange } from './admin/types.ts';
import type { RestorableQuestionDraft } from '../lib/questionBackup.ts';

const PdfTestGenerator = lazy(() =>
  import('./PdfTestGenerator.tsx').then((m) => ({ default: m.PdfTestGenerator })),
);
const BookAiImportModal = lazy(() =>
  import('./BookAiImportModal.tsx').then((m) => ({ default: m.BookAiImportModal })),
);
const AdminAnalyticsTab = lazy(() =>
  import('./admin/AdminAnalyticsTab.tsx').then((m) => ({ default: m.AdminAnalyticsTab })),
);
const AdminQuestionsTab = lazy(() =>
  import('./admin/AdminQuestionsTab.tsx').then((m) => ({ default: m.AdminQuestionsTab })),
);
const AdminLmsTab = lazy(() =>
  import('./admin/AdminLmsTab.tsx').then((m) => ({ default: m.AdminLmsTab })),
);
const AdminActivityTab = lazy(() =>
  import('./admin/AdminActivityTab.tsx').then((m) => ({ default: m.AdminActivityTab })),
);
const AdminParticipantsTab = lazy(() =>
  import('./admin/AdminParticipantsTab.tsx').then((m) => ({ default: m.AdminParticipantsTab })),
);
const AdminImportTab = lazy(() =>
  import('./admin/AdminImportTab.tsx').then((m) => ({ default: m.AdminImportTab })),
);
const AdminTelegramTab = lazy(() =>
  import('./admin/AdminTelegramTab.tsx').then((m) => ({ default: m.AdminTelegramTab })),
);
const AdminSubscriptionsTab = lazy(() =>
  import('./admin/AdminSubscriptionsTab.tsx').then((m) => ({ default: m.AdminSubscriptionsTab })),
);
const AdminUsersTab = lazy(() =>
  import('./admin/AdminUsersTab.tsx').then((m) => ({ default: m.AdminUsersTab })),
);
const AdminReportsTab = lazy(() =>
  import('./admin/AdminReportsTab.tsx').then((m) => ({ default: m.AdminReportsTab })),
);

function AdminTabFallback() {
  return (
    <div
      className="rounded-3xl border border-[#D6E4F7] bg-white p-8 space-y-4 animate-pulse"
      role="status"
      aria-live="polite"
    >
      <div className="h-6 w-48 rounded-xl bg-slate-200/80" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        <div className="h-44 rounded-2xl bg-slate-100" />
        <div className="h-44 rounded-2xl bg-slate-100" />
      </div>
    </div>
  );
}

interface AdminPanelViewProps {
  questions: Question[];
  students: UserProfile[];
  leaderboard: LeaderboardEntry[];
  reports: QuestionReport[];
  isAdmin: boolean;
  isUnlocked?: boolean;
  isSignedIn: boolean;
  onSignIn: () => void;
  onSeedQuestions: (onProgress?: (done: number, total: number) => void) => Promise<number>;
  onCreateQuestion: (
    q: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onCreateQuestionsBatch?: (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => Promise<number>;
  onDeduplicateQuestions?: () => Promise<{ scanned: number; kept: number; deleted: number }>;
  onFetchAllQuestionsForBackup?: () => Promise<Question[]>;
  onRestoreBackup?: (
    items: RestorableQuestionDraft[],
  ) => Promise<{ totalInFile: number; added: number; skippedExisting: number }>;
  onUpdateQuestion: (
    id: string,
    data: Partial<Omit<Question, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  onDeleteQuestion: (id: string) => Promise<void>;
  onUpdateReportStatus: (reportId: string, status: ReportStatus, adminNote?: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onUpdateSubscription?: (
    uid: string,
    opts: {
      isPro: boolean;
      durationDays: 30 | 90 | 180 | 365 | 'unlimited' | 0;
      expiresAtOverride?: number | null;
      telegramChatId?: string;
    },
  ) => Promise<void>;
  liveActivityEnabled?: boolean;
  onToggleLiveActivity?: (nextEnabled: boolean) => Promise<void>;
  currentAdminEmail?: string;
}



const DEFAULT_BOT_STATUS: AdminOverviewResponse['botStatus'] = {
  botConfigured: false,
  subBotConfigured: false,
  paymentConfigured: false,
  config: {
    botUsername: PLATFORM_CONFIG.botUsername,
    subBotUsername: PLATFORM_CONFIG.subBotUsername,
    channelUsername: PLATFORM_CONFIG.channelUsername,
    channelId: '',
    cardNumber: '',
    cardHolder: '',
    adminTelegramIds: '',
    systemClosed: false,
    autoCloseDate: '',
    discountCode: 'PMUSTOZ20',
    discountPercent: 20,
    dailyQuizTime: '19:00',
  },
};

const DEFAULT_OLYMPIAD_STATE: AdminOverviewResponse['olympiad'] = {
  isOpen: false,
  title: 'Respublika PM Olimpiadasi',
  nextScheduleLabel: 'Yakshanba 20:00–21:00',
  lastPublishedAt: null,
  topParticipants: [],
};

const DEFAULT_MARKETING_STATS: AdminOverviewResponse['marketingStats'] = {
  dailyQuizzesSent: 0,
  discountOffersSent: 0,
  lastMarketingSentAt: null,
  todayQuestionId: '',
};

type AdminTab =
  | 'analytics'
  | 'activity'
  | 'participants'
  | 'questions'
  | 'reports'
  | 'import'
  | 'telegram'
  | 'subscriptions'
  | 'users'
  | 'lms';

export function AdminPanelView({
  questions,
  students,
  leaderboard,
  reports,
  isAdmin,
  isUnlocked = false,
  isSignedIn,
  onSignIn,
  onSeedQuestions,
  onCreateQuestion,
  onCreateQuestionsBatch,
  onDeduplicateQuestions,
  onFetchAllQuestionsForBackup,
  onRestoreBackup,
  onUpdateQuestion,
  onDeleteQuestion,
  onUpdateReportStatus,
  onDeleteReport,
  onUpdateSubscription,
  liveActivityEnabled = true,
  onToggleLiveActivity,
  currentAdminEmail = '',
}: AdminPanelViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [trafficRange, setTrafficRange] = useState<TrafficRange>('all');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [adminUids, setAdminUids] = useState<string[]>([]);
  const [envAdminEmails, setEnvAdminEmails] = useState<string[]>([]);
  const [envFirestoreWarning, setEnvFirestoreWarning] = useState(false);
  const [telegramPreselectId, setTelegramPreselectId] = useState<string | null>(null);
  const [firestorePendingIds, setFirestorePendingIds] = useState<string[]>([]);
  const [tabPendingOverride, setTabPendingOverride] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<QuestionFormState>(EMPTY_QUESTION_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [seedProgress, setSeedProgress] = useState<{ done: number; total: number } | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>([]);
  const [lmsBusy, setLmsBusy] = useState(false);

  const loadOverview = useCallback(
    async (range: TrafficRange = trafficRange) => {
      setOverviewLoading(true);
      setOverviewError('');
      try {
        const res = await adminFetch(`/api/admin/overview?range=${encodeURIComponent(range)}`);
        if (res.ok) {
          const data = await readJsonSafe<AdminOverviewResponse>(res);
          if (data) setOverview(data);
        } else {
          const errData = await readJsonSafe<{ error?: string }>(res);
          const msg =
            errData?.error ||
            (res.status === 401 || res.status === 403
              ? 'Server ma’lumotlarini yuklash uchun tasdiqlangan administrator sifatida Google orqali kiring.'
              : `Serverdan obunalarni yuklab bo‘lmadi (HTTP ${res.status}).`);
          setOverviewError(msg);
          if (res.status === 401 || res.status === 403) {
            setStatusMessage(msg);
          }
        }
      } catch (err) {
        const msg = isFetchTimeoutError(err)
          ? err.message
          : 'Server bilan bog‘lanishda xatolik (/api/admin/overview).';
        setOverviewError(msg);
        if (isFetchTimeoutError(err)) {
          setStatusMessage(err.message);
        }
      } finally {
        setOverviewLoading(false);
      }
    },
    [trafficRange],
  );

  useEffect(() => {
    void loadOverview(trafficRange);
  }, [trafficRange, loadOverview]);

  useEffect(() => {
    if (!isAdmin) return;
    fetchAdminUids().then(setAdminUids).catch(() => undefined);
    adminFetch('/api/admin/me')
      .then((res) => (res.ok ? readJsonSafe<{ firestoreAdminReady?: boolean; envAdminEmails?: string[] }>(res) : null))
      .then((data) => {
        if (!data) return;
        setEnvFirestoreWarning(data.firestoreAdminReady === false);
        if (Array.isArray(data.envAdminEmails)) {
          setEnvAdminEmails(data.envAdminEmails.filter((e): e is string => typeof e === 'string'));
        }
      })
      .catch(() => undefined);
  }, [isAdmin]);

  useEffect(() => {
    if (!isSignedIn || !isAdmin) {
      setFirestorePendingIds([]);
      setTabPendingOverride(null);
      return;
    }
    let cancelled = false;
    fetchPaymentReceiptsForAdmin()
      .then((result) => {
        if (cancelled) return;
        const pendingKeys = result.receipts
          .filter((r) => r.status === 'pending')
          .map((r) => r.telegramId || r.userId || r.id)
          .filter(Boolean);
        setFirestorePendingIds(pendingKeys);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isAdmin, isSignedIn]);

  const loadAssignmentsFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/lms/assignments');
      if (!res.ok) return;
      const data = await readJsonSafe<{ assignments?: HomeworkAssignment[] }>(res);
      if (Array.isArray(data?.assignments)) {
        setAssignments(data.assignments);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    void loadAssignmentsFromServer();
  }, [loadAssignmentsFromServer]);

  const handleCreateAssignment = async (payload: {
    title: string;
    groupName: string;
    subject: HomeworkAssignment['subject'];
    questionCount: number;
    dueDate: string;
    note: string;
    totalStudents: number;
  }): Promise<boolean> => {
    setLmsBusy(true);
    try {
      const res = await adminFetch('/api/admin/lms/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<{ error?: string; assignment?: HomeworkAssignment }>(res);
      if (!res.ok || !data?.assignment) {
        setStatusMessage(data?.error || 'Uyga vazifani saqlashda xatolik yuz berdi.');
        return false;
      }
      setAssignments((prev) => [data.assignment!, ...prev]);
      window.dispatchEvent(new Event('pm-lms-updated'));
      setStatusMessage('Yangi uyga vazifa serverga saqlandi va o‘quvchilar kabinetiga chiqarildi.');
      return true;
    } catch {
      setStatusMessage('Server bilan bog‘lanishda xatolik.');
      return false;
    } finally {
      setLmsBusy(false);
    }
  };

  const handleUpdateAssignmentCount = async (id: string, nextCount: number) => {
    setLmsBusy(true);
    try {
      const res = await adminFetch(`/api/admin/lms/assignments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completedCount: nextCount }),
      });
      const data = await readJsonSafe<{ error?: string; assignment?: HomeworkAssignment }>(res);
      if (!res.ok || !data?.assignment) {
        setStatusMessage(data?.error || 'Natijani yangilashda xatolik yuz berdi.');
        return;
      }
      setAssignments((prev) => prev.map((a) => (a.id === id ? data.assignment! : a)));
      window.dispatchEvent(new Event('pm-lms-updated'));
    } catch {
      setStatusMessage('Server bilan bog‘lanishda xatolik.');
    } finally {
      setLmsBusy(false);
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    setLmsBusy(true);
    try {
      const res = await adminFetch(`/api/admin/lms/assignments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setStatusMessage(data?.error || 'Vazifani o‘chirishda xatolik yuz berdi.');
        return;
      }
      setAssignments((prev) => prev.filter((a) => a.id !== id));
      window.dispatchEvent(new Event('pm-lms-updated'));
      setStatusMessage('Uyga vazifa o‘chirildi.');
    } catch {
      setStatusMessage('Server bilan bog‘lanishda xatolik.');
    } finally {
      setLmsBusy(false);
    }
  };

  const stats: AdminStatsSummary = useMemo(() => {
    const totalAttempts = questions.reduce((acc, q) => acc + (q.totalAttempts || 0), 0);
    const totalWrong = questions.reduce((acc, q) => acc + (q.wrongAttempts || 0), 0);
    const avgAccuracy =
      totalAttempts > 0 ? Math.round(((totalAttempts - totalWrong) / totalAttempts) * 100) : 0;

    const bySubject: Record<Subject, { attempts: number; wrong: number; count: number }> = {
      matematika: { attempts: 0, wrong: 0, count: 0 },
      mantiq: { attempts: 0, wrong: 0, count: 0 },
      ingliz_tili: { attempts: 0, wrong: 0, count: 0 },
    };

    for (const q of questions) {
      bySubject[q.subject].attempts += q.totalAttempts || 0;
      bySubject[q.subject].wrong += q.wrongAttempts || 0;
      bySubject[q.subject].count += 1;
    }

    const subjectChartData = (['matematika', 'mantiq', 'ingliz_tili'] as Subject[]).map((subj) => {
      const item = bySubject[subj];
      const errRate = item.attempts > 0 ? Math.round((item.wrong / item.attempts) * 100) : 0;
      return {
        fan: SUBJECT_LABELS[subj],
        xatoFoizi: errRate,
        savollar: item.count,
      };
    });

    const hardest = [...questions]
      .filter((q) => (q.totalAttempts || 0) > 0)
      .map((q) => ({
        ...q,
        errorRate: Math.round(((q.wrongAttempts || 0) / Math.max(1, q.totalAttempts)) * 100),
      }))
      .sort((a, b) => b.errorRate - a.errorRate)
      .slice(0, 6);

    const hardestSubject = [...subjectChartData].sort((a, b) => b.xatoFoizi - a.xatoFoizi)[0];

    return {
      totalQuestions: questions.length,
      totalAttempts,
      avgAccuracy,
      hardestSubject: hardestSubject ? `${hardestSubject.fan} (${hardestSubject.xatoFoizi}%)` : '—',
      subjectChartData,
      hardest,
    };
  }, [questions]);

  const imageQuestionsCount = useMemo(
    () => questions.filter((q) => Boolean(q.imageDataUrl || q.imageSvg)).length,
    [questions],
  );

  const openReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'open').length,
    [reports],
  );

  const pendingReceiptsCount = useMemo(() => {
    if (tabPendingOverride !== null) return tabPendingOverride;
    const keys = new Set<string>();
    for (const s of overview?.subscribers || []) {
      if (s.status === 'pending') keys.add(s.telegramId || s.siteUserId || '');
    }
    for (const ap of overview?.pendingApprovals || []) {
      if (ap.status === 'pending') keys.add(ap.telegramChatId || ap.userId);
    }
    for (const id of firestorePendingIds) {
      keys.add(id);
    }
    keys.delete('');
    return keys.size;
  }, [firestorePendingIds, overview?.pendingApprovals, overview?.subscribers, tabPendingOverride]);

  const uniqueParticipantsCount = useMemo(() => {
    const atts = overview?.examAttempts || [];
    if (atts.length > 0) {
      return new Set(atts.map((a) => a.studentName.toLowerCase())).size;
    }
    return students.length > 0 ? students.length : leaderboard.length;
  }, [overview, students, leaderboard]);

  const totalAttemptsDisplay =
    (overview?.examAttempts?.length || 0) > 0
      ? overview!.examAttempts.length
      : stats.totalAttempts;

  const openCreateModal = () => {
    setEditingId(null);
    setForm({ ...EMPTY_QUESTION_FORM, id: `q_${Date.now().toString(36)}` });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (q: Question) => {
    setEditingId(q.id);
    setForm({
      id: q.id,
      subject: q.subject,
      difficulty: q.difficulty,
      week: q.week,
      grade: q.grade,
      topic: q.topic,
      prompt: q.prompt,
      options: [q.options[0], q.options[1], q.options[2], q.options[3]],
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      isFreeTier: q.isFreeTier,
      status: q.status,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (form.topic.trim().length < 2) {
      setFormError('Mavzu nomi kamida 2 ta belgidan iborat bo‘lsin.');
      return;
    }
    if (form.prompt.trim().length < 8) {
      setFormError('Savol matni kamida 8 ta belgidan iborat bo‘lsin.');
      return;
    }
    if (form.options.some((opt) => !opt.trim())) {
      setFormError('Barcha 4 ta javob variantini to‘ldiring.');
      return;
    }
    if (form.explanation.trim().length < 5) {
      setFormError('Qisqa yechim tushuntirishini kiriting.');
      return;
    }

    setSubmitting(true);
    try {
      const normalizedOptions: [string, string, string, string] = [
        form.options[0].trim(),
        form.options[1].trim(),
        form.options[2].trim(),
        form.options[3].trim(),
      ];
      const payload = {
        subject: form.subject,
        difficulty: form.difficulty,
        week: Math.min(36, Math.max(1, Number(form.week) || 1)),
        grade: form.grade,
        topic: form.topic.trim(),
        prompt: form.prompt.trim(),
        options: normalizedOptions,
        correctIndex: form.correctIndex,
        explanation: form.explanation.trim(),
        isFreeTier: form.isFreeTier,
        status: form.status,
      };

      if (editingId) {
        await onUpdateQuestion(editingId, payload);
        setStatusMessage('Savol yangilandi.');
      } else {
        const candidateNorm = normalizeForCompare(payload.prompt);
        let maxSim = 0;
        for (const existing of questions) {
          const sim = computePromptSimilarity(candidateNorm, normalizeForCompare(existing.prompt));
          if (sim > maxSim) maxSim = sim;
          if (maxSim >= 0.995) break;
        }
        if (maxSim >= DEFAULT_DEDUPE_THRESHOLD) {
          setFormError(
            `Takrorlangan savol: bazada bu savolga ${Math.round(maxSim * 100)}% o‘xshash savol allaqachon mavjud. Qayta qo‘shish o‘tkazib yuborildi.`,
          );
          setSubmitting(false);
          return;
        }
        const cleanId = form.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `q_${Date.now()}`;
        await onCreateQuestion({ id: cleanId, ...payload });
        setStatusMessage('Yangi savol qo‘shildi.');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setSeedProgress({ done: 0, total: questions.length });
    setStatusMessage('');
    try {
      const count = await onSeedQuestions((done, total) => {
        setSeedProgress({ done, total });
      });
      setStatusMessage(`${count} ta savol Firestore bazasiga yuklandi.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Bazaga yuklashda xatolik.');
    } finally {
      setSeeding(false);
      setSeedProgress(null);
    }
  };

  const handleSaveBatch = async (
    items: Omit<Question, 'totalAttempts' | 'wrongAttempts' | 'createdBy' | 'createdAt' | 'updatedAt'>[],
  ) => {
    if (onCreateQuestionsBatch) {
      return onCreateQuestionsBatch(items);
    }
    for (const item of items) {
      await onCreateQuestion(item);
    }
    return items.length;
  };

  const handleApproveDraft = async (draft: TelegramDraftItem) => {
    try {
      await onCreateQuestion({
        id: `tg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: draft.subject,
        difficulty: 'orta' as Difficulty,
        week: 1,
        grade: '4-sinf' as GradeLevel,
        topic: 'Telegramdan kelgan',
        prompt: draft.prompt,
        options: [
          draft.options[0] || 'A',
          draft.options[1] || 'B',
          draft.options[2] || 'C',
          draft.options[3] || 'D',
        ] as [string, string, string, string],
        correctIndex: Math.max(0, Math.min(3, draft.correctIndex)),
        explanation: draft.explanation || 'Telegram qoralamasidan tasdiqlangan savol.',
        isFreeTier: true,
        status: 'published' as QuestionStatus,
      });
    } catch {
      setStatusMessage('Savolni bazaga saqlashda xatolik yuz berdi. Qoralama o‘chirilmadi.');
      return;
    }
    try {
      const delRes = await adminFetch(`/api/admin/telegram/drafts/${encodeURIComponent(draft.id)}`, {
        method: 'DELETE',
      });
      if (!delRes.ok) {
        const errData = await readJsonSafe<{ error?: string }>(delRes);
        setStatusMessage(errData?.error || 'Savol qo‘shildi, lekin qoralamani o‘chirib bo‘lmadi.');
      } else {
        setStatusMessage('Telegram qoralamasi savollar bazasiga qo‘shildi.');
      }
    } catch (err) {
      setStatusMessage(
        isFetchTimeoutError(err)
          ? err.message
          : 'Savol qo‘shildi, lekin qoralamani o‘chirishda server bilan bog‘lanib bo‘lmadi.',
      );
    }
    void loadOverview();
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      const res = await adminFetch(`/api/admin/telegram/drafts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const errData = await readJsonSafe<{ error?: string }>(res);
        setStatusMessage(errData?.error || 'Qoralamani o‘chirishda xatolik yuz berdi.');
        return;
      }
      void loadOverview();
    } catch (err) {
      setStatusMessage(
        isFetchTimeoutError(err) ? err.message : 'Server bilan bog‘lanishda xatolik yuz berdi.',
      );
    }
  };

  const navGroups: Array<{
    label: string;
    items: Array<{
      id: AdminTab;
      label: string;
      description: string;
      icon: typeof BarChart3;
      badge?: number;
      alert?: boolean;
    }>;
  }> = [
    {
      label: 'Tahlil',
      items: [
        {
          id: 'analytics',
          label: 'Statistika',
          description: 'Tashriflar, o‘rtacha aniqlik va o‘quv dasturi taqsimoti.',
          icon: BarChart3,
        },
        {
          id: 'subscriptions',
          label: 'To‘lov cheklari',
          description: 'Firestore (paymentReceipts) dagi to‘lov cheklari, skrinshotlar va obuna tasdiqlash.',
          icon: ShieldCheck,
          badge: pendingReceiptsCount,
          alert: pendingReceiptsCount > 0,
        },
        {
          id: 'participants',
          label: 'Natijalar va Reyting',
          description: 'Topshirilgan testlar, o‘quvchilar reytingi va eng qiyin savollar.',
          icon: Trophy,
        },
        {
          id: 'activity',
          label: 'Kirishlar tarixi',
          description: 'Saytga tashrif buyurganlar va oxirgi harakatlar jurnali.',
          icon: Activity,
        },
      ],
    },
    {
      label: 'Savollar',
      items: [
        {
          id: 'questions',
          label: 'Savollar bazasi',
          description: 'Savollarni qidirish, tahrirlash, filtrlash va saralash.',
          icon: Database,
          badge: questions.length,
        },
        {
          id: 'reports',
          label: 'Xato xabarlari',
          description: 'O‘quvchilar yuborgan xatolik shikoyatlari va tezkor tuzatish.',
          icon: AlertTriangle,
          badge: openReportsCount,
          alert: openReportsCount > 0,
        },
        {
          id: 'import',
          label: 'Import va Zaxira',
          description: 'Ommaviy yuklash, kitobdan import va JSON zaxira nusxa.',
          icon: Sparkles,
        },
      ],
    },
    {
      label: 'Guruh va Bot',
      items: [
        {
          id: 'lms',
          label: 'Uyga vazifalar',
          description: 'Guruhlarga topshiriq yaratish va bajarilishini kuzatish.',
          icon: ClipboardList,
          badge: assignments.length,
        },
        {
          id: 'telegram',
          label: 'Telegram markazi',
          description: 'Qoralamalar, kunlik savollar va olimpiada xabarlari.',
          icon: Bot,
          badge: overview?.drafts.length ?? 0,
        },
      ],
    },
    {
      label: 'Tizim',
      items: [
        {
          id: 'users',
          label: 'Foydalanuvchilar',
          description: 'Ro‘yxatdan o‘tgan o‘quvchilar va administrator huquqlari.',
          icon: UserCog,
        },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const currentNav = allNavItems.find((item) => item.id === activeTab) || allNavItems[0];

  const botStatus = overview?.botStatus || DEFAULT_BOT_STATUS;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop Grouped Sidebar */}
        <aside className="hidden lg:block w-[248px] shrink-0 sticky top-20 rounded-2xl border border-[#DCE6F5] bg-white p-3.5 space-y-4">
          <div className="px-2.5 pt-1 pb-2 border-b border-[#EEF3FA]">
            <h1 className="font-display text-[17px] font-bold text-[#0F1E3A] tracking-tight">
              Ustoz paneli
            </h1>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Platforma boshqaruvi
            </p>
          </div>

          <nav aria-label="Ustoz paneli bo‘limlari" className="space-y-4">
            {navGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                <div className="px-2.5 text-[11px] font-semibold text-[#64748B]">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-colors cursor-pointer text-left ${
                        active
                          ? 'bg-[#EFF6FF] text-[#0F62FE] font-semibold'
                          : 'text-[#334155] hover:bg-[#F4F8FD] hover:text-[#0F1E3A]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active
                              ? 'text-[#0F62FE]'
                              : item.alert
                                ? 'text-[#D97706]'
                                : 'text-[#64748B]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && (
                        <span
                          className={`text-[11.5px] tabular-nums shrink-0 ${
                            active
                              ? 'text-[#0F62FE] font-semibold'
                              : item.alert
                                ? 'text-[#B45309] font-bold'
                                : 'text-[#64748B]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Top Context Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#DCE6F5]">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[12px] text-[#64748B] lg:hidden mb-0.5">
                <span>Ustoz paneli</span>
                <span aria-hidden="true">/</span>
                <span>{currentNav.label}</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0F1E3A] tracking-tight leading-tight">
                {currentNav.label}
              </h2>
              <p className="text-[13px] text-[#5B6B82] mt-0.5">
                {currentNav.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold text-[#1E293B] bg-white border border-[#D4E0F0] hover:bg-[#F4F8FD] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {seeding ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0F62FE]" />
                  ) : (
                    <Database className="w-4 h-4 text-[#0F62FE]" />
                  )}
                  <span>
                    {seeding && seedProgress
                      ? `Yuklanmoqda (${seedProgress.done}/${seedProgress.total})`
                      : 'Bazaga yuklash'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPdfOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold text-[#1E293B] bg-white border border-[#D4E0F0] hover:bg-[#F4F8FD] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#0D9488]" />
                <span>PDF / Varaq</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-semibold text-white bg-[#0F62FE] hover:bg-[#0B53D6] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi savol</span>
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Single-Row Scrollable Navigation */}
          <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {allNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F62FE] border-[#0F62FE] text-white'
                      : 'bg-white border-[#DCE6F5] text-[#334155] hover:bg-[#F4F8FD]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && (
                    <span
                      className={`text-[11px] tabular-nums ${
                        active ? 'text-white/85' : item.alert ? 'text-[#B45309] font-bold' : 'text-[#64748B]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Env-only admin Firestore sync warning */}
          {isAdmin && envFirestoreWarning && (
            <div
              role="alert"
              className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] px-5 py-3.5 text-[13px] text-[#92400E]"
            >
              <strong>Firestore huquqi kutilmoqda:</strong> Siz <code>ADMIN_EMAILS</code> orqali server admini sifatida tanildingiz, ammo <code>firestore.rules</code> da asosiy emaillar ro‘yxatida emassiz. Savollarni va foydalanuvchilarni Firestore da o‘zgartirish uchun asosiy admin «Foydalanuvchilar» bo‘limidan akkauntingizga admin huquqini (<code>/admins/&#123;uid&#125;</code>) bir marta berishi kerak.
            </div>
          )}

          {/* Mode Notice */}
          {!isAdmin && (
            <div className="rounded-2xl border border-[#DCE6F5] bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-[13px] text-[#475569]">
                <strong className="text-[#0F1E3A]">Ko‘rish rejimi:</strong>{' '}
                {isSignedIn
                  ? 'Sizning akkauntingiz o‘quvchi sifatida kiritilgan. Qo‘shgan o‘zgarishlaringiz faqat lokal holatda saqlanadi; umumiy bazani boshqarish uchun Ustoz Admin huquqi kerak.'
                  : 'Savollar bazasi va tahlilni bemalol ko‘rishingiz mumkin. Umumiy Firestore bazasiga yozish uchun Ustoz Admin Google akkaunti bilan kiring.'}
              </div>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-4 py-2 text-[12.5px] font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Admin sifatida kirish
                </button>
              )}
            </div>
          )}

          {statusMessage && (
            <div className="px-4 py-3 bg-[#0F1E3A] text-white rounded-xl text-[13px] flex items-center justify-between gap-4">
              <span>{statusMessage}</span>
              <button
                type="button"
                onClick={() => setStatusMessage('')}
                aria-label="Yopish"
                className="text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Overview KPI Summary Strip — shown only on Statistics tab */}
          {activeTab === 'analytics' && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 rounded-2xl border border-[#DCE6F5] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#EEF3FA] overflow-hidden">
              {[
                { label: 'Jami savollar', value: questions.length, sub: `${imageQuestionsCount} ta rasmli`, tab: 'questions' as AdminTab },
                { label: 'Test urinishlari', value: totalAttemptsDisplay, sub: `${stats.avgAccuracy}% aniqlik`, tab: 'participants' as AdminTab },
                { label: 'Noyob qatnashchilar', value: uniqueParticipantsCount, sub: 'Faol o‘quvchilar', tab: 'participants' as AdminTab },
                { label: 'Ochiq shikoyatlar', value: openReportsCount, sub: openReportsCount > 0 ? 'Tekshirish kerak' : 'Toza', tab: 'reports' as AdminTab },
                { label: 'Telegram qoralamalari', value: overview?.drafts.length ?? 0, sub: 'Savol qoralamalari', tab: 'telegram' as AdminTab },
                {
                  label: 'To‘lov cheklari',
                  value: pendingReceiptsCount,
                  sub: pendingReceiptsCount > 0 ? 'Tasdiqlash kutilmoqda' : 'Ko‘rish uchun bosing',
                  tab: 'subscriptions' as AdminTab,
                  highlight: pendingReceiptsCount > 0,
                },
              ].map((kpi) => (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => setActiveTab(kpi.tab)}
                  className={`p-4 text-left transition-colors cursor-pointer ${
                    kpi.highlight
                      ? 'bg-[#FFFBEB]/70 hover:bg-[#FEF3C7]/60'
                      : 'hover:bg-[#F8FAFD]'
                  }`}
                >
                  <div className={`text-[11.5px] font-medium ${kpi.highlight ? 'text-[#B45309]' : 'text-[#64748B]'}`}>
                    {kpi.label}
                  </div>
                  <div className={`text-[24px] font-bold tabular-nums leading-tight mt-1 ${kpi.highlight ? 'text-[#D97706]' : 'text-[#0F1E3A]'}`}>
                    {kpi.value.toLocaleString('uz-UZ')}
                  </div>
                  <div className={`text-[11.5px] mt-0.5 tabular-nums ${kpi.highlight ? 'text-[#B45309] font-semibold' : 'text-[#64748B]'}`}>
                    {kpi.sub}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Tab Content */}
      <Suspense fallback={<AdminTabFallback />}>
      {activeTab === 'analytics' && (
        <AdminAnalyticsTab
          questions={questions}
          stats={stats}
          traffic={overview?.traffic || null}
          trafficRange={trafficRange}
          loading={overviewLoading}
          liveActivityEnabled={liveActivityEnabled}
          onToggleLiveActivity={onToggleLiveActivity}
          onChangeRange={setTrafficRange}
          onRefresh={() => void loadOverview(trafficRange)}
        />
      )}

      {activeTab === 'questions' && (
        <AdminQuestionsTab
          questions={questions}
          imageQuestionsCount={imageQuestionsCount}
          onOpenCreate={openCreateModal}
          onOpenEdit={openEditModal}
          onDeleteQuestion={onDeleteQuestion}
          onUpdateQuestion={onUpdateQuestion}
          onDeduplicateQuestions={onDeduplicateQuestions}
          onSendTelegram={(questionId) => {
            setTelegramPreselectId(questionId);
            setActiveTab('telegram');
          }}
          onStatusMessage={setStatusMessage}
        />
      )}

      {activeTab === 'reports' && (
        <AdminReportsTab
          reports={reports}
          questions={questions}
          onUpdateQuestion={onUpdateQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onUpdateReportStatus={onUpdateReportStatus}
          onDeleteReport={onDeleteReport}
          onStatusMessage={setStatusMessage}
        />
      )}

      {activeTab === 'activity' && (
        <AdminActivityTab
          visitors={overview?.visitors || []}
          loading={overviewLoading}
          onRefresh={() => void loadOverview()}
        />
      )}

      {activeTab === 'participants' && (
        <AdminParticipantsTab
          attempts={overview?.examAttempts || []}
          questions={questions}
          reports={reports}
          loading={overviewLoading}
          onRefresh={() => void loadOverview()}
          onDeleteAttempt={async (id) => {
            try {
              const res = await adminFetch(`/api/admin/exam-attempt/${encodeURIComponent(id)}`, {
                method: 'DELETE',
              });
              if (!res.ok) {
                const errData = await readJsonSafe<{ error?: string }>(res);
                setStatusMessage(errData?.error || 'Natijani o‘chirishda xatolik yuz berdi.');
                return;
              }
              void loadOverview();
            } catch (err) {
              setStatusMessage(
                isFetchTimeoutError(err)
                  ? err.message
                  : 'Server bilan bog‘lanishda xatolik yuz berdi.',
              );
            }
          }}
          onUpdateReportStatus={onUpdateReportStatus}
          onDeleteReport={onDeleteReport}
          onEditQuestion={openEditModal}
          onOpenReports={() => setActiveTab('reports')}
        />
      )}

      {activeTab === 'import' && (
        <AdminImportTab
          questions={questions}
          onImportBatch={async (items) => {
            const added = await handleSaveBatch(items);
            return {
              added,
              skippedDuplicates: onCreateQuestionsBatch ? items.length - added : 0,
              deletedDuplicates: 0,
            };
          }}
          onFetchAllQuestionsForBackup={onFetchAllQuestionsForBackup}
          onRestoreBackup={onRestoreBackup}
          onOpenBookAiModal={() => setAiImportOpen(true)}
        />
      )}

      {activeTab === 'telegram' && (
        <AdminTelegramTab
          questions={questions}
          students={students}
          drafts={overview?.drafts || []}
          subscribers={overview?.subscribers || []}
          olympiad={overview?.olympiad || DEFAULT_OLYMPIAD_STATE}
          marketingStats={overview?.marketingStats || DEFAULT_MARKETING_STATS}
          botStatus={botStatus}
          onRefresh={() => void loadOverview()}
          onApproveDraft={handleApproveDraft}
          onDeleteDraft={handleDeleteDraft}
          onSendLegacyReminder={() => {
            setStatusMessage(
              '20:00 eslatma xabarini yuborish uchun Bot marketingi bo‘limidagi tugmadan foydalaning.',
            );
          }}
          initialQuestionId={telegramPreselectId}
        />
      )}

      {activeTab === 'subscriptions' && (
        <AdminSubscriptionsTab
          subscribers={overview?.subscribers || []}
          pendingApprovals={overview?.pendingApprovals || []}
          storageMode={overview?.storageMode}
          remoteStateDiag={overview?.remoteStateDiag}
          botStatus={botStatus}
          loading={overviewLoading}
          overviewError={overviewError}
          isSignedIn={isSignedIn}
          isAdmin={isAdmin}
          onRefresh={() => void loadOverview()}
          onSyncSubscriptionToFirestore={onUpdateSubscription}
          onReceiptsPendingChange={setTabPendingOverride}
        />
      )}

      {activeTab === 'users' && (
        <AdminUsersTab
          students={students}
          adminUids={adminUids}
          primaryAdminEmails={[...PRIMARY_ADMIN_EMAILS]}
          envAdminEmails={envAdminEmails}
          currentAdminEmail={currentAdminEmail}
          onGrantAdmin={async (uid, email) => {
            await grantAdminRoleInDb(uid, email, currentAdminEmail || 'admin');
            setAdminUids((prev) => Array.from(new Set([...prev, uid])));
            setStatusMessage('Foydalanuvchiga administrator huquqi berildi.');
          }}
          onRevokeAdmin={async (uid) => {
            await revokeAdminRoleInDb(uid);
            setAdminUids((prev) => prev.filter((id) => id !== uid));
            setStatusMessage('Administrator huquqi olib tashlandi.');
          }}
        />
      )}

      {activeTab === 'lms' && (
        <AdminLmsTab
          assignments={assignments}
          busy={lmsBusy}
          onCreateAssignment={handleCreateAssignment}
          onUpdateCompleted={handleUpdateAssignmentCount}
          onDeleteAssignment={handleDeleteAssignment}
          onOpenPdf={() => setPdfOpen(true)}
          onRefresh={() => void loadAssignmentsFromServer()}
        />
      )}
      </Suspense>
        </div>
      </div>

      {/* Modals */}
      {pdfOpen && (
        <Suspense fallback={null}>
          <PdfTestGenerator questions={questions} open={pdfOpen} onClose={() => setPdfOpen(false)} />
        </Suspense>
      )}

      {aiImportOpen && (
        <Suspense fallback={null}>
          <BookAiImportModal
            open={aiImportOpen}
            onClose={() => setAiImportOpen(false)}
            isAdmin={isAdmin}
            existingQuestions={questions}
            onSaveBatch={async (items) => {
              const count = await handleSaveBatch(items);
              setStatusMessage(
                isAdmin
                  ? `${count} ta savol AI orqali bazaga yuklandi va kesh versiyasi yangilandi!`
                  : `${count} ta savol lokal ko‘rish rejimida ro‘yxatga qo‘shildi.`,
              );
              return count;
            }}
          />
        </Suspense>
      )}

      <AdminQuestionModal
        open={modalOpen}
        editingId={editingId}
        form={form}
        formError={formError}
        submitting={submitting}
        onChange={setForm}
        onSubmit={handleSaveForm}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
