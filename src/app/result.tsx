import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Share,
  Platform,
} from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useAuthPair, useDailyQuiz, useHistory } from '../context/AppContext';
import { useAppLock } from '../context/AppLockContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { AnswerCalendarModal } from '../components/AnswerCalendarModal';
import { PressableScale } from '../components/PressableScale';
import { MatchRateCard } from '../components/result/MatchRateCard';
import { QuestionBreakdownCard } from '../components/result/QuestionBreakdownCard';
import { ResultShareModal } from '../components/result/ResultShareModal';
import { ThemeColors } from '../constants/theme';
import { evaluateMatch } from '../constants/questions';
import { getCurrentLocale } from '../i18n';
import { formatIsoShortDate } from '../i18n/format';
import { APP_DISPLAY_NAME, APP_SHORT_NAME, getAppStoreShareUrl } from '../lib/links';
import { showAlert } from '../lib/alert';
import { runWithAppLockBypass } from '../lib/appLock';
import { triggerSuccessHaptic } from '../lib/haptics';
import { maybeRequestMilestoneStoreReview } from '../lib/storeReview';
import { DayQuizData } from '../types';

export default function ResultScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { isOverlayVisible: isAppLockOverlayVisible } = useAppLock();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const rawDate = Array.isArray(dateParam) ? dateParam[0] : dateParam;

  const {
    isSupabaseReady,
    hasPair,
    todayDate,
    pairStartDate,
    isPairPremium,
    partnerName,
    myName,
  } = useAuthPair();
  const { isPartnerCompleted, isMyCompleted, matchSummary, loadDayQuizData } = useDailyQuiz();
  const { historyDays, calendarDays, pairStats, fetchHistory } = useHistory();

  const isPastResult = Boolean(
    rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate !== todayDate
  );
  const targetDate = isPastResult ? rawDate! : todayDate;
  const shortTargetDate = formatIsoShortDate(targetDate, locale);

  const [pastData, setPastData] = useState<DayQuizData | null>(null);
  const [loadingPast, setLoadingPast] = useState(isPastResult);
  const [isShareModalVisible, setIsShareModalVisible] = useState(false);
  const [isCalendarVisible, setIsCalendarVisible] = useState(false);

  const handleOpenCalendar = useCallback(() => {
    if (isSupabaseReady && hasPair) {
      void fetchHistory();
    }
    setIsCalendarVisible(true);
  }, [isSupabaseReady, hasPair, fetchHistory]);

  const handleAnswerDate = useCallback((dateStr: string, isToday: boolean) => {
    setIsCalendarVisible(false);
    if (isToday) {
      router.push('/quiz');
    } else {
      router.push({ pathname: '/quiz', params: { date: dateStr } });
    }
  }, []);

  const handleOpenResultFromCalendar = useCallback(
    (dateStr: string, isToday: boolean) => {
      setIsCalendarVisible(false);
      if (dateStr === targetDate) return;
      if (isToday) {
        router.replace('/result');
      } else {
        router.push({ pathname: '/result', params: { date: dateStr } });
      }
    },
    [targetDate]
  );

  const handleOpenWaitingFromCalendar = useCallback(() => {
    setIsCalendarVisible(false);
    router.push('/waiting');
  }, []);

  const handleOpenPremiumFromCalendar = useCallback(() => {
    setIsCalendarVisible(false);
    router.push({ pathname: '/ai-report', params: { focus: 'plans' } });
  }, []);

  useEffect(() => {
    if (isPastResult) return;
    if (!isMyCompleted || !isPartnerCompleted) {
      router.replace('/waiting');
    }
  }, [isPastResult, isMyCompleted, isPartnerCompleted]);

  useEffect(() => {
    if (!isPastResult) return;

    let active = true;
    void (async () => {
      try {
        const loaded = await loadDayQuizData(targetDate);
        if (active) {
          setPastData(loaded);
        }
      } finally {
        if (active) {
          setLoadingPast(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isPastResult, targetDate, loadDayQuizData]);

  const effectiveSummary = useMemo(() => {
    if (!isPastResult) return matchSummary;
    if (!pastData) {
      return { total: 0, matchedCount: 0, percentage: 0, details: [] };
    }

    const details = pastData.questions.map((q) => {
      const my = pastData.myAnswers[q.id];
      const partner = pastData.partnerAnswers[q.id];
      const isMatched = evaluateMatch(q, my, partner);
      return {
        question: q,
        myAnswer: my,
        partnerAnswer: partner,
        isMatched,
      };
    });

    const bothAnswered = details.filter((d) => d.myAnswer && d.partnerAnswer);
    const matchedCount = bothAnswered.filter((d) => d.isMatched).length;
    const total = bothAnswered.length;
    const percentage = total > 0 ? Math.round((matchedCount / total) * 100) : 0;

    return {
      total,
      matchedCount,
      percentage,
      details,
    };
  }, [isPastResult, matchSummary, pastData]);

  const overallComment = useMemo(() => {
    if (effectiveSummary.total <= 0) return t('result.comments.noBoth');
    if (effectiveSummary.percentage === 100) return t('result.comments.perfect');
    if (effectiveSummary.percentage >= 67) return t('result.comments.high');
    if (effectiveSummary.percentage >= 34) return t('result.comments.mid');
    return t('result.comments.low');
  }, [effectiveSummary.total, effectiveSummary.percentage, t]);

  const isPerfectMatch =
    effectiveSummary.total > 0 && effectiveSummary.matchedCount === effectiveSummary.total;
  const perfectHapticFiredRef = useRef(false);

  // 当日結果で 100% 一致した瞬間のみ成功ハプティクスを 1 回鳴らす
  useEffect(() => {
    if (isPastResult || !isPerfectMatch || perfectHapticFiredRef.current) return;
    perfectHapticFiredRef.current = true;
    triggerSuccessHaptic();
  }, [isPastResult, isPerfectMatch]);

  // 連続 5 日・30 日・100 日達成時に、当日結果を見た直後へ控えめにインアプリレビューを案内
  useEffect(() => {
    if (
      isPastResult ||
      !isMyCompleted ||
      !isPartnerCompleted ||
      effectiveSummary.total <= 0 ||
      !pairStats.isTodayIncludedInStreak ||
      pairStats.currentStreak < 5 ||
      isShareModalVisible ||
      isCalendarVisible ||
      isAppLockOverlayVisible
    ) {
      return;
    }

    const timer = setTimeout(() => {
      void maybeRequestMilestoneStoreReview(pairStats.currentStreak);
    }, 1400);

    return () => clearTimeout(timer);
  }, [
    isPastResult,
    isMyCompleted,
    isPartnerCompleted,
    effectiveSummary.total,
    pairStats.isTodayIncludedInStreak,
    pairStats.currentStreak,
    isShareModalVisible,
    isCalendarVisible,
    isAppLockOverlayVisible,
  ]);

  const handleShareText = useCallback(async () => {
    const streakLine =
      !isPastResult && pairStats.currentStreak > 0
        ? `\n${t('result.share.textStreak', { count: pairStats.currentStreak })}`
        : '';
    const storeUrl = getAppStoreShareUrl();
    const message =
      `${t('result.share.textHeader', { brand: APP_DISPLAY_NAME, date: shortTargetDate })}\n` +
      `${t('result.share.textRate', {
        me: myName,
        partner: partnerName,
        percentage: effectiveSummary.percentage,
        matched: effectiveSummary.matchedCount,
        total: effectiveSummary.total,
      })}` +
      `${streakLine}\n` +
      `${overallComment}\n` +
      `${t('result.share.textHashtags', { brand: APP_SHORT_NAME })}\n` +
      `${storeUrl}`;

    try {
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(message);
        showAlert(t('result.share.copiedTitle'), t('result.share.copiedBody'));
        return;
      }
      await runWithAppLockBypass(() => Share.share({ message }), { maxDurationMs: 120_000 });
    } catch {
      showAlert(t('result.share.errorTitle'), t('result.share.errorBody'));
    }
  }, [
    isPastResult,
    pairStats.currentStreak,
    shortTargetDate,
    myName,
    partnerName,
    effectiveSummary.percentage,
    effectiveSummary.matchedCount,
    effectiveSummary.total,
    overallComment,
    t,
  ]);

  const screenTitle = isPastResult
    ? t('nav.resultPast', { date: shortTargetDate })
    : t('nav.result');

  if (isPastResult && loadingPast) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: screenTitle }} />
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loadingText}>{t('result.loading')}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.contentContainer,
        {
          paddingBottom: 40 + insets.bottom,
          paddingLeft: 18 + insets.left,
          paddingRight: 18 + insets.right,
        },
      ]}
    >
      <Stack.Screen options={{ title: screenTitle }} />

      <MatchRateCard
        isPastResult={isPastResult}
        shortTargetDate={shortTargetDate}
        percentage={effectiveSummary.percentage}
        matchedCount={effectiveSummary.matchedCount}
        total={effectiveSummary.total}
        detailsCount={effectiveSummary.details.length}
        overallComment={overallComment}
        onOpenShareModal={() => setIsShareModalVisible(true)}
        onQuickShareText={() => void handleShareText()}
      />

      {isPerfectMatch && (
        <View style={styles.perfectTalkBanner}>
          <Ionicons name="sparkles" size={16} color={colors.successText} />
          <Text style={styles.perfectTalkText}>{t('result.perfectBanner')}</Text>
        </View>
      )}

      <View style={styles.sectionHeader}>
        <Ionicons name="chatbubbles" size={18} color={colors.primary} />
        <Text style={styles.sectionTitle}>{t('result.breakdownTitle')}</Text>
      </View>

      <View style={styles.questionsList}>
        {effectiveSummary.details.map((item, index) => (
          <QuestionBreakdownCard
            key={item.question.id}
            item={item}
            index={index}
            myName={myName}
            partnerName={partnerName}
            animateEntrance={!isPastResult}
          />
        ))}
      </View>

      {!isPastResult && pairStats.myPastUnansweredDays > 0 && (
        <View style={[styles.catchUpBanner, shadows.cardSmall]}>
          <View style={styles.catchUpHeader}>
            <Ionicons
              name={isPairPremium ? 'calendar' : 'diamond'}
              size={15}
              color={colors.warningText}
            />
            <Text style={styles.catchUpTitle}>
              {t('result.catchUp.title', { count: pairStats.myPastUnansweredDays })}
            </Text>
          </View>
          <Text style={styles.catchUpText}>
            {isPairPremium
              ? t('result.catchUp.descPremium')
              : pairStats.pastPartnerAnsweredUnansweredDays > 0
                ? t('result.catchUp.descFreePartnerAnswered', {
                    count: pairStats.pastPartnerAnsweredUnansweredDays,
                    partnerName,
                  })
                : t('result.catchUp.descFree')}
          </Text>
          {isPairPremium ? (
            <PressableScale style={styles.catchUpPrimaryBtn} onPress={handleOpenCalendar}>
              <Ionicons name="calendar-outline" size={15} color="#FFFFFF" />
              <Text style={styles.catchUpBtnText}>{t('result.catchUp.ctaPremium')}</Text>
            </PressableScale>
          ) : (
            <View style={styles.catchUpActionsRow}>
              <TouchableOpacity
                style={styles.catchUpOutlineBtn}
                activeOpacity={0.8}
                onPress={handleOpenCalendar}
              >
                <Text style={styles.catchUpOutlineBtnText} numberOfLines={2}>
                  {t('result.catchUp.ctaCalendar')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.catchUpPremiumBtn}
                activeOpacity={0.85}
                onPress={() =>
                  router.push({ pathname: '/ai-report', params: { focus: 'plans' } })
                }
              >
                <Ionicons name="diamond" size={14} color="#FFFFFF" />
                <Text style={styles.catchUpBtnText} numberOfLines={2}>
                  {t('result.catchUp.ctaUpgrade')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {isPastResult && (
        <PressableScale
          style={styles.historyBackButton}
          onPress={() => router.replace('/history')}
        >
          <Ionicons name="calendar-outline" size={17} color="#FFFFFF" />
          <Text style={styles.historyBackButtonText}>{t('result.backToHistory')}</Text>
        </PressableScale>
      )}

      <View style={styles.subtleLinksRow}>
        <TouchableOpacity
          style={styles.subtleLinkBtn}
          activeOpacity={0.75}
          onPress={() => router.push('/ai-report')}
        >
          <Ionicons name="sparkles-outline" size={15} color={colors.primaryDark} />
          <Text style={styles.subtleLinkBtnText} numberOfLines={2}>
            {t('result.linkAiReport')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.subtleLinkBtn}
          activeOpacity={0.75}
          onPress={handleOpenCalendar}
        >
          <Ionicons name="calendar-outline" size={15} color={colors.primaryDark} />
          <Text style={styles.subtleLinkBtnText} numberOfLines={2}>
            {t('result.linkCalendar')}
          </Text>
        </TouchableOpacity>
      </View>

      <PressableScale style={styles.homeButton} onPress={() => router.replace('/')}>
        <Ionicons name="home-outline" size={17} color={colors.text} />
        <Text style={styles.homeButtonText}>{t('result.backHome')}</Text>
      </PressableScale>

      {!isPastResult && (
        <View style={styles.nextQuestionsNoticeRow}>
          <Ionicons name="time-outline" size={13} color={colors.textMuted} />
          <Text style={styles.nextQuestionsNoticeText}>{t('common.nextQuestionsNotice')}</Text>
        </View>
      )}

      <ResultShareModal
        visible={isShareModalVisible}
        isPastResult={isPastResult}
        shortTargetDate={shortTargetDate}
        myName={myName}
        partnerName={partnerName}
        percentage={effectiveSummary.percentage}
        matchedCount={effectiveSummary.matchedCount}
        total={effectiveSummary.total}
        currentStreak={pairStats.currentStreak}
        overallComment={overallComment}
        onClose={() => setIsShareModalVisible(false)}
        onShareText={handleShareText}
      />

      <AnswerCalendarModal
        visible={isCalendarVisible}
        onClose={() => setIsCalendarVisible(false)}
        hasPair={hasPair}
        todayDate={todayDate}
        pairStartDate={pairStartDate}
        isPairPremium={isPairPremium}
        partnerName={partnerName}
        calendarDays={calendarDays}
        historyDays={historyDays}
        myUnansweredDays={pairStats.myUnansweredDays}
        myPastUnansweredDays={pairStats.myPastUnansweredDays}
        pastPartnerAnsweredUnansweredDays={pairStats.pastPartnerAnsweredUnansweredDays}
        onAnswerDate={handleAnswerDate}
        onOpenResult={handleOpenResultFromCalendar}
        onOpenWaiting={handleOpenWaitingFromCalendar}
        onOpenPremium={handleOpenPremiumFromCalendar}
      />
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loadingContainer: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    loadingText: {
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 20,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    contentContainer: {
      padding: 18,
      paddingBottom: 40,
    },
    perfectTalkBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.successBg,
      borderWidth: 1,
      borderColor: colors.successBorder,
      borderRadius: 14,
      padding: 12,
      marginBottom: 16,
    },
    perfectTalkText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.successText,
      lineHeight: 19,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.text,
      lineHeight: 22,
    },
    questionsList: {
      gap: 14,
      marginBottom: 22,
    },
    historyBackButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 16,
      gap: 6,
      marginBottom: 10,
    },
    historyBackButtonText: {
      fontSize: 14,
      fontWeight: '800',
      color: '#FFFFFF',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 20,
    },
    subtleLinksRow: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 10,
    },
    subtleLinkBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      paddingVertical: 11,
      paddingHorizontal: 10,
    },
    subtleLinkBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textMuted,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 18,
    },
    homeButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: colors.border,
      gap: 6,
    },
    homeButtonText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      lineHeight: 20,
    },
    nextQuestionsNoticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      marginTop: 12,
    },
    nextQuestionsNoticeText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textMuted,
      lineHeight: 16,
    },
    catchUpBanner: {
      backgroundColor: colors.warningBg,
      borderRadius: 16,
      padding: 14,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: colors.warningBorder,
    },
    catchUpHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 5,
    },
    catchUpTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: '800',
      color: colors.warningText,
      lineHeight: 19,
    },
    catchUpText: {
      fontSize: 11.5,
      color: colors.warningSubtext,
      lineHeight: 19,
      marginBottom: 11,
    },
    catchUpActionsRow: {
      flexDirection: 'row',
      gap: 8,
    },
    catchUpOutlineBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 11,
      paddingVertical: 10,
      paddingHorizontal: 8,
    },
    catchUpOutlineBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: colors.warningText,
      textAlign: 'center',
      lineHeight: 16,
    },
    catchUpPremiumBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: colors.warningAccent,
      borderRadius: 11,
      paddingVertical: 10,
      paddingHorizontal: 8,
    },
    catchUpPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      borderRadius: 11,
      paddingVertical: 11,
      paddingHorizontal: 12,
    },
    catchUpBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: '#FFFFFF',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 16,
    },
  });
