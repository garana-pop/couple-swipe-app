import {
  DAYS_PER_TREE,
  computeCoupleTreeProgress,
  getTreeStageGrowthFraction,
  pickTreeSpecies,
} from '../constants/coupleTree';
import {
  buildInviteQrPayload,
  buildRelinkQrPayload,
  normalizePairingCode,
  parsePairingQrPayload,
} from '../lib/qrPairing';
import { findEligibleReviewMilestone } from '../lib/storeReview';
import { AppLockBypassController, mapLocalAuthErrorToReason } from '../lib/appLock';
import { buildRecapSummary, shiftPeriodKey } from '../lib/recap';
import {
  computeFallbackMaxScheduledDate,
  containsDisallowedLinkOrContact,
  mergeCustomQuestionDelta,
  sanitizeCustomInputText,
} from '../lib/customQuestions';
import type { HistoryDayItem, Question } from '../types';

describe('coupleTree progress & species determinism', () => {
  it('handles 0 days, in-progress tree, exact 100-day completion, and 2nd tree rollover', () => {
    const day0 = computeCoupleTreeProgress(0);
    expect(day0.currentTreeNumber).toBe(1);
    expect(day0.daysInCurrentTree).toBe(0);
    expect(day0.completedTreesCount).toBe(0);
    expect(day0.isCurrentTreeCompleted).toBe(false);
    expect(day0.stage.id).toBe('seed');

    const day100 = computeCoupleTreeProgress(DAYS_PER_TREE);
    expect(day100.currentTreeNumber).toBe(1);
    expect(day100.daysInCurrentTree).toBe(100);
    expect(day100.completedTreesCount).toBe(1);
    expect(day100.isCurrentTreeCompleted).toBe(true);
    expect(day100.stage.id).toBe('fullTree');

    const day101 = computeCoupleTreeProgress(DAYS_PER_TREE + 1);
    expect(day101.currentTreeNumber).toBe(2);
    expect(day101.daysInCurrentTree).toBe(1);
    expect(day101.completedTreesCount).toBe(1);
    expect(day101.isCurrentTreeCompleted).toBe(false);
    expect(day101.stage.id).toBe('sprout');

    // Negative / NaN values clamp safely to 0
    expect(computeCoupleTreeProgress(-5).totalDays).toBe(0);
    expect(computeCoupleTreeProgress(Number.NaN).totalDays).toBe(0);
  });

  it('formats subtle growth fraction toward next stage (e.g. 0/1, 1/3, 3/7, 100/100)', () => {
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(0)).label).toBe('0/1');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(1)).label).toBe('1/3');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(2)).label).toBe('2/3');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(3)).label).toBe('3/7');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(10)).label).toBe('10/20');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(99)).label).toBe('99/100');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(100)).label).toBe('100/100');
    expect(getTreeStageGrowthFraction(computeCoupleTreeProgress(101)).label).toBe('1/3');
  });

  it('picks deterministic species per pair without consecutive duplicates', () => {
    const seqA = Array.from({ length: 20 }, (_, i) => pickTreeSpecies('pair-abc-123', i + 1));
    const seqB = Array.from({ length: 20 }, (_, i) => pickTreeSpecies('pair-abc-123', i + 1));
    expect(seqA).toEqual(seqB);

    for (let i = 1; i < seqA.length; i++) {
      expect(seqA[i]).not.toBe(seqA[i - 1]);
    }
  });
});

describe('qrPairing strict whitelist parsing', () => {
  it('normalizes valid codes and rejects invalid inputs', () => {
    expect(normalizePairingCode(' ab12-cd34 ')).toBe('AB12CD34');
    expect(normalizePairingCode('12345')).toBeNull();
    expect(normalizePairingCode('bad!code')).toBeNull();
  });

  it('parses official HTTPS invite URL, custom scheme relink URL, and raw codes only', () => {
    const inviteUrl = buildInviteQrPayload('abcd1234', 'ja');
    expect(parsePairingQrPayload(inviteUrl)).toBe('ABCD1234');

    const relinkUrl = buildRelinkQrPayload('zx987654');
    expect(parsePairingQrPayload(relinkUrl)).toBe('ZX987654');

    expect(parsePairingQrPayload('XY12-3456')).toBe('XY123456');

    // Reject untrusted hosts, plain HTTP, or arbitrary schemes
    expect(parsePairingQrPayload('https://evil.example.com/couple-swipe-app/?code=ABCD1234')).toBeNull();
    expect(parsePairingQrPayload('http://garana-pop.github.io/couple-swipe-app/?code=ABCD1234')).toBeNull();
    expect(parsePairingQrPayload('WIFI:S:MyWifi;T:WPA;P:secret;;')).toBeNull();
  });
});

describe('storeReview milestone eligibility', () => {
  it('selects highest unprompted milestone and suppresses lower ones', () => {
    expect(findEligibleReviewMilestone(4, [])).toBeNull();
    expect(findEligibleReviewMilestone(5, [])).toBe(5);
    expect(findEligibleReviewMilestone(5, [5])).toBeNull();
    expect(findEligibleReviewMilestone(35, [5])).toBe(30);
    expect(findEligibleReviewMilestone(35, [30])).toBeNull();
    expect(findEligibleReviewMilestone(105, [5, 30])).toBe(100);
  });
});

describe('AppLockBypassController & error mapping', () => {
  it('tracks active bypass deadlines, settle windows, and one-shot return suppression', () => {
    const ctrl = new AppLockBypassController();
    expect(ctrl.getActiveBypassDeadline(1000)).toBeNull();

    const id = ctrl.beginBypass(10_000, 1000);
    expect(ctrl.getActiveBypassDeadline(2000)).toBe(11_000);

    ctrl.endBypass(id, 1500, 2000);
    expect(ctrl.getActiveBypassDeadline(3000)).toBe(3500);
    expect(ctrl.getActiveBypassDeadline(3600)).toBeNull();

    ctrl.suppressNextReturn(5000, 4000);
    expect(ctrl.consumeBackgroundBypassDeadline(4500)).toBe(9000);
    // Consumed on background transition
    expect(ctrl.getActiveBypassDeadline(4600)).toBeNull();
  });

  it('maps expo-local-authentication error codes to failure reasons', () => {
    expect(mapLocalAuthErrorToReason('user_cancel')).toBe('cancelled');
    expect(mapLocalAuthErrorToReason('passcode_not_set')).toBe('not_enrolled');
    expect(mapLocalAuthErrorToReason('lockout')).toBe('lockout');
    expect(mapLocalAuthErrorToReason('unknown_code')).toBe('failed');
  });
});

describe('recap & customQuestions pure helpers', () => {
  it('builds monthly recap summary including changed answers across earlier months', () => {
    const q: Question = {
      id: 'q1',
      categoryKey: 'lifestyle',
      category: '暮らし',
      title: '休日の朝は？',
      choices: { UP: '早起き', DOWN: '昼まで寝る', LEFT: 'カフェ', RIGHT: '散歩' },
      matchRule: 'exact',
    };

    const history: HistoryDayItem[] = [
      {
        quizDate: '2026-01-10',
        totalQuestions: 1,
        myAnsweredCount: 1,
        partnerAnsweredCount: 1,
        isMyCompleted: true,
        isPartnerCompleted: true,
        isRevealed: true,
        isPremiumUnlocked: false,
        canAnswerPastDay: false,
        isLockedPastDay: false,
        items: [{ question: q, myAnswer: 'UP', partnerAnswer: 'DOWN', isMatched: false }],
      },
      {
        quizDate: '2026-07-10',
        totalQuestions: 1,
        myAnsweredCount: 1,
        partnerAnsweredCount: 1,
        isMyCompleted: true,
        isPartnerCompleted: true,
        isRevealed: true,
        isPremiumUnlocked: false,
        canAnswerPastDay: false,
        isLockedPastDay: false,
        items: [{ question: q, myAnswer: 'DOWN', partnerAnswer: 'DOWN', isMatched: true }],
      },
    ];

    const recap = buildRecapSummary(history, 'monthly', '2026-07');
    expect(recap.answeredDaysCount).toBe(1);
    expect(recap.matchRate).toBe(100);
    expect(recap.perfectDaysCount).toBe(1);
    expect(recap.featuredChangedAnswer).toMatchObject({
      questionId: 'q1',
      whoChanged: 'me',
      becameMatched: true,
      earlierDate: '2026-01-10',
      laterDate: '2026-07-10',
    });
    expect(shiftPeriodKey('2026-01', 'monthly', -1)).toBe('2025-12');
  });

  it('sanitizes custom question inputs, blocks links, computes next-month end, and merges deltas', () => {
    expect(sanitizeCustomInputText('  hello\u200B  world  ')).toBe('hello world');
    expect(containsDisallowedLinkOrContact('Check https://example.com now')).toBe(true);
    expect(containsDisallowedLinkOrContact('contact me at a@b.com')).toBe(true);
    expect(containsDisallowedLinkOrContact('今週末どこ行こう？')).toBe(false);

    // End of next month across year boundary and leap/non-leap February
    expect(computeFallbackMaxScheduledDate('2026-12-13')).toBe('2027-01-31');
    expect(computeFallbackMaxScheduledDate('2026-01-15')).toBe('2026-02-28');
    expect(computeFallbackMaxScheduledDate('2024-01-15')).toBe('2024-02-29');

    const merged = mergeCustomQuestionDelta([], [
      {
        id: 'cq1',
        pair_id: 'p1',
        category_key: 'food',
        title: '晩ご飯は？',
        choices: { UP: '和', DOWN: '洋', LEFT: '中', RIGHT: '外食' },
        match_rule: 'exact',
        scheduled_date: '2026-12-14',
        created_at: '2026-12-13T10:00:00Z',
        updated_at: '2026-12-13T10:00:00Z',
      },
    ]);
    expect(merged).toHaveLength(1);

    const afterDelete = mergeCustomQuestionDelta(merged, [{ id: 'cq1', deleted: true }]);
    expect(afterDelete).toHaveLength(0);
  });
});
