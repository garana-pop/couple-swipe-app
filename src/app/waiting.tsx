import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Animated,
  ScrollView,
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Platform,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ThemeColors } from '../constants/theme';

const POLL_FAST_MS = 5_000; // 最初の 30 秒: 5 秒間隔
const POLL_MEDIUM_MS = 10_000; // 30 秒〜2 分: 10 秒間隔
const POLL_SLOW_MS = 20_000; // 2 分以降: 20 秒間隔
const POLL_MAX_ERROR_MS = 60_000; // エラー時の最大バックオフ: 60 秒

function computeNextPollDelay(elapsedMs: number, consecutiveErrors: number): number {
  const base =
    elapsedMs < 30_000 ? POLL_FAST_MS : elapsedMs < 120_000 ? POLL_MEDIUM_MS : POLL_SLOW_MS;
  if (consecutiveErrors <= 0) return base;
  const multiplier = Math.min(2 ** consecutiveErrors, 8);
  return Math.min(base * multiplier, POLL_MAX_ERROR_MS);
}

export default function WaitingScreen() {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const {
    partnerName,
    myName,
    dayStatus,
    isPartnerCompleted,
    isPairPremium,
    pairStats,
    isSupabaseReady,
    refreshDayStatus,
  } = useApp();

  const [pulseAnim] = useState(() => new Animated.Value(1));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pollStartedAtRef = useRef<number>(0);
  const consecutiveErrorsRef = useRef<number>(0);

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [pulseAnim]);

  // 画面フォーカス中かつフォアグラウンド時のみ段階的バックオフでポーリング（バックグラウンド浪費・DB CPU 負荷防止）
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseReady || isPartnerCompleted) return undefined;

      let cancelled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let currentAppState: AppStateStatus =
        (AppState.currentState as AppStateStatus | null | undefined) ?? 'active';

      const clearTimer = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      };

      const scheduleNext = () => {
        clearTimer();
        if (cancelled) return;
        if (Platform.OS !== 'web' && currentAppState !== 'active') return;
        const elapsed = Date.now() - pollStartedAtRef.current;
        const delay = computeNextPollDelay(elapsed, consecutiveErrorsRef.current);
        timer = setTimeout(() => {
          void runPoll();
        }, delay);
      };

      const runPoll = async () => {
        if (cancelled) return;
        if (Platform.OS !== 'web' && currentAppState !== 'active') return;
        const ok = await refreshDayStatus();
        if (cancelled) return;
        consecutiveErrorsRef.current = ok ? 0 : consecutiveErrorsRef.current + 1;
        scheduleNext();
      };

      pollStartedAtRef.current = Date.now();
      consecutiveErrorsRef.current = 0;
      void runPoll();

      const appStateSub =
        Platform.OS === 'web'
          ? null
          : AppState.addEventListener('change', (nextState) => {
              const prevState = currentAppState;
              currentAppState = nextState;
              if (nextState !== 'active') {
                clearTimer();
              } else if (prevState !== 'active') {
                pollStartedAtRef.current = Date.now();
                consecutiveErrorsRef.current = 0;
                void runPoll();
              }
            });

      return () => {
        cancelled = true;
        clearTimer();
        appStateSub?.remove();
      };
    }, [isSupabaseReady, isPartnerCompleted, refreshDayStatus])
  );

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    pollStartedAtRef.current = Date.now();
    consecutiveErrorsRef.current = 0;
    try {
      await refreshDayStatus();
    } finally {
      setIsRefreshing(false);
    }
  };

  const partnerProgressText = isPartnerCompleted
    ? t('waiting.progressDone')
    : dayStatus.partnerAnsweredCount > 0
      ? t('waiting.progressAnswering', {
          answered: dayStatus.partnerAnsweredCount,
          total: dayStatus.totalQuestions,
        })
      : t('waiting.progressPending');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingBottom: 40 + insets.bottom,
          paddingLeft: 24 + insets.left,
          paddingRight: 24 + insets.right,
        },
      ]}
    >
      <View style={styles.lockIconContainer}>
        <Animated.View
          style={[
            styles.lockCircle,
            shadows.cardFloating,
            isPartnerCompleted ? styles.unlockedCircle : styles.lockedCircle,
            { transform: [{ scale: pulseAnim }] },
          ]}
        >
          <Ionicons
            name={isPartnerCompleted ? 'lock-open' : 'lock-closed'}
            size={48}
            color="#FFFFFF"
          />
        </Animated.View>
      </View>

      <View style={styles.textSection}>
        <Text style={styles.statusTitle}>
          {isPartnerCompleted
            ? t('waiting.titleBothDone')
            : t('waiting.titleWaiting', { partnerName })}
        </Text>
        <Text style={styles.statusDesc}>
          {isPartnerCompleted ? t('waiting.descBothDone') : t('waiting.descWaiting')}
        </Text>
      </View>

      <View style={[styles.statusCard, shadows.card]}>
        <Text style={styles.cardHeaderTitle}>{t('waiting.statusCardTitle')}</Text>

        <View style={styles.userStatusRow}>
          <View style={styles.userCol}>
            <View style={styles.badgeDone}>
              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
            </View>
            <Text style={styles.userName} numberOfLines={2}>
              {t('common.youSuffix', { name: myName })}
            </Text>
            <Text style={styles.userStatusDone}>{t('waiting.myStatusDone')}</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.userCol}>
            <View
              style={[
                isPartnerCompleted ? styles.badgeDone : styles.badgePending,
              ]}
            >
              <Ionicons
                name={isPartnerCompleted ? 'checkmark' : 'time-outline'}
                size={16}
                color="#FFFFFF"
              />
            </View>
            <Text style={styles.userName} numberOfLines={2}>
              {partnerName}
            </Text>
            <Text
              style={
                isPartnerCompleted ? styles.userStatusDone : styles.userStatusPending
              }
            >
              {partnerProgressText}
            </Text>
          </View>
        </View>
      </View>

      {isPartnerCompleted ? (
        <TouchableOpacity
          style={[styles.resultButton, shadows.cardSmall]}
          activeOpacity={0.8}
          onPress={() => router.replace('/result')}
        >
          <Text style={styles.resultButtonText}>{t('waiting.goToResult')}</Text>
          <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={styles.refreshButton}
          activeOpacity={0.7}
          onPress={handleManualRefresh}
          disabled={isRefreshing}
        >
          {isRefreshing ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="refresh-outline" size={17} color={colors.primary} />
          )}
          <Text style={styles.refreshButtonText}>{t('waiting.refreshBtn')}</Text>
        </TouchableOpacity>
      )}

      {(() => {
        const premiumHintDesc =
          pairStats.myPastUnansweredDays > 0 && isPairPremium
            ? t('waiting.premiumHint.descPremiumHasPast')
            : pairStats.pastPartnerAnsweredUnansweredDays > 0 && !isPairPremium
              ? t('waiting.premiumHint.descFreePartnerAnswered', {
                  count: pairStats.pastPartnerAnsweredUnansweredDays,
                  partnerName,
                })
              : null;

        return (
          <TouchableOpacity
            style={styles.premiumHintCard}
            activeOpacity={0.85}
            onPress={() =>
              isPairPremium && pairStats.myPastUnansweredDays > 0
                ? router.push({ pathname: '/history', params: { openCalendar: '1' } })
                : router.push({ pathname: '/ai-report', params: { focus: 'plans' } })
            }
          >
            <View style={[styles.premiumHintHeader, !premiumHintDesc && { marginBottom: 0 }]}>
              <Ionicons
                name={isPairPremium && pairStats.myPastUnansweredDays > 0 ? 'calendar-outline' : 'diamond-outline'}
                size={14}
                color={colors.warningText}
              />
              <Text style={styles.premiumHintTitle}>
                {pairStats.myPastUnansweredDays > 0
                  ? isPairPremium
                    ? t('waiting.premiumHint.titlePremiumHasPast', {
                        count: pairStats.myPastUnansweredDays,
                      })
                    : t('waiting.premiumHint.titleFreeHasPast', {
                        count: pairStats.myPastUnansweredDays,
                      })
                  : t('waiting.premiumHint.titleDefault')}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.warningText} />
            </View>
            {premiumHintDesc ? <Text style={styles.premiumHintText}>{premiumHintDesc}</Text> : null}
          </TouchableOpacity>
        );
      })()}

      <TouchableOpacity
        style={styles.backHomeBtn}
        onPress={() => router.replace('/')}
      >
        <Text style={styles.backHomeText}>{t('waiting.backHome')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    padding: 24,
    alignItems: 'center',
    paddingBottom: 40,
  },
  lockIconContainer: {
    marginTop: 18,
    marginBottom: 20,
  },
  lockCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedCircle: {
    backgroundColor: colors.primary,
  },
  unlockedCircle: {
    backgroundColor: isDark ? '#4E8A61' : '#4A7C59',
  },
  textSection: {
    alignItems: 'center',
    marginBottom: 22,
    width: '100%',
  },
  statusTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 28,
    marginBottom: 8,
  },
  statusDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 21,
    paddingHorizontal: 10,
  },
  statusCard: {
    width: '100%',
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 14,
    textAlign: 'center',
    lineHeight: 19,
  },
  userStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  userCol: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 6,
  },
  divider: {
    width: 1,
    height: 48,
    backgroundColor: colors.border,
  },
  badgeDone: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: isDark ? '#4E8A61' : '#4A7C59',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  badgePending: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: isDark ? '#5C524C' : '#B5AAA3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  userName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 4,
  },
  userStatusDone: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.successText,
    textAlign: 'center',
    lineHeight: 18,
  },
  userStatusPending: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  resultButton: {
    width: '100%',
    backgroundColor: isDark ? '#4E8A61' : '#4A7C59',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: 18,
    gap: 8,
    marginBottom: 20,
  },
  resultButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 21,
  },
  refreshButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.primary,
    gap: 8,
    marginBottom: 16,
  },
  refreshButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 20,
  },
  premiumHintCard: {
    width: '100%',
    backgroundColor: colors.warningBg,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    marginBottom: 14,
  },
  premiumHintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
  },
  premiumHintTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: colors.warningText,
    lineHeight: 18,
  },
  premiumHintText: {
    fontSize: 11.5,
    color: colors.warningSubtext,
    lineHeight: 19,
  },
  backHomeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  backHomeText: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '600',
    lineHeight: 19,
  },
});
