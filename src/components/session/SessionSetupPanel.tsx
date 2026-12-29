import { ArrowRight, Crown, Monitor } from 'lucide-react';
import {
  DEVICE_TRIAL_LIMIT,
  DEVICE_TRIAL_REPLAY_MESSAGE,
  isFreeStarterNode,
  type PremiumFeatureInfo,
} from '../../lib/accessControl.ts';
import type { SkillNodeDef } from '../../lib/skillTree.ts';
import type { SessionMode, Subject } from '../../types.ts';

interface SessionSetupPanelProps {
  mode: SessionMode;
  activeNodeDef: SkillNodeDef | null;
  selectedNodeId: string;
  selectedSubject: Subject | 'aralash';
  sessionCount: 5 | 10 | 15;
  dueErrorsCount: number;
  allActiveErrorsCount: number;
  isFreeDailyUser: boolean;
  isUnsubscribed: boolean;
  hasDeviceTrial: boolean;
  dailyLimitReached: boolean;
  startingSession: boolean;
  questionsLoading: boolean;
  onClearNode: () => void;
  onSelectSubject: (subject: Subject | 'aralash') => void;
  onSelectCount: (count: 5 | 10 | 15) => void;
  onStart: (opts?: { nextMode?: SessionMode; includeAllErrors?: boolean }) => void;
  onStartProjector: () => void;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function SessionSetupPanel({
  mode,
  activeNodeDef,
  selectedNodeId,
  selectedSubject,
  sessionCount,
  dueErrorsCount,
  allActiveErrorsCount,
  isFreeDailyUser,
  isUnsubscribed,
  hasDeviceTrial,
  dailyLimitReached,
  startingSession,
  questionsLoading,
  onClearNode,
  onSelectSubject,
  onSelectCount,
  onStart,
  onStartProjector,
  onOpenSubscription,
}: SessionSetupPanelProps) {
  return (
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
                ? `Sizda ${dueErrorsCount} ta bugun qaytariladigan va jami ${allActiveErrorsCount} ta faol xato savol mavjud.`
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
              onClick={onClearNode}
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
                  onClick={() => onSelectSubject(s.id)}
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
                  isUnsubscribed && cnt > DEVICE_TRIAL_LIMIT;
                return (
                  <button
                    key={cnt}
                    type="button"
                    disabled={lockedByFreePlan}
                    onClick={() => onSelectCount(cnt)}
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
            {isUnsubscribed && !hasDeviceTrial && (
              <p className="text-xs text-[#425470]">
                Bitta qurilmada <strong className="text-[#0F2140]">1 ta 5 savollik</strong> bepul sinov testi ochiladi.
              </p>
            )}
          </div>
        )}

        {isUnsubscribed && (hasDeviceTrial || (dailyLimitReached && isFreeDailyUser && !isFreeStarterNode(selectedNodeId))) && mode !== 'error_bank' && (
          <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-5 space-y-3">
            <p className="text-sm font-semibold text-[#92400E] leading-relaxed">
              {DEVICE_TRIAL_REPLAY_MESSAGE}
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
            allActiveErrorsCount === 0 ? (
              <div className="text-sm text-emerald-700 font-medium">
                Hozircha xato savollar yo‘q! Adaptiv mashqni boshlab ko‘ring.
              </div>
            ) : (
              <>
                {dueErrorsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onStart({ nextMode: 'error_bank', includeAllErrors: false })}
                    className="h-12 px-6 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    Bugungi navbatni boshlash ({dueErrorsCount})
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStart({ nextMode: 'error_bank', includeAllErrors: true })}
                  className="btn-primary-soft h-12 px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  Barcha faol xatolarni qaytarish ({allActiveErrorsCount})
                </button>
              </>
            )
          ) : (
            <>
              <button
                type="button"
                disabled={startingSession || questionsLoading}
                onClick={() => onStart()}
                className="btn-primary-soft h-12 px-7 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>
                  {startingSession || questionsLoading
                    ? 'Savollar yuklanmoqda...'
                    : isUnsubscribed && hasDeviceTrial
                      ? 'Sinov testini qayta ishlash (5 savol)'
                      : 'Mashqni boshlash'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={startingSession || questionsLoading}
                onClick={onStartProjector}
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
  );
}
