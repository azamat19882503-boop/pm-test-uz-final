import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crown,
  Languages,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Ruler,
  Search,
  Shuffle,
  X,
  Zap,
} from 'lucide-react';
import { ThemeToggle } from './ThemeToggle.tsx';
import { ZoomControl } from './ZoomControl.tsx';
import {
  FREE_HANDBOOK_INTRO_COUNT,
  PREMIUM_FEATURES,
  type PremiumFeatureInfo,
} from '../lib/accessControl.ts';

type HandbookTab = 'math' | 'logic' | 'grammar' | 'flashcards';

interface HandbookEntry {
  id: string;
  order: number;
  tab: 'math' | 'logic' | 'grammar';
  title: string;
  category: string;
  description: string;
  formula: string;
  note?: string;
  exampleProblem: string;
  exampleSolution: string;
  exampleAnswer: string;
  keywords: string[];
}

const MASTERED_STORAGE_KEY = 'pm_handbook_mastered_v1';

const HANDBOOK_ENTRIES: HandbookEntry[] = [
  // ===================== C-MATEMATIKA (14) =====================
  {
    id: 'math_1',
    order: 1,
    tab: 'math',
    title: '1. Poyezd va Tunnel / Ko‘prik Harakati',
    category: 'Harakat',
    description: 'Poyezd ko‘prik yoki tunneldan to‘liq o‘tib ketishi uchun o‘z uzunligini ham bosib o‘tishi shart.',
    formula: "S_umumiy = L_poyezd + L_ko'prik  |  t = S_umumiy / V",
    note: 'Eslatma: 1 m/s = 3.6 km/soat (km/soat ni 3.6 ga bo‘lsak m/s chiqadi).',
    exampleProblem: 'Uzunligi 200 m bo‘lgan poyezd 72 km/soat tezlik bilan 400 m uzunlikdagi ko‘prikdan necha soniyada o‘tadi?',
    exampleSolution: '72 : 3.6 = 20 m/s. Umumiy yo‘l: 200 + 400 = 600 m. Vaqt: 600 : 20 = 30 s.',
    exampleAnswer: '30 soniya',
    keywords: ['poyezd', 'tunnel', 'koprik', 'tezlik', 'vaqt', 'harakat'],
  },
  {
    id: 'math_2',
    order: 2,
    tab: 'math',
    title: '2. Teng Masofalar Uchun O‘rtacha Tezlik',
    category: 'Harakat',
    description: 'Masofaning teng yarmi V1 tezlikda, ikkinchi yarmi V2 tezlikda bosilsa, oddiy o‘rta arifmetik olinmaydi!',
    formula: "V_o'rtacha = (2 × V1 × V2) / (V1 + V2)",
    note: 'Eslatma: Agar yo‘l bo‘laklari teng bo‘lmasa, V_o‘rtacha = Umumiy yo‘l / Umumiy vaqt ishlatiladi.',
    exampleProblem: 'Avtomobil A dan B ga 60 km/soat, orqaga esa 40 km/soat tezlikda qaytdi. O‘rtacha tezlikni toping.',
    exampleSolution: '(2 × 60 × 40) : (60 + 40) = 4800 : 100 = 48 km/soat.',
    exampleAnswer: '48 km/soat',
    keywords: ['ortacha', 'tezlik', 'harakat', 'masofa'],
  },
  {
    id: 'math_3',
    order: 3,
    tab: 'math',
    title: '3. Daryo Oqimi Bo‘ylab va Qarshi Harakat',
    category: 'Harakat',
    description: 'Kater oqim bo‘ylab tezlashadi, oqimga qarshi esa oqim tezligi qadar sekinlashadi.',
    formula:
      "V_bo'ylab = V_kater + V_oqim  |  V_qarshi = V_kater - V_oqim\nV_oqim = (V_bo'ylab - V_qarshi) / 2",
    note: 'Katerning turg‘un suvdagi tezligi: V_kater = (V_bo‘ylab + V_qarshi) / 2.',
    exampleProblem: 'Kater oqim bo‘ylab 28 km/soat, qarshi esa 20 km/soat tezlikda yuradi. Oqim tezligini toping.',
    exampleSolution: 'V_oqim = (28 - 20) : 2 = 4 km/soat.',
    exampleAnswer: '4 km/soat',
    keywords: ['daryo', 'oqim', 'kater', 'qayiq', 'harakat'],
  },
  {
    id: 'math_4',
    order: 4,
    tab: 'math',
    title: '4. Birgalikda Ishlash (Ish Tezligi)',
    category: 'Ish',
    description: 'Ikki kishi yoki quvur bitta ishni birgalikda bajarsa, ularning 1 soatlik (yoki 1 kunlik) ishlari qo‘shiladi.',
    formula: '1 / t_umumiy = 1 / t1 + 1 / t2   ⇒   t_umumiy = (t1 × t2) / (t1 + t2)',
    note: 'Eslatma: Jami ishni t1 va t2 ning EKUK i deb olish eng oson usuldir!',
    exampleProblem: 'Birinchi truba hovuzni 6 soatda, ikkinchisi 3 soatda to‘ldiradi. Ikkalasi birga necha soatda to‘ldiradi?',
    exampleSolution: '(6 × 3) : (6 + 3) = 18 : 9 = 2 soat.',
    exampleAnswer: '2 soat',
    keywords: ['ish', 'truba', 'hovuz', 'birgalikda', 'unumdorlik'],
  },
  {
    id: 'math_5',
    order: 5,
    tab: 'math',
    title: '5. Aralashma va Konsentratsiya',
    category: 'Foiz',
    description: 'Eritmadagi sof modda (tuz, shakar) miqdori suv qo‘shilganda o‘zgarmaydi!',
    formula: 'Modda = Massa × (Foiz / 100)  |  Yangi_foiz = (Jami_modda / Jami_massa) × 100%',
    exampleProblem: '200 g 15% li tuzli suvga 100 g toza suv qo‘shildi. Yangi eritma necha foizli bo‘ladi?',
    exampleSolution: 'Tuz = 200 × 0.15 = 30 g. Yangi massa = 200 + 100 = 300 g. Foiz = (30 : 300) × 100% = 10%.',
    exampleAnswer: '10%',
    keywords: ['aralashma', 'tuz', 'shakar', 'foiz', 'konsentratsiya', 'eritma'],
  },
  {
    id: 'math_6',
    order: 6,
    tab: 'math',
    title: '6. Foizli O‘sish va Kamayish (Ketma-ket)',
    category: 'Foiz',
    description: 'Narx avval x% ga oshib, keyin x% ga tushsa, dastlabki narxga qaytmaydi — har doim kamayadi!',
    formula: 'Yangi = Eski × (1 + a/100) × (1 - b/100)\nAgar a = b = x bo‘lsa: Kamayish = (x² / 100)%',
    note: 'Eslatma: 20% oshib, 20% tushsa = 4% kamayadi (100 → 120 → 96).',
    exampleProblem: 'Mahsulot narxi avval 10% oshdi, so‘ng 10% arzonlashdi. Dastlabki narxdan necha foiz farq qiladi?',
    exampleSolution: 'Kamayish = (10 × 10) : 100 = 1% ga kamaydi.',
    exampleAnswer: '1% kamayadi',
    keywords: ['foiz', 'narx', 'chegirma', 'oshish', 'kamayish'],
  },
  {
    id: 'math_7',
    order: 7,
    tab: 'math',
    title: '7. Bo‘yalgan Kub (N × N × N)',
    category: 'Geometriya',
    description: 'Katta kub sirti bo‘yalib, N³ ta mayda kubchaga kesilganda bo‘yalgan tomonlar soni quyidagicha topiladi.',
    formula:
      '3 tomoni bo‘yalgan = 8 (uchlar)\n2 tomoni bo‘yalgan = 12 × (N - 2)\n1 tomoni bo‘yalgan = 6 × (N - 2)²\n0 tomoni (bo‘yalmagan) = (N - 2)³',
    exampleProblem: '4×4×4 kub sirti bo‘yalib kesildi. Faqat 2 tomoni bo‘yalgan nechta kubcha chiqadi?',
    exampleSolution: '12 × (4 - 2) = 12 × 2 = 24 ta.',
    exampleAnswer: '24 ta',
    keywords: ['kub', 'boyoq', 'geometriya', 'qirra', 'uchi', 'fazoviy'],
  },
  {
    id: 'math_8',
    order: 8,
    tab: 'math',
    title: '8. Qo‘l Siqishish va Diagonal Soni',
    category: 'Kombinatorika',
    description: 'N ta odam o‘zaro bir martadan qo‘l siqishsa yoki liga o‘yinlarida uchrashsa.',
    formula: 'Uchrashuvlar = N × (N - 1) / 2\nKo‘pburchak diagonallari = N × (N - 3) / 2',
    exampleProblem: 'Turnirda 8 ta jamoa o‘zaro bir martadan o‘ynadi. Jami nechta o‘yin bo‘ldi?',
    exampleSolution: '8 × (8 - 1) : 2 = 56 : 2 = 28 ta o‘yin.',
    exampleAnswer: '28 ta o‘yin',
    keywords: ['qol', 'siqishish', 'kombinatorika', 'turnir', 'diagonal'],
  },
  {
    id: 'math_9',
    order: 9,
    tab: 'math',
    title: '9. Arifmetik Progressiya Yig‘indisi (Gauss Usuli)',
    category: 'Sonlar',
    description: 'Bir xil qadam bilan o‘suvchi ketma-ket sonlar yig‘indisini tez hisoblash formulasi.',
    formula: 'N = (Oxirgi - Birinchi) / Qadam + 1\nYig‘indi = (Birinchi + Oxirgi) × N / 2',
    exampleProblem: '1 + 2 + 3 + ... + 50 yig‘indisini toping.',
    exampleSolution: '(1 + 50) × 50 : 2 = 51 × 25 = 1275.',
    exampleAnswer: '1275',
    keywords: ['gauss', 'progressiya', 'yigindi', 'ketma-ket', 'sonlar'],
  },
  {
    id: 'math_10',
    order: 10,
    tab: 'math',
    title: '10. EKUB va EKUK Bog‘liqligi',
    category: 'Sonlar',
    description: 'Istalgan ikkita natural sonning ko‘paytmasi ularning EKUB va EKUK ko‘paytmasiga teng.',
    formula: 'a × b = EKUB(a, b) × EKUK(a, b)',
    note: 'Eslatma: Bir xil vaqtda takrorlanadigan voqealar (qo‘ng‘iroq, svetofor) uchun EKUK topiladi.',
    exampleProblem: 'Ikki sonning EKUB i 6, EKUK i 72. Bitta son 18 bo‘lsa, ikkinchisini toping.',
    exampleSolution: 'b = (6 × 72) : 18 = 6 × 4 = 24.',
    exampleAnswer: '24',
    keywords: ['ekub', 'ekuk', 'bolinish', 'sonlar'],
  },
  {
    id: 'math_11',
    order: 11,
    tab: 'math',
    title: '11. Soat Strelkalari Orasidagi Burchak',
    category: 'Soat',
    description: 'H soat M daqiqada soat va daqiqa strelkalari orasidagi kichik burchakni topish.',
    formula: 'Burchak = |30 × H - 5.5 × M|',
    note: 'Eslatma: Agar natija 180° dan katta chiqsa, 360° dan ayirib qo‘yiladi.',
    exampleProblem: 'Soat 3:20 da strelkalar orasidagi burchak necha gradus?',
    exampleSolution: '|30 × 3 - 5.5 × 20| = |90 - 110| = 20°.',
    exampleAnswer: '20°',
    keywords: ['soat', 'strelka', 'burchak', 'gradus', 'daqiqa'],
  },
  {
    id: 'math_12',
    order: 12,
    tab: 'math',
    title: '12. Yoshga Oid Masalalar Qoidasi',
    category: 'Mantiq',
    description: 'Vaqt o‘tishi bilan ikki kishi orasidagi yosh farqi HECH QACHON o‘zgarmaydi!',
    formula: 'Ota_yoshi - Bola_yoshi = O‘ZGARMAS\nK yil o‘tsa: yig‘indi + (odamlar_soni × K)',
    exampleProblem: 'Ota 36, o‘g‘li 12 yoshda. Necha yildan keyin ota o‘g‘lidan 2 marta katta bo‘ladi?',
    exampleSolution: 'Farq = 24 yosh. 2 marta katta bo‘lganda o‘g‘il = 24 yosh (12 yildan keyin).',
    exampleAnswer: '12 yildan keyin',
    keywords: ['yosh', 'ota', 'farq', 'yil', 'tenglama'],
  },
  {
    id: 'math_13',
    order: 13,
    tab: 'math',
    title: '13. Uchrashish va Quvib Yetish Harakati',
    category: 'Harakat',
    description: 'Qarama-qarshi yursa tezliklar qo‘shiladi, bir yo‘nalishda yursa tezliklar ayiriladi.',
    formula: 'Qarama-qarshi: t = S / (V1 + V2)\nQuvib yetish:  t = S / (V1 - V2)',
    exampleProblem: 'Ora 150 km. Ikkita mashina 60 va 40 km/soat tezlik bilan bir-biriga qarab chiqdi. Qachon uchrashadi?',
    exampleSolution: '150 : (60 + 40) = 150 : 100 = 1.5 soat (1 soat 30 daqiqa).',
    exampleAnswer: '1 soat 30 daqiqa',
    keywords: ['uchrashish', 'quvib', 'harakat', 'tezlik', 'qarama-qarshi'],
  },
  {
    id: 'math_14',
    order: 14,
    tab: 'math',
    title: '14. Masshtab, Yuza va Hajm Nisbati',
    category: 'Geometriya',
    description: 'Shaklning barcha tomonlari k marta oshsa, yuzasi k² marta, hajmi esa k³ marta oshadi.',
    formula: 'Perimetr: × k   |   Yuza: × k²   |   Hajm: × k³',
    exampleProblem: 'Kvadratning tomoni 3 marta kattalashtirilsa, uning yuzi necha marta oshadi?',
    exampleSolution: 'k = 3 bo‘lgani uchun yuza k² = 3² = 9 marta oshadi.',
    exampleAnswer: '9 marta',
    keywords: ['masshtab', 'yuza', 'hajm', 'perimetr', 'geometriya'],
  },

  // ===================== TANQIDIY FIKRLASH (10) =====================
  {
    id: 'logic_1',
    order: 1,
    tab: 'logic',
    title: '1. Dirixle Tamoyili (Kabutarxona Qoidasi)',
    category: 'Tamoyil',
    description: 'N ta katakka N + 1 ta buyum joylashtirilsa, kamida bitta katakda 2 ta buyum bo‘lishi ANIQ.',
    formula: 'Eng_kam_urinish = (Ranglar_soni × (Kerakli - 1)) + 1',
    note: 'Eslatma: Har doim «eng omadsiz holat» ni tasavvur qilib, oxirida +1 qo‘shing!',
    exampleProblem: 'Qopda 5 ta oq, 4 ta qora va 3 ta qizil paypoq bor. Qaramasdan bir xil rangdagi 1 juft olish uchun kamida nechta olish kerak?',
    exampleSolution: '3 ta rang bor. Eng yomon holat: 1 oq + 1 qora + 1 qizil = 3 ta. 4-chisi albatta juft bo‘ladi!',
    exampleAnswer: '4 ta',
    keywords: ['dirixle', 'kabutarxona', 'paypoq', 'kamida', 'omadsiz'],
  },
  {
    id: 'logic_2',
    order: 2,
    tab: 'logic',
    title: '2. Oxiridan Boshiga Yechish (Orqaga Qadam)',
    category: 'Strategiya',
    description: 'Oxirgi natija ma’lum bo‘lib, boshlang‘ich son so‘ralsa, barcha amallar teskarisiga bajariladi.',
    formula: '+  ↔  -     |     ×  ↔  :     |     yarmini sarfladi  ↔  × 2',
    exampleProblem: 'Son 3 ga ko‘paytirildi, 5 qo‘shildi va 20 hosil bo‘ldi. Boshlang‘ich sonni toping.',
    exampleSolution: 'Orqaga yuramiz: 20 - 5 = 15. 15 : 3 = 5.',
    exampleAnswer: '5',
    keywords: ['oxiridan', 'teskari', 'orqaga', 'qadam', 'boshlangich'],
  },
  {
    id: 'logic_3',
    order: 3,
    tab: 'logic',
    title: '3. Pallali Tarozi va Soxta Tanga',
    category: 'Tarozi',
    description: 'Eng kam tortish bilan soxta (yengilroq) tangani topish uchun tangalarni 3 teng guruhga bo‘lish kerak!',
    formula: 'k ta tortishda maksimal tangalar = 3^k\n1 tortish → 3 | 2 tortish → 9 | 3 tortish → 27',
    exampleProblem: '9 ta tanga orasida 1 ta yengil soxta tanga bor. Pallali tarozida eng kamida necha marta tortish kerak?',
    exampleSolution: '3-3-3 ga bo‘lib 1-marta tortiladi (yengil guruh topiladi), so‘ng 1-1 qilib 2-marta tortiladi.',
    exampleAnswer: '2 marta',
    keywords: ['tarozi', 'tanga', 'soxta', 'pallali', 'tortish'],
  },
  {
    id: 'logic_4',
    order: 4,
    tab: 'logic',
    title: '4. Rostgo‘ylar va Yolg‘onchilar',
    category: 'Tahlil',
    description: 'Bunday masalalarda bir-biriga zid fikr aytgan ikki kishini toping: ulardan biri ALBATTA rost, ikkinchisi yolg‘on!',
    formula: 'Bir-biriga qarama-qarshi 2 gap = 1 Rost + 1 Yolg‘on',
    note: 'Eslatma: «Faqat bitta rostgo‘y bor» deyilsa, qolgan barcha odamlar yolg‘onchi bo‘lib chiqadi.',
    exampleProblem: 'Ali: «Buni Vali qildi». Vali: «Men qilmadim». G‘ani: «Men ham qilmadim». Faqat 1 kishi yolg‘on gapirgan bo‘lsa, kim qilgan?',
    exampleSolution: 'Ali va Valining gapi zid — yolg‘onchi shular orasida. Demak G‘ani rost. Ammo... tekshirsa: G‘ani qilmagan, Ali qilmagan, demak Vali qilgan (Vali yolg‘onchi).',
    exampleAnswer: 'Vali',
    keywords: ['rostgoy', 'yolgonchi', 'mantiq', 'zid', 'kim'],
  },
  {
    id: 'logic_5',
    order: 5,
    tab: 'logic',
    title: '5. Jadval Usuli (Bog‘lash)',
    category: 'Strategiya',
    description: 'Ism, rang, kasb yoki shaharlarni moslashtirishda jadval chizib, «emas» ga (×), «shu» ga (✓) qo‘ying.',
    formula: 'Bir qator va bir ustunda faqat 1 ta (✓) bo‘ladi!',
    exampleProblem: 'Sardor shifokor emas, Dilshod o‘qituvchi emas, Sardor ham o‘qituvchi emas (3-kasb muhandis). Sardorning kasbi nima?',
    exampleSolution: 'Sardor shifokor emas va o‘qituvchi emas → faqat muhandis qoladi.',
    exampleAnswer: 'Muhandis',
    keywords: ['jadval', 'kasb', 'rang', 'moslashtirish'],
  },
  {
    id: 'logic_6',
    order: 6,
    tab: 'logic',
    title: '6. Invariant (O‘zgarmas Kattalik)',
    category: 'Tamoyil',
    description: 'Har bir qadamda sonlar o‘zgarsa-da, ba’zi xossalar (yig‘indi juftligi, ayirma) o‘zgarmay qoladi.',
    formula: 'Tekshiring: Yig‘indi juft/toqmi? Bo‘linish qoldig‘i o‘zgarmaydimi?',
    exampleProblem: 'Doskadagi 1 dan 9 gacha sonlardan ikkitasi o‘chirilib, o‘rniga ularning ayirmasi yoziladi. Oxirida 0 qolishi mumkinmi?',
    exampleSolution: '1+2+...+9 = 45 (toq). Har qadamda yig‘indi juftligi o‘zgarmaydi. Demak oxirida toq son qoladi, 0 qolmaydi!',
    exampleAnswer: 'Mumkin emas',
    keywords: ['invariant', 'juft', 'toq', 'ozgarmas', 'doska'],
  },
  {
    id: 'logic_7',
    order: 7,
    tab: 'logic',
    title: '7. Eyler-Venn Doiralari (Kesishma)',
    category: 'To‘plamlar',
    description: 'Ikki to‘garakka boradigan o‘quvchilarni sanashda o‘rtadagi umumiy qism ikki marta sanalib qolmasin!',
    formula: 'Jami = A + B - (A ∩ B)  |  Faqat A = A - (A ∩ B)',
    exampleProblem: 'Sinfda 18 bola futbolga, 14 bola shaxmatga, 7 bola ikkalasiga ham boradi. Jami nechta bola?',
    exampleSolution: '18 + 14 - 7 = 25 ta bola.',
    exampleAnswer: '25 ta',
    keywords: ['eyler', 'venn', 'kesishma', 'toplam', 'togarak'],
  },
  {
    id: 'logic_8',
    order: 8,
    tab: 'logic',
    title: '8. Daraxt Usuli (Shoxlanish)',
    category: 'Kombinatorika',
    description: 'Ketma-ket tanlovlarda barcha variantlarni ko‘paytirish qoidasi bilan tez topish mumkin.',
    formula: 'Jami_variantlar = Tanlov_1 × Tanlov_2 × Tanlov_3',
    exampleProblem: '3 xil ko‘ylak va 4 xil shimdan nechta turlicha libos to‘plami tuzish mumkin?',
    exampleSolution: '3 × 4 = 12 xil to‘plam.',
    exampleAnswer: '12 xil',
    keywords: ['daraxt', 'variant', 'tanlov', 'kombinatsiya'],
  },
  {
    id: 'logic_9',
    order: 9,
    tab: 'logic',
    title: '9. Taxmin va Tekshirish (Boshqalarini Chetlash)',
    category: 'Tahlil',
    description: 'Prezident maktabi testlarida noto‘g‘ri javoblarni tez chiqarib tashlash vaqtni 2 barobar tejaydi.',
    formula: '1) Aniq xato variantni o‘chir  2) Qolgan 2 tasini shartga qo‘yib tekshir',
    exampleProblem: 'Shartga ko‘ra natija 3 ga ham, 5 ga ham bo‘linishi kerak. Variantlar: 25, 33, 45, 50.',
    exampleSolution: '15 ga bo‘linadigan yagona son — 45.',
    exampleAnswer: '45',
    keywords: ['chetlash', 'taxmin', 'variant', 'strategiya'],
  },
  {
    id: 'logic_10',
    order: 10,
    tab: 'logic',
    title: '10. Kesish, Oraliq va Qavatlar Soni',
    category: 'Mantiq',
    description: 'Oraliqlar soni doimo nuqtalar (daraxt, qavat, ustun) sonidan 1 ta kam bo‘ladi!',
    formula: 'Oraliqlar = Nuqtalar - 1  |  Qavatga chiqish = (Qavat - 1) ta zinapoya',
    exampleProblem: 'Yog‘ochni 6 bo‘lakka bo‘lish uchun 1 kesish 3 daqiqa olsa, jami necha daqiqa ketadi?',
    exampleSolution: '6 bo‘lak uchun 5 marta kesish kerak: 5 × 3 = 15 daqiqa.',
    exampleAnswer: '15 daqiqa',
    keywords: ['kesish', 'yogoch', 'oraliq', 'qavat', 'zina', 'ustun'],
  },

  // ===================== B1 GRAMMATIKA (10) =====================
  {
    id: 'gram_1',
    order: 1,
    tab: 'grammar',
    title: '1. Present Perfect vs Past Simple',
    category: 'Zamonlar',
    description: 'Aniq vaqt ko‘rsatilmagan tajriba/natija uchun Present Perfect, aniq o‘tgan vaqt uchun Past Simple.',
    formula: 'Present Perfect: have/has + V3  (already, yet, ever, since, for)\nPast Simple: V2 / did + V1  (yesterday, last week, in 2020, ago)',
    exampleProblem: 'I ____ (see) this movie two days ago.',
    exampleSolution: '«two days ago» — aniq o‘tgan vaqt, shuning uchun Past Simple: saw.',
    exampleAnswer: 'saw',
    keywords: ['present perfect', 'past simple', 'zamon', 'already', 'since', 'for'],
  },
  {
    id: 'gram_2',
    order: 2,
    tab: 'grammar',
    title: '2. Passive Voice (Majhul Nisbat)',
    category: 'Nisbat',
    description: 'Harakatni kim bajargani emas, balki obyektga nima qilingani muhim bo‘lganda ishlatiladi.',
    formula: 'be (am/is/are/was/were/will be) + V3 (Past Participle)',
    exampleProblem: 'The book ____ (write) by Alisher Navoiy.',
    exampleSolution: 'O‘tgan zamon majhul nisbati: was written.',
    exampleAnswer: 'was written',
    keywords: ['passive', 'majhul', 'nisbat', 'written', 'by'],
  },
  {
    id: 'gram_3',
    order: 3,
    tab: 'grammar',
    title: '3. First Conditional (1-tur shart gap)',
    category: 'Shart gap',
    description: 'Kelajakda ro‘y berishi haqiqatga yaqin bo‘lgan shartli holatlarni ifodalaydi.',
    formula: 'If + Present Simple,  will + V1',
    note: 'Eslatma: «If» qismida HECH QACHON «will» ishlatilmaydi!',
    exampleProblem: 'If it ____ (rain) tomorrow, we will stay at home.',
    exampleSolution: 'If dan keyin Present Simple: rains.',
    exampleAnswer: 'rains',
    keywords: ['first conditional', 'if', 'will', 'shart'],
  },
  {
    id: 'gram_4',
    order: 4,
    tab: 'grammar',
    title: '4. Second Conditional (2-tur shart gap)',
    category: 'Shart gap',
    description: 'Hozirgi yoki kelajakdagi xayoliy, noreal holatlarni tasvirlash uchun.',
    formula: 'If + Past Simple (were),  would + V1',
    exampleProblem: 'If I ____ (be) a bird, I would fly around the world.',
    exampleSolution: 'Noreal holatda hamma shaxslar uchun «were» ishlatiladi.',
    exampleAnswer: 'were',
    keywords: ['second conditional', 'would', 'were', 'xayoliy'],
  },
  {
    id: 'gram_5',
    order: 5,
    tab: 'grammar',
    title: '5. Comparative & Superlative (Sifat darajalari)',
    category: 'Sifat',
    description: 'Ikki narsani solishtirishda qiyosiy, uchtadan ko‘p narsada orttirma daraja ishlatiladi.',
    formula: 'Qisqa sifat: -er than / the -est\nUzun sifat: more ... than / the most ...\nIstisno: good → better → the best | bad → worse → the worst',
    exampleProblem: 'This puzzle is ____ (interesting) than the previous one.',
    exampleSolution: 'Uzun sifat + «than» → more interesting.',
    exampleAnswer: 'more interesting',
    keywords: ['comparative', 'superlative', 'sifat', 'than', 'most', 'better'],
  },
  {
    id: 'gram_6',
    order: 6,
    tab: 'grammar',
    title: '6. Modal Verbs (Must, Have to, Should, Might)',
    category: 'Modal fe’l',
    description: 'Majburiyat, maslahat, ruxsat va ehtimollikni ifodalovchi fe’llar. Ulardan keyin fe’l V1 shaklida keladi.',
    formula: 'must (ichki qoida) | have to (tashqi qoida) | should (maslahat) | might (ehtimol)',
    exampleProblem: 'You ____ wear a seatbelt while driving.',
    exampleSolution: 'Qonuniy qoida / majburiyat: must (yoki have to).',
    exampleAnswer: 'must',
    keywords: ['must', 'have to', 'should', 'might', 'modal'],
  },
  {
    id: 'gram_7',
    order: 7,
    tab: 'grammar',
    title: '7. Tag Questions (Tasdiq savollar)',
    category: 'Savol',
    description: 'Asosiy gap tasdiq bo‘lsa, «dum» qismi inkor bo‘ladi (va aksincha)!',
    formula: 'Tasdiq gap, inkor dum?  |  Inkor gap, tasdiq dum?\nI am ..., aren’t I?  |  Let’s ..., shall we?',
    exampleProblem: 'She speaks English fluently, ____?',
    exampleSolution: 'Present Simple tasdiq gap → doesn’t she?',
    exampleAnswer: 'doesn’t she',
    keywords: ['tag', 'question', 'tasdiq', 'savol', 'arent'],
  },
  {
    id: 'gram_8',
    order: 8,
    tab: 'grammar',
    title: '8. Relative Clauses (Who, Which, Where, Whose)',
    category: 'Ergash gap',
    description: 'Otga izoh beruvchi bog‘lovchi so‘zlar.',
    formula: 'who → odam | which → narsa/hayvon | where → joy | whose → egalik (kimning)',
    exampleProblem: 'The boy ____ bike was stolen is my friend.',
    exampleSolution: 'Egalik ma’nosida (velosipedi o‘g‘irlangan bola): whose.',
    exampleAnswer: 'whose',
    keywords: ['who', 'which', 'where', 'whose', 'relative'],
  },
  {
    id: 'gram_9',
    order: 9,
    tab: 'grammar',
    title: '9. Reported Speech (O‘zlashtirma gap)',
    category: 'Nutq',
    description: '«said that» dan keyin zamon bir qadam o‘tgan zamonga siljiydi.',
    formula: 'Present → Past  |  will → would  |  can → could  |  today → that day',
    exampleProblem: 'Tom said: «I am tired.» → Tom said that he ____ tired.',
    exampleSolution: 'am → was ga o‘tadi.',
    exampleAnswer: 'was',
    keywords: ['reported', 'speech', 'said', 'ozlashtirma'],
  },
  {
    id: 'gram_10',
    order: 10,
    tab: 'grammar',
    title: '10. Inversion (So‘z tartibining almashishi)',
    category: 'Uslub',
    description: 'Gap boshiga inkor ravishi (Never, Rarely, Seldom, Not only) chiqsa, yordamchi fe’l egadan oldinga o‘tadi.',
    formula: 'Never / Rarely / Only then + yordamchi fe’l + ega + fe’l',
    exampleProblem: 'Never ____ I seen such a brilliant solution.',
    exampleSolution: 'Inversiya qoidasi bo‘yicha «have» egadan oldin keladi.',
    exampleAnswer: 'have',
    keywords: ['inversion', 'never', 'rarely', 'not only', 'inversiya'],
  },
];

const TAB_LABELS = {
  math: 'C-Matematika',
  logic: 'Tanqidiy fikrlash',
  grammar: 'B1 Grammatika',
} as const;

function loadMasteredIds(): string[] {
  try {
    const raw = window.localStorage.getItem(MASTERED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface QuickHandbookViewProps {
  isSubscriptionActive?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

export function QuickHandbookView({
  isSubscriptionActive = true,
  onOpenSubscription,
}: QuickHandbookViewProps = {}) {
  const [activeTab, setActiveTab] = useState<HandbookTab>('math');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedExamples, setExpandedExamples] = useState<Record<string, boolean>>({});
  const [fullscreen, setFullscreen] = useState(false);

  // Flashcards state
  const [cardFilter, setCardFilter] = useState<'all' | 'math' | 'logic' | 'grammar'>('all');
  const [cardOrder, setCardOrder] = useState<string[]>(() => HANDBOOK_ENTRIES.map((e) => e.id));
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>(() => loadMasteredIds());

  useEffect(() => {
    try {
      window.localStorage.setItem(MASTERED_STORAGE_KEY, JSON.stringify(masteredIds));
    } catch {
      // ignore storage errors
    }
  }, [masteredIds]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const counts = useMemo(
    () => ({
      math: HANDBOOK_ENTRIES.filter((e) => e.tab === 'math').length,
      logic: HANDBOOK_ENTRIES.filter((e) => e.tab === 'logic').length,
      grammar: HANDBOOK_ENTRIES.filter((e) => e.tab === 'grammar').length,
    }),
    [],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (entry: HandbookEntry) => {
    if (!normalizedQuery) return true;
    return (
      entry.title.toLowerCase().includes(normalizedQuery) ||
      entry.category.toLowerCase().includes(normalizedQuery) ||
      entry.description.toLowerCase().includes(normalizedQuery) ||
      entry.formula.toLowerCase().includes(normalizedQuery) ||
      (entry.note || '').toLowerCase().includes(normalizedQuery) ||
      entry.keywords.some((k) => k.toLowerCase().includes(normalizedQuery))
    );
  };

  // When user types a search query, search across all sections so nothing feels hidden
  const visibleEntries = useMemo(() => {
    if (activeTab === 'flashcards') return [];
    if (normalizedQuery) {
      return HANDBOOK_ENTRIES.filter(matchesSearch);
    }
    return HANDBOOK_ENTRIES.filter((e) => e.tab === activeTab);
  }, [activeTab, normalizedQuery]);

  // Flashcards deck (keep all cards so locked ones display Obuna bilan ochish when unsubscribed)
  const deckEntries = useMemo(() => {
    const byId = new Map(HANDBOOK_ENTRIES.map((e) => [e.id, e]));
    return cardOrder
      .map((id) => byId.get(id))
      .filter((e): e is HandbookEntry => Boolean(e))
      .filter((e) => (cardFilter === 'all' ? true : e.tab === cardFilter))
      .filter(matchesSearch);
  }, [cardOrder, cardFilter, normalizedQuery]);

  const safeCardIndex = deckEntries.length > 0 ? Math.min(cardIndex, deckEntries.length - 1) : 0;
  const activeCard = deckEntries[safeCardIndex] || null;
  const isActiveCardLocked = Boolean(
    activeCard && !isSubscriptionActive && activeCard.order > FREE_HANDBOOK_INTRO_COUNT,
  );
  const masteredSet = useMemo(() => new Set(masteredIds), [masteredIds]);

  const toggleExample = (id: string) => {
    setExpandedExamples((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleShuffleDeck = () => {
    const next = [...cardOrder];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    setCardOrder(next);
    setCardIndex(0);
    setCardFlipped(false);
  };

  const toggleMastered = (id: string) => {
    setMasteredIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const outerCls = fullscreen
    ? 'fixed inset-0 z-50 bg-[#F4F7FC] flex flex-col overflow-hidden'
    : 'max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5';

  const shellCls = fullscreen
    ? 'flex flex-col flex-1 min-h-0 overflow-hidden bg-[#F4F7FC]'
    : 'flex flex-col rounded-2xl overflow-hidden border border-[#D6E4F7] bg-[#F4F7FC] shadow-[0_12px_36px_-22px_rgba(37,99,235,0.24)]';

  return (
    <div className={outerCls}>
      <div className={shellCls}>
        {/* Top White Header Strip */}
        <div className="bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-[15px] font-extrabold text-[#0F2140] truncate">
              Tezkor Elektron Qo‘llanma
            </h1>
            <p className="text-[11.5px] text-[#64748B] truncate">
              {counts.math} matematika formulasi · {counts.logic} mantiqiy qoida · B1 grammatika ·
              Fleshkartalar
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ZoomControl compact />
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setFullscreen((prev) => !prev)}
              aria-label={fullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran rejimi'}
              title={fullscreen ? 'Kichik rejim (Esc)' : 'To‘liq ekran rejimi'}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                fullscreen
                  ? 'border-[#0F2952] bg-[#0F2952] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]'
              }`}
            >
              {fullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Dark Navy Hero Banner with Search */}
          <div className="bg-gradient-to-b from-[#0A1938] via-[#0E2452] to-[#132E66] text-white px-4 sm:px-6 py-7 sm:py-9 text-center">
            <div className="max-w-[760px] mx-auto">
              <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight flex items-center justify-center gap-2.5 leading-snug">
                <BookOpen className="w-5 h-5 sm:w-6 sm:h-6 text-[#60A5FA] shrink-0" />
                <span>PREZIDENT MAKTABI • TEZKOR ELEKTRON QO‘LLANMA</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#CBD5E1] mt-2">
                O‘quvchi uchun 26 haftalik oltin formulalar, mantiq sirlari va B1 grammatika bazasi
              </p>

              {/* Search Input */}
              <div className="mt-5 relative max-w-[680px] mx-auto">
                <Search className="w-4 h-4 text-[#64748B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCardIndex(0);
                  }}
                  placeholder="Mavzu, formula yoki qoidani qidiring (masalan: poyezd, Dirixle, Inversion)..."
                  aria-label="Mavzu, formula yoki qoidani qidirish"
                  className="w-full h-11 pl-11 pr-10 rounded-xl bg-white text-sm text-[#0F2140] placeholder:text-[#94A3B8] shadow-md focus:outline-none focus:ring-2 focus:ring-[#60A5FA]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Qidiruvni tozalash"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-[#F1F5F9] text-[#64748B] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Main Body */}
          <div className="px-4 sm:px-6 py-5 sm:py-6">
            {/* Centered 4-Tab Pill Strip */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 mb-6">
              <button
                type="button"
                onClick={() => setActiveTab('math')}
                className={`h-10 px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  activeTab === 'math'
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                    : 'bg-white border-[#D6E4F7] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#93C5FD]'
                }`}
              >
                <Ruler className="w-4 h-4 shrink-0" />
                <span>C-Matematika ({counts.math})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('logic')}
                className={`h-10 px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  activeTab === 'logic'
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                    : 'bg-white border-[#D6E4F7] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#93C5FD]'
                }`}
              >
                <Brain className="w-4 h-4 shrink-0" />
                <span>Tanqidiy fikrlash ({counts.logic})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('grammar')}
                className={`h-10 px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  activeTab === 'grammar'
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                    : 'bg-white border-[#D6E4F7] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#93C5FD]'
                }`}
              >
                <Languages className="w-4 h-4 shrink-0" />
                <span>B1 Grammatika ({counts.grammar})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('flashcards');
                  setCardFlipped(false);
                }}
                className={`h-10 px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer border ${
                  activeTab === 'flashcards'
                    ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-sm'
                    : 'bg-white border-[#D6E4F7] text-[#334155] hover:bg-[#EFF6FF] hover:border-[#93C5FD]'
                }`}
              >
                <Zap className="w-4 h-4 shrink-0 text-[#D97706]" />
                <span>Tezkor Kartochkalar</span>
              </button>
            </div>

            {/* Flashcards Interactive View */}
            {activeTab === 'flashcards' ? (
              <div className="max-w-[680px] mx-auto space-y-4">
                {!isSubscriptionActive && (
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#92400E]">
                    <span className="font-semibold">
                      Bepul kirish: har bir bo‘limdan faqat birinchi kartochka ochiq, qolganlari obuna bilan ochiladi.
                    </span>
                    {onOpenSubscription && (
                      <button
                        type="button"
                        onClick={() => onOpenSubscription(PREMIUM_FEATURES.handbook)}
                        className="btn-gold-soft h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Crown className="w-3 h-3" />
                        <span>Barchasini ochish</span>
                      </button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', 'math', 'logic', 'grammar'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setCardFilter(f);
                          setCardIndex(0);
                          setCardFlipped(false);
                        }}
                        className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                          cardFilter === f
                            ? 'bg-[#0F2952] border-[#0F2952] text-white'
                            : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#EFF6FF]'
                        }`}
                      >
                        {f === 'all' ? 'Barchasi' : TAB_LABELS[f]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#059669]">
                      Yodlangan: {masteredIds.length}/{HANDBOOK_ENTRIES.length}
                    </span>
                    <button
                      type="button"
                      onClick={handleShuffleDeck}
                      className="h-8 px-2.5 rounded-lg bg-white border border-[#CBD5E1] hover:bg-[#EFF6FF] text-[#1E3A8A] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Aralashtirish</span>
                    </button>
                  </div>
                </div>

                {activeCard ? (
                  <>
                    {isActiveCardLocked ? (
                      <div className="w-full min-h-[260px] rounded-2xl border-2 border-slate-200 bg-slate-50/90 p-6 sm:p-8 flex flex-col justify-between text-center">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 text-[11px] font-bold">
                            {TAB_LABELS[activeCard.tab]} · {activeCard.category}
                          </span>
                          <span className="text-xs font-bold text-[#64748B] tabular-nums">
                            {safeCardIndex + 1} / {deckEntries.length}
                          </span>
                        </div>

                        <div className="my-6 space-y-3">
                          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
                            <Lock className="w-5 h-5" />
                          </div>
                          <h3 className="text-lg sm:text-xl font-bold text-slate-700 leading-snug">
                            {activeCard.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                            To‘liq formula, qoida va yechimli misol obuna bilan ochiladi.
                          </p>
                        </div>

                        <div className="flex justify-center">
                          {onOpenSubscription && (
                            <button
                              type="button"
                              onClick={() => onOpenSubscription(PREMIUM_FEATURES.handbook)}
                              className="btn-gold-soft h-10 px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Crown className="w-4 h-4" />
                              <span>Obuna bilan ochish</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCardFlipped((prev) => !prev)}
                        className="w-full min-h-[260px] rounded-2xl border-2 border-[#DCE5F2] bg-white shadow-[0_14px_32px_-20px_rgba(15,33,64,0.25)] p-6 sm:p-8 flex flex-col justify-between text-center hover:border-[#2563EB] transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D4ED8] text-[11px] font-bold">
                              {TAB_LABELS[activeCard.tab]} · {activeCard.category}
                            </span>
                            {!isSubscriptionActive && activeCard.order <= FREE_HANDBOOK_INTRO_COUNT && (
                              <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[10.5px] font-bold whitespace-nowrap">
                                Bepul kirish
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-[#64748B] tabular-nums">
                            {safeCardIndex + 1} / {deckEntries.length}
                          </span>
                        </div>

                        <div className="my-6 space-y-3">
                          {!cardFlipped ? (
                            <>
                              <div className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                                Savol / Mavzu (bosib aylantiring)
                              </div>
                              <h3 className="text-xl sm:text-2xl font-extrabold text-[#0F2140] leading-snug">
                                {activeCard.title}
                              </h3>
                              <p className="text-sm text-[#475569] max-w-md mx-auto leading-relaxed">
                                {activeCard.description}
                              </p>
                            </>
                          ) : (
                            <>
                              <div className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                                Oltin formula / qoida
                              </div>
                              <div className="rounded-xl bg-[#F1F5F9] border-l-4 border-l-[#1D4ED8] px-4 py-3 font-mono text-sm sm:text-[15px] text-[#0F2140] whitespace-pre-wrap text-left mx-auto max-w-lg">
                                {activeCard.formula}
                              </div>
                              {activeCard.note && (
                                <p className="text-xs text-[#475569] max-w-lg mx-auto">
                                  {activeCard.note}
                                </p>
                              )}
                            </>
                          )}
                        </div>

                        <div className="text-xs font-bold text-[#1D4ED8]">
                          {cardFlipped ? 'Oldingi tomonga qaytish ↑' : 'Javobni ko‘rish uchun bosing ↓'}
                        </div>
                      </button>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex((prev) => (prev - 1 + deckEntries.length) % deckEntries.length);
                          setCardFlipped(false);
                        }}
                        className="h-10 px-4 rounded-xl bg-white border border-[#CBD5E1] hover:bg-[#EFF6FF] text-[#0F2140] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Oldingi</span>
                      </button>

                      {!isActiveCardLocked && (
                        <button
                          type="button"
                          onClick={() => toggleMastered(activeCard.id)}
                          className={`h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                            masteredSet.has(activeCard.id)
                              ? 'bg-[#15803D] border-[#15803D] text-white'
                              : 'bg-[#ECFDF5] border-[#86EFAC] text-[#166534] hover:bg-[#DCFCE7]'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>
                            {masteredSet.has(activeCard.id) ? 'Yodlangan ✓' : 'Yodladim deb belgilash'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex((prev) => (prev + 1) % deckEntries.length);
                          setCardFlipped(false);
                        }}
                        className="h-10 px-4 rounded-xl bg-[#1E3A8A] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Keyingi</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="bg-white rounded-2xl border border-[#DCE5F2] p-10 text-center text-sm text-[#64748B]">
                    Qidiruv bo‘yicha kartochka topilmadi.
                  </div>
                )}
              </div>
            ) : (
              /* Formula & Rule Cards Stack */
              <div className="max-w-[820px] mx-auto space-y-4">
                {normalizedQuery && (
                  <div className="flex items-center justify-between text-xs text-[#475569] px-1">
                    <span>
                      Qidiruv natijalari: <strong>{visibleEntries.length}</strong> ta qoida topildi
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-[#1D4ED8] font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Tozalash
                    </button>
                  </div>
                )}

                {visibleEntries.length === 0 ? (
                  <div className="bg-white rounded-xl border border-[#DCE5F2] p-10 text-center text-sm text-[#64748B]">
                    «{searchQuery}» bo‘yicha formula yoki qoida topilmadi.
                  </div>
                ) : (
                  visibleEntries.map((entry) => {
                    const isOpen = Boolean(expandedExamples[entry.id]);
                    const isFreeIntro = entry.order <= FREE_HANDBOOK_INTRO_COUNT;
                    const isLockedEntry = !isSubscriptionActive && !isFreeIntro;

                    if (isLockedEntry) {
                      return (
                        <article
                          key={entry.id}
                          className="bg-slate-50/90 rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                              <h3 className="text-[15px] font-bold text-slate-600 leading-snug">
                                {entry.title}
                              </h3>
                            </div>
                            <p className="text-xs text-slate-500 pl-6">
                              To‘liq formula, qoida va yechimli misol obuna bilan ochiladi.
                            </p>
                          </div>
                          {onOpenSubscription && (
                            <button
                              type="button"
                              onClick={() => onOpenSubscription(PREMIUM_FEATURES.handbook)}
                              className="btn-gold-soft h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Crown className="w-3.5 h-3.5" />
                              <span>Obuna bilan ochish</span>
                            </button>
                          )}
                        </article>
                      );
                    }

                    return (
                      <article
                        key={entry.id}
                        className="bg-white rounded-xl border border-[#DCE5F2] shadow-[0_6px_18px_-14px_rgba(15,33,64,0.18)] p-5 transition-colors"
                      >
                        {/* Title + Category Pill */}
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-[15.5px] font-extrabold text-[#1E3A8A] leading-snug">
                            {entry.title}
                          </h3>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!isSubscriptionActive && isFreeIntro && (
                              <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[10.5px] font-bold whitespace-nowrap">
                                Bepul kirish
                              </span>
                            )}
                            {normalizedQuery && (
                              <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569] text-[10.5px] font-semibold">
                                {TAB_LABELS[entry.tab]}
                              </span>
                            )}
                            <span className="px-2.5 py-0.5 rounded-md bg-[#EFF6FF] border border-[#DBEAFE] text-[#1D4ED8] text-[11px] font-bold whitespace-nowrap">
                              {entry.category}
                            </span>
                          </div>
                        </div>

                        {/* Short Explanation */}
                        <p className="text-[13.5px] text-[#334155] leading-relaxed mt-2">
                          {entry.description}
                        </p>

                        {/* Signature Formula Code Block */}
                        <div className="mt-3 rounded-lg bg-[#F1F5F9] border-l-[3.5px] border-l-[#1D4ED8] px-4 py-3 font-mono text-[13px] sm:text-[13.5px] text-[#0F2140] whitespace-pre-wrap leading-relaxed overflow-x-auto">
                          {entry.formula}
                        </div>

                        {/* Optional Note */}
                        {entry.note && (
                          <div className="mt-2.5 flex items-start gap-1.5 text-xs text-[#475569] leading-relaxed">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
                            <span>{entry.note}</span>
                          </div>
                        )}

                        {/* Dashed Example Toggle Button */}
                        <div className="mt-3.5">
                          <button
                            type="button"
                            onClick={() => toggleExample(entry.id)}
                            className="h-8 px-3.5 rounded-md border border-dashed border-[#60A5FA] bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <span>{isOpen ? 'Misolni yashirish' : 'Misolni ko‘rish'}</span>
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {/* Expandable Worked Example */}
                        {isOpen && (
                          <div className="mt-3 rounded-lg border border-[#DBEAFE] bg-[#EFF6FF]/75 px-4 py-3 text-xs sm:text-[13px] text-[#1E3A8A] space-y-1.5 leading-relaxed">
                            <div className="flex items-start gap-1.5">
                              <Lightbulb className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                              <div>
                                <span className="font-bold">Masala: </span>
                                <span>{entry.exampleProblem}</span>
                              </div>
                            </div>
                            <div className="pl-5.5">
                              <span className="font-bold">Yechim: </span>
                              <span>{entry.exampleSolution}</span>
                            </div>
                            <div className="pl-5.5 font-bold text-[#15803D]">
                              Javob: {entry.exampleAnswer}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
