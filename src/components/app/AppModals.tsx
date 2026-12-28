import type { FormEvent } from 'react';
import type { UserProfile } from '../../types.ts';
import type { PremiumFeatureInfo } from '../../lib/accessControl.ts';
import type { TelegramSession } from '../../lib/telegramWebApp.ts';
import { AuthModal } from '../AuthModal.tsx';
import { SubscriptionModal } from '../SubscriptionModal.tsx';

interface AppModalsProps {
  pinModalOpen: boolean;
  pinInput: string;
  pinError: string;
  onPinInputChange: (val: string) => void;
  onPinClose: () => void;
  onPinSubmit: (e: FormEvent) => void;
  authModalOpen: boolean;
  authError: string;
  onAuthClose: () => void;
  onGoogleSignIn: () => Promise<void> | void;
  onTelegramSession: (session: TelegramSession) => void;
  subModalOpen: boolean;
  subModalFeature: PremiumFeatureInfo | null;
  onSubModalClose: () => void;
  displayedUserProfile: UserProfile | null;
  telegramCode: string;
  publishedQuestionsCount: number;
}

export function AppModals({
  pinModalOpen,
  pinInput,
  pinError,
  onPinInputChange,
  onPinClose,
  onPinSubmit,
  authModalOpen,
  authError,
  onAuthClose,
  onGoogleSignIn,
  onTelegramSession,
  subModalOpen,
  subModalFeature,
  onSubModalClose,
  displayedUserProfile,
  telegramCode,
  publishedQuestionsCount,
}: AppModalsProps) {
  return (
    <>
      {pinModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2140]/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={onPinClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-pin-modal-title"
        >
          <form
            onSubmit={onPinSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-[0_28px_60px_-20px_rgba(15,33,64,0.45)] border border-[#D6E4F7] space-y-4"
          >
            <div className="space-y-1">
              <h2 id="admin-pin-modal-title" className="font-display text-lg font-extrabold text-[#0F2140]">
                Ustoz paneli PIN-kodi
              </h2>
              <p className="text-xs text-slate-600">
                Ustoz boshqaruv panelini ochish uchun maxfiy 4 xonali PIN-kodni kiriting.
              </p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={8}
              value={pinInput}
              onChange={(e) => onPinInputChange(e.target.value)}
              placeholder="••••"
              className="w-full h-12 px-4 rounded-2xl border-[1.5px] border-[#CBD5E1] text-center font-mono text-xl tracking-[0.4em] text-[#0F2140] focus:outline-none focus:border-[#4338CA]"
            />
            {pinError && (
              <p className="text-xs font-semibold text-red-600 text-center">{pinError}</p>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onPinClose}
                className="flex-1 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#1E3A8A] via-[#4338CA] to-[#7C3AED] text-white text-sm font-bold hover:brightness-110 cursor-pointer"
              >
                Ochish
              </button>
            </div>
          </form>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={onAuthClose}
        onGoogleSignIn={onGoogleSignIn}
        onTelegramSession={onTelegramSession}
        authError={authError}
      />

      <SubscriptionModal
        open={subModalOpen}
        initialPlan="90d"
        userProfile={displayedUserProfile}
        telegramCode={telegramCode}
        totalQuestions={publishedQuestionsCount}
        featureInfo={subModalFeature}
        onClose={onSubModalClose}
      />
    </>
  );
}
