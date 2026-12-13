import { createContext, useContext } from 'react';
import type { AccountAuthInfo } from '../lib/auth';
import type { PushRegistrationResult, PushRegistrationStatus } from '../lib/notifications';
import type { DayStatus, MatchSummary } from '../lib/pairStats';
import type { DailyReminderSettings } from '../lib/storage';
import type {
  CalendarDaySummary,
  CustomQuestionItem,
  CustomQuestionQuota,
  DayQuizData,
  HistoryDayItem,
  MatchRule,
  PairStats,
  Question,
  QuestionCategoryKey,
  SwipeDirection,
  UgcReportReason,
} from '../types';
import type { PastAnswerErrorCode, RefreshSnapshot } from './appHelpers';

export interface AuthPairContextType {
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
  leavePairAndBlock: () => Promise<{ ok: boolean; error?: string }>;
  regenerateInviteCode: () => Promise<{ ok: boolean; error?: string }>;
  updateMyName: (name: string) => Promise<{ ok: boolean; error?: string }>;
  linkGoogle: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    redirecting?: boolean;
    error?: string;
  }>;
  signInWithGoogle: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    redirecting?: boolean;
    error?: string;
  }>;
  refreshState: () => Promise<void>;
  syncLatestState: (options?: { silent?: boolean; forceFull?: boolean }) => Promise<RefreshSnapshot>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
}

export interface DailyQuizContextType {
  questions: Question[];
  myAnswers: Record<string, SwipeDirection>;
  partnerAnswers: Record<string, SwipeDirection>;
  dayStatus: DayStatus;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  matchSummary: MatchSummary;
  submitAnswer: (
    questionId: string,
    direction: SwipeDirection
  ) => Promise<{ ok: boolean; error?: string }>;
  loadDayQuizData: (quizDate: string) => Promise<DayQuizData | null>;
  submitPastAnswer: (
    quizDate: string,
    questionId: string,
    direction: SwipeDirection,
    isFinalQuestion?: boolean
  ) => Promise<{ ok: boolean; error?: string; errorCode?: PastAnswerErrorCode }>;
  refreshDayStatus: () => Promise<boolean>;
  getQuestionsById: () => Record<string, Question>;
}

export interface HistoryContextType {
  historyDays: HistoryDayItem[];
  calendarDays: Record<string, CalendarDaySummary>;
  isHistoryLoading: boolean;
  pairStats: PairStats;
  fetchHistory: (options?: { force?: boolean }) => Promise<void>;
}

export interface CustomQuestionsContextType {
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
}

export interface AppSettingsContextType {
  hasSeenTutorial: boolean;
  isTutorialVisible: boolean;
  dailyReminder: DailyReminderSettings;
  partnerNotificationEnabled: boolean;
  pushStatus: PushRegistrationResult | null;
  enableDailyReminder: (hour: number, minute: number) => Promise<{ ok: boolean; error?: string }>;
  disableDailyReminder: () => Promise<void>;
  enablePartnerNotification: () => Promise<{
    ok: boolean;
    status: PushRegistrationStatus;
    error?: string;
  }>;
  disablePartnerNotification: () => Promise<{ ok: boolean; error?: string }>;
  completeTutorial: () => void;
  showTutorial: () => void;
  closeTutorial: () => void;
}

export type AppContextType = AuthPairContextType &
  DailyQuizContextType &
  HistoryContextType &
  CustomQuestionsContextType &
  AppSettingsContextType;

export const AuthPairContext = createContext<AuthPairContextType | undefined>(undefined);
export const DailyQuizContext = createContext<DailyQuizContextType | undefined>(undefined);
export const HistoryContext = createContext<HistoryContextType | undefined>(undefined);
export const CustomQuestionsContext = createContext<CustomQuestionsContextType | undefined>(
  undefined
);
export const AppSettingsContext = createContext<AppSettingsContextType | undefined>(undefined);
export const AppContext = createContext<AppContextType | undefined>(undefined);

export function useAuthPair(): AuthPairContextType {
  const ctx = useContext(AuthPairContext);
  if (!ctx) throw new Error('useAuthPair must be used within an AppContextProvider');
  return ctx;
}

export function useDailyQuiz(): DailyQuizContextType {
  const ctx = useContext(DailyQuizContext);
  if (!ctx) throw new Error('useDailyQuiz must be used within an AppContextProvider');
  return ctx;
}

export function useHistory(): HistoryContextType {
  const ctx = useContext(HistoryContext);
  if (!ctx) throw new Error('useHistory must be used within an AppContextProvider');
  return ctx;
}

export function useCustomQuestions(): CustomQuestionsContextType {
  const ctx = useContext(CustomQuestionsContext);
  if (!ctx) throw new Error('useCustomQuestions must be used within an AppContextProvider');
  return ctx;
}

export function useAppSettings(): AppSettingsContextType {
  const ctx = useContext(AppSettingsContext);
  if (!ctx) throw new Error('useAppSettings must be used within an AppContextProvider');
  return ctx;
}
