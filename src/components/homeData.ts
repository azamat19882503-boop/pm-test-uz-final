import type { AppView, AttemptTimingRecord, HomeTab, Question, Subject, UserProfile } from '../types.ts';
import type { PresetFilter } from '../lib/curriculum.ts';
import type { NodeMasteryStatus } from '../lib/skillTree.ts';
import type { PremiumFeatureInfo } from '../lib/accessControl.ts';

export interface HomeViewProps {
  activeTab: HomeTab;
  onTabChange: (tab: HomeTab) => void;
  onNavigate: (view: AppView) => void;
  onStartSection: (preset?: PresetFilter) => void;
  onLaunchMode?: (mode: 'adaptive' | 'dynamic' | 'omr' | 'error_bank') => void;
  onOpenWorkspace?: (target: 'weekly' | 'full_exam' | 'handbook' | 'map' | 'exams') => void;
  onOpenLogin?: () => void;
  questions: Question[];
  userProfile: UserProfile | null;
  localXp: number;
  localStreak: number;
  localCompletedIds: string[];
  prognosticPercent?: number;
  dueErrorsCount?: number;
  irtLevelLabel?: string;
  showAdmin?: boolean;
  timings?: AttemptTimingRecord[];
  skillTree?: NodeMasteryStatus[];
  avgSeconds?: number;
  weakTopicLabel?: string;
  onRefreshSubscriptionStatus?: () => Promise<void> | void;
  refreshingSubscription?: boolean;
  isPremiumOverride?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export interface SubjectCardConfig {
  id: Subject;
  title: string;
  topics: string;
  description: string;
  image: string;
  alt: string;
  surfaceClass: string;
  accentText: string;
  topBar: string;
  borderHover: string;
}

export const SUBJECT_CARDS: SubjectCardConfig[] = [
  {
    id: 'matematika',
    title: 'Matematika',
    topics: 'Hisoblash · Kasrlar · Geometriya',
    description:
      'Sonlar ustida tezkor amallar, kasr va foizlar hamda matnli-geometrik masalalar bo‘yicha amaliy topshiriqlar.',
    image: '/assets/images/subject_math_photo.webp',
    alt: 'Quyoshli partada geometrik shakllar, daftar, chizg‘ich va sirkul',
    surfaceClass: 'bg-gradient-to-br from-[#DBEAFE] to-[#E0F2FE]',
    accentText: 'text-[#1D4ED8]',
    topBar: 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9]',
    borderHover: 'hover:border-[#60A5FA]',
  },
  {
    id: 'mantiq',
    title: 'Tanqidiy fikrlash va mantiq',
    topics: 'Ketma-ketlik · Jadvallar · Xulosa',
    description:
      'Qonuniyatlarni topish, jadvalli ma’lumotlarni tahlil qilish va asosli mantiqiy xulosa chiqarish mashqlari.',
    image: '/assets/images/subject_logic_photo.webp',
    alt: 'Yog‘och pazl, tangram, shaxmat oti va lupa bilan mantiqiy mashq',
    surfaceClass: 'bg-gradient-to-br from-[#CCFBF1] to-[#D1FAE5]',
    accentText: 'text-[#0F766E]',
    topBar: 'bg-gradient-to-r from-[#0D9488] to-[#10B981]',
    borderHover: 'hover:border-[#2DD4BF]',
  },
  {
    id: 'ingliz_tili',
    title: 'Ingliz tili',
    topics: 'O‘qish · Lug‘at · Grammatika',
    description:
      'Matnni anglash, faol so‘z boyligini boyitish va kundalik grammatika qoidalarini mustahkamlash testlari.',
    image: '/assets/images/subject_english_photo.webp',
    alt: 'Kutubxona stolida rangli kitoblar, ochiq hikoya kitobi, globus va quloqchin',
    surfaceClass: 'bg-gradient-to-br from-[#FFEDD5] to-[#FEF3C7]',
    accentText: 'text-[#C2410C]',
    topBar: 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B]',
    borderHover: 'hover:border-[#FB923C]',
  },
];

const WIDTH_STEPS: Record<number, string> = {
  0: 'w-0',
  5: 'w-[5%]',
  10: 'w-[10%]',
  15: 'w-[15%]',
  20: 'w-[20%]',
  25: 'w-1/4',
  30: 'w-[30%]',
  35: 'w-[35%]',
  40: 'w-[40%]',
  45: 'w-[45%]',
  50: 'w-1/2',
  55: 'w-[55%]',
  60: 'w-[60%]',
  65: 'w-[65%]',
  70: 'w-[70%]',
  75: 'w-3/4',
  80: 'w-[80%]',
  85: 'w-[85%]',
  90: 'w-[90%]',
  95: 'w-[95%]',
  100: 'w-full',
};

export function progressWidthClass(percent: number): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const rounded = Math.round(clamped / 5) * 5;
  return WIDTH_STEPS[rounded] ?? 'w-0';
}
