import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { PdfTestGenerator } from './PdfTestGenerator.tsx';
import { BookAiImportModal } from './BookAiImportModal.tsx';
import { SUBJECT_LABELS } from '../lib/gamification.ts';
import {
  computePromptSimilarity,
  DEFAULT_DEDUPE_THRESHOLD,
  normalizeForCompare,
} from '../lib/questionDedupe.ts';
import { fetchAdminUids, grantAdminRoleInDb, revokeAdminRoleInDb } from '../lib/firebase.ts';
import { adminFetch } from '../lib/adminApi.ts';
import { isFetchTimeoutError, readJsonSafe } from '../lib/http.ts';
import { PLATFORM_CONFIG } from '../lib/platformConfig.ts';
import { AdminAnalyticsTab, type AdminStatsSummary } from './admin/AdminAnalyticsTab.tsx';
import { AdminQuestionsTab } from './admin/AdminQuestionsTab.tsx';
import { AdminLmsTab } from './admin/AdminLmsTab.tsx';
import {
  AdminQuestionModal,
  EMPTY_QUESTION_FORM,
  type QuestionFormState,
} from './admin/AdminQuestionModal.tsx';
import { AdminActivityTab } from './admin/AdminActivityTab.tsx';
import { AdminParticipantsTab } from './admin/AdminParticipantsTab.tsx';
import { AdminImportTab } from './admin/AdminImportTab.tsx';
import { AdminTelegramTab } from './admin/AdminTelegramTab.tsx';
import { AdminSubscriptionsTab } from './admin/AdminSubscriptionsTab.tsx';
import { AdminUsersTab } from './admin/AdminUsersTab.tsx';
import { AdminReportsTab } from './admin/AdminReportsTab.tsx';
import type { AdminOverviewResponse, TelegramDraftItem, TrafficRange } from './admin/types.ts';
import type { RestorableQuestionDraft } from '../lib/questionBackup.ts';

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
  onUpdateReportStatus: (reportId: string, status: ReportStatus) => Promise<void>;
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

const PRIMARY_ADMIN_EMAILS = ['azamat19882503@gmail.com', 'sarvinoz19941403@gmail.com'];
const LMS_STORAGE_KEY = 'pm_ustoz_lms_assignments_v1';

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

function loadAssignments(): HomeworkAssignment[] {
  try {
    const raw = window.localStorage.getItem(LMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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
  const [adminUids, setAdminUids] = useState<string[]>([]);
  const [telegramPreselectId, setTelegramPreselectId] = useState<string | null>(null);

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
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>(() => loadAssignments());

  const loadOverview = useCallback(
    async (range: TrafficRange = trafficRange) => {
      setOverviewLoading(true);
      try {
        const res = await adminFetch(`/api/admin/overview?range=${encodeURIComponent(range)}`);
        if (res.ok) {
          const data = await readJsonSafe<AdminOverviewResponse>(res);
          if (data) setOverview(data);
        } else if (res.status === 401 || res.status === 403) {
          const errData = await readJsonSafe<{ error?: string }>(res);
          setStatusMessage(
            errData?.error ||
              'Server ma’lumotlarini yuklash uchun tasdiqlangan administrator sifatida Google orqali kiring.',
          );
        }
      } catch (err) {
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
    if (isAdmin) {
      fetchAdminUids().then(setAdminUids).catch(() => undefined);
    }
  }, [isAdmin]);

  const saveAssignments = (next: HomeworkAssignment[]) => {
    setAssignments(next);
    try {
      window.localStorage.setItem(LMS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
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

  const pendingReceiptsCount = useMemo(
    () => (overview?.subscribers || []).filter((s) => s.status === 'pending').length,
    [overview?.subscribers],
  );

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

  const botStatus = overview?.botStatus || DEFAULT_BOT_STATUS;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-20 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-extrabold tracking-[0.1em] uppercase text-[#0F62FE] mb-1">
            Administrator boshqaruv markazi
          </p>
          <h1 className="font-display text-2xl sm:text-[32px] font-extrabold text-[#0F1E3A] tracking-tight leading-tight">
            Platforma va Savollar Boshqaruvi
          </h1>
          <p className="text-[13px] text-[#5B6B82] mt-1">
            Statistika, natijalar auditi, savollar bazasi, tezkor import, Telegram obuna boti va foydalanuvchilar huquqlari bir joyda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold text-[#10203A] bg-white border border-[#D4E0F0] hover:bg-[#EFF4FB] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold text-[#10203A] bg-white border border-[#D4E0F0] hover:bg-[#EFF4FB] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#0D9488]" />
            <span>PDF / Javob varaqasi</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-semibold text-white bg-[#0F62FE] hover:bg-[#0B53D6] rounded-xl whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi savol</span>
          </button>
        </div>
      </div>

      {/* Top 5 KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Jami savollar', value: questions.length, span: '' },
          { label: 'Rasmli savollar', value: imageQuestionsCount, span: '' },
          { label: 'Test urinishlari', value: totalAttemptsDisplay, span: '' },
          { label: 'Noyob qatnashchilar', value: uniqueParticipantsCount, span: '' },
          {
            label: 'Telegram qoralamalari',
            value: overview?.drafts.length ?? 0,
            span: 'col-span-2 md:col-span-1',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-2xl border border-[#DCE6F5] bg-white p-4 shadow-[0_1px_4px_rgba(15,30,58,0.03)] ${kpi.span}`}
          >
            <div className="text-[11.5px] font-medium text-[#5B6B82]">{kpi.label}</div>
            <div className="text-[28px] font-extrabold text-[#0F1E3A] tabular-nums leading-tight mt-1">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Mode Notice */}
      {!isAdmin && (
        <div className="card-soft p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-slate-600">
            <strong className="text-[#10203A]">Ko‘rish rejimi:</strong>{' '}
            {isSignedIn
              ? 'Sizning akkauntingiz o‘quvchi sifatida kiritilgan. Qo‘shgan o‘zgarishlaringiz faqat lokal holatda saqlanadi; umumiy bazani boshqarish uchun Ustoz Admin huquqi kerak.'
              : 'Savollar bazasi va tahlilni bemalol ko‘rishingiz mumkin. Umumiy Firestore bazasiga yozish uchun Ustoz Admin Google akkaunti bilan kiring.'}
          </div>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2.5 text-xs font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Admin sifatida kirish
            </button>
          )}
        </div>
      )}

      {statusMessage && (
        <div className="p-4 bg-[#10203A] text-white rounded-2xl text-sm flex items-center justify-between gap-4">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            aria-label="Yopish"
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 9-Tab Navigation Shell */}
      <div className="flex flex-wrap items-center gap-1.5 p-2 bg-white border border-[#DCE6F5] rounded-2xl shadow-[0_1px_6px_rgba(15,30,58,0.03)]">
        {(
          [
            { id: 'analytics', label: 'Statistika', icon: BarChart3 },
            { id: 'activity', label: 'Kirishlar va Tarix', icon: Activity },
            { id: 'participants', label: 'Ishtirokchilar va Xatolar', icon: Trophy },
            { id: 'questions', label: 'Savollar bazasi', badge: questions.length, icon: Database },
            { id: 'reports', label: 'Xato savollar', badge: openReportsCount, icon: AlertTriangle },
            { id: 'import', label: 'Import va Zaxira', icon: Sparkles },
            { id: 'telegram', label: 'Telegram markazi', icon: Bot },
            { id: 'subscriptions', label: 'Obuna va Bot', badge: pendingReceiptsCount, icon: ShieldCheck },
            { id: 'users', label: 'Foydalanuvchilar', icon: UserCog },
            {
              id: 'lms',
              label: `Ustoz boshqaruv paneli (${assignments.length})`,
              icon: ClipboardList,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#0F62FE] text-white shadow-xs'
                  : 'text-[#3B4C66] hover:text-[#0F1E3A] hover:bg-[#F3F7FC]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {'badge' in tab && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold tabular-nums ${
                    active ? 'bg-white/25 text-white' : 'bg-[#EEF3FA] text-[#3B4C66]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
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
          botStatus={botStatus}
          loading={overviewLoading}
          onRefresh={() => void loadOverview()}
          onSyncSubscriptionToFirestore={onUpdateSubscription}
        />
      )}

      {activeTab === 'users' && (
        <AdminUsersTab
          students={students}
          adminUids={adminUids}
          primaryAdminEmails={PRIMARY_ADMIN_EMAILS}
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
          onSaveAssignments={saveAssignments}
          onOpenPdf={() => setPdfOpen(true)}
          onStatusMessage={setStatusMessage}
        />
      )}

      {/* Modals */}
      <PdfTestGenerator questions={questions} open={pdfOpen} onClose={() => setPdfOpen(false)} />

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
