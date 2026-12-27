import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Question } from '../../types.ts';
import {
  STAGE_DEFINITIONS,
  MONTH_DEFINITIONS,
  GRADE_CURRICULUM_PROFILES,
  getQuestionStage,
  getQuestionMonth,
  isExtraQuestion,
  isMockWeek,
  isFinalMockWeek,
  getQuestionCategoryLabel,
  inferQuestionDomain,
  inferQuestionExamFocus,
  isQuestionSuitableForGrade,
  createInitialAdaptiveState,
  advanceAdaptiveDifficulty,
  getNextAdaptiveDifficulty,
  filterQuestionsByCurriculum,
  selectAdaptiveCurriculumQuestions,
  computeCurriculumSummary,
} from '../curriculum.ts';

function makeQuestion(overrides: Partial<Question> & { id: string }): Question {
  return {
    subject: 'matematika',
    difficulty: 'oson',
    week: 1,
    grade: '3-4-sinf',
    topic: 'Qo‘shish va ayirish',
    prompt: '12 + 8 ni hisoblang.',
    options: ['18', '20', '22', '24'],
    correctIndex: 1,
    explanation: '12 + 8 = 20.',
    isFreeTier: true,
    status: 'published',
    totalAttempts: 0,
    wrongAttempts: 0,
    createdBy: 'test',
    ...overrides,
  };
}

describe('curriculum', () => {
  describe('stage, month, and grade profile distributions', () => {
    it('defines 3 stages and 9 contiguous months covering weeks 1..36', () => {
      assert.equal(STAGE_DEFINITIONS.length, 3);
      assert.equal(STAGE_DEFINITIONS[0].weekStart, 1);
      assert.equal(STAGE_DEFINITIONS[2].weekEnd, 36);
      assert.equal(MONTH_DEFINITIONS.length, 9);
      for (let i = 0; i < MONTH_DEFINITIONS.length; i++) {
        const m = MONTH_DEFINITIONS[i];
        assert.equal(m.month, i + 1);
        assert.equal(m.weekStart, i * 4 + 1);
        assert.equal(m.weekEnd, (i + 1) * 4);
        assert.equal(m.mockWeek, m.weekEnd);
      }
    });

    it('has normalized difficulty and domain weights summing to 1 for 3-sinf and 4-sinf', () => {
      for (const grade of ['3-sinf', '4-sinf'] as const) {
        const profile = GRADE_CURRICULUM_PROFILES[grade];
        for (const stage of [1, 2, 3] as const) {
          const diff = profile.difficultyByStage[stage];
          const diffSum = diff.oson + diff.orta + diff.qiyin;
          assert.ok(Math.abs(diffSum - 1) < 1e-9, `${grade} stage ${stage} difficulty sum = ${diffSum}`);

          const dom = profile.domainWeightsByStage[stage];
          const domSum = dom.matematika + dom.critical_thinking + dom.problem_solving + dom.ingliz_tili;
          assert.ok(Math.abs(domSum - 1) < 1e-9, `${grade} stage ${stage} domain sum = ${domSum}`);
        }
      }

      assert.equal(GRADE_CURRICULUM_PROFILES['3-sinf'].recommendedStage, 1);
      assert.equal(GRADE_CURRICULUM_PROFILES['3-sinf'].holdBackHardExamItemsInStage1, true);
      assert.equal(GRADE_CURRICULUM_PROFILES['4-sinf'].recommendedStage, 2);
      assert.equal(GRADE_CURRICULUM_PROFILES['4-sinf'].holdBackHardExamItemsInStage1, false);
      assert.ok(
        GRADE_CURRICULUM_PROFILES['3-sinf'].difficultyByStage[1].oson >
          GRADE_CURRICULUM_PROFILES['4-sinf'].difficultyByStage[1].oson,
      );
      assert.ok(
        GRADE_CURRICULUM_PROFILES['4-sinf'].difficultyByStage[2].qiyin >
          GRADE_CURRICULUM_PROFILES['3-sinf'].difficultyByStage[2].qiyin,
      );
    });
  });

  describe('week/month/category helpers', () => {
    it('maps weeks to stages and clamped months', () => {
      assert.equal(getQuestionStage(1), 1);
      assert.equal(getQuestionStage(12), 1);
      assert.equal(getQuestionStage(13), 2);
      assert.equal(getQuestionStage(24), 2);
      assert.equal(getQuestionStage(25), 3);
      assert.equal(getQuestionStage(36), 3);

      assert.equal(getQuestionMonth(0), 1);
      assert.equal(getQuestionMonth(4), 1);
      assert.equal(getQuestionMonth(5), 2);
      assert.equal(getQuestionMonth(36), 9);
      assert.equal(getQuestionMonth(40), 9);
    });

    it('identifies extra, mock, and final mock questions accurately', () => {
      assert.equal(isExtraQuestion(makeQuestion({ id: 'math_s1w4_1' })), false);
      assert.equal(isExtraQuestion(makeQuestion({ id: 'imported_custom_9' })), true);

      assert.equal(isMockWeek(4), true);
      assert.equal(isMockWeek(3), false);
      assert.equal(isFinalMockWeek(33), true);
      assert.equal(isFinalMockWeek(32), false);

      assert.equal(getQuestionCategoryLabel(makeQuestion({ id: 'custom_1', week: 4 })), 'Qo‘shimcha');
      assert.equal(getQuestionCategoryLabel(makeQuestion({ id: 'math_s3w34_1', week: 34 })), 'Yakuniy imtihon');
      assert.equal(getQuestionCategoryLabel(makeQuestion({ id: 'math_s1w8_1', week: 8 })), 'Oylik test');
      assert.equal(getQuestionCategoryLabel(makeQuestion({ id: 'math_s1w2_1', week: 2 })), 'Haftalik');
    });
  });

  describe('domain, exam focus, and grade suitability', () => {
    it('infers domains correctly and honors explicit domain field', () => {
      assert.equal(
        inferQuestionDomain(makeQuestion({ id: 'q1', domain: 'problem_solving', subject: 'matematika' })),
        'problem_solving',
      );
      assert.equal(
        inferQuestionDomain(makeQuestion({ id: 'q2', subject: 'ingliz_tili' })),
        'ingliz_tili',
      );
      assert.equal(
        inferQuestionDomain(makeQuestion({ id: 'q3', subject: 'mantiq', topic: 'Tarozi va rostgo‘y-yolg‘onchi' })),
        'critical_thinking',
      );
      assert.equal(
        inferQuestionDomain(makeQuestion({ id: 'q4', subject: 'mantiq', topic: 'Harakat, tezlik va ehtimollik' })),
        'problem_solving',
      );
      assert.equal(
        inferQuestionDomain(
          makeQuestion({
            id: 'q5',
            subject: 'matematika',
            difficulty: 'orta',
            topic: 'Tezlik va masofa',
          }),
        ),
        'problem_solving',
      );
    });

    it('classifies exam focus and filters suitability for 3-sinf vs 4-sinf', () => {
      const foundation = makeQuestion({ id: 'f1', week: 2, grade: '3-sinf', difficulty: 'oson' });
      const hard4 = makeQuestion({ id: 'h4', week: 20, grade: '4-sinf', difficulty: 'qiyin' });

      assert.equal(inferQuestionExamFocus(foundation), 'foundation');
      assert.equal(inferQuestionExamFocus(hard4), 'exam_stage_2');

      assert.equal(isQuestionSuitableForGrade(foundation, '3-sinf', 1), true);
      assert.equal(isQuestionSuitableForGrade(hard4, '3-sinf', 1), false);
      assert.equal(isQuestionSuitableForGrade(hard4, '3-sinf', 2), true);
      assert.equal(isQuestionSuitableForGrade(hard4, '4-sinf', 2), true);
      assert.equal(isQuestionSuitableForGrade(foundation, '4-sinf', 2), false);
    });
  });

  describe('adaptive difficulty progression', () => {
    it('steps difficulty up and down according to grade/stage streaks and clamps bounds', () => {
      let st3 = createInitialAdaptiveState('3-sinf', 1);
      assert.equal(st3.levelIndex, 0);
      assert.equal(st3.currentDifficulty, 'oson');

      // 3-sinf stage 1 requires 3 consecutive correct answers to climb 1 rung
      st3 = advanceAdaptiveDifficulty(st3, true);
      st3 = advanceAdaptiveDifficulty(st3, true);
      assert.equal(st3.levelIndex, 0);
      st3 = advanceAdaptiveDifficulty(st3, true);
      assert.equal(st3.levelIndex, 1);
      assert.equal(st3.totalAnswered, 3);
      assert.equal(st3.totalCorrect, 3);

      // 2 consecutive wrong answers step down gently back to 0
      st3 = advanceAdaptiveDifficulty(st3, false);
      st3 = advanceAdaptiveDifficulty(st3, false);
      assert.equal(st3.levelIndex, 0);
      assert.equal(st3.totalAnswered, 5);
      assert.equal(st3.totalCorrect, 3);

      // Clamp floor for 4-sinf stage 2 (minLevel = 1)
      let st4 = createInitialAdaptiveState('4-sinf', 2);
      assert.equal(st4.levelIndex, 2);
      assert.equal(st4.currentDifficulty, 'orta');
      st4 = advanceAdaptiveDifficulty(st4, false);
      st4 = advanceAdaptiveDifficulty(st4, false);
      assert.equal(st4.levelIndex, 1);
      st4 = advanceAdaptiveDifficulty(st4, false);
      st4 = advanceAdaptiveDifficulty(st4, false);
      assert.equal(st4.levelIndex, 1);

      assert.equal(getNextAdaptiveDifficulty('4-sinf', 2, 4, 0), 'qiyin');
      assert.equal(getNextAdaptiveDifficulty('3-sinf', 1, 0, 4), 'oson');
    });
  });

  describe('filtering, adaptive selection, and summary', () => {
    const sampleBank: Question[] = [
      makeQuestion({ id: 'math_s1w1_1', subject: 'matematika', difficulty: 'oson', week: 1, grade: '3-sinf', isFreeTier: true }),
      makeQuestion({ id: 'math_s1w4_2', subject: 'matematika', difficulty: 'orta', week: 4, grade: '3-4-sinf', isFreeTier: true }),
      makeQuestion({ id: 'logic_s1w2_3', subject: 'mantiq', difficulty: 'oson', week: 2, grade: '3-sinf', topic: 'Ketma-ketlik', isFreeTier: true }),
      makeQuestion({ id: 'eng_s1w3_4', subject: 'ingliz_tili', difficulty: 'oson', week: 3, grade: '3-4-sinf', topic: 'Present Simple', isFreeTier: false }),
      makeQuestion({ id: 'math_s2w16_5', subject: 'matematika', difficulty: 'qiyin', week: 16, grade: '4-sinf', topic: 'Harakat va tezlik', isFreeTier: false }),
      makeQuestion({ id: 'logic_s2w18_6', subject: 'mantiq', difficulty: 'qiyin', week: 18, grade: '4-sinf', topic: 'Ehtimollik va kombinatorika', isFreeTier: false }),
      makeQuestion({ id: 'custom_extra_7', subject: 'ingliz_tili', difficulty: 'orta', week: 34, grade: '4-sinf', topic: 'Reading inference', isFreeTier: false }),
    ];

    it('filters by grade (with/without shared), tier, mock, and kind', () => {
      const strict3 = filterQuestionsByCurriculum(sampleBank, {
        grade: '3-sinf',
        includeSharedForGrade: false,
      });
      assert.deepEqual(strict3.map((q) => q.id), ['math_s1w1_1', 'logic_s1w2_3']);

      const freeOnly = filterQuestionsByCurriculum(sampleBank, { tier: 'free' });
      assert.equal(freeOnly.length, 3);

      const mocks = filterQuestionsByCurriculum(sampleBank, { section: 'mock' });
      assert.deepEqual(mocks.map((q) => q.id), ['math_s1w4_2', 'math_s2w16_5', 'custom_extra_7']);

      const extras = filterQuestionsByCurriculum(sampleBank, { kind: 'extra' });
      assert.deepEqual(extras.map((q) => q.id), ['custom_extra_7']);
    });

    it('selects requested count ordered progressively and handles empty/zero inputs', () => {
      assert.deepEqual(selectAdaptiveCurriculumQuestions([], { grade: '3-sinf', count: 5 }), []);
      assert.deepEqual(selectAdaptiveCurriculumQuestions(sampleBank, { grade: '3-sinf', count: 0 }), []);

      const picked3 = selectAdaptiveCurriculumQuestions(sampleBank, {
        grade: '3-sinf',
        stage: 1,
        count: 4,
      });
      assert.equal(picked3.length, 4);
      assert.equal(new Set(picked3.map((q) => q.id)).size, 4);

      const rank = { oson: 0, orta: 1, qiyin: 2 } as const;
      for (let i = 1; i < picked3.length; i++) {
        assert.ok(rank[picked3[i].difficulty] >= rank[picked3[i - 1].difficulty]);
      }
    });

    it('computes accurate curriculum summary counts', () => {
      const summary = computeCurriculumSummary(sampleBank);
      assert.equal(summary.total, sampleBank.length);
      assert.equal(summary.bySubject.matematika + summary.bySubject.mantiq + summary.bySubject.ingliz_tili, sampleBank.length);
      assert.equal(summary.byGrade['3-sinf'], 2);
      assert.equal(summary.byGrade['3-4-sinf'], 2);
      assert.equal(summary.byGrade['4-sinf'], 3);
      assert.equal(summary.freeCount + summary.proCount, sampleBank.length);
      assert.equal(summary.coreCount + summary.extraCount, sampleBank.length);
      assert.equal(summary.extraCount, 1);
      assert.equal(summary.mockCount, 3);
      assert.equal(summary.byStage[1].total + summary.byStage[2].total + summary.byStage[3].total, sampleBank.length);
      assert.equal(summary.byMonth[1].total, 4);
      assert.equal(summary.byMonth[4].total, 1);
      assert.equal(summary.byMonth[9].total, 1);
    });
  });
});
