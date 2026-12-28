import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type {
  ErrorBankItem,
  OfflineReportPayload,
  OfflineSessionPayload,
  Question,
} from '../../types.ts';
import {
  type EcosystemLocalState,
  dedupeQueueById,
  getDueErrorBankItems,
  getErrorBankAsQuestions,
  hydratePendingFromIndexedDB,
  loadEcoState,
  recordSessionInEcoState,
  saveEcoState,
} from '../offlineSync.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q_math_1',
    subject: 'matematika',
    difficulty: 'orta',
    week: 1,
    grade: '4-sinf',
    topic: 'Arifmetika',
    prompt: '12 + 15 nechaga teng?',
    options: ['25', '27', '28', '29'],
    correctIndex: 1,
    explanation: '12 ga 15 ni qo‘shsak 27 bo‘ladi.',
    isFreeTier: true,
    status: 'published',
    totalAttempts: 1,
    wrongAttempts: 0,
    createdBy: 'teacher_1',
    ...overrides,
  };
}

function makeSession(id: string): OfflineSessionPayload {
  return {
    id,
    subject: 'matematika',
    correctCount: 4,
    totalCount: 5,
    xpEarned: 80,
    durationSeconds: 120,
    dateKey: '2026-12-28',
    attempts: [],
    wrongIds: [],
    completedIds: [],
    createdAtMs: 1_700_000_000_000,
  };
}

function makeReport(id: string): OfflineReportPayload {
  return {
    id,
    questionId: 'q_1',
    questionPrompt: 'Test savol',
    subject: 'mantiq',
    reason: 'typo',
    note: 'Imlo xatosi',
    createdAtMs: 1_700_000_000_000,
  };
}

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('offlineSync', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  let memoryStorage: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    (globalThis as { window?: unknown }).window = { localStorage: memoryStorage };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  describe('dedupeQueueById', () => {
    it('removes duplicate ids, skips invalid entries, and preserves first-seen order', () => {
      const items = [
        { id: 'a', val: 1 },
        { id: 'b', val: 2 },
        { id: 'a', val: 99 },
        { id: '', val: 3 },
        null as unknown as { id: string; val: number },
        { id: 'c', val: 4 },
      ];
      assert.deepEqual(dedupeQueueById(items), [
        { id: 'a', val: 1 },
        { id: 'b', val: 2 },
        { id: 'c', val: 4 },
      ]);
      assert.deepEqual(dedupeQueueById([]), []);
    });
  });

  describe('loadEcoState and saveEcoState', () => {
    it('returns clean default state when missing or corrupted', () => {
      const empty = loadEcoState('u1');
      assert.deepEqual(empty, {
        theta: 0,
        timings: [],
        errorBank: [],
        pendingSessions: [],
        pendingReports: [],
      });

      memoryStorage.setItem('pm_ustoz_eco_v2_u1', '{invalid-json');
      assert.deepEqual(loadEcoState('u1'), empty);

      memoryStorage.setItem(
        'pm_ustoz_eco_v2_u1',
        JSON.stringify({ theta: Number.POSITIVE_INFINITY, timings: 'nope' }),
      );
      assert.equal(loadEcoState('u1').theta, 0);
      assert.deepEqual(loadEcoState('u1').timings, []);
    });

    it('clamps theta, rounds to 2 decimals, deduplicates queues, and enforces caps', () => {
      const manySessions = [
        ...Array.from({ length: 120 }, (_, i) => makeSession(`s_${i}`)),
        makeSession('s_119'), // duplicate
      ];
      const manyReports = [
        ...Array.from({ length: 80 }, (_, i) => makeReport(`r_${i}`)),
        makeReport('r_79'), // duplicate
      ];
      const manyTimings = Array.from({ length: 550 }, (_, i) => ({
        id: `t_${i}`,
        questionId: 'q_1',
        subject: 'matematika' as const,
        domain: 'matematika' as const,
        nodeId: 'n_1',
        irtLevel: 'B' as const,
        isCorrect: true,
        durationSeconds: 10,
        timestamp: i,
      }));

      saveEcoState('u_cap', {
        theta: 9.876,
        timings: manyTimings,
        errorBank: [],
        pendingSessions: manySessions,
        pendingReports: manyReports,
      });

      const loaded = loadEcoState('u_cap');
      assert.equal(loaded.theta, 2.2);
      assert.equal(loaded.pendingSessions.length, 100);
      assert.equal(loaded.pendingSessions[0].id, 's_20');
      assert.equal(loaded.pendingSessions[99].id, 's_119');
      assert.equal(loaded.pendingReports.length, 60);
      assert.equal(loaded.pendingReports[0].id, 'r_20');
      assert.equal(loaded.timings.length, 500);

      saveEcoState(null, {
        theta: -5.5,
        timings: [],
        errorBank: [],
        pendingSessions: [],
        pendingReports: [],
      });
      assert.equal(loadEcoState('guest').theta, -2.0);
    });

    it('falls back to minimal trimmed payload on quota error and keeps pending queue', () => {
      let attempts = 0;
      (globalThis as { window?: unknown }).window = {
        localStorage: {
          getItem: (k: string) => memoryStorage.getItem(k),
          setItem: (k: string, v: string) => {
            attempts += 1;
            if (attempts === 1) throw new Error('QuotaExceededError');
            memoryStorage.setItem(k, v);
          },
        },
      };

      const timings = Array.from({ length: 150 }, (_, i) => ({
        id: `t_${i}`,
        questionId: 'q_1',
        subject: 'matematika' as const,
        domain: 'matematika' as const,
        nodeId: 'n_1',
        irtLevel: 'A' as const,
        isCorrect: true,
        durationSeconds: 5,
        timestamp: i,
      }));

      saveEcoState('u_quota', {
        theta: 0.334,
        timings,
        errorBank: [],
        pendingSessions: [makeSession('keep_me')],
        pendingReports: [makeReport('rep_keep')],
      });

      assert.equal(attempts, 2);
      const loaded = loadEcoState('u_quota');
      assert.equal(loaded.theta, 0.33);
      assert.equal(loaded.timings.length, 80);
      assert.equal(loaded.pendingSessions[0].id, 'keep_me');
      assert.equal(loaded.pendingReports[0].id, 'rep_keep');
    });

    it('does not throw when all localStorage writes fail', () => {
      (globalThis as { window?: unknown }).window = {
        localStorage: {
          getItem: () => null,
          setItem: () => {
            throw new Error('storage disabled');
          },
        },
      };
      assert.doesNotThrow(() =>
        saveEcoState('u_fail', {
          theta: 0,
          timings: [],
          errorBank: [],
          pendingSessions: [makeSession('s_1')],
          pendingReports: [],
        }),
      );
    });
  });

  describe('hydratePendingFromIndexedDB', () => {
    it('returns null safely when indexedDB is unavailable', async () => {
      const result = await hydratePendingFromIndexedDB('u1');
      assert.equal(result, null);
    });

    it('hydrates and deduplicates stored queues from indexedDB', async () => {
      const mockRecord = {
        uid: 'u_idb',
        pendingSessions: [makeSession('s1'), makeSession('s1'), makeSession('s2')],
        pendingReports: [makeReport('r1'), makeReport('r1')],
        updatedAt: Date.now(),
      };

      const fakeIndexedDB = {
        open: () => {
          const openReq: Record<string, unknown> = { result: null };
          queueMicrotask(() => {
            openReq.result = {
              objectStoreNames: { contains: () => true },
              createObjectStore: () => ({}),
              transaction: () => ({
                objectStore: () => ({
                  get: () => {
                    const getReq: Record<string, unknown> = { result: undefined };
                    queueMicrotask(() => {
                      getReq.result = mockRecord;
                      if (typeof getReq.onsuccess === 'function') (getReq.onsuccess as () => void)();
                    });
                    return getReq;
                  },
                }),
              }),
            };
            if (typeof openReq.onsuccess === 'function') (openReq.onsuccess as () => void)();
          });
          return openReq;
        },
      };

      (globalThis as { window?: unknown }).window = {
        localStorage: memoryStorage,
        indexedDB: fakeIndexedDB,
      };

      const hydrated = await hydratePendingFromIndexedDB('u_idb');
      assert.ok(hydrated);
      assert.deepEqual(hydrated.pendingSessions.map((s) => s.id), ['s1', 's2']);
      assert.deepEqual(hydrated.pendingReports.map((r) => r.id), ['r1']);
    });
  });

  describe('recordSessionInEcoState', () => {
    it('updates IRT theta, clamps duration, does not mutate prev, and adds wrong answers to error bank', () => {
      const q = makeQuestion({ id: 'q_err_1', difficulty: 'qiyin' });
      const prev: EcosystemLocalState = {
        theta: 0,
        timings: [],
        errorBank: [],
        pendingSessions: [],
        pendingReports: [],
      };

      const realNow = Date.now;
      const now = 1_750_000_000_000;
      Date.now = () => now;
      try {
        const nextWrong = recordSessionInEcoState(prev, [
          { question: q, isCorrect: false, durationSeconds: 9999 },
        ]);

        assert.equal(prev.timings.length, 0);
        assert.equal(prev.errorBank.length, 0);
        assert.ok(nextWrong.theta < prev.theta);
        assert.equal(nextWrong.timings.length, 1);
        assert.equal(nextWrong.timings[0].durationSeconds, 3600);
        assert.equal(nextWrong.errorBank.length, 1);
        assert.equal(nextWrong.errorBank[0].reviewStage, 0);
        assert.equal(nextWrong.errorBank[0].intervalDays, 3);
        assert.equal(nextWrong.errorBank[0].wrongCount, 1);
        assert.equal(nextWrong.errorBank[0].nextReviewAt, now + 3 * DAY_MS);

        const nextCorrectFresh = recordSessionInEcoState(prev, [
          { question: makeQuestion({ id: 'q_ok' }), isCorrect: true, durationSeconds: 0.2 },
        ]);
        assert.ok(nextCorrectFresh.theta > prev.theta);
        assert.equal(nextCorrectFresh.timings[0].durationSeconds, 1);
        assert.equal(nextCorrectFresh.errorBank.length, 0);
      } finally {
        Date.now = realNow;
      }
    });

    it('advances spaced repetition 3 -> 7 -> 14 -> mastered and resets on wrong answer', () => {
      const q = makeQuestion({ id: 'q_sr' });
      const realNow = Date.now;
      let now = 1_750_000_000_000;
      Date.now = () => now;
      try {
        let state: EcosystemLocalState = {
          theta: 0,
          timings: [],
          errorBank: [],
          pendingSessions: [],
          pendingReports: [],
        };

        // Initial wrong -> stage 0 (3d)
        state = recordSessionInEcoState(state, [{ question: q, isCorrect: false, durationSeconds: 12 }]);
        assert.equal(state.errorBank[0].reviewStage, 0);
        assert.equal(state.errorBank[0].intervalDays, 3);

        // Correct -> stage 1 (7d)
        now += 3 * DAY_MS;
        state = recordSessionInEcoState(state, [{ question: q, isCorrect: true, durationSeconds: 10 }]);
        assert.equal(state.errorBank[0].reviewStage, 1);
        assert.equal(state.errorBank[0].intervalDays, 7);
        assert.equal(state.errorBank[0].nextReviewAt, now + 7 * DAY_MS);

        // Wrong again -> reset to stage 0 (3d) and increment wrongCount
        state = recordSessionInEcoState(state, [{ question: q, isCorrect: false, durationSeconds: 15 }]);
        assert.equal(state.errorBank[0].reviewStage, 0);
        assert.equal(state.errorBank[0].intervalDays, 3);
        assert.equal(state.errorBank[0].wrongCount, 2);

        // Advance through stage 1 -> 2 -> 3 (mastered)
        state = recordSessionInEcoState(state, [{ question: q, isCorrect: true, durationSeconds: 9 }]);
        assert.equal(state.errorBank[0].reviewStage, 1);
        assert.equal(state.errorBank[0].intervalDays, 7);

        state = recordSessionInEcoState(state, [{ question: q, isCorrect: true, durationSeconds: 8 }]);
        assert.equal(state.errorBank[0].reviewStage, 2);
        assert.equal(state.errorBank[0].intervalDays, 14);

        state = recordSessionInEcoState(state, [{ question: q, isCorrect: true, durationSeconds: 7 }]);
        assert.equal(state.errorBank[0].reviewStage, 3);
        assert.equal(state.errorBank[0].nextReviewAt, now + 365 * DAY_MS);
      } finally {
        Date.now = realNow;
      }
    });
  });

  describe('getDueErrorBankItems and getErrorBankAsQuestions', () => {
    it('filters due and active items accurately while excluding mastered items', () => {
      const now = 1_750_000_000_000;
      const realNow = Date.now;
      Date.now = () => now;
      try {
        const base: Omit<ErrorBankItem, 'questionId' | 'reviewStage' | 'nextReviewAt' | 'irtLevel'> = {
          subject: 'matematika',
          domain: 'matematika',
          nodeId: 'n1',
          topic: 'Sonlar',
          prompt: 'Savol',
          options: ['1', '2', '3', '4'],
          correctIndex: 0,
          explanation: 'Izoh',
          addedAt: now - 10 * DAY_MS,
          intervalDays: 3,
          wrongCount: 2,
          lastReviewedAt: now - 3 * DAY_MS,
        };

        const items: ErrorBankItem[] = [
          { ...base, questionId: 'due', irtLevel: 'A', reviewStage: 0, nextReviewAt: now - 1000 },
          { ...base, questionId: 'future', irtLevel: 'B', reviewStage: 1, nextReviewAt: now + 5 * DAY_MS },
          { ...base, questionId: 'mastered', irtLevel: 'C', reviewStage: 3, nextReviewAt: now - 1000 },
        ];

        assert.deepEqual(
          getDueErrorBankItems(items, false).map((i) => i.questionId),
          ['due'],
        );
        assert.deepEqual(
          getDueErrorBankItems(items, true).map((i) => i.questionId),
          ['due', 'future'],
        );

        const mapped = getErrorBankAsQuestions(items);
        assert.deepEqual(
          mapped.map((q) => q.difficulty),
          ['oson', 'orta', 'qiyin'],
        );
        assert.equal(mapped[0].id, 'due');
        assert.equal(mapped[0].createdBy, 'error_bank');
        assert.equal(mapped[0].totalAttempts, 2);
        assert.equal(mapped[0].wrongAttempts, 2);
      } finally {
        Date.now = realNow;
      }
    });
  });
});
