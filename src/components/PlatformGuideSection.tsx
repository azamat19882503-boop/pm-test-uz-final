import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calculator,
  ChevronDown,
  Compass,
  FileCheck2,
  Flame,
  GraduationCap,
  HeartHandshake,
  Keyboard,
  Lightbulb,
  Play,
  RefreshCcw,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type { AppView } from '../types.ts';
import { ExamCountdownBanner } from './ExamCountdownBanner.tsx';

interface PlatformGuideSectionProps {
  onNavigate: (view: AppView) => void;
  onLaunchMode?: (mode: 'adaptive' | 'dynamic' | 'omr' | 'error_bank') => void;
  onOpenWorkspace?: (target: 'weekly' | 'full_exam' | 'handbook' | 'map' | 'exams') => void;
  isSignedIn: boolean;
  alwaysOpen?: boolean;
}

interface GuideStep {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  icon: typeof Compass;
  topBar: string;
  iconBg: string;
  textAccent: string;
  onAction: () => void;
}

interface SectionCard {
  title: string;
  description: string;
  actionLabel: string;
  icon: typeof Compass;
  topBar: string;
  iconBg: string;
  tint: string;
  hoverBorder: string;
  textAccent: string;
  onAction: () => void;
}

const DAILY_RULE_STEPS = [
  {
    number: '01',
    duration: '2 daqiqa',
    title: 'Kirish mashqi',
    description:
      'Oldin xato qilingan savolning o‘xshash, oson varianti beriladi. Bola mashqni qo‘rqmasdan boshlaydi.',
    icon: Play,
    iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.65)]',
    topBar: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
    stepText: 'text-[#1D4ED8]',
  },
  {
    number: '02',
    duration: '10 daqiqa',
    title: 'Asosiy 5 ta savol',
    description:
      'Charchatmaydigan, qiziqarli va Prezident maktabi imtihoni darajasidagi 5 ta saralangan topshiriq yechiladi.',
    icon: Compass,
    iconBg: 'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.65)]',
    topBar: 'bg-gradient-to-r from-[#0D9488] to-[#10B981]',
    stepText: 'text-[#0F766E]',
  },
  {
    number: '03',
    duration: '3 daqiqa',
    title: 'Oson tushuntirish',
    description:
      'Har bir xato 9–11 yoshli bola tushunadigan sodda o‘zbek tilida, hayotiy misollar bilan tushuntiriladi.',
    icon: Lightbulb,
    iconBg: 'bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.65)]',
    topBar: 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B]',
    stepText: 'text-[#C2410C]',
  },
];

const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'Ro‘yxatdan o‘tmasdan ham mashq qilsa bo‘ladimi?',
    a: 'Ha, bepul savollarni va asosiy mashqlarni darhol bajarish mumkin. Telegram bot orqali kirsangiz, barcha ballar, ketma-ket kunlar va ishlangan haftalar barcha qurilmalarda saqlanib qoladi.',
  },
  {
    q: 'Kompyuter va telefonda qanday foydalaniladi?',
    a: 'Kompyuterda tezkor tugmalar ishlaydi: 1–4 yoki A–D — javob tanlash, H — yordam olish, Enter yoki → — keyingi savolga o‘tish. Telefonda esa «Ilovani o‘rnatish» tugmasi bilan bosh ekranga qo‘shib olish qulay.',
  },
  {
    q: 'Xato qilgan savollarim nima bo‘ladi?',
    a: 'Har bir xato javob avtomatik ravishda «Bugungi xatolar» savatchasiga tushadi va 3, 7 hamda 14 kundan keyin qayta chiqadi. Shu tarzda qiyin mavzular unutilmay, mustahkam esda qoladi.',
  },
  {
    q: '«Bepul» va «To‘liq obuna» orasida qanday farq bor?',
    a: 'Bepul qismda tanishish uchun savollar va asosiy funksiyalar ochiq. To‘liq obuna faqat Telegram bot orqali rasmiylashtiriladi va 9 oylik barcha mavzular, oylik sinov testlari hamda batafsil tahlillarga to‘liq kirish beradi. Tafsilotlar «Ota-ona sahifasi» bo‘limida ko‘rsatilgan.',
  },
  {
    q: 'Do‘stlarimni platformaga qanday taklif qilaman?',
    a: 'O‘quvchi sahifasi, reyting, bellashuv yoki mashg‘ulot yakunidagi «Do‘stlarga ulashish» tugmasini bosing — havola bir bosishda nusxalanadi yoki Telegram va boshqa ilovalar orqali yuboriladi.',
  },
];

export function PlatformGuideSection({
  onNavigate,
  onLaunchMode,
  onOpenWorkspace,
  isSignedIn,
  alwaysOpen = false,
}: PlatformGuideSectionProps) {
  const [guideOpen, setGuideOpen] = useState(alwaysOpen);
  const isExpanded = alwaysOpen || guideOpen;
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const launchMode = (mode: 'adaptive' | 'dynamic' | 'omr' | 'error_bank') => {
    if (onLaunchMode) onLaunchMode(mode);
    else onNavigate('session');
  };

  const studentSteps: GuideStep[] = [
    {
      number: '01',
      title: isSignedIn ? 'Bilim darajangizni boshlang' : 'Kiring va tayyorlanishni boshlang',
      description: isSignedIn
        ? 'Akkauntingiz tayyor! Barcha ballar va medallaringiz avtomatik saqlanib boradi.'
        : 'Bepul sinovdan darhol boshlang yoki Telegram bot orqali kirib, natijangizni saqlab boring.',
      actionLabel: 'Mashqni boshlash',
      icon: UserCheck,
      topBar: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
      iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.6)]',
      textAccent: 'text-[#1D4ED8]',
      onAction: () => launchMode('adaptive'),
    },
    {
      number: '02',
      title: 'Yoqqan faningizni tanlang',
      description:
        'Matematika, Tanqidiy fikrlash yoki Ingliz tilidan 5 ta saralangan savol yeching. Qiyinlik darajasi sizga moslashadi.',
      actionLabel: 'Mavzularni ko‘rish',
      icon: Compass,
      topBar: 'bg-gradient-to-r from-[#0D9488] to-[#34D399]',
      iconBg: 'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.6)]',
      textAccent: 'text-[#0F766E]',
      onAction: () => onNavigate('skilltree'),
    },
    {
      number: '03',
      title: 'Xatoni o‘yinga aylantiring',
      description:
        'Xato savollar 3, 7 va 14 kunlik savatchada qayta chiqadi. Qo‘shimcha tez hisob va qog‘oz buklash mashqlarini bajaring.',
      actionLabel: 'Xatolarni ishlash',
      icon: RefreshCcw,
      topBar: 'bg-gradient-to-r from-[#EA580C] to-[#F59E0B]',
      iconBg: 'bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.6)]',
      textAccent: 'text-[#C2410C]',
      onAction: () => launchMode('error_bank'),
    },
    {
      number: '04',
      title: 'Medal yig‘ing va bellashing',
      description:
        '7 ketma-ket kun kirib «Faxriy yulduz» medalini oling, do‘stlar bilan 1v1 o‘ynang va reytingda ko‘tariling.',
      actionLabel: 'Bellashuvga o‘tish',
      icon: Trophy,
      topBar: 'bg-gradient-to-r from-[#F59E0B] to-[#D97706]',
      iconBg: 'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white shadow-[0_8px_18px_-8px_rgba(217,119,6,0.6)]',
      textAccent: 'text-[#B45309]',
      onAction: () => onNavigate('arena'),
    },
  ];

  const parentSteps: GuideStep[] = [
    {
      number: '01',
      title: 'Telegram bot orqali ulaning',
      description:
        'Farzandingiz Telegram bot orqali obuna bo‘lib kirgach, barcha ballar, ketma-ket kunlar va haftalik hisobotlar saqlanib boradi.',
      actionLabel: 'Ota-ona kabineti',
      icon: HeartHandshake,
      topBar: 'bg-gradient-to-r from-[#059669] to-[#0D9488]',
      iconBg: 'bg-gradient-to-br from-[#10B981] to-[#0D9488] text-white shadow-[0_8px_18px_-8px_rgba(13,148,136,0.6)]',
      textAccent: 'text-[#0F766E]',
      onAction: () => onNavigate('parent'),
    },
    {
      number: '02',
      title: 'Kuniga 15 daqiqa yetarli',
      description:
        'Bola zerikmasligi uchun har kuni 5 talik bitta qisqa mashq kifoya. Eng muhimi — har kungi kichik rag‘bat va muntazamlik.',
      actionLabel: 'Mashqni boshlash',
      icon: Flame,
      topBar: 'bg-gradient-to-r from-[#2563EB] to-[#0EA5E9]',
      iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white shadow-[0_8px_18px_-8px_rgba(37,99,235,0.6)]',
      textAccent: 'text-[#1D4ED8]',
      onAction: () => launchMode('adaptive'),
    },
    {
      number: '03',
      title: 'Xatolar va tezlikni tahlil qiling',
      description:
        '«Ota-ona sahifasi»dagi «Natija va vaqt tahlili»da qaysi fan va mavzuda ko‘proq yordam kerakligini hamda imtihon vaqtini ko‘rasiz.',
      actionLabel: 'Natijalarni ochish',
      icon: BarChart3,
      topBar: 'bg-gradient-to-r from-[#4F46E5] to-[#2563EB]',
      iconBg: 'bg-gradient-to-br from-[#6366F1] to-[#4F46E5] text-white shadow-[0_8px_18px_-8px_rgba(79,70,229,0.55)]',
      textAccent: 'text-[#4338CA]',
      onAction: () => onNavigate('analytics'),
    },
    {
      number: '04',
      title: 'Haqiqiy imtihonga tayyorlang',
      description:
        'Imtihon javoblar varaqasi orqali doirachalarni xatosiz bo‘yashni mashq qildiring va PDF testlarni uyda chop eting.',
      actionLabel: 'Javoblar varaqasi',
      icon: FileCheck2,
      topBar: 'bg-gradient-to-r from-[#D97706] to-[#EA580C]',
      iconBg: 'bg-gradient-to-br from-[#FBBF24] to-[#EA580C] text-white shadow-[0_8px_18px_-8px_rgba(234,88,12,0.55)]',
      textAccent: 'text-[#C2410C]',
      onAction: () => launchMode('omr'),
    },
  ];

  const renderStepGrid = (steps: GuideStep[], prefix: string) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {steps.map((step) => {
        const Icon = step.icon;
        return (
          <div
            key={`${prefix}-${step.number}`}
            className="rounded-2xl border border-[#DCE7F7] bg-white overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className={`h-1 w-full ${step.topBar}`} aria-hidden="true" />
            <div className="p-5 flex flex-col justify-between flex-1 gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${step.iconBg}`}>
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <span className={`font-mono tabular-nums text-xs font-bold ${step.textAccent}`}>
                    {step.number}-qadam
                  </span>
                </div>
                <h4 className="font-display text-base font-bold text-[#0F2140] leading-snug">
                  {step.title}
                </h4>
                <p className="text-xs text-[#425470] leading-relaxed">
                  {step.description}
                </p>
              </div>
              <button
                type="button"
                onClick={step.onAction}
                className={`inline-flex items-center gap-1 text-xs font-bold cursor-pointer self-start hover:gap-1.5 transition-all ${step.textAccent}`}
              >
                <span>{step.actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  const sectionsMap: SectionCard[] = [
    {
      title: 'Kunlik 15-daqiqalik mashq',
      description:
        'Savollar bola darajasiga qarab avtomatik moslashadi. Qoralama doskasi, yordam va sodda tushuntirish mavjud.',
      actionLabel: 'Boshlash',
      icon: Sparkles,
      topBar: 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8]',
      iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#2563EB] text-white',
      tint: 'from-white to-[#EFF6FF]',
      hoverBorder: 'hover:border-[#60A5FA]',
      textAccent: 'text-[#1D4ED8]',
      onAction: () => launchMode('adaptive'),
    },
    {
      title: 'Bilimlar xaritasi',
      description:
        'Barcha 3 fan mavzulari, o‘zlashtirish foizlari va mavzu bo‘yicha alohida mashq to‘plamlari.',
      actionLabel: 'Mavzularni ochish',
      icon: BookOpen,
      topBar: 'bg-gradient-to-r from-[#0D9488] to-[#10B981]',
      iconBg: 'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white',
      tint: 'from-white to-[#F0FDFA]',
      hoverBorder: 'hover:border-[#2DD4BF]',
      textAccent: 'text-[#0F766E]',
      onAction: () => onNavigate('skilltree'),
    },
    {
      title: 'Imtihon javoblar varaqasi',
      description:
        '40 savollik haqiqiy Prezident maktabi imtihoni kabi javob doirachalarini to‘g‘ri bo‘yash mashqi.',
      actionLabel: 'Mashq qilish',
      icon: FileCheck2,
      topBar: 'bg-gradient-to-r from-[#F59E0B] to-[#EA580C]',
      iconBg: 'bg-gradient-to-br from-[#FBBF24] to-[#EA580C] text-white',
      tint: 'from-white to-[#FFFBEB]',
      hoverBorder: 'hover:border-[#FCD34D]',
      textAccent: 'text-[#B45309]',
      onAction: () => launchMode('omr'),
    },
    {
      title: 'Bugungi xatolar savatchasi',
      description:
        'Xato qilingan topshiriqlar 3, 7 va 14 kunlik tartibda qaytariladi — bir xil xato qayta takrorlanmaydi.',
      actionLabel: 'Qayta ishlash',
      icon: RefreshCcw,
      topBar: 'bg-gradient-to-r from-[#EA580C] to-[#E11D48]',
      iconBg: 'bg-gradient-to-br from-[#FB923C] to-[#E11D48] text-white',
      tint: 'from-white to-[#FFF7ED]',
      hoverBorder: 'hover:border-[#FDBA74]',
      textAccent: 'text-[#C2410C]',
      onAction: () => launchMode('error_bank'),
    },
    {
      title: 'Bilimlar bellashuvi va ligalar',
      description:
        '1v1 bilimlar bellashuvi, yakshanba sinov olimpiadasi va butun Respublika bo‘yicha natijalar jadvali.',
      actionLabel: 'Bellashish',
      icon: Swords,
      topBar: 'bg-gradient-to-r from-[#4F46E5] to-[#2563EB]',
      iconBg: 'bg-gradient-to-br from-[#6366F1] to-[#2563EB] text-white',
      tint: 'from-white to-[#EEF2FF]',
      hoverBorder: 'hover:border-[#A5B4FC]',
      textAccent: 'text-[#4338CA]',
      onAction: () => onNavigate('arena'),
    },
    {
      title: 'Tezkor matematika va mantiq',
      description:
        'Tez hisoblash, kublar, qog‘oz buklash mashqlari hamda uyda chop etiladigan PDF varaqalar.',
      actionLabel: 'Mashqlarga o‘tish',
      icon: Calculator,
      topBar: 'bg-gradient-to-r from-[#059669] to-[#0284C7]',
      iconBg: 'bg-gradient-to-br from-[#10B981] to-[#0284C7] text-white',
      tint: 'from-white to-[#ECFDF5]',
      hoverBorder: 'hover:border-[#6EE7B7]',
      textAccent: 'text-[#047857]',
      onAction: () => onNavigate('trainers'),
    },
    {
      title: 'Ota-ona kabineti va PDF',
      description:
        'Chop etiladigan PDF testlar, haftalik Telegram hisoboti, tariflar va oilaviy tayyorgarlik nazorati.',
      actionLabel: 'Kabinetni ochish',
      icon: HeartHandshake,
      topBar: 'bg-gradient-to-r from-[#0D9488] to-[#059669]',
      iconBg: 'bg-gradient-to-br from-[#14B8A6] to-[#059669] text-white',
      tint: 'from-white to-[#F0FDFA]',
      hoverBorder: 'hover:border-[#2DD4BF]',
      textAccent: 'text-[#0F766E]',
      onAction: () => onNavigate('parent'),
    },
    {
      title: 'Natija va vaqt tahlili',
      description:
        'Kuchli va zaif mavzular xaritasi, kutilayotgan imtihon balli va savol yechish tezligi statistikasi.',
      actionLabel: 'Tahlilni ko‘rish',
      icon: BarChart3,
      topBar: 'bg-gradient-to-r from-[#2563EB] to-[#4F46E5]',
      iconBg: 'bg-gradient-to-br from-[#3B82F6] to-[#4F46E5] text-white',
      tint: 'from-white to-[#EFF6FF]',
      hoverBorder: 'hover:border-[#93C5FD]',
      textAccent: 'text-[#1D4ED8]',
      onAction: () => onNavigate('analytics'),
    },
    {
      title: 'Tezkor elektron qo‘llanma',
      description:
        '34 ta oltin formula, asosiy mantiqiy qoidalar va eslab qolish uchun interaktiv fleshkartalar.',
      actionLabel: 'Qo‘llanmani ochish',
      icon: GraduationCap,
      topBar: 'bg-gradient-to-r from-[#0F2140] to-[#1E3A8A]',
      iconBg: 'bg-gradient-to-br from-[#0F2140] to-[#1E3A8A] text-white',
      tint: 'from-white to-[#F8FAFC]',
      hoverBorder: 'hover:border-[#94A3B8]',
      textAccent: 'text-[#0F2140]',
      onAction: () =>
        onOpenWorkspace ? onOpenWorkspace('handbook') : onNavigate('skilltree'),
    },
  ];

  return (
    <section
      id="platform-guide"
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24"
    >
      <div className="card-soft rounded-3xl overflow-hidden">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-[linear-gradient(90deg,#2563EB_0%,#0D9488_36%,#F59E0B_70%,#EA580C_100%)]"
        />
        {alwaysOpen ? (
          <div className="w-full px-5 sm:px-7 py-5 flex items-center gap-3.5 text-left">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#D97706] to-[#EA580C] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(234,88,12,0.55)]">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F2140] leading-snug">
                Platformadan qanday foydalaniladi?
              </h1>
              <p className="text-xs sm:text-sm text-[#425470] mt-0.5">
                15-daqiqalik oltin qoida, qadamlar, bo‘limlar xaritasi va ko‘p beriladigan savollar
              </p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => setGuideOpen((prev) => !prev)}
            className="w-full px-5 sm:px-7 py-5 flex items-center justify-between gap-4 text-left hover:bg-[#F5F9FF]/70 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#0D9488] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(37,99,235,0.55)]">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0F2140] leading-snug">
                  Platformadan qanday foydalaniladi? (Yo‘riqnoma)
                </h2>
                <p className="text-xs sm:text-sm text-[#425470] mt-0.5">
                  15-daqiqalik oltin qoida, qadamlar, bo‘limlar xaritasi va ko‘p beriladigan savollar
                </p>
              </div>
            </div>
            <span
              className={`w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0 transition-transform duration-200 ${
                isExpanded ? 'rotate-180 bg-[#2563EB] text-white' : ''
              }`}
            >
              <ChevronDown className="w-5 h-5" />
            </span>
          </button>
        )}

        {isExpanded && (
          <div className="px-5 sm:px-7 pb-7 pt-4 border-t border-[#E6EEF7] space-y-8">
            <ExamCountdownBanner compact />

            {/* Part 1: 3 qadamli qo‘llanma & 15-Daqiqalik Oltin Qoida */}
            <div className="space-y-4 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#0D9488] mb-0.5">
                    3 qadamli qo‘llanma · Har kunlik tayyorgarlik usuli
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0F2140]">
                    «15-Daqiqalik Oltin Qoida» qanday ishlaydi?
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-[#425470] max-w-md">
                  Qisqa va muntazam mashqlar yordamida bola zerikmaydi va bilimini mustahkamlab boradi.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {DAILY_RULE_STEPS.map((step) => {
                  const StepIcon = step.icon;
                  return (
                    <div
                      key={step.number}
                      className="rounded-2xl border border-[#DCE7F7] bg-[#F8FBFF] overflow-hidden flex flex-col"
                    >
                      <div className={`h-1 w-full ${step.topBar}`} aria-hidden="true" />
                      <div className="p-5 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${step.iconBg}`}>
                            <StepIcon className="w-4.5 h-4.5" />
                          </div>
                          <span className={`font-mono tabular-nums text-xs font-bold ${step.stepText}`}>
                            {step.number}-qadam · {step.duration}
                          </span>
                        </div>
                        <h4 className="font-display text-base font-bold text-[#0F2140]">
                          {step.title}
                        </h4>
                        <p className="text-xs sm:text-sm leading-relaxed text-[#425470]">
                          {step.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Part 2: Separate Student & Parent Step-by-Step Guides */}
            <div className="space-y-6 pt-4 border-t border-[#E6EEF7]">
              <div>
                <h3 className="font-display text-xl font-bold text-[#0F2140]">
                  Qadam-baqadam boshlash
                </h3>
                <p className="text-xs sm:text-sm text-[#425470] mt-0.5">
                  O‘quvchilar va ota-onalar uchun alohida 4 qadamlik yo‘riqnoma.
                </p>
              </div>

              {/* O‘quvchilar uchun */}
              <div className="rounded-2xl border border-[#DCE7F7] bg-[#EFF6FF]/70 p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(37,99,235,0.55)]">
                    <UserCheck className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="font-display text-base sm:text-lg font-bold text-[#0F2140] leading-snug">
                      O‘quvchilar uchun
                    </h4>
                    <p className="text-xs text-[#425470]">
                      Mustaqil tayyorlanish, xatolarni mustahkamlash va bellashuvlar
                    </p>
                  </div>
                </div>
                {renderStepGrid(studentSteps, 'student')}
              </div>

              {/* Ota-onalar uchun */}
              <div className="rounded-2xl border border-[#DCE7F7] bg-[#F0FDFA] p-4 sm:p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0D9488] to-[#059669] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(13,148,136,0.55)]">
                    <HeartHandshake className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="font-display text-base sm:text-lg font-bold text-[#0F2140] leading-snug">
                      Ota-onalar uchun
                    </h4>
                    <p className="text-xs text-[#425470]">
                      Kunlik nazorat, natijalar tahlili va imtihonga tayyorlash
                    </p>
                  </div>
                </div>
                {renderStepGrid(parentSteps, 'parent')}
              </div>
            </div>

            {/* Part 3: Section Map */}
            <div className="space-y-4 pt-4 border-t border-[#E6EEF7]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-bold text-[#0F2140]">
                    Platforma bo‘limlari xaritasi
                  </h3>
                  <p className="text-xs sm:text-sm text-[#425470] mt-0.5">
                    Qaysi bo‘lim nima uchun kerakligini ko‘ring va bir bosishda kiring.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('ranking')}
                  className="text-xs font-bold text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer self-start sm:self-auto"
                >
                  <Trophy className="w-4 h-4" />
                  <span>Respublika reytingi →</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sectionsMap.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={item.onAction}
                      className={`group rounded-2xl border border-[#DCE7F7] bg-gradient-to-br overflow-hidden text-left transition-all hover:shadow-md cursor-pointer flex flex-col justify-between ${item.tint} ${item.hoverBorder}`}
                    >
                      <div className={`h-1 w-full ${item.topBar}`} aria-hidden="true" />
                      <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                        <div className="flex items-start gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${item.iconBg}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-display text-sm font-bold text-[#0F2140] leading-snug">
                              {item.title}
                            </h4>
                            <p className="text-xs text-[#425470] mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1 text-xs font-bold pl-12 ${item.textAccent}`}>
                          <span>{item.actionLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Part 4: Shortcuts & FAQ */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-[#E6EEF7] items-start">
              <div className="lg:col-span-5 rounded-2xl border border-[#DCE7F7] bg-gradient-to-br from-[#EFF6FF] via-white to-[#F0FDFA] p-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#4F46E5] text-white flex items-center justify-center shrink-0">
                    <Keyboard className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="font-display text-base font-bold text-[#0F2140]">
                      Tezkor tugmalar
                    </h4>
                    <p className="text-xs text-[#425470]">
                      Kompyuterda mashq qilishni tezlashtiradi
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-[#DCE7F7]">
                  {[
                    { keys: '1–4 / A–D', label: 'Javob variantini tanlash' },
                    { keys: 'H', label: 'Yordam va izoh olish' },
                    { keys: 'Enter / →', label: 'Keyingi savolga o‘tish' },
                  ].map((shortcut) => (
                    <div
                      key={shortcut.keys}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                    >
                      <span className="text-[#425470] font-medium">{shortcut.label}</span>
                      <kbd className="font-mono text-xs font-bold text-[#1E3A8A] bg-white border border-[#BFDBFE] px-2 py-0.5 rounded-lg whitespace-nowrap shrink-0">
                        {shortcut.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-[#DCE7F7] bg-white p-5 space-y-2">
                <h4 className="font-display text-base font-bold text-[#0F2140]">
                  Ko‘p beriladigan savollar
                </h4>
                <div className="divide-y divide-[#E6EEF7]">
                  {FAQ_ITEMS.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.q} className="py-0.5">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          className="w-full py-2.5 text-left flex items-center justify-between gap-4 cursor-pointer group"
                        >
                          <span
                            className={`text-sm font-bold transition-colors ${
                              isOpen ? 'text-[#1D4ED8]' : 'text-[#0F2140] group-hover:text-[#1D4ED8]'
                            }`}
                          >
                            {item.q}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-[#425470] shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#2563EB]' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="pb-3 text-xs sm:text-sm text-[#425470] leading-relaxed pr-5">
                            {item.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
