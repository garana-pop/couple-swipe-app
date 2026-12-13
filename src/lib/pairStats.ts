import type {
  CalendarDaySummary,
  CategoryMatchStat,
  HistoryDayItem,
  PairStats,
  Question,
  QuestionCategoryKey,
  SwipeDirection,
} from '../types';
import { shiftIsoDate } from './dateUtils';
import { evaluateMatch } from './matchLogic';

export interface DayStatus {
  totalQuestions: number;
  myAnsweredCount: number;
  partnerAnsweredCount: number;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  isRevealed: boolean;
}

export interface MatchSummaryDetail {
  question: Question;
  myAnswer?: SwipeDirection;
  partnerAnswer?: SwipeDirection;
  isMatched: boolean;
}

export interface MatchSummary {
  total: number;
  matchedCount: number;
  percentage: number;
  details: MatchSummaryDetail[];
}

export function computeMatchSummary(
  questions: Question[],
  myAnswers: Record<string, SwipeDirection>,
  partnerAnswers: Record<string, SwipeDirection>
): MatchSummary {
  const details: MatchSummaryDetail[] = questions.map((q) => {
    const my = myAnswers[q.id];
    const partner = partnerAnswers[q.id];
    const isMatched = evaluateMatch(q, my, partner);
    return {
      question: q,
      myAnswer: my,
      partnerAnswer: partner,
      isMatched,
    };
  });

  const matchedCount = details.filter((d) => d.isMatched).length;
  const total = questions.length;
  const percentage = total > 0 ? Math.round((matchedCount / total) * 100) : 0;

  return {
    total,
    matchedCount,
    percentage,
    details,
  };
}

export function buildEffectiveCalendarDays(params: {
  calendarDays: Record<string, CalendarDaySummary>;
  historyDays: HistoryDayItem[];
  hasPair: boolean;
  todayDate: string;
  dayStatus: DayStatus;
  questions: Question[];
  myAnswers: Record<string, SwipeDirection>;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
}): Record<string, CalendarDaySummary> {
  const {
    calendarDays,
    historyDays,
    hasPair,
    todayDate,
    dayStatus,
    questions,
    myAnswers,
    isMyCompleted,
    isPartnerCompleted,
  } = params;

  const merged: Record<string, CalendarDaySummary> = { ...calendarDays };

  for (const day of historyDays) {
    if (!merged[day.quizDate]) {
      merged[day.quizDate] = {
        quizDate: day.quizDate,
        totalQuestions: day.totalQuestions,
        myAnsweredCount: day.myAnsweredCount,
        partnerAnsweredCount: day.partnerAnsweredCount,
        isMyCompleted: day.isMyCompleted,
        isPartnerCompleted: day.isPartnerCompleted,
        isRevealed: day.isRevealed,
      };
    }
  }

  if (hasPair && todayDate) {
    const myCount = Math.max(
      dayStatus.myAnsweredCount,
      questions.filter((q) => Boolean(myAnswers[q.id])).length
    );
    const totalQ = Math.max(dayStatus.totalQuestions, questions.length);
    merged[todayDate] = {
      quizDate: todayDate,
      totalQuestions: totalQ,
      myAnsweredCount: myCount,
      partnerAnsweredCount: dayStatus.partnerAnsweredCount,
      isMyCompleted,
      isPartnerCompleted,
      isRevealed: dayStatus.isRevealed || (isMyCompleted && isPartnerCompleted),
    };
  }

  return merged;
}

export function computePairStats(params: {
  effectiveCalendarDays: Record<string, CalendarDaySummary>;
  historyDays: HistoryDayItem[];
  hasPair: boolean;
  pairStartDate: string | null;
  todayDate: string;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  todayMatchDetails: MatchSummaryDetail[];
  otherCategoryLabel: string;
}): PairStats {
  const {
    effectiveCalendarDays,
    historyDays,
    hasPair,
    pairStartDate,
    todayDate,
    isMyCompleted,
    isPartnerCompleted,
    todayMatchDetails,
    otherCategoryLabel,
  } = params;

  const revealedDates = new Set<string>();
  const historyDatesSet = new Set<string>();
  const categoryAcc = new Map<
    string,
    { categoryKey?: QuestionCategoryKey; label: string; matched: number; total: number }
  >();
  let totalMatched = 0;
  let totalBoth = 0;

  const addCategoryItem = (q: Question, matched: boolean) => {
    const groupKey = q.categoryKey ?? (q.category || 'other');
    const label = q.category || otherCategoryLabel;
    const prev = categoryAcc.get(groupKey) ?? {
      categoryKey: q.categoryKey,
      label,
      matched: 0,
      total: 0,
    };
    categoryAcc.set(groupKey, {
      categoryKey: q.categoryKey ?? prev.categoryKey,
      label,
      matched: prev.matched + (matched ? 1 : 0),
      total: prev.total + 1,
    });
  };

  for (const rec of Object.values(effectiveCalendarDays)) {
    if (rec.isRevealed) {
      revealedDates.add(rec.quizDate);
    }
  }

  for (const day of historyDays) {
    historyDatesSet.add(day.quizDate);
    if (day.isRevealed) {
      revealedDates.add(day.quizDate);
    }
    for (const item of day.items) {
      if (!item.myAnswer || !item.partnerAnswer) continue;
      totalBoth++;
      if (item.isMatched) totalMatched++;
      addCategoryItem(item.question, item.isMatched);
    }
  }

  if (
    isMyCompleted &&
    isPartnerCompleted &&
    !historyDatesSet.has(todayDate) &&
    todayMatchDetails.length > 0
  ) {
    revealedDates.add(todayDate);
    for (const item of todayMatchDetails) {
      if (!item.myAnswer || !item.partnerAnswer) continue;
      totalBoth++;
      if (item.isMatched) totalMatched++;
      addCategoryItem(item.question, item.isMatched);
    }
  }

  const isTodayIncludedInStreak = revealedDates.has(todayDate);
  let cursor = isTodayIncludedInStreak ? todayDate : shiftIsoDate(todayDate, -1);
  let currentStreak = 0;
  while (revealedDates.has(cursor)) {
    currentStreak++;
    cursor = shiftIsoDate(cursor, -1);
  }

  let myUnansweredDays = 0;
  let myPastUnansweredDays = 0;
  let pastPartnerAnsweredUnansweredDays = 0;

  if (hasPair && todayDate) {
    let effectiveStart = pairStartDate;
    for (const dateKey of Object.keys(effectiveCalendarDays)) {
      if (!effectiveStart || dateKey < effectiveStart) {
        effectiveStart = dateKey;
      }
    }
    if (!effectiveStart || effectiveStart > todayDate) {
      effectiveStart = todayDate;
    }

    let dayCursor = effectiveStart;
    let guard = 0;
    while (dayCursor <= todayDate && guard < 2000) {
      const rec = effectiveCalendarDays[dayCursor];
      if (dayCursor === todayDate) {
        if (!isMyCompleted) {
          myUnansweredDays++;
        }
      } else if (!rec?.isMyCompleted) {
        myPastUnansweredDays++;
        myUnansweredDays++;
        if ((rec?.partnerAnsweredCount ?? 0) > 0) {
          pastPartnerAnsweredUnansweredDays++;
        }
      }
      dayCursor = shiftIsoDate(dayCursor, 1);
      guard++;
    }
  }

  const categoryStats: CategoryMatchStat[] = [...categoryAcc.values()]
    .map((stat) => ({
      categoryKey: stat.categoryKey,
      category: stat.label,
      matched: stat.matched,
      total: stat.total,
      percentage: stat.total > 0 ? Math.round((stat.matched / stat.total) * 100) : 0,
    }))
    .sort((a, b) => b.percentage - a.percentage || b.total - a.total);

  return {
    currentStreak,
    isTodayIncludedInStreak,
    totalRevealedDays: revealedDates.size,
    myUnansweredDays,
    myPastUnansweredDays,
    pastPartnerAnsweredUnansweredDays,
    overallMatchRate: totalBoth > 0 ? Math.round((totalMatched / totalBoth) * 100) : null,
    totalBothAnsweredQuestions: totalBoth,
    categoryStats,
  };
}
