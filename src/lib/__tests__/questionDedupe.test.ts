import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Question } from '../../types.ts';
import {
  DEFAULT_DEDUPE_THRESHOLD,
  normalizeForCompare,
  computePromptSimilarity,
  findDuplicateQuestionGroups,
  deduplicateIncomingQuestions,
} from '../questionDedupe.ts';

function makeQuestion(overrides: Partial<Question> & { id: string; prompt: string }): Question {
  return {
    subject: 'matematika',
    difficulty: 'orta',
    week: 1,
    grade: '3-4-sinf',
    topic: 'Sonlar',
    options: ['1', '2', '3', '4'],
    correctIndex: 0,
    explanation: 'Oddiy tushuntirish.',
    isFreeTier: true,
    status: 'published',
    totalAttempts: 0,
    wrongAttempts: 0,
    createdBy: 'test',
    ...overrides,
  };
}

describe('questionDedupe', () => {
  describe('normalizeForCompare', () => {
    it('unifies apostrophes, lowercases text, strips numbering and punctuation', () => {
      const a = normalizeForCompare('1. O‘quvchi va o’qituvchi gʻalaba qozondi!');
      const b = normalizeForCompare("2) O'quvchi va o'qituvchi g'alaba qozondi?");
      assert.equal(a, b);
      assert.equal(a, "o'quvchi va o'qituvchi g'alaba qozondi");
    });

    it('collapses spaces after o\' and g\'', () => {
      assert.equal(normalizeForCompare("o' rta va g' oyib"), "o'rta va g'oyib");
    });

    it('strips known Uzbek and English topic prefixes', () => {
      assert.equal(
        normalizeForCompare('Tanqidiy fikrlash: Uchta bola navbatda turibdi.'),
        'uchta bola navbatda turibdi',
      );
      assert.equal(
        normalizeForCompare('12-hafta sinovi — Nechta olma qoldi?'),
        'nechta olma qoldi',
      );
      assert.equal(
        normalizeForCompare('Reading: Tom likes apples.'),
        'tom likes apples',
      );
    });
  });

  describe('computePromptSimilarity', () => {
    it('returns 1 for identical normalized prompts', () => {
      const norm = normalizeForCompare('Ali 5 ta olma sotib oldi, yana 3 ta qo‘shildi.');
      assert.equal(computePromptSimilarity(norm, norm), 1);
    });

    it('returns 0 for empty strings or very different lengths', () => {
      assert.equal(computePromptSimilarity('', 'salom dunyo'), 0);
      assert.equal(computePromptSimilarity('qisqa', 'bu juda ham uzun boshqa masala sharti hisoblanadi'), 0);
    });

    it('detects near-duplicate prompts above the default threshold', () => {
      const a = normalizeForCompare("Do'konda 24 ta daftar bor edi, ular 6 ta o'quvchiga teng bo'lib berildi.");
      const b = normalizeForCompare("Dokonda 24 ta daftar bor edi ular 6 ta oquvchiga teng bolib berildi");
      const sim = computePromptSimilarity(a, b);
      assert.ok(sim >= DEFAULT_DEDUPE_THRESHOLD, `Expected similarity >= ${DEFAULT_DEDUPE_THRESHOLD}, got ${sim}`);
    });

    it('returns low similarity for clearly different questions', () => {
      const a = normalizeForCompare('Kvadratning tomoni 8 sm bo‘lsa, uning perimetrini toping.');
      const b = normalizeForCompare('Poyezd 60 km/soat tezlik bilan 3 soat yurib, qancha masofa bosadi?');
      const sim = computePromptSimilarity(a, b);
      assert.ok(sim < DEFAULT_DEDUPE_THRESHOLD, `Expected similarity < ${DEFAULT_DEDUPE_THRESHOLD}, got ${sim}`);
    });
  });

  describe('findDuplicateQuestionGroups', () => {
    it('returns no deletions when all prompts are unique', () => {
      const items = [
        makeQuestion({ id: 'q1', prompt: 'Kvadratning yuzini toping, tomoni 5 sm.' }),
        makeQuestion({ id: 'q2', prompt: 'Qutida 7 ta qizil va 4 ta ko‘k shar bor.' }),
      ];
      const result = findDuplicateQuestionGroups(items);
      assert.deepEqual(result.keepIds, ['q1', 'q2']);
      assert.deepEqual(result.deleteIds, []);
      assert.equal(result.groupCount, 0);
    });

    it('keeps the question with attempts over a duplicate without attempts', () => {
      const items = [
        makeQuestion({ id: 'no_attempts', prompt: 'Ali 12 ta olma oldi va 4 tasini do‘stiga berdi. Nechta qoldi?', totalAttempts: 0 }),
        makeQuestion({ id: 'with_attempts', prompt: "Ali 12 ta olma oldi va 4 tasini do'stiga berdi. Nechta qoldi?", totalAttempts: 15 }),
      ];
      const result = findDuplicateQuestionGroups(items);
      assert.deepEqual(result.keepIds, ['with_attempts']);
      assert.deepEqual(result.deleteIds, ['no_attempts']);
      assert.equal(result.groupCount, 1);
    });

    it('prefers visual and published questions with structured week IDs', () => {
      const items = [
        makeQuestion({
          id: 'draft_plain',
          prompt: 'Soat 14:30 da minut va soat strelkalari orasidagi burchakni toping.',
          status: 'draft',
          explanation: 'Qisqa.',
        }),
        makeQuestion({
          id: 'math_s1w2_1',
          prompt: '1. Soat 14:30 da minut va soat strelkalari orasidagi burchakni toping!',
          status: 'published',
          imageSvg: '<svg></svg>',
          explanation: 'A'.repeat(100),
        }),
      ];
      const result = findDuplicateQuestionGroups(items);
      assert.deepEqual(result.keepIds, ['math_s1w2_1']);
      assert.deepEqual(result.deleteIds, ['draft_plain']);
      assert.equal(result.groupCount, 1);
    });
  });

  describe('deduplicateIncomingQuestions', () => {
    it('filters duplicates against existing items and inside the incoming batch', () => {
      const existing = [
        makeQuestion({ id: 'ex1', prompt: 'Bog‘da 18 ta daraxt bor edi, yana 7 ta ekildi. Jami nechta?' }),
        makeQuestion({ id: 'ex1_dup', prompt: "Bog'da 18 ta daraxt bor edi, yana 7 ta ekildi. Jami nechta!", totalAttempts: 5 }),
        makeQuestion({ id: 'ex2', prompt: 'Uchburchakning perimetri 30 sm, ikki tomoni 9 sm va 11 sm.' }),
      ];

      const incoming = [
        { id: 'in1', prompt: "Bog'da 18 ta daraxt bor edi, yana 7 ta ekildi. Jami nechta?" }, // matches existing
        { id: 'in2', prompt: 'To‘rtburchakning eni 6 sm, bo‘yi 9 sm bo‘lsa, yuzini toping.' }, // unique
        { id: 'in3', prompt: "To'rtburchakning eni 6 sm, bo'yi 9 sm bo'lsa, yuzini toping!" }, // duplicate inside incoming
        { id: 'in4', prompt: 'Maktab kutubxonasida 120 ta kitob bor, 45 tasi ertak kitoblar.' }, // unique
      ];

      const result = deduplicateIncomingQuestions(incoming, existing);
      assert.deepEqual(
        result.uniqueIncoming.map((item) => item.id),
        ['in2', 'in4'],
      );
      assert.equal(result.skippedDuplicates, 2);
      assert.deepEqual(result.deleteExistingIds, ['ex1']);
    });
  });
});
