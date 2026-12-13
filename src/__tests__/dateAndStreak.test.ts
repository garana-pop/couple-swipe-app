import {
  diffIsoDays,
  formatCalendarDateInTimeZone,
  getLocalCalendarDateKey,
  shiftIsoDate,
} from '../lib/dateUtils';
import { buildEffectiveCalendarDays, computePairStats } from '../lib/pairStats';
import type { CalendarDaySummary, HistoryDayItem, Question } from '../types';

const SAMPLE_Q1: Question = {
  id: 'q1',
  categoryKey: 'lifestyle',
  category: '暮らし',
  title: '朝型？夜型？',
  choices: { UP: 'A', DOWN: 'B', LEFT: 'C', RIGHT: 'D' },
  matchRule: 'mirror_up_down',
};

const SAMPLE_Q2: Question = {
  id: 'q2',
  categoryKey: 'food',
  category: '食',
  title: '好きな麺は？',
  choices: { UP: 'A', DOWN: 'B', LEFT: 'C', RIGHT: 'D' },
  matchRule: 'exact',
};

function makeCalDay(
  quizDate: string,
  overrides: Partial<CalendarDaySummary> = {}
): CalendarDaySummary {
  return {
    quizDate,
    totalQuestions: 3,
    myAnsweredCount: 3,
    partnerAnsweredCount: 3,
    isMyCompleted: true,
    isPartnerCompleted: true,
    isRevealed: true,
    ...overrides,
  };
}

describe('dateUtils (date & timezone boundaries)', () => {
  it('shifts ISO dates across month, year, and leap-year boundaries', () => {
    expect(shiftIsoDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftIsoDate('2025-12-31', 1)).toBe('2026-01-01');
    // Leap year 2024 vs non-leap year 2026
    expect(shiftIsoDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftIsoDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(shiftIsoDate('2026-02-28', 1)).toBe('2026-03-01');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('returns invalid date inputs unchanged', () => {
    expect(shiftIsoDate('invalid-date', -1)).toBe('invalid-date');
    expect(shiftIsoDate('2026-02-30', 1)).toBe('2026-02-30');
  });

  it('calculates day differences accurately across year boundaries', () => {
    expect(diffIsoDays('2025-12-31', '2026-01-01')).toBe(1);
    expect(diffIsoDays('2024-02-28', '2024-03-01')).toBe(2);
    expect(diffIsoDays('2026-01-05', '2026-01-01')).toBe(0);
  });

  it('resolves different calendar dates for the same UTC instant across timezones', () => {
    // 2026-03-01T15:30:00Z -> Asia/Tokyo (+09:00) is 2026-03-02 00:30,
    // UTC is 2026-03-01, America/Los_Angeles (-08:00) is 2026-03-01 07:30
    const instant = new Date('2026-03-01T15:30:00Z');
    expect(formatCalendarDateInTimeZone(instant, 'Asia/Tokyo')).toBe('2026-03-02');
    expect(formatCalendarDateInTimeZone(instant, 'UTC')).toBe('2026-03-01');
    expect(formatCalendarDateInTimeZone(instant, 'America/Los_Angeles')).toBe('2026-03-01');

    // 2026-01-01T02:00:00Z -> America/New_York (-05:00) is still 2025-12-31
    const newYearUtc = new Date('2026-01-01T02:00:00Z');
    expect(formatCalendarDateInTimeZone(newYearUtc, 'America/New_York')).toBe('2025-12-31');
    expect(formatCalendarDateInTimeZone(newYearUtc, 'Asia/Tokyo')).toBe('2026-01-01');
  });

  it('formats local calendar date key consistently as YYYY-MM-DD', () => {
    const sample = new Date(2026, 0, 5, 23, 59, 59); // local Jan 5, 2026
    expect(getLocalCalendarDateKey(sample)).toBe('2026-01-05');
  });
});

describe('computePairStats (streak, unanswered days, match stats)', () => {
  it('computes active streak anchored on today when today is revealed', () => {
    const calendar: Record<string, CalendarDaySummary> = {
      '2025-12-30': makeCalDay('2025-12-30'),
      '2025-12-31': makeCalDay('2025-12-31'),
      '2026-01-01': makeCalDay('2026-01-01'),
    };

    const stats = computePairStats({
      effectiveCalendarDays: calendar,
      historyDays: [],
      hasPair: true,
      pairStartDate: '2025-12-30',
      todayDate: '2026-01-01',
      isMyCompleted: true,
      isPartnerCompleted: true,
      todayMatchDetails: [],
      otherCategoryLabel: 'その他',
    });

    expect(stats.currentStreak).toBe(3);
    expect(stats.isTodayIncludedInStreak).toBe(true);
    expect(stats.totalRevealedDays).toBe(3);
    expect(stats.myUnansweredDays).toBe(0);
  });

  it('keeps streak alive from yesterday when today is not yet revealed', () => {
    const calendar: Record<string, CalendarDaySummary> = {
      '2026-02-27': makeCalDay('2026-02-27'),
      '2026-02-28': makeCalDay('2026-02-28'),
      '2026-03-01': makeCalDay('2026-03-01', {
        myAnsweredCount: 1,
        partnerAnsweredCount: 0,
        isMyCompleted: false,
        isPartnerCompleted: false,
        isRevealed: false,
      }),
    };

    const stats = computePairStats({
      effectiveCalendarDays: calendar,
      historyDays: [],
      hasPair: true,
      pairStartDate: '2026-02-27',
      todayDate: '2026-03-01',
      isMyCompleted: false,
      isPartnerCompleted: false,
      todayMatchDetails: [],
      otherCategoryLabel: 'その他',
    });

    expect(stats.currentStreak).toBe(2);
    expect(stats.isTodayIncludedInStreak).toBe(false);
    expect(stats.totalRevealedDays).toBe(2);
    expect(stats.myUnansweredDays).toBe(1);
    expect(stats.myPastUnansweredDays).toBe(0);
  });

  it('resets streak to 0 when both today and yesterday are not revealed', () => {
    const calendar: Record<string, CalendarDaySummary> = {
      '2026-05-01': makeCalDay('2026-05-01'),
      '2026-05-02': makeCalDay('2026-05-02'),
    };

    const stats = computePairStats({
      effectiveCalendarDays: calendar,
      historyDays: [],
      hasPair: true,
      pairStartDate: '2026-05-01',
      todayDate: '2026-05-04',
      isMyCompleted: false,
      isPartnerCompleted: false,
      todayMatchDetails: [],
      otherCategoryLabel: 'その他',
    });

    expect(stats.currentStreak).toBe(0);
    expect(stats.isTodayIncludedInStreak).toBe(false);
    expect(stats.totalRevealedDays).toBe(2);
    expect(stats.myPastUnansweredDays).toBe(1); // 2026-05-03
    expect(stats.myUnansweredDays).toBe(2); // 2026-05-03 + 2026-05-04
  });

  it('tracks past partner-answered days and avoids double-counting today in match rate', () => {
    const historyDays: HistoryDayItem[] = [
      {
        quizDate: '2026-06-01',
        totalQuestions: 2,
        myAnsweredCount: 2,
        partnerAnsweredCount: 2,
        isMyCompleted: true,
        isPartnerCompleted: true,
        isRevealed: true,
        isPremiumUnlocked: false,
        canAnswerPastDay: false,
        isLockedPastDay: false,
        items: [
          { question: SAMPLE_Q1, myAnswer: 'UP', partnerAnswer: 'DOWN', isMatched: true },
          { question: SAMPLE_Q2, myAnswer: 'LEFT', partnerAnswer: 'RIGHT', isMatched: false },
        ],
      },
    ];

    const effectiveCalendarDays = buildEffectiveCalendarDays({
      calendarDays: {
        '2026-06-02': makeCalDay('2026-06-02', {
          myAnsweredCount: 0,
          partnerAnsweredCount: 3,
          isMyCompleted: false,
          isPartnerCompleted: true,
          isRevealed: false,
        }),
      },
      historyDays,
      hasPair: true,
      todayDate: '2026-06-03',
      dayStatus: {
        totalQuestions: 2,
        myAnsweredCount: 2,
        partnerAnsweredCount: 2,
        isMyCompleted: true,
        isPartnerCompleted: true,
        isRevealed: true,
      },
      questions: [SAMPLE_Q1, SAMPLE_Q2],
      myAnswers: { q1: 'UP', q2: 'LEFT' },
      isMyCompleted: true,
      isPartnerCompleted: true,
    });

    const stats = computePairStats({
      effectiveCalendarDays,
      historyDays,
      hasPair: true,
      pairStartDate: '2026-06-01',
      todayDate: '2026-06-03',
      isMyCompleted: true,
      isPartnerCompleted: true,
      todayMatchDetails: [
        { question: SAMPLE_Q1, myAnswer: 'UP', partnerAnswer: 'DOWN', isMatched: true },
        { question: SAMPLE_Q2, myAnswer: 'LEFT', partnerAnswer: 'LEFT', isMatched: true },
      ],
      otherCategoryLabel: 'その他',
    });

    expect(stats.currentStreak).toBe(1); // 06-02 gap breaks streak from 06-01
    expect(stats.totalRevealedDays).toBe(2);
    expect(stats.myPastUnansweredDays).toBe(1);
    expect(stats.pastPartnerAnsweredUnansweredDays).toBe(1);
    expect(stats.totalBothAnsweredQuestions).toBe(4);
    expect(stats.overallMatchRate).toBe(75); // 3/4
    expect(stats.categoryStats[0]).toMatchObject({
      categoryKey: 'lifestyle',
      matched: 2,
      total: 2,
      percentage: 100,
    });
  });
});
