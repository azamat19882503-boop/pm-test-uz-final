import type {
  AttemptTimingRecord,
  Difficulty,
  IrtLevel,
  Question,
  SkillDomain,
  Subject,
} from '../types.ts';

export const MASTERY_THRESHOLD = 80;
export const MIN_ATTEMPTS_FOR_MASTERY = 5;

export interface IrtMeta {
  level: IrtLevel;
  label: string;
  shortLabel: string;
  beta: number; // IRT difficulty parameter b
  targetSeconds: number;
  xpWeight: number;
  description: string;
}

export const IRT_META: Record<IrtLevel, IrtMeta> = {
  A: {
    level: 'A',
    label: 'A — Bazaviy',
    shortLabel: 'A · Bazaviy',
    beta: -0.9,
    targetSeconds: 45,
    xpWeight: 10,
    description: 'Asosiy tushunchalar va tezkor amallar',
  },
  B: {
    level: 'B',
    label: 'B — O‘rta mantiqiy',
    shortLabel: 'B · O‘rta',
    beta: 0.1,
    targetSeconds: 75,
    xpWeight: 18,
    description: 'Ikki bosqichli fikrlash va matnli masalalar',
  },
  C: {
    level: 'C',
    label: 'C — Olimpiada / Cambridge',
    shortLabel: 'C · Olimpiada',
    beta: 1.15,
    targetSeconds: 110,
    xpWeight: 28,
    description: 'Chuqur tahlil va nostandart mantiqiy yechim',
  },
};

export function getQuestionIrtLevel(difficulty: Difficulty): IrtLevel {
  if (difficulty === 'oson') return 'A';
  if (difficulty === 'orta') return 'B';
  return 'C';
}

export function getDifficultyFromIrt(level: IrtLevel): Difficulty {
  if (level === 'A') return 'oson';
  if (level === 'B') return 'orta';
  return 'qiyin';
}

/**
 * Simple 1PL Rasch / IRT ability update.
 * Clamps theta between -2.0 and +2.2 so difficulty adapts smoothly.
 */
export function updateIrtTheta(currentTheta: number, level: IrtLevel, isCorrect: boolean): number {
  const b = IRT_META[level].beta;
  const p = 1 / (1 + Math.exp(-(currentTheta - b)));
  const k = 0.42;
  const next = currentTheta + k * ((isCorrect ? 1 : 0) - p);
  return Math.max(-2.0, Math.min(2.2, Math.round(next * 100) / 100));
}

export function getTargetIrtLevelFromTheta(theta: number): IrtLevel {
  if (theta < -0.25) return 'A';
  if (theta < 0.72) return 'B';
  return 'C';
}

export function getThetaLabel(theta: number): string {
  const level = getTargetIrtLevelFromTheta(theta);
  if (level === 'A') return 'Bazaviy bosqich (A)';
  if (level === 'B') return 'O‘rta mantiqiy bosqich (B)';
  return 'Olimpiada / Cambridge bosqich (C)';
}

export interface SkillDomainMeta {
  id: SkillDomain;
  title: string;
  subtitle: string;
  accent: string;
  softBg: string;
  border: string;
  text: string;
  subjectMap: Subject;
}

export const SKILL_DOMAINS: SkillDomainMeta[] = [
  {
    id: 'matematika',
    title: 'Matematika',
    subtitle: 'Arifmetika → Kasr va foiz → Harakat → Geometriya → Tenglama',
    accent: '#2563EB',
    softBg: '#EFF6FF',
    border: '#BFDBFE',
    text: '#1D4ED8',
    subjectMap: 'matematika',
  },
  {
    id: 'critical_thinking',
    title: 'Tanqidiy fikrlash',
    subtitle: 'Qonuniyat → Rostgo‘y/yolg‘onchi → Eyler-Venn → Eng qulay yechim',
    accent: '#0D9488',
    softBg: '#F0FDFA',
    border: '#99F6E4',
    text: '#0F766E',
    subjectMap: 'mantiq',
  },
  {
    id: 'problem_solving',
    title: 'Muammoli masalalar',
    subtitle: 'Kombinatorika → Daraxt usuli → Fazoviy kub → Turnir va yosh',
    accent: '#7C3AED',
    softBg: '#F5F3FF',
    border: '#DDD6FE',
    text: '#6D28D9',
    subjectMap: 'mantiq',
  },
  {
    id: 'ingliz_tili',
    title: 'Ingliz tili',
    subtitle: 'Grammar & Tenses → Vocabulary → Reading → Sentence Logic',
    accent: '#EA580C',
    softBg: '#FFF7ED',
    border: '#FED7AA',
    text: '#C2410C',
    subjectMap: 'ingliz_tili',
  },
];

export interface SkillNodeDef {
  id: string;
  domain: SkillDomain;
  order: number;
  title: string;
  pathLabel: string;
  description: string;
  targetIrt: IrtLevel;
  keywords: string[];
  subjectFallback: Subject;
  templateIds: string[];
}

export const SKILL_NODES: SkillNodeDef[] = [
  // Matematika branch
  {
    id: 'math_arith',
    domain: 'matematika',
    order: 1,
    title: 'Arifmetika va qulay hisob',
    pathLabel: 'Matematika → Arifmetika → Tezkor amallar',
    description: 'Qo‘shish, ayirish, bo‘linish belgilari va qulay guruhlash.',
    targetIrt: 'A',
    keywords: ['arifmetik', 'qulay', 'bo‘lin', 'bolin', 'qoldiq', 'raqam', 'son', 'hisob', 'amal'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_arith_seq'],
  },
  {
    id: 'math_frac_pct',
    domain: 'matematika',
    order: 2,
    title: 'Kasr, ulush va foizlar',
    pathLabel: 'Matematika → Kasr va foiz → Narx o‘zgarishi',
    description: 'Qismini topish, chegirma, ustama va ulushli masalalar.',
    targetIrt: 'B',
    keywords: ['kasr', 'foiz', '%', 'ulush', 'qism', 'chegirma', 'narx', 'qolgan'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_percent_change'],
  },
  {
    id: 'math_motion_work',
    domain: 'matematika',
    order: 3,
    title: 'Harakat va ish unumdorligi',
    pathLabel: 'Matematika → Masalalar → Tezlik va vaqt',
    description: 'Poyezd, qarama-qarshi harakat, quvur va birgalikda ishlash.',
    targetIrt: 'B',
    keywords: ['tezlik', 'harakat', 'vaqt', 'masofa', 'km', 'poyezd', 'quvur', 'ish', 'soat', 'minut'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_train_bridge', 'tpl_work_rate'],
  },
  {
    id: 'math_geom',
    domain: 'matematika',
    order: 4,
    title: 'Geometriya va o‘lchovlar',
    pathLabel: 'Matematika → Geometriya → Perimetr va yuza',
    description: 'Shakl yuzasi, perimetri, burchaklar, soat strelkasi va hajm.',
    targetIrt: 'B',
    keywords: ['perimetr', 'yuza', 'kvadrat', 'to‘rtburchak', 'uchburchak', 'aylana', 'soat', 'strelka', 'hajm', 'burchak', 'sm', 'metr', 'litr'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_rect_area'],
  },
  {
    id: 'math_eq',
    domain: 'matematika',
    order: 5,
    title: 'Tenglama va olimpiada hisobi',
    pathLabel: 'Matematika → Algebra → Teskari amal',
    description: 'Noma’lumni topish, muvozanat va ko‘p bosqichli masalalar.',
    targetIrt: 'C',
    keywords: ['tenglama', 'noma', 'x', 'tarozi', 'muvozanat', 'olimpiada', 'teskari', 'yig‘indi'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_linear_eq'],
  },

  // Critical Thinking branch
  {
    id: 'ct_seq',
    domain: 'critical_thinking',
    order: 1,
    title: 'Ketma-ketlik va qonuniyat',
    pathLabel: 'Mantiq → Qonuniyat → Sonli qatorlar',
    description: 'Sonlar, shakllar va so‘zlar orasidagi yashirin qoidani topish.',
    targetIrt: 'A',
    keywords: ['ketma-ket', 'qonuniyat', 'qator', 'navbat', 'shifr', 'kod', 'naqsh', 'belgi'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_arith_seq'],
  },
  {
    id: 'ct_truth',
    domain: 'critical_thinking',
    order: 2,
    title: 'Rostgo‘y, yolg‘onchi va xulosalar',
    pathLabel: 'Tanqidiy fikrlash → Xulosa → Isbot va inkor',
    description: 'Qaysi fikr to‘g‘ri, shartli jumlalar va ziddiyatni topish.',
    targetIrt: 'B',
    keywords: ['rost', 'yolg', 'haqiqat', 'xulosa', 'agar', 'demak', 'shart', 'qaysi fikr', 'mumkin emas', 'kamida', 'albatta'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_logic_order'],
  },
  {
    id: 'ct_venn',
    domain: 'critical_thinking',
    order: 3,
    title: 'Eyler-Venn va mantiqiy jadvallar',
    pathLabel: 'Tanqidiy fikrlash → To‘plamlar → Kesishma',
    description: 'Ikki yoki uch guruh kesishmasi, to‘garaklar va jadval tahlili.',
    targetIrt: 'B',
    keywords: ['venn', 'eyler', 'diagramma', 'jadval', 'sinf', 'o‘quvchi', 'to‘garak', 'ikkala', 'hech', 'guruh', 'sport'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_venn_two'],
  },
  {
    id: 'ct_opt',
    domain: 'critical_thinking',
    order: 4,
    title: 'Eng qulay yechim va strategiya',
    pathLabel: 'Tanqidiy fikrlash → Strategiya → Eng qulay yechim',
    description: 'Eng kam qadam, eng kichik/katta qiymat va o‘yin strategiyasi.',
    targetIrt: 'C',
    keywords: ['eng kam', 'eng ko‘p', 'minimal', 'maksimal', 'optimal', 'strategiya', 'o‘yin', 'tanga', 'navbat', 'dirixle', 'tortish'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_pigeonhole'],
  },

  // Problem Solving branch
  {
    id: 'ps_comb',
    domain: 'problem_solving',
    order: 1,
    title: 'Kombinatorika va daraxt usuli',
    pathLabel: 'Muammoli masalalar → Kombinatorika → Daraxt usuli',
    description: 'Usullar soni, juftliklar, ko‘rishishlar va shoxlanuvchi sanash.',
    targetIrt: 'B',
    keywords: ['kombinat', 'usul', 'variant', 'necha xil', 'juft', 'qo‘l', 'daraxt', 'parol', 'karta', 'ehtimol', 'rang'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_handshakes'],
  },
  {
    id: 'ps_cube',
    domain: 'problem_solving',
    order: 2,
    title: 'Kub va fazoviy fikrlash',
    pathLabel: 'Muammoli masalalar → Fazoviy → Bo‘yalgan kub',
    description: 'Kesish, bukish, simmetriya, yoyilma va ko‘p qavatli kublar.',
    targetIrt: 'C',
    keywords: ['kub', 'yoyilma', 'bo‘yal', 'kesish', 'yog‘och', 'taxta', 'symm', 'simmetr', 'ko‘zgu', 'qavat', 'shakl'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_painted_cube'],
  },
  {
    id: 'ps_tourney',
    domain: 'problem_solving',
    order: 3,
    title: 'Turnir, kalendar va sanash',
    pathLabel: 'Muammoli masalalar → Olimpiada → Olimpiya tizimi',
    description: 'Chiqib ketish turniri, kunlar/hafta kunlari va qatordagi o‘rin.',
    targetIrt: 'B',
    keywords: ['turnir', 'jamoa', 'o‘yin', 'match', 'kalendar', 'hafta', 'dushanba', 'sana', 'qator', 'navbat', 'zinapoya'],
    subjectFallback: 'mantiq',
    templateIds: ['tpl_tournament'],
  },
  {
    id: 'ps_age_avg',
    domain: 'problem_solving',
    order: 4,
    title: 'Yosh, o‘rtacha qiymat va qismlar',
    pathLabel: 'Muammoli masalalar → Hayotiy → Yosh va balans',
    description: 'Ota-bola yosh farqi, o‘rtacha ball va qism-butun munosabati.',
    targetIrt: 'B',
    keywords: ['yosh', 'ota', 'ona', 'uka', 'aka', 'o‘rtacha', 'ball', 'baho', 'tanga', 'tovu', 'quyon', 'bosh', 'oyoq'],
    subjectFallback: 'matematika',
    templateIds: ['tpl_age_ratio'],
  },

  // English branch
  {
    id: 'en_grammar',
    domain: 'ingliz_tili',
    order: 1,
    title: 'Grammar & Tenses',
    pathLabel: 'Ingliz tili → Grammar → Zamonlar va artikl',
    description: 'Present, Past, Future, modal verbs, prepositions and articles.',
    targetIrt: 'A',
    keywords: ['tense', 'grammar', 'verb', 'article', 'preposition', 'plural', 'zamon', 'artikl', 'predlog', 'comparative', 'superlative', 'is', 'are', 'was'],
    subjectFallback: 'ingliz_tili',
    templateIds: ['tpl_en_tense'],
  },
  {
    id: 'en_vocab',
    domain: 'ingliz_tili',
    order: 2,
    title: 'Vocabulary & Synonyms',
    pathLabel: 'Ingliz tili → Vocabulary → Sinonim va antonim',
    description: 'So‘z boyligi, qarama-qarshi ma’nolar, iboralar va kontekst.',
    targetIrt: 'B',
    keywords: ['synonym', 'antonym', 'vocab', 'meaning', 'word', 'opposite', 'sinonim', 'antonim', 'lug‘at', 'so‘z', 'phrasal', 'idiom'],
    subjectFallback: 'ingliz_tili',
    templateIds: ['tpl_en_comp'],
  },
  {
    id: 'en_reading',
    domain: 'ingliz_tili',
    order: 3,
    title: 'Reading Comprehension',
    pathLabel: 'Ingliz tili → Reading → Matn tahlili',
    description: 'Qisqa matnni o‘qib asosiy g‘oya va tafsilotlarni topish.',
    targetIrt: 'B',
    keywords: ['reading', 'text', 'passage', 'story', 'matn', 'read', 'according', 'true', 'false', 'main idea'],
    subjectFallback: 'ingliz_tili',
    templateIds: ['tpl_en_tense'],
  },
  {
    id: 'en_logic',
    domain: 'ingliz_tili',
    order: 4,
    title: 'Sentence Order & Logic',
    pathLabel: 'Ingliz tili → Logic → Gap tuzilishi',
    description: 'So‘zlardan to‘g‘ri gap tuzish, dialog va mantiqiy davom.',
    targetIrt: 'C',
    keywords: ['sentence', 'order', 'dialogue', 'correct', 'gap', 'savol', 'question', 'choose', 'error', 'mistake', 'logic'],
    subjectFallback: 'ingliz_tili',
    templateIds: ['tpl_en_comp'],
  },
];

export function classifyQuestionSkill(q: Pick<Question, 'subject' | 'topic' | 'prompt' | 'domain' | 'nodeId'>): {
  domain: SkillDomain;
  nodeId: string;
} {
  if (q.domain && q.nodeId) {
    return { domain: q.domain, nodeId: q.nodeId };
  }
  const haystack = `${q.topic} ${q.prompt}`.toLowerCase();

  if (q.subject === 'ingliz_tili') {
    const candidates = SKILL_NODES.filter((n) => n.domain === 'ingliz_tili');
    for (const node of candidates) {
      if (node.keywords.some((k) => haystack.includes(k))) {
        return { domain: 'ingliz_tili', nodeId: node.id };
      }
    }
    return { domain: 'ingliz_tili', nodeId: 'en_grammar' };
  }

  if (q.subject === 'mantiq') {
    const psNodes = SKILL_NODES.filter((n) => n.domain === 'problem_solving');
    for (const node of psNodes) {
      if (node.keywords.some((k) => haystack.includes(k))) {
        return { domain: 'problem_solving', nodeId: node.id };
      }
    }
    const ctNodes = SKILL_NODES.filter((n) => n.domain === 'critical_thinking');
    for (const node of ctNodes) {
      if (node.keywords.some((k) => haystack.includes(k))) {
        return { domain: 'critical_thinking', nodeId: node.id };
      }
    }
    return { domain: 'critical_thinking', nodeId: 'ct_seq' };
  }

  // Matematika: check if age/average word problem belongs to problem_solving
  if (['yosh', 'o‘rtacha', 'ortacha', 'tovuq', 'quyon', 'bosh', 'oyoq'].some((k) => haystack.includes(k))) {
    return { domain: 'problem_solving', nodeId: 'ps_age_avg' };
  }

  const mathNodes = SKILL_NODES.filter((n) => n.domain === 'matematika');
  for (const node of mathNodes) {
    if (node.keywords.some((k) => haystack.includes(k))) {
      return { domain: 'matematika', nodeId: node.id };
    }
  }
  return { domain: 'matematika', nodeId: 'math_arith' };
}

export interface NodeMasteryStatus {
  node: SkillNodeDef;
  questionCount: number;
  attempts: number;
  correct: number;
  masteryPercent: number;
  avgSeconds: number;
  unlocked: boolean;
  mastered: boolean;
  status: 'locked' | 'new' | 'weak' | 'developing' | 'mastered';
  statusLabel: string;
}

export function computeSkillTreeProgress(
  questions: Question[],
  timings: AttemptTimingRecord[],
  completedIds: string[],
): NodeMasteryStatus[] {
  const qCountByNode = new Map<string, number>();
  for (const q of questions) {
    if (q.status !== 'published') continue;
    const { nodeId } = classifyQuestionSkill(q);
    qCountByNode.set(nodeId, (qCountByNode.get(nodeId) || 0) + 1);
  }

  const statsByNode = new Map<string, { attempts: number; correct: number; totalSec: number }>();
  for (const t of timings) {
    const prev = statsByNode.get(t.nodeId) || { attempts: 0, correct: 0, totalSec: 0 };
    statsByNode.set(t.nodeId, {
      attempts: prev.attempts + 1,
      correct: prev.correct + (t.isCorrect ? 1 : 0),
      totalSec: prev.totalSec + Math.max(0, t.durationSeconds),
    });
  }

  // Fallback signal from completedIds if timings aren't recorded yet for older answers
  const completedSet = new Set(completedIds);
  const completedByNode = new Map<string, number>();
  for (const q of questions) {
    if (completedSet.has(q.id)) {
      const { nodeId } = classifyQuestionSkill(q);
      completedByNode.set(nodeId, (completedByNode.get(nodeId) || 0) + 1);
    }
  }

  const results: NodeMasteryStatus[] = [];

  for (const domainMeta of SKILL_DOMAINS) {
    const domainNodes = SKILL_NODES.filter((n) => n.domain === domainMeta.id).sort(
      (a, b) => a.order - b.order,
    );

    let prevMastered = true;
    for (const node of domainNodes) {
      const st = statsByNode.get(node.id);
      const completedFallback = completedByNode.get(node.id) || 0;
      const attempts = st?.attempts || completedFallback;
      const correct = st?.attempts ? st.correct : completedFallback;
      const masteryPercent = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
      const avgSeconds = st && st.attempts > 0 ? Math.round(st.totalSec / st.attempts) : 0;
      const mastered = attempts >= MIN_ATTEMPTS_FOR_MASTERY && masteryPercent >= MASTERY_THRESHOLD;
      const unlocked = node.order === 1 || prevMastered;

      let status: NodeMasteryStatus['status'] = 'new';
      let statusLabel = 'Boshlanmagan';
      if (!unlocked) {
        status = 'locked';
        statusLabel = 'Yopiq (oldin 80%)';
      } else if (attempts === 0) {
        status = 'new';
        statusLabel = 'Ochiq · Boshlash';
      } else if (mastered) {
        status = 'mastered';
        statusLabel = 'O‘zlashtirildi (80%+)';
      } else if (masteryPercent >= 55) {
        status = 'developing';
        statusLabel = 'Mashq kerak';
      } else {
        status = 'weak';
        statusLabel = 'Zaif nuqta';
      }

      results.push({
        node,
        questionCount: qCountByNode.get(node.id) || 0,
        attempts,
        correct,
        masteryPercent,
        avgSeconds,
        unlocked,
        mastered,
        status,
        statusLabel,
      });

      prevMastered = mastered;
    }
  }

  return results;
}

export interface TimeDiagnosticSummary {
  byLevel: {
    level: IrtLevel;
    label: string;
    avgSeconds: number;
    targetSeconds: number;
    count: number;
    accuracy: number;
  }[];
  overallAvgSeconds: number;
  totalTimed: number;
  slowEasyAlert: boolean;
  rushedHardAlert: boolean;
  rushedOverallAlert: boolean;
  insightTitle: string;
  insightMessage: string;
}

export function computeTimeManagementAnalysis(timings: AttemptTimingRecord[]): TimeDiagnosticSummary {
  const levels: IrtLevel[] = ['A', 'B', 'C'];
  const byLevel = levels.map((level) => {
    const items = timings.filter((t) => t.irtLevel === level);
    const totalSec = items.reduce((sum, x) => sum + Math.max(0, x.durationSeconds), 0);
    const correct = items.filter((x) => x.isCorrect).length;
    return {
      level,
      label: IRT_META[level].shortLabel,
      avgSeconds: items.length > 0 ? Math.round(totalSec / items.length) : 0,
      targetSeconds: IRT_META[level].targetSeconds,
      count: items.length,
      accuracy: items.length > 0 ? Math.round((correct / items.length) * 100) : 0,
    };
  });

  const totalTimed = timings.length;
  const overallAvgSeconds =
    totalTimed > 0
      ? Math.round(timings.reduce((sum, x) => sum + Math.max(0, x.durationSeconds), 0) / totalTimed)
      : 0;

  const levelA = byLevel[0];
  const levelC = byLevel[2];

  const slowEasyAlert = levelA.count >= 3 && levelA.avgSeconds > levelA.targetSeconds * 1.45;
  const rushedHardAlert = levelC.count >= 3 && levelC.avgSeconds < 28 && levelC.accuracy < 60;
  const rushedOverallAlert = totalTimed > 0 && overallAvgSeconds < 5;

  let insightTitle = 'Vaqt tahlili yetarli ma’lumot kutmoqda';
  let insightMessage =
    "Kamida 5–10 ta savol yechilgach, har bir daraja (A, B, C) bo‘yicha soniyalar taqsimoti avtomatik tahlil qilinadi.";

  if (rushedOverallAlert) {
    insightTitle = 'Juda shoshilyapsiz!';
    insightMessage =
      'Juda shoshilyapsiz! Savol shartini oxirigacha diqqat bilan o‘qib, keyin javob belgilang';
  } else if (totalTimed >= 3) {
    if (slowEasyAlert) {
      insightTitle = 'Oson savollarga ko‘p vaqt sarflanyapti';
      insightMessage = `A darajadagi savollarga o‘rtacha ${levelA.avgSeconds} soniya sarflanyapti (me’yor: ${levelA.targetSeconds} soniya). Bu imtihon oxirida murakkab C darajadagi masalalarga vaqt yetmay qolish xavfini oshiradi.`;
    } else if (rushedHardAlert) {
      insightTitle = 'Murakkab savollarga shoshilib javob berilyapti';
      insightMessage = `C darajadagi olimpiada savollariga o‘rtacha ${levelC.avgSeconds} soniya sarflanib, aniqlik ${levelC.accuracy}% bo‘lyapti. Shartni qayta o‘qib, qoralama daftarchadan foydalanish tavsiya etiladi.`;
    } else if (overallAvgSeconds <= 70) {
      insightTitle = 'Vaqt taqsimoti barqaror va me’yorda';
      insightMessage = `O‘rtacha tezlik ${overallAvgSeconds} soniya/savol. Ushbu tempda 40 ta savollik real imtihonni xotirjam va qayta tekshirishga vaqt qoldirib yakunlash mumkin.`;
    } else {
      insightTitle = 'Hisoblash tezligini biroz oshirish foydali';
      insightMessage = `O‘rtacha tezlik ${overallAvgSeconds} soniya/savol. Cheksiz mashq orqali 5 daqiqalik tezkor mashqlarni bajarib ko‘ring.`;
    }
  }

  return {
    byLevel,
    overallAvgSeconds,
    totalTimed,
    slowEasyAlert,
    rushedHardAlert,
    rushedOverallAlert,
    insightTitle,
    insightMessage,
  };
}

export interface PrognosticScore {
  projectedPercent: number;
  projectedOutOf40: number;
  readinessLabel: string;
  readinessLevel: 'high' | 'medium' | 'low' | 'pending';
  confidenceLabel: string;
  factors: {
    accuracyScore: number;
    irtScore: number;
    masteryScore: number;
    pacingScore: number;
  };
}

export function computePrognosticScore(params: {
  timings: AttemptTimingRecord[];
  skillTree: NodeMasteryStatus[];
  theta: number;
  totalAnsweredFallback: number;
  totalCorrectFallback: number;
}): PrognosticScore {
  const { timings, skillTree, theta, totalAnsweredFallback, totalCorrectFallback } = params;
  const totalCount = timings.length || totalAnsweredFallback;

  if (totalCount === 0) {
    return {
      projectedPercent: 0,
      projectedOutOf40: 0,
      readinessLabel: 'Diagnostika boshlanmagan',
      readinessLevel: 'pending',
      confidenceLabel: 'Ma’lumot yo‘q',
      factors: { accuracyScore: 0, irtScore: 0, masteryScore: 0, pacingScore: 0 },
    };
  }

  const accuracyScore =
    timings.length > 0
      ? Math.round((timings.filter((t) => t.isCorrect).length / timings.length) * 100)
      : Math.round((totalCorrectFallback / Math.max(1, totalAnsweredFallback)) * 100);

  // Map theta [-2.0 .. +2.2] to [20 .. 100]
  const irtScore = Math.max(20, Math.min(100, Math.round(58 + theta * 22)));

  const touchedNodes = skillTree.filter((n) => n.attempts > 0);
  const masteryScore =
    touchedNodes.length > 0
      ? Math.round(
          touchedNodes.reduce((sum, n) => sum + n.masteryPercent, 0) / touchedNodes.length,
        )
      : accuracyScore;

  const avgSec =
    timings.length > 0
      ? timings.reduce((sum, t) => sum + t.durationSeconds, 0) / timings.length
      : 65;
  const pacingScore =
    avgSec <= 65 ? 95 : avgSec <= 85 ? 82 : avgSec <= 115 ? 65 : 48;

  const projectedPercent = Math.max(
    18,
    Math.min(
      99,
      Math.round(accuracyScore * 0.4 + irtScore * 0.25 + masteryScore * 0.2 + pacingScore * 0.15),
    ),
  );
  const projectedOutOf40 = Math.round((projectedPercent / 100) * 40);

  let readinessLabel = 'Poydevorni mustahkamlash kerak';
  let readinessLevel: PrognosticScore['readinessLevel'] = 'low';
  if (projectedPercent >= 82) {
    readinessLabel = 'Yuqori imtihon tayyorgarligi';
    readinessLevel = 'high';
  } else if (projectedPercent >= 62) {
    readinessLabel = 'O‘rta tayyorgarlik · barqaror o‘sish';
    readinessLevel = 'medium';
  }

  const confidenceLabel =
    totalCount >= 40 ? 'Yuqori aniqlik' : totalCount >= 15 ? 'O‘rta aniqlik' : 'Boshlang‘ich baho';

  return {
    projectedPercent,
    projectedOutOf40,
    readinessLabel,
    readinessLevel,
    confidenceLabel,
    factors: { accuracyScore, irtScore, masteryScore, pacingScore },
  };
}

/**
 * Picks the next question adaptively targeting the student's IRT level.
 */
export function selectAdaptiveQuestionOrder(
  pool: Question[],
  theta: number,
  targetCount: number,
  prioritizeIds: string[] = [],
): Question[] {
  const targetLevel = getTargetIrtLevelFromTheta(theta);
  const preferredOrder: IrtLevel[] =
    targetLevel === 'A' ? ['A', 'B', 'C'] : targetLevel === 'B' ? ['B', 'A', 'C'] : ['C', 'B', 'A'];

  const prioSet = new Set(prioritizeIds);
  const shuffle = (arr: Question[]) => [...arr].sort(() => Math.random() - 0.5);

  const picked: Question[] = [];
  const used = new Set<string>();

  for (const level of preferredOrder) {
    const diff = getDifficultyFromIrt(level);
    const matchingPrio = shuffle(pool.filter((q) => q.difficulty === diff && prioSet.has(q.id)));
    const matchingRest = shuffle(pool.filter((q) => q.difficulty === diff && !prioSet.has(q.id)));
    for (const q of [...matchingPrio, ...matchingRest]) {
      if (picked.length >= targetCount) break;
      if (!used.has(q.id)) {
        used.add(q.id);
        picked.push(q);
      }
    }
  }

  return picked;
}

const MIXED_SUBJECT_ORDER: Subject[] = ['matematika', 'mantiq', 'ingliz_tili'];

/**
 * Selects questions balanced across Matematika, Mantiq, and Ingliz tili using round-robin
 * adaptive ordering so a mixed session (e.g. 5 questions) includes all available subjects.
 */
export function selectBalancedMixedQuestions(
  pool: Question[],
  theta: number,
  targetCount: number,
  prioritizeIds: string[] = [],
): Question[] {
  if (targetCount <= 0 || pool.length === 0) return [];
  const queues = MIXED_SUBJECT_ORDER.map((subject) =>
    selectAdaptiveQuestionOrder(
      pool.filter((q) => q.subject === subject),
      theta,
      targetCount,
      prioritizeIds,
    ),
  );

  const picked: Question[] = [];
  const used = new Set<string>();
  const cursors = queues.map(() => 0);

  let progressed = true;
  while (picked.length < targetCount && progressed) {
    progressed = false;
    for (let i = 0; i < queues.length && picked.length < targetCount; i++) {
      const qList = queues[i];
      while (cursors[i] < qList.length && used.has(qList[cursors[i]].id)) {
        cursors[i] += 1;
      }
      if (cursors[i] < qList.length) {
        const next = qList[cursors[i]];
        cursors[i] += 1;
        used.add(next.id);
        picked.push(next);
        progressed = true;
      }
    }
  }

  return picked;
}

