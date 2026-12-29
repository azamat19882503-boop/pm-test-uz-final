import type { UserProfile } from '../../types.ts';
import type { PremiumFeatureInfo } from '../../lib/accessControl.ts';
import type { TelegramSession } from '../../lib/telegramWebApp.ts';
import { AuthModal } from '../AuthModal.tsx';
import { SubscriptionModal } from '../SubscriptionModal.tsx';

interface AppModalsProps {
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
