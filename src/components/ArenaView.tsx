import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crown,
  Flame,
  Play,
  RotateCcw,
  Shield,
  Swords,
  Trophy,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { IrtLevel, LeaderboardEntry, LeagueTier, Question } from '../types.ts';
import { getQuestionIrtLevel, IRT_META } from '../lib/skillTree.ts';
import { RANKS, SUBJECT_LABELS } from '../lib/gamification.ts';
import {
  DUEL_TRIAL_LIMIT,
  getDuelTrialQuestions,
  saveDuelTrialQuestions,
} from '../lib/accessControl.ts';
import { readJsonSafe } from '../lib/http.ts';
import { ShareButton } from './ShareButton.tsx';

export type ArenaTab = 'duel' | 'olympiad' | 'ranking' | 'leagues';

interface ArenaViewProps {
  questions: Question[];
  leaderboard: LeaderboardEntry[];
  userDisplayName: string;
  userDistrict: string;
  userXp: number;
  irtLevel: IrtLevel;
  onAddArenaXp: (xp: number) => void;
  onLaunchOmr: () => void;
  initialTab?: ArenaTab;
  onTabChange?: (tab: ArenaTab) => void;
  rankingContent?: ReactNode;
  isSubscriptionActive?: boolean;
}

interface LeagueMeta {
  id: LeagueTier;
  name: string;
  minXp: number;
  maxXp: number | null;
  prize: string;
  accent: string;
  surface: string;
  border: string;
}

const LEAGUE_TIERS: LeagueMeta[] = [
  {
    id: 'bronza',
    name: 'Bronza ligasi',
    minXp: 0,
    maxXp: 299,
    prize: 'Raqamli “Ilk Qadam” yorlig‘i va 1 ta bepul diagnostika',
    accent: 'text-amber-800',
    surface: 'bg-amber-50/70',
    border: 'border-amber-200',
  },
  {
    id: 'kumush',
    name: 'Kumush ligasi',
    minXp: 300,
    maxXp: 699,
    prize: 'Haftalik sinov olimpiadasiga 1 ta qo‘shimcha imkoniyat',
    accent: 'text-slate-700',
    surface: 'bg-slate-100/80',
    border: 'border-slate-300',
  },
  {
    id: 'oltin',
    name: 'Oltin ligasi',
    minXp: 700,
    maxXp: 1299,
    prize: 'Faxriy “Oltin Mantiq” sertifikati va Respublika Top-50 nishoni',
    accent: 'text-yellow-800',
    surface: 'bg-yellow-50/80',
    border: 'border-yellow-300',
  },
  {
    id: 'prezident',
    name: 'Prezident ligasi',
    minXp: 1300,
    maxXp: null,
    prize: 'PDF Olimpiada to‘plami, mutlaq chempion sertifikati va maxsus sovg‘alar',
    accent: 'text-[#1D4ED8]',
    surface: 'bg-[#EFF6FF]',
    border: 'border-[#93C5FD]',
  },
];

const RIVALS = [
  { name: 'Azizbek Q.', city: 'Samarqand' },
  { name: 'Dilnoza M.', city: 'Toshkent' },
  { name: 'Bekzod R.', city: 'Buxoro' },
  { name: 'Madina T.', city: 'Navoiy' },
  { name: 'Jasur S.', city: 'Farg‘ona' },
];

function getLeagueFromXp(xp: number): LeagueTier {
  if (xp >= 1300) return 'prezident';
  if (xp >= 700) return 'oltin';
  if (xp >= 300) return 'kumush';
  return 'bronza';
}

interface PublicOlympiadState {
  isOpen: boolean;
  title: string;
  nextScheduleLabel: string;
  lastPublishedAt: number | null;
  topParticipants: Array<{ name: string; scorePercent: number; correct: number; total: number }>;
}

const DEFAULT_PUBLIC_OLYMPIAD: PublicOlympiadState = {
  isOpen: false,
  title: 'Respublika PM Olimpiadasi',
  nextScheduleLabel: 'Yakshanba 20:00–21:00',
  lastPublishedAt: null,
  topParticipants: [],
};

function parseOlympiadSchedule(label: string): {
  targetDay: number;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
} {
  const lower = (label || '').toLowerCase();
  let targetDay = 0; // Sunday default
  if (lower.includes('dushanba')) targetDay = 1;
  else if (lower.includes('seshanba')) targetDay = 2;
  else if (lower.includes('chorshanba')) targetDay = 3;
  else if (lower.includes('payshanba')) targetDay = 4;
  else if (lower.includes('juma')) targetDay = 5;
  else if (lower.includes('shanba')) targetDay = 6;
  else if (lower.includes('yakshanba')) targetDay = 0;

  const times = Array.from(lower.matchAll(/(\d{1,2}):(\d{2})/g)).map((m) => ({
    h: Math.max(0, Math.min(23, Number(m[1]))),
    m: Math.max(0, Math.min(59, Number(m[2]))),
  }));
  const startHour = times[0]?.h ?? 20;
  const startMinute = times[0]?.m ?? 0;
  const endHour = times[1]?.h ?? (startHour + 1) % 24;
  const endMinute = times[1]?.m ?? startMinute;
  return { targetDay, startHour, startMinute, endHour, endMinute };
}

function getNextOlympiadTashkentCountdown(nowMs: number, scheduleLabel: string) {
  // Asia/Tashkent is UTC+5 year-round (no DST)
  const { targetDay, startHour, startMinute, endHour, endMinute } =
    parseOlympiadSchedule(scheduleLabel);
  const offsetMs = 5 * 60 * 60 * 1000;
  const localNow = new Date(nowMs + offsetMs);
  const day = localNow.getUTCDay();
  const nowMinutes = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  let daysToAdd = (targetDay - day + 7) % 7;
  if (daysToAdd === 0 && nowMinutes >= startMinutes) {
    daysToAdd = 7;
  }
  const targetLocal = new Date(
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate() + daysToAdd,
      startHour,
      startMinute,
      0,
    ),
  );
  const targetUtcMs = targetLocal.getTime() - offsetMs;
  const diffSec = Math.max(0, Math.floor((targetUtcMs - nowMs) / 1000));

  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  const inWindow =
    day === targetDay &&
    nowMinutes >= startMinutes &&
    (endMinutes > startMinutes ? nowMinutes < endMinutes : nowMinutes < startMinutes + 60);
  return { days, hours, minutes, seconds, inWindow };
}

const DUEL_TOTAL_QUESTIONS = DUEL_TRIAL_LIMIT;
const DUEL_DURATION_SEC = 300; // 5 minutes

export function ArenaView({
  questions,
  leaderboard,
  userDisplayName,
  userDistrict,
  userXp,
  irtLevel,
  onAddArenaXp,
  onLaunchOmr,
  initialTab = 'duel',
  onTabChange,
  rankingContent,
  isSubscriptionActive = false,
}: ArenaViewProps) {
  const [activeTab, setActiveTab] = useState<ArenaTab>(initialTab);
  const [rulesOpenMobile, setRulesOpenMobile] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSelectTab = (tab: ArenaTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // --- Live Olympiad state from Admin Panel ---
  const [olympiad, setOlympiad] = useState<PublicOlympiadState>(DEFAULT_PUBLIC_OLYMPIAD);

  const loadOlympiadState = useCallback(async () => {
    try {
      const res = await fetch('/api/olympiad');
      if (!res.ok) return;
      const data = await readJsonSafe<{ ok?: boolean; olympiad?: Partial<PublicOlympiadState> }>(res);
      if (!data?.olympiad) return;
      setOlympiad({
        isOpen: Boolean(data.olympiad.isOpen),
        title: data.olympiad.title || DEFAULT_PUBLIC_OLYMPIAD.title,
        nextScheduleLabel:
          data.olympiad.nextScheduleLabel || DEFAULT_PUBLIC_OLYMPIAD.nextScheduleLabel,
        lastPublishedAt: data.olympiad.lastPublishedAt || null,
        topParticipants: Array.isArray(data.olympiad.topParticipants)
          ? data.olympiad.topParticipants
          : [],
      });
    } catch {
      // Keep default/last known olympiad state silently
    }
  }, []);

  useEffect(() => {
    void loadOlympiadState();
    const onRefresh = () => void loadOlympiadState();
    window.addEventListener('focus', onRefresh);
    window.addEventListener('pm-olympiad-updated', onRefresh);
    return () => {
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('pm-olympiad-updated', onRefresh);
    };
  }, [loadOlympiadState]);

  useEffect(() => {
    if (activeTab === 'olympiad') {
      void loadOlympiadState();
    }
  }, [activeTab, loadOlympiadState]);

  // --- Olympiad Countdown ---
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const countdown = useMemo(
    () => getNextOlympiadTashkentCountdown(nowMs, olympiad.nextScheduleLabel),
    [nowMs, olympiad.nextScheduleLabel],
  );
  const isOlympiadLive = olympiad.isOpen;

  // --- Regional filter for Olympiad ---
  const [regionFilter, setRegionFilter] = useState<string>('Barchasi');
  const regions = useMemo(() => {
    const set = new Set<string>(['Barchasi']);
    for (const item of leaderboard) {
      if (item.district) set.add(item.district);
    }
    if (userDistrict) set.add(userDistrict);
    return Array.from(set).slice(0, 12);
  }, [leaderboard, userDistrict]);

  const olympiadBoard = useMemo(() => {
    const base = leaderboard.filter((item) => item.xp > 0);
    const hasMe = base.some((b) => b.displayName === userDisplayName);
    if (!hasMe && userXp > 0) {
      base.push({
        userId: 'current_user_local',
        displayName: userDisplayName,
        district: userDistrict || 'Toshkent',
        school: 'Sizning profilingiz',
        grade: '4-sinf',
        xp: userXp,
        streak: 1,
        goldenOwlEarned: false,
      });
    }
    return base
      .filter((item) => regionFilter === 'Barchasi' || item.district === regionFilter)
      .sort((a, b) => b.xp - a.xp);
  }, [leaderboard, regionFilter, userDisplayName, userDistrict, userXp]);

  // --- League state ---
  const userLeagueId = getLeagueFromXp(userXp);
  const [selectedLeague, setSelectedLeague] = useState<LeagueTier>(userLeagueId);
  const currentLeagueMeta = LEAGUE_TIERS.find((l) => l.id === userLeagueId)!;
  const nextLeagueMeta =
    LEAGUE_TIERS[LEAGUE_TIERS.findIndex((l) => l.id === userLeagueId) + 1] || null;
  const leagueProgressPct = nextLeagueMeta
    ? Math.min(
        100,
        Math.round(
          ((userXp - currentLeagueMeta.minXp) /
            Math.max(1, nextLeagueMeta.minXp - currentLeagueMeta.minXp)) *
            100,
        ),
      )
    : 100;

  const leagueStandings = useMemo(() => {
    return olympiadBoard.filter((row) => getLeagueFromXp(row.xp) === selectedLeague);
  }, [olympiadBoard, selectedLeague]);

  // --- 1v1 Duel State ---
  const [duelPhase, setDuelPhase] = useState<'lobby' | 'playing' | 'finished'>('lobby');
  const [duelQuestions, setDuelQuestions] = useState<Question[]>([]);
  const [rival, setRival] = useState(RIVALS[0]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(DUEL_DURATION_SEC);
  const [myScore, setMyScore] = useState(0);
  const [rivalScore, setRivalScore] = useState(0);
  const [rivalAnswered, setRivalAnswered] = useState(0);
  const [myResults, setMyResults] = useState<boolean[]>([]);
  const [awardedXp, setAwardedXp] = useState(0);
  const rewardGivenRef = useRef(false);

  const duelFinished = duelPhase === 'finished';

  const startDuel = () => {
    const published = questions.filter((q) => q.status === 'published');
    let pickedQuestions: Question[];

    if (!isSubscriptionActive) {
      const locked = getDuelTrialQuestions(published.length > 0 ? published : questions);
      if (locked.length > 0) {
        pickedQuestions = locked;
      } else {
        const levelMatch = published.filter((q) => getQuestionIrtLevel(q.difficulty) === irtLevel);
        const pool = levelMatch.length >= DUEL_TOTAL_QUESTIONS ? levelMatch : published;
        const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, DUEL_TOTAL_QUESTIONS);
        pickedQuestions = saveDuelTrialQuestions(shuffled);
      }
    } else {
      const levelMatch = published.filter((q) => getQuestionIrtLevel(q.difficulty) === irtLevel);
      const pool = levelMatch.length >= DUEL_TOTAL_QUESTIONS ? levelMatch : published;
      pickedQuestions = [...pool].sort(() => Math.random() - 0.5).slice(0, DUEL_TOTAL_QUESTIONS);
    }

    const pickedRival = RIVALS[Math.floor(Math.random() * RIVALS.length)];

    setDuelQuestions(pickedQuestions);
    setRival(pickedRival);
    setCurrentIdx(0);
    setSelectedOpt(null);
    setTimeLeft(DUEL_DURATION_SEC);
    setMyScore(0);
    setRivalScore(0);
    setRivalAnswered(0);
    setMyResults([]);
    setAwardedXp(0);
    rewardGivenRef.current = false;
    setDuelPhase('playing');
  };

  // Duel countdown & deterministic rival progress
  useEffect(() => {
    if (duelPhase !== 'playing') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setDuelPhase('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [duelPhase]);

  useEffect(() => {
    if (duelPhase !== 'playing') return;
    const elapsed = DUEL_DURATION_SEC - timeLeft;
    // Rival answers ~1 question every 28–34 seconds deterministically
    const paceSec = irtLevel === 'C' ? 24 : irtLevel === 'B' ? 30 : 36;
    const targetAnswered = Math.min(DUEL_TOTAL_QUESTIONS, Math.floor(elapsed / paceSec));
    if (targetAnswered > rivalAnswered) {
      const accuracyRate = irtLevel === 'C' ? 0.82 : irtLevel === 'B' ? 0.72 : 0.6;
      let gained = 0;
      for (let i = rivalAnswered; i < targetAnswered; i++) {
        // Deterministic pseudo-random per question slot + rival name
        const seed = (i * 37 + rival.name.charCodeAt(0)) % 100;
        if (seed < accuracyRate * 100) gained += 1;
      }
      setRivalAnswered(targetAnswered);
      if (gained > 0) setRivalScore((s) => s + gained);
    }
  }, [duelPhase, timeLeft, irtLevel, rivalAnswered, rival.name]);

  // Award XP once when duel finishes
  useEffect(() => {
    if (!duelFinished || rewardGivenRef.current) return;
    rewardGivenRef.current = true;
    const didWin = myScore > rivalScore;
    const didDraw = myScore === rivalScore;
    const speedBonus = didWin && timeLeft > 120 ? 15 : didWin ? 8 : 0;
    const earned = myScore * 10 + (didWin ? 35 : didDraw ? 15 : 5) + speedBonus;
    setAwardedXp(earned);
    onAddArenaXp(earned);
  }, [duelFinished, myScore, rivalScore, timeLeft, onAddArenaXp]);

  const handleAnswerDuel = (optIndex: number) => {
    if (duelPhase !== 'playing' || selectedOpt !== null) return;
    const currentQ = duelQuestions[currentIdx];
    if (!currentQ) return;
    const isCorrect = optIndex === currentQ.correctIndex;
    setSelectedOpt(optIndex);
    setMyResults((prev) => [...prev, isCorrect]);
    if (isCorrect) setMyScore((s) => s + 1);
  };

  const handleNextDuelQuestion = () => {
    if (currentIdx + 1 >= duelQuestions.length) {
      // Ensure rival finishes remaining questions proportionally if user finished super fast
      if (rivalAnswered < duelQuestions.length) {
        const remaining = duelQuestions.length - rivalAnswered;
        const rate = irtLevel === 'C' ? 0.72 : irtLevel === 'B' ? 0.62 : 0.5;
        setRivalScore((s) => s + Math.floor(remaining * rate));
        setRivalAnswered(duelQuestions.length);
      }
      setDuelPhase('finished');
    } else {
      setCurrentIdx((i) => i + 1);
      setSelectedOpt(null);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const activeQ = duelQuestions[currentIdx];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-sm font-bold text-gradient-brand">
            Raqobat va jamoaviy motivatsiya
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0F2140] tracking-tight">
            Bilimlar bellashuvi: Olimpiada va Ligalar
          </h1>
          <p className="text-sm sm:text-base text-[#425470]">
            5 daqiqalik jonli bellashuvlar, har yakshanba Respublika sinov olimpiadasi va Prezident ligasi reytingi.
          </p>
        </div>
        <div className="card-soft rounded-2xl overflow-hidden shrink-0">
          <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#F59E0B] to-[#EA580C]" aria-hidden="true" />
          <div className="px-5 py-3 flex items-center gap-4">
            <div>
              <div className="text-xs font-medium text-[#617492]">Joriy liga</div>
              <div className={`font-display font-bold text-sm ${currentLeagueMeta.accent}`}>
                {currentLeagueMeta.name}
              </div>
            </div>
            <div className="h-8 w-px bg-[#D6E4F7]" />
            <div>
              <div className="text-xs font-medium text-[#617492]">Umumiy ball</div>
              <div className="font-mono font-bold text-sm text-[#1D4ED8] tabular-nums">
                {userXp} ball
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Bellashuv bo‘limlari"
        className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border-[1.5px] border-[#D6E4F7] rounded-2xl w-fit shadow-sm"
      >
        {(
          [
            { id: 'duel', label: '1v1 Bellashuv', icon: Swords, activeCls: 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5] text-white shadow-sm' },
            { id: 'olympiad', label: 'Yakshanba olimpiadasi', icon: Trophy, activeCls: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C] text-white shadow-sm' },
            ...(rankingContent
              ? [{ id: 'ranking' as const, label: 'Umumiy Reyting', icon: Award, activeCls: 'bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white shadow-sm' }]
              : []),
            { id: 'leagues', label: 'Ligalar', icon: Crown, activeCls: 'bg-gradient-to-r from-[#0D9488] to-[#059669] text-white shadow-sm' },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTab(tab.id)}
              className={`h-10 px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? tab.activeCls
                  : 'text-[#425470] hover:text-[#0F2140] hover:bg-[#EFF6FF]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 1v1 DUEL */}
      {activeTab === 'duel' && (
        <section className="space-y-6">
          {duelPhase === 'lobby' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 card-soft rounded-3xl overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white via-[#F5FAFF] to-[#EEF2FF]">
                <div className="h-1.5 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#0D9488]" aria-hidden="true" />
                <div className="p-7 sm:p-9 space-y-6 flex flex-col justify-between flex-1">
                  <div className="space-y-4">
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0F766E]">
                      <Zap className="w-4 h-4 text-[#0D9488]" />
                      <span>5 daqiqa · 7 ta saralangan savol · {IRT_META[irtLevel].label}</span>
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F2140] leading-tight">
                      Tengdoshingiz bilan bilimlar bellashuvida kuch sinashing
                    </h2>
                    <p className="text-sm sm:text-base text-[#425470] leading-relaxed">
                      Tizim sizning bilim darajangizga mos raqibni tanlaydi. Har bir to‘g‘ri javob
                      10 ball, g‘alaba esa qo‘shimcha 35 ball va tezlik bonusi (+15 ball gacha) keltiradi.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <button
                      type="button"
                      onClick={startDuel}
                      className="btn-primary-soft h-12 px-7 rounded-2xl text-sm font-bold inline-flex items-center gap-2.5 cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>Bellashuvni boshlash</span>
                    </button>
                    <ShareButton
                      compact
                      variant="gold"
                      label="Do‘stni chaqirish"
                      text="PM-Ustozda bilimlar bellashuviga kiramizmi? Kirib ko‘r:"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 card-soft rounded-3xl p-5 sm:p-7">
                <button
                  type="button"
                  onClick={() => setRulesOpenMobile((v) => !v)}
                  aria-expanded={rulesOpenMobile}
                  className="w-full flex items-center justify-between gap-2 text-left md:pointer-events-none cursor-pointer"
                >
                  <span className="font-display text-base sm:text-lg font-bold text-[#10203A] flex items-center gap-2">
                    <Users className="w-5 h-5 text-[#2563EB] shrink-0" />
                    <span>Bellashuv qoidalari va darajalar zinapoyasi</span>
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 transition-transform md:hidden shrink-0 ${
                      rulesOpenMobile ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <div className={`${rulesOpenMobile ? 'block' : 'hidden'} md:block space-y-5 mt-5`}>
                  <ul className="space-y-3 text-sm text-slate-600">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                      <span>Ikkala ishtirokchi ham bir xil qiyinlikdagi 7 ta savolni 5 daqiqada yechadi.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      <span>G‘olib bo‘lib 2 daqiqadan ko‘p vaqt qoldirsangiz +15 tezlik bonusi beriladi.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Flame className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                      <span>To‘plangan ball avtomatik ravishda Respublika reytingi va ligangizga qo‘shiladi.</span>
                    </li>
                  </ul>

                  <div className="pt-4 border-t border-[#E6EEF7] space-y-2">
                    <div className="text-xs font-bold text-[#10203A]">Darajalar zinapoyasi</div>
                    {RANKS.map((r) => (
                      <div key={r.title} className="flex items-center justify-between text-xs">
                        <span className={userXp >= r.minXp ? 'font-bold text-[#10203A]' : 'text-slate-500'}>
                          {r.title}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {r.maxXp ? `${r.minXp}–${r.maxXp} ball` : `${r.minXp}+ ball`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {duelPhase === 'playing' && activeQ && (
            <div className="card-soft rounded-3xl p-6 sm:p-8 space-y-6">
              {/* Live Versus Bar */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center pb-5 border-b border-[#DDE6F2]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#10203A]">
                    <span className="truncate">{userDisplayName} (Siz)</span>
                    <span className="font-mono text-sm text-[#2563EB] tabular-nums">{myScore} ball</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#EFF6FF] overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] rounded-full transition-all duration-300"
                      style={{ width: `${(myScore / DUEL_TOTAL_QUESTIONS) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <div className="font-mono text-2xl font-bold text-[#10203A] tabular-nums">
                    {formatTimer(timeLeft)}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    Savol {currentIdx + 1} / {duelQuestions.length}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#10203A]">
                    <span className="font-mono text-sm text-[#EA580C] tabular-nums">{rivalScore} ball</span>
                    <span className="truncate">
                      {rival.name} · {rival.city}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#FFF7ED] overflow-hidden">
                    <div
                      className="h-full bg-[#EA580C] rounded-full transition-all duration-300 ml-auto"
                      style={{ width: `${(rivalScore / DUEL_TOTAL_QUESTIONS) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Question */}
              <div className="space-y-4">
                <div className="text-xs font-semibold text-slate-500">
                  {SUBJECT_LABELS[activeQ.subject]} · {activeQ.topic}
                </div>
                <h2 className="font-display text-lg sm:text-2xl font-bold text-[#10203A] leading-snug">
                  {activeQ.prompt}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeQ.options.map((opt, idx) => {
                    const isPicked = selectedOpt === idx;
                    const isRight = idx === activeQ.correctIndex;
                    const letter = ['A', 'B', 'C', 'D'][idx];
                    let cls =
                      'bg-white border-[#DDE6F2] text-[#10203A] hover:border-[#2563EB] hover:bg-[#EFF6FF]/60';
                    if (selectedOpt !== null) {
                      if (isRight) {
                        cls = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                      } else if (isPicked) {
                        cls = 'bg-red-50 border-red-400 text-red-950';
                      } else {
                        cls = 'bg-slate-50 border-slate-200 text-slate-400';
                      }
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={selectedOpt !== null}
                        onClick={() => handleAnswerDuel(idx)}
                        className={`text-left p-4 rounded-2xl border transition-colors flex items-center gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        <span className="font-mono text-xs font-bold w-7 h-7 rounded-lg bg-[#F4F7FC] text-[#10203A] flex items-center justify-center shrink-0">
                          {letter}
                        </span>
                        <span className="text-sm font-medium leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedOpt !== null && (
                <div className="pt-4 border-t border-[#DDE6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-2.5 text-sm">
                    {selectedOpt === activeQ.correctIndex ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <p className="text-slate-700 leading-relaxed">
                      <strong className="text-[#10203A]">
                        {selectedOpt === activeQ.correctIndex ? "Barakalla, to‘g‘ri! " : "Qisqa izoh: "}
                      </strong>
                      {activeQ.explanation}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleNextDuelQuestion}
                    className="btn-primary-soft h-11 px-6 rounded-xl text-sm font-semibold shrink-0 cursor-pointer"
                  >
                    {currentIdx + 1 >= duelQuestions.length ? 'Natijani ko‘rish' : 'Keyingi savol →'}
                  </button>
                </div>
              )}
            </div>
          )}

          {duelPhase === 'finished' && (
            <div className="card-soft rounded-3xl p-8 sm:p-10 text-center space-y-6">
              <div className="w-16 h-16 rounded-2xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mx-auto">
                {myScore > rivalScore ? (
                  <Trophy className="w-8 h-8 text-[#D97706]" />
                ) : myScore === rivalScore ? (
                  <Shield className="w-8 h-8 text-[#2563EB]" />
                ) : (
                  <Swords className="w-8 h-8 text-slate-600" />
                )}
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-extrabold text-[#10203A]">
                  {myScore > rivalScore
                    ? 'Ajoyib g‘alaba!'
                    : myScore === rivalScore
                      ? 'Teng durang!'
                      : 'Yaxshi urinish!'}
                </h2>
                <p className="text-sm text-slate-600">
                  +{awardedXp} ball umumiy hisobingiz va ligangizga qo‘shildi.
                </p>
              </div>

              <div className="max-w-md mx-auto grid grid-cols-2 gap-4 pt-2">
                <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-5">
                  <div className="text-xs font-medium text-slate-600 truncate">{userDisplayName}</div>
                  <div className="font-mono text-4xl font-bold text-[#2563EB] tabular-nums mt-1">
                    {myScore}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] p-5">
                  <div className="text-xs font-medium text-slate-600 truncate">{rival.name}</div>
                  <div className="font-mono text-4xl font-bold text-[#EA580C] tabular-nums mt-1">
                    {rivalScore}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5">
                {myResults.map((ok, i) => (
                  <span
                    key={i}
                    className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center ${
                      ok ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={startDuel}
                  className="btn-primary-soft h-11 px-6 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Qayta bellashish</span>
                </button>
                <ShareButton
                  variant="gold"
                  label="G‘alabani ulashish"
                  text={`Men PM-Ustoz bilimlar bellashuvida ${myScore}:${rivalScore} natija ko‘rsatdim va +${awardedXp} ball yutdim!`}
                />
                <button
                  type="button"
                  onClick={() => setActiveTab('leagues')}
                  className="btn-secondary-soft h-11 px-6 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Ligadagi o‘rnimni ko‘rish
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: SUNDAY MOCK-OLYMPIAD */}
      {activeTab === 'olympiad' && (
        <section className="space-y-6">
          <div className="surface-championship rounded-3xl p-7 sm:p-9 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-8 shadow-[0_24px_48px_-20px_rgba(15,33,64,0.45)]">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
                <span className="text-[#FDE047]">
                  {olympiad.title} · {olympiad.nextScheduleLabel} (Toshkent)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    isOlympiadLive
                      ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/40'
                      : 'bg-white/10 text-sky-100 border border-white/20'
                  }`}
                >
                  {isOlympiadLive ? 'Ochiq (Live)' : 'Yopiq · jadval bo‘yicha'}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                {isOlympiadLive
                  ? 'Olimpiada hozir jonli davom etmoqda!'
                  : 'Keyingi Respublika sinov imtihonigacha qolgan vaqt:'}
              </h2>
              <p className="text-sm text-sky-100/90 leading-relaxed">
                Real imtihon kabi Imtihon javoblar varaqasi bilan sinov topshiring va viloyatingiz hamda
                Respublika kesimidagi reytingingizni darhol ko‘ring.
              </p>
            </div>

            <div className="space-y-4 shrink-0">
              <div className="grid grid-cols-4 gap-2.5 text-center">
                {[
                  { label: 'Kun', value: countdown.days },
                  { label: 'Soat', value: countdown.hours },
                  { label: 'Daq', value: countdown.minutes },
                  { label: 'Son', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="bg-white/10 border border-white/15 rounded-2xl px-3 py-3 min-w-[64px]"
                  >
                    <div className="font-mono text-2xl font-bold tabular-nums">
                      {String(unit.value).padStart(2, '0')}
                    </div>
                    <div className="text-[10px] text-slate-300 mt-0.5">{unit.label}</div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={onLaunchOmr}
                className="btn-gold-soft w-full h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trophy className="w-4 h-4" />
                <span>
                  {isOlympiadLive
                    ? 'Olimpiadaga hozir kirish'
                    : 'Mashq uchun sinov varag‘ini ochish'}
                </span>
              </button>
            </div>
          </div>

          {olympiad.topParticipants.length > 0 && (
            <div className="card-soft rounded-3xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#DDE6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#10203A] flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#D97706]" />
                    <span>{olympiad.title} — Rasmiy Top-10</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    {olympiad.lastPublishedAt
                      ? `Yangilangan: ${new Date(olympiad.lastPublishedAt).toLocaleString('uz-UZ')}`
                      : 'Oxirgi e’lon qilingan olimpiada natijalari'}
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-amber-50/60 text-xs text-amber-900 border-b border-[#DDE6F2]">
                    <tr>
                      <th className="text-left font-medium px-6 py-3 w-14">#</th>
                      <th className="text-left font-medium px-4 py-3">O‘quvchi</th>
                      <th className="text-right font-medium px-4 py-3">To‘g‘ri</th>
                      <th className="text-right font-medium px-6 py-3">Natija</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {olympiad.topParticipants.map((item, idx) => (
                      <tr key={`${item.name}_${idx}`} className="hover:bg-amber-50/30">
                        <td className="px-6 py-3 font-mono font-bold text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#10203A]">{item.name}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                          {item.correct}/{item.total}
                        </td>
                        <td className="px-6 py-3 text-right font-mono font-bold text-[#D97706] tabular-nums">
                          {item.scorePercent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card-soft rounded-3xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DDE6F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#10203A]">
                  Respublika va viloyatlar reytingi
                </h3>
                <p className="text-xs text-slate-500">Hudud bo‘yicha natijalarni solishtiring</p>
              </div>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="h-9 px-3 rounded-xl border border-[#DDE6F2] bg-[#F8FAFD] text-xs font-semibold text-[#10203A]"
              >
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-[#DDE6F2]">
                  <tr>
                    <th className="text-left font-medium px-6 py-3 w-14">#</th>
                    <th className="text-left font-medium px-4 py-3">O‘quvchi</th>
                    <th className="text-left font-medium px-4 py-3">Hudud</th>
                    <th className="text-left font-medium px-4 py-3">Liga</th>
                    <th className="text-right font-medium px-6 py-3">Ball</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {olympiadBoard.slice(0, 15).map((entry, idx) => {
                    const tier = LEAGUE_TIERS.find((l) => l.id === getLeagueFromXp(entry.xp))!;
                    const isMe = entry.displayName === userDisplayName;
                    return (
                      <tr key={entry.userId} className={isMe ? 'bg-[#EFF6FF]/60' : 'hover:bg-slate-50'}>
                        <td className="px-6 py-3 font-mono font-bold text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#10203A]">
                          {entry.displayName} {isMe ? '(Siz)' : ''}
                          <div className="text-[11px] font-normal text-slate-500">{entry.school}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{entry.district}</td>
                        <td className={`px-4 py-3 text-xs font-semibold ${tier.accent}`}>{tier.name}</td>
                        <td className="px-6 py-3 text-right font-mono font-bold text-[#10203A] tabular-nums">
                          {entry.xp}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: OVERALL RANKING */}
      {activeTab === 'ranking' && rankingContent && (
        <section>{rankingContent}</section>
      )}

      {/* TAB 4: TEAM / WEEKLY LEAGUES */}
      {activeTab === 'leagues' && (
        <section className="space-y-6">
          {/* Promotion progress */}
          <div className="card-soft rounded-3xl p-6 sm:p-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-500">Sizning joriy ligangiz</div>
                <h2 className={`font-display text-2xl font-extrabold ${currentLeagueMeta.accent}`}>
                  {currentLeagueMeta.name}
                </h2>
              </div>
              <div className="text-left sm:text-right">
                <div className="font-mono text-2xl font-bold text-[#10203A] tabular-nums">
                  {userXp} ball
                </div>
                <div className="text-xs text-slate-500">
                  {nextLeagueMeta
                    ? `${nextLeagueMeta.name} uchun yana ${Math.max(0, nextLeagueMeta.minXp - userXp)} ball kerak`
                    : 'Siz eng yuqori ligadasiz!'}
                </div>
              </div>
            </div>
            <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                style={{ width: `${leagueProgressPct}%` }}
              />
            </div>
          </div>

          {/* 4 League Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {LEAGUE_TIERS.map((league) => {
              const isSelected = selectedLeague === league.id;
              const isCurrent = userLeagueId === league.id;
              return (
                <button
                  key={league.id}
                  type="button"
                  onClick={() => setSelectedLeague(league.id)}
                  className={`text-left rounded-2xl border p-5 space-y-3 transition-all cursor-pointer ${league.surface} ${
                    isSelected ? 'ring-2 ring-[#2563EB] border-[#2563EB]' : league.border
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Award className={`w-6 h-6 ${league.accent}`} />
                    <span className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
                      {league.maxXp ? `${league.minXp}–${league.maxXp} ball` : `${league.minXp}+ ball`}
                    </span>
                  </div>
                  <div>
                    <h3 className={`font-display font-bold text-lg ${league.accent}`}>
                      {league.name}
                    </h3>
                    {isCurrent && (
                      <span className="text-[11px] font-semibold text-[#059669]">Siz shu ligadasiz</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{league.prize}</p>
                </button>
              );
            })}
          </div>

          {/* League table */}
          <div className="card-soft rounded-3xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#DDE6F2]">
              <h3 className="font-display text-lg font-bold text-[#10203A]">
                {LEAGUE_TIERS.find((l) => l.id === selectedLeague)?.name} — ishtirokchilar
              </h3>
            </div>
            {leagueStandings.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Bu ligaga hozircha hech kim yetib kelmagan — birinchi bo‘lib ko‘tariling!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-[#DDE6F2]">
                    <tr>
                      <th className="text-left font-medium px-6 py-3 w-14">#</th>
                      <th className="text-left font-medium px-4 py-3">O‘quvchi</th>
                      <th className="text-left font-medium px-4 py-3">Hudud</th>
                      <th className="text-right font-medium px-6 py-3">Ball</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {leagueStandings.map((row, idx) => (
                      <tr key={row.userId} className="hover:bg-slate-50">
                        <td className="px-6 py-3 font-mono font-bold text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#10203A]">{row.displayName}</td>
                        <td className="px-4 py-3 text-slate-600">{row.district}</td>
                        <td className="px-6 py-3 text-right font-mono font-bold text-[#2563EB] tabular-nums">
                          {row.xp}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
