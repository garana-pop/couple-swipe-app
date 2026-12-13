import { MutableRefObject, useCallback, useMemo, useRef, useState } from 'react';
import {
  DayStatus,
  MatchSummaryDetail,
  buildEffectiveCalendarDays,
  computePairStats,
} from '../lib/pairStats';
import { supabase } from '../lib/supabase';
import type {
  CalendarDaySummary,
  HistoryDayItem,
  PairStats,
  Question,
  SwipeDirection,
} from '../types';
import { mapHistoryRowsToItems, parseCalendarSummaryMap } from './appHelpers';
import type { HistoryContextType } from './DomainContexts';

export const HISTORY_FRESH_TTL_MS = 5 * 60 * 1000;
const HISTORY_FOCUS_COOLDOWN_MS = 30_000;

interface UseHistoryDomainParams {
  userId: string | null;
  hasPair: boolean;
  todayDate: string;
  pairStartDate: string | null;
  dayStatus: DayStatus;
  questions: Question[];
  myAnswers: Record<string, SwipeDirection>;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  todayMatchDetails: MatchSummaryDetail[];
  otherCategoryLabel: string;
  catalogRef: MutableRefObject<{
    questionsById: Record<string, Question>;
    activePoolIds: string[];
  }>;
  reconcilePremiumIfNeeded: (userId: string) => Promise<boolean>;
  refreshQuestionCatalog: (options?: {
    force?: boolean;
    fullRefresh?: boolean;
  }) => Promise<{ questionsById: Record<string, Question>; activePoolIds: string[] }>;
  onCalendarMetaUpdated: (meta: { pairStartDate?: string; isPremium?: boolean }) => void;
}

export function useHistoryDomain({
  userId,
  hasPair,
  todayDate,
  pairStartDate,
  dayStatus,
  questions,
  myAnswers,
  isMyCompleted,
  isPartnerCompleted,
  todayMatchDetails,
  otherCategoryLabel,
  catalogRef,
  reconcilePremiumIfNeeded,
  refreshQuestionCatalog,
  onCalendarMetaUpdated,
}: UseHistoryDomainParams) {
  const [historyDays, setHistoryDays] = useState<HistoryDayItem[]>([]);
  const [calendarDays, setCalendarDays] = useState<Record<string, CalendarDaySummary>>({});
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  const lastHistoryFetchedAtRef = useRef<number>(0);
  const historyDirtyRef = useRef<boolean>(true);

  const markHistoryDirty = useCallback(() => {
    historyDirtyRef.current = true;
  }, []);

  const resetHistory = useCallback(() => {
    setHistoryDays([]);
    setCalendarDays({});
    lastHistoryFetchedAtRef.current = 0;
    historyDirtyRef.current = true;
  }, []);

  const relocalizeHistory = useCallback((questionsById: Record<string, Question>) => {
    setHistoryDays((prev) =>
      prev.map((day) => ({
        ...day,
        items: day.items.map((item) => {
          const localized = questionsById[item.question.id];
          return localized ? { ...item, question: localized } : item;
        }),
      }))
    );
  }, []);

  const loadHistoryAndCalendarFromServer = useCallback(
    async (
      targetUserId: string,
      fallbackPremium: boolean
    ): Promise<{ effectivePremium: boolean; ok: boolean }> => {
      if (!supabase) return { effectivePremium: fallbackPremium, ok: false };

      let [histRes, calRes] = await Promise.all([
        supabase.rpc('get_pair_history', { p_limit: 60, p_offset: 0 }),
        supabase.rpc('get_pair_calendar_summary'),
      ]);

      let effectivePremium = fallbackPremium;
      const calInitialIsPremium =
        !calRes.error && calRes.data && typeof calRes.data === 'object'
          ? Boolean((calRes.data as Record<string, unknown>).is_premium)
          : fallbackPremium;

      if (!calInitialIsPremium) {
        const reconciled = await reconcilePremiumIfNeeded(targetUserId);
        if (reconciled) {
          effectivePremium = true;
          [histRes, calRes] = await Promise.all([
            supabase.rpc('get_pair_history', { p_limit: 60, p_offset: 0 }),
            supabase.rpc('get_pair_calendar_summary'),
          ]);
        }
      }

      if (!calRes.error && calRes.data && typeof calRes.data === 'object') {
        const cal = calRes.data as Record<string, unknown>;
        const meta: { pairStartDate?: string; isPremium?: boolean } = {};
        if (typeof cal.pair_start_date === 'string') {
          meta.pairStartDate = cal.pair_start_date;
        }
        if (typeof cal.is_premium === 'boolean') {
          effectivePremium = cal.is_premium;
          meta.isPremium = cal.is_premium;
        }
        onCalendarMetaUpdated(meta);
        setCalendarDays(parseCalendarSummaryMap(cal.days));
      }

      const histData = histRes.data;
      const histErr = histRes.error;
      if (!histErr && Array.isArray(histData)) {
        const missingAnyQuestion = histData.some((day: Record<string, unknown>) => {
          const rawAnswers = Array.isArray(day.answers)
            ? (day.answers as Record<string, unknown>[])
            : [];
          return rawAnswers.some(
            (a) =>
              typeof a.question_id === 'string' && !catalogRef.current.questionsById[a.question_id]
          );
        });
        if (missingAnyQuestion) {
          await refreshQuestionCatalog({ force: true, fullRefresh: true });
        }
        setHistoryDays(mapHistoryRowsToItems(histData, catalogRef.current.questionsById));
      }

      const ok = !histErr && !calRes.error;
      if (ok) {
        lastHistoryFetchedAtRef.current = Date.now();
        historyDirtyRef.current = false;
      }

      return { effectivePremium, ok };
    },
    [catalogRef, reconcilePremiumIfNeeded, refreshQuestionCatalog, onCalendarMetaUpdated]
  );

  const fetchHistory = useCallback(
    async (options?: { force?: boolean }) => {
      if (!supabase || !userId || !hasPair) {
        resetHistory();
        return;
      }
      const force = Boolean(options?.force);
      const isFresh =
        !force &&
        !historyDirtyRef.current &&
        lastHistoryFetchedAtRef.current > 0 &&
        Date.now() - lastHistoryFetchedAtRef.current < HISTORY_FOCUS_COOLDOWN_MS;
      if (isFresh) {
        return;
      }
      setIsHistoryLoading(true);
      try {
        await loadHistoryAndCalendarFromServer(userId, false);
      } finally {
        setIsHistoryLoading(false);
      }
    },
    [userId, hasPair, resetHistory, loadHistoryAndCalendarFromServer]
  );

  const effectiveCalendarDays = useMemo<Record<string, CalendarDaySummary>>(
    () =>
      buildEffectiveCalendarDays({
        calendarDays,
        historyDays,
        hasPair,
        todayDate,
        dayStatus,
        questions,
        myAnswers,
        isMyCompleted,
        isPartnerCompleted,
      }),
    [
      calendarDays,
      historyDays,
      hasPair,
      todayDate,
      dayStatus,
      questions,
      myAnswers,
      isMyCompleted,
      isPartnerCompleted,
    ]
  );

  const pairStats = useMemo<PairStats>(
    () =>
      computePairStats({
        effectiveCalendarDays,
        historyDays,
        hasPair,
        pairStartDate,
        todayDate,
        isMyCompleted,
        isPartnerCompleted,
        todayMatchDetails,
        otherCategoryLabel,
      }),
    [
      effectiveCalendarDays,
      historyDays,
      hasPair,
      pairStartDate,
      todayDate,
      isMyCompleted,
      isPartnerCompleted,
      todayMatchDetails,
      otherCategoryLabel,
    ]
  );

  const contextValue = useMemo<HistoryContextType>(
    () => ({
      historyDays,
      calendarDays: effectiveCalendarDays,
      isHistoryLoading,
      pairStats,
      fetchHistory,
    }),
    [historyDays, effectiveCalendarDays, isHistoryLoading, pairStats, fetchHistory]
  );

  return {
    contextValue,
    lastHistoryFetchedAtRef,
    historyDirtyRef,
    markHistoryDirty,
    resetHistory,
    relocalizeHistory,
    loadHistoryAndCalendarFromServer,
  };
}
