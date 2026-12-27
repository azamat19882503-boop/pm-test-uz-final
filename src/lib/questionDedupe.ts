import type { Question } from '../types.ts';

export const DEFAULT_DEDUPE_THRESHOLD = 0.85;

/** Normalize text to lowercase, unified apostrophes, no punctuation */
export function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC\u02BB`´]/g, "'")
    .replace(/\bo'\s+/g, "o'")
    .replace(/\bg'\s+/g, "g'")
    .replace(/^(?:\d+[.)]\s*|\d+-\s+)/, '')
    .replace(
      /^(?:tanqidiy fikrlash|mantiqiy jadval|mantiq|amaliy mantiqiy vazifa|harakat masalasi|sirli raqamlar|tarozi mantiqi|qonuniyat o'yini|bo'linish siri|qog'oz va qaychi|soat jumbog'i|zina masalasi|critical reading|story reading|reading|vocabulary in context|vocabulary|grammar puzzle|grammar & logic|word detective|logic in english|practical english|mini-writing|present simple|complete|\d+-hafta sinovi)\s*[:—-]\s*/i,
      '',
    )
    .replace(/[^a-z0-9'\u0400-\u04FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCharTrigrams(str: string): Set<string> {
  const compact = str.replace(/\s+/g, '');
  const padded = `  ${compact}  `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/** Returns similarity in [0, 1] using whitespace-stripped lowercase Dice trigrams + token overlap */
export function computePromptSimilarity(normA: string, normB: string, trigA?: Set<string>): number {
  if (!normA || !normB) return 0;
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (!compactA || !compactB) return 0;
  if (compactA === compactB) return 1;

  const minLen = Math.min(compactA.length, compactB.length);
  const maxLen = Math.max(compactA.length, compactB.length);
  if (maxLen === 0 || minLen / maxLen < 0.68) return 0;

  const setA = trigA || buildCharTrigrams(compactA);
  const setB = buildCharTrigrams(compactB);
  let overlap = 0;
  for (const g of setA) {
    if (setB.has(g)) overlap++;
  }
  const dice = (2 * overlap) / (setA.size + setB.size || 1);

  if (dice < 0.72) return dice;

  const tokensA = new Set(normA.split(' ').filter(Boolean));
  const tokensB = new Set(normB.split(' ').filter(Boolean));
  let tokOverlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) tokOverlap++;
  }
  const tokDice = (2 * tokOverlap) / (tokensA.size + tokensB.size || 1);

  return Math.max(dice, dice * 0.7 + tokDice * 0.3);
}

function scoreQuestionKeeper(q: Partial<Question>): number {
  let score = 0;
  if ((q.totalAttempts || 0) > 0) score += 20;
  if (q.imageSvg || q.imageDataUrl) score += 10;
  if (q.optionSvgs?.some(Boolean) || q.optionImages?.some(Boolean)) score += 6;
  if (q.status === 'published') score += 4;
  if (q.explanation) score += Math.min(4, Math.floor(q.explanation.length / 80));
  if (q.id && /_s[123]w\d+_/.test(q.id)) score += 2;
  return score;
}

function extractNumericSignature(normPrompt: string): string {
  const numWords: Record<string, string> = {
    bir: '1',
    ikki: '2',
    uch: '3',
    "to'rt": '4',
    besh: '5',
    olti: '6',
    yetti: '7',
    sakkiz: '8',
    "to'qqiz": '9',
    "o'n": '10',
  };
  const tokens = normPrompt.split(' ').filter(Boolean);
  const nums: string[] = [];
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      nums.push(tok);
    } else if (numWords[tok]) {
      nums.push(numWords[tok]);
    }
  }
  return nums.join('|');
}

function areOptionsClearlyDistinct(
  optsA?: readonly string[],
  optsB?: readonly string[],
): boolean {
  if (!optsA?.length || !optsB?.length) return false;
  const setA = new Set(optsA.map(normalizeForCompare).filter(Boolean));
  const setB = new Set(optsB.map(normalizeForCompare).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return false;
  for (const o of setA) {
    if (setB.has(o)) return false;
  }
  return true;
}

function isDuplicateQuestionPair(
  a: { norm: string; trigrams: Set<string>; numSig: string; options?: readonly string[] },
  b: { norm: string; trigrams: Set<string>; numSig: string; options?: readonly string[] },
  threshold: number,
): boolean {
  if (computePromptSimilarity(a.norm, b.norm, a.trigrams) < threshold) {
    return false;
  }
  if (a.numSig !== b.numSig) {
    return false;
  }
  if (areOptionsClearlyDistinct(a.options, b.options)) {
    return false;
  }
  return true;
}

/** Finds all duplicate groups (>= threshold similarity) and selects 1 best keeper per group */
export function findDuplicateQuestionGroups(
  questions: Question[],
  threshold = DEFAULT_DEDUPE_THRESHOLD,
): { keepIds: string[]; deleteIds: string[]; groupCount: number } {
  interface IndexedItem {
    q: Question;
    norm: string;
    trigrams: Set<string>;
    numSig: string;
    options?: readonly string[];
    score: number;
  }

  const kept: IndexedItem[] = [];
  const deleteIds: string[] = [];
  const matchedKeptIds = new Set<string>();

  for (const q of questions) {
    const norm = normalizeForCompare(q.prompt);
    const trigrams = buildCharTrigrams(norm);
    const numSig = extractNumericSignature(norm);
    const score = scoreQuestionKeeper(q);
    const currentItem: IndexedItem = { q, norm, trigrams, numSig, options: q.options, score };

    let matchIdx = -1;
    for (let i = 0; i < kept.length; i++) {
      if (isDuplicateQuestionPair(currentItem, kept[i], threshold)) {
        matchIdx = i;
        break;
      }
    }

    if (matchIdx === -1) {
      kept.push(currentItem);
    } else {
      const existing = kept[matchIdx];
      if (score > existing.score) {
        deleteIds.push(existing.q.id);
        matchedKeptIds.add(q.id);
        kept[matchIdx] = currentItem;
      } else {
        deleteIds.push(q.id);
        matchedKeptIds.add(existing.q.id);
      }
    }
  }

  return {
    keepIds: kept.map((k) => k.q.id),
    deleteIds,
    groupCount: matchedKeptIds.size,
  };
}

/** Deduplicates incoming items against existing DB questions and within the incoming batch itself */
export function deduplicateIncomingQuestions<
  T extends { id: string; prompt: string; options?: readonly string[] },
>(
  incoming: T[],
  existing: Question[],
  threshold = DEFAULT_DEDUPE_THRESHOLD,
): {
  uniqueIncoming: T[];
  skippedDuplicates: number;
  deleteExistingIds: string[];
} {
  const existingDedup = findDuplicateQuestionGroups(existing, threshold);
  const deleteSet = new Set(existingDedup.deleteIds);

  const keptIndex = existing
    .filter((q) => !deleteSet.has(q.id))
    .map((q) => {
      const norm = normalizeForCompare(q.prompt);
      return {
        norm,
        trigrams: buildCharTrigrams(norm),
        numSig: extractNumericSignature(norm),
        options: q.options as readonly string[] | undefined,
      };
    });

  const uniqueIncoming: T[] = [];
  let skippedDuplicates = 0;

  for (const item of incoming) {
    const norm = normalizeForCompare(item.prompt);
    const entry = {
      norm,
      trigrams: buildCharTrigrams(norm),
      numSig: extractNumericSignature(norm),
      options: item.options,
    };
    let isDup = false;
    for (const ref of keptIndex) {
      if (isDuplicateQuestionPair(entry, ref, threshold)) {
        isDup = true;
        break;
      }
    }
    if (isDup) {
      skippedDuplicates += 1;
    } else {
      uniqueIncoming.push(item);
      keptIndex.push(entry);
    }
  }

  return {
    uniqueIncoming,
    skippedDuplicates,
    deleteExistingIds: existingDedup.deleteIds,
  };
}
