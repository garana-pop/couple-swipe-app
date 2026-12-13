import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import i18n from '../i18n';
import {
  PushRegistrationResult,
  PushRegistrationStatus,
  cancelDailyReminder,
  registerForPushNotificationsAsync,
  scheduleDailyReminder,
  unregisterPushNotificationsAsync,
} from '../lib/notifications';
import {
  DEFAULT_DAILY_REMINDER,
  DEFAULT_PARTNER_NOTIFICATION_ENABLED,
  DailyReminderSettings,
  setHasSeenTutorialStorage,
  setPartnerNotificationEnabled,
} from '../lib/storage';
import { supabase } from '../lib/supabase';
import type { AppSettingsContextType } from './DomainContexts';

export function useNotificationsDomain(mountedRef: MutableRefObject<boolean>) {
  const [hasSeenTutorial, setHasSeenTutorial] = useState(false);
  const [isTutorialVisible, setIsTutorialVisible] = useState(false);
  const [dailyReminder, setDailyReminder] = useState<DailyReminderSettings>(DEFAULT_DAILY_REMINDER);
  const [partnerNotificationEnabled, setPartnerNotificationEnabledState] = useState<boolean>(
    DEFAULT_PARTNER_NOTIFICATION_ENABLED
  );
  const [pushStatus, setPushStatus] = useState<PushRegistrationResult | null>(null);

  const partnerNotificationEnabledRef = useRef<boolean>(DEFAULT_PARTNER_NOTIFICATION_ENABLED);
  const pushStatusRef = useRef<PushRegistrationResult | null>(null);
  const hasAttemptedPushPromptRef = useRef<boolean>(false);
  const pushUnregisteredSyncedRef = useRef<boolean>(false);

  useEffect(() => {
    pushStatusRef.current = pushStatus;
  }, [pushStatus]);

  const hydrateFromStorage = useCallback(
    (seen: boolean, savedReminder: DailyReminderSettings, savedPartnerNotify: boolean) => {
      setDailyReminder(savedReminder);
      partnerNotificationEnabledRef.current = savedPartnerNotify;
      setPartnerNotificationEnabledState(savedPartnerNotify);
      setHasSeenTutorial(seen);
      setIsTutorialVisible(!seen);
    },
    []
  );

  const syncPushRegistrationAfterAuth = useCallback(() => {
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
  }, [mountedRef]);

  const syncPushAfterAccountSwitch = useCallback(() => {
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
  }, [mountedRef]);

  const resetPushState = useCallback(() => {
    setPushStatus(null);
    pushUnregisteredSyncedRef.current = false;
  }, []);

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
    [mountedRef]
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
  }, [mountedRef]);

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
  }, [mountedRef]);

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

  const contextValue = useMemo<AppSettingsContextType>(
    () => ({
      hasSeenTutorial,
      isTutorialVisible,
      dailyReminder,
      partnerNotificationEnabled,
      pushStatus,
      enableDailyReminder,
      disableDailyReminder,
      enablePartnerNotification,
      disablePartnerNotification,
      completeTutorial,
      showTutorial,
      closeTutorial,
    }),
    [
      hasSeenTutorial,
      isTutorialVisible,
      dailyReminder,
      partnerNotificationEnabled,
      pushStatus,
      enableDailyReminder,
      disableDailyReminder,
      enablePartnerNotification,
      disablePartnerNotification,
      completeTutorial,
      showTutorial,
      closeTutorial,
    ]
  );

  return {
    contextValue,
    hydrateFromStorage,
    syncPushRegistrationAfterAuth,
    syncPushAfterAccountSwitch,
    resetPushState,
  };
}
