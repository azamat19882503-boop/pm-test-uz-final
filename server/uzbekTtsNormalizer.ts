/**
 * Normalizes Uzbek (and mixed math/science) text for clear, natural
 * text-to-speech pronunciation tailored to 3rd–4th grade students.
 */

const UZ_ONES = [
  '',
  'bir',
  'ikki',
  'uch',
  'to‘rt',
  'besh',
  'olti',
  'yetti',
  'sakkiz',
  'to‘qqiz',
] as const;

const UZ_TENS = [
  '',
  'o‘n',
  'yigirma',
  'o‘ttiz',
  'qirq',
  'ellik',
  'oltmish',
  'yetmish',
  'sakson',
  'to‘qson',
] as const;

const DECIMAL_DENOMINATORS: Record<number, string> = {
  1: 'o‘ndan',
  2: 'yuzdan',
  3: 'mingdan',
  4: 'o‘n mingdan',
  5: 'yuz mingdan',
  6: 'milliondan',
};

const ORDINAL_UZ_MAP: Record<string, string> = {
  '1': 'birinchi',
  '2': 'ikkinchi',
  '3': 'uchinchi',
  '4': 'to‘rtinchi',
  '5': 'beshinchi',
};

const APOSTROPHE_CHARS = "['’‘`´′ʻʼ]";

function threeDigitsToUzbek(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const tens = Math.floor(rest / 10);
  const ones = rest % 10;

  if (hundreds > 0) {
    parts.push(`${UZ_ONES[hundreds]} yuz`);
  }
  if (tens > 0) {
    parts.push(UZ_TENS[tens]);
  }
  if (ones > 0) {
    parts.push(UZ_ONES[ones]);
  }
  return parts.join(' ');
}

function integerToUzbekWords(n: number): string {
  if (n === 0) return 'nol';
  if (n === 1_000_000) return 'bir million';
  if (n < 0 || n > 1_000_000 || !Number.isInteger(n)) {
    return String(n);
  }

  const parts: string[] = [];
  const thousands = Math.floor(n / 1000);
  const remainder = n % 1000;

  if (thousands > 0) {
    parts.push(`${threeDigitsToUzbek(thousands)} ming`);
  }
  if (remainder > 0) {
    parts.push(threeDigitsToUzbek(remainder));
  }
  return parts.join(' ');
}

function decimalPartsToUzbekWords(intStr: string, fracStr: string): string {
  const intVal = Number(intStr);
  if (!Number.isFinite(intVal) || intVal < 0 || intVal > 1_000_000) {
    return `${intStr}.${fracStr}`;
  }

  // Strip trailing zeros if the fractional part is all zeros (e.g. 5.00 -> besh)
  if (/^0+$/.test(fracStr)) {
    return integerToUzbekWords(intVal);
  }

  const trimmedFrac = fracStr.replace(/0+$/, '');
  const intWords = integerToUzbekWords(intVal);
  const denominator = DECIMAL_DENOMINATORS[trimmedFrac.length];

  if (denominator) {
    const fracVal = Number(trimmedFrac);
    if (Number.isFinite(fracVal) && fracVal <= 1_000_000) {
      return `${intWords} butun ${denominator} ${integerToUzbekWords(fracVal)}`;
    }
  }

  const digitByDigit = fracStr
    .split('')
    .map((d) => integerToUzbekWords(Number(d)))
    .join(' ');
  return `${intWords} butun ${digitByDigit}`;
}

/**
 * Converts integers and decimals in the range [0, 1 000 000]
 * (or negative numbers in [-1 000 000, 0)) into fluent Uzbek words.
 */
export function numberToUzbekWords(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (value < 0) {
    const abs = Math.abs(value);
    if (abs > 1_000_000) return String(value);
    return `minus ${numberToUzbekWords(abs)}`;
  }
  if (value > 1_000_000) return String(value);
  if (Number.isInteger(value)) {
    return integerToUzbekWords(value);
  }

  const str = String(value);
  if (!str.includes('.') || str.includes('e') || str.includes('E')) {
    return str;
  }
  const [intStr, fracStr] = str.split('.');
  return decimalPartsToUzbekWords(intStr, fracStr);
}

function toUzbekOrdinalWord(numWord: string): string {
  const trimmed = numWord.trim();
  if (!trimmed) return trimmed;
  return /[aeiou]$/i.test(trimmed) ? `${trimmed}nchi` : `${trimmed}inchi`;
}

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
    .replace(/\(\s*javobni\s+ochmasdan\s*\)/gi, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, '. ');
}

function convertNumbersToUzbekWords(text: string): string {
  let out = text;

  // Space-grouped numbers up to 1 000 000 (e.g., "1 000 000", "12 500", "1 250")
  out = out.replace(
    /(?<![\d.,])\d{1,3}(?:[\s\u00A0]\d{3})+(?![\d])/g,
    (match) => {
      const compact = match.replace(/[\s\u00A0]/g, '');
      const val = Number(compact);
      if (Number.isInteger(val) && val >= 0 && val <= 1_000_000) {
        return integerToUzbekWords(val);
      }
      return match;
    },
  );

  // Decimal numbers with dot or comma (no space around separator), e.g., 3.5 or 3,5
  out = out.replace(
    /(?<![\d.,])(\d+)[.,](\d+)(?![\d])/g,
    (match, intStr: string, fracStr: string) => {
      const intVal = Number(intStr);
      if (Number.isFinite(intVal) && intVal >= 0 && intVal <= 1_000_000) {
        return decimalPartsToUzbekWords(intStr, fracStr);
      }
      return match;
    },
  );

  // Whole integers in [0, 1 000 000]
  out = out.replace(/(?<![\d])\d+(?![\d])/g, (match) => {
    const val = Number(match);
    if (Number.isInteger(val) && val >= 0 && val <= 1_000_000) {
      return integerToUzbekWords(val);
    }
    return match;
  });

  return out;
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

  // Percentages: keep digits so convertNumbersToUzbekWords renders them naturally
  out = out.replace(/(\d+(?:[.,]\d+)?)\s*%/g, '$1 foiz');

  // Arrows (before replacing `-` and `=`)
  out = out.replace(/(?:=>|->|→|⇒)/g, ', demak, ');

  // Multiple choice shorthand A/B/C/D (before replacing `/`)
  out = out.replace(/\bA\s*\/\s*B\s*\/\s*C\s*\/\s*D\b/g, 'A, B, C yoki D');

  // Grade ranges like 3-4-sinf or 3–4-sinf (before replacing `-`)
  out = out.replace(/(\d+)\s*[–—-]\s*(\d+)-?sinf\b/gi, (_m, a: string, b: string) => {
    const first = integerToUzbekWords(Number(a));
    const second = toUzbekOrdinalWord(integerToUzbekWords(Number(b)));
    return `${first} va ${second} sinf`;
  });

  // Common step numbering like "1)"
  out = out.replace(/(^|[.!?]\s*)([1-5])\)\s+/g, (_m, prefix: string, n: string) => {
    return `${prefix}${ORDINAL_UZ_MAP[n] || toUzbekOrdinalWord(integerToUzbekWords(Number(n)))}: `;
  });

  // General Uzbek ordinals like "1-quvur", "2-quvur", "3-sinf", "2-qadam", "5-kun"
  const NON_ORDINAL_SUFFIXES = new Set([
    'sm',
    'cm',
    'mm',
    'dm',
    'km',
    'kg',
    'ml',
    'm',
    'g',
    'l',
    's',
    'daq',
    'min',
    'sek',
    'ga',
    'ka',
    'qa',
    'da',
    'ta',
    'dan',
    'tan',
    'ni',
    'ning',
    'gacha',
    'lar',
    'tadan',
  ]);
  out = out.replace(
    /(?<![\d-])(\d+)-([a-zA-ZўқғҳЎҚҒҲ][a-zA-ZўқғҳЎҚҒҲ‘'’`]*)/g,
    (match, n: string, word: string) => {
      if (NON_ORDINAL_SUFFIXES.has(word.toLowerCase())) {
        return match;
      }
      const val = Number(n);
      if (Number.isInteger(val) && val >= 0 && val <= 1_000_000) {
        return `${toUzbekOrdinalWord(integerToUzbekWords(val))} ${word}`;
      }
      return match;
    },
  );

  // Temperature and degrees
  out = out
    .replace(/(\d+(?:[.,]\d+)?)\s*°\s*C\b/gi, '$1 gradus Selsiy')
    .replace(/(\d+(?:[.,]\d+)?)\s*°/g, '$1 gradus');

  // Square units after numbers (do not use \b after ² since ² is not a word char)
  out = out
    .replace(/(\d+(?:[.,]\d+)?)\s*km²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat kilometr')
    .replace(/(\d+(?:[.,]\d+)?)\s*km2\b/gi, '$1 kvadrat kilometr')
    .replace(/(\d+(?:[.,]\d+)?)\s*m²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat metr')
    .replace(/(\d+(?:[.,]\d+)?)\s*m2\b/gi, '$1 kvadrat metr')
    .replace(/(\d+(?:[.,]\d+)?)\s*dm²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat detsimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*dm2\b/gi, '$1 kvadrat detsimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:sm²|cm²)(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat santimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:sm2|cm2)\b/gi, '$1 kvadrat santimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*mm²(?=$|[\s.,!?;:)\]])/gi, '$1 kvadrat millimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*mm2\b/gi, '$1 kvadrat millimetr');

  // Length / mass / volume / time units after numbers
  out = out
    .replace(/(\d+(?:[.,]\d+)?)\s*km\b/gi, '$1 kilometr')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:sm|cm)\b/gi, '$1 santimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*dm\b/gi, '$1 detsimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*mm\b/gi, '$1 millimetr')
    .replace(/(\d+(?:[.,]\d+)?)\s*m\b/g, '$1 metr')
    .replace(/(\d+(?:[.,]\d+)?)\s*kg\b/gi, '$1 kilogramm')
    .replace(/(\d+(?:[.,]\d+)?)\s*g\b/g, '$1 gramm')
    .replace(/(\d+(?:[.,]\d+)?)\s*ml\b/gi, '$1 millilitr')
    .replace(/(\d+(?:[.,]\d+)?)\s*l\b/g, '$1 litr')
    .replace(/(\d+(?:[.,]\d+)?)\s*soat\b/gi, '$1 soat')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:daq|min)\b/gi, '$1 daqiqa')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:sek|s)\b/g, '$1 soniya')
    .replace(/(\d+(?:[.,]\d+)?)\s*UZS\b/gi, '$1 so‘m');

  // Unit names that may precede an operator like "5 metr - 2 metr = 3 metr"
  const UNIT_PATTERN =
    '(?:\\d|kilometr|santimetr|detsimetr|millimetr|metr|kilogramm|gramm|millilitr|litr|soat|daqiqa|soniya|foiz|gradus|so‘m)';

  // Subtraction before fractions so "3/6 - 1/6" keeps its operator cleanly
  out = out
    .replace(/−/g, ' ayiruv ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*-\\s*(?=\\d)`, 'gi'), '$1 ayiruv ')
    .replace(/(\d)\s+[–—]\s+(?=\d)/g, '$1 ayiruv ')
    .replace(/(\d+)\s*[–—]\s*(\d+)/g, '$1 dan $2 gacha');

  // Common fractions written tightly as "surat/maxraj" (e.g., 1/3, 1/6, 2/6, 3/6, 1/2, 5/12)
  // MUST run before replacing remaining "/" operators with "bo‘luv".
  out = out.replace(
    /(?<![\d/])(?<!\d[.,])(\d+)\/(\d+)(?![\d/])(?![.,]\d)/g,
    (match, numStr: string, denomStr: string) => {
      const num = Number(numStr);
      const denom = Number(denomStr);
      if (
        Number.isInteger(num) &&
        Number.isInteger(denom) &&
        denom >= 2 &&
        denom <= 1_000_000 &&
        num >= 0 &&
        num <= 1_000_000
      ) {
        return `${integerToUzbekWords(denom)}dan ${integerToUzbekWords(num)}`;
      }
      return match;
    },
  );

  // Math comparison & operation symbols
  out = out
    .replace(/≠/g, ' teng emas ')
    .replace(/≤/g, ' kichik yoki teng ')
    .replace(/≥/g, ' katta yoki teng ')
    .replace(/±/g, ' plus minus ')
    .replace(/×/g, ' ko‘paytiruv ')
    .replace(/÷/g, ' bo‘luv ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*\\*\\s*(?=\\d)`, 'gi'), '$1 ko‘paytiruv ')
    .replace(/\s+\*\s+/g, ' ko‘paytiruv ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*\\/\\s*(?=\\d)`, 'gi'), '$1 bo‘luv ')
    .replace(/\s+\/\s+/g, ' bo‘luv ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*:\\s*(?=\\d)`, 'gi'), '$1 bo‘luv ')
    .replace(/=/g, ' teng ')
    .replace(/\+/g, ' qo‘shuv ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*<\\s*(?=\\d)`, 'gi'), '$1 kichik ')
    .replace(new RegExp(`(${UNIT_PATTERN})\\s*>\\s*(?=\\d)`, 'gi'), '$1 katta ');

  // Convert remaining standalone numbers (0 .. 1 000 000, integers & decimals) to Uzbek words
  out = convertNumbersToUzbekWords(out);

  // Replace ellipsis with a short natural pause
  out = out.replace(/\.{3,}|…/g, ', ');

  // Remove emojis / decorative symbols that TTS may read awkwardly
  out = out.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ');

  return out;
}

export interface UzbekTtsNormalizeOptions {
  subject?: string;
  lang?: 'uz' | 'en';
}

function isEnglishTtsContext(options?: UzbekTtsNormalizeOptions): boolean {
  if (!options) return false;
  if (options.lang === 'en') return true;
  const subj = (options.subject || '').trim().toLowerCase();
  return subj === 'ingliz_tili' || subj === 'english';
}

export function normalizeUzbekTextForTts(
  raw: string,
  maxLen = 850,
  options?: UzbekTtsNormalizeOptions,
): string {
  if (typeof raw !== 'string') return '';
  const stripped = stripMarkdownAndNoise(raw);
  const transformed = isEnglishTtsContext(options)
    ? stripped
        .replace(/\.{3,}|…/g, ', ')
        .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ')
    : normalizeUzbekApostrophes(normalizeMathAndUnits(stripped));
  const cleaned = transformed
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
