import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CategoryMatchStat,
  HistoryDayItem,
  Question,
  QuestionCategoryKey,
  SwipeDirection,
} from '../types';
import { buildQuestionCatalog, evaluateMatch } from '../constants/questions';
import { getCurrentLocale } from '../i18n';
import type { SupportedLocale } from '../i18n/locale';
import { getCachedExtraQuestions } from './storage';

export type RecapPeriodType = 'monthly' | 'yearly';

export interface RecapChangedAnswer {
  questionId: string;
  categoryKey?: QuestionCategoryKey;
  category: string;
  title: string;
  earlierDate: string; // YYYY-MM-DD
  laterDate: string; // YYYY-MM-DD
  daysApart: number;
  whoChanged: 'me' | 'partner' | 'both';
  myBefore?: SwipeDirection;
  myAfter?: SwipeDirection;
  partnerBefore?: SwipeDirection;
  partnerAfter?: SwipeDirection;
  myBeforeLabel?: string;
  myAfterLabel?: string;
  partnerBeforeLabel?: string;
  partnerAfterLabel?: string;
  becameMatched: boolean;
  wasMatchedBefore: boolean;
  isMatchedNow: boolean;
}

export interface RecapSummary {
  periodType: RecapPeriodType;
  /** 'YYYY-MM' (monthly) or 'YYYY' (yearly) */
  periodKey: string;
  answeredDaysCount: number;
  totalBothAnsweredQuestions: number;
  matchedQuestionsCount: number;
  matchRate: number | null;
  perfectDaysCount: number;
  longestStreakDays: number;
  topCategory: CategoryMatchStat | null;
  categoryStats: CategoryMatchStat[];
  changedAnswers: RecapChangedAnswer[];
  featuredChangedAnswer: RecapChangedAnswer | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoUtcMs(isoDate: string): number | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDaysIso(earlierIso: string, laterIso: string): number {
  const a = parseIsoUtcMs(earlierIso);
  const b = parseIsoUtcMs(laterIso);
  if (a === null || b === null) return 0;
  return Math.max(0, Math.round((b - a) / (24 * 60 * 60 * 1000)));
}

export function getPeriodKeyFromDate(isoDate: string, periodType: RecapPeriodType): string {
  if (!ISO_DATE_RE.test(isoDate)) {
    const now = new Date();
    const y = String(now.getFullYear());
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return periodType === 'monthly' ? `${y}-${m}` : y;
  }
  return periodType === 'monthly' ? isoDate.slice(0, 7) : isoDate.slice(0, 4);
}

export function shiftPeriodKey(
  periodKey: string,
  periodType: RecapPeriodType,
  delta: number
): string {
  if (periodType === 'yearly') {
    const y = Number(periodKey.slice(0, 4));
    if (!Number.isFinite(y)) return periodKey;
    return String(y + delta);
  }
  const [yStr, mStr] = periodKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return periodKey;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getEarliestPeriodKey(
  historyDays: HistoryDayItem[],
  todayDate: string,
  pairStartDate: string | null,
  periodType: RecapPeriodType
): string {
  let earliest = getPeriodKeyFromDate(todayDate, periodType);
  if (pairStartDate && ISO_DATE_RE.test(pairStartDate)) {
    const candidate = getPeriodKeyFromDate(pairStartDate, periodType);
    if (candidate < earliest) earliest = candidate;
  }
  for (const day of historyDays) {
    if (!ISO_DATE_RE.test(day.quizDate)) continue;
    const candidate = getPeriodKeyFromDate(day.quizDate, periodType);
    if (candidate < earliest) earliest = candidate;
  }
  return earliest;
}

function isDateInPeriod(
  isoDate: string,
  periodKey: string,
  periodType: RecapPeriodType
): boolean {
  if (!ISO_DATE_RE.test(isoDate)) return false;
  return periodType === 'monthly'
    ? isoDate.startsWith(`${periodKey}-`)
    : isoDate.startsWith(`${periodKey}-`);
}

function computeLongestStreak(sortedUniqueDatesAsc: string[]): number {
  if (sortedUniqueDatesAsc.length === 0) return 0;
  let best = 1;
  let current = 1;
  for (let i = 1; i < sortedUniqueDatesAsc.length; i++) {
    const gap = diffDaysIso(sortedUniqueDatesAsc[i - 1], sortedUniqueDatesAsc[i]);
    if (gap === 1) {
      current += 1;
      if (current > best) best = current;
    } else if (gap > 1) {
      current = 1;
    }
  }
  return best;
}

/**
 * 全履歴（historyDays）から指定月または指定年のリキャップ統計と
 * 「過去（半年前・1年前など）から答えが変わった質問」を算出する純粋関数。
 */
export function buildRecapSummary(
  allHistoryDays: HistoryDayItem[],
  periodType: RecapPeriodType,
  periodKey: string
): RecapSummary {
  // 重複日付を除外し昇順ソート
  const byDate = new Map<string, HistoryDayItem>();
  for (const day of allHistoryDays) {
    if (!ISO_DATE_RE.test(day.quizDate)) continue;
    const existing = byDate.get(day.quizDate);
    if (!existing || day.items.length >= existing.items.length) {
      byDate.set(day.quizDate, day);
    }
  }
  const sortedAsc = Array.from(byDate.values()).sort((a, b) =>
    a.quizDate.localeCompare(b.quizDate)
  );

  // 1. 全履歴から各質問の出現履歴（時系列）を構築（半年前・1年前との比較用）
  interface QuestionOccurrence {
    quizDate: string;
    question: Question;
    myAnswer?: SwipeDirection;
    partnerAnswer?: SwipeDirection;
    isMatched: boolean;
  }
  const occurrencesByQuestion = new Map<string, QuestionOccurrence[]>();
  for (const day of sortedAsc) {
    if (!day.isRevealed) continue;
    for (const item of day.items) {
      if (!item.myAnswer && !item.partnerAnswer) continue;
      const list = occurrencesByQuestion.get(item.question.id) ?? [];
      list.push({
        quizDate: day.quizDate,
        question: item.question,
        myAnswer: item.myAnswer,
        partnerAnswer: item.partnerAnswer,
        isMatched: item.isMatched,
      });
      occurrencesByQuestion.set(item.question.id, list);
    }
  }

  // 2. 対象期間内の統計集計
  const answeredDateSet = new Set<string>();
  let totalBoth = 0;
  let matchedTotal = 0;
  let perfectDaysCount = 0;

  const categoryBuckets = new Map<
    string,
    { categoryKey?: QuestionCategoryKey; category: string; matched: number; total: number }
  >();

  for (const day of sortedAsc) {
    if (!day.isRevealed) continue;
    if (!isDateInPeriod(day.quizDate, periodKey, periodType)) continue;

    let dayBoth = 0;
    let dayMatched = 0;

    for (const item of day.items) {
      if (!item.myAnswer || !item.partnerAnswer) continue;
      dayBoth += 1;
      totalBoth += 1;
      if (item.isMatched) {
        dayMatched += 1;
        matchedTotal += 1;
      }

      const key = item.question.categoryKey ?? item.question.category;
      const bucket = categoryBuckets.get(key) ?? {
        categoryKey: item.question.categoryKey,
        category: item.question.category,
        matched: 0,
        total: 0,
      };
      bucket.total += 1;
      if (item.isMatched) bucket.matched += 1;
      categoryBuckets.set(key, bucket);
    }

    if (dayBoth > 0) {
      answeredDateSet.add(day.quizDate);
      if (dayMatched === dayBoth) {
        perfectDaysCount += 1;
      }
    }
  }

  const answeredDatesAsc = Array.from(answeredDateSet).sort();
  const longestStreakDays = computeLongestStreak(answeredDatesAsc);
  const matchRate = totalBoth > 0 ? Math.round((matchedTotal / totalBoth) * 100) : null;

  const categoryStats: CategoryMatchStat[] = Array.from(categoryBuckets.values())
    .map((b) => ({
      categoryKey: b.categoryKey,
      category: b.category,
      matched: b.matched,
      total: b.total,
      percentage: b.total > 0 ? Math.round((b.matched / b.total) * 100) : 0,
    }))
    .sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      if (b.matched !== a.matched) return b.matched - a.matched;
      return b.total - a.total;
    });

  // 「一番盛り上がったカテゴリ」: 2問以上回答があるカテゴリを優先し、一致数・一致率・回答数で選出
  const qualifiedCats = categoryStats.filter((c) => c.total >= 2);
  const topPool = qualifiedCats.length > 0 ? qualifiedCats : categoryStats;
  const topCategory =
    topPool.length > 0
      ? [...topPool].sort((a, b) => {
          const scoreA = a.matched * 100 + a.percentage;
          const scoreB = b.matched * 100 + b.percentage;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return b.total - a.total;
        })[0]
      : null;

  // 3. 対象期間内で「以前の同じ質問から答えが変わった質問」を抽出
  const changedAnswers: RecapChangedAnswer[] = [];
  for (const [questionId, list] of occurrencesByQuestion.entries()) {
    if (list.length < 2) continue;

    // 対象期間内で最も新しい回答を探す
    const inPeriod = list.filter((occ) =>
      isDateInPeriod(occ.quizDate, periodKey, periodType)
    );
    if (inPeriod.length === 0) continue;

    const latestInPeriod = inPeriod[inPeriod.length - 1];
    // それより前の日付のうち、答えが異なる最も古い（= 経過日数が最も長い）記録を優先
    const earlierCandidates = list.filter((occ) => occ.quizDate < latestInPeriod.quizDate);
    if (earlierCandidates.length === 0) continue;

    let bestEarlier: QuestionOccurrence | null = null;
    for (const candidate of earlierCandidates) {
      const myChanged = Boolean(
        candidate.myAnswer &&
          latestInPeriod.myAnswer &&
          candidate.myAnswer !== latestInPeriod.myAnswer
      );
      const partnerChanged = Boolean(
        candidate.partnerAnswer &&
          latestInPeriod.partnerAnswer &&
          candidate.partnerAnswer !== latestInPeriod.partnerAnswer
      );
      if (myChanged || partnerChanged) {
        bestEarlier = candidate;
        break; // list は昇順なので最初の一致が最も過去（半年〜1年前など）
      }
    }

    if (!bestEarlier) continue;

    const myChanged = Boolean(
      bestEarlier.myAnswer &&
        latestInPeriod.myAnswer &&
        bestEarlier.myAnswer !== latestInPeriod.myAnswer
    );
    const partnerChanged = Boolean(
      bestEarlier.partnerAnswer &&
        latestInPeriod.partnerAnswer &&
        bestEarlier.partnerAnswer !== latestInPeriod.partnerAnswer
    );
    const whoChanged: 'me' | 'partner' | 'both' =
      myChanged && partnerChanged ? 'both' : myChanged ? 'me' : 'partner';

    const q = latestInPeriod.question;
    changedAnswers.push({
      questionId,
      categoryKey: q.categoryKey,
      category: q.category,
      title: q.title,
      earlierDate: bestEarlier.quizDate,
      laterDate: latestInPeriod.quizDate,
      daysApart: diffDaysIso(bestEarlier.quizDate, latestInPeriod.quizDate),
      whoChanged,
      myBefore: bestEarlier.myAnswer,
      myAfter: latestInPeriod.myAnswer,
      partnerBefore: bestEarlier.partnerAnswer,
      partnerAfter: latestInPeriod.partnerAnswer,
      myBeforeLabel: bestEarlier.myAnswer ? q.choices[bestEarlier.myAnswer] : undefined,
      myAfterLabel: latestInPeriod.myAnswer ? q.choices[latestInPeriod.myAnswer] : undefined,
      partnerBeforeLabel: bestEarlier.partnerAnswer
        ? q.choices[bestEarlier.partnerAnswer]
        : undefined,
      partnerAfterLabel: latestInPeriod.partnerAnswer
        ? q.choices[latestInPeriod.partnerAnswer]
        : undefined,
      wasMatchedBefore: bestEarlier.isMatched,
      isMatchedNow: latestInPeriod.isMatched,
      becameMatched: !bestEarlier.isMatched && latestInPeriod.isMatched,
    });
  }

  // 経過日数が長い順（半年前・1年前の変化を最優先）、同率なら新しく一致した変化を優先
  changedAnswers.sort((a, b) => {
    if (b.daysApart !== a.daysApart) return b.daysApart - a.daysApart;
    if (Number(b.becameMatched) !== Number(a.becameMatched)) {
      return Number(b.becameMatched) - Number(a.becameMatched);
    }
    return b.laterDate.localeCompare(a.laterDate);
  });

  return {
    periodType,
    periodKey,
    answeredDaysCount: answeredDatesAsc.length,
    totalBothAnsweredQuestions: totalBoth,
    matchedQuestionsCount: matchedTotal,
    matchRate,
    perfectDaysCount,
    longestStreakDays,
    topCategory,
    categoryStats,
    changedAnswers,
    featuredChangedAnswer: changedAnswers[0] ?? null,
  };
}

/**
 * 年間リキャップや半年〜1年前の変化比較のため、必要に応じて get_pair_history RPC を
 * ページネーション取得して最大 500 日分の履歴を補完する。
 */
export async function loadExtendedRecapHistory(
  supabaseClient: SupabaseClient | null,
  baseHistoryDays: HistoryDayItem[],
  locale: SupportedLocale = getCurrentLocale()
): Promise<HistoryDayItem[]> {
  // 基本履歴が 60 件未満なら全件取得済みのため追加 RPC 不要
  if (!supabaseClient || baseHistoryDays.length < 60) {
    return baseHistoryDays;
  }

  const cachedExtras = await getCachedExtraQuestions();
  const { questionsById } = buildQuestionCatalog(cachedExtras, locale);

  const merged = new Map<string, HistoryDayItem>();
  for (const day of baseHistoryDays) {
    merged.set(day.quizDate, day);
  }

  const PAGE_SIZE = 100;
  const MAX_PAGES = 5; // 最大 560 日分（1年＋比較ベースライン）

  for (let page = 0; page < MAX_PAGES; page++) {
    const offset = baseHistoryDays.length + page * PAGE_SIZE;
    const { data, error } = await supabaseClient.rpc('get_pair_history', {
      p_limit: PAGE_SIZE,
      p_offset: offset,
    });
    if (error || !Array.isArray(data) || data.length === 0) {
      break;
    }

    for (const day of data as Record<string, unknown>[]) {
      const quizDate = typeof day.quiz_date === 'string' ? day.quiz_date : '';
      if (!quizDate) continue;
      const rawAnswers = Array.isArray(day.answers)
        ? (day.answers as Record<string, unknown>[])
        : [];

      const items = rawAnswers
        .map((a) => {
          const qId = typeof a.question_id === 'string' ? a.question_id : '';
          const q = questionsById[qId];
          if (!q) return null;
          const myAns = a.my_answer as SwipeDirection | undefined;
          const partnerAns = a.partner_answer as SwipeDirection | undefined;
          return {
            question: q,
            myAnswer: myAns,
            partnerAnswer: partnerAns,
            isMatched: evaluateMatch(q, myAns, partnerAns),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      merged.set(quizDate, {
        quizDate,
        totalQuestions: Number(
          day.total_questions ??
            (Array.isArray(day.question_ids) ? day.question_ids.length : items.length)
        ),
        myAnsweredCount: Number(day.my_answered_count ?? 0),
        partnerAnsweredCount: Number(day.partner_answered_count ?? 0),
        isMyCompleted: Boolean(day.is_my_completed ?? day.is_revealed),
        isPartnerCompleted: Boolean(day.is_partner_completed ?? day.is_revealed),
        isRevealed: day.is_revealed !== false,
        isPremiumUnlocked: Boolean(day.is_premium_unlocked),
        canAnswerPastDay: Boolean(day.can_answer_past_day),
        isLockedPastDay: Boolean(day.is_locked_past_day),
        items,
      });
    }

    if (data.length < PAGE_SIZE) {
      break;
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.quizDate.localeCompare(a.quizDate));
}
