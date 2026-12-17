import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, router, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import { useSyncDeviceLocale } from '../i18n';
import { AppContextProvider, useApp } from '../context/AppContext';
import { useAuthPair, useDailyQuiz, useHistory } from '../context/DomainContexts';
import { AppLockProvider, useAppLock } from '../context/AppLockContext';
import { IS_PROMO_STUDIO_ENABLED, PromoModeProvider } from '../context/PromoModeContext';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { AppLockOverlay } from '../components/AppLockOverlay';
import { AppErrorBoundary } from '../components/AppErrorBoundary';
import { PromoNotificationBanner } from '../components/PromoNotificationBanner';
import { PromoStudioModal } from '../components/PromoStudioModal';
import { syncKotaeaiAndroidWidget } from '../lib/widgetSync';
import { initSentryIfConfigured } from '../lib/sentry';

initSentryIfConfigured();

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function NativeNotificationHandler() {
  const lastResponse = Notifications.useLastNotificationResponse();
  const rootNavigationState = useRootNavigationState();
  const { isOverlayVisible: isAppLockOverlayVisible } = useAppLock();
  const {
    isInitialized,
    isSupabaseReady,
    hasPair,
    isMyCompleted,
    isPartnerCompleted,
    todayDate,
    syncLatestState,
  } = useApp();

  const handledIdsRef = useRef<Set<string>>(new Set());
  const coldStartHandledRef = useRef(false);
  const mountedRef = useRef(true);
  const latestStateRef = useRef({
    isSupabaseReady,
    hasPair,
    isMyCompleted,
    isPartnerCompleted,
    todayDate,
  });

  useEffect(() => {
    latestStateRef.current = {
      isSupabaseReady,
      hasPair,
      isMyCompleted,
      isPartnerCompleted,
      todayDate,
    };
  }, [isSupabaseReady, hasPair, isMyCompleted, isPartnerCompleted, todayDate]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isNavReady = Boolean(rootNavigationState?.key);

  useEffect(() => {
    if (isInitialized && isNavReady && lastResponse === null) {
      coldStartHandledRef.current = true;
    }
  }, [isInitialized, isNavReady, lastResponse]);

  useEffect(() => {
    if (!lastResponse || !isNavReady || !isInitialized || isAppLockOverlayVisible) return;
    if (lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    const identifier = lastResponse.notification.request.identifier;
    if (handledIdsRef.current.has(identifier)) return;
    handledIdsRef.current.add(identifier);

    const data = lastResponse.notification.request.content.data as
      | { screen?: unknown; quizDate?: unknown }
      | undefined;
    const screen = typeof data?.screen === 'string' ? data.screen : 'home';
    const quizDate =
      typeof data?.quizDate === 'string' && ISO_DATE_REGEX.test(data.quizDate)
        ? data.quizDate
        : undefined;

    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // 既にクリア済みの場合は無視
    }

    const isColdStart = !coldStartHandledRef.current;
    coldStartHandledRef.current = true;

    void (async () => {
      let current = { ...latestStateRef.current };

      if (!isColdStart && current.isSupabaseReady) {
        const synced = await syncLatestState({ silent: true });
        if (!mountedRef.current) return;
        current = {
          isSupabaseReady: current.isSupabaseReady,
          hasPair: synced.hasPair,
          isMyCompleted: synced.isMyCompleted,
          isPartnerCompleted: synced.isPartnerCompleted,
          todayDate: synced.todayDate,
        };
      }

      if (!mountedRef.current) return;

      if (screen === 'result') {
        if (quizDate && quizDate !== current.todayDate && current.hasPair) {
          router.push({ pathname: '/result', params: { date: quizDate } });
        } else if (current.hasPair && current.isMyCompleted && current.isPartnerCompleted) {
          router.push('/result');
        } else if (current.hasPair && current.isMyCompleted) {
          router.push('/waiting');
        } else if (current.hasPair) {
          router.push('/quiz');
        } else {
          router.replace('/');
        }
        return;
      }

      if (screen === 'quiz') {
        if (!current.hasPair) {
          router.replace('/');
        } else if (!current.isMyCompleted) {
          router.push('/quiz');
        } else if (current.isPartnerCompleted) {
          router.push('/result');
        } else {
          router.push('/waiting');
        }
        return;
      }

      if (screen === 'waiting') {
        if (!current.hasPair) {
          router.replace('/');
        } else if (current.isMyCompleted && current.isPartnerCompleted) {
          router.push('/result');
        } else if (current.isMyCompleted) {
          router.push('/waiting');
        } else {
          router.push('/quiz');
        }
        return;
      }

      if (screen === 'history') {
        if (current.hasPair) {
          router.push('/history');
        } else {
          router.replace('/');
        }
        return;
      }

      router.replace('/');
    })();
  }, [lastResponse, isNavReady, isInitialized, isAppLockOverlayVisible, syncLatestState]);

  return null;
}

function AndroidWidgetSyncBridge() {
  const { t, i18n } = useTranslation();
  const { isInitialized, hasPair, pairId } = useAuthPair();
  const { isMyCompleted, isPartnerCompleted } = useDailyQuiz();
  const { pairStats } = useHistory();
  const { isReady: isAppLockReady, isEnabled: isAppLockEnabled } = useAppLock();

  useEffect(() => {
    if (!isInitialized || !isAppLockReady) return;
    syncKotaeaiAndroidWidget({
      hasPair,
      pairId,
      isMyCompleted,
      isPartnerCompleted,
      currentStreak: pairStats.currentStreak,
      totalRevealedDays: pairStats.totalRevealedDays,
      isAppLockEnabled,
      t: (key, options) => (options ? t(key, options) : t(key)),
    });
  }, [
    isInitialized,
    isAppLockReady,
    hasPair,
    pairId,
    isMyCompleted,
    isPartnerCompleted,
    pairStats.currentStreak,
    pairStats.totalRevealedDays,
    isAppLockEnabled,
    i18n.language,
    t,
  ]);

  return null;
}

function RootNavigatorShell() {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const stack = (
    <Stack
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.background,
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontWeight: '700',
          fontSize: 15,
        },
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: t('nav.home'),
          headerShown: true,
        }}
      />
      <Stack.Screen
        name="quiz"
        options={{
          title: t('nav.quiz'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="waiting"
        options={{
          title: t('nav.waiting'),
          headerBackVisible: false,
        }}
      />
      <Stack.Screen
        name="result"
        options={{
          title: t('nav.result'),
          headerBackTitle: t('common.home'),
        }}
      />
      <Stack.Screen
        name="ai-report"
        options={{
          title: t('nav.aiReport'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="history"
        options={{
          title: t('nav.history'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="recap"
        options={{
          title: t('nav.recap'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="custom-questions"
        options={{
          title: t('nav.customQuestions'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="custom-question-create"
        options={{
          title: t('nav.customQuestionCreate'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="custom-question-play"
        options={{
          title: t('nav.customQuestionPlay'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          title: t('nav.settings'),
          headerBackTitle: t('common.back'),
        }}
      />
      <Stack.Screen
        name="auth/callback"
        options={{
          title: t('nav.authCallback'),
          headerShown: false,
        }}
      />
    </Stack>
  );

  return (
    <>
      {Platform.OS !== 'web' ? <NativeNotificationHandler /> : null}
      {Platform.OS === 'android' ? <AndroidWidgetSyncBridge /> : null}
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {Platform.OS === 'web' ? (
        <View style={[styles.webOuter, { backgroundColor: colors.webOuterBg }]}>
          <View style={[styles.webPhoneFrame, { backgroundColor: colors.background }]}>
            {stack}
          </View>
        </View>
      ) : (
        stack
      )}
      <AppLockOverlay />
      {IS_PROMO_STUDIO_ENABLED ? (
        <>
          <PromoNotificationBanner />
          <PromoStudioModal />
        </>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  useSyncDeviceLocale();

  useFonts({
    'JosefinSans-Light': require('../../assets/fonts/JosefinSans-Light.ttf'),
    'JosefinSans-Regular': require('../../assets/fonts/JosefinSans-Regular.ttf'),
  });

  return (
    <AppErrorBoundary>
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaProvider>
          <ThemeProvider>
            <PromoModeProvider>
              <AppLockProvider>
                <AppContextProvider>
                  <RootNavigatorShell />
                </AppContextProvider>
              </AppLockProvider>
            </PromoModeProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  webOuter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webPhoneFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    overflow: 'hidden',
  },
});
