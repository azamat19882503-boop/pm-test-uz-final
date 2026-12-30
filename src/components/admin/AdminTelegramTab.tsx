import { useEffect, useMemo, useState } from 'react';
import { adminFetch } from '../../lib/adminApi.ts';
import { Bot, Megaphone, Pencil, RefreshCw, Send, Trophy } from 'lucide-react';
import type { Question, UserProfile } from '../../types';
import type {
  BotDisplayConfig,
  OlympiadStateItem,
  TelegramDraftItem,
  TelegramSubscriberItem,
} from './types';
import {
  CHAT_ID_RE,
  INACTIVE_THRESHOLD_MS,
  toMs,
  type InactiveRecipient,
} from './telegram/telegramHelpers.ts';
import { TelegramInactiveRemindersCard } from './telegram/TelegramInactiveRemindersCard.tsx';
import { TelegramChannelComposer } from './telegram/TelegramChannelComposer.tsx';
import { TelegramDraftsList } from './telegram/TelegramDraftsList.tsx';

interface AdminTelegramTabProps {
  questions: Question[];
  students?: UserProfile[];
  drafts: TelegramDraftItem[];
  subscribers: TelegramSubscriberItem[];
  olympiad: OlympiadStateItem;
  marketingStats: {
    dailyQuizzesSent: number;
    discountOffersSent: number;
    lastMarketingSentAt: number | null;
    todayQuestionId: string;
    lastInactiveReminderAt?: number | null;
    lastInactiveReminderCount?: number;
  };
  botStatus: {
    botConfigured: boolean;
    subBotConfigured: boolean;
    paymentConfigured: boolean;
    config: BotDisplayConfig;
  };
  onRefresh: () => void;
  onApproveDraft: (draft: TelegramDraftItem) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onSendLegacyReminder: () => void;
  initialQuestionId?: string | null;
}

export function AdminTelegramTab({
  questions,
  students = [],
  drafts,
  subscribers,
  olympiad,
  marketingStats,
  botStatus,
  onRefresh,
  onApproveDraft,
  onDeleteDraft,
  onSendLegacyReminder,
  initialQuestionId,
}: AdminTelegramTabProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [inactiveCheck, setInactiveCheck] = useState<{
    totalEligible: number;
    skippedActive: number;
    skippedCooldown: number;
    checkedAt: number;
  } | null>(null);
  const [editingOlympiad, setEditingOlympiad] = useState(false);
  const [olyTitle, setOlyTitle] = useState(olympiad.title);
  const [olySchedule, setOlySchedule] = useState(olympiad.nextScheduleLabel);

  useEffect(() => {
    if (!editingOlympiad) {
      setOlyTitle(olympiad.title);
      setOlySchedule(olympiad.nextScheduleLabel);
    }
  }, [olympiad.title, olympiad.nextScheduleLabel, editingOlympiad]);

  const marketingKpis = useMemo(() => {
    const now = Date.now();
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    const allGuests = subscribers.length;
    const nonSubs = subscribers.filter((s) => s.status !== 'active').length;
    const discountQueue = subscribers.filter(
      (s) => s.status !== 'active' && now - s.createdAt >= threeDays,
    ).length;
    return { allGuests, nonSubs, discountQueue };
  }, [subscribers]);

  const inactiveAnalysis = useMemo(() => {
    const now = Date.now();
    const seen = new Set<string>();
    const inactiveList: InactiveRecipient[] = [];
    const studentPayload: Array<{
      chatId: string;
      name: string;
      lastActiveDate: string;
      lastSessionDate: string;
      createdAtMs: number;
    }> = [];
    let totalLinked = 0;
    let activeRecent = 0;

    for (const s of students) {
      const chatId = (s.telegramChatId || '').trim();
      if (!CHAT_ID_RE.test(chatId) || seen.has(chatId)) continue;
      seen.add(chatId);
      totalLinked += 1;

      const lastActiveMs = toMs(s.lastActiveDate) || toMs(s.lastSessionDate);
      const createdAtMs = toMs(s.createdAt);
      const refMs = lastActiveMs > 0 ? lastActiveMs : createdAtMs;

      studentPayload.push({
        chatId,
        name: (s.displayName || "o'quvchi").slice(0, 60),
        lastActiveDate: s.lastActiveDate || '',
        lastSessionDate: s.lastSessionDate || '',
        createdAtMs,
      });

      if (refMs > 0 && now - refMs < INACTIVE_THRESHOLD_MS) {
        activeRecent += 1;
      } else {
        inactiveList.push({
          chatId,
          name: s.displayName || "O'quvchi",
          lastActiveMs: refMs,
          source: 'student',
        });
      }
    }

    for (const sub of subscribers) {
      if (sub.status === 'blocked') continue;
      const chatId = (sub.telegramId || '').trim();
      if (!CHAT_ID_RE.test(chatId) || seen.has(chatId)) continue;
      seen.add(chatId);
      totalLinked += 1;

      const refMs = Math.max(sub.updatedAt || 0, sub.createdAt || 0);
      if (refMs > 0 && now - refMs < INACTIVE_THRESHOLD_MS) {
        activeRecent += 1;
      } else {
        inactiveList.push({
          chatId,
          name: sub.fullName || "O'quvchi",
          lastActiveMs: refMs,
          source: 'bot',
        });
      }
    }

    return { totalLinked, activeRecent, inactiveList, studentPayload };
  }, [students, subscribers]);

  const handleCheckInactive = async () => {
    setBusy('inactive_check');
    setNotice('');
    try {
      const res = await adminFetch('/api/admin/telegram/remind-inactive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dryRun: true,
          includeSubscribers: true,
          recipients: inactiveAnalysis.studentPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || 'Tekshirishda xatolik yuz berdi.');
        return;
      }
      setInactiveCheck({
        totalEligible: Number(data.totalEligible) || 0,
        skippedActive: Number(data.skippedActive) || 0,
        skippedCooldown: Number(data.skippedCooldown) || 0,
        checkedAt: Number(data.checkedAt) || Date.now(),
      });
      setNotice(
        `Tekshiruv yakunlandi: ${data.totalEligible || 0} nafar o‘quvchiga eslatma yuborish mumkin (${data.skippedCooldown || 0} nafari so‘nggi 24 soatda ogohlantirilgan).`,
      );
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      setBusy(null);
    }
  };

  const handleSendInactiveReminders = async () => {
    setBusy('inactive_send');
    setNotice('');
    try {
      const res = await adminFetch('/api/admin/telegram/remind-inactive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dryRun: false,
          includeSubscribers: true,
          recipients: inactiveAnalysis.studentPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || 'Eslatma yuborishda xatolik yuz berdi.');
        return;
      }
      setInactiveCheck({
        totalEligible: Number(data.totalEligible) || 0,
        skippedActive: Number(data.skippedActive) || 0,
        skippedCooldown: (Number(data.skippedCooldown) || 0) + (Number(data.sent) || 0),
        checkedAt: Number(data.checkedAt) || Date.now(),
      });
      const sentCount = Number(data.sent) || 0;
      const failedCount = Number(data.failed) || 0;
      if (sentCount === 0 && Number(data.totalEligible) === 0) {
        setNotice('48 soatdan beri mashq qilmagan va eslatma olishga tayyor o‘quvchi topilmadi.');
      } else {
        setNotice(
          `Eslatma yuborildi: ${sentCount} ta muvaffaqiyatli${failedCount > 0 ? `, ${failedCount} ta xatolik` : ''}.`,
        );
      }
      onRefresh();
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      setBusy(null);
    }
  };

  const postJson = async (key: string, url: string, body: Record<string, unknown>, okMsg: string) => {
    setBusy(key);
    setNotice('');
    try {
      const res = await adminFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data?.error || 'Amalni bajarishda xatolik yuz berdi.');
        return;
      }
      setNotice(okMsg);
      if (url === '/api/admin/telegram/olympiad') {
        window.dispatchEvent(new Event('pm-olympiad-updated'));
      }
      onRefresh();
    } catch {
      setNotice('Server bilan bog‘lanishda xatolik.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] font-semibold text-[#1E3A8A] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[12px] underline cursor-pointer shrink-0"
          >
            Yopish
          </button>
        </div>
      )}

      {/* 1. Bot marketing KPIs & triggers */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
              <Megaphone className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-[#0F1E3A]">
                Bot marketingi: Kunlik bepul test va {botStatus.config.discountCode}
              </h3>
              <p className="text-[12.5px] text-[#5B6B82]">
                Obuna faqat Telegram bot orqali ({botStatus.config.subBotUsername}). Hali to‘lov qilmaganlarga eslatma va chegirma yuboring.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy === 'mkt_quiz'}
              onClick={() =>
                void postJson(
                  'mkt_quiz',
                  '/api/admin/telegram/marketing-send',
                  { mode: 'daily_quiz' },
                  'Kunlik bepul test eslatmasi yuborildi.',
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F62FE] text-white text-[12.5px] font-semibold hover:bg-[#0B53D6] disabled:opacity-60 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Kunlik savolni yuborish
            </button>
            <button
              type="button"
              disabled={busy === 'mkt_disc'}
              onClick={() =>
                void postJson(
                  'mkt_disc',
                  '/api/admin/telegram/marketing-send',
                  { mode: 'discount' },
                  `${botStatus.config.discountCode} chegirma kodi navbatdagilarga yuborildi.`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#F8FBFF] hover:bg-[#EBF3FF] text-[12.5px] font-semibold text-[#0F1E3A] cursor-pointer"
            >
              Chegirma kodini yuborish
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">Botdagi barcha mehmonlar</div>
            <div className="text-[24px] font-extrabold text-[#0F1E3A] tabular-nums mt-1">
              {marketingKpis.allGuests}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">Hali to‘lov qilmaganlar</div>
            <div className="text-[24px] font-extrabold text-[#B45309] tabular-nums mt-1">
              {marketingKpis.nonSubs}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">3 kunlik chegirma navbati</div>
            <div className="text-[24px] font-extrabold text-[#0F62FE] tabular-nums mt-1">
              {marketingKpis.discountQueue}
            </div>
          </div>
          <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-4">
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">
              Bugungi {botStatus.config.dailyQuizTime} savoli
            </div>
            <div className="text-[14px] font-bold text-[#15803D] mt-2 truncate">
              {marketingStats.todayQuestionId ? `Yuborilgan (${marketingStats.dailyQuizzesSent})` : 'Navbatda'}
            </div>
          </div>
        </div>
      </div>

      {/* 1b. 48-Hour Inactive Student Reminders */}
      <TelegramInactiveRemindersCard
        totalLinked={inactiveAnalysis.totalLinked}
        activeRecent={inactiveAnalysis.activeRecent}
        inactiveList={inactiveAnalysis.inactiveList}
        inactiveCheck={inactiveCheck}
        lastInactiveReminderAt={marketingStats.lastInactiveReminderAt}
        lastInactiveReminderCount={marketingStats.lastInactiveReminderCount}
        busy={busy}
        onCheck={() => void handleCheckInactive()}
        onSend={() => void handleSendInactiveReminders()}
      />

      {/* 2. Weekly Olympiad Panel */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[16px] font-bold text-[#0F1E3A]">
                  Haftalik «{olympiad.title}»
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    olympiad.isOpen
                      ? 'bg-[#E6F7EE] text-[#15803D]'
                      : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {olympiad.isOpen ? 'Ochiq (Live)' : 'Yopiq'}
                </span>
              </div>
              <p className="text-[12.5px] text-[#5B6B82] mt-0.5">
                Jadval: {olympiad.nextScheduleLabel}
                {olympiad.lastPublishedAt
                  ? ` · Oxirgi Top-10: ${new Date(olympiad.lastPublishedAt).toLocaleString('uz-UZ')}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEditingOlympiad((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#0F1E3A] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              {editingOlympiad ? 'Bekor qilish' : 'Nom va jadval'}
            </button>
            <button
              type="button"
              disabled={busy === 'oly_toggle'}
              onClick={() =>
                void postJson(
                  'oly_toggle',
                  '/api/admin/telegram/olympiad',
                  { action: 'toggle' },
                  `Olimpiada holati yangilandi.`,
                )
              }
              className="px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#0F1E3A] cursor-pointer"
            >
              {olympiad.isOpen ? 'Olimpiadani yopish' : 'Qo‘lda ochish'}
            </button>
            <button
              type="button"
              disabled={busy === 'oly_top'}
              onClick={() =>
                void postJson(
                  'oly_top',
                  '/api/admin/telegram/olympiad',
                  { action: 'publish_top10' },
                  'Top-10 jadval Telegram kanalga chiqarildi!',
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F62FE] text-white text-[12.5px] font-semibold hover:bg-[#0B53D6] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Top-10 jadvalni kanalga chiqarish
            </button>
          </div>
        </div>

        {editingOlympiad && (
          <div className="mt-4 pt-4 border-t border-[#E6EEF7] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <label className="sm:col-span-5 block space-y-1">
              <span className="text-[11.5px] font-semibold text-[#475569]">Olimpiada nomi</span>
              <input
                type="text"
                maxLength={100}
                value={olyTitle}
                onChange={(e) => setOlyTitle(e.target.value)}
                placeholder="Respublika PM Olimpiadasi"
                className="w-full h-10 px-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFC] text-[13px] text-[#0F1E3A] focus:outline-none focus:border-[#0F62FE]"
              />
            </label>
            <label className="sm:col-span-5 block space-y-1">
              <span className="text-[11.5px] font-semibold text-[#475569]">
                Jadval vaqti (Toshkent)
              </span>
              <input
                type="text"
                maxLength={80}
                value={olySchedule}
                onChange={(e) => setOlySchedule(e.target.value)}
                placeholder="Yakshanba 20:00–21:00"
                className="w-full h-10 px-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFC] text-[13px] text-[#0F1E3A] focus:outline-none focus:border-[#0F62FE]"
              />
            </label>
            <div className="sm:col-span-2">
              <button
                type="button"
                disabled={busy === 'oly_schedule'}
                onClick={async () => {
                  await postJson(
                    'oly_schedule',
                    '/api/admin/telegram/olympiad',
                    {
                      action: 'update_schedule',
                      title: olyTitle.trim(),
                      nextScheduleLabel: olySchedule.trim(),
                    },
                    'Olimpiada nomi va jadvali saqlandi.',
                  );
                  setEditingOlympiad(false);
                }}
                className="w-full h-10 px-4 rounded-xl bg-[#0F62FE] hover:bg-[#0B53D6] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {busy === 'oly_schedule' ? 'Saqlanmoqda...' : 'Saqlash'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Channel Quiz / Announcement / PNG Card Generator */}
      <TelegramChannelComposer
        questions={questions}
        botConfig={botStatus.config}
        busy={busy}
        initialQuestionId={initialQuestionId}
        onPostJson={postJson}
        onSendLegacyReminder={onSendLegacyReminder}
      />

      {/* 4. Bot Integration Status (READ-ONLY — zero token input) */}
      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#E6F7EE] text-[#15803D] flex items-center justify-center shrink-0">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-[#0F1E3A]">Telegram Bot integratsiyasi</h3>
              <p className="text-[12.5px] text-[#5B6B82]">
                Bot tokenlari xavfsiz tarzda faqat server muhitida (Secrets) saqlanadi. Brauzerda hech qachon ko‘rsatilmaydi.
              </p>
              <div className="flex flex-wrap gap-2 mt-2 text-[12px] font-semibold">
                <span className={`px-2.5 py-1 rounded-lg border ${botStatus.botConfigured ? 'bg-[#E6F7EE] border-[#B7E4C7] text-[#15803D]' : 'bg-[#FEF3C7] border-[#FDE68A] text-[#B45309]'}`}>
                  Asosiy bot ({botStatus.config.botUsername}): {botStatus.botConfigured ? 'Ulangan' : 'Token kutilmoqda'}
                </span>
                <span className={`px-2.5 py-1 rounded-lg border ${botStatus.subBotConfigured ? 'bg-[#E6F7EE] border-[#B7E4C7] text-[#15803D]' : 'bg-[#FEF3C7] border-[#FDE68A] text-[#B45309]'}`}>
                  Obuna boti ({botStatus.config.subBotUsername}): {botStatus.subBotConfigured ? 'Ulangan' : 'Token kutilmoqda'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy === 'wh'}
            onClick={() =>
              void postJson(
                'wh',
                '/api/admin/telegram/connect-webhooks',
                {},
                'Webhook holati yangilandi.',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white hover:bg-[#F4F8FD] text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer self-start"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy === 'wh' ? 'animate-spin' : ''}`} />
            Webhookni qayta ulash
          </button>
        </div>
      </div>

      {/* 5. Telegramdan kelganlar (Drafts Inbox) */}
      <TelegramDraftsList
        drafts={drafts}
        onApproveDraft={onApproveDraft}
        onDeleteDraft={onDeleteDraft}
      />
    </div>
  );
}
