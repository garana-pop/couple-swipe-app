import i18n from '../i18n';
import { formatIsoShortDate } from '../i18n/format';
import { SupportedLocale, getDeviceTimeZone } from '../i18n/locale';
import { evaluateMatch } from '../lib/matchLogic';
import { supabase } from '../lib/supabase';
import type {
  CalendarDaySummary,
  HistoryDayItem,
  Question,
  SwipeDirection,
} from '../types';

export type PastAnswerErrorCode = 'PREMIUM_REQUIRED' | 'INVALID_PAST_DATE' | 'SERVER_ERROR';

export interface RefreshSnapshot {
  ok: boolean;
  hasPair: boolean;
  isPairConnected: boolean;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  todayDate: string;
}

export function formatJoinError(message: string): string {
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

export function formatPastDateLabel(
  pastDateStr: string,
  currentDateStr: string,
  locale: SupportedLocale
): { badge: string; label: string } {
  const past = new Date(`${pastDateStr}T00:00:00Z`);
  const curr = new Date(`${currentDateStr}T00:00:00Z`);
  const diffDays = Math.max(
    1,
    Math.round((curr.getTime() - past.getTime()) / (1000 * 60 * 60 * 24))
  );
  const shortDate = formatIsoShortDate(pastDateStr, locale);
  return {
    badge: i18n.t('repeat.badge', { count: diffDays }),
    label: i18n.t('repeat.dateLabel', { count: diffDays, date: shortDate }),
  };
}

export function parseCalendarSummaryMap(rawDays: unknown): Record<string, CalendarDaySummary> {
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

export function mapHistoryRowsToItems(
  rawHistory: unknown[],
  questionsById: Record<string, Question>
): HistoryDayItem[] {
  return rawHistory.map((rawDay) => {
    const day = (rawDay ?? {}) as Record<string, unknown>;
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

    return {
      quizDate: String(day.quiz_date ?? ''),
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
}

export async function syncProfileLocaleAndTimezone(locale: SupportedLocale): Promise<void> {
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
