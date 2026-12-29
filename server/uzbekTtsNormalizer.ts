/**
 * Normalizes Uzbek (and mixed math/science) text for clear, natural
 * text-to-speech pronunciation tailored to 3rd–4th grade students.
 */

const EXACT_PERCENT_MAP: Record<string, string> = {
  '0': 'nol foiz',
  '10': 'o‘n foiz',
  '20': 'yigirma foiz',
  '25': 'yigirma besh foiz',
  '30': 'o‘ttiz foiz',
  '40': 'qirq foiz',
  '50': 'ellik foiz',
  '60': 'oltmish foiz',
  '70': 'yetmish foiz',
  '75': 'yetmish besh foiz',
  '80': 'sakson foiz',
  '90': 'to‘qson foiz',
  '100': 'yuz foiz',
};

const ORDINAL_UZ_MAP: Record<string, string> = {
  '1': 'birinchi',
  '2': 'ikkinchi',
  '3': 'uchinchi',
  '4': 'to‘rtinchi',
  '5': 'beshinchi',
};

const APOSTROPHE_CHARS = "['’‘`´′ʻʼ]";

function normalizeUzbekApostrophes(text: string): string {
  // First normalize o'/g' modifier apostrophe to standard Uzbek left single quote (U+2018)
  let out = text.replace(
    new RegExp(`([oOgG])${APOSTROPHE_CHARS}`, 'g'),
    (_m, ch: string, offset: number, src: string) => {
      const prev = offset > 0 ? src[offset - 1] : ' ';
      const next = offset + 2 < src.length ? src[offset + 2] : ' ';
      if (/[a-zA-Zа-яА-ЯўқғҳЎҚҒҲ]/.test(next) || /[a-zA-Z]/.test(prev)) {
        return `${ch}‘`;
      }
      return `${ch}’`;
    },
  );

  // Normalize remaining intraword apostrophes (tutuq belgisi: ma'no, ta'lim, e'tibor)
  // without touching the o‘ / g‘ modifier quotes we just normalized.
  out = out.replace(
    new RegExp(`([a-zA-ZўқғҳЎҚҒҲ])${APOSTROPHE_CHARS}([a-zA-ZўқғҳЎҚҒҲ])`, 'g'),
    (_m, prev: string, next: string) => {
      if (prev === 'o' || prev === 'O' || prev === 'g' || prev === 'G') {
        return `${prev}‘${next}`;
      }
      return `${prev}’${next}`;
    },
  );

  // Clean stray doubled apostrophes
  out = out.replace(/[‘]{2,}/g, '‘').replace(/[’]{2,}/g, '’');
  return out;
}

function stripMarkdownAndNoise(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\s][^*]*?)\*(?=\s|$|[.,!?;:])/g, '$1$2')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^[•●▪▸►\-*]\s+/gm, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, '. ');
}

function normalizeMathAndUnits(text: string): string {
  let out = text;

  // Common Unicode fractions
  out = out
    .replace(/½/g, ' ikkidan bir ')
    .replace(/⅓/g, ' uchdan bir ')
    .replace(/⅔/g, ' uchdan ikki ')
    .replace(/¼/g, ' to‘rtdan bir ')
    .replace(/¾/g, ' to‘rtdan uch ');

  // Percentages: 100% -> yuz foiz, 25% -> yigirma besh foiz, 17% -> 17 foiz
  out = out.replace(/(\d+)\s*%/g, (_m, num: string) => {
    return EXACT_PERCENT_MAP[num] || `${num} foiz`;
  });

  // Arrows
  out = out.replace(/(?:=>|->|→|⇒)/g, ', demak, ');

  // Multiple choice shorthand A/B/C/D
  out = out.replace(/\bA\s*\/\s*B\s*\/\s*C\s*\/\s*D\b/g, 'A, B, C yoki D');

  // Grade ranges like 3-4-sinf or 3–4-sinf
  out = out.replace(/(\d)\s*[–—-]\s*(\d)-?sinf\b/gi, '$1 va $2-sinf');

  // Common step numbering like "1)" or "1-qadam"
  out = out.replace(/(^|[.!?]\s*)([1-5])\)\s+/g, (_m, prefix: string, n: string) => {
    return `${prefix}${ORDINAL_UZ_MAP[n] || `${n}-`}: `;
  });

  // Temperature and degrees
  out = out
    .replace(/(\d+)\s*°\s*C\b/gi, '$1 gradus Selsiy')
    .replace(/(\d+)\s*°/g, '$1 gradus');

  // Square units after numbers (do not use \b after ² since ² is not a word char)
  out = out
    .replace(/(\d+)\s*km²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat kilometr')
    .replace(/(\d+)\s*km2\b/gi, '$1 kvadrat kilometr')
    .replace(/(\d+)\s*m²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat metr')
    .replace(/(\d+)\s*m2\b/gi, '$1 kvadrat metr')
    .replace(/(\d+)\s*dm²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat detsimetr')
    .replace(/(\d+)\s*dm2\b/gi, '$1 kvadrat detsimetr')
    .replace(/(\d+)\s*(?:sm²|cm²)(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat santimetr')
    .replace(/(\d+)\s*(?:sm2|cm2)\b/gi, '$1 kvadrat santimetr')
    .replace(/(\d+)\s*mm²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat millimetr')
    .replace(/(\d+)\s*mm2\b/gi, '$1 kvadrat millimetr');

  // Length / mass / volume units after numbers
  out = out
    .replace(/(\d+)\s*km\b/gi, '$1 kilometr')
    .replace(/(\d+)\s*(?:sm|cm)\b/gi, '$1 santimetr')
    .replace(/(\d+)\s*dm\b/gi, '$1 detsimetr')
    .replace(/(\d+)\s*mm\b/gi, '$1 millimetr')
    .replace(/(\d+)\s*kg\b/gi, '$1 kilogramm')
    .replace(/(\d+)\s*ml\b/gi, '$1 millilitr')
    .replace(/(\d+)\s*UZS\b/gi, '$1 so‘m');

  // Math comparison & operation symbols
  out = out
    .replace(/≠/g, ' teng emas ')
    .replace(/≤/g, ' kichik yoki teng ')
    .replace(/≥/g, ' katta yoki teng ')
    .replace(/±/g, ' plus minus ')
    .replace(/×/g, ' ko‘paytirish ')
    .replace(/÷/g, ' bo‘lish ')
    .replace(/(\d)\s*\*\s*(\d)/g, '$1 ko‘paytirish $2')
    .replace(/(\d)\s*:\s*(\d)(?=\s|$|[.,=!?])/g, '$1 bo‘lish $2')
    .replace(/=/g, ' teng ')
    .replace(/\+/g, ' qo‘shish ')
    .replace(/(\d)\s*−\s*(\d)/g, '$1 ayirish $2')
    .replace(/(\d)\s+[-–—]\s+(\d)/g, '$1 ayirish $2')
    .replace(/(\d)\s*[–—-]\s*(\d)/g, '$1 dan $2 gacha')
    .replace(/(\d)\s*<\s*(\d)/g, '$1 kichik $2')
    .replace(/(\d)\s*>\s*(\d)/g, '$1 katta $2');

  // Replace ellipsis with a short natural pause
  out = out.replace(/\.{3,}|…/g, ', ');

  // Remove emojis / decorative symbols that TTS may read awkwardly
  out = out.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ');

  return out;
}

export function normalizeUzbekTextForTts(raw: string, maxLen = 850): string {
  if (typeof raw !== 'string') return '';
  const cleaned = normalizeUzbekApostrophes(
    normalizeMathAndUnits(stripMarkdownAndNoise(raw)),
  )
    .replace(/([.!?])\s*\./g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length <= maxLen) return cleaned;

  // Prefer cutting cleanly at the last sentence boundary before maxLen
  const sliced = cleaned.slice(0, maxLen);
  const lastSentenceEnd = Math.max(
    sliced.lastIndexOf('.'),
    sliced.lastIndexOf('!'),
    sliced.lastIndexOf('?'),
  );
  if (lastSentenceEnd >= Math.floor(maxLen * 0.55)) {
    return sliced.slice(0, lastSentenceEnd + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).trim();
}
