import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { SwipeCard } from '../components/SwipeCard';
import { DayQuizData, SwipeDirection } from '../types';
import { COLORS, SHADOWS } from '../constants/theme';
import { evaluateMatch, getDefaultTodayQuestions } from '../constants/questions';
import { getCurrentLocale } from '../i18n';
import { formatIsoFullDate, formatIsoShortDate } from '../i18n/format';
import { showAlert } from '../lib/alert';

const DEMO_SAMPLE_PARTNER_ANSWERS: Record<string, SwipeDirection> = {
  q1: 'DOWN',
  q2: 'DOWN',
  q3: 'LEFT',
};

function getDirectionBadge(dir?: SwipeDirection) {
  if (!dir) return { color: '#B5AAA3', icon: 'help' as const };
  switch (dir) {
    case 'UP':
      return { color: COLORS.directions.UP.color, icon: 'arrow-up' as const };
    case 'DOWN':
      return { color: COLORS.directions.DOWN.color, icon: 'arrow-down' as const };
    case 'LEFT':
      return { color: COLORS.directions.LEFT.color, icon: 'arrow-back' as const };
    case 'RIGHT':
      return { color: COLORS.directions.RIGHT.color, icon: 'arrow-forward' as const };
  }
}

export default function QuizScreen() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const { date: dateParam, demo: demoParam } = useLocalSearchParams<{
    date?: string;
    demo?: string;
  }>();
  const rawDate = Array.isArray(dateParam) ? dateParam[0] : dateParam;
  const rawDemo = Array.isArray(demoParam) ? demoParam[0] : demoParam;

  const {
    isSupabaseReady,
    hasPair,
    todayDate,
    questions,
    myAnswers,
    myName,
    submitAnswer,
    isPartnerCompleted,
    partnerName,
    loadDayQuizData,
    submitPastAnswer,
    fetchHistory,
    createPair,
  } = useApp();

  const isDemoQuiz = rawDemo === '1';
  const isPastQuiz =
    !isDemoQuiz &&
    Boolean(rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate !== todayDate);
  const targetDate = isPastQuiz ? rawDate! : todayDate;
  const shortTargetDate = formatIsoShortDate(targetDate, locale);
  const fullTargetDate = formatIsoFullDate(targetDate, locale);

  const demoQuestions = useMemo(
    () => getDefaultTodayQuestions(locale),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [locale, i18n.language]
  );

  const [demoAnswers, setDemoAnswers] = useState<Record<string, SwipeDirection>>({});
  const [demoCompleted, setDemoCompleted] = useState(false);
  const [creatingPairFromDemo, setCreatingPairFromDemo] = useState(false);

  const [pastData, setPastData] = useState<DayQuizData | null>(null);
  const [pastMyAnswers, setPastMyAnswers] = useState<Record<string, SwipeDirection>>({});
  const [loadingPast, setLoadingPast] = useState(isPastQuiz);
  const [pastLoadError, setPastLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const submittingRef = useRef(false);
  const prevTodayDateRef = useRef(todayDate);

  const initialIndex = isDemoQuiz
    ? 0
    : Math.max(
        0,
        questions.findIndex((q) => !myAnswers[q.id])
      );
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  // 日付またぎによる当日お題更新時は未回答の先頭問題へリセット
  useEffect(() => {
    if (isDemoQuiz || isPastQuiz) return;
    if (prevTodayDateRef.current !== todayDate) {
      prevTodayDateRef.current = todayDate;
      const firstUnanswered = questions.findIndex((q) => !myAnswers[q.id]);
      setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
    }
  }, [isDemoQuiz, isPastQuiz, todayDate, questions, myAnswers]);

  useEffect(() => {
    if (!isPastQuiz) return;

    let active = true;
    void (async () => {
      try {
        const loaded = await loadDayQuizData(targetDate);
        if (!active) return;

        if (!loaded || loaded.questions.length === 0) {
          setPastLoadError(t('quiz.pastNotFound'));
          return;
        }

        if (loaded.isMyCompleted) {
          if (loaded.partnerAnsweredCount > 0) {
            router.replace({ pathname: '/result', params: { date: targetDate } });
          } else {
            router.replace('/history');
          }
          return;
        }

        setPastData(loaded);
        setPastMyAnswers(loaded.myAnswers);
        const firstUnanswered = loaded.questions.findIndex((q) => !loaded.myAnswers[q.id]);
        setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
      } catch (err) {
        if (active) {
          const typedErr = err as Error & { code?: string };
          const msg =
            typedErr instanceof Error && typedErr.message
              ? typedErr.message
              : t('quiz.pastLoadFailed');
          setPastLoadError(msg);
          if (typedErr?.code === 'PREMIUM_REQUIRED') {
            showAlert(t('quiz.premiumOnlyTitle'), msg);
            router.replace({ pathname: '/ai-report', params: { focus: 'plans' } });
          }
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
  }, [isPastQuiz, targetDate, loadDayQuizData, t]);

  useEffect(() => {
    if (isDemoQuiz || isPastQuiz) return;
    if (questions.length > 0 && questions.every((q) => !!myAnswers[q.id])) {
      router.replace(isPartnerCompleted ? '/result' : '/waiting');
    }
  }, [isDemoQuiz, isPastQuiz, questions, myAnswers, isPartnerCompleted]);

  const activeQuestions = isDemoQuiz
    ? demoQuestions
    : isPastQuiz
      ? (pastData?.questions ?? [])
      : questions;
  const activeMyAnswers = isDemoQuiz ? demoAnswers : isPastQuiz ? pastMyAnswers : myAnswers;
  const currentQuestion = activeQuestions[currentIndex];
  const total = activeQuestions.length;

  const demoSummary = useMemo(() => {
    const details = demoQuestions.map((q) => {
      const myAnswer = demoAnswers[q.id];
      const partnerAnswer = DEMO_SAMPLE_PARTNER_ANSWERS[q.id] ?? 'LEFT';
      const isMatched = evaluateMatch(q, myAnswer, partnerAnswer);
      return {
        question: q,
        myAnswer,
        partnerAnswer,
        isMatched,
      };
    });
    const matchedCount = details.filter((d) => d.isMatched).length;
    const totalCount = details.length;
    const percentage = totalCount > 0 ? Math.round((matchedCount / totalCount) * 100) : 0;
    return {
      total: totalCount,
      matchedCount,
      percentage,
      details,
    };
  }, [demoQuestions, demoAnswers]);

  const handleRestartDemo = () => {
    setDemoAnswers({});
    setDemoCompleted(false);
    setCurrentIndex(0);
    setRetryNonce((n) => n + 1);
  };

  const handleCreatePairFromDemo = async () => {
    if (!isSupabaseReady || hasPair) {
      router.replace('/');
      return;
    }
    setCreatingPairFromDemo(true);
    try {
      const res = await createPair();
      if (!res.ok) {
        showAlert(t('home.alerts.createErrorTitle'), res.error ?? t('home.alerts.createErrorBody'));
        return;
      }
      router.replace('/');
    } finally {
      setCreatingPairFromDemo(false);
    }
  };

  const handleSwipeAnswer = async (direction: SwipeDirection) => {
    if (!currentQuestion || submittingRef.current) return;
    submittingRef.current = true;

    try {
      if (isDemoQuiz) {
        const nextAnswers: Record<string, SwipeDirection> = {
          ...demoAnswers,
          [currentQuestion.id]: direction,
        };
        setDemoAnswers(nextAnswers);
        if (currentIndex + 1 < total) {
          setCurrentIndex((prev) => prev + 1);
        } else {
          setDemoCompleted(true);
        }
        return;
      }

      if (!isPastQuiz) {
        const res = await submitAnswer(currentQuestion.id, direction);
        if (!res.ok) {
          setRetryNonce((n) => n + 1);
          showAlert(
            t('quiz.networkErrorTitle'),
            res.error ?? t('errors.answerSaveFailed')
          );
          return;
        }

        if (currentIndex + 1 < total) {
          setCurrentIndex((prev) => prev + 1);
        } else {
          router.replace(isPartnerCompleted ? '/result' : '/waiting');
        }
        return;
      }

      const nextAnswers: Record<string, SwipeDirection> = {
        ...activeMyAnswers,
        [currentQuestion.id]: direction,
      };
      const nextUnansweredIndex = activeQuestions.findIndex((q) => !nextAnswers[q.id]);
      const isFinalQuestion = nextUnansweredIndex === -1;

      const res = await submitPastAnswer(targetDate, currentQuestion.id, direction, isFinalQuestion);
      if (!res.ok) {
        setRetryNonce((n) => n + 1);
        showAlert(t('quiz.cannotAnswerTitle'), res.error ?? t('quiz.pastSaveFailed'));
        if (res.errorCode === 'PREMIUM_REQUIRED') {
          router.replace({ pathname: '/ai-report', params: { focus: 'plans' } });
        }
        return;
      }

      setPastMyAnswers(nextAnswers);

      if (!isFinalQuestion) {
        setCurrentIndex(nextUnansweredIndex);
      } else {
        await fetchHistory();
        const latestDay = await loadDayQuizData(targetDate);
        const partnerHasAnswers =
          (latestDay?.partnerAnsweredCount ?? pastData?.partnerAnsweredCount ?? 0) > 0;

        if (partnerHasAnswers) {
          router.replace({ pathname: '/result', params: { date: targetDate } });
        } else {
          showAlert(
            t('quiz.pastCompletedTitle'),
            t('quiz.pastCompletedBody', { date: shortTargetDate, partnerName })
          );
          router.replace('/history');
        }
      }
    } finally {
      submittingRef.current = false;
    }
  };

  const screenTitle = isDemoQuiz
    ? t('nav.quizDemo')
    : isPastQuiz
      ? t('nav.quizPast', { date: shortTargetDate })
      : t('nav.quiz');

  if (isDemoQuiz && demoCompleted) {
    const demoComment =
      demoSummary.percentage === 100
        ? t('result.comments.perfect')
        : demoSummary.percentage >= 67
          ? t('result.comments.high')
          : demoSummary.percentage >= 34
            ? t('result.comments.mid')
            : t('result.comments.low');

    return (
      <ScrollView
        style={styles.demoResultScroll}
        contentContainerStyle={[
          styles.demoResultContent,
          {
            paddingBottom: 36 + insets.bottom,
            paddingLeft: 18 + insets.left,
            paddingRight: 18 + insets.right,
          },
        ]}
      >
        <Stack.Screen options={{ title: screenTitle }} />

        <View style={[styles.demoRateCard, SHADOWS.card]}>
          <View style={styles.demoPreviewPill}>
            <Ionicons name="sparkles" size={12} color={COLORS.primaryDark} />
            <Text style={styles.demoPreviewPillText}>{t('quiz.demoResult.badge')}</Text>
          </View>

          <Text style={styles.demoRateSubtitle}>{t('quiz.demoResult.subtitle')}</Text>

          <View style={styles.demoPercentageCircle}>
            <Text style={styles.demoPercentageText}>{demoSummary.percentage}%</Text>
            <Text
              style={styles.demoMatchedFractionText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {t('result.matchedFraction', {
                matched: demoSummary.matchedCount,
                total: demoSummary.total,
              })}
            </Text>
          </View>

          <Text style={styles.demoCommentText}>{demoComment}</Text>
          <Text style={styles.demoExplainText}>{t('quiz.demoResult.desc')}</Text>
        </View>

        <View style={styles.demoSectionHeader}>
          <Ionicons name="chatbubbles" size={17} color={COLORS.primary} />
          <Text style={styles.demoSectionTitle}>{t('quiz.demoResult.breakdownTitle')}</Text>
        </View>

        <View style={styles.demoDetailsList}>
          {demoSummary.details.map((item, idx) => {
            const myBadge = getDirectionBadge(item.myAnswer);
            const partnerBadge = getDirectionBadge(item.partnerAnswer);
            return (
              <View key={item.question.id} style={[styles.demoDetailCard, SHADOWS.cardSmall]}>
                <View style={styles.demoDetailHeader}>
                  <View style={styles.demoQNumBox}>
                    <Text style={styles.demoQNumText}>Q{idx + 1}</Text>
                  </View>
                  <Text style={styles.demoQTitle}>{item.question.title}</Text>
                  <View
                    style={[
                      styles.demoMatchBadge,
                      item.isMatched ? styles.demoMatchBadgeMatched : styles.demoMatchBadgeDiff,
                    ]}
                  >
                    <Text
                      style={[
                        styles.demoMatchBadgeText,
                        item.isMatched ? styles.demoMatchTextMatched : styles.demoMatchTextDiff,
                      ]}
                      numberOfLines={1}
                    >
                      {item.isMatched ? t('result.badgeMatched') : t('result.badgeDiff')}
                    </Text>
                  </View>
                </View>

                <View style={styles.demoAnswersBox}>
                  <View style={styles.demoAnswerRow}>
                    <View style={styles.demoUserTag}>
                      <Text style={styles.demoUserTagText} numberOfLines={1}>
                        {myName}
                      </Text>
                    </View>
                    <View style={styles.demoAnswerContent}>
                      <View style={[styles.demoDirIconBox, { backgroundColor: myBadge.color }]}>
                        <Ionicons name={myBadge.icon} size={12} color="#FFFFFF" />
                      </View>
                      <Text style={styles.demoAnswerText}>
                        {item.myAnswer ? item.question.choices[item.myAnswer] : '-'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.demoAnswerRow}>
                    <View style={[styles.demoUserTag, { backgroundColor: '#F0F5F9' }]}>
                      <Text
                        style={[styles.demoUserTagText, { color: '#4D779E' }]}
                        numberOfLines={1}
                      >
                        {t('quiz.demoResult.samplePartner')}
                      </Text>
                    </View>
                    <View style={styles.demoAnswerContent}>
                      <View style={[styles.demoDirIconBox, { backgroundColor: partnerBadge.color }]}>
                        <Ionicons name={partnerBadge.icon} size={12} color="#FFFFFF" />
                      </View>
                      <Text style={styles.demoAnswerText}>
                        {item.question.choices[item.partnerAnswer]}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        {isSupabaseReady && !hasPair && (
          <TouchableOpacity
            style={styles.demoPrimaryCta}
            activeOpacity={0.85}
            disabled={creatingPairFromDemo}
            onPress={() => void handleCreatePairFromDemo()}
          >
            {creatingPairFromDemo ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="people-outline" size={18} color="#FFFFFF" />
                <Text style={styles.demoPrimaryCtaText}>
                  {t('quiz.demoResult.createPairBtn')}
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
              </>
            )}
          </TouchableOpacity>
        )}

        <View style={styles.demoSecondaryRow}>
          <TouchableOpacity
            style={styles.demoSecondaryBtn}
            activeOpacity={0.8}
            disabled={creatingPairFromDemo}
            onPress={handleRestartDemo}
          >
            <Ionicons name="refresh-outline" size={16} color={COLORS.primaryDark} />
            <Text style={styles.demoSecondaryBtnText}>{t('quiz.demoResult.retryBtn')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.demoSecondaryBtn}
            activeOpacity={0.8}
            disabled={creatingPairFromDemo}
            onPress={() => router.replace('/')}
          >
            <Ionicons name="home-outline" size={16} color={COLORS.text} />
            <Text style={[styles.demoSecondaryBtnText, { color: COLORS.text }]}>
              {t('common.backHome')}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  if (isPastQuiz && loadingPast) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title: screenTitle }} />
        <View style={styles.centerBox}>
          <ActivityIndicator color={COLORS.primary} size="large" />
          <Text style={styles.centerText}>{t('quiz.loadingPast')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isPastQuiz && (pastLoadError || activeQuestions.length === 0)) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        <Stack.Screen options={{ title: screenTitle }} />
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={40} color={COLORS.textMuted} />
          <Text style={styles.centerText}>
            {pastLoadError ?? t('quiz.cannotShowQuestions')}
          </Text>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/history')}>
            <Text style={styles.backBtnText}>{t('quiz.backToHistory')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: screenTitle }} />
      <View style={styles.container}>
        <View style={styles.header}>
          {isDemoQuiz && (
            <View style={styles.demoBadge}>
              <Ionicons name="sparkles-outline" size={12} color={COLORS.primaryDark} />
              <Text style={styles.demoBadgeText} numberOfLines={2}>
                {t('quiz.demoBadge')}
              </Text>
            </View>
          )}

          {isPastQuiz && (
            <View style={styles.pastBadge}>
              <Ionicons name="diamond" size={12} color="#8C5A1B" />
              <Text style={styles.pastBadgeText} numberOfLines={2}>
                {t('quiz.pastBadge', { date: fullTargetDate })}
              </Text>
            </View>
          )}

          <View style={styles.progressBarBg}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${total > 0 ? ((currentIndex + 1) / total) * 100 : 0}%` },
              ]}
            />
          </View>
          <View style={styles.stepInfoRow}>
            <Text style={styles.stepText}>
              {t('quiz.stepProgress', { current: currentIndex + 1, total })}
            </Text>
          </View>
        </View>

        <View style={styles.cardArea}>
          {currentQuestion && (
            <SwipeCard
              key={`${isDemoQuiz ? 'demo' : targetDate}-${currentQuestion.id}-${retryNonce}`}
              question={currentQuestion}
              onSwipe={handleSwipeAnswer}
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerText: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 21,
  },
  backBtn: {
    marginTop: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 4,
  },
  demoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#F2CFC2',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginBottom: 10,
    alignSelf: 'center',
    maxWidth: '100%',
  },
  demoBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 16,
  },
  pastBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FBF1DF',
    borderWidth: 1,
    borderColor: '#EBD3AA',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginBottom: 10,
    alignSelf: 'center',
    maxWidth: '100%',
  },
  pastBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#8C5A1B',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 16,
  },
  progressBarBg: {
    height: 6,
    backgroundColor: COLORS.border,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 3,
  },
  stepInfoRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.4,
    lineHeight: 18,
  },
  cardArea: {
    flex: 1,
  },
  demoResultScroll: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  demoResultContent: {
    paddingTop: 18,
  },
  demoRateCard: {
    backgroundColor: COLORS.card,
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  demoPreviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#F2CFC2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 10,
  },
  demoPreviewPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    lineHeight: 16,
  },
  demoRateSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 12,
    textAlign: 'center',
    lineHeight: 19,
  },
  demoPercentageCircle: {
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: COLORS.surface,
    borderWidth: 5,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  demoPercentageText: {
    fontSize: 34,
    fontWeight: '900',
    color: COLORS.primary,
    letterSpacing: -1,
  },
  demoMatchedFractionText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginTop: -2,
    textAlign: 'center',
    lineHeight: 16,
  },
  demoCommentText: {
    marginTop: 14,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    textAlign: 'center',
    lineHeight: 20,
  },
  demoExplainText: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  demoSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  demoSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    lineHeight: 21,
  },
  demoDetailsList: {
    gap: 10,
    marginBottom: 18,
  },
  demoDetailCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  demoDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  demoQNumBox: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  demoQNumText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  demoQTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
    lineHeight: 19,
  },
  demoMatchBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    flexShrink: 0,
  },
  demoMatchBadgeMatched: {
    backgroundColor: '#F0F6F2',
  },
  demoMatchBadgeDiff: {
    backgroundColor: '#FDF1EC',
  },
  demoMatchBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    lineHeight: 15,
  },
  demoMatchTextMatched: {
    color: '#4A7C59',
  },
  demoMatchTextDiff: {
    color: COLORS.primaryDark,
  },
  demoAnswersBox: {
    gap: 7,
  },
  demoAnswerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  demoUserTag: {
    width: 96,
    backgroundColor: '#FDF0EC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: 'center',
  },
  demoUserTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    lineHeight: 16,
  },
  demoAnswerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  demoDirIconBox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  demoAnswerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
    lineHeight: 18,
  },
  demoPrimaryCta: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: 16,
    gap: 8,
    marginBottom: 10,
    ...SHADOWS.cardSmall,
  },
  demoPrimaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 20,
  },
  demoSecondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  demoSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  demoSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 19,
  },
});
