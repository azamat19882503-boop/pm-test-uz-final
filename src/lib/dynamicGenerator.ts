import type { CloneQuestion, Difficulty, Question, SkillDomain, Subject } from '../types.ts';
import {
  loadAllStarterQuestions,
  loadQuestionsBySubject,
} from './seedData.ts';

export interface ValidatedQuestionPayload {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface QuestionValidationResult {
  ok: boolean;
  data?: ValidatedQuestionPayload;
  reasons: string[];
}

function normalizeComparable(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Safely parses raw JSON text from AI (Gemini), stripping accidental markdown
 * code fences and returning null instead of throwing on malformed JSON.
 */
export function safeParseAiJson(raw: unknown): unknown | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates: string[] = [trimmed];
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (unfenced && unfenced !== trimmed) candidates.push(unfenced);

  const firstObj = unfenced.indexOf('{');
  const lastObj = unfenced.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) {
    candidates.push(unfenced.slice(firstObj, lastObj + 1));
  }

  const firstArr = unfenced.indexOf('[');
  const lastArr = unfenced.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) {
    candidates.push(unfenced.slice(firstArr, lastArr + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try next cleanup candidate
    }
  }
  return null;
}

/**
 * Strict quality gate executed before showing any AI-generated or dynamic question
 * to a 3–4th grade student:
 * - prompt is non-empty
 * - exactly 4 non-empty options (A, B, C, D)
 * - all 4 options are distinct (trimmed, case-insensitive)
 * - correctIndex is an integer in 0..3
 * - explanation (o'zbekcha izoh) is non-empty
 */
export function validateQuestionPayload(raw: unknown): QuestionValidationResult {
  const reasons: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reasons: ['Savol obyekt formatida emas'] };
  }

  const rec = raw as Record<string, unknown>;
  const prompt = typeof rec.prompt === 'string' ? rec.prompt.trim() : '';
  if (prompt.length < 5) {
    reasons.push('Savol matni bo‘sh yoki juda qisqa');
  }

  const rawOptions = Array.isArray(rec.options) ? rec.options : [];
  if (rawOptions.length !== 4) {
    reasons.push('Aynan 4 ta javob varianti (A, B, C, D) bo‘lishi shart');
  }

  const cleanedOptions: string[] = [];
  const seenOptions = new Set<string>();
  let hasEmptyOption = false;
  let hasDuplicateOption = false;

  for (const opt of rawOptions.slice(0, 4)) {
    const str = typeof opt === 'string' ? opt.trim() : opt !== null && opt !== undefined ? String(opt).trim() : '';
    if (!str) {
      hasEmptyOption = true;
      continue;
    }
    const norm = normalizeComparable(str);
    if (seenOptions.has(norm)) {
      hasDuplicateOption = true;
      continue;
    }
    seenOptions.add(norm);
    cleanedOptions.push(str.slice(0, 200));
  }

  if (hasEmptyOption) {
    reasons.push('Javob variantlari ichida bo‘sh variant bor');
  }
  if (hasDuplicateOption) {
    reasons.push('Javob variantlari ichida bir xil (takrorlangan) javob bor');
  }

  const correctIndex = rec.correctIndex;
  const validIndex =
    typeof correctIndex === 'number' &&
    Number.isFinite(correctIndex) &&
    Number.isInteger(correctIndex) &&
    correctIndex >= 0 &&
    correctIndex <= 3;
  if (!validIndex) {
    reasons.push('To‘g‘ri javob indeksi 0, 1, 2 yoki 3 bo‘lishi shart');
  }

  const explanation = typeof rec.explanation === 'string' ? rec.explanation.trim() : '';
  if (explanation.length < 5) {
    reasons.push('O‘zbekcha tushuntirish (izoh) bo‘sh');
  }

  if (reasons.length > 0 || cleanedOptions.length !== 4) {
    return { ok: false, reasons };
  }

  return {
    ok: true,
    reasons: [],
    data: {
      prompt: prompt.slice(0, 600),
      options: [cleanedOptions[0], cleanedOptions[1], cleanedOptions[2], cleanedOptions[3]],
      correctIndex: correctIndex as number,
      explanation: explanation.slice(0, 800),
    },
  };
}

/**
 * Filters an AI response (raw JSON string or parsed payload) into strictly valid
 * CloneQuestion items. Returns [] safely on corrupt JSON or invalid schemas.
 */
export function validateAiCloneQuestions(raw: unknown): CloneQuestion[] {
  const parsed = safeParseAiJson(raw);
  if (!parsed) return [];

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.twins)) list = obj.twins;
    else if (obj.clone && typeof obj.clone === 'object') list = [obj.clone];
    else if (typeof obj.prompt === 'string') list = [obj];
  }

  const valid: CloneQuestion[] = [];
  const seenPrompts = new Set<string>();
  for (const item of list) {
    const check = validateQuestionPayload(item);
    if (!check.ok || !check.data) continue;
    const pKey = normalizeComparable(check.data.prompt);
    if (seenPrompts.has(pKey)) continue;
    seenPrompts.add(pKey);
    valid.push(check.data);
  }
  return valid;
}

/**
 * Lazily selects valid ready-made fallback questions from local seedData when
 * AI returns broken JSON, network fails, or validation rejects all AI outputs.
 */
export async function pickSeedFallbackClones(
  subject: Subject,
  topic: string,
  excludePrompt: string,
  count = 3,
): Promise<CloneQuestion[]> {
  try {
    let pool = await loadQuestionsBySubject(subject);
    if (pool.length < count) {
      pool = await loadAllStarterQuestions();
    }
    const excludeNorm = normalizeComparable(excludePrompt || '');
    const topicNorm = normalizeComparable(topic || '');

    const validPool = pool.filter((q) => {
      if (excludeNorm && normalizeComparable(q.prompt) === excludeNorm) return false;
      return validateQuestionPayload(q).ok;
    });

    const sameTopic = topicNorm
      ? validPool.filter((q) => normalizeComparable(q.topic).includes(topicNorm) || topicNorm.includes(normalizeComparable(q.topic)))
      : [];
    const others = validPool.filter((q) => !sameTopic.includes(q));
    const ordered = [
      ...sameTopic.sort(() => Math.random() - 0.5),
      ...others.sort(() => Math.random() - 0.5),
    ];

    const out: CloneQuestion[] = [];
    for (const q of ordered) {
      if (out.length >= count) break;
      const check = validateQuestionPayload(q);
      if (check.ok && check.data) out.push(check.data);
    }
    return out;
  } catch {
    return [];
  }
}

export async function pickSeedFallbackQuestion(
  subject?: Subject,
  topic?: string,
  excludePrompts: string[] = [],
): Promise<Question | null> {
  try {
    const pool = subject
      ? await loadQuestionsBySubject(subject)
      : await loadAllStarterQuestions();
    const excludeSet = new Set(excludePrompts.map(normalizeComparable));
    const topicNorm = normalizeComparable(topic || '');

    const valid = pool.filter((q) => {
      if (excludeSet.has(normalizeComparable(q.prompt))) return false;
      return validateQuestionPayload(q).ok;
    });
    if (valid.length === 0) return null;

    const topicMatches = topicNorm
      ? valid.filter((q) => normalizeComparable(q.topic).includes(topicNorm))
      : [];
    const candidates = topicMatches.length > 0 ? topicMatches : valid;
    return candidates[Math.floor(Math.random() * candidates.length)] || null;
  } catch {
    return null;
  }
}

export interface DynamicTemplateInfo {
  id: string;
  title: string;
  subject: Subject;
  domain: SkillDomain;
  nodeId: string;
  difficulty: Difficulty;
  description: string;
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickOne<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildOptions(correct: number | string, distractors: (number | string)[], unit = ''): {
  options: [string, string, string, string];
  correctIndex: number;
} {
  const fmt = (v: number | string) => (unit ? `${v} ${unit}` : String(v)).trim();
  const correctStr = fmt(correct);
  const correctNorm = normalizeComparable(correctStr);
  const seen = new Set<string>([correctNorm]);
  const arr: string[] = [correctStr];

  for (const d of distractors) {
    const s = fmt(d);
    const norm = normalizeComparable(s);
    if (s && !seen.has(norm) && arr.length < 4) {
      seen.add(norm);
      arr.push(s);
    }
  }
  let guard = 1;
  while (arr.length < 4) {
    const fallback = typeof correct === 'number' ? fmt(correct + guard * 2) : `${correctStr} (${guard})`;
    const norm = normalizeComparable(fallback);
    if (!seen.has(norm)) {
      seen.add(norm);
      arr.push(fallback);
    }
    guard += 1;
  }
  const shuffled = arr.sort(() => Math.random() - 0.5);
  return {
    options: [shuffled[0], shuffled[1], shuffled[2], shuffled[3]],
    correctIndex: shuffled.indexOf(correctStr),
  };
}

function makeDynQuestion(params: {
  templateId: string;
  subject: Subject;
  domain: SkillDomain;
  nodeId: string;
  difficulty: Difficulty;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  socraticHint: string;
}): Question {
  const stamp = `${Date.now().toString(36)}_${randInt(100, 999)}`;
  return {
    id: `dyn_${params.templateId}_${stamp}`,
    subject: params.subject,
    difficulty: params.difficulty,
    week: 1,
    grade: '3-4-sinf',
    topic: params.topic,
    prompt: params.prompt,
    options: params.options,
    correctIndex: params.correctIndex,
    explanation: params.explanation,
    isFreeTier: true,
    status: 'published',
    totalAttempts: 0,
    wrongAttempts: 0,
    createdBy: 'generator',
    isDynamic: true,
    socraticHint: params.socraticHint,
    domain: params.domain,
    nodeId: params.nodeId,
  };
}

export const DYNAMIC_TEMPLATES: DynamicTemplateInfo[] = [
  {
    id: 'tpl_arith_seq',
    title: 'Arifmetik ketma-ketlik',
    subject: 'mantiq',
    domain: 'critical_thinking',
    nodeId: 'ct_seq',
    difficulty: 'oson',
    description: 'Har safar boshlang‘ich son va qadam o‘zgarib turuvchi qator.',
  },
  {
    id: 'tpl_percent_change',
    title: 'Ketma-ket foiz o‘zgarishi',
    subject: 'matematika',
    domain: 'matematika',
    nodeId: 'math_frac_pct',
    difficulty: 'orta',
    description: 'Mahsulot narxi chegirma va ustamadan keyin qanday o‘zgaradi?',
  },
  {
    id: 'tpl_train_bridge',
    title: 'Poyezd va ko‘prik',
    subject: 'matematika',
    domain: 'matematika',
    nodeId: 'math_motion_work',
    difficulty: 'qiyin',
    description: 'Poyezd o‘z uzunligi + ko‘prik uzunligini bosib o‘tish vaqti.',
  },
  {
    id: 'tpl_work_rate',
    title: 'Ikki quvur / ish unumdorligi',
    subject: 'matematika',
    domain: 'matematika',
    nodeId: 'math_motion_work',
    difficulty: 'orta',
    description: 'Birgalikda ishlash orqali hovuz necha soatda to‘ladi?',
  },
  {
    id: 'tpl_rect_area',
    title: 'To‘rtburchak perimetri va yuzasi',
    subject: 'matematika',
    domain: 'matematika',
    nodeId: 'math_geom',
    difficulty: 'oson',
    description: 'Bo‘yi va eni orasidagi bog‘liqlik orqali yuzani topish.',
  },
  {
    id: 'tpl_linear_eq',
    title: 'Teskari amal tenglamasi',
    subject: 'matematika',
    domain: 'matematika',
    nodeId: 'math_eq',
    difficulty: 'qiyin',
    description: 'a(x + b) - c = d ko‘rinishidagi murakkab tenglama.',
  },
  {
    id: 'tpl_venn_two',
    title: 'Eyler-Venn kesishmasi',
    subject: 'mantiq',
    domain: 'critical_thinking',
    nodeId: 'ct_venn',
    difficulty: 'orta',
    description: 'Ikki to‘garakka ham qatnashuvchi o‘quvchilar soni.',
  },
  {
    id: 'tpl_logic_order',
    title: 'Tartiblash va rost xulosa',
    subject: 'mantiq',
    domain: 'critical_thinking',
    nodeId: 'ct_truth',
    difficulty: 'oson',
    description: 'Balandlik yoki tezlik bo‘yicha shartlardan to‘g‘ri tartibni topish.',
  },
  {
    id: 'tpl_pigeonhole',
    title: 'Eng kamida nechta olish kerak? (Mantiq)',
    subject: 'mantiq',
    domain: 'critical_thinking',
    nodeId: 'ct_opt',
    difficulty: 'qiyin',
    description: 'Bir xil rangdagi juftlikni kafolatlash uchun nechta olish kerak?',
  },
  {
    id: 'tpl_handshakes',
    title: 'Qo‘l siqishish (Kombinatorika)',
    subject: 'mantiq',
    domain: 'problem_solving',
    nodeId: 'ps_comb',
    difficulty: 'orta',
    description: 'n nafar o‘quvchi o‘zaro bir martadan ko‘rishsa nechta bo‘ladi?',
  },
  {
    id: 'tpl_painted_cube',
    title: 'Bo‘yalgan kub (n×n×n)',
    subject: 'mantiq',
    domain: 'problem_solving',
    nodeId: 'ps_cube',
    difficulty: 'qiyin',
    description: 'Nechta kichik kubchaning faqat 2 tomoni yoki 1 tomoni bo‘yalgan?',
  },
  {
    id: 'tpl_tournament',
    title: 'Chiqib ketish turniri',
    subject: 'mantiq',
    domain: 'problem_solving',
    nodeId: 'ps_tourney',
    difficulty: 'oson',
    description: 'G‘olibni aniqlash uchun jami nechta o‘yin o‘tkaziladi?',
  },
  {
    id: 'tpl_age_ratio',
    title: 'Yosh farqi masalasi',
    subject: 'matematika',
    domain: 'problem_solving',
    nodeId: 'ps_age_avg',
    difficulty: 'orta',
    description: 'Hozir va k yildan keyingi yoshlar nisbati.',
  },
  {
    id: 'tpl_en_tense',
    title: 'English Grammar — Tenses',
    subject: 'ingliz_tili',
    domain: 'ingliz_tili',
    nodeId: 'en_grammar',
    difficulty: 'oson',
    description: 'O‘zgaruvchan vaqt ko‘rsatkichiga qarab to‘g‘ri fe’l shaklini tanlash.',
  },
  {
    id: 'tpl_en_comp',
    title: 'English Logic — Comparative',
    subject: 'ingliz_tili',
    domain: 'ingliz_tili',
    nodeId: 'en_logic',
    difficulty: 'orta',
    description: 'Taqqoslash va mantiqiy kontekstga mos javob topish.',
  },
];

export function generateDynamicQuestion(templateId?: string): Question {
  const tpl = templateId
    ? DYNAMIC_TEMPLATES.find((t) => t.id === templateId) || pickOne(DYNAMIC_TEMPLATES)
    : pickOne(DYNAMIC_TEMPLATES);

  switch (tpl.id) {
    case 'tpl_arith_seq': {
      const start = randInt(4, 18);
      const step = randInt(3, 9);
      const inc = randInt(1, 3);
      const s1 = start;
      const s2 = s1 + step;
      const s3 = s2 + step + inc;
      const s4 = s3 + step + inc * 2;
      const ans = s4 + step + inc * 3;
      const { options, correctIndex } = buildOptions(ans, [ans - inc, ans + step, s4 + step]);
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'critical_thinking',
        nodeId: 'ct_seq',
        difficulty: 'oson',
        topic: 'Ketma-ketlik va qonuniyat',
        prompt: `Quyidagi sonli qator qonuniyatini toping va ? o‘rniga mos sonni aniqlang:\n${s1}, ${s2}, ${s3}, ${s4}, ?`,
        options,
        correctIndex,
        explanation: `Qo‘shiluvchi farq har safar ${inc} taga ortyapti: +${step}, +${step + inc}, +${step + inc * 2}, demak keyingi farq +${step + inc * 3}. ${s4} + ${step + inc * 3} = ${ans}.`,
        socraticHint: "Qo‘shni sonlar orasidagi farqlarni alohida qator qilib yozib ko‘ring. Ular o‘zgarishida qanday qoida bor?",
      });
    }

    case 'tpl_percent_change': {
      const base = pickOne([100, 200, 400, 500]);
      const up = pickOne([10, 20, 25]);
      const down = pickOne([10, 20]);
      const afterUp = base + (base * up) / 100;
      const finalPrice = afterUp - (afterUp * down) / 100;
      const { options, correctIndex } = buildOptions(finalPrice, [
        base + ((up - down) * base) / 100,
        afterUp,
        finalPrice - 10,
      ], "ming so‘m");
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'matematika',
        nodeId: 'math_frac_pct',
        difficulty: 'orta',
        topic: 'Kasr va foizlar',
        prompt: `Kitobning narxi ${base} ming so‘m edi. Avval u ${up}% ga qimmatladi, keyin yangi narxdan ${down}% chegirma qilindi. Kitobning oxirgi narxini toping.`,
        options,
        correctIndex,
        explanation: `1) ${up}% oshganda: ${base} + ${base * up / 100} = ${afterUp}. 2) Yangi narxdan ${down}% chegirma: ${afterUp} − ${afterUp * down / 100} = ${finalPrice} ming so‘m.`,
        socraticHint: "Chegirma eski narxdan emas, balki qimmatlagandan keyingi YANGI narxdan olinishini unutmang. Avval oraliq narxni hisoblab oling.",
      });
    }

    case 'tpl_train_bridge': {
      const speedMs = pickOne([10, 15, 20, 25]);
      const trainLen = speedMs * randInt(6, 10);
      const bridgeLen = speedMs * randInt(12, 20);
      const ans = (trainLen + bridgeLen) / speedMs;
      const { options, correctIndex } = buildOptions(ans, [
        bridgeLen / speedMs,
        trainLen / speedMs,
        ans + 6,
      ], 'soniya');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'matematika',
        nodeId: 'math_motion_work',
        difficulty: 'qiyin',
        topic: 'Harakat va tezlik',
        prompt: `Uzunligi ${trainLen} metr bo‘lgan poyezd ${speedMs} m/s tezlik bilan uzunligi ${bridgeLen} metr bo‘lgan ko‘prikdan to‘liq o‘tishi uchun necha soniya kerak bo‘ladi?`,
        options,
        correctIndex,
        explanation: `Poyezd ko‘prikdan to‘liq chiqishi uchun o‘z uzunligi + ko‘prik uzunligini bosib o‘tadi: ${trainLen} + ${bridgeLen} = ${trainLen + bridgeLen} m. Vaqt = ${trainLen + bridgeLen} / ${speedMs} = ${ans} soniya.`,
        socraticHint: "Poyezdning boshi ko‘prikdan chiqqanda uning oxirgi vagoni qayerda bo‘ladi? Jami bosib o‘tiladigan masofaga nimalar kiradi?",
      });
    }

    case 'tpl_work_rate': {
      const pairs = [
        [6, 3, 2],
        [12, 4, 3],
        [10, 15, 6],
        [6, 12, 4],
        [12, 6, 4],
        [15, 10, 6],
        [20, 5, 4],
      ];
      const [a, b, ans] = pickOne(pairs);
      const { options, correctIndex } = buildOptions(ans, [
        Math.round((a + b) / 2),
        ans + 1,
        Math.max(1, ans - 1),
      ], 'soat');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'matematika',
        nodeId: 'math_motion_work',
        difficulty: 'orta',
        topic: 'Ish unumdorligi',
        prompt: `Birinchi quvur hovuzni ${a} soatda, ikkinchi quvur esa ${b} soatda to‘ldiradi. Ikkala quvur bir vaqtda ochilsa, hovuz necha soatda to‘ladi?`,
        options,
        correctIndex,
        explanation: `1 soatda 1-quvur 1/${a}, 2-quvur 1/${b} qismini to‘ldiradi. Birgalikda 1 soatda 1/${a} + 1/${b} = 1/${ans}. Demak hovuz ${ans} soatda to‘ladi.`,
        socraticHint: "Birgalikdagi vaqt eng tez quvurning vaqtidan ham QISQAROQ bo‘ladi. Har bir quvur 1 soatda hovuzning qancha qismini to‘ldirishini qo‘shib ko‘ring.",
      });
    }

    case 'tpl_rect_area': {
      const w = randInt(4, 12);
      const diff = randInt(2, 6);
      const h = w + diff;
      const perim = 2 * (w + h);
      const ans = w * h;
      const { options, correctIndex } = buildOptions(ans, [ans + w, perim, w * w], 'sm²');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'matematika',
        nodeId: 'math_geom',
        difficulty: 'oson',
        topic: 'Geometriya va yuza',
        prompt: `To‘g‘ri to‘rtburchakning perimetri ${perim} sm. Agar uning bo‘yi enidan ${diff} sm uzun bo‘lsa, yuzasini toping.`,
        options,
        correctIndex,
        explanation: `Yarim perimetr (eni + bo‘yi) = ${perim} / 2 = ${w + h} sm. Eni = (${w + h} − ${diff}) / 2 = ${w} sm, bo‘yi = ${h} sm. Yuza = ${w} × ${h} = ${ans} sm².`,
        socraticHint: "Perimetrda ikkita eni va ikkita bo‘yi qatnashadi. Avval bitta eni + bitta bo‘yining yig‘indisini toping.",
      });
    }

    case 'tpl_linear_eq': {
      const x = randInt(4, 14);
      const a = randInt(2, 5);
      const b = randInt(2, 7);
      const c = randInt(3, 11);
      const d = a * (x + b) - c;
      const { options, correctIndex } = buildOptions(x, [x + 1, x - 1, x + b]);
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'matematika',
        nodeId: 'math_eq',
        difficulty: 'qiyin',
        topic: 'Tenglamalar',
        prompt: `Tenglamani yeching va x ning qiymatini toping:\n${a} · (x + ${b}) − ${c} = ${d}`,
        options,
        correctIndex,
        explanation: `Teskari amallar bilan: ${a}(x + ${b}) = ${d} + ${c} = ${d + c}. So‘ng x + ${b} = ${(d + c) / a}. Demak x = ${(d + c) / a} − ${b} = ${x}.`,
        socraticHint: "Tenglamani qobig‘idan yechishni boshlang: eng tashqarida turgan −" + c + " amalini o‘ng tomonga teskari amal bilan o‘tkazing.",
      });
    }

    case 'tpl_venn_two': {
      const both = randInt(4, 11);
      const onlyA = randInt(5, 14);
      const onlyB = randInt(5, 14);
      const aTotal = onlyA + both;
      const bTotal = onlyB + both;
      const total = onlyA + onlyB + both;
      const { options, correctIndex } = buildOptions(both, [aTotal + bTotal - total + 2, Math.max(1, both - 2), onlyA], 'nafar');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'critical_thinking',
        nodeId: 'ct_venn',
        difficulty: 'orta',
        topic: 'Eyler-Venn diagrammasi',
        prompt: `Sinfda ${total} nafar o‘quvchi bor. Ularning ${aTotal} nafari shaxmatga, ${bTotal} nafari ingliz tiliga qatnashadi. Har bir o‘quvchi kamida bitta to‘garakka borsa, ikkala to‘garakka ham qatnashuvchilar nechta?`,
        options,
        correctIndex,
        explanation: `Ikkala ro‘yxatni qo‘shganda kesishmadagilar ikki marta sanaladi: (${aTotal} + ${bTotal}) − ${total} = ${both} nafar.`,
        socraticHint: `${aTotal} va ${bTotal} ni qo‘shib ko‘ring. Nega bu son sinfdagi jami o‘quvchilar (${total}) sonidan katta chiqdi?`,
      });
    }

    case 'tpl_logic_order': {
      const names = ['Ali', 'Bekzod', 'Dilnoza', 'Kamola'];
      const order = [...names].sort(() => Math.random() - 0.5);
      // order[0] is tallest, order[3] is shortest
      const { options, correctIndex } = buildOptions(order[1], [order[0], order[2], order[3]]);
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'critical_thinking',
        nodeId: 'ct_truth',
        difficulty: 'oson',
        topic: 'Mantiqiy tartiblash',
        prompt: `4 do‘st bo‘yiga qarab turibdi:\n1) ${order[0]} ${order[1]} dan balandroq.\n2) ${order[2]} ${order[1]} dan pastroq.\n3) ${order[3]} esa ${order[2]} dan ham pastroq.\nBo‘yiga ko‘ra eng balanddan keyin ikkinchi o‘rinda kim turibdi?`,
        options,
        correctIndex,
        explanation: `Balandlik tartibi: ${order[0]} > ${order[1]} > ${order[2]} > ${order[3]}. Demak 2-o‘rinda ${order[1]}.`,
        socraticHint: "Ismlarni chapdan o‘ngga eng balanddan eng pastga qarab ketma-ket yozib chiqing. Birinchi va oxirgi o‘rin aniqmi?",
      });
    }

    case 'tpl_pigeonhole': {
      const colors = randInt(3, 6);
      const ans = colors + 1;
      const { options, correctIndex } = buildOptions(ans, [colors, colors * 2, colors + 2], 'ta');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'critical_thinking',
        nodeId: 'ct_opt',
        difficulty: 'qiyin',
        topic: 'Eng kamida nechta olish kerak? (Mantiq)',
        prompt: `Qutida ${colors} xil rangdagi paypoqlar (har bir rangdan 10 tadan) bor. Qorong‘ida ko‘rmasdan turib, albatta bir xil rangdagi 1 juft (2 ta) paypoq chiqishi uchun eng kamida nechta paypoq olish kerak?`,
        options,
        correctIndex,
        explanation: `Eng yomon holatda avval har bir rangdan 1 tadan (${colors} ta) har xil paypoq chiqadi. Keyingi ${ans}-paypoq albatta oldingilardan biri bilan bir xil rangda bo‘ladi.`,
        socraticHint: "Eng omadsiz holatni tasavvur qiling: bir xil rang chiqmasdan eng ko‘pi bilan nechta paypoq olishingiz mumkin?",
      });
    }

    case 'tpl_handshakes': {
      const n = randInt(5, 11);
      const ans = (n * (n - 1)) / 2;
      const { options, correctIndex } = buildOptions(ans, [n * (n - 1), n * 2, ans + n], 'marta');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'problem_solving',
        nodeId: 'ps_comb',
        difficulty: 'orta',
        topic: 'Kombinatorika va daraxt usuli',
        prompt: `To‘garakda ${n} nafar o‘quvchi uchrashdi. Agar ularning har biri qolganlar bilan bir martadan qo‘l siqishsa, jami nechta qo‘l siqishish bo‘ladi?`,
        options,
        correctIndex,
        explanation: `Har bir o‘quvchi ${n - 1} kishi bilan ko‘rishadi. Juftliklar ikki marta sanalmasligi uchun 2 ga bo‘lamiz: ${n} × ${n - 1} / 2 = ${ans}.`,
        socraticHint: "Agar Ali Vali bilan ko‘rishsa, Vali ham Ali bilan ko‘rishgan hisoblanadi. Takrorlanishni qanday olib tashlaymiz?",
      });
    }

    case 'tpl_painted_cube': {
      const n = pickOne([3, 4, 5]);
      const askTwo = Math.random() > 0.45;
      if (askTwo) {
        const ans = 12 * (n - 2);
        const { options, correctIndex } = buildOptions(ans, [6 * (n - 2) * (n - 2), 8, (n - 2) ** 3], 'ta');
        return makeDynQuestion({
          templateId: tpl.id,
          subject: 'mantiq',
          domain: 'problem_solving',
          nodeId: 'ps_cube',
          difficulty: 'qiyin',
          topic: 'Bo‘yalgan kub',
          prompt: `Sirti to‘liq bo‘yalgan ${n}×${n}×${n} o‘lchamli katta kub 1×1×1 kichik kubchalarga bo‘lindi. Faqat 2 ta tomoni bo‘yalgan kubchalar nechta?`,
          options,
          correctIndex,
          explanation: `2 tomoni bo‘yalgan kubchalar qirralarda (uchlardan tashqari) joylashadi. Kubning 12 ta qirrasi bor: 12 × (${n} − 2) = ${ans} ta.`,
          socraticHint: "2 tomoni bo‘yalgan kubchalar kubning uchlaridami, yoqlari o‘rtasidami yoki qirralaridami joylashadi? Kubda nechta qirra bor?",
        });
      }
      const ans = 6 * (n - 2) * (n - 2);
      const { options, correctIndex } = buildOptions(ans, [12 * (n - 2), (n - 2) ** 3, 6 * n], 'ta');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'problem_solving',
        nodeId: 'ps_cube',
        difficulty: 'qiyin',
        topic: 'Bo‘yalgan kub',
        prompt: `Sirti to‘liq bo‘yalgan ${n}×${n}×${n} o‘lchamli katta kub 1×1×1 kichik kubchalarga bo‘lindi. Faqat 1 ta tomoni bo‘yalgan kubchalar nechta?`,
        options,
        correctIndex,
        explanation: `1 tomoni bo‘yalgan kubchalar har bir yoqning o‘rtasida bo‘ladi: (${n}−2)² = ${(n - 2) * (n - 2)} ta. 6 ta yoqda jami 6 × ${(n - 2) * (n - 2)} = ${ans} ta.`,
        socraticHint: "Avval faqat BITTA yoqqa qarang: chekkadagi qatorlarni olib tashlasangiz, o‘rtada nechta kubcha qoladi?",
      });
    }

    case 'tpl_tournament': {
      const teams = pickOne([8, 12, 16, 24, 32, 48]);
      const ans = teams - 1;
      const { options, correctIndex } = buildOptions(ans, [teams, teams / 2, teams + 1], 'ta');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'mantiq',
        domain: 'problem_solving',
        nodeId: 'ps_tourney',
        difficulty: 'oson',
        topic: 'Turnir va sanash',
        prompt: `Olimpiya (yutqazgan chiqib ketadigan) tizimdagi shaxmat turnirida ${teams} ta ishtirokchi qatnashmoqda. Chempionni aniqlash uchun jami nechta o‘yin o‘tkaziladi?`,
        options,
        correctIndex,
        explanation: `Har bir o‘yinda 1 ishtirokchi turnirdan chiqib ketadi. 1 ta chempion qolishi uchun ${teams} − 1 = ${ans} kishi chiqishi kerak, demak ${ans} ta o‘yin bo‘ladi.`,
        socraticHint: "Turlarni sanash o‘rniga boshqa tarafdan o‘ylang: bitta chempion qolishi uchun nechta ishtirokchi mag‘lub bo‘lishi kerak?",
      });
    }

    case 'tpl_age_ratio': {
      const childNow = randInt(6, 12);
      const mult = pickOne([3, 4]);
      const dadNow = childNow * mult;
      const k = randInt(3, 6);
      const ans = dadNow + childNow + k * 2;
      const { options, correctIndex } = buildOptions(ans, [dadNow + childNow + k, dadNow + childNow, ans + k], 'yosh');
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'matematika',
        domain: 'problem_solving',
        nodeId: 'ps_age_avg',
        difficulty: 'orta',
        topic: 'Yosh masalalari',
        prompt: `Hozir o‘g‘il ${childNow} yoshda, otasining yoshi esa undan ${mult} marta katta. ${k} yildan keyin ularning yoshlari yig‘indisi nechaga teng bo‘ladi?`,
        options,
        correctIndex,
        explanation: `Otasi hozir ${childNow} × ${mult} = ${dadNow} yoshda. ${k} yildan keyin IKKALASI ham ${k} yoshga ulg‘ayadi: (${childNow} + ${k}) + (${dadNow} + ${k}) = ${ans}.`,
        socraticHint: `${k} yil o‘tgach faqat bitta odam emas, ikkalasi ham ulg‘ayishini yig‘indida qanday hisobga olasiz?`,
      });
    }

    case 'tpl_en_tense': {
      const cases = [
        {
          sentence: 'Look! The students ___ in the school garden right now.',
          ans: 'are planting',
          dist: ['plant', 'planted', 'will plant'],
          exp: '“Look!” va “right now” hozirgi davom etuvchi zamon (Present Continuous) belgisidir: are + V-ing.',
          hint: 'Gapdagi vaqt ko‘rsatkichiga qarang: “right now” harakat hozir ayni paytda sodir bo‘layotganini bildiradi.',
        },
        {
          sentence: 'Yesterday, Malika ___ a very interesting puzzle book.',
          ans: 'found',
          dist: ['find', 'finds', 'will find'],
          exp: '“Yesterday” o‘tgan zamon (Past Simple) belgisidir. “Find” fe’lining o‘tgan zamoni — “found”.',
          hint: '“Yesterday” qaysi zamonni ko‘rsatadi? Fe’l noto‘g‘ri (irregular) fe’l ekanini eslang.',
        },
        {
          sentence: 'Every morning, my brother ___ his teeth before breakfast.',
          ans: 'brushes',
          dist: ['brush', 'brushed', 'is brushing'],
          exp: '“Every morning” muntazam harakatni (Present Simple) bildiradi. “My brother” (he) bilan fe’lga -es qo‘shiladi.',
          hint: 'Ega “he” (3-shaxs birlik) va harakat har kuni takrorlanadi. Fe’l oxiriga nima qo‘shish kerak?',
        },
      ];
      const c = pickOne(cases);
      const { options, correctIndex } = buildOptions(c.ans, c.dist);
      return makeDynQuestion({
        templateId: tpl.id,
        subject: 'ingliz_tili',
        domain: 'ingliz_tili',
        nodeId: 'en_grammar',
        difficulty: 'oson',
        topic: 'Grammar & Tenses',
        prompt: `Bo‘sh joyni to‘g‘ri variant bilan to‘ldiring:\n“${c.sentence}”`,
        options,
        correctIndex,
        explanation: c.exp,
        socraticHint: c.hint,
      });
    }

    case 'tpl_en_comp':
    default: {
      const a = pickOne(['Amir', 'Sardor', 'Lola', 'Ziyoda']);
      const b = pickOne(['Jasur', 'Madina', 'Otabek', 'Nilufar']);
      const c = pickOne(['Bekzod', 'Sevara', 'Diyor', 'Shahnoza']);
      const { options, correctIndex } = buildOptions(a, [b, c, 'They are equal']);
      return makeDynQuestion({
        templateId: 'tpl_en_comp',
        subject: 'ingliz_tili',
        domain: 'ingliz_tili',
        nodeId: 'en_logic',
        difficulty: 'orta',
        topic: 'Sentence Logic',
        prompt: `Read carefully and answer:\n“${a} is taller than ${b}. ${b} is taller than ${c}. Who is the tallest?”`,
        options,
        correctIndex,
        explanation: `Tartib: ${a} > ${b} > ${c}. Shuning uchun eng baland (the tallest) — ${a}.`,
        socraticHint: '“taller than” — ...dan balandroq degani. Uchala ismni > belgisi bilan bir qatorga tizib ko‘ring.',
      });
    }
  }
}

export function generateDynamicBatch(count: number, nodeId?: string): Question[] {
  const pool = nodeId
    ? DYNAMIC_TEMPLATES.filter((t) => t.nodeId === nodeId)
    : DYNAMIC_TEMPLATES;
  const list = pool.length > 0 ? pool : DYNAMIC_TEMPLATES;
  const result: Question[] = [];
  for (let i = 0; i < count; i += 1) {
    let q = generateDynamicQuestion(list[i % list.length].id);
    if (!validateQuestionPayload(q).ok) {
      q = generateDynamicQuestion('tpl_arith_seq');
    }
    result.push(q);
  }
  return result;
}
