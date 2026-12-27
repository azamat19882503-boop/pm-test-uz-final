import { LandingView } from './LandingView.tsx';
import { StudentDashboardView } from './StudentDashboardView.tsx';
import type { HomeViewProps } from './homeData.ts';

export type { HomeViewProps };

export function HomeView(props: HomeViewProps) {
  if (props.userProfile) {
    return <StudentDashboardView {...props} />;
  }
  return <LandingView {...props} />;
}
