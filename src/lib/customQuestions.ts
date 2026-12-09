import i18n from '../i18n';
import type {
  CustomQuestionItem,
  CustomQuestionQuota,
  CustomQuestionsSyncState,
  MatchRule,
  QuestionCategoryKey,
  SwipeDirection,
  UgcReportReason,
} from '../types';
import { supabase } from './supabase';
import {
  DEFAULT_CUSTOM_QUESTIONS_SYNC_STATE,
  clearCustomQuestionsCache,
  getCachedCustomQuestions,
  getCustomQuestionsSyncState,
  setCachedCustomQuestions,
  setCustomQuestionsSyncState,
} from './storage';

export const CUSTOM_QUESTION_TITLE_MAX = 50;
export const CUSTOM_QUESTION_CHOICE_MAX = 24;
export const CUSTOM_QUESTION_DAILY_LIMIT = 3;
export const CUSTOM_QUESTION_MONTHLY_LIMIT = 30;
export const CUSTOM_QUESTION_PAIR_ACTIVE_LIMIT = 200;
export const UGC_TERMS_CURRENT_VERSION = '2026-12';

const CUSTOM_SYNC_COOLDOWN_MS = 30_000;

const VALID_CATEGORY_KEYS = new Set<QuestionCategoryKey>([
  'lifestyle',
  'holidays',
  'anniversary',
  'food',
  'communication',
  'affection',
  'money_future',
  'travel',
  'relationship',
  'other',
]);

const VALID_DIRECTIONS = new Set<SwipeDirection>(['UP', 'DOWN', 'LEFT', 'RIGHT']);

const DISALLOWED_LINK_REGEX =
  /(https?:\/\/|www\.|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b(?:line\.me|t\.me|bit\.ly|tinyurl\.com|x\.com|twitter\.com|instagram\.com)\/)/i;

export function sanitizeCustomInputText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\uFEFF]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function containsDisallowedLinkOrContact(raw: string): boolean {
  return DISALLOWED_LINK_REGEX.test(raw);
}

export function computeFallbackMaxScheduledDate(todayIso: string): string {
  const parts = todayIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return todayIso;
  const [year, month] = parts;
  // JS Date(year, month + 1, 0) は「翌月末」（month は 1-based なので month + 1 で翌々月の 0 日 = 翌月末）
  const d = new Date(Date.UTC(year, month + 1, 0));
  return d.toISOString().slice(0, 10);
}

function parseDirection(raw: unknown): SwipeDirection | null {
  return typeof raw === 'string' && VALID_DIRECTIONS.has(raw as SwipeDirection)
    ? (raw as SwipeDirection)
    : null;
}

function parseCategoryKey(raw: unknown): QuestionCategoryKey {
  return typeof raw === 'string' && VALID_CATEGORY_KEYS.has(raw as QuestionCategoryKey)
    ? (raw as QuestionCategoryKey)
    : 'other';
}

function parseChoices(raw: unknown): Record<SwipeDirection, string> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.UP !== 'string' ||
    typeof obj.DOWN !== 'string' ||
    typeof obj.LEFT !== 'string' ||
    typeof obj.RIGHT !== 'string'
  ) {
    return null;
  }
  return {
    UP: obj.UP,
    DOWN: obj.DOWN,
    LEFT: obj.LEFT,
    RIGHT: obj.RIGHT,
  };
}

export function parseCustomQuestionQuota(raw: unknown): CustomQuestionQuota | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    dailyUsed: Number(r.daily_used ?? 0),
    dailyLimit: Number(r.daily_limit ?? CUSTOM_QUESTION_DAILY_LIMIT),
    dailyRemaining: Number(r.daily_remaining ?? CUSTOM_QUESTION_DAILY_LIMIT),
    monthlyUsed: Number(r.monthly_used ?? 0),
    monthlyLimit: Number(r.monthly_limit ?? CUSTOM_QUESTION_MONTHLY_LIMIT),
    monthlyRemaining: Number(r.monthly_remaining ?? CUSTOM_QUESTION_MONTHLY_LIMIT),
    pairActiveCount: Number(r.pair_active_count ?? 0),
    pairActiveLimit: Number(r.pair_active_limit ?? CUSTOM_QUESTION_PAIR_ACTIVE_LIMIT),
  };
}

export function parseCustomQuestionItem(raw: unknown): CustomQuestionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.deleted === true) return null;
  const choices = parseChoices(r.choices);
  if (typeof r.id !== 'string' || typeof r.title !== 'string' || !choices) {
    return null;
  }
  const matchRule: MatchRule = r.match_rule === 'mirror_up_down' ? 'mirror_up_down' : 'exact';
  return {
    id: r.id,
    pairId: typeof r.pair_id === 'string' ? r.pair_id : '',
    createdBy: typeof r.created_by === 'string' ? r.created_by : null,
    isMine: Boolean(r.is_mine),
    categoryKey: parseCategoryKey(r.category_key),
    title: r.title,
    choices,
    matchRule,
    scheduledDate:
      typeof r.scheduled_date === 'string'
        ? r.scheduled_date
        : new Date().toISOString().slice(0, 10),
    createdAt: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : new Date().toISOString(),
    myAnswer: parseDirection(r.my_answer),
    partnerAnswer: parseDirection(r.partner_answer),
    partnerAnswered: Boolean(r.partner_answered),
    isRevealed: Boolean(r.is_revealed),
  };
}

export function sortCustomQuestions(items: CustomQuestionItem[]): CustomQuestionItem[] {
  return [...items].sort((a, b) => {
    if (a.scheduledDate !== b.scheduledDate) {
      return a.scheduledDate < b.scheduledDate ? 1 : -1;
    }
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}

export function mergeCustomQuestionDelta(
  existing: CustomQuestionItem[],
  rawIncoming: unknown[]
): CustomQuestionItem[] {
  const map = new Map<string, CustomQuestionItem>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const raw of rawIncoming) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string') continue;
    if (r.deleted === true) {
      map.delete(r.id);
      continue;
    }
    const parsed = parseCustomQuestionItem(r);
    if (parsed) {
      map.set(parsed.id, parsed);
    }
  }
  return sortCustomQuestions(Array.from(map.values()));
}

export function formatCustomQuestionError(code: string): string {
  switch (code) {
    case 'PREMIUM_REQUIRED':
      return i18n.t('customQuestions.errors.premiumRequired');
    case 'NOT_IN_PAIR':
      return i18n.t('customQuestions.errors.notInPair');
    case 'PARTNER_NOT_CONNECTED':
      return i18n.t('customQuestions.errors.partnerNotConnected');
    case 'UGC_TERMS_REQUIRED':
      return i18n.t('customQuestions.errors.ugcTermsRequired');
    case 'INVALID_SCHEDULED_DATE':
      return i18n.t('customQuestions.errors.invalidScheduledDate');
    case 'INVALID_TITLE_LENGTH':
      return i18n.t('customQuestions.errors.invalidTitleLength', {
        max: CUSTOM_QUESTION_TITLE_MAX,
      });
    case 'INVALID_CHOICES':
      return i18n.t('customQuestions.errors.invalidChoices', {
        max: CUSTOM_QUESTION_CHOICE_MAX,
      });
    case 'INVALID_CONTENT_URL_NOT_ALLOWED':
      return i18n.t('customQuestions.errors.urlNotAllowed');
    case 'CUSTOM_Q_PAIR_LIMIT_EXCEEDED':
      return i18n.t('customQuestions.errors.pairLimitExceeded', {
        limit: CUSTOM_QUESTION_PAIR_ACTIVE_LIMIT,
      });
    case 'CUSTOM_Q_DAILY_LIMIT_EXCEEDED':
      return i18n.t('customQuestions.errors.dailyLimitExceeded', {
        limit: CUSTOM_QUESTION_DAILY_LIMIT,
      });
    case 'CUSTOM_Q_MONTHLY_LIMIT_EXCEEDED':
      return i18n.t('customQuestions.errors.monthlyLimitExceeded', {
        limit: CUSTOM_QUESTION_MONTHLY_LIMIT,
      });
    case 'CUSTOM_Q_NOT_YET_AVAILABLE':
      return i18n.t('customQuestions.errors.notYetAvailable');
    case 'ALREADY_ANSWERED':
      return i18n.t('customQuestions.errors.alreadyAnswered');
    case 'QUESTION_NOT_FOUND':
      return i18n.t('customQuestions.errors.notFound');
    case 'FORBIDDEN_DELETE':
      return i18n.t('customQuestions.errors.forbiddenDelete');
    case 'REPORT_RATE_LIMITED':
      return i18n.t('customQuestions.errors.reportRateLimited');
    default:
      return i18n.t('customQuestions.errors.generic');
  }
}

export interface SyncCustomQuestionsResult {
  ok: boolean;
  items: CustomQuestionItem[];
  syncState: CustomQuestionsSyncState;
}

export async function syncPairCustomQuestions(options?: {
  pairId?: string | null;
  force?: boolean;
  fullRefresh?: boolean;
  currentTodayDate?: string;
}): Promise<SyncCustomQuestionsResult> {
  const [cachedItems, prevState] = await Promise.all([
    getCachedCustomQuestions(),
    getCustomQuestionsSyncState(),
  ]);

  if (!supabase) {
    return { ok: false, items: cachedItems, syncState: prevState };
  }

  const targetPairId = options?.pairId ?? prevState.pairId;
  const pairChanged = Boolean(targetPairId && prevState.pairId && prevState.pairId !== targetPairId);
  const fullRefresh = Boolean(options?.fullRefresh) || pairChanged || !prevState.serverCursor;
  const dateChanged = Boolean(
    options?.currentTodayDate &&
      prevState.lastSyncedPairDate &&
      options.currentTodayDate !== prevState.lastSyncedPairDate
  );
  const nowMs = Date.now();
  const force = Boolean(options?.force) || fullRefresh || dateChanged;

  if (!force && prevState.lastCheckedAt > 0 && nowMs - prevState.lastCheckedAt < CUSTOM_SYNC_COOLDOWN_MS) {
    return { ok: true, items: cachedItems, syncState: prevState };
  }

  try {
    const { data, error } = await supabase.rpc('get_pair_custom_questions_since', {
      p_since: fullRefresh ? null : prevState.serverCursor,
      p_last_synced_date: fullRefresh ? null : prevState.lastSyncedPairDate,
    });

    if (error || !data || typeof data !== 'object') {
      return { ok: false, items: cachedItems, syncState: prevState };
    }

    const payload = data as Record<string, unknown>;
    if (payload.has_pair === false) {
      await clearCustomQuestionsCache();
      const emptyState: CustomQuestionsSyncState = {
        ...DEFAULT_CUSTOM_QUESTIONS_SYNC_STATE,
        lastCheckedAt: nowMs,
        ugcTermsVersion:
          typeof payload.ugc_terms_version === 'string' ? payload.ugc_terms_version : null,
      };
      return { ok: true, items: [], syncState: emptyState };
    }

    const rawList = Array.isArray(payload.questions) ? payload.questions : [];
    const baseItems = fullRefresh ? [] : cachedItems;
    const nextItems = mergeCustomQuestionDelta(baseItems, rawList);

    const serverToday =
      typeof payload.today_date === 'string' ? payload.today_date : prevState.todayDate;
    const serverMaxDate =
      typeof payload.max_scheduled_date === 'string'
        ? payload.max_scheduled_date
        : serverToday
          ? computeFallbackMaxScheduledDate(serverToday)
          : prevState.maxScheduledDate;

    const nextState: CustomQuestionsSyncState = {
      pairId: typeof payload.pair_id === 'string' ? payload.pair_id : targetPairId ?? null,
      serverCursor:
        typeof payload.server_time === 'string' ? payload.server_time : prevState.serverCursor,
      lastSyncedPairDate: serverToday ?? prevState.lastSyncedPairDate,
      lastCheckedAt: nowMs,
      todayDate: serverToday ?? null,
      maxScheduledDate: serverMaxDate ?? null,
      ugcTermsVersion:
        typeof payload.ugc_terms_version === 'string' ? payload.ugc_terms_version : null,
      quota: parseCustomQuestionQuota(payload.quota) ?? prevState.quota,
    };

    await Promise.all([
      setCachedCustomQuestions(nextItems),
      setCustomQuestionsSyncState(nextState),
    ]);

    return { ok: true, items: nextItems, syncState: nextState };
  } catch {
    return { ok: false, items: cachedItems, syncState: prevState };
  }
}

export async function acceptServerUgcTerms(
  version = UGC_TERMS_CURRENT_VERSION
): Promise<{ ok: boolean; version?: string; error?: string }> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }
  const { data, error } = await supabase.rpc('accept_ugc_terms', { p_version: version });
  if (error || !data || typeof data !== 'object' || !(data as { ok?: boolean }).ok) {
    return { ok: false, error: i18n.t('customQuestions.errors.generic') };
  }
  return {
    ok: true,
    version: String((data as { ugc_terms_version?: string }).ugc_terms_version ?? version),
  };
}

export async function createServerCustomQuestion(input: {
  categoryKey: QuestionCategoryKey;
  title: string;
  choices: Record<SwipeDirection, string>;
  matchRule: MatchRule;
  scheduledDate: string;
}): Promise<{
  ok: boolean;
  question?: CustomQuestionItem;
  quota?: CustomQuestionQuota | null;
  todayDate?: string;
  maxScheduledDate?: string;
  errorCode?: string;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const { data, error } = await supabase.rpc('create_pair_custom_question', {
    p_category_key: input.categoryKey,
    p_title: input.title,
    p_choices: input.choices,
    p_match_rule: input.matchRule,
    p_scheduled_date: input.scheduledDate,
  });

  if (error || !data || typeof data !== 'object') {
    const code = error?.message ?? '';
    return { ok: false, errorCode: code, error: formatCustomQuestionError(code) };
  }

  const res = data as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof res.error === 'string' ? res.error : '';
    return {
      ok: false,
      errorCode: code,
      error: formatCustomQuestionError(code),
      todayDate: typeof res.today_date === 'string' ? res.today_date : undefined,
      maxScheduledDate:
        typeof res.max_scheduled_date === 'string' ? res.max_scheduled_date : undefined,
    };
  }

  const parsed = parseCustomQuestionItem(res.question);
  if (!parsed) {
    return { ok: false, error: i18n.t('customQuestions.errors.generic') };
  }

  return {
    ok: true,
    question: parsed,
    quota: parseCustomQuestionQuota(res.quota),
    todayDate: typeof res.today_date === 'string' ? res.today_date : undefined,
    maxScheduledDate:
      typeof res.max_scheduled_date === 'string' ? res.max_scheduled_date : undefined,
  };
}

export async function answerServerCustomQuestion(
  questionId: string,
  direction: SwipeDirection
): Promise<{
  ok: boolean;
  question?: CustomQuestionItem;
  errorCode?: string;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const { data, error } = await supabase.rpc('answer_pair_custom_question', {
    p_question_id: questionId,
    p_direction: direction,
  });

  if (error || !data || typeof data !== 'object') {
    const code = error?.message ?? '';
    return { ok: false, errorCode: code, error: formatCustomQuestionError(code) };
  }

  const res = data as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof res.error === 'string' ? res.error : '';
    return { ok: false, errorCode: code, error: formatCustomQuestionError(code) };
  }

  const parsed = parseCustomQuestionItem(res.question);
  if (!parsed) {
    return { ok: false, error: i18n.t('customQuestions.errors.generic') };
  }

  return { ok: true, question: parsed };
}

export async function deleteServerCustomQuestion(questionId: string): Promise<{
  ok: boolean;
  quota?: CustomQuestionQuota | null;
  errorCode?: string;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const { data, error } = await supabase.rpc('delete_pair_custom_question', {
    p_question_id: questionId,
  });

  if (error || !data || typeof data !== 'object') {
    const code = error?.message ?? '';
    return { ok: false, errorCode: code, error: formatCustomQuestionError(code) };
  }

  const res = data as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof res.error === 'string' ? res.error : '';
    return { ok: false, errorCode: code, error: formatCustomQuestionError(code) };
  }

  return { ok: true, quota: parseCustomQuestionQuota(res.quota) };
}

export async function hideServerCustomQuestion(questionId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const { data, error } = await supabase.rpc('hide_pair_custom_question', {
    p_question_id: questionId,
  });

  if (error || !data || typeof data !== 'object') {
    const code = error?.message ?? '';
    return { ok: false, error: formatCustomQuestionError(code) };
  }

  const res = data as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof res.error === 'string' ? res.error : '';
    return { ok: false, error: formatCustomQuestionError(code) };
  }

  return { ok: true };
}

export async function reportServerCustomQuestion(
  questionId: string,
  reasonCode: UgcReportReason,
  detail: string
): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const { data, error } = await supabase.rpc('report_pair_custom_question', {
    p_question_id: questionId,
    p_reason_code: reasonCode,
    p_detail: detail.trim().slice(0, 300),
  });

  if (error || !data || typeof data !== 'object') {
    const code = error?.message ?? '';
    return { ok: false, error: formatCustomQuestionError(code) };
  }

  const res = data as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof res.error === 'string' ? res.error : '';
    return { ok: false, error: formatCustomQuestionError(code) };
  }

  return { ok: true };
}
