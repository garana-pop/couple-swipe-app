import React, { createContext, useContext, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  SwipeDirection,
  MatchRule,
  Question,
  QuestionCategoryKey,
  RemoteQuestionRecord,
  HistoryDayItem,
  CalendarDaySummary,
  DayQuizData,
  CategoryMatchStat,
  PairStats,
  CustomQuestionItem,
  CustomQuestionQuota,
  UgcReportReason,
} from '../types';
import {
  buildQuestionCatalog,
  evaluateMatch,
  getDefaultTodayQuestions,
} from '../constants/questions';
import i18n, { getCurrentLocale } from '../i18n';
import { formatIsoShortDate } from '../i18n/format';
import {
  SupportedLocale,
  getDeviceTimeZone,
  isDefaultDisplayName,
} from '../i18n/locale';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  checkStoreActiveEntitlement,
  resetBillingSession,
  syncSubscriptionWithServer,
} from '../lib/billing';
import { syncExtraQuestions } from '../lib/extraQuestions';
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
  AccountAuthInfo,
  extractAccountAuthInfo,
  linkGoogleIdentity,
  signInWithGoogleAccount,
} from '../lib/auth';
import {
  PushRegistrationResult,
  PushRegistrationStatus,
  cancelDailyReminder,
  configureNotificationHandler,
  notifyPartnerAnswered,
  refreshNotificationsForLocale,
  registerForPushNotificationsAsync,
  scheduleDailyReminder,
  unregisterPushNotificationsAsync,
} from '../lib/notifications';
import {
  DEFAULT_DAILY_REMINDER,
  DEFAULT_PARTNER_NOTIFICATION_ENABLED,
  DailyReminderSettings,
  clearCustomQuestionsCache,
  getCachedCustomQuestions,
  getCustomQuestionsSyncState,
  getHasSeenTutorial,
  setHasSeenTutorialStorage,
  getCachedDisplayName,
  setCachedDisplayName,
  getCachedExtraQuestions,
  getDailyReminderSettings,
  getPartnerNotificationEnabled,
  getSkipCustomQuestionConfirm,
  setCachedCustomQuestions,
  setCustomQuestionsSyncState,
  setPartnerNotificationEnabled,
  setSkipCustomQuestionConfirmStorage,
} from '../lib/storage';

interface MatchSummary {
  total: number;
  matchedCount: number;
  percentage: number;
  details: {
    question: Question;
    myAnswer?: SwipeDirection;
    partnerAnswer?: SwipeDirection;
    isMatched: boolean;
  }[];
}

interface DayStatus {
  totalQuestions: number;
  myAnsweredCount: number;
  partnerAnsweredCount: number;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  isRevealed: boolean;
}

export type PastAnswerErrorCode = 'PREMIUM_REQUIRED' | 'INVALID_PAST_DATE' | 'SERVER_ERROR';

export interface RefreshSnapshot {
  ok: boolean;
  hasPair: boolean;
  isPairConnected: boolean;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  todayDate: string;
}

const FOREGROUND_REFRESH_COOLDOWN_MS = 30_000; // フォアグラウンド復帰同期のクールダウン（30秒・日付変更/復旧時は即時）
const HISTORY_FRESH_TTL_MS = 5 * 60 * 1000; // 履歴・カレンダーのフレッシュ有効期間（5分）
const HISTORY_FOCUS_COOLDOWN_MS = 30_000; // 履歴画面フォーカス時の重複取得防止（30秒）
const PREMIUM_RECONCILE_COOLDOWN_MS = 5 * 60 * 1000; // 非プレミアム時のストア再照合クールダウン（5分）

function getLocalCalendarDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface AppContextType {
  isInitialized: boolean;
  isLoading: boolean;
  isSupabaseReady: boolean;
  authError: string | null;
  userId: string | null;
  accountAuth: AccountAuthInfo;
  pairId: string | null;
  hasPair: boolean;
  isPairConnected: boolean;
  pairCode: string;
  myName: string;
  partnerName: string;
  todayDate: string;
  pairStartDate: string | null;
  isPairPremium: boolean;
  setPairPremium: (next: boolean) => void;
  questions: Question[];
  myAnswers: Record<string, SwipeDirection>;
  partnerAnswers: Record<string, SwipeDirection>;
  dayStatus: DayStatus;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  hasSeenTutorial: boolean;
  isTutorialVisible: boolean;
  historyDays: HistoryDayItem[];
  calendarDays: Record<string, CalendarDaySummary>;
  isHistoryLoading: boolean;
  pairStats: PairStats;
  dailyReminder: DailyReminderSettings;
  partnerNotificationEnabled: boolean;
  pushStatus: PushRegistrationResult | null;
  submitAnswer: (questionId: string, direction: SwipeDirection) => Promise<{ ok: boolean; error?: string }>;
  loadDayQuizData: (quizDate: string) => Promise<DayQuizData | null>;
  submitPastAnswer: (
    quizDate: string,
    questionId: string,
    direction: SwipeDirection,
    isFinalQuestion?: boolean
  ) => Promise<{ ok: boolean; error?: string; errorCode?: PastAnswerErrorCode }>;
  createPair: (displayName?: string) => Promise<{ ok: boolean; error?: string }>;
  joinPair: (
    code: string,
    displayName?: string
  ) => Promise<{ ok: boolean; relinked?: boolean; error?: string }>;
  issuePairRelinkCode: () => Promise<{
    ok: boolean;
    code?: string;
    expiresAt?: string;
    error?: string;
  }>;
  leavePair: () => Promise<{ ok: boolean; error?: string }>;
  regenerateInviteCode: () => Promise<{ ok: boolean; error?: string }>;
  updateMyName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  enableDailyReminder: (hour: number, minute: number) => Promise<{ ok: boolean; error?: string }>;
  disableDailyReminder: () => Promise<void>;
  enablePartnerNotification: () => Promise<{
    ok: boolean;
    status: PushRegistrationStatus;
    error?: string;
  }>;
  disablePartnerNotification: () => Promise<{ ok: boolean; error?: string }>;
  linkGoogle: () => Promise<{ ok: boolean; cancelled?: boolean; redirecting?: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ ok: boolean; cancelled?: boolean; redirecting?: boolean; error?: string }>;
  refreshState: () => Promise<void>;
  syncLatestState: (options?: { silent?: boolean; forceFull?: boolean }) => Promise<RefreshSnapshot>;
  refreshDayStatus: () => Promise<boolean>;
  fetchHistory: (options?: { force?: boolean }) => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  completeTutorial: () => void;
  showTutorial: () => void;
  closeTutorial: () => void;
  getQuestionsById: () => Record<string, Question>;
  matchSummary: MatchSummary;
  customQuestions: CustomQuestionItem[];
  customQuota: CustomQuestionQuota | null;
  customMaxScheduledDate: string;
  ugcTermsAccepted: boolean;
  unansweredCustomQuestionsCount: number;
  isCustomQuestionsSyncing: boolean;
  skipCustomQuestionConfirm: boolean;
  setSkipCustomQuestionConfirm: (skip: boolean) => Promise<void>;
  syncCustomQuestions: (options?: { force?: boolean; fullRefresh?: boolean }) => Promise<void>;
  acceptUgcTerms: () => Promise<{ ok: boolean; error?: string }>;
  createCustomQuestion: (input: {
    categoryKey: QuestionCategoryKey;
    title: string;
    choices: Record<SwipeDirection, string>;
    matchRule: MatchRule;
    scheduledDate: string;
  }) => Promise<{
    ok: boolean;
    question?: CustomQuestionItem;
    errorCode?: string;
    error?: string;
  }>;
  answerCustomQuestion: (
    questionId: string,
    direction: SwipeDirection
  ) => Promise<{
    ok: boolean;
    question?: CustomQuestionItem;
    errorCode?: string;
    error?: string;
  }>;
  deleteCustomQuestion: (questionId: string) => Promise<{ ok: boolean; error?: string }>;
  hideCustomQuestion: (questionId: string) => Promise<{ ok: boolean; error?: string }>;
  reportCustomQuestion: (
    questionId: string,
    reasonCode: UgcReportReason,
    detail: string
  ) => Promise<{ ok: boolean; error?: string }>;
  leavePairAndBlock: () => Promise<{ ok: boolean; error?: string }>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

function formatJoinError(message: string): string {
  if (message.includes('TOO_MANY_ATTEMPTS')) {
    return i18n.t('errors.join.tooManyAttempts');
  }
  if (message.includes('INVALID_INVITE_CODE')) {
    return i18n.t('errors.join.invalidInviteCode');
  }
  if (message.includes('INVITE_CODE_NOT_FOUND')) {
    return i18n.t('errors.join.inviteCodeNotFound');
  }
  if (message.includes('INVITE_CODE_EXPIRED')) {
    return i18n.t('errors.join.inviteCodeExpired');
  }
  if (message.includes('RELINK_CODE_USED')) {
    return i18n.t('errors.join.relinkCodeUsed');
  }
  if (message.includes('RELINK_CODE_EXPIRED')) {
    return i18n.t('errors.join.relinkCodeExpired');
  }
  if (message.includes('RELINK_PAIR_CHANGED')) {
    return i18n.t('errors.join.relinkPairChanged');
  }
  if (message.includes('RELINK_USE_GOOGLE_SIGNIN')) {
    return i18n.t('errors.join.relinkUseGoogleSignin');
  }
  if (message.includes('RELINK_TARGET_HAS_SUBSCRIPTION')) {
    return i18n.t('errors.join.relinkTargetHasSubscription');
  }
  if (message.includes('RELINK_FINISH_TODAY_FIRST')) {
    return i18n.t('errors.join.relinkFinishTodayFirst');
  }
  if (message.includes('RELINK_RATE_LIMITED')) {
    return i18n.t('errors.join.relinkRateLimited');
  }
  if (message.includes('PAIR_HAS_FORMER_PARTNER_DATA')) {
    return i18n.t('errors.join.pairHasFormerPartnerData');
  }
  if (message.includes('PAIR_JOIN_BLOCKED')) {
    return i18n.t('errors.join.pairJoinBlocked');
  }
  if (message.includes('CANNOT_RELINK_SELF')) {
    return i18n.t('errors.join.cannotRelinkSelf');
  }
  if (message.includes('PARTNER_NOT_CONNECTED')) {
    return i18n.t('errors.join.partnerNotConnected');
  }
  if (message.includes('PAIR_IS_FULL')) {
    return i18n.t('errors.join.pairIsFull');
  }
  if (message.includes('ALREADY_IN_PAIR')) {
    return i18n.t('errors.join.alreadyInPair');
  }
  return i18n.t('errors.join.generic');
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function formatPastDateLabel(
  pastDateStr: string,
  currentDateStr: string,
  locale: SupportedLocale
): { badge: string; label: string } {
  const past = new Date(`${pastDateStr}T00:00:00Z`);
  const curr = new Date(`${currentDateStr}T00:00:00Z`);
  const diffDays = Math.max(1, Math.round((curr.getTime() - past.getTime()) / (1000 * 60 * 60 * 24)));
  const shortDate = formatIsoShortDate(pastDateStr, locale);
  return {
    badge: i18n.t('repeat.badge', { count: diffDays }),
    label: i18n.t('repeat.dateLabel', { count: diffDays, date: shortDate }),
  };
}

function parseCalendarSummaryMap(rawDays: unknown): Record<string, CalendarDaySummary> {
  const map: Record<string, CalendarDaySummary> = {};
  if (!Array.isArray(rawDays)) return map;
  for (const row of rawDays) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const quizDate = typeof r.quiz_date === 'string' ? r.quiz_date : '';
    if (!quizDate) continue;
    map[quizDate] = {
      quizDate,
      totalQuestions: Number(r.total_questions ?? 0),
      myAnsweredCount: Number(r.my_answered_count ?? 0),
      partnerAnsweredCount: Number(r.partner_answered_count ?? 0),
      isMyCompleted: Boolean(r.is_my_completed),
      isPartnerCompleted: Boolean(r.is_partner_completed),
      isRevealed: Boolean(r.is_revealed),
    };
  }
  return map;
}

async function syncProfileLocaleAndTimezone(locale: SupportedLocale): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('upsert_profile_locale', {
      p_locale: locale,
      p_timezone: getDeviceTimeZone(),
    });
  } catch {
    // マイグレーション未適用時でもアプリ動作に影響させない
  }
}

export const AppContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t, i18n: i18nInstance } = useTranslation();
  const locale = getCurrentLocale();

  const [isInitialized, setIsInitialized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [accountAuth, setAccountAuth] = useState<AccountAuthInfo>({
    isAnonymous: true,
    email: null,
    isGoogleLinked: false,
  });
  const [pairId, setPairId] = useState<string | null>(null);
  const [hasPair, setHasPair] = useState(false);
  const [isPairConnected, setIsPairConnected] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [rawMyName, setRawMyName] = useState<string | null>(null);
  const [rawPartnerName, setRawPartnerName] = useState<string | null>(null);
  const [todayDate, setTodayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pairStartDate, setPairStartDate] = useState<string | null>(null);
  const [isPairPremium, setIsPairPremium] = useState(false);

  const [questions, setQuestions] = useState<Question[]>(() => getDefaultTodayQuestions(locale));
  const [myAnswers, setMyAnswers] = useState<Record<string, SwipeDirection>>({});
  const [partnerAnswers, setPartnerAnswers] = useState<Record<string, SwipeDirection>>({});
  const [dayStatus, setDayStatus] = useState<DayStatus>({
    totalQuestions: 3,
    myAnsweredCount: 0,
    partnerAnsweredCount: 0,
    isMyCompleted: false,
    isPartnerCompleted: false,
    isRevealed: false,
  });

  const [hasSeenTutorial, setHasSeenTutorial] = useState(false);
  const [isTutorialVisible, setIsTutorialVisible] = useState(false);

  const [historyDays, setHistoryDays] = useState<HistoryDayItem[]>([]);
  const [calendarDays, setCalendarDays] = useState<Record<string, CalendarDaySummary>>({});
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [dailyReminder, setDailyReminder] = useState<DailyReminderSettings>(DEFAULT_DAILY_REMINDER);
  const [partnerNotificationEnabled, setPartnerNotificationEnabledState] = useState<boolean>(
    DEFAULT_PARTNER_NOTIFICATION_ENABLED
  );
  const [pushStatus, setPushStatus] = useState<PushRegistrationResult | null>(null);
  const [customQuestions, setCustomQuestions] = useState<CustomQuestionItem[]>([]);
  const [customQuota, setCustomQuota] = useState<CustomQuestionQuota | null>(null);
  const [customMaxScheduledDate, setCustomMaxScheduledDate] = useState<string>(() =>
    computeFallbackMaxScheduledDate(new Date().toISOString().slice(0, 10))
  );
  const [ugcTermsVersion, setUgcTermsVersion] = useState<string | null>(null);
  const [isCustomQuestionsSyncing, setIsCustomQuestionsSyncing] = useState(false);
  const [skipCustomQuestionConfirm, setSkipCustomQuestionConfirmState] = useState(false);

  const extraQuestionsRef = useRef<RemoteQuestionRecord[]>([]);
  const catalogRef = useRef(buildQuestionCatalog([], locale));
  const lastSyncedLocaleRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const isInitializedRef = useRef(false);
  const authErrorRef = useRef<string | null>(null);
  const partnerNotificationEnabledRef = useRef<boolean>(DEFAULT_PARTNER_NOTIFICATION_ENABLED);
  const pushStatusRef = useRef<PushRegistrationResult | null>(null);
  const hasAttemptedPushPromptRef = useRef<boolean>(false);
  const pushUnregisteredSyncedRef = useRef<boolean>(false);
  const hasLoadedServerDataRef = useRef(false);
  const lastRefreshAtRef = useRef<number>(0);
  const lastRefreshLocalDateRef = useRef<string>(getLocalCalendarDateKey());
  const lastPremiumReconcileAtRef = useRef<number>(0);
  const lastHistoryFetchedAtRef = useRef<number>(0);
  const historyDirtyRef = useRef<boolean>(true);
  const lastLoadedDailyMetaRef = useRef<{
    pairId: string | null;
    quizDate: string;
    isPairConnected: boolean;
    isPairPremium: boolean;
    isRevealed: boolean;
    hasQuestions: boolean;
  }>({
    pairId: null,
    quizDate: '',
    isPairConnected: false,
    isPairPremium: false,
    isRevealed: false,
    hasQuestions: false,
  });
  const syncInFlightRef = useRef<Promise<RefreshSnapshot> | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null | undefined) ?? 'active'
  );
  const latestSnapshotRef = useRef<RefreshSnapshot>({
    ok: false,
    hasPair: false,
    isPairConnected: false,
    isMyCompleted: false,
    isPartnerCompleted: false,
    todayDate: new Date().toISOString().slice(0, 10),
  });
  const dailyPastMetaRef = useRef<{
    quizDate: string;
    pastByQId: Record<string, { quiz_date: string; my_answer: SwipeDirection | null; partner_answer: SwipeDirection | null }>;
  }>({ quizDate: '', pastByQId: {} });

  const myName = useMemo(
    () => (!isDefaultDisplayName(rawMyName) ? rawMyName!.trim() : t('common.you')),
    [rawMyName, t]
  );

  const partnerName = useMemo(
    () => (!isDefaultDisplayName(rawPartnerName) ? rawPartnerName!.trim() : t('common.partner')),
    [rawPartnerName, t]
  );

  const refreshQuestionCatalog = useCallback(
    async (options?: { force?: boolean; fullRefresh?: boolean }) => {
      const records = await syncExtraQuestions(options);
      extraQuestionsRef.current = records;
      const nextCatalog = buildQuestionCatalog(records, getCurrentLocale());
      catalogRef.current = nextCatalog;
      return nextCatalog;
    },
    []
  );

  // OS 言語が切り替わった際に質問カタログ・表示中質問・履歴・通知・DBロケールを即時再同期する
  useEffect(() => {
    const activeLocale = getCurrentLocale();
    const nextCatalog = buildQuestionCatalog(extraQuestionsRef.current, activeLocale);
    catalogRef.current = nextCatalog;

    setQuestions((prev) => {
      if (prev.length === 0) return getDefaultTodayQuestions(activeLocale);
      return prev.map((q) => {
        const localized = nextCatalog.questionsById[q.id];
        if (!localized) return q;
        const past = dailyPastMetaRef.current.pastByQId[q.id];
        if (past && dailyPastMetaRef.current.quizDate) {
          const formatted = formatPastDateLabel(
            past.quiz_date,
            dailyPastMetaRef.current.quizDate,
            activeLocale
          );
          return {
            ...localized,
            repeatBadge: formatted.badge,
            pastHistory: {
              date: formatted.label,
              myAnswer: past.my_answer ?? undefined,
              partnerAnswer: past.partner_answer ?? undefined,
            },
          };
        }
        return {
          ...localized,
          repeatBadge: q.repeatBadge,
          pastHistory: q.pastHistory,
        };
      });
    });

    setHistoryDays((prev) =>
      prev.map((day) => ({
        ...day,
        items: day.items.map((item) => {
          const localized = nextCatalog.questionsById[item.question.id];
          return localized ? { ...item, question: localized } : item;
        }),
      }))
    );

    if (userId && lastSyncedLocaleRef.current !== activeLocale) {
      lastSyncedLocaleRef.current = activeLocale;
      void syncProfileLocaleAndTimezone(activeLocale);
      void refreshNotificationsForLocale();
    }
  }, [i18nInstance.language, userId]);

  const loadAnswersForDay = useCallback(
    async (
      targetPairId: string,
      quizDate: string,
      currentUserId: string
    ): Promise<{
      mine: Record<string, SwipeDirection>;
      partner: Record<string, SwipeDirection>;
    } | null> => {
      if (!supabase) return null;
      const { data, error } = await supabase
        .from('answers')
        .select('question_id, user_id, direction')
        .eq('pair_id', targetPairId)
        .eq('quiz_date', quizDate);

      if (error || !data) return null;

      const mine: Record<string, SwipeDirection> = {};
      const partner: Record<string, SwipeDirection> = {};
      for (const row of data) {
        if (row.user_id === currentUserId) {
          mine[row.question_id] = row.direction as SwipeDirection;
        } else {
          partner[row.question_id] = row.direction as SwipeDirection;
        }
      }
      setMyAnswers(mine);
      setPartnerAnswers(partner);
      return { mine, partner };
    },
    []
  );

  const reconcilePremiumIfNeeded = useCallback(async (currentUserId: string): Promise<boolean> => {
    if (Platform.OS === 'web' || !supabase || !currentUserId) return false;
    const now = Date.now();
    if (now - lastPremiumReconcileAtRef.current < PREMIUM_RECONCILE_COOLDOWN_MS) {
      return false;
    }
    lastPremiumReconcileAtRef.current = now;

    try {
      const storeActive = await checkStoreActiveEntitlement(currentUserId);
      if (!storeActive) return false;
      const syncRes = await syncSubscriptionWithServer();
      if (syncRes.isPremium && mountedRef.current) {
        setIsPairPremium(true);
        return true;
      }
    } catch {
      // 課金再同期失敗は通常表示を阻害しない
    }
    return false;
  }, []);

  const loadPairAndDailyData = useCallback(
    async (
      currentUserId: string,
      options?: { forceFull?: boolean }
    ): Promise<{ ok: boolean; error?: string; snapshot?: RefreshSnapshot }> => {
      if (!supabase) return { ok: false, error: 'supabase_not_configured' };
      const activeLocale = getCurrentLocale();
      const forceFull = Boolean(options?.forceFull);

      const { data: pairState, error: pairErr } = await supabase.rpc('get_pair_state');
      if (pairErr || !pairState) {
        return { ok: false, error: pairErr?.message ?? 'get_pair_state_failed' };
      }

      const resolvedTodayDate =
        typeof pairState.today_date === 'string' && pairState.today_date
          ? pairState.today_date
          : latestSnapshotRef.current.todayDate;

      setHasPair(Boolean(pairState.has_pair));
      setIsPairConnected(Boolean(pairState.is_pair_connected));
      setPairId(pairState.pair_id ?? null);
      setPairCode(pairState.invite_code ?? '');
      if (typeof pairState.my_name === 'string') {
        setRawMyName(pairState.my_name);
        if (!isDefaultDisplayName(pairState.my_name)) {
          await setCachedDisplayName(pairState.my_name);
        }
      }
      setRawPartnerName(typeof pairState.partner_name === 'string' ? pairState.partner_name : null);
      if (pairState.today_date) {
        setTodayDate(pairState.today_date);
      }
      setPairStartDate(
        typeof pairState.pair_start_date === 'string' ? pairState.pair_start_date : null
      );
      setIsPairPremium(Boolean(pairState.is_premium));

      if (!pairState.has_pair || !pairState.pair_id) {
        const defaultQs = getDefaultTodayQuestions(activeLocale);
        setQuestions(defaultQs);
        setMyAnswers({});
        setPartnerAnswers({});
        setHistoryDays([]);
        setCalendarDays({});
        setPairStartDate(null);
        setCustomQuestions([]);
        setCustomQuota(null);
        void clearCustomQuestionsCache();
        setDayStatus({
          totalQuestions: defaultQs.length,
          myAnsweredCount: 0,
          partnerAnsweredCount: 0,
          isMyCompleted: false,
          isPartnerCompleted: false,
          isRevealed: false,
        });
        lastHistoryFetchedAtRef.current = 0;
        historyDirtyRef.current = true;
        lastLoadedDailyMetaRef.current = {
          pairId: null,
          quizDate: resolvedTodayDate,
          isPairConnected: false,
          isPairPremium: Boolean(pairState.is_premium),
          isRevealed: false,
          hasQuestions: false,
        };
        const snapshot: RefreshSnapshot = {
          ok: true,
          hasPair: false,
          isPairConnected: false,
          isMyCompleted: false,
          isPartnerCompleted: false,
          todayDate: resolvedTodayDate,
        };
        latestSnapshotRef.current = snapshot;
        return { ok: true, snapshot };
      }

      const prevMeta = lastLoadedDailyMetaRef.current;
      const pairConnectedNow = Boolean(pairState.is_pair_connected);
      const pairPremiumNow = Boolean(pairState.is_premium);
      const canReuseDailyQuestions =
        !forceFull &&
        prevMeta.hasQuestions &&
        prevMeta.pairId === pairState.pair_id &&
        prevMeta.quizDate === resolvedTodayDate;

      let quizDate = resolvedTodayDate;
      let hydratedQuestions: Question[] | null = null;

      if (!canReuseDailyQuestions) {
        const { data: dailySet, error: dailyErr } = await supabase.rpc('get_or_create_daily_set', {
          p_question_pool: catalogRef.current.activePoolIds,
        });

        if (dailyErr || !dailySet) {
          return { ok: false, error: dailyErr?.message ?? 'get_or_create_daily_set_failed' };
        }

        const qIds: string[] = dailySet.question_ids ?? [];
        quizDate = dailySet.quiz_date;
        setTodayDate(quizDate);

        if (qIds.some((id) => !catalogRef.current.questionsById[id])) {
          await refreshQuestionCatalog({ force: true, fullRefresh: true });
        }

        const { data: pastRows } = await supabase.rpc('get_past_question_history', {
          p_question_ids: qIds,
          p_before_date: quizDate,
        });

        const pastMap = new Map<
          string,
          { quiz_date: string; my_answer: SwipeDirection | null; partner_answer: SwipeDirection | null }
        >();
        const pastRecord: Record<
          string,
          { quiz_date: string; my_answer: SwipeDirection | null; partner_answer: SwipeDirection | null }
        > = {};
        if (Array.isArray(pastRows)) {
          for (const r of pastRows) {
            pastMap.set(r.question_id, r);
            pastRecord[r.question_id] = r;
          }
        }
        dailyPastMetaRef.current = { quizDate, pastByQId: pastRecord };

        const questionsById = catalogRef.current.questionsById;
        const resolvedList: Question[] = qIds
          .map((id) => {
            const base = questionsById[id];
            if (!base) return null;
            const past = pastMap.get(id);
            if (!past) return base;
            const formatted = formatPastDateLabel(past.quiz_date, quizDate, activeLocale);
            return {
              ...base,
              repeatBadge: formatted.badge,
              pastHistory: {
                date: formatted.label,
                myAnswer: past.my_answer ?? undefined,
                partnerAnswer: past.partner_answer ?? undefined,
              },
            } as Question;
          })
          .filter((q): q is Question => q !== null);

        hydratedQuestions =
          resolvedList.length > 0 ? resolvedList : getDefaultTodayQuestions(activeLocale);
        setQuestions(hydratedQuestions);
      }

      const { data: statusData } = await supabase.rpc('get_day_status', {
        p_quiz_date: quizDate,
      });

      const nextRevealed = Boolean(statusData?.is_revealed);
      if (statusData) {
        setDayStatus({
          totalQuestions: statusData.total_questions ?? (hydratedQuestions?.length ?? 3),
          myAnsweredCount: statusData.my_answered_count ?? 0,
          partnerAnsweredCount: statusData.partner_answered_count ?? 0,
          isMyCompleted: Boolean(statusData.is_my_completed),
          isPartnerCompleted: Boolean(statusData.is_partner_completed),
          isRevealed: nextRevealed,
        });
      }

      const shouldFetchAnswers =
        !canReuseDailyQuestions ||
        forceFull ||
        nextRevealed !== prevMeta.isRevealed ||
        historyDirtyRef.current;

      const loadedAnswers = shouldFetchAnswers
        ? await loadAnswersForDay(pairState.pair_id, quizDate, currentUserId)
        : null;

      const nextIsMyCompleted =
        Boolean(statusData?.is_my_completed) ||
        (hydratedQuestions !== null &&
          hydratedQuestions.length > 0 &&
          Boolean(loadedAnswers) &&
          hydratedQuestions.every((q) => Boolean(loadedAnswers?.mine[q.id])));
      const nextIsPartnerCompleted = Boolean(statusData?.is_partner_completed);

      const nowMs = Date.now();
      const pairOrDayChanged =
        prevMeta.pairId !== pairState.pair_id ||
        prevMeta.quizDate !== quizDate ||
        prevMeta.isPairConnected !== pairConnectedNow ||
        prevMeta.isPairPremium !== pairPremiumNow ||
        prevMeta.isRevealed !== nextRevealed;

      const shouldFetchHistoryAndCalendar =
        forceFull ||
        lastHistoryFetchedAtRef.current === 0 ||
        historyDirtyRef.current ||
        pairOrDayChanged ||
        nowMs - lastHistoryFetchedAtRef.current >= HISTORY_FRESH_TTL_MS;

      let effectivePremium = pairPremiumNow;

      if (shouldFetchHistoryAndCalendar) {
        let [histRes, calRes] = await Promise.all([
          supabase.rpc('get_pair_history', {
            p_limit: 60,
            p_offset: 0,
          }),
          supabase.rpc('get_pair_calendar_summary'),
        ]);

        const calInitialIsPremium =
          !calRes.error && calRes.data && typeof calRes.data === 'object'
            ? Boolean((calRes.data as Record<string, unknown>).is_premium)
            : pairPremiumNow;

        if (!calInitialIsPremium) {
          const reconciled = await reconcilePremiumIfNeeded(currentUserId);
          if (reconciled) {
            effectivePremium = true;
            [histRes, calRes] = await Promise.all([
              supabase.rpc('get_pair_history', {
                p_limit: 60,
                p_offset: 0,
              }),
              supabase.rpc('get_pair_calendar_summary'),
            ]);
          }
        }

        if (!calRes.error && calRes.data && typeof calRes.data === 'object') {
          const cal = calRes.data as Record<string, unknown>;
          if (typeof cal.pair_start_date === 'string') {
            setPairStartDate(cal.pair_start_date);
          }
          if (typeof cal.is_premium === 'boolean') {
            effectivePremium = cal.is_premium;
            setIsPairPremium(cal.is_premium);
          }
          setCalendarDays(parseCalendarSummaryMap(cal.days));
        }

        const histData = histRes.data;
        const histErr = histRes.error;
        if (!histErr && Array.isArray(histData)) {
          const missingHistQuestion = histData.some((day: any) => {
            const rawAnswers: any[] = Array.isArray(day.answers) ? day.answers : [];
            return rawAnswers.some((a) => !catalogRef.current.questionsById[a.question_id]);
          });
          if (missingHistQuestion) {
            await refreshQuestionCatalog({ force: true, fullRefresh: true });
          }
          const dict = catalogRef.current.questionsById;
          const mappedHist: HistoryDayItem[] = histData.map((day: any) => {
            const rawAnswers: any[] = Array.isArray(day.answers) ? day.answers : [];
            const items = rawAnswers
              .map((a) => {
                const q = dict[a.question_id];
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
            return {
              quizDate: day.quiz_date,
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
            };
          });
          setHistoryDays(mappedHist);
        }

        if (!histErr && !calRes.error) {
          lastHistoryFetchedAtRef.current = Date.now();
          historyDirtyRef.current = false;
        }
      }

      lastLoadedDailyMetaRef.current = {
        pairId: pairState.pair_id,
        quizDate,
        isPairConnected: pairConnectedNow,
        isPairPremium: effectivePremium,
        isRevealed: nextRevealed,
        hasQuestions: true,
      };

      // ふたり専用カスタム質問の軽量差分同期（エラー時は既存の通常機能を阻害しない）
      void syncPairCustomQuestions({
        pairId: pairState.pair_id,
        force: forceFull,
        fullRefresh: prevMeta.pairId !== null && prevMeta.pairId !== pairState.pair_id,
        currentTodayDate: quizDate,
      }).then((customRes) => {
        if (!mountedRef.current || !customRes.ok) return;
        setCustomQuestions(customRes.items);
        setCustomQuota(customRes.syncState.quota);
        setCustomMaxScheduledDate(
          customRes.syncState.maxScheduledDate ?? computeFallbackMaxScheduledDate(quizDate)
        );
        setUgcTermsVersion(customRes.syncState.ugcTermsVersion);
      });

      const snapshot: RefreshSnapshot = {
        ok: true,
        hasPair: true,
        isPairConnected: pairConnectedNow,
        isMyCompleted: nextIsMyCompleted,
        isPartnerCompleted: nextIsPartnerCompleted,
        todayDate: quizDate,
      };
      latestSnapshotRef.current = snapshot;
      return { ok: true, snapshot };
    },
    [loadAnswersForDay, reconcilePremiumIfNeeded, refreshQuestionCatalog]
  );

  const syncLatestState = useCallback(
    async (options?: { silent?: boolean; forceFull?: boolean }): Promise<RefreshSnapshot> => {
      if (!isSupabaseConfigured || !supabase) {
        return { ...latestSnapshotRef.current, ok: false };
      }

      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }

      const silent = Boolean(options?.silent);
      const forceFull = Boolean(options?.forceFull);
      const task = (async (): Promise<RefreshSnapshot> => {
        if (!silent && mountedRef.current) {
          setIsLoading(true);
        }

        try {
          const {
            data: { session },
            error: sessionError,
          } = await supabase.auth.getSession();

          let activeUser = session?.user ?? null;

          if (!activeUser) {
            const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
            if (anonError || !anonData.user) {
              console.warn('[Supabase] signInAnonymously error:', anonError ?? sessionError);
              if (mountedRef.current && (!silent || !hasLoadedServerDataRef.current)) {
                const detail =
                  anonError?.message ?? sessionError?.message ?? i18n.t('errors.anonAuthFailed');
                setAuthError(i18n.t('errors.authFailedRestart', { detail }));
              }
              return { ...latestSnapshotRef.current, ok: false };
            }
            activeUser = anonData.user;
          }

          const activeUserId = activeUser.id;
          if (!mountedRef.current) {
            return { ...latestSnapshotRef.current, ok: false };
          }

          setUserId(activeUserId);
          setAccountAuth(extractAccountAuthInfo(activeUser));

          const currentLoc = getCurrentLocale();
          if (lastSyncedLocaleRef.current !== currentLoc) {
            lastSyncedLocaleRef.current = currentLoc;
            void syncProfileLocaleAndTimezone(currentLoc);
          }

          await refreshQuestionCatalog({ force: false });
          if (!mountedRef.current) {
            return { ...latestSnapshotRef.current, ok: false };
          }

          const loadRes = await loadPairAndDailyData(activeUserId, { forceFull });
          if (!mountedRef.current) {
            return { ...latestSnapshotRef.current, ok: false };
          }

          if (!loadRes.ok) {
            if (!silent || !hasLoadedServerDataRef.current) {
              setAuthError(
                i18n.t('errors.serverConnectFailed', {
                  detail: loadRes.error ?? 'network_error',
                })
              );
            }
            return { ...latestSnapshotRef.current, ok: false };
          }

          hasLoadedServerDataRef.current = true;
          setAuthError(null);
          lastRefreshAtRef.current = Date.now();
          lastRefreshLocalDateRef.current = getLocalCalendarDateKey();

          if (partnerNotificationEnabledRef.current) {
            const currentStatus = pushStatusRef.current?.status;
            const shouldAttempt =
              currentStatus !== 'registered' &&
              currentStatus !== 'web_unsupported' &&
              currentStatus !== 'simulator_unsupported' &&
              currentStatus !== 'expo_go_unsupported';
            if (shouldAttempt) {
              const promptIfNeeded = !hasAttemptedPushPromptRef.current;
              hasAttemptedPushPromptRef.current = true;
              void registerForPushNotificationsAsync({ promptIfNeeded }).then((res) => {
                if (mountedRef.current) setPushStatus(res);
              });
            }
          } else if (!pushUnregisteredSyncedRef.current) {
            void unregisterPushNotificationsAsync().then((res) => {
              if (res.ok) {
                pushUnregisteredSyncedRef.current = true;
              }
            });
          }

          return loadRes.snapshot ?? { ...latestSnapshotRef.current, ok: true };
        } catch (err) {
          console.warn('[Supabase] syncLatestState error:', err);
          if (mountedRef.current && (!silent || !hasLoadedServerDataRef.current)) {
            const detail = err instanceof Error ? err.message : String(err);
            setAuthError(i18n.t('errors.serverConnectFailed', { detail }));
          }
          return { ...latestSnapshotRef.current, ok: false };
        } finally {
          if (!silent && mountedRef.current) {
            setIsLoading(false);
          }
          syncInFlightRef.current = null;
        }
      })();

      syncInFlightRef.current = task;
      return task;
    },
    [loadPairAndDailyData, refreshQuestionCatalog]
  );

  useEffect(() => {
    mountedRef.current = true;

    async function init() {
      configureNotificationHandler();

      const [
        seen,
        cachedName,
        cachedExtra,
        savedReminder,
        savedPartnerNotify,
        cachedCustomQs,
        cachedCustomSync,
        savedSkipCustomConfirm,
      ] = await Promise.all([
        getHasSeenTutorial(),
        getCachedDisplayName(),
        getCachedExtraQuestions(),
        getDailyReminderSettings(),
        getPartnerNotificationEnabled(),
        getCachedCustomQuestions(),
        getCustomQuestionsSyncState(),
        getSkipCustomQuestionConfirm(),
      ]);

      if (!mountedRef.current) return;
      extraQuestionsRef.current = cachedExtra;
      catalogRef.current = buildQuestionCatalog(cachedExtra, getCurrentLocale());
      setDailyReminder(savedReminder);
      partnerNotificationEnabledRef.current = savedPartnerNotify;
      setPartnerNotificationEnabledState(savedPartnerNotify);
      setCustomQuestions(cachedCustomQs);
      setCustomQuota(cachedCustomSync.quota);
      if (cachedCustomSync.maxScheduledDate) {
        setCustomMaxScheduledDate(cachedCustomSync.maxScheduledDate);
      }
      setUgcTermsVersion(cachedCustomSync.ugcTermsVersion);
      setSkipCustomQuestionConfirmState(savedSkipCustomConfirm);
      setHasSeenTutorial(seen);
      setIsTutorialVisible(!seen);
      if (cachedName && !isDefaultDisplayName(cachedName)) {
        setRawMyName(cachedName);
      }

      if (!isSupabaseConfigured || !supabase) {
        isInitializedRef.current = true;
        setIsInitialized(true);
        return;
      }

      try {
        await syncLatestState({ silent: false, forceFull: true });
      } finally {
        if (mountedRef.current) {
          isInitializedRef.current = true;
          setIsInitialized(true);
        }
      }
    }

    void init();

    const authSubscription = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      if (!mountedRef.current) return;
      const nextUser = nextSession?.user ?? null;
      setAccountAuth(extractAccountAuthInfo(nextUser));
      if (nextUser?.id) {
        setUserId(nextUser.id);
      }
    });

    return () => {
      mountedRef.current = false;
      authSubscription?.data.subscription.unsubscribe();
    };
  }, [syncLatestState]);

  useEffect(() => {
    authErrorRef.current = authError;
  }, [authError]);

  useEffect(() => {
    pushStatusRef.current = pushStatus;
  }, [pushStatus]);

  // フォアグラウンド復帰時に最新データを自動取得（日付またぎ・パートナー回答反映・通信エラー復旧）
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active'
      ) {
        if (!isInitializedRef.current || !isSupabaseConfigured || !supabase) return;

        const now = Date.now();
        const localDateChanged = lastRefreshLocalDateRef.current !== getLocalCalendarDateKey();
        const cooldownPassed = now - lastRefreshAtRef.current >= FOREGROUND_REFRESH_COOLDOWN_MS;
        const needsRecovery = Boolean(authErrorRef.current) || !hasLoadedServerDataRef.current;

        if (localDateChanged || cooldownPassed || needsRecovery) {
          void syncLatestState({
            silent: !needsRecovery,
            forceFull: localDateChanged || needsRecovery,
          });
        }
      }
    });

    return () => subscription.remove();
  }, [syncLatestState]);

  const refreshState = useCallback(async () => {
    await syncLatestState({ silent: false, forceFull: true });
  }, [syncLatestState]);

  const refreshDayStatus = useCallback(async (): Promise<boolean> => {
    if (!supabase || !userId) return false;

    try {
      const { data: statusData, error } = await supabase.rpc('get_day_status', {
        p_quiz_date: todayDate,
      });

      if (error || !statusData) return false;

      const nextPartnerConnected = Boolean(statusData.partner_connected);
      if (nextPartnerConnected !== isPairConnected) {
        historyDirtyRef.current = true;
        await loadPairAndDailyData(userId, { forceFull: true });
        return true;
      }

      const nextRevealed = Boolean(statusData.is_revealed);
      setDayStatus({
        totalQuestions: statusData.total_questions ?? questions.length,
        myAnsweredCount: statusData.my_answered_count ?? 0,
        partnerAnsweredCount: statusData.partner_answered_count ?? 0,
        isMyCompleted: Boolean(statusData.is_my_completed),
        isPartnerCompleted: Boolean(statusData.is_partner_completed),
        isRevealed: nextRevealed,
      });

      if (nextRevealed && pairId) {
        historyDirtyRef.current = true;
        lastLoadedDailyMetaRef.current = {
          ...lastLoadedDailyMetaRef.current,
          isRevealed: true,
        };
        await loadAnswersForDay(pairId, todayDate, userId);
      }
      return true;
    } catch {
      return false;
    }
  }, [userId, todayDate, isPairConnected, questions.length, pairId, loadPairAndDailyData, loadAnswersForDay]);

  const submitAnswer = useCallback(
    async (
      questionId: string,
      direction: SwipeDirection
    ): Promise<{ ok: boolean; error?: string }> => {
      const prevMyAnswers = myAnswers;
      const nextMyAnswers: Record<string, SwipeDirection> = {
        ...prevMyAnswers,
        [questionId]: direction,
      };
      setMyAnswers(nextMyAnswers);

      if (!supabase || !userId || !pairId) {
        return { ok: true };
      }

      try {
        const { error } = await supabase.from('answers').insert({
          pair_id: pairId,
          quiz_date: todayDate,
          question_id: questionId,
          user_id: userId,
          direction,
        });

        if (error && error.code !== '23505') {
          setMyAnswers(prevMyAnswers);
          return {
            ok: false,
            error: i18n.t('errors.answerSaveFailed'),
          };
        }

        historyDirtyRef.current = true;
        await refreshDayStatus();
        const completedAll =
          questions.length > 0 && questions.every((q) => Boolean(nextMyAnswers[q.id]));
        if (completedAll && isPairConnected) {
          void notifyPartnerAnswered(todayDate);
        }
        return { ok: true };
      } catch {
        setMyAnswers(prevMyAnswers);
        return {
          ok: false,
          error: i18n.t('errors.answerNetworkFailed'),
        };
      }
    },
    [myAnswers, userId, pairId, todayDate, refreshDayStatus, questions, isPairConnected]
  );

  const loadDayQuizData = useCallback(
    async (quizDate: string): Promise<DayQuizData | null> => {
      if (!supabase || !userId || !pairId) return null;
      const activeLocale = getCurrentLocale();

      const { data: setRow, error: setErr } = await supabase
        .from('daily_sets')
        .select('question_ids')
        .eq('pair_id', pairId)
        .eq('quiz_date', quizDate)
        .maybeSingle();

      let qIds: string[] = [];
      if (!setErr && setRow && Array.isArray(setRow.question_ids) && setRow.question_ids.length > 0) {
        qIds = setRow.question_ids as string[];
      } else if (quizDate < todayDate) {
        const { data: createdSet, error: createErr } = await supabase.rpc(
          'get_or_create_past_daily_set',
          {
            p_quiz_date: quizDate,
            p_question_pool: catalogRef.current.activePoolIds,
          }
        );
        if (createErr) {
          if (createErr.message?.includes('PREMIUM_REQUIRED')) {
            const err = new Error(i18n.t('errors.pastQuizPremiumRequired')) as Error & {
              code?: PastAnswerErrorCode;
            };
            err.code = 'PREMIUM_REQUIRED';
            throw err;
          }
          if (createErr.message?.includes('INVALID_PAST_DATE')) {
            const err = new Error(i18n.t('errors.invalidPastDate')) as Error & {
              code?: PastAnswerErrorCode;
            };
            err.code = 'INVALID_PAST_DATE';
            throw err;
          }
          return null;
        }
        if (
          !createdSet ||
          !Array.isArray(createdSet.question_ids) ||
          createdSet.question_ids.length === 0
        ) {
          return null;
        }
        qIds = createdSet.question_ids as string[];
      } else {
        return null;
      }

      if (qIds.some((id) => !catalogRef.current.questionsById[id])) {
        await refreshQuestionCatalog({ force: true, fullRefresh: true });
      }

      const [pastRes, statusRes, answersRes] = await Promise.all([
        supabase.rpc('get_past_question_history', {
          p_question_ids: qIds,
          p_before_date: quizDate,
        }),
        supabase.rpc('get_day_status', {
          p_quiz_date: quizDate,
        }),
        supabase
          .from('answers')
          .select('question_id, user_id, direction')
          .eq('pair_id', pairId)
          .eq('quiz_date', quizDate),
      ]);

      const pastMap = new Map<
        string,
        { quiz_date: string; my_answer: SwipeDirection | null; partner_answer: SwipeDirection | null }
      >();
      if (Array.isArray(pastRes.data)) {
        for (const r of pastRes.data) {
          pastMap.set(r.question_id, r);
        }
      }

      const questionsById = catalogRef.current.questionsById;
      const hydratedQuestions: Question[] = qIds
        .map((id) => {
          const base = questionsById[id];
          if (!base) return null;
          const past = pastMap.get(id);
          if (!past) return base;
          const formatted = formatPastDateLabel(past.quiz_date, quizDate, activeLocale);
          return {
            ...base,
            repeatBadge: formatted.badge,
            pastHistory: {
              date: formatted.label,
              myAnswer: past.my_answer ?? undefined,
              partnerAnswer: past.partner_answer ?? undefined,
            },
          } as Question;
        })
        .filter((q): q is Question => q !== null);

      const mine: Record<string, SwipeDirection> = {};
      const partner: Record<string, SwipeDirection> = {};
      if (Array.isArray(answersRes.data)) {
        for (const row of answersRes.data) {
          if (row.user_id === userId) {
            mine[row.question_id] = row.direction as SwipeDirection;
          } else {
            partner[row.question_id] = row.direction as SwipeDirection;
          }
        }
      }

      const status = statusRes.data;
      const totalQuestions = Number(status?.total_questions ?? hydratedQuestions.length);
      const myAnsweredCount = Number(status?.my_answered_count ?? Object.keys(mine).length);
      const partnerAnsweredCount = Number(status?.partner_answered_count ?? Object.keys(partner).length);

      return {
        quizDate,
        questions: hydratedQuestions,
        myAnswers: mine,
        partnerAnswers: partner,
        totalQuestions,
        myAnsweredCount,
        partnerAnsweredCount,
        isMyCompleted: Boolean(status?.is_my_completed ?? (totalQuestions > 0 && myAnsweredCount >= totalQuestions)),
        isPartnerCompleted: Boolean(
          status?.is_partner_completed ?? (totalQuestions > 0 && partnerAnsweredCount >= totalQuestions)
        ),
        isRevealed: Boolean(status?.is_revealed),
      };
    },
    [userId, pairId, todayDate, refreshQuestionCatalog]
  );

  const submitPastAnswer = useCallback(
    async (
      quizDate: string,
      questionId: string,
      direction: SwipeDirection,
      isFinalQuestion = false
    ): Promise<{ ok: boolean; error?: string; errorCode?: PastAnswerErrorCode }> => {
      if (!supabase || !userId || !pairId) {
        return { ok: false, error: i18n.t('errors.notConnectedServer'), errorCode: 'SERVER_ERROR' };
      }

      const { error } = await supabase.from('answers').insert({
        pair_id: pairId,
        quiz_date: quizDate,
        question_id: questionId,
        user_id: userId,
        direction,
      });

      if (error && error.code !== '23505') {
        if (error.code === '42501') {
          return {
            ok: false,
            error: i18n.t('errors.pastAnswerPremiumRequired'),
            errorCode: 'PREMIUM_REQUIRED',
          };
        }
        return {
          ok: false,
          error: i18n.t('errors.answerSaveFailed'),
          errorCode: 'SERVER_ERROR',
        };
      }

      historyDirtyRef.current = true;
      if (isFinalQuestion && isPairConnected) {
        void notifyPartnerAnswered(quizDate);
      }

      return { ok: true };
    },
    [userId, pairId, isPairConnected]
  );

  const ensureAuthenticatedUserId = useCallback(async (): Promise<{
    uid: string | null;
    error?: string;
  }> => {
    if (!supabase) {
      return {
        uid: null,
        error: i18n.t('errors.supabaseNotConfiguredRestart'),
      };
    }
    if (userId) {
      return { uid: userId };
    }
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user?.id) {
        setUserId(session.user.id);
        setAuthError(null);
        return { uid: session.user.id };
      }
      const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
      if (anonError || !anonData.user?.id) {
        const msg = anonError?.message ?? i18n.t('errors.anonAuthFailed');
        const errText = i18n.t('errors.authFailed', { detail: msg });
        setAuthError(errText);
        return { uid: null, error: errText };
      }
      setUserId(anonData.user.id);
      setAuthError(null);
      return { uid: anonData.user.id };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const errText = i18n.t('errors.serverConnectFailed', { detail });
      setAuthError(errText);
      return { uid: null, error: errText };
    }
  }, [userId]);

  const createPair = useCallback(
    async (displayName?: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabase) {
        return {
          ok: false,
          error: i18n.t('errors.supabaseNotConfiguredRestart'),
        };
      }
      setIsLoading(true);
      try {
        const auth = await ensureAuthenticatedUserId();
        if (!auth.uid) {
          return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
        }
        const effectiveName = displayName ?? (!isDefaultDisplayName(rawMyName) ? rawMyName! : myName);
        let res = await supabase.rpc('create_pair', {
          p_display_name: effectiveName,
          p_timezone: getDeviceTimeZone(),
        });
        if (res.error && res.error.code === 'PGRST202') {
          // マイグレーション適用前の1引数シグネチャへ後方互換フォールバック
          res = await supabase.rpc('create_pair', {
            p_display_name: effectiveName,
          });
        }
        if (res.error) {
          return { ok: false, error: formatJoinError(res.error.message) };
        }
        void syncProfileLocaleAndTimezone(getCurrentLocale());
        historyDirtyRef.current = true;
        await loadPairAndDailyData(auth.uid, { forceFull: true });
        return { ok: true };
      } finally {
        setIsLoading(false);
      }
    },
    [ensureAuthenticatedUserId, rawMyName, myName, loadPairAndDailyData]
  );

  const joinPair = useCallback(
    async (
      code: string,
      displayName?: string
    ): Promise<{ ok: boolean; relinked?: boolean; error?: string }> => {
      if (!supabase) {
        return {
          ok: false,
          error: i18n.t('errors.supabaseNotConfiguredRestart'),
        };
      }
      setIsLoading(true);
      try {
        const auth = await ensureAuthenticatedUserId();
        if (!auth.uid) {
          return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
        }
        const effectiveName = displayName ?? (!isDefaultDisplayName(rawMyName) ? rawMyName! : myName);
        const { data, error } = await supabase.rpc('join_pair', {
          p_invite_code: code,
          p_display_name: effectiveName,
        });
        if (error) {
          return { ok: false, error: formatJoinError(error.message) };
        }
        if (!data || typeof data !== 'object' || data.ok === false || !data.pair_id) {
          const errCode =
            data && typeof data === 'object' && typeof data.error === 'string'
              ? data.error
              : 'JOIN_FAILED';
          return { ok: false, error: formatJoinError(errCode) };
        }
        void syncProfileLocaleAndTimezone(getCurrentLocale());
        historyDirtyRef.current = true;
        await loadPairAndDailyData(auth.uid, { forceFull: true });
        return { ok: true, relinked: Boolean(data.relinked) };
      } finally {
        setIsLoading(false);
      }
    },
    [ensureAuthenticatedUserId, rawMyName, myName, loadPairAndDailyData]
  );

  const issuePairRelinkCode = useCallback(async (): Promise<{
    ok: boolean;
    code?: string;
    expiresAt?: string;
    error?: string;
  }> => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    const auth = await ensureAuthenticatedUserId();
    if (!auth.uid) {
      return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
    }
    const { data, error } = await supabase.rpc('issue_pair_relink_code');
    if (error || !data?.relink_code) {
      return {
        ok: false,
        error: error ? formatJoinError(error.message) : i18n.t('errors.relinkIssueFailed'),
      };
    }
    return {
      ok: true,
      code: String(data.relink_code),
      expiresAt: typeof data.expires_at === 'string' ? data.expires_at : undefined,
    };
  }, [ensureAuthenticatedUserId]);

  const leavePair = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    setIsLoading(true);
    try {
      const auth = await ensureAuthenticatedUserId();
      if (!auth.uid) {
        return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
      }
      const { error } = await supabase.rpc('leave_pair');
      if (error) {
        return { ok: false, error: i18n.t('errors.leavePairFailed') };
      }
      historyDirtyRef.current = true;
      setCustomQuestions([]);
      setCustomQuota(null);
      await clearCustomQuestionsCache();
      await loadPairAndDailyData(auth.uid, { forceFull: true });
      return { ok: true };
    } finally {
      setIsLoading(false);
    }
  }, [ensureAuthenticatedUserId, loadPairAndDailyData]);

  const leavePairAndBlock = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    setIsLoading(true);
    try {
      const auth = await ensureAuthenticatedUserId();
      if (!auth.uid) {
        return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
      }
      const { error } = await supabase.rpc('leave_pair_and_block');
      if (error) {
        return { ok: false, error: i18n.t('errors.leavePairFailed') };
      }
      historyDirtyRef.current = true;
      setCustomQuestions([]);
      setCustomQuota(null);
      await clearCustomQuestionsCache();
      await loadPairAndDailyData(auth.uid, { forceFull: true });
      return { ok: true };
    } finally {
      setIsLoading(false);
    }
  }, [ensureAuthenticatedUserId, loadPairAndDailyData]);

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
    [hasPair, pairId, todayDate]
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
      // 通報時はサーバー側で自動非表示化されるためローカルからも即時除去
      setCustomQuestions((prev) => prev.filter((item) => item.id !== questionId));
      const prevCached = await getCachedCustomQuestions();
      await setCachedCustomQuestions(prevCached.filter((item) => item.id !== questionId));
      return { ok: true };
    },
    []
  );

  const regenerateInviteCode = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    const auth = await ensureAuthenticatedUserId();
    if (!auth.uid) {
      return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
    }
    const { data, error } = await supabase.rpc('regenerate_invite_code');
    if (error || !data) {
      return {
        ok: false,
        error: error ? formatJoinError(error.message) : i18n.t('errors.regenerateCodeFailed'),
      };
    }
    setPairCode(data.invite_code);
    return { ok: true };
  }, [ensureAuthenticatedUserId]);

  const updateMyName = useCallback(
    async (name: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: i18n.t('errors.displayNameEmpty') };
      }
      setRawMyName(trimmed);
      await setCachedDisplayName(trimmed);

      if (!supabase || !userId) {
        return { ok: true };
      }

      const { error } = await supabase.rpc('upsert_profile', {
        p_display_name: trimmed,
      });
      if (error) {
        return { ok: false, error: i18n.t('errors.displayNameUpdateFailed') };
      }
      return { ok: true };
    },
    [userId]
  );

  const fetchHistory = useCallback(async (options?: { force?: boolean }) => {
    if (!supabase || !userId || !hasPair) {
      setHistoryDays([]);
      setCalendarDays({});
      lastHistoryFetchedAtRef.current = 0;
      historyDirtyRef.current = true;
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
      let [histRes, calRes] = await Promise.all([
        supabase.rpc('get_pair_history', {
          p_limit: 60,
          p_offset: 0,
        }),
        supabase.rpc('get_pair_calendar_summary'),
      ]);

      const calInitialIsPremium =
        !calRes.error && calRes.data && typeof calRes.data === 'object'
          ? Boolean((calRes.data as Record<string, unknown>).is_premium)
          : false;

      if (!calInitialIsPremium) {
        const reconciled = await reconcilePremiumIfNeeded(userId);
        if (reconciled) {
          [histRes, calRes] = await Promise.all([
            supabase.rpc('get_pair_history', {
              p_limit: 60,
              p_offset: 0,
            }),
            supabase.rpc('get_pair_calendar_summary'),
          ]);
        }
      }

      if (!calRes.error && calRes.data && typeof calRes.data === 'object') {
        const cal = calRes.data as Record<string, unknown>;
        if (typeof cal.pair_start_date === 'string') {
          setPairStartDate(cal.pair_start_date);
        }
        if (typeof cal.is_premium === 'boolean') {
          setIsPairPremium(cal.is_premium);
        }
        setCalendarDays(parseCalendarSummaryMap(cal.days));
      }

      const data = histRes.data;
      const error = histRes.error;
      if (error || !Array.isArray(data)) {
        return;
      }

      const missingAnyQuestion = data.some((day: any) => {
        const rawAnswers: any[] = Array.isArray(day.answers) ? day.answers : [];
        return rawAnswers.some((a) => !catalogRef.current.questionsById[a.question_id]);
      });
      if (missingAnyQuestion) {
        await refreshQuestionCatalog({ force: true, fullRefresh: true });
      }

      const questionsById = catalogRef.current.questionsById;
      const mapped: HistoryDayItem[] = data.map((day: any) => {
        const rawAnswers: any[] = Array.isArray(day.answers) ? day.answers : [];
        const items = rawAnswers
          .map((a) => {
            const q = questionsById[a.question_id];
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

        return {
          quizDate: day.quiz_date,
          totalQuestions: Number(
            day.total_questions ?? (Array.isArray(day.question_ids) ? day.question_ids.length : items.length)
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
        };
      });

      setHistoryDays(mapped);
      if (!calRes.error) {
        lastHistoryFetchedAtRef.current = Date.now();
        historyDirtyRef.current = false;
      }
    } finally {
      setIsHistoryLoading(false);
    }
  }, [userId, hasPair, reconcilePremiumIfNeeded, refreshQuestionCatalog]);

  const deleteAccount = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supabase || !userId) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.rpc('delete_my_account');
      if (error) {
        return { ok: false, error: i18n.t('errors.deleteAccountFailed') };
      }
      await supabase.auth.signOut();
      await resetBillingSession();
      setHasPair(false);
      setIsPairConnected(false);
      setPairId(null);
      setPairCode('');
      setRawMyName(null);
      setRawPartnerName(null);
      setMyAnswers({});
      setPartnerAnswers({});
      setHistoryDays([]);
      setCalendarDays({});
      setPairStartDate(null);
      setIsPairPremium(false);
      setCustomQuestions([]);
      setCustomQuota(null);
      setUgcTermsVersion(null);
      setSkipCustomQuestionConfirmState(false);
      await clearCustomQuestionsCache();
      await setSkipCustomQuestionConfirmStorage(false);
      setPushStatus(null);
      pushUnregisteredSyncedRef.current = false;
      lastHistoryFetchedAtRef.current = 0;
      historyDirtyRef.current = true;
      lastLoadedDailyMetaRef.current = {
        pairId: null,
        quizDate: '',
        isPairConnected: false,
        isPairPremium: false,
        isRevealed: false,
        hasQuestions: false,
      };
      const { data: anonData } = await supabase.auth.signInAnonymously();
      setUserId(anonData.user?.id ?? null);
      setAccountAuth(extractAccountAuthInfo(anonData.user));
      return { ok: true };
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  const enableDailyReminder = useCallback(
    async (hour: number, minute: number): Promise<{ ok: boolean; error?: string }> => {
      const res = await scheduleDailyReminder(hour, minute);
      if (res.ok && res.settings) {
        setDailyReminder(res.settings);
        if (partnerNotificationEnabledRef.current && pushStatusRef.current?.status !== 'registered') {
          void registerForPushNotificationsAsync({ promptIfNeeded: false }).then((pushRes) => {
            if (mountedRef.current) setPushStatus(pushRes);
          });
        }
        return { ok: true };
      }
      return { ok: false, error: res.error };
    },
    []
  );

  const disableDailyReminder = useCallback(async () => {
    const next = await cancelDailyReminder();
    setDailyReminder(next);
  }, []);

  const enablePartnerNotification = useCallback(async (): Promise<{
    ok: boolean;
    status: PushRegistrationStatus;
    error?: string;
  }> => {
    if (Platform.OS === 'web') {
      return {
        ok: false,
        status: 'web_unsupported',
        error: i18n.t('settings.push.statusWeb'),
      };
    }

    hasAttemptedPushPromptRef.current = true;
    const res = await registerForPushNotificationsAsync({ promptIfNeeded: true });
    if (mountedRef.current) {
      setPushStatus(res);
    }

    if (res.status === 'permission_denied') {
      partnerNotificationEnabledRef.current = false;
      if (mountedRef.current) setPartnerNotificationEnabledState(false);
      await setPartnerNotificationEnabled(false);
      return {
        ok: false,
        status: res.status,
        error: res.message ?? i18n.t('notifications.pushPermissionDenied'),
      };
    }

    partnerNotificationEnabledRef.current = true;
    pushUnregisteredSyncedRef.current = false;
    if (mountedRef.current) setPartnerNotificationEnabledState(true);
    await setPartnerNotificationEnabled(true);

    if (res.status === 'registered') {
      return { ok: true, status: res.status };
    }

    return {
      ok: false,
      status: res.status,
      error: res.message ?? i18n.t('settings.push.statusAlertFallback'),
    };
  }, []);

  const disablePartnerNotification = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    partnerNotificationEnabledRef.current = false;
    if (mountedRef.current) {
      setPartnerNotificationEnabledState(false);
      setPushStatus(null);
    }
    await setPartnerNotificationEnabled(false);

    if (!supabase) {
      pushUnregisteredSyncedRef.current = true;
      return { ok: true };
    }

    const res = await unregisterPushNotificationsAsync();
    pushUnregisteredSyncedRef.current = res.ok;
    return res;
  }, []);

  const linkGoogle = useCallback(async () => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    setIsLoading(true);
    try {
      const auth = await ensureAuthenticatedUserId();
      if (!auth.uid) {
        return { ok: false, error: auth.error ?? i18n.t('errors.authNotCompleted') };
      }
      const res = await linkGoogleIdentity();
      if (res.ok && !res.redirecting) {
        const { data: userData } = await supabase.auth.getUser();
        if (userData.user) {
          setAccountAuth(extractAccountAuthInfo(userData.user));
          setUserId(userData.user.id);
          historyDirtyRef.current = true;
          await loadPairAndDailyData(userData.user.id, { forceFull: true });
        }
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, [ensureAuthenticatedUserId, loadPairAndDailyData]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
    }
    setIsLoading(true);
    try {
      const prevUserId = userId;
      const res = await signInWithGoogleAccount();
      if (res.ok && !res.redirecting) {
        const { data: userData } = await supabase.auth.getUser();
        if (userData.user) {
          if (prevUserId && prevUserId !== userData.user.id) {
            // 別アカウントへ切り替わった際は RevenueCat セッション・ローカル表示名キャッシュを確実に初期化
            await resetBillingSession();
            await setCachedDisplayName('');
            setRawMyName(null);
          }
          setAccountAuth(extractAccountAuthInfo(userData.user));
          setUserId(userData.user.id);
          setHistoryDays([]);
          lastHistoryFetchedAtRef.current = 0;
          historyDirtyRef.current = true;
          await loadPairAndDailyData(userData.user.id, { forceFull: true });
          if (partnerNotificationEnabledRef.current) {
            void registerForPushNotificationsAsync({ promptIfNeeded: false }).then((pushRes) => {
              if (mountedRef.current) setPushStatus(pushRes);
            });
          } else {
            void unregisterPushNotificationsAsync().then((unregRes) => {
              if (unregRes.ok) {
                pushUnregisteredSyncedRef.current = true;
              }
            });
          }
        }
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, [userId, loadPairAndDailyData]);

  const completeTutorial = useCallback(() => {
    setHasSeenTutorial(true);
    setIsTutorialVisible(false);
    void setHasSeenTutorialStorage(true);
  }, []);

  const showTutorial = useCallback(() => {
    setIsTutorialVisible(true);
  }, []);

  const closeTutorial = useCallback(() => {
    setIsTutorialVisible(false);
  }, []);

  const getQuestionsById = useCallback(() => catalogRef.current.questionsById, []);

  const isMyCompleted = useMemo(() => {
    if (dayStatus.isMyCompleted) return true;
    return questions.length > 0 && questions.every((q) => !!myAnswers[q.id]);
  }, [dayStatus.isMyCompleted, questions, myAnswers]);

  const isPartnerCompleted = dayStatus.isPartnerCompleted;

  useEffect(() => {
    latestSnapshotRef.current = {
      ok: latestSnapshotRef.current.ok,
      hasPair,
      isPairConnected,
      isMyCompleted,
      isPartnerCompleted,
      todayDate,
    };
  }, [hasPair, isPairConnected, isMyCompleted, isPartnerCompleted, todayDate]);

  const matchSummary = useMemo<MatchSummary>(() => {
    const details = questions.map((q) => {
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
  }, [questions, myAnswers, partnerAnswers]);

  const setPairPremium = useCallback((next: boolean) => {
    setIsPairPremium((prev) => {
      if (prev !== next) {
        historyDirtyRef.current = true;
      }
      return next;
    });
  }, []);

  const effectiveCalendarDays = useMemo<Record<string, CalendarDaySummary>>(() => {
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
  }, [
    calendarDays,
    historyDays,
    hasPair,
    todayDate,
    dayStatus,
    questions,
    myAnswers,
    isMyCompleted,
    isPartnerCompleted,
  ]);

  const pairStats = useMemo<PairStats>(() => {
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
      const label = q.category || t('common.otherCategory');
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
      matchSummary.details.length > 0
    ) {
      revealedDates.add(todayDate);
      for (const item of matchSummary.details) {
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
  }, [
    effectiveCalendarDays,
    historyDays,
    hasPair,
    pairStartDate,
    todayDate,
    isMyCompleted,
    isPartnerCompleted,
    matchSummary.details,
    t,
  ]);

  const ugcTermsAccepted = Boolean(ugcTermsVersion && ugcTermsVersion.trim().length > 0);

  const unansweredCustomQuestionsCount = useMemo(
    () =>
      customQuestions.filter((q) => q.scheduledDate <= todayDate && !q.myAnswer).length,
    [customQuestions, todayDate]
  );

  return (
    <AppContext.Provider
      value={{
        isInitialized,
        isLoading,
        isSupabaseReady: isSupabaseConfigured,
        authError,
        userId,
        accountAuth,
        pairId,
        hasPair,
        isPairConnected,
        pairCode,
        myName,
        partnerName,
        todayDate,
        pairStartDate,
        isPairPremium,
        setPairPremium,
        questions,
        myAnswers,
        partnerAnswers,
        dayStatus,
        isMyCompleted,
        isPartnerCompleted,
        hasSeenTutorial,
        isTutorialVisible,
        historyDays,
        calendarDays: effectiveCalendarDays,
        isHistoryLoading,
        pairStats,
        dailyReminder,
        partnerNotificationEnabled,
        pushStatus,
        submitAnswer,
        loadDayQuizData,
        submitPastAnswer,
        createPair,
        joinPair,
        issuePairRelinkCode,
        leavePair,
        regenerateInviteCode,
        updateMyName,
        enableDailyReminder,
        disableDailyReminder,
        enablePartnerNotification,
        disablePartnerNotification,
        linkGoogle,
        signInWithGoogle,
        refreshState,
        syncLatestState,
        refreshDayStatus,
        fetchHistory,
        deleteAccount,
        completeTutorial,
        showTutorial,
        closeTutorial,
        getQuestionsById,
        matchSummary,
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
        leavePairAndBlock,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppContextProvider');
  }
  return context;
};
