import { LandingView } from './LandingView.tsx';
import { StudentDashboardView } from './StudentDashboardView.tsx';
import { PlatformGuideSection } from './PlatformGuideSection.tsx';
import { isTelegramWebApp } from '../lib/telegramWebApp.ts';
import type { HomeViewProps } from './homeData.ts';

export type { HomeViewProps };

export function HomeView(props: HomeViewProps) {
  const bottomPad = isTelegramWebApp() ? 'pb-8' : 'pb-20';

  if (props.activeTab === 'guide') {
    return (
      <div className={`pt-6 sm:pt-8 ${bottomPad}`}>
        <PlatformGuideSection
          isSignedIn={Boolean(props.userProfile)}
          alwaysOpen
        />
      </div>
    );
  }

  if (props.activeTab === 'student') {
    return <StudentDashboardView {...props} />;
  }

  return <LandingView {...props} />;
}
