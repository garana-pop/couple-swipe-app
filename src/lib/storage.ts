import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureStorageAdapter } from './secureStorage';
import {
  CustomQuestionItem,
  CustomQuestionsSyncState,
  RemoteQuestionRecord,
} from '../types';

const KEYS = {
  HAS_SEEN_TUTORIAL: 'couple_swipe:has_seen_tutorial',
  DISPLAY_NAME: 'couple_swipe:display_name',
  EXTRA_QUESTIONS: 'couple_swipe:extra_questions_v1',
  EXTRA_QUESTIONS_SYNC: 'couple_swipe:extra_questions_sync_v1',
  CUSTOM_QUESTIONS: 'couple_swipe:custom_questions_v1',
  CUSTOM_QUESTIONS_SYNC: 'couple_swipe:custom_questions_sync_v1',
  SKIP_CUSTOM_Q_CONFIRM: 'couple_swipe:skip_custom_q_confirm_v1',
  DAILY_REMINDER: 'couple_swipe:daily_reminder_v1',
  PARTNER_NOTIFICATION_ENABLED: 'couple_swipe:partner_notification_enabled_v1',
  REVIEW_PROMPTED_MILESTONES: 'couple_swipe:review_prompted_milestones_v1',
  APP_LOCK_ENABLED: 'couple_swipe:app_lock_enabled_v1',
  THEME_PREFERENCE: 'couple_swipe:theme_preference_v1',
} as const;

export const DEFAULT_PARTNER_NOTIFICATION_ENABLED = true;
export const DEFAULT_APP_LOCK_ENABLED = false;

export interface DailyReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
  notificationId: string | null;
}

export const DEFAULT_DAILY_REMINDER: DailyReminderSettings = {
  enabled: false,
  hour: 21,
  minute: 0,
  notificationId: null,
};

export interface ExtraQuestionsSyncState {
  serverCursor: string | null; // Supabase サーバーから受け取った最新 server_time / updatedAt
  lastCheckedAt: number; // 端末で最後に同期チェックした Unix ms
}

export async function getHasSeenTutorial(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(KEYS.HAS_SEEN_TUTORIAL);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setHasSeenTutorialStorage(seen: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.HAS_SEEN_TUTORIAL, seen ? 'true' : 'false');
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getCachedDisplayName(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(KEYS.DISPLAY_NAME);
  } catch {
    return null;
  }
}

export async function setCachedDisplayName(name: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.DISPLAY_NAME, name);
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getCachedExtraQuestions(): Promise<RemoteQuestionRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.EXTRA_QUESTIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RemoteQuestionRecord[]) : [];
  } catch {
    return [];
  }
}

export async function setCachedExtraQuestions(records: RemoteQuestionRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.EXTRA_QUESTIONS, JSON.stringify(records));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getExtraQuestionsSyncState(): Promise<ExtraQuestionsSyncState> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.EXTRA_QUESTIONS_SYNC);
    if (!raw) return { serverCursor: null, lastCheckedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<ExtraQuestionsSyncState>;
    return {
      serverCursor: typeof parsed.serverCursor === 'string' ? parsed.serverCursor : null,
      lastCheckedAt: typeof parsed.lastCheckedAt === 'number' ? parsed.lastCheckedAt : 0,
    };
  } catch {
    return { serverCursor: null, lastCheckedAt: 0 };
  }
}

export async function setExtraQuestionsSyncState(state: ExtraQuestionsSyncState): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.EXTRA_QUESTIONS_SYNC, JSON.stringify(state));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getDailyReminderSettings(): Promise<DailyReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.DAILY_REMINDER);
    if (!raw) return DEFAULT_DAILY_REMINDER;
    const parsed = JSON.parse(raw) as Partial<DailyReminderSettings>;
    const hour = typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23 ? parsed.hour : 21;
    const minute =
      typeof parsed.minute === 'number' && parsed.minute >= 0 && parsed.minute <= 59 ? parsed.minute : 0;
    return {
      enabled: Boolean(parsed.enabled),
      hour,
      minute,
      notificationId: typeof parsed.notificationId === 'string' ? parsed.notificationId : null,
    };
  } catch {
    return DEFAULT_DAILY_REMINDER;
  }
}

export async function setDailyReminderSettings(settings: DailyReminderSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.DAILY_REMINDER, JSON.stringify(settings));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getPartnerNotificationEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(KEYS.PARTNER_NOTIFICATION_ENABLED);
    if (val === null) return DEFAULT_PARTNER_NOTIFICATION_ENABLED;
    return val !== 'false';
  } catch {
    return DEFAULT_PARTNER_NOTIFICATION_ENABLED;
  }
}

export async function setPartnerNotificationEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.PARTNER_NOTIFICATION_ENABLED, enabled ? 'true' : 'false');
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getPromptedReviewMilestones(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.REVIEW_PROMPTED_MILESTONES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  } catch {
    return [];
  }
}

export async function markReviewMilestonesPrompted(milestones: number[]): Promise<void> {
  try {
    const existing = await getPromptedReviewMilestones();
    const merged = Array.from(new Set([...existing, ...milestones])).sort((a, b) => a - b);
    await AsyncStorage.setItem(KEYS.REVIEW_PROMPTED_MILESTONES, JSON.stringify(merged));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export const DEFAULT_CUSTOM_QUESTIONS_SYNC_STATE: CustomQuestionsSyncState = {
  pairId: null,
  serverCursor: null,
  lastSyncedPairDate: null,
  lastCheckedAt: 0,
  todayDate: null,
  maxScheduledDate: null,
  ugcTermsVersion: null,
  quota: null,
};

export async function getCachedCustomQuestions(): Promise<CustomQuestionItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.CUSTOM_QUESTIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomQuestionItem[]) : [];
  } catch {
    return [];
  }
}

export async function setCachedCustomQuestions(items: CustomQuestionItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.CUSTOM_QUESTIONS, JSON.stringify(items));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function getCustomQuestionsSyncState(): Promise<CustomQuestionsSyncState> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.CUSTOM_QUESTIONS_SYNC);
    if (!raw) return { ...DEFAULT_CUSTOM_QUESTIONS_SYNC_STATE };
    const parsed = JSON.parse(raw) as Partial<CustomQuestionsSyncState>;
    return {
      pairId: typeof parsed.pairId === 'string' ? parsed.pairId : null,
      serverCursor: typeof parsed.serverCursor === 'string' ? parsed.serverCursor : null,
      lastSyncedPairDate:
        typeof parsed.lastSyncedPairDate === 'string' ? parsed.lastSyncedPairDate : null,
      lastCheckedAt: typeof parsed.lastCheckedAt === 'number' ? parsed.lastCheckedAt : 0,
      todayDate: typeof parsed.todayDate === 'string' ? parsed.todayDate : null,
      maxScheduledDate:
        typeof parsed.maxScheduledDate === 'string' ? parsed.maxScheduledDate : null,
      ugcTermsVersion:
        typeof parsed.ugcTermsVersion === 'string' ? parsed.ugcTermsVersion : null,
      quota: parsed.quota && typeof parsed.quota === 'object' ? parsed.quota : null,
    };
  } catch {
    return { ...DEFAULT_CUSTOM_QUESTIONS_SYNC_STATE };
  }
}

export async function setCustomQuestionsSyncState(
  state: CustomQuestionsSyncState
): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.CUSTOM_QUESTIONS_SYNC, JSON.stringify(state));
  } catch {
    // ストレージ保存失敗時は無視
  }
}

export async function clearCustomQuestionsCache(): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.removeItem(KEYS.CUSTOM_QUESTIONS),
      AsyncStorage.removeItem(KEYS.CUSTOM_QUESTIONS_SYNC),
    ]);
  } catch {
    // ignore
  }
}

export async function getSkipCustomQuestionConfirm(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(KEYS.SKIP_CUSTOM_Q_CONFIRM);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setSkipCustomQuestionConfirmStorage(skip: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SKIP_CUSTOM_Q_CONFIRM, skip ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export async function getAppLockEnabled(): Promise<boolean> {
  try {
    const val = await secureStorageAdapter.getItem(KEYS.APP_LOCK_ENABLED);
    if (val === null) return DEFAULT_APP_LOCK_ENABLED;
    return val === 'true';
  } catch {
    return DEFAULT_APP_LOCK_ENABLED;
  }
}

export async function setAppLockEnabledStorage(enabled: boolean): Promise<void> {
  try {
    await secureStorageAdapter.setItem(KEYS.APP_LOCK_ENABLED, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export type StoredThemePreference = 'system' | 'light' | 'dark';

export async function getThemePreference(): Promise<StoredThemePreference> {
  try {
    const val = await AsyncStorage.getItem(KEYS.THEME_PREFERENCE);
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

export async function setThemePreferenceStorage(pref: StoredThemePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.THEME_PREFERENCE, pref);
  } catch {
    // ignore
  }
}
