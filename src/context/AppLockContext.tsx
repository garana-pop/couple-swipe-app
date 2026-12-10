import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  AppLockAvailability,
  INITIAL_APP_LOCK_AVAILABILITY,
  appLockBypassController,
  applyAppLockScreenProtection,
  authenticateWithDeviceLock,
  checkAppLockAvailability,
} from '../lib/appLock';
import { getAppLockEnabled, setAppLockEnabledStorage } from '../lib/storage';

export type AppLockAuthErrorReason = 'cancelled' | 'not_enrolled' | 'lockout' | 'failed';

export interface AppLockToggleResult {
  ok: boolean;
  reason?: 'web_unsupported' | 'not_enrolled' | 'cancelled' | 'lockout' | 'failed';
}

export interface AppLockContextValue {
  /** AsyncStorage のロック設定読み込みが完了したか */
  isReady: boolean;
  /** アプリロック設定が ON か（デフォルト OFF） */
  isEnabled: boolean;
  /** 現在ロック解除待ち状態か */
  isLocked: boolean;
  /** ロック画面またはアプリ切替時のプライバシーカバーを表示中か */
  isOverlayVisible: boolean;
  /** OS 認証ダイアログを実行中か */
  isAuthenticating: boolean;
  /** 端末の生体認証・画面ロック対応状況 */
  availability: AppLockAvailability;
  /** 直近のロック解除失敗理由（キャンセル・未設定・ロックアウト等） */
  authErrorReason: AppLockAuthErrorReason | null;
  /** 端末の画面ロック・生体認証設定状況を再取得する */
  refreshAvailability: () => Promise<AppLockAvailability>;
  /** アプリロックを ON にする（本人確認成功後に保存） */
  enableAppLock: () => Promise<AppLockToggleResult>;
  /** アプリロックを OFF にする（端末ロック設定済みなら本人確認成功後に保存） */
  disableAppLock: (options?: { skipAuthIfUnenrolled?: boolean }) => Promise<AppLockToggleResult>;
  /** ロック解除を試行する */
  unlockApp: () => Promise<boolean>;
}

const AppLockContext = createContext<AppLockContextValue | undefined>(undefined);

const AUTO_PROMPT_DELAY_MS = 200;

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();

  const [isReady, setIsReady] = useState<boolean>(Platform.OS === 'web');
  const [isEnabled, setIsEnabled] = useState<boolean>(false);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [isPrivacyCoverVisible, setIsPrivacyCoverVisible] = useState<boolean>(false);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [availability, setAvailability] = useState<AppLockAvailability>(
    INITIAL_APP_LOCK_AVAILABILITY
  );
  const [authErrorReason, setAuthErrorReason] = useState<AppLockAuthErrorReason | null>(null);
  const [appActiveTick, setAppActiveTick] = useState<number>(0);

  const mountedRef = useRef<boolean>(true);
  const isReadyRef = useRef<boolean>(Platform.OS === 'web');
  const isEnabledRef = useRef<boolean>(false);
  const isLockedRef = useRef<boolean>(false);
  const authErrorReasonRef = useRef<AppLockAuthErrorReason | null>(null);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null | undefined) ?? 'active'
  );
  const hasAutoPromptedRef = useRef<boolean>(false);
  const bypassedBackgroundDeadlineRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    authErrorReasonRef.current = authErrorReason;
  }, [authErrorReason]);

  const refreshAvailability = useCallback(async (): Promise<AppLockAvailability> => {
    const next = await checkAppLockAvailability();
    if (mountedRef.current) {
      setAvailability(next);
    }
    return next;
  }, []);

  // 起動時にローカル保存されたロック設定と端末対応状況を読み込む
  useEffect(() => {
    if (Platform.OS === 'web') return;

    let cancelled = false;
    void (async () => {
      const [storedEnabled, avail] = await Promise.all([
        getAppLockEnabled(),
        checkAppLockAvailability(),
      ]);
      if (cancelled || !mountedRef.current) return;

      isEnabledRef.current = storedEnabled;
      isLockedRef.current = storedEnabled;
      isReadyRef.current = true;
      hasAutoPromptedRef.current = false;

      setAvailability(avail);
      setIsEnabled(storedEnabled);
      setIsLocked(storedEnabled);
      setIsPrivacyCoverVisible(storedEnabled);
      setIsReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const unlockApp = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web' || !isLockedRef.current) {
      return true;
    }

    setIsAuthenticating(true);
    setAuthErrorReason(null);

    try {
      const avail = await checkAppLockAvailability();
      if (!mountedRef.current) return false;
      setAvailability(avail);

      if (!avail.canUseAppLock) {
        setAuthErrorReason('not_enrolled');
        return false;
      }

      const outcome = await authenticateWithDeviceLock({
        promptMessage: t('appLock.prompts.unlockTitle'),
        promptDescription: t('appLock.prompts.unlockDesc'),
        cancelLabel: t('common.cancel'),
        fallbackLabel: t('appLock.prompts.useDevicePasscode'),
      });
      if (!mountedRef.current) return false;

      if (outcome.ok) {
        isLockedRef.current = false;
        setIsLocked(false);
        setIsPrivacyCoverVisible(false);
        setAuthErrorReason(null);
        return true;
      }

      if (outcome.reason === 'not_enrolled') {
        const refreshed = await checkAppLockAvailability();
        if (mountedRef.current) {
          setAvailability(refreshed);
        }
      }

      setAuthErrorReason(outcome.reason === 'unsupported' ? 'failed' : outcome.reason);
      return false;
    } finally {
      if (mountedRef.current) {
        setIsAuthenticating(false);
      }
    }
  }, [t]);

  const enableAppLock = useCallback(async (): Promise<AppLockToggleResult> => {
    if (Platform.OS === 'web') {
      return { ok: false, reason: 'web_unsupported' };
    }

    setIsAuthenticating(true);
    try {
      const avail = await checkAppLockAvailability();
      if (!mountedRef.current) return { ok: false, reason: 'cancelled' };
      setAvailability(avail);

      if (!avail.canUseAppLock) {
        return { ok: false, reason: 'not_enrolled' };
      }

      const outcome = await authenticateWithDeviceLock({
        promptMessage: t('appLock.prompts.enableTitle'),
        promptDescription: t('appLock.prompts.enableDesc'),
        cancelLabel: t('common.cancel'),
        fallbackLabel: t('appLock.prompts.useDevicePasscode'),
      });
      if (!mountedRef.current) return { ok: false, reason: 'cancelled' };

      if (!outcome.ok) {
        return {
          ok: false,
          reason: outcome.reason === 'unsupported' ? 'not_enrolled' : outcome.reason,
        };
      }

      await setAppLockEnabledStorage(true);
      if (!mountedRef.current) return { ok: true };

      isEnabledRef.current = true;
      isLockedRef.current = false;
      setIsEnabled(true);
      setIsLocked(false);
      setIsPrivacyCoverVisible(false);
      setAuthErrorReason(null);
      return { ok: true };
    } finally {
      if (mountedRef.current) {
        setIsAuthenticating(false);
      }
    }
  }, [t]);

  const disableAppLock = useCallback(
    async (options?: { skipAuthIfUnenrolled?: boolean }): Promise<AppLockToggleResult> => {
      if (Platform.OS === 'web') {
        await setAppLockEnabledStorage(false);
        if (mountedRef.current) {
          isEnabledRef.current = false;
          isLockedRef.current = false;
          setIsEnabled(false);
          setIsLocked(false);
          setIsPrivacyCoverVisible(false);
          setAuthErrorReason(null);
        }
        return { ok: true };
      }

      setIsAuthenticating(true);
      try {
        const avail = await checkAppLockAvailability();
        if (!mountedRef.current) return { ok: false, reason: 'cancelled' };
        setAvailability(avail);

        if (avail.canUseAppLock) {
          const outcome = await authenticateWithDeviceLock({
            promptMessage: t('appLock.prompts.disableTitle'),
            promptDescription: t('appLock.prompts.disableDesc'),
            cancelLabel: t('common.cancel'),
            fallbackLabel: t('appLock.prompts.useDevicePasscode'),
          });
          if (!mountedRef.current) return { ok: false, reason: 'cancelled' };

          if (!outcome.ok) {
            if (outcome.reason === 'not_enrolled' && options?.skipAuthIfUnenrolled) {
              // 端末ロック解除後に未設定となったケースのみフォールバックを許可
            } else {
              return {
                ok: false,
                reason: outcome.reason === 'unsupported' ? 'failed' : outcome.reason,
              };
            }
          }
        }

        await setAppLockEnabledStorage(false);
        if (!mountedRef.current) return { ok: true };

        isEnabledRef.current = false;
        isLockedRef.current = false;
        bypassedBackgroundDeadlineRef.current = null;
        setIsEnabled(false);
        setIsLocked(false);
        setIsPrivacyCoverVisible(false);
        setAuthErrorReason(null);
        return { ok: true };
      } finally {
        if (mountedRef.current) {
          setIsAuthenticating(false);
        }
      }
    },
    [t]
  );

  // バックグラウンド移行・アプリ切替・復帰時のロック＆プライバシーカバー制御
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;

      if (!isReadyRef.current || !isEnabledRef.current) {
        return;
      }

      if (nextState === 'inactive') {
        if (
          !appLockBypassController.isAuthenticating() &&
          appLockBypassController.getActiveBypassDeadline() === null
        ) {
          setIsPrivacyCoverVisible(true);
        }
        return;
      }

      if (nextState === 'background') {
        if (appLockBypassController.isAuthenticating()) {
          return;
        }

        const bypassDeadline = appLockBypassController.consumeBackgroundBypassDeadline();
        if (bypassDeadline !== null && !isLockedRef.current) {
          bypassedBackgroundDeadlineRef.current = bypassDeadline;
          return;
        }

        // ロック中に端末設定画面から戻ってくるケースを含め、次回 active で自動再試行できるようリセット
        bypassedBackgroundDeadlineRef.current = null;
        hasAutoPromptedRef.current = false;
        isLockedRef.current = true;
        setIsLocked(true);
        setIsPrivacyCoverVisible(true);
        setAuthErrorReason(null);
        return;
      }

      if (nextState === 'active') {
        const pendingBypassDeadline = bypassedBackgroundDeadlineRef.current;
        if (pendingBypassDeadline !== null) {
          bypassedBackgroundDeadlineRef.current = null;
          if (Date.now() > pendingBypassDeadline) {
            hasAutoPromptedRef.current = false;
            isLockedRef.current = true;
            setIsLocked(true);
            setIsPrivacyCoverVisible(true);
            setAuthErrorReason(null);
          }
        }

        if (isLockedRef.current) {
          setIsPrivacyCoverVisible(true);
          if (authErrorReasonRef.current === 'not_enrolled') {
            hasAutoPromptedRef.current = false;
          }
          setAppActiveTick((prev) => prev + 1);
        } else {
          setIsPrivacyCoverVisible(false);
        }
      }
    });

    return () => {
      sub.remove();
    };
  }, []);

  // アプリロック ON 時は Android FLAG_SECURE（タスクスイッチャー露出・スクショ防止）と iOS 画面保護を有効化
  useEffect(() => {
    if (Platform.OS === 'web' || !isReady) return;
    void applyAppLockScreenProtection(isEnabled);
    return () => {
      if (isEnabled) {
        void applyAppLockScreenProtection(false);
      }
    };
  }, [isReady, isEnabled]);

  // 起動時・バックグラウンド復帰時に1回だけ自動で OS 認証プロンプトを起動する
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!isReady || !isLocked) return;
    if (appStateRef.current !== 'active') return;
    if (hasAutoPromptedRef.current) return;

    const timer = setTimeout(() => {
      if (!mountedRef.current) return;
      if (!isLockedRef.current || appStateRef.current !== 'active') return;
      if (hasAutoPromptedRef.current) return;
      hasAutoPromptedRef.current = true;
      void unlockApp();
    }, AUTO_PROMPT_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [isReady, isLocked, appActiveTick, unlockApp]);

  const isOverlayVisible =
    Platform.OS !== 'web' && (!isReady || isLocked || isPrivacyCoverVisible);

  const value = useMemo<AppLockContextValue>(
    () => ({
      isReady,
      isEnabled,
      isLocked,
      isOverlayVisible,
      isAuthenticating,
      availability,
      authErrorReason,
      refreshAvailability,
      enableAppLock,
      disableAppLock,
      unlockApp,
    }),
    [
      isReady,
      isEnabled,
      isLocked,
      isOverlayVisible,
      isAuthenticating,
      availability,
      authErrorReason,
      refreshAvailability,
      enableAppLock,
      disableAppLock,
      unlockApp,
    ]
  );

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock(): AppLockContextValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLock must be used within AppLockProvider');
  }
  return ctx;
}
