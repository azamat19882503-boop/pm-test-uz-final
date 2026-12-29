export const PM_CUTOFFS: { city: string; cutoff: number }[] = [
  { city: 'Toshkent shahri', cutoff: 84 },
  { city: 'Buxoro', cutoff: 79 },
  { city: 'Samarqand', cutoff: 78 },
  { city: 'Nurafshon (Toshkent vil.)', cutoff: 78 },
  { city: 'Farg‘ona', cutoff: 77 },
  { city: 'Navoiy', cutoff: 76 },
  { city: 'Andijon', cutoff: 76 },
  { city: 'Namangan', cutoff: 75 },
  { city: 'Urganch (Xorazm)', cutoff: 75 },
  { city: 'Qarshi (Qashqadaryo)', cutoff: 74 },
  { city: 'Jizzax', cutoff: 74 },
  { city: 'Termiz (Surxondaryo)', cutoff: 73 },
  { city: 'Guliston (Sirdaryo)', cutoff: 73 },
  { city: 'Nukus (Qoraqalpog‘iston)', cutoff: 72 },
];

export const PSYCH_GUIDES = [
  {
    title: 'Stressni kamaytirish: “Xato — bu o‘sish qadami”',
    body: "Boladan har doim 100% natija talab qilmang. Noto‘g‘ri yechilgan masala — imtihongacha tuzatish mumkin bo‘lgan sovg‘a sifatida qabul qilinsin.",
  },
  {
    title: 'Uyqu va kun tartibi',
    body: "3–4-sinf o‘quvchisi kuniga kamida 9–10 soat uxlashi shart. Kechqurun soat 21:00 dan keyin yangi mantiqiy masala emas, tinch o‘yin yoki kitob o‘qish foydaliroq.",
  },
  {
    title: 'To‘g‘ri maqtov usuli',
    body: "«Sen juda aqllisan» emas, balki «Bugun oxirigacha sabr bilan o‘ylab ko‘rganing zo‘r bo‘ldi!» deb maqtang — bu qiyin savoldan qo‘rqmaslikni shakllantiradi.",
  },
  {
    title: 'Imtihon tongi oltin qoidasi',
    body: "Imtihon kuni ertalab yangi mavzu takrorlamang. Yengil nonushta, iliq tabassum va «Men senga ishonaman» degan bitta gap eng kuchli yordamdir.",
  },
];

export const DIGEST_TIME_KEY = 'pm_ustoz_telegram_digest_time_v1';
const TELEGRAM_CODE_KEY = 'pm_ustoz_telegram_link_code_v1';

export const PARENT_FAQS = [
  {
    q: 'Farzandim kuniga necha daqiqa shug‘ullanishi kerak?',
    a: 'Prezident maktabi imtihoniga stresssiz tayyorlanish uchun kuniga 15 daqiqa yetarli. Muhimi — uzluksiz ketma-ketlik (har kuni oz-ozdan).',
  },
  {
    q: 'Telegram ulash kodi (PM-XXXX) nima uchun kerak?',
    a: 'Bu kod farzandingizning profilini ota-ona hisoboti bilan bog‘laydi. Kechki yoki haftalik xulosalarni osongina ulashish va farzandingiz yutuqlarini kuzatish uchun undan foydalaning.',
  },
  {
    q: 'Internet bo‘lmaganda ham mashq qilish mumkinmi?',
    a: 'Ha! «Uyda chop etish uchun PDF materiallar» bo‘limidan 40 talik javoblar varaqasi va 1-, 2-bosqich sinov testlarini printerdan chiqarib qog‘ozda ishlatishingiz mumkin.',
  },
  {
    q: 'Bepul tarif bilan PRO obunaning farqi nimada?',
    a: 'Bepul tarifda 1-bosqichning dastlabki savollari va reyting ochiq bo‘ladi. PRO obuna esa barcha 9 oylik dastur, cheksiz Shaxsiy Repetitor va yakshanba olimpiadalarini to‘liq ochadi.',
  },
  {
    q: 'Sertifikatni qanday olish mumkin?',
    a: '«Mashq va Imtihon» bo‘limidagi 1-bosqich (30 savol) yoki 2-bosqich (40 savol) Haqiqiy Imtihonini 70% dan yuqori natija bilan yakunlaganingizda Shaxsiy Sertifikatni PNG yoki PDF sifatida yuklab olish tugmasi paydo bo‘ladi.',
  },
];

export function getOrCreateTelegramCode(uid?: string): string {
  if (uid) {
    let hash = 0;
    for (let i = 0; i < uid.length; i++) {
      hash = (hash * 31 + uid.charCodeAt(i)) % 9000;
    }
    return `PM-${1000 + Math.abs(hash)}`;
  }
  try {
    const existing = window.localStorage.getItem(TELEGRAM_CODE_KEY);
    if (existing && /^PM-\d{4}$/.test(existing)) return existing;
    const generated = `PM-${1000 + Math.floor(Math.random() * 9000)}`;
    window.localStorage.setItem(TELEGRAM_CODE_KEY, generated);
    return generated;
  } catch {
    return 'PM-4821';
  }
}
