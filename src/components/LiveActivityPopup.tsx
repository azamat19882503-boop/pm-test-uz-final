import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, X } from 'lucide-react';
import type { LeaderboardEntry, PublicActivity, Subject } from '../types.ts';
import { fetchPublicActivities } from '../lib/firebase.ts';
import { getTodayDateKey } from '../lib/gamification.ts';

const DISMISS_KEY = 'pm_live_activity_dismissed';

interface ActivityItem {
  id: string;
  text: string;
  meta: string;
  kind: 'session' | 'streak' | 'high_score';
}

interface LiveActivityPopupProps {
  enabled: boolean;
  leaderboard: LeaderboardEntry[];
}

const SUBJECT_NAMES: Record<Subject | 'aralash', string> = {
  matematika: 'Matematika',
  mantiq: 'Mantiq',
  ingliz_tili: 'Ingliz tili',
  aralash: 'Aralash test',
};

function getInitialDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function getFirstName(fullName: string): string {
  const first = (fullName || '').trim().split(/\s+/)[0] || '';
  return first.slice(0, 32);
}

function formatDayMeta(dateKey: string, grade: string): string {
  const today = getTodayDateKey();
  if (dateKey === today) return `Bugun · ${grade}`;
  return `${dateKey} · ${grade}`;
}

export function LiveActivityPopup({ enabled, leaderboard }: LiveActivityPopupProps) {
  const [dismissed, setDismissed] = useState<boolean>(getInitialDismissed);
  const [visible, setVisible] = useState(false);
  const [publicActivities, setPublicActivities] = useState<PublicActivity[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!enabled || dismissed) return;
    let cancelled = false;
    fetchPublicActivities()
      .then((items) => {
        if (!cancelled) setPublicActivities(items);
      })
      .catch(() => {
        if (!cancelled) setPublicActivities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [dismissed, enabled]);

  const activities = useMemo<ActivityItem[]>(() => {
    const today = getTodayDateKey();
    const list: ActivityItem[] = [];
    const seenKeys = new Set<string>();

    for (const act of publicActivities) {
      const name = getFirstName(act.firstName);
      if (!name || act.totalCount < 1) continue;
      const subjectLabel = SUBJECT_NAMES[act.subject] || 'Test';
      const isToday = act.dateKey === today;
      const text = isToday
        ? `${name} bugun ${subjectLabel} bo‘limida ${act.correctCount}/${act.totalCount} natija ko‘rsatdi!`
        : `${name} ${subjectLabel} bo‘limida ${act.correctCount}/${act.totalCount} natija ko‘rsatdi!`;
      list.push({
        id: `pub_${act.id}`,
        text,
        meta: formatDayMeta(act.dateKey, act.grade),
        kind: act.correctCount === act.totalCount ? 'high_score' : 'session',
      });
      seenKeys.add(act.userId);
    }

    // Add real (non-sample) high-scoring leaderboard students only when genuine Firestore records exist
    const realBoard = leaderboard
      .filter((entry) => entry.userId && !entry.userId.startsWith('sample_'))
      .filter((entry) => !seenKeys.has(entry.userId))
      .filter((entry) => entry.xp >= 50 || entry.streak >= 2)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, 8);

    for (const entry of realBoard) {
      const name = getFirstName(entry.displayName);
      if (!name) continue;
      if (entry.streak >= 3) {
        list.push({
          id: `lb_st_${entry.userId}`,
          text: `${name} ${entry.streak} kunlik uzluksiz mashq seriyasiga erishdi!`,
          meta: `${entry.grade} · ${entry.xp} ball`,
          kind: 'streak',
        });
      } else {
        list.push({
          id: `lb_xp_${entry.userId}`,
          text: `${name} ${entry.xp} ball to‘plab yuqori natija ko‘rsatmoqda!`,
          meta: `${entry.grade} · ${entry.district}`,
          kind: 'high_score',
        });
      }
    }

    return list;
  }, [leaderboard, publicActivities]);

  useEffect(() => {
    if (!enabled || dismissed || activities.length === 0) {
      setVisible(false);
      return;
    }

    let cancelled = false;
    let showTimer: number | null = null;
    let hideTimer: number | null = null;

    const scheduleNext = (delayMs: number) => {
      showTimer = window.setTimeout(() => {
        if (cancelled) return;
        setVisible(true);
        hideTimer = window.setTimeout(() => {
          if (cancelled) return;
          setVisible(false);
          setIndex((prev) => (prev + 1) % activities.length);
          const nextDelay = 25000 + Math.floor(Math.random() * 5000);
          scheduleNext(nextDelay);
        }, 4500);
      }, delayMs);
    };

    scheduleNext(5000);

    return () => {
      cancelled = true;
      if (showTimer !== null) window.clearTimeout(showTimer);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, [activities.length, dismissed, enabled]);

  // Never show when disabled, dismissed, or when no real Firestore results exist
  if (!enabled || dismissed || activities.length === 0) return null;

  const item = activities[index % activities.length];
  if (!item) return null;

  const handleDismiss = () => {
    setVisible(false);
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const iconWrap =
    item.kind === 'streak'
      ? 'bg-orange-100 text-orange-700 border-orange-200'
      : item.kind === 'high_score'
        ? 'bg-blue-100 text-blue-700 border-blue-200'
        : 'bg-emerald-100 text-emerald-700 border-emerald-200';

  const Icon =
    item.kind === 'streak'
      ? Flame
      : item.kind === 'high_score'
        ? Award
        : CheckCircle2;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print live-activity-popup fixed bottom-24 md:bottom-6 left-4 z-30 w-[calc(100vw-2rem)] max-w-[330px] transition-all duration-300 ease-out ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <div className="bg-white/95 backdrop-blur-md border border-[#D6E4F7] rounded-2xl shadow-[0_18px_38px_-14px_rgba(15,33,64,0.28)] p-3.5 pr-9 flex items-start gap-3 relative">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Bildirishnomani yopish"
          className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${iconWrap}`}>
          <Icon className="w-4 h-4" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
            <span>Haqiqiy natija</span>
          </div>
          <p className="text-xs font-semibold text-[#0F2140] leading-snug">
            {item.text}
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            {item.meta}
          </p>
        </div>
      </div>
    </div>
  );
}
