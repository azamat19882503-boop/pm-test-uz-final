import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RANKS,
  getRankInfo,
  getTodayDateKey,
  getYesterdayDateKey,
  computeNextStreak,
} from '../gamification.ts';

describe('gamification', () => {
  describe('RANKS', () => {
    it('defines strictly ascending contiguous XP thresholds ending with null maxXp', () => {
      assert.equal(RANKS[0].minXp, 0);
      for (let i = 1; i < RANKS.length; i++) {
        assert.equal(RANKS[i].minXp, RANKS[i - 1].maxXp);
      }
      assert.equal(RANKS[RANKS.length - 1].maxXp, null);
    });
  });

  describe('getRankInfo', () => {
    it('clamps negative XP to 0 and floors decimal XP', () => {
      assert.deepEqual(getRankInfo(-50), {
        title: 'Izlanuvchi',
        minXp: 0,
        maxXp: 500,
        nextTitle: 'Bilimdon',
        progressPercent: 0,
        xpToNext: 500,
      });

      const floored = getRankInfo(250.9);
      assert.equal(floored.title, 'Izlanuvchi');
      assert.equal(floored.progressPercent, 50);
      assert.equal(floored.xpToNext, 250);
    });

    it('transitions accurately at rank boundaries', () => {
      assert.equal(getRankInfo(499).title, 'Izlanuvchi');
      assert.equal(getRankInfo(499).xpToNext, 1);

      const bilimdon = getRankInfo(500);
      assert.equal(bilimdon.title, 'Bilimdon');
      assert.equal(bilimdon.nextTitle, 'Mantiq Ustasi');
      assert.equal(bilimdon.progressPercent, 0);
      assert.equal(bilimdon.xpToNext, 1000);

      assert.equal(getRankInfo(1000).progressPercent, 50);
      assert.equal(getRankInfo(1499).title, 'Bilimdon');

      const master = getRankInfo(1500);
      assert.equal(master.title, 'Mantiq Ustasi');
      assert.equal(master.nextTitle, 'Prezident maktabi nomzodi');
      assert.equal(master.xpToNext, 2000);

      assert.equal(getRankInfo(3499).title, 'Mantiq Ustasi');
    });

    it('caps top rank at 100% progress with no next rank', () => {
      for (const xp of [3500, 12000]) {
        assert.deepEqual(getRankInfo(xp), {
          title: 'Prezident maktabi nomzodi',
          minXp: 3500,
          maxXp: null,
          nextTitle: null,
          progressPercent: 100,
          xpToNext: 0,
        });
      }
    });
  });

  describe('date keys and computeNextStreak', () => {
    it('formats date keys as zero-padded YYYY-MM-DD', () => {
      const sample = new Date(2026, 0, 5); // 2026-01-05 local
      assert.equal(getTodayDateKey(sample), '2026-01-05');
    });

    it('computes yesterday as strictly one calendar day before today', () => {
      const today = getTodayDateKey();
      const yesterday = getYesterdayDateKey();
      assert.notEqual(today, yesterday);
      assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(yesterday, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(yesterday < today);
    });

    it('keeps streak on same day, increments on yesterday, and resets on older dates', () => {
      const today = getTodayDateKey();
      const yesterday = getYesterdayDateKey();

      assert.equal(computeNextStreak(today, 4), 4);
      assert.equal(computeNextStreak(today, 0), 1);
      assert.equal(computeNextStreak(yesterday, 4), 5);
      assert.equal(computeNextStreak('2020-01-01', 12), 1);
      assert.equal(computeNextStreak('', 7), 1);
    });
  });
});
