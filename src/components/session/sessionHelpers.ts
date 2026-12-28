import type { Question } from '../../types.ts';

export function buildFallbackHint(q: Question, step: number): string {
  if (q.socraticHint && step === 1) return q.socraticHint;
  const rawExp = (q.explanation || '').trim();
  const correctOpt = (q.options[q.correctIndex] || '').trim();
  const correctLetter = ['A', 'B', 'C', 'D'][q.correctIndex] || '';

  const sanitizeHint = (txt: string): string => {
    let cleaned = txt
      .replace(/(?:to['‘’`]?g['‘’`]?ri\s+)?javob\s*[:\-–].*$/i, '')
      .trim();
    if (correctOpt && correctOpt.length >= 2) {
      const escaped = correctOpt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`(?<!\\w)${escaped}(?!\\w)`, 'gi'), '...');
    }
    if (correctLetter) {
      cleaned = cleaned.replace(new RegExp(`\\b${correctLetter}\\)\\s*`, 'g'), '');
    }
    return cleaned.trim();
  };

  const sentences = rawExp
    .split(/(?<=[.!?])\s+/)
    .map((s) => sanitizeHint(s))
    .filter((s) => s.length >= 12);

  if (step === 1) {
    if (q.socraticHint) return q.socraticHint;
    if (sentences.length > 0) {
      return `Birinchi qadam: ${sentences[0]} Davomini o‘zingiz hisoblab ko‘ring.`;
    }
    if (q.subject === 'matematika') {
      return `Mavzu: ${q.topic}. Savolda berilgan sonlarni alohida yozib oling va qaysi amal birinchi bajarilishini aniqlang.`;
    }
    if (q.subject === 'mantiq') {
      return `Mavzu: ${q.topic}. Shartdagi bog‘liqlik yoki ketma-ketlik qoidasini topishga harakat qiling va ortiqcha variantlarni chiqarib tashlang.`;
    }
    return `Mavzu: ${q.topic}. Gapning ma’nosiga va asosiy kalit so‘ziga e’tibor berib, eng mos variantni solishtiring.`;
  }

  if (sentences.length >= 2) {
    return `Yana bir ishora: ${sentences.slice(0, 2).join(' ')} Yakuniy natijani o‘zingiz tekshirib tanlang.`;
  }
  if (sentences.length === 1) {
    return `${sentences[0]} Endi barcha 4 ta variantni shu qoidaga solishtirib, to‘g‘risini belgilang.`;
  }
  return `Har bir variantni savol shartiga birma-bir qo‘yib tekshiring — mos kelmaydiganlarini chiqarib tashlasangiz, to‘g‘ri javob qoladi.`;
}
