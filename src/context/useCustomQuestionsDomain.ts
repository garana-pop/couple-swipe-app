import { MutableRefObject, useCallback, useMemo, useState } from 'react';
import {
  UGC_TERMS_CURRENT_VERSION,
  acceptServerUgcTerms,
  answerServerCustomQuestion,
  computeFallbackMaxScheduledDate,
  createServerCustomQuestion,
  deleteServerCustomQuestion,
  hideServerCustomQuestion,
  reportServerCustomQuestion,
  sortCustomQuestions,
  syncPairCustomQuestions,
} from '../lib/customQuestions';
import {
  clearCustomQuestionsCache,
  getCachedCustomQuestions,
  getCustomQuestionsSyncState,
  setCachedCustomQuestions,
  setCustomQuestionsSyncState,
  setSkipCustomQuestionConfirmStorage,
} from '../lib/storage';
import { supabase } from '../lib/supabase';
import type {
  CustomQuestionItem,
  CustomQuestionQuota,
  CustomQuestionsSyncState,
  MatchRule,
  QuestionCategoryKey,
  SwipeDirection,
  UgcReportReason,
} from '../types';
import type { CustomQuestionsContextType } from './DomainContexts';

interface UseCustomQuestionsDomainParams {
  mountedRef: MutableRefObject<boolean>;
  hasPair: boolean;
  pairId: string | null;
  todayDate: string;
}

export function useCustomQuestionsDomain({
  mountedRef,
  hasPair,
  pairId,
  todayDate,
}: UseCustomQuestionsDomainParams) {
  const [customQuestions, setCustomQuestions] = useState<CustomQuestionItem[]>([]);
  const [customQuota, setCustomQuota] = useState<CustomQuestionQuota | null>(null);
  const [customMaxScheduledDate, setCustomMaxScheduledDate] = useState<string>(() =>
    computeFallbackMaxScheduledDate(new Date().toISOString().slice(0, 10))
  );
  const [ugcTermsVersion, setUgcTermsVersion] = useState<string | null>(null);
  const [isCustomQuestionsSyncing, setIsCustomQuestionsSyncing] = useState(false);
  const [skipCustomQuestionConfirm, setSkipCustomQuestionConfirmState] = useState(false);

  const hydrateFromCache = useCallback(
    (
      cachedCustomQs: CustomQuestionItem[],
      cachedCustomSync: CustomQuestionsSyncState,
      savedSkipCustomConfirm: boolean
    ) => {
      setCustomQuestions(cachedCustomQs);
      setCustomQuota(cachedCustomSync.quota);
      if (cachedCustomSync.maxScheduledDate) {
        setCustomMaxScheduledDate(cachedCustomSync.maxScheduledDate);
      }
      setUgcTermsVersion(cachedCustomSync.ugcTermsVersion);
      setSkipCustomQuestionConfirmState(savedSkipCustomConfirm);
    },
    []
  );

  const resetForUnpaired = useCallback(async (clearSkipConfirm = false) => {
    setCustomQuestions([]);
    setCustomQuota(null);
    if (clearSkipConfirm) {
      setUgcTermsVersion(null);
      setSkipCustomQuestionConfirmState(false);
      await setSkipCustomQuestionConfirmStorage(false);
    }
    await clearCustomQuestionsCache();
  }, []);

  const syncForPair = useCallback(
    (params: { pairId: string; force?: boolean; fullRefresh?: boolean; quizDate: string }) => {
      void syncPairCustomQuestions({
        pairId: params.pairId,
        force: params.force,
        fullRefresh: params.fullRefresh,
        currentTodayDate: params.quizDate,
      }).then((customRes) => {
        if (!mountedRef.current || !customRes.ok) return;
        setCustomQuestions(customRes.items);
        setCustomQuota(customRes.syncState.quota);
        setCustomMaxScheduledDate(
          customRes.syncState.maxScheduledDate ?? computeFallbackMaxScheduledDate(params.quizDate)
        );
        setUgcTermsVersion(customRes.syncState.ugcTermsVersion);
      });
    },
    [mountedRef]
  );

  const setSkipCustomQuestionConfirm = useCallback(async (skip: boolean) => {
    setSkipCustomQuestionConfirmState(skip);
    await setSkipCustomQuestionConfirmStorage(skip);
  }, []);

  const syncCustomQuestions = useCallback(
    async (options?: { force?: boolean; fullRefresh?: boolean }) => {
      if (!supabase || !hasPair || !pairId) {
        setCustomQuestions([]);
        setCustomQuota(null);
        return;
      }
      setIsCustomQuestionsSyncing(true);
      try {
        const res = await syncPairCustomQuestions({
          pairId,
          force: options?.force,
          fullRefresh: options?.fullRefresh,
          currentTodayDate: todayDate,
        });
        if (!mountedRef.current) return;
        if (res.ok) {
          setCustomQuestions(res.items);
          setCustomQuota(res.syncState.quota);
          setCustomMaxScheduledDate(
            res.syncState.maxScheduledDate ?? computeFallbackMaxScheduledDate(todayDate)
          );
          setUgcTermsVersion(res.syncState.ugcTermsVersion);
        }
      } finally {
        if (mountedRef.current) {
          setIsCustomQuestionsSyncing(false);
        }
      }
    },
    [hasPair, pairId, todayDate, mountedRef]
  );

  const acceptUgcTerms = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const res = await acceptServerUgcTerms(UGC_TERMS_CURRENT_VERSION);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const ver = res.version ?? UGC_TERMS_CURRENT_VERSION;
    setUgcTermsVersion(ver);
    const prevSync = await getCustomQuestionsSyncState();
    await setCustomQuestionsSyncState({ ...prevSync, ugcTermsVersion: ver });
    return { ok: true };
  }, []);

  const createCustomQuestion = useCallback(
    async (input: {
      categoryKey: QuestionCategoryKey;
      title: string;
      choices: Record<SwipeDirection, string>;
      matchRule: MatchRule;
      scheduledDate: string;
    }) => {
      const res = await createServerCustomQuestion(input);
      if (!res.ok || !res.question) {
        if (res.maxScheduledDate) {
          setCustomMaxScheduledDate(res.maxScheduledDate);
        }
        return { ok: false, errorCode: res.errorCode, error: res.error };
      }

      const created = res.question;
      setCustomQuestions((prev) =>
        sortCustomQuestions([created, ...prev.filter((item) => item.id !== created.id)])
      );
      if (res.quota) {
        setCustomQuota(res.quota);
      }
      if (res.maxScheduledDate) {
        setCustomMaxScheduledDate(res.maxScheduledDate);
      }

      const [prevCached, prevSync] = await Promise.all([
        getCachedCustomQuestions(),
        getCustomQuestionsSyncState(),
      ]);
      const nextCached = sortCustomQuestions([
        created,
        ...prevCached.filter((item) => item.id !== created.id),
      ]);
      await Promise.all([
        setCachedCustomQuestions(nextCached),
        setCustomQuestionsSyncState({
          ...prevSync,
          pairId: created.pairId || prevSync.pairId,
          todayDate: res.todayDate ?? prevSync.todayDate,
          maxScheduledDate: res.maxScheduledDate ?? prevSync.maxScheduledDate,
          quota: res.quota ?? prevSync.quota,
        }),
      ]);

      return { ok: true, question: created };
    },
    []
  );

  const answerCustomQuestion = useCallback(
    async (questionId: string, direction: SwipeDirection) => {
      const res = await answerServerCustomQuestion(questionId, direction);
      if (!res.ok || !res.question) {
        return { ok: false, errorCode: res.errorCode, error: res.error };
      }

      const updated = res.question;
      setCustomQuestions((prev) =>
        sortCustomQuestions(prev.map((item) => (item.id === updated.id ? updated : item)))
      );
      const prevCached = await getCachedCustomQuestions();
      const hasInCache = prevCached.some((item) => item.id === updated.id);
      const nextCached = sortCustomQuestions(
        hasInCache
          ? prevCached.map((item) => (item.id === updated.id ? updated : item))
          : [updated, ...prevCached]
      );
      await setCachedCustomQuestions(nextCached);

      return { ok: true, question: updated };
    },
    []
  );

  const deleteCustomQuestion = useCallback(async (questionId: string) => {
    const res = await deleteServerCustomQuestion(questionId);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setCustomQuestions((prev) => prev.filter((item) => item.id !== questionId));
    if (res.quota) {
      setCustomQuota(res.quota);
    }
    const [prevCached, prevSync] = await Promise.all([
      getCachedCustomQuestions(),
      getCustomQuestionsSyncState(),
    ]);
    await Promise.all([
      setCachedCustomQuestions(prevCached.filter((item) => item.id !== questionId)),
      setCustomQuestionsSyncState({
        ...prevSync,
        quota: res.quota ?? prevSync.quota,
      }),
    ]);
    return { ok: true };
  }, []);

  const hideCustomQuestion = useCallback(async (questionId: string) => {
    const res = await hideServerCustomQuestion(questionId);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setCustomQuestions((prev) => prev.filter((item) => item.id !== questionId));
    const prevCached = await getCachedCustomQuestions();
    await setCachedCustomQuestions(prevCached.filter((item) => item.id !== questionId));
    return { ok: true };
  }, []);

  const reportCustomQuestion = useCallback(
    async (questionId: string, reasonCode: UgcReportReason, detail: string) => {
      const res = await reportServerCustomQuestion(questionId, reasonCode, detail);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setCustomQuestions((prev) => prev.filter((item) => item.id !== questionId));
      const prevCached = await getCachedCustomQuestions();
      await setCachedCustomQuestions(prevCached.filter((item) => item.id !== questionId));
      return { ok: true };
    },
    []
  );

  const ugcTermsAccepted = Boolean(ugcTermsVersion && ugcTermsVersion.trim().length > 0);

  const unansweredCustomQuestionsCount = useMemo(
    () => customQuestions.filter((q) => q.scheduledDate <= todayDate && !q.myAnswer).length,
    [customQuestions, todayDate]
  );

  const contextValue = useMemo<CustomQuestionsContextType>(
    () => ({
      customQuestions,
      customQuota,
      customMaxScheduledDate,
      ugcTermsAccepted,
      unansweredCustomQuestionsCount,
      isCustomQuestionsSyncing,
      skipCustomQuestionConfirm,
      setSkipCustomQuestionConfirm,
      syncCustomQuestions,
      acceptUgcTerms,
      createCustomQuestion,
      answerCustomQuestion,
      deleteCustomQuestion,
      hideCustomQuestion,
      reportCustomQuestion,
    }),
    [
      customQuestions,
      customQuota,
      customMaxScheduledDate,
      ugcTermsAccepted,
      unansweredCustomQuestionsCount,
      isCustomQuestionsSyncing,
      skipCustomQuestionConfirm,
      setSkipCustomQuestionConfirm,
      syncCustomQuestions,
      acceptUgcTerms,
      createCustomQuestion,
      answerCustomQuestion,
      deleteCustomQuestion,
      hideCustomQuestion,
      reportCustomQuestion,
    ]
  );

  return {
    contextValue,
    hydrateFromCache,
    resetForUnpaired,
    syncForPair,
  };
}
