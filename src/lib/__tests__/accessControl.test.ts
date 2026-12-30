import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Question, Subject, UserProfile } from '../../types.ts';
import { SKILL_NODES, selectBalancedMixedQuestions } from '../skillTree.ts';
import { getTodayDateKey } from '../gamification.ts';
import {
  DAILY_FREE_LIMIT,
  DEVICE_TRIAL_LIMIT,
  DEVICE_TRIAL_STORAGE_KEY,
  DUEL_TRIAL_LIMIT,
  DUEL_TRIAL_STORAGE_KEY,
  FREE_STARTER_NODE_IDS,
  PREMIUM_FEATURES,
  formatSubscriptionEndDateUz,
  getDailyFreeUsage,
  getDeviceTrialQuestions,
  getDeviceTrialStorageKey,
  getDuelTrialQuestions,
  getExamCountdown,
  getNodeTrialScope,
  getTrialFetchSubject,
  hasDeviceTrialQuestions,
  hasDuelTrialQuestions,
  hasReachedDailyFreeLimit,
  isFreeStarterNode,
  isUserSubscriptionActive,
  matchesTrialScope,
  parseTimestampMs,
  recordDailyFreeUsage,
  resolveUserSubscriptionEndMs,
  saveDeviceTrialQuestions,
  saveDuelTrialQuestions,
} from '../accessControl.ts';

function makeQuestion(id: string, prompt = `Savol ${id}`, subject: Subject = 'matematika'): Question {
  return {
    id,
    subject,
    difficulty: 'oson',
    week: 1,
    grade: '4-sinf',
    topic: 'Test mavzu',
    prompt,
    options: ['1', '2', '3', '4'],
    correctIndex: 0,
    explanation: 'Izoh',
    isFreeTier: true,
    status: 'published',
    totalAttempts: 0,
    wrongAttempts: 0,
    createdBy: 'test',
  };
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'user_1',
    displayName: 'Test Student',
    email: 'student@example.com',
    district: 'Nurota',
    school: '1-maktab',
    grade: '4-sinf',
    plan: 'start',
    role: 'student',
    xp: 0,
    streak: 0,
    bestStreak: 0,
    lastSessionDate: '',
    goldenOwlEarned: false,
    mockTickets: 0,
    aiExplanationsUsedToday: 0,
    aiUsageDate: '',
    totalAnswered: 0,
    totalCorrect: 0,
    wrongQuestionIds: [],
    completedQuestionIds: [],
    ...overrides,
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
    clear: () => {
      store.clear();
    },
  };
}

describe('accessControl', () => {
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

  describe('starter nodes and premium catalog', () => {
    it('includes exactly order-1 skill nodes in FREE_STARTER_NODE_IDS', () => {
      const expected = new Set(SKILL_NODES.filter((n) => n.order === 1).map((n) => n.id));
      assert.deepEqual(FREE_STARTER_NODE_IDS, expected);

      for (const id of expected) {
        assert.equal(isFreeStarterNode(id), true);
      }
      const advanced = SKILL_NODES.find((n) => n.order > 1);
      if (advanced) {
        assert.equal(isFreeStarterNode(advanced.id), false);
      }
      assert.equal(isFreeStarterNode(''), false);
      assert.equal(isFreeStarterNode('nonexistent_node'), false);
    });

    it('defines all premium features with matching key, title, and benefit', () => {
      const keys = Object.keys(PREMIUM_FEATURES) as Array<keyof typeof PREMIUM_FEATURES>;
      assert.equal(keys.length, 11);
      for (const key of keys) {
        const info = PREMIUM_FEATURES[key];
        assert.equal(info.key, key);
        assert.ok(info.title.trim().length > 0);
        assert.ok(info.benefit.trim().length > 0);
      }
    });
  });

  describe('isUserSubscriptionActive', () => {
    it('returns false for missing profile or free start plan', () => {
      assert.equal(isUserSubscriptionActive(null), false);
      assert.equal(isUserSubscriptionActive(undefined), false);
      assert.equal(isUserSubscriptionActive(makeProfile()), false);
      assert.equal(
        isUserSubscriptionActive(makeProfile({ plan: 'start', subscriptionEndDate: Date.now() + 86_400_000 })),
        false,
      );
    });

    it('grants access to admin role regardless of subscription flags', () => {
      const admin = makeProfile({
        role: 'admin' as unknown as UserProfile['role'],
        isPremium: false,
        isPro: false,
        plan: 'start',
        subscriptionEndDate: Date.now() - 86_400_000,
      });
      assert.equal(isUserSubscriptionActive(admin), true);
    });

    it('returns true for active isPremium, isPro, pro, or center plans with future or unlimited end date', () => {
      const future = Date.now() + 60_000;
      assert.equal(isUserSubscriptionActive(makeProfile({ isPremium: true, subscriptionEndDate: future })), true);
      assert.equal(isUserSubscriptionActive(makeProfile({ isPro: true, proExpiresAt: future })), true);
      assert.equal(isUserSubscriptionActive(makeProfile({ plan: 'pro', subscriptionEndDate: future })), true);
      assert.equal(isUserSubscriptionActive(makeProfile({ plan: 'center', subscriptionEndDate: null })), true);
      assert.equal(isUserSubscriptionActive(makeProfile({ isPro: true, proExpiresAt: null })), true);
      assert.equal(isUserSubscriptionActive(makeProfile({ isPremium: true })), true);
    });

    it('returns false when subscription end timestamp is expired or equals now', () => {
      const realNow = Date.now;
      Date.now = () => 1_700_000_000_000;
      try {
        assert.equal(
          isUserSubscriptionActive(makeProfile({ isPremium: true, subscriptionEndDate: 1_700_000_000_000 })),
          false,
        );
        assert.equal(
          isUserSubscriptionActive(makeProfile({ isPro: true, proExpiresAt: 1_699_999_999_999 })),
          false,
        );
        assert.equal(
          isUserSubscriptionActive(makeProfile({ isPro: true, proExpiresAt: 1_700_000_000_001 })),
          true,
        );
      } finally {
        Date.now = realNow;
      }
    });

    it('prioritizes explicit subscriptionEndDate over proExpiresAt', () => {
      const past = Date.now() - 10_000;
      const future = Date.now() + 10_000;
      assert.equal(
        isUserSubscriptionActive(
          makeProfile({ isPro: true, subscriptionEndDate: past, proExpiresAt: future }),
        ),
        false,
      );
      assert.equal(
        isUserSubscriptionActive(
          makeProfile({ isPro: true, subscriptionEndDate: future, proExpiresAt: past }),
        ),
        true,
      );
      assert.equal(
        isUserSubscriptionActive(
          makeProfile({ isPro: true, subscriptionEndDate: null, proExpiresAt: past }),
        ),
        true,
      );
    });

    it('handles zeroed subscriptionEndDate fallback, ISO strings, numeric strings, and Firestore timestamps', () => {
      const future = Date.now() + 86_400_000;
      const futureIso = new Date(future).toISOString();

      assert.equal(parseTimestampMs(undefined), undefined);
      assert.equal(parseTimestampMs(null), null);
      assert.equal(parseTimestampMs(0), 0);
      assert.equal(parseTimestampMs(String(future)), future);
      assert.equal(parseTimestampMs(futureIso), Date.parse(futureIso));
      assert.equal(parseTimestampMs({ toMillis: () => future }), future);
      assert.equal(parseTimestampMs({ seconds: Math.floor(future / 1000) }), Math.floor(future / 1000) * 1000);

      // Zeroed subscriptionEndDate should fall back to valid positive proExpiresAt
      assert.equal(
        resolveUserSubscriptionEndMs({ subscriptionEndDate: 0, proExpiresAt: future }),
        future,
      );
      assert.equal(
        isUserSubscriptionActive(makeProfile({ isPro: true, subscriptionEndDate: 0, proExpiresAt: future })),
        true,
      );
      // Zeroed with no proExpiresAt remains expired (false)
      assert.equal(
        isUserSubscriptionActive(makeProfile({ isPro: true, subscriptionEndDate: 0 })),
        false,
      );

      // Non-number serialized values still unlock until expiry
      assert.equal(
        isUserSubscriptionActive(
          makeProfile({ isPro: true, subscriptionEndDate: futureIso as unknown as number }),
        ),
        true,
      );
      assert.equal(
        isUserSubscriptionActive(
          makeProfile({
            isPremium: true,
            subscriptionEndDate: { toMillis: () => future } as unknown as number,
          }),
        ),
        true,
      );

      // Formatting helper
      assert.equal(formatSubscriptionEndDateUz(null), 'Cheksiz muddat');
      assert.match(formatSubscriptionEndDateUz(Date.UTC(2027, 0, 29, 12, 0, 0)), /29.*01.*2027/);
    });
  });

  describe('daily free limit tracking', () => {
    it('returns zero count for empty, stale, or malformed storage', () => {
      const today = getTodayDateKey();
      assert.deepEqual(getDailyFreeUsage('u1'), { date: today, completedCount: 0 });

      memoryStorage.setItem(
        'pm_daily_free_v1_u1',
        JSON.stringify({ date: '2020-01-01', completedCount: 4 }),
      );
      assert.deepEqual(getDailyFreeUsage('u1'), { date: today, completedCount: 0 });

      memoryStorage.setItem('pm_daily_free_v1_u1', '{broken-json');
      assert.deepEqual(getDailyFreeUsage('u1'), { date: today, completedCount: 0 });

      memoryStorage.setItem(
        'pm_daily_free_v1_u1',
        JSON.stringify({ date: today, completedCount: -3 }),
      );
      assert.deepEqual(getDailyFreeUsage('u1'), { date: today, completedCount: 0 });
    });

    it('accumulates completed counts, ignores negatives, and triggers daily limit at 5', () => {
      assert.equal(DAILY_FREE_LIMIT, 5);
      recordDailyFreeUsage('student_a', 2);
      assert.equal(hasReachedDailyFreeLimit('student_a'), false);

      recordDailyFreeUsage('student_a', -5);
      assert.equal(getDailyFreeUsage('student_a').completedCount, 2);

      recordDailyFreeUsage('student_a', 2);
      assert.equal(getDailyFreeUsage('student_a').completedCount, 4);
      assert.equal(hasReachedDailyFreeLimit('student_a'), false);

      recordDailyFreeUsage('student_a', 1);
      assert.equal(getDailyFreeUsage('student_a').completedCount, 5);
      assert.equal(hasReachedDailyFreeLimit('student_a'), true);

      // Different user remains independent
      assert.equal(hasReachedDailyFreeLimit('student_b'), false);
    });

    it('sanitizes unsafe uid characters and defaults empty uid to guest', () => {
      recordDailyFreeUsage('', 3);
      assert.equal(getDailyFreeUsage('guest').completedCount, 3);

      recordDailyFreeUsage('user:with/bad chars!', 2);
      assert.equal(getDailyFreeUsage('user:with/bad chars!').completedCount, 2);
      assert.ok(memoryStorage.store.has('pm_daily_free_v1_user_with_bad_chars_'));
    });

    it('handles localStorage read/write exceptions gracefully', () => {
      (globalThis as { window?: unknown }).window = {
        localStorage: {
          getItem: () => {
            throw new Error('blocked');
          },
          setItem: () => {
            throw new Error('quota');
          },
        },
      };
      const today = getTodayDateKey();
      assert.deepEqual(getDailyFreeUsage('u_err'), { date: today, completedCount: 0 });
      assert.deepEqual(recordDailyFreeUsage('u_err', 3), { date: today, completedCount: 3 });
      assert.equal(hasReachedDailyFreeLimit('u_err'), false);
    });
  });

  describe('getExamCountdown', () => {
    it('targets July 1 of the current year when before exam start', () => {
      const now = new Date(2026, 5, 29, 6, 30, 0, 0); // June 29, 2026 06:30
      const countdown = getExamCountdown(now);
      assert.equal(countdown.targetYear, 2026);
      assert.equal(countdown.days, 2);
      assert.equal(countdown.hours, 2);
      assert.equal(countdown.minutes, 30);
      assert.equal(countdown.targetDateLabel, '1-iyul, 2026-yil');
    });

    it('rolls over to next year when at or after July 1 09:00', () => {
      const exact = new Date(2026, 6, 1, 9, 0, 0, 0); // July 1, 2026 09:00
      const countdown = getExamCountdown(exact);
      assert.equal(countdown.targetYear, 2027);
      assert.equal(countdown.days, 365);
      assert.equal(countdown.hours, 0);
      assert.equal(countdown.minutes, 0);
      assert.equal(countdown.targetDateLabel, '1-iyul, 2027-yil');
    });
  });

  describe('device trial locking', () => {
    it('returns false and empty array for missing or malformed storage', () => {
      assert.equal(hasDeviceTrialQuestions(), false);
      assert.deepEqual(getDeviceTrialQuestions(), []);

      memoryStorage.setItem(DEVICE_TRIAL_STORAGE_KEY, '{invalid-json');
      assert.equal(hasDeviceTrialQuestions(), false);
      assert.deepEqual(getDeviceTrialQuestions(), []);

      memoryStorage.setItem(
        DEVICE_TRIAL_STORAGE_KEY,
        JSON.stringify({ version: 1, savedAt: Date.now(), questionIds: [], questions: [] }),
      );
      assert.equal(hasDeviceTrialQuestions(), false);
      assert.deepEqual(getDeviceTrialQuestions(), []);
    });

    it('ignores empty input and does not lock storage', () => {
      assert.deepEqual(saveDeviceTrialQuestions([]), []);
      assert.equal(hasDeviceTrialQuestions(), false);
    });

    it('caps the locked trial to 5 questions and preserves exact order', () => {
      const batch = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'].map((id) => makeQuestion(id));
      const saved = saveDeviceTrialQuestions(batch);

      assert.equal(DEVICE_TRIAL_LIMIT, 5);
      assert.equal(hasDeviceTrialQuestions(), true);
      assert.deepEqual(saved.map((q) => q.id), ['q1', 'q2', 'q3', 'q4', 'q5']);
      assert.deepEqual(
        getDeviceTrialQuestions().map((q) => q.id),
        ['q1', 'q2', 'q3', 'q4', 'q5'],
      );
    });

    it('does not overwrite the first locked 5 questions on subsequent calls', () => {
      const first = ['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => makeQuestion(id));
      const second = ['b1', 'b2', 'b3', 'b4', 'b5'].map((id) => makeQuestion(id));

      saveDeviceTrialQuestions(first);
      const afterSecond = saveDeviceTrialQuestions(second);

      assert.deepEqual(afterSecond.map((q) => q.id), ['a1', 'a2', 'a3', 'a4', 'a5']);
      assert.deepEqual(
        getDeviceTrialQuestions().map((q) => q.id),
        ['a1', 'a2', 'a3', 'a4', 'a5'],
      );
    });

    it('falls back to compact ID-only storage on quota error and reconstructs in original order', () => {
      let writeAttempts = 0;
      const quotaStorage = {
        getItem: (key: string) => memoryStorage.getItem(key),
        setItem: (key: string, value: string) => {
          writeAttempts += 1;
          if (writeAttempts === 1) {
            throw new Error('QuotaExceededError');
          }
          memoryStorage.setItem(key, value);
        },
        removeItem: (key: string) => memoryStorage.removeItem(key),
      };
      (globalThis as { window?: unknown }).window = { localStorage: quotaStorage };

      const first = ['k3', 'k1', 'k5', 'k2', 'k4'].map((id) => makeQuestion(id));
      saveDeviceTrialQuestions(first);

      assert.equal(writeAttempts, 2);
      assert.equal(hasDeviceTrialQuestions(), true);
      const rawStored = JSON.parse(memoryStorage.getItem(DEVICE_TRIAL_STORAGE_KEY) || '{}');
      assert.equal(rawStored.questions, undefined);
      assert.deepEqual(rawStored.questionIds, ['k3', 'k1', 'k5', 'k2', 'k4']);

      // Without fallbackPool, ID-only returns empty
      assert.deepEqual(getDeviceTrialQuestions(), []);

      // With shuffled fallbackPool, restores exact original order
      const shuffledPool = ['k1', 'k2', 'k3', 'k4', 'k5', 'k9'].map((id) => makeQuestion(id));
      assert.deepEqual(
        getDeviceTrialQuestions(shuffledPool).map((q) => q.id),
        ['k3', 'k1', 'k5', 'k2', 'k4'],
      );
    });

    it('isolates locked 5-question trials per subject and rejects cross-subject leakage', () => {
      const mathBatch = ['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => makeQuestion(id, id, 'matematika'));
      const logicBatch = ['l1', 'l2', 'l3', 'l4', 'l5'].map((id) => makeQuestion(id, id, 'mantiq'));
      const engBatch = ['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => makeQuestion(id, id, 'ingliz_tili'));

      saveDeviceTrialQuestions(mathBatch, 'matematika');
      saveDeviceTrialQuestions([...mathBatch.slice(0, 2), ...logicBatch], 'mantiq');
      saveDeviceTrialQuestions(engBatch, 'ingliz_tili');

      assert.equal(getDeviceTrialStorageKey('aralash'), DEVICE_TRIAL_STORAGE_KEY);
      assert.equal(getDeviceTrialStorageKey('matematika'), `${DEVICE_TRIAL_STORAGE_KEY}_matematika`);
      assert.equal(hasDeviceTrialQuestions('aralash'), false);

      assert.deepEqual(
        getDeviceTrialQuestions([], 'matematika').map((q) => q.subject),
        ['matematika', 'matematika', 'matematika', 'matematika', 'matematika'],
      );
      assert.deepEqual(
        getDeviceTrialQuestions([], 'mantiq').map((q) => q.id),
        ['l1', 'l2', 'l3', 'l4', 'l5'],
      );
      assert.deepEqual(
        getDeviceTrialQuestions([], 'ingliz_tili').map((q) => q.id),
        ['e1', 'e2', 'e3', 'e4', 'e5'],
      );

      // forceReplace updates the locked mixed slot
      const mixed = [mathBatch[0], logicBatch[0], engBatch[0], mathBatch[1], logicBatch[1]];
      saveDeviceTrialQuestions(mixed, 'aralash');
      const replacement = [mathBatch[2], logicBatch[2], engBatch[2], mathBatch[3], logicBatch[3]];
      saveDeviceTrialQuestions(replacement, 'aralash', { forceReplace: true });
      assert.deepEqual(
        getDeviceTrialQuestions([], 'aralash').map((q) => q.id),
        ['m3', 'l3', 'e3', 'm4', 'l4'],
      );
    });

    it('selectBalancedMixedQuestions returns 5 questions spanning all 3 subjects', () => {
      const pool = [
        ...['m1', 'm2', 'm3', 'm4', 'm5'].map((id) => makeQuestion(id, id, 'matematika')),
        ...['l1', 'l2', 'l3', 'l4', 'l5'].map((id) => makeQuestion(id, id, 'mantiq')),
        ...['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => makeQuestion(id, id, 'ingliz_tili')),
      ];
      const picked = selectBalancedMixedQuestions(pool, 0, 5);
      assert.equal(picked.length, 5);
      const subjects = new Set(picked.map((q) => q.subject));
      assert.equal(subjects.has('matematika'), true);
      assert.equal(subjects.has('mantiq'), true);
      assert.equal(subjects.has('ingliz_tili'), true);
      assert.equal(new Set(picked.map((q) => q.id)).size, 5);
    });

    it('locks 1v1 duel trial to the exact same 7 questions on rematch', () => {
      assert.equal(DUEL_TRIAL_LIMIT, 7);
      assert.equal(hasDuelTrialQuestions(), false);

      const firstBatch = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9'].map((id) =>
        makeQuestion(id),
      );
      const saved = saveDuelTrialQuestions(firstBatch);
      assert.equal(hasDuelTrialQuestions(), true);
      assert.deepEqual(
        saved.map((q) => q.id),
        ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'],
      );

      // Subsequent rematch call with a completely different pool keeps original 7
      const secondBatch = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7'].map((id) => makeQuestion(id));
      const replayed = saveDuelTrialQuestions(secondBatch);
      assert.deepEqual(
        replayed.map((q) => q.id),
        ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'],
      );
      assert.deepEqual(
        getDuelTrialQuestions().map((q) => q.id),
        ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'],
      );

      // Stored independently from the 5-question practice trial
      assert.notEqual(DUEL_TRIAL_STORAGE_KEY, DEVICE_TRIAL_STORAGE_KEY);
      assert.equal(hasDeviceTrialQuestions('aralash'), false);
    });

    it('isolates Skill Tree domain trial scopes strictly across all 4 domains', () => {
      const mathQ = makeQuestion('nm1', '2 + 2 nechaga teng?', 'matematika');
      const ctQ = { ...makeQuestion('nct1', 'Rostgo‘y va yolg‘onchi mantiqiy xulosa', 'mantiq'), topic: 'Mantiqiy xulosa' };
      const psQ = { ...makeQuestion('nps1', '5 kishi necha xil usulda qo‘l siqishadi?', 'mantiq'), topic: 'Kombinatorika' };
      const enQ = { ...makeQuestion('nen1', 'Choose the correct tense verb', 'ingliz_tili'), topic: 'Grammar' };

      const mathScope = getNodeTrialScope('matematika');
      const ctScope = getNodeTrialScope('critical_thinking');
      const psScope = getNodeTrialScope('problem_solving');
      const enScope = getNodeTrialScope('ingliz_tili');

      assert.equal(getTrialFetchSubject(mathScope), 'matematika');
      assert.equal(getTrialFetchSubject(ctScope), 'mantiq');
      assert.equal(getTrialFetchSubject(psScope), 'aralash');
      assert.equal(getTrialFetchSubject(enScope), 'ingliz_tili');

      assert.equal(matchesTrialScope(mathQ, mathScope), true);
      assert.equal(matchesTrialScope(enQ, mathScope), false);
      assert.equal(matchesTrialScope(ctQ, ctScope), true);
      assert.equal(matchesTrialScope(psQ, ctScope), false);
      assert.equal(matchesTrialScope(psQ, psScope), true);
      assert.equal(matchesTrialScope(ctQ, psScope), false);
      assert.equal(matchesTrialScope(enQ, enScope), true);
      assert.equal(matchesTrialScope(mathQ, enScope), false);

      saveDeviceTrialQuestions([enQ, mathQ, ctQ, psQ], mathScope);
      assert.deepEqual(getDeviceTrialQuestions([], mathScope).map((q) => q.id), ['nm1']);
      saveDeviceTrialQuestions([mathQ, ctQ, psQ, enQ], ctScope);
      assert.deepEqual(getDeviceTrialQuestions([], ctScope).map((q) => q.id), ['nct1']);
      saveDeviceTrialQuestions([mathQ, ctQ, psQ, enQ], psScope);
      assert.deepEqual(getDeviceTrialQuestions([], psScope).map((q) => q.id), ['nps1']);
      saveDeviceTrialQuestions([mathQ, ctQ, psQ, enQ], enScope);
      assert.deepEqual(getDeviceTrialQuestions([], enScope).map((q) => q.id), ['nen1']);
    });
  });
});
