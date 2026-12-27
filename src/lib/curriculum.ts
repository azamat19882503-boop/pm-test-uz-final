import type {
  Difficulty,
  GradeLevel,
  Question,
  SkillDomain,
  Subject,
  UserGrade,
} from '../types.ts';

export type StageNumber = 1 | 2 | 3;
export type ExamFocus = 'foundation' | 'exam_stage_1' | 'exam_stage_2';

export interface StageDefinition {
  stage: StageNumber;
  title: string;
  subtitle: string;
  description: string;
  weekStart: number;
  weekEnd: number;
  months: number[];
}

export interface MonthDefinition {
  month: number;
  stage: StageNumber;
  title: string;
  subtitle: string;
  weekStart: number;
  weekEnd: number;
  mockWeek: number;
}

export type SessionSectionFilter =
  | 'all'
  | 'stage_1'
  | 'stage_2'
  | 'stage_3'
  | 'free'
  | 'mock'
  | 'final_mock'
  | 'extra';

export interface DifficultyDistribution {
  oson: number;
  orta: number;
  qiyin: number;
}

export interface GradeCurriculumProfile {
  grade: UserGrade;
  title: string;
  shortLabel: string;
  description: string;
  recommendedStage: StageNumber;
  focusDomains: SkillDomain[];
  /** Number of consecutive correct answers required before stepping difficulty up */
  streakToLevelUp: Record<StageNumber, number>;
  /** Number of consecutive wrong answers before gently stepping difficulty down */
  streakToLevelDown: number;
  /** Target difficulty proportions by preparation stage (sum = 1) */
  difficultyByStage: Record<StageNumber, DifficultyDistribution>;
  /** Target domain proportions by preparation stage (sum = 1) */
  domainWeightsByStage: Record<StageNumber, Record<SkillDomain, number>>;
  /** Topic/prompt keyword hints prioritized for this grade */
  preferredKeywords: string[];
  /** Whether tough Stage-2 PM exam items should be held back in Stage 1 */
  holdBackHardExamItemsInStage1: boolean;
}

export interface AdaptiveDifficultyState {
  grade: UserGrade;
  stage: StageNumber;
  currentDifficulty: Difficulty;
  /** Fine-grained adaptive rung: 0 (3-sinf oson) .. 4 (PM 2-bosqich qiyin) */
  levelIndex: number;
  consecutiveCorrect: number;
  consecutiveWrong: number;
  highestDifficultyReached: Difficulty;
  totalAnswered: number;
  totalCorrect: number;
}

export interface LearnerMatchOptions {
  grade: UserGrade;
  stage?: StageNumber;
  targetDifficulty?: Difficulty;
  consecutiveCorrect?: number;
  consecutiveWrong?: number;
  excludeIds?: ReadonlySet<string> | readonly string[];
  prioritizeWrongIds?: ReadonlySet<string> | readonly string[];
}

export interface AdaptiveSelectionOptions {
  grade: UserGrade;
  stage?: StageNumber;
  count: number;
  subject?: Subject | 'all' | 'aralash';
  section?: SessionSectionFilter;
  month?: number | 'all';
  week?: number | 'all';
  currentDifficulty?: Difficulty;
  consecutiveCorrect?: number;
  consecutiveWrong?: number;
  excludeIds?: ReadonlySet<string> | readonly string[];
  prioritizeWrongIds?: ReadonlySet<string> | readonly string[];
  /** Order selected questions from warm-up to harder stretch items */
  progressiveOrder?: boolean;
}

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['oson', 'orta', 'qiyin'] as const;

export const ADAPTIVE_LEVEL_LABELS: readonly string[] = [
  'Boshlang‘ich poydevor',
  'Asosiy ko‘nikma',
  'O‘rta daraja',
  'PM 1-bosqich standarti',
  'PM 2-bosqich / Olimpiada',
] as const;

export const MOCK_WEEKS = [4, 8, 12, 16, 20, 24, 28, 32, 33, 34, 35, 36] as const;

export const STAGE_DEFINITIONS: StageDefinition[] = [
  {
    stage: 1,
    title: '1-bosqich: Boshlangʻich tayyorgarlik',
    subtitle: '1–3-oylar · 1–12-haftalar',
    description:
      "Hisoblash asoslari, mantiqiy ketma-ketliklar, ingliz tili qoidalari va matnni oʻqib tushunish.",
    weekStart: 1,
    weekEnd: 12,
    months: [1, 2, 3],
  },
  {
    stage: 2,
    title: '2-bosqich: Chuqurlashtirish',
    subtitle: '4–6-oylar · 13–24-haftalar',
    description:
      "Cambridge Assessment darajasidagi foiz, tezlik, harakat, ehtimollik va mantiqiy fikrlash masalalari.",
    weekStart: 13,
    weekEnd: 24,
    months: [4, 5, 6],
  },
  {
    stage: 3,
    title: '3-bosqich: Yakuniy sinovlar',
    subtitle: '7–9-oylar · 25–36-haftalar',
    description:
      "Haqiqiy imtihon murakkabligidagi haftalik sinov imtihonlari, tezkor mashqlar va yakuniy to‘plam.",
    weekStart: 25,
    weekEnd: 36,
    months: [7, 8, 9],
  },
];

export const MONTH_DEFINITIONS: MonthDefinition[] = [
  { month: 1, stage: 1, title: '1-oy', subtitle: 'Boshlang‘ich poydevor', weekStart: 1, weekEnd: 4, mockWeek: 4 },
  { month: 2, stage: 1, title: '2-oy', subtitle: 'Sonlar va asosiy mantiq', weekStart: 5, weekEnd: 8, mockWeek: 8 },
  { month: 3, stage: 1, title: '3-oy', subtitle: '1-bosqich yakuni', weekStart: 9, weekEnd: 12, mockWeek: 12 },
  { month: 4, stage: 2, title: '4-oy', subtitle: 'Cambridge boshlang‘ich', weekStart: 13, weekEnd: 16, mockWeek: 16 },
  { month: 5, stage: 2, title: '5-oy', subtitle: 'Murakkab masalalar', weekStart: 17, weekEnd: 20, mockWeek: 20 },
  { month: 6, stage: 2, title: '6-oy', subtitle: '2-bosqich yakuni', weekStart: 21, weekEnd: 24, mockWeek: 24 },
  { month: 7, stage: 3, title: '7-oy', subtitle: 'Yakuniy imtihonga tayyorgarlik', weekStart: 25, weekEnd: 28, mockWeek: 28 },
  { month: 8, stage: 3, title: '8-oy', subtitle: 'Haftalik sinov imtihonlari', weekStart: 29, weekEnd: 32, mockWeek: 32 },
  { month: 9, stage: 3, title: '9-oy', subtitle: 'Yakuniy imtihon va Super-Blits', weekStart: 33, weekEnd: 36, mockWeek: 36 },
];

export const GRADE_CURRICULUM_PROFILES: Record<UserGrade, GradeCurriculumProfile> = {
  '3-sinf': {
    grade: '3-sinf',
    title: '3-sinf: Poydevor va boshlang‘ich fikrlash',
    shortLabel: '3-sinf · Asosiy',
    description:
      'Boshlang‘ich mantiqiy fikrlash, asosiy arifmetika, sonli ketma-ketliklar va sodda ingliz tili matnlariga urg‘u berilgan bosqichma-bosqich dastur.',
    recommendedStage: 1,
    focusDomains: ['matematika', 'critical_thinking', 'ingliz_tili'],
    streakToLevelUp: { 1: 3, 2: 2, 3: 2 },
    streakToLevelDown: 2,
    difficultyByStage: {
      1: { oson: 0.7, orta: 0.25, qiyin: 0.05 },
      2: { oson: 0.45, orta: 0.45, qiyin: 0.1 },
      3: { oson: 0.25, orta: 0.55, qiyin: 0.2 },
    },
    domainWeightsByStage: {
      1: { matematika: 0.4, critical_thinking: 0.25, problem_solving: 0.05, ingliz_tili: 0.3 },
      2: { matematika: 0.35, critical_thinking: 0.25, problem_solving: 0.15, ingliz_tili: 0.25 },
      3: { matematika: 0.3, critical_thinking: 0.25, problem_solving: 0.2, ingliz_tili: 0.25 },
    },
    preferredKeywords: [
      'qo‘shish',
      'ayirish',
      'ko‘paytirish',
      'bo‘lish',
      'sonlar',
      'tarkibi',
      'yaxlitlash',
      'tezkor hisob',
      'perimetr',
      'yuza',
      'ortiqcha',
      'ketma-ketlik',
      'qonuniyat',
      'present simple',
      'vocabulary',
      'so‘z boyligi',
      'oila',
      'kun tartibi',
      'rang',
      'hayvon',
      'maktab',
      'reading',
      'matnni tushunish',
    ],
    holdBackHardExamItemsInStage1: true,
  },
  '4-sinf': {
    grade: '4-sinf',
    title: '4-sinf: Prezident maktabi 1- va 2-bosqich standarti',
    shortLabel: '4-sinf · Imtihon',
    description:
      'Haqiqiy Prezident maktabi 1- va 2-bosqich imtihoni standartidagi murakkabroq muammoli masalalar (Problem Solving), tanqidiy fikrlash (Critical Thinking) va tahliliy ingliz tili savollari.',
    recommendedStage: 2,
    focusDomains: ['problem_solving', 'critical_thinking', 'matematika', 'ingliz_tili'],
    streakToLevelUp: { 1: 2, 2: 2, 3: 2 },
    streakToLevelDown: 2,
    difficultyByStage: {
      1: { oson: 0.35, orta: 0.5, qiyin: 0.15 },
      2: { oson: 0.15, orta: 0.45, qiyin: 0.4 },
      3: { oson: 0.1, orta: 0.35, qiyin: 0.55 },
    },
    domainWeightsByStage: {
      1: { matematika: 0.25, critical_thinking: 0.25, problem_solving: 0.25, ingliz_tili: 0.25 },
      2: { matematika: 0.2, critical_thinking: 0.3, problem_solving: 0.3, ingliz_tili: 0.2 },
      3: { matematika: 0.15, critical_thinking: 0.32, problem_solving: 0.35, ingliz_tili: 0.18 },
    },
    preferredKeywords: [
      'problem solving',
      'muammoli',
      'critical thinking',
      'tanqidiy',
      'rostgo‘y',
      'yolg‘onchi',
      'venn',
      'eyler',
      'kombinatorika',
      'ehtimollik',
      'foiz',
      'nisbat',
      'tezlik',
      'harakat',
      'uchrashuv',
      'quvib yetish',
      'turnir',
      'yosh',
      'grafik',
      'diagramma',
      'kub',
      'fazoviy',
      'shart',
      'kamida',
      'eng ko‘p',
      'tenglama',
      'daraxt',
      'inference',
      'sentence logic',
      'past simple',
      'future',
      'comparative',
      'modal',
    ],
    holdBackHardExamItemsInStage1: false,
  },
};

const PROBLEM_SOLVING_KEYWORDS = [
  'problem solving',
  'muammoli',
  'kombinatorika',
  'ehtimollik',
  'turnir',
  'qo‘l siq',
  'qol siq',
  'yosh',
  'harakat',
  'tezlik',
  'masofa',
  'uchrashuv',
  'quvib',
  'fazoviy',
  'kub',
  'yoyilma',
  'shisha',
  'idish',
  'daraxt usuli',
  'ish unimdorligi',
  'mehnat',
  'foiz',
  'nisbat',
  'eng kam',
  'eng ko‘p',
  'kamida',
  'qancha usul',
  'necha xil',
  'tenglama',
  'vaqt',
  'soat',
  'kalendar',
  'jadval',
  'diagramma',
  'grafik',
];

const CRITICAL_THINKING_KEYWORDS = [
  'critical thinking',
  'tanqidiy',
  'rostgo‘y',
  'rostgoy',
  'yolg‘onchi',
  'yolgonchi',
  'eyler',
  'venn',
  'xulosa',
  'isbot',
  'faraz',
  'mantiqiy shart',
  'to‘g‘ri fikr',
  'noto‘g‘ri fikr',
  'faqat bittasi',
  'taqqoslash',
  'tarozi',
  'qalbaki',
  'tanga',
  'shifr',
  'kodlash',
  'matritsa',
  'qonuniyat',
  'ketma-ketlik',
  'ortiqcha',
  'analogiya',
  'tartib',
  'joylashuv',
];

const SIMPLE_ENGLISH_KEYWORDS = [
  'present simple',
  'vocabulary',
  'so‘z boyligi',
  'oila',
  'kun tartibi',
  'rang',
  'sonlar',
  'hayvon',
  'maktab',
  'to be',
  'can',
  'there is',
  'plural',
  'ko‘plik',
  'preposition',
  'predlog',
  'article',
  'artikl',
  'reading',
  'matnni tushunish',
];

const SIMPLE_MATH_KEYWORDS = [
  'qo‘shish',
  'ayirish',
  'ko‘paytirish',
  'bo‘lish',
  'sonlar tarkibi',
  'tezkor hisob',
  'qulay usul',
  'yaxlitlash',
  'taqqoslash',
  'perimetr',
  'yuza',
  'xona',
  'juft',
  'toq',
  'rim raqam',
  'o‘lchov',
  'uzunlik',
  'massa',
];

function getNormalizedText(q: Question): string {
  return `${q.topic} ${q.prompt}`.toLowerCase();
}

function countKeywordHits(haystack: string, keywords: readonly string[]): number {
  let hits = 0;
  for (const kw of keywords) {
    if (haystack.includes(kw)) hits += 1;
  }
  return hits;
}

export function getGradeCurriculumProfile(grade: UserGrade): GradeCurriculumProfile {
  return GRADE_CURRICULUM_PROFILES[grade];
}

export function getGradeDifficultyDistribution(
  grade: UserGrade,
  stage: StageNumber,
): DifficultyDistribution {
  return GRADE_CURRICULUM_PROFILES[grade].difficultyByStage[stage];
}

export function getGradeDomainWeights(
  grade: UserGrade,
  stage: StageNumber,
): Record<SkillDomain, number> {
  return GRADE_CURRICULUM_PROFILES[grade].domainWeightsByStage[stage];
}

export function getDifficultyRank(difficulty: Difficulty): 0 | 1 | 2 {
  if (difficulty === 'oson') return 0;
  if (difficulty === 'orta') return 1;
  return 2;
}

export function getDifficultyByRank(rank: number): Difficulty {
  const clamped = Math.max(0, Math.min(2, Math.round(rank)));
  return DIFFICULTY_ORDER[clamped];
}

export function getAdaptiveLevelLabel(levelIndex: number): string {
  const clamped = Math.max(0, Math.min(ADAPTIVE_LEVEL_LABELS.length - 1, Math.round(levelIndex)));
  return ADAPTIVE_LEVEL_LABELS[clamped];
}

function difficultyFromLevelIndex(levelIndex: number): Difficulty {
  if (levelIndex <= 1) return 'oson';
  if (levelIndex <= 2) return 'orta';
  return 'qiyin';
}

function baseLevelIndexFor(grade: UserGrade, stage: StageNumber): number {
  if (grade === '3-sinf') {
    if (stage === 1) return 0;
    if (stage === 2) return 1;
    return 2;
  }
  // 4-sinf starts higher and scales up to true PM Stage 2 exam difficulty
  if (stage === 1) return 1;
  if (stage === 2) return 2;
  return 3;
}

/**
 * Infers the primary skill domain for a question, aligned with `SkillDomain`.
 */
export function inferQuestionDomain(q: Question): SkillDomain {
  if (q.domain) return q.domain;
  if (q.subject === 'ingliz_tili') return 'ingliz_tili';

  const text = getNormalizedText(q);
  const psHits = countKeywordHits(text, PROBLEM_SOLVING_KEYWORDS);
  const ctHits = countKeywordHits(text, CRITICAL_THINKING_KEYWORDS);

  if (q.subject === 'mantiq') {
    if (psHits > ctHits) return 'problem_solving';
    return 'critical_thinking';
  }

  // matematika: separate pure arithmetic/geometry basics from multi-step problem solving
  if (psHits >= 1 && (q.difficulty !== 'oson' || getQuestionStage(q.week) >= 2)) {
    return 'problem_solving';
  }
  if (ctHits >= 2) {
    return 'critical_thinking';
  }
  return 'matematika';
}

/**
 * Classifies whether a question fits foundational 3-sinf practice,
 * Presidential School Stage 1, or Presidential School Stage 2 standards.
 */
export function inferQuestionExamFocus(q: Question): ExamFocus {
  const stage = getQuestionStage(q.week);
  const domain = inferQuestionDomain(q);

  if (
    q.difficulty === 'qiyin' ||
    stage === 3 ||
    (q.grade === '4-sinf' && (domain === 'problem_solving' || domain === 'critical_thinking') && stage >= 2)
  ) {
    return 'exam_stage_2';
  }

  if (
    stage === 2 ||
    q.difficulty === 'orta' ||
    q.grade === '4-sinf' ||
    domain === 'problem_solving'
  ) {
    return 'exam_stage_1';
  }

  return 'foundation';
}

/**
 * Checks whether a question matches a student's grade without starving 3-sinf
 * (since shared `3-4-sinf` questions make up the majority of the starter bank).
 */
export function isQuestionSuitableForGrade(
  q: Question,
  grade: UserGrade,
  stage: StageNumber = 1,
): boolean {
  if (grade === '4-sinf') {
    // 4-sinf students can access all questions; very basic 3-sinf-only items are deprioritized in scoring
    return q.grade === '4-sinf' || q.grade === '3-4-sinf' || stage === 1;
  }

  // 3-sinf students
  if (q.grade === '3-sinf' || q.grade === '3-4-sinf') return true;
  if (q.grade === '4-sinf') {
    const profile = GRADE_CURRICULUM_PROFILES['3-sinf'];
    if (profile.holdBackHardExamItemsInStage1 && stage === 1 && q.difficulty === 'qiyin') {
      return false;
    }
    return stage >= 2 || q.difficulty === 'oson';
  }
  return true;
}

export function getQuestionStage(week: number): StageNumber {
  if (week <= 12) return 1;
  if (week <= 24) return 2;
  return 3;
}

export function getQuestionMonth(week: number): number {
  return Math.min(9, Math.max(1, Math.ceil(week / 4)));
}

export function isExtraQuestion(q: Question): boolean {
  return !/_s[123]w\d+_/.test(q.id);
}

export function isMockWeek(week: number): boolean {
  return (MOCK_WEEKS as readonly number[]).includes(week);
}

export function isFinalMockWeek(week: number): boolean {
  return week >= 33 && week <= 36;
}

export function getQuestionCategoryLabel(q: Question): string {
  if (isExtraQuestion(q)) return 'Qo‘shimcha';
  if (isFinalMockWeek(q.week)) return 'Yakuniy imtihon';
  if (isMockWeek(q.week)) return 'Oylik test';
  return 'Haftalik';
}

/**
 * Initializes adaptive difficulty tracking for a student based on grade and prep stage.
 */
export function createInitialAdaptiveState(
  grade: UserGrade,
  stage?: StageNumber,
): AdaptiveDifficultyState {
  const effectiveStage = stage ?? GRADE_CURRICULUM_PROFILES[grade].recommendedStage;
  const levelIndex = baseLevelIndexFor(grade, effectiveStage);
  const currentDifficulty = difficultyFromLevelIndex(levelIndex);
  return {
    grade,
    stage: effectiveStage,
    currentDifficulty,
    levelIndex,
    consecutiveCorrect: 0,
    consecutiveWrong: 0,
    highestDifficultyReached: currentDifficulty,
    totalAnswered: 0,
    totalCorrect: 0,
  };
}

/**
 * Updates adaptive difficulty state after each answered question.
 * Difficulty climbs gradually on consecutive correct answers and softens gently
 * after consecutive mistakes so learners stay challenged without frustration.
 */
export function advanceAdaptiveDifficulty(
  state: AdaptiveDifficultyState,
  isCorrect: boolean,
): AdaptiveDifficultyState {
  const profile = GRADE_CURRICULUM_PROFILES[state.grade];
  const upThreshold = profile.streakToLevelUp[state.stage];
  const downThreshold = profile.streakToLevelDown;
  const minLevel = state.grade === '4-sinf' && state.stage >= 2 ? 1 : 0;
  const maxLevel = state.grade === '3-sinf' && state.stage === 1 ? 3 : 4;

  let nextLevel = state.levelIndex;
  let consecutiveCorrect = isCorrect ? state.consecutiveCorrect + 1 : 0;
  let consecutiveWrong = isCorrect ? 0 : state.consecutiveWrong + 1;

  if (isCorrect && consecutiveCorrect >= upThreshold) {
    if (nextLevel < maxLevel) {
      nextLevel += 1;
    }
    consecutiveCorrect = 0;
  } else if (!isCorrect && consecutiveWrong >= downThreshold) {
    if (nextLevel > minLevel) {
      nextLevel -= 1;
    }
    consecutiveWrong = 0;
  }

  const nextDifficulty = difficultyFromLevelIndex(nextLevel);
  const highestDifficultyReached =
    getDifficultyRank(nextDifficulty) > getDifficultyRank(state.highestDifficultyReached)
      ? nextDifficulty
      : state.highestDifficultyReached;

  return {
    ...state,
    levelIndex: nextLevel,
    currentDifficulty: nextDifficulty,
    consecutiveCorrect,
    consecutiveWrong,
    highestDifficultyReached,
    totalAnswered: state.totalAnswered + 1,
    totalCorrect: state.totalCorrect + (isCorrect ? 1 : 0),
  };
}

/**
 * Computes the recommended target difficulty from current streak counts.
 */
export function getNextAdaptiveDifficulty(
  grade: UserGrade,
  stage: StageNumber,
  consecutiveCorrect: number,
  consecutiveWrong = 0,
  baseDifficulty?: Difficulty,
): Difficulty {
  const profile = GRADE_CURRICULUM_PROFILES[grade];
  const upThreshold = profile.streakToLevelUp[stage];
  const downThreshold = profile.streakToLevelDown;

  const baseIdx = baseDifficulty
    ? baseDifficulty === 'oson'
      ? 1
      : baseDifficulty === 'orta'
        ? 2
        : 3
    : baseLevelIndexFor(grade, stage);

  const stepsUp = Math.floor(Math.max(0, consecutiveCorrect) / upThreshold);
  const stepsDown = Math.floor(Math.max(0, consecutiveWrong) / downThreshold);
  const minLevel = grade === '4-sinf' && stage >= 2 ? 1 : 0;
  const maxLevel = grade === '3-sinf' && stage === 1 ? 3 : 4;
  const finalLevel = Math.max(minLevel, Math.min(maxLevel, baseIdx + stepsUp - stepsDown));

  return difficultyFromLevelIndex(finalLevel);
}

/**
 * Scores a candidate question for a specific student's grade, stage, and adaptive streak.
 * Higher score means better pedagogical fit.
 */
export function scoreQuestionForLearner(q: Question, opts: LearnerMatchOptions): number {
  const profile = GRADE_CURRICULUM_PROFILES[opts.grade];
  const stage = opts.stage ?? profile.recommendedStage;
  const targetDifficulty =
    opts.targetDifficulty ??
    getNextAdaptiveDifficulty(opts.grade, stage, opts.consecutiveCorrect ?? 0, opts.consecutiveWrong ?? 0);

  const text = getNormalizedText(q);
  const domain = inferQuestionDomain(q);
  const examFocus = inferQuestionExamFocus(q);
  const qStage = getQuestionStage(q.week);

  let score = 0;

  // 1. Difficulty alignment with adaptive target (strongest signal)
  const diffGap = Math.abs(getDifficultyRank(q.difficulty) - getDifficultyRank(targetDifficulty));
  if (diffGap === 0) score += 40;
  else if (diffGap === 1) score += 18;
  else score -= 18;

  // 2. Grade & exam-standard alignment
  if (opts.grade === '3-sinf') {
    if (q.grade === '3-sinf') score += 28;
    else if (q.grade === '3-4-sinf') score += 18;
    else if (q.grade === '4-sinf') score += stage >= 2 ? 4 : -22;

    if (domain === 'matematika' || domain === 'critical_thinking') score += 12;
    if (q.subject === 'ingliz_tili') {
      const simpleEngHits = countKeywordHits(text, SIMPLE_ENGLISH_KEYWORDS);
      score += Math.min(18, simpleEngHits * 6) + (q.prompt.length <= 240 ? 8 : -6);
    }
    if (q.subject === 'matematika') {
      score += Math.min(16, countKeywordHits(text, SIMPLE_MATH_KEYWORDS) * 5);
    }
    if (examFocus === 'foundation') score += 16;
    else if (examFocus === 'exam_stage_2' && stage === 1) score -= 20;
  } else {
    // 4-sinf: emphasize real Presidential School Stage 1 & 2 Problem Solving + Critical Thinking
    if (q.grade === '4-sinf') score += 24;
    else if (q.grade === '3-4-sinf') score += 10;
    else score -= 14;

    if (domain === 'problem_solving') score += stage >= 2 ? 24 : 16;
    else if (domain === 'critical_thinking') score += stage >= 2 ? 22 : 14;
    else if (q.subject === 'ingliz_tili' && q.difficulty !== 'oson') score += 10;

    if (examFocus === 'exam_stage_2') score += stage >= 2 ? 20 : 8;
    else if (examFocus === 'exam_stage_1') score += 12;
    else if (stage >= 2) score -= 10;

    if (isMockWeek(q.week) || isFinalMockWeek(q.week)) score += 6;
  }

  // 3. Stage alignment
  const stageGap = Math.abs(qStage - stage);
  if (stageGap === 0) score += 16;
  else if (stageGap === 1) score += 6;
  else score -= 8;

  // 4. Preferred topic keywords bonus
  score += Math.min(15, countKeywordHits(text, profile.preferredKeywords) * 3);

  // 5. Domain priority bonus from grade/stage weights
  const domainWeight = profile.domainWeightsByStage[stage][domain] ?? 0.25;
  score += Math.round(domainWeight * 20);

  // 6. Spaced review & freshness
  if (opts.prioritizeWrongIds) {
    const isWrong = Array.isArray(opts.prioritizeWrongIds)
      ? opts.prioritizeWrongIds.includes(q.id)
      : (opts.prioritizeWrongIds as ReadonlySet<string>).has(q.id);
    if (isWrong) score += 14;
  }
  if (opts.excludeIds) {
    const isExcluded = Array.isArray(opts.excludeIds)
      ? opts.excludeIds.includes(q.id)
      : (opts.excludeIds as ReadonlySet<string>).has(q.id);
    if (isExcluded) score -= 45;
  }

  return score;
}

function getAdaptiveDifficultyQuotas(
  grade: UserGrade,
  stage: StageNumber,
  count: number,
  consecutiveCorrect: number,
  consecutiveWrong: number,
): Record<Difficulty, number> {
  const base = GRADE_CURRICULUM_PROFILES[grade].difficultyByStage[stage];
  const profile = GRADE_CURRICULUM_PROFILES[grade];
  const upSteps = Math.floor(Math.max(0, consecutiveCorrect) / profile.streakToLevelUp[stage]);
  const downSteps = Math.floor(Math.max(0, consecutiveWrong) / profile.streakToLevelDown);
  const shift = Math.max(-2, Math.min(3, upSteps - downSteps));

  let oson = base.oson;
  let orta = base.orta;
  let qiyin = base.qiyin;

  if (shift > 0) {
    const boost = Math.min(0.45, shift * 0.15);
    const takeFromOson = Math.min(oson, boost * 0.7);
    const takeFromOrta = Math.min(orta * 0.5, boost - takeFromOson * 0.4);
    oson = Math.max(0, oson - takeFromOson);
    orta = Math.max(0.1, orta + takeFromOson * 0.4 - takeFromOrta);
    qiyin = Math.min(0.85, qiyin + takeFromOson * 0.6 + takeFromOrta);
  } else if (shift < 0) {
    const ease = Math.min(0.45, Math.abs(shift) * 0.15);
    const takeFromQiyin = Math.min(qiyin, ease * 0.7);
    const takeFromOrta = Math.min(orta * 0.4, ease - takeFromQiyin * 0.5);
    qiyin = Math.max(0, qiyin - takeFromQiyin);
    orta = Math.max(0.1, orta + takeFromQiyin * 0.4 - takeFromOrta);
    oson = Math.min(0.85, oson + takeFromQiyin * 0.6 + takeFromOrta);
  }

  const total = oson + orta + qiyin || 1;
  const qOson = Math.round((oson / total) * count);
  const qQiyin = Math.round((qiyin / total) * count);
  const qOrta = Math.max(0, count - qOson - qQiyin);

  return {
    oson: qOson,
    orta: qOrta,
    qiyin: qQiyin,
  };
}

/**
 * Selects a balanced, grade-appropriate, adaptively escalating batch of questions.
 * - 3-sinf receives foundational arithmetic, introductory logic, and simple English texts.
 * - 4-sinf receives a higher share of PM Stage 1 & 2 Problem Solving and Critical Thinking.
 * - Consecutive correct answers progressively elevate target difficulty within the batch.
 */
export function selectAdaptiveCurriculumQuestions(
  questions: Question[],
  options: AdaptiveSelectionOptions,
): Question[] {
  const count = Math.max(0, Math.floor(options.count));
  if (count === 0 || questions.length === 0) return [];

  const profile = GRADE_CURRICULUM_PROFILES[options.grade];
  const stage = options.stage ?? profile.recommendedStage;

  // Pre-filter by requested curriculum slice (subject / section / month / week)
  const scoped = filterQuestionsByCurriculum(questions, {
    subject: options.subject,
    section: options.section,
    month: options.month,
    week: options.week,
  });

  const basePool = scoped.length > 0 ? scoped : questions;
  const gradePool = basePool.filter((q) => isQuestionSuitableForGrade(q, options.grade, stage));
  const pool = gradePool.length >= Math.min(count, 3) ? gradePool : basePool;

  const targetDiff = getNextAdaptiveDifficulty(
    options.grade,
    stage,
    options.consecutiveCorrect ?? 0,
    options.consecutiveWrong ?? 0,
    options.currentDifficulty,
  );

  // Deduplicate pool by id and compute learner match scores
  const seenIds = new Set<string>();
  const scored: Array<{ q: Question; score: number; domain: SkillDomain; diffRank: number }> = [];
  for (const q of pool) {
    if (seenIds.has(q.id)) continue;
    seenIds.add(q.id);
    scored.push({
      q,
      score: scoreQuestionForLearner(q, {
        grade: options.grade,
        stage,
        targetDifficulty: targetDiff,
        consecutiveCorrect: options.consecutiveCorrect,
        consecutiveWrong: options.consecutiveWrong,
        excludeIds: options.excludeIds,
        prioritizeWrongIds: options.prioritizeWrongIds,
      }),
      domain: inferQuestionDomain(q),
      diffRank: getDifficultyRank(q.difficulty),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.diffRank - b.diffRank);

  // Balance both domain focus (grade/stage) and adaptive difficulty distribution
  const shouldBalanceDomains =
    !options.subject || options.subject === 'all' || options.subject === 'aralash';

  const diffQuotas = getAdaptiveDifficultyQuotas(
    options.grade,
    stage,
    count,
    options.consecutiveCorrect ?? 0,
    options.consecutiveWrong ?? 0,
  );
  const diffCounts: Record<Difficulty, number> = { oson: 0, orta: 0, qiyin: 0 };

  const selected: typeof scored = [];
  const pickedIds = new Set<string>();

  if (shouldBalanceDomains) {
    const weights = profile.domainWeightsByStage[stage];
    const domains: SkillDomain[] = ['problem_solving', 'critical_thinking', 'matematika', 'ingliz_tili'];
    const domainQuotas: Record<SkillDomain, number> = {
      matematika: Math.round(count * weights.matematika),
      critical_thinking: Math.round(count * weights.critical_thinking),
      problem_solving: Math.round(count * weights.problem_solving),
      ingliz_tili: Math.round(count * weights.ingliz_tili),
    };

    for (const domain of domains) {
      const quota = domainQuotas[domain];
      if (quota <= 0) continue;
      let added = 0;

      // Pass 1: honor remaining difficulty quotas inside this domain
      for (const item of scored) {
        if (added >= quota || selected.length >= count) break;
        if (pickedIds.has(item.q.id) || item.domain !== domain) continue;
        if (diffCounts[item.q.difficulty] >= diffQuotas[item.q.difficulty]) continue;
        selected.push(item);
        pickedIds.add(item.q.id);
        diffCounts[item.q.difficulty] += 1;
        added += 1;
      }

      // Pass 2: fill any remaining domain slots regardless of difficulty quota
      for (const item of scored) {
        if (added >= quota || selected.length >= count) break;
        if (pickedIds.has(item.q.id) || item.domain !== domain) continue;
        selected.push(item);
        pickedIds.add(item.q.id);
        diffCounts[item.q.difficulty] += 1;
        added += 1;
      }
    }
  } else {
    // Single-subject mode: pick according to adaptive difficulty quotas first
    for (const diff of DIFFICULTY_ORDER) {
      const quota = diffQuotas[diff];
      if (quota <= 0) continue;
      for (const item of scored) {
        if (diffCounts[diff] >= quota || selected.length >= count) break;
        if (pickedIds.has(item.q.id) || item.q.difficulty !== diff) continue;
        selected.push(item);
        pickedIds.add(item.q.id);
        diffCounts[diff] += 1;
      }
    }
  }

  // Fill remaining slots with highest-scoring questions (graceful fallback if a quota is thin)
  for (const item of scored) {
    if (selected.length >= count) break;
    if (pickedIds.has(item.q.id)) continue;
    selected.push(item);
    pickedIds.add(item.q.id);
  }

  if (options.progressiveOrder !== false) {
    // Gentle ramp within the session: warm-up first, then harder challenge questions
    selected.sort((a, b) => a.diffRank - b.diffRank || b.score - a.score);
  }

  return selected.map((item) => item.q);
}

export interface PresetFilter {
  section?: SessionSectionFilter;
  month?: number | 'all';
  week?: number | 'all';
  subject?: Subject | 'aralash';
  questionCount?: 5 | 15;
  grade?: UserGrade;
}

export function filterQuestionsByCurriculum(
  questions: Question[],
  options: {
    subject?: Subject | 'all' | 'aralash';
    section?: SessionSectionFilter;
    stage?: StageNumber | 'all';
    month?: number | 'all';
    week?: number | 'all';
    difficulty?: Difficulty | 'all';
    grade?: UserGrade | GradeLevel | 'all';
    /** When true (default), `3-4-sinf` shared questions remain included when filtering by `3-sinf` or `4-sinf` */
    includeSharedForGrade?: boolean;
    domain?: SkillDomain | 'all';
    examFocus?: ExamFocus | 'all';
    tier?: 'free' | 'pro' | 'all';
    kind?: 'core' | 'extra' | 'mock' | 'all';
  },
): Question[] {
  const includeShared = options.includeSharedForGrade !== false;
  const activeStage: StageNumber | undefined =
    options.stage && options.stage !== 'all'
      ? options.stage
      : options.section === 'stage_1'
        ? 1
        : options.section === 'stage_2'
          ? 2
          : options.section === 'stage_3'
            ? 3
            : undefined;

  return questions.filter((q) => {
    if (options.subject && options.subject !== 'all' && options.subject !== 'aralash') {
      if (q.subject !== options.subject) return false;
    }

    if (options.section && options.section !== 'all') {
      if (options.section === 'stage_1' && getQuestionStage(q.week) !== 1) return false;
      if (options.section === 'stage_2' && getQuestionStage(q.week) !== 2) return false;
      if (options.section === 'stage_3' && getQuestionStage(q.week) !== 3) return false;
      if (options.section === 'free' && !q.isFreeTier) return false;
      if (options.section === 'mock' && !isMockWeek(q.week)) return false;
      if (options.section === 'final_mock' && !isFinalMockWeek(q.week)) return false;
      if (options.section === 'extra' && !isExtraQuestion(q)) return false;
    }

    if (options.stage && options.stage !== 'all' && getQuestionStage(q.week) !== options.stage) {
      return false;
    }

    if (options.month && options.month !== 'all' && getQuestionMonth(q.week) !== options.month) {
      return false;
    }

    if (options.week && options.week !== 'all' && q.week !== options.week) {
      return false;
    }

    if (options.difficulty && options.difficulty !== 'all' && q.difficulty !== options.difficulty) {
      return false;
    }

    if (options.grade && options.grade !== 'all') {
      if (options.grade === '3-4-sinf') {
        if (q.grade !== '3-4-sinf') return false;
      } else if (includeShared) {
        if (!isQuestionSuitableForGrade(q, options.grade, activeStage ?? 1)) return false;
      } else if (q.grade !== options.grade) {
        return false;
      }
    }

    if (options.domain && options.domain !== 'all' && inferQuestionDomain(q) !== options.domain) {
      return false;
    }

    if (
      options.examFocus &&
      options.examFocus !== 'all' &&
      inferQuestionExamFocus(q) !== options.examFocus
    ) {
      return false;
    }

    if (options.tier === 'free' && !q.isFreeTier) return false;
    if (options.tier === 'pro' && q.isFreeTier) return false;

    if (options.kind === 'core' && isExtraQuestion(q)) return false;
    if (options.kind === 'extra' && !isExtraQuestion(q)) return false;
    if (options.kind === 'mock' && !isMockWeek(q.week)) return false;

    return true;
  });
}

export function computeCurriculumSummary(questions: Question[]) {
  const bySubject: Record<Subject, number> = {
    matematika: 0,
    mantiq: 0,
    ingliz_tili: 0,
  };
  const byDifficulty = { oson: 0, orta: 0, qiyin: 0 };
  const byGrade: Record<GradeLevel, number> = {
    '3-sinf': 0,
    '4-sinf': 0,
    '3-4-sinf': 0,
  };
  const byExamFocus: Record<ExamFocus, number> = {
    foundation: 0,
    exam_stage_1: 0,
    exam_stage_2: 0,
  };
  let freeCount = 0;
  let proCount = 0;
  let coreCount = 0;
  let extraCount = 0;
  let mockCount = 0;

  const byStage: Record<
    StageNumber,
    { total: number; core: number; extra: number; free: number; bySubject: Record<Subject, number> }
  > = {
    1: { total: 0, core: 0, extra: 0, free: 0, bySubject: { matematika: 0, mantiq: 0, ingliz_tili: 0 } },
    2: { total: 0, core: 0, extra: 0, free: 0, bySubject: { matematika: 0, mantiq: 0, ingliz_tili: 0 } },
    3: { total: 0, core: 0, extra: 0, free: 0, bySubject: { matematika: 0, mantiq: 0, ingliz_tili: 0 } },
  };

  const byMonth: Record<number, { total: number; bySubject: Record<Subject, number>; free: number }> = {};
  for (let m = 1; m <= 9; m += 1) {
    byMonth[m] = { total: 0, bySubject: { matematika: 0, mantiq: 0, ingliz_tili: 0 }, free: 0 };
  }

  for (const q of questions) {
    bySubject[q.subject] += 1;
    byDifficulty[q.difficulty] += 1;
    byGrade[q.grade] += 1;
    byExamFocus[inferQuestionExamFocus(q)] += 1;
    if (q.isFreeTier) freeCount += 1;
    else proCount += 1;

    const extra = isExtraQuestion(q);
    if (extra) extraCount += 1;
    else coreCount += 1;

    if (isMockWeek(q.week)) mockCount += 1;

    const st = getQuestionStage(q.week);
    byStage[st].total += 1;
    byStage[st].bySubject[q.subject] += 1;
    if (extra) byStage[st].extra += 1;
    else byStage[st].core += 1;
    if (q.isFreeTier) byStage[st].free += 1;

    const mo = getQuestionMonth(q.week);
    byMonth[mo].total += 1;
    byMonth[mo].bySubject[q.subject] += 1;
    if (q.isFreeTier) byMonth[mo].free += 1;
  }

  return {
    total: questions.length,
    bySubject,
    byDifficulty,
    byGrade,
    byExamFocus,
    freeCount,
    proCount,
    coreCount,
    extraCount,
    mockCount,
    byStage,
    byMonth,
  };
}
