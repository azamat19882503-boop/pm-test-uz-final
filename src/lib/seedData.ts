import type { LeaderboardEntry } from '../types.ts';

export {
  loadAllStarterQuestions,
  loadQuestionsBySubject,
  getLoadedStarterQuestions,
  hasLoadedAllStarterQuestions,
  hasLoadedSubjectQuestions,
} from './questions/index.ts';

export const SAMPLE_LEADERBOARD: LeaderboardEntry[] = [
  {
    userId: 'sample_01',
    displayName: 'Muhammadali Karimov',
    district: 'Nurota tumani',
    school: '1-sonli IDUM',
    grade: '4-sinf',
    xp: 3740,
    streak: 14,
    goldenOwlEarned: true,
  },
  {
    userId: 'sample_02',
    displayName: 'Madina Toshmatova',
    district: 'Chilonzor tumani',
    school: '164-maktab',
    grade: '4-sinf',
    xp: 3420,
    streak: 11,
    goldenOwlEarned: true,
  },
  {
    userId: 'sample_03',
    displayName: 'Azizbek Rustamov',
    district: 'Samarqand shahri',
    school: '14-maktab',
    grade: '4-sinf',
    xp: 2890,
    streak: 9,
    goldenOwlEarned: true,
  },
  {
    userId: 'sample_04',
    displayName: 'Zilola Norqulova',
    district: 'Nurota tumani',
    school: '4-maktab',
    grade: '3-sinf',
    xp: 2350,
    streak: 7,
    goldenOwlEarned: true,
  },
  {
    userId: 'sample_05',
    displayName: 'Bekzod Alimov',
    district: 'Navoiy shahri',
    school: '11-IDUM',
    grade: '4-sinf',
    xp: 1980,
    streak: 6,
    goldenOwlEarned: false,
  },
  {
    userId: 'sample_06',
    displayName: 'Sevinch Xasanova',
    district: 'Buxoro shahri',
    school: '35-maktab',
    grade: '3-sinf',
    xp: 1460,
    streak: 5,
    goldenOwlEarned: false,
  },
  {
    userId: 'sample_07',
    displayName: 'Javohir Rahimov',
    district: 'Yunusobod tumani',
    school: '246-maktab',
    grade: '4-sinf',
    xp: 1120,
    streak: 4,
    goldenOwlEarned: false,
  },
  {
    userId: 'sample_08',
    displayName: 'Dilnoza Ergasheva',
    district: "Farg'ona shahri",
    school: '2-maktab',
    grade: '3-sinf',
    xp: 460,
    streak: 3,
    goldenOwlEarned: false,
  },
];

export const WEEKLY_ACTIVITY_DATA = [
  { kun: 'Du', sessiyalar: 42, aniqlik: 68 },
  { kun: 'Se', sessiyalar: 51, aniqlik: 71 },
  { kun: 'Cho', sessiyalar: 49, aniqlik: 74 },
  { kun: 'Pa', sessiyalar: 63, aniqlik: 76 },
  { kun: 'Ju', sessiyalar: 58, aniqlik: 79 },
  { kun: 'Sh', sessiyalar: 74, aniqlik: 82 },
  { kun: 'Ya', sessiyalar: 86, aniqlik: 85 },
];

export const MARKETING_TELEGRAM_POST = `Farzandingiz Prezident maktabiga kirishini xohlaysizmi?

Repetitorlarga oyiga millionlab pul sarflashga hamma ham imkon topa olmaydi. Endi farzandingiz uydan chiqmasdan, o‘yin o‘ynagandek qiziqib imtihonga tayyorlanishi mumkin!

PM-Ustoz — 3–4-sinf o‘quvchilari uchun maxsus yaratilgan aqlli tayyorlov platformasi:
- 9 oylik tizimli dastur: Oddiydan murakkabga qarab tuzilgan 1157 ta saralangan Cambridge savollari (3 bosqich, 36 hafta: Matematika, Tanqidiy fikrlash va Ingliz tili).
- 24/7 Shaxsiy Repetitor: Bola testda xato qilsa, shunchaki "noto‘g‘ri" demaydi — 4-sinf bolasi tushunadigan sodda tilda, hayotiy misollar bilan yechimni tushuntirib beradi!
- Ota-onalar nazorati: Har yakshanba kuni farzandingiz nechta test ishlagani va qaysi mavzuda qiynalayotgani haqida Telegramingizga tayyor hisobot keladi.
- Respublika reytingi: Farzandingiz o‘z tengdoshlari bilan bellashib, ball yig‘adi.

Hoziroq bepul sinab ko‘ring! Dastlabki 2 haftadagi 42 ta mantiqiy savol va batafsil tushuntirishlar mutlaqo bepul.

Boshlash uchun platformaga kiring: PM-Ustoz`;

export const LAUNCH_ROADMAP = [
  {
    week: '1-hafta',
    title: 'Texnik yakun',
    summary: "Bazaga 1157 ta saralangan savolni yuklash (540 asosiy + 617 qo‘shimcha), shaxsiy repetitor bo‘limini ishga tushirish va 5–10 ta o‘quvchida beta-test o‘tkazish.",
    metric: '1157 savol · 10 beta-o‘quvchi',
  },
  {
    week: '2-hafta',
    title: 'Ilk foydalanuvchilar',
    summary: "Hudud va maktablarning ota-onalar guruhlariga bepul kirish havolasini tarqatish va dastlabki faol hamjamiyatni yig‘ish.",
    metric: '100 ta faol o‘quvchi',
  },
  {
    week: '3-hafta',
    title: 'Tahlil va yaxshilash',
    summary: "O‘quvchilar eng ko‘p xato qilayotgan savollarni ustoz panelida ko‘rib, yechim tushuntirishlarini yanada boyitish.",
    metric: 'Xato tahlili · Dasturni boyitish',
  },
  {
    week: '4-hafta',
    title: 'PRO tarifni ochish',
    summary: "Ilk bepul yakshanba sinov imtihonini o‘tkazish va yuqori natija ko‘rsatganlarga chegirma bilan PRO obunani taklif qilish.",
    metric: 'Haftalik sinov imtihoni · 49–79 ming so‘m/oy',
  },
];
