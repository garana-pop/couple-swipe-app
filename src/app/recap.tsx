import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ThemeColors } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import { formatIsoShortDate, formatYearMonth } from '../i18n/format';
import { APP_DISPLAY_NAME, getAppStoreShareUrl } from '../lib/links';
import { showAlert } from '../lib/alert';
import { runWithAppLockBypass } from '../lib/appLock';
import { supabase } from '../lib/supabase';
import {
  CaptureViewRef,
  captureViewAsPng,
  isNativeImageCaptureSupported,
  safeReleaseCapture,
} from '../lib/viewShot';
import {
  RecapChangedAnswer,
  RecapPeriodType,
  buildRecapSummary,
  getEarliestPeriodKey,
  getPeriodKeyFromDate,
  loadExtendedRecapHistory,
  shiftPeriodKey,
} from '../lib/recap';
import { HistoryDayItem } from '../types';

export default function RecapScreen() {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const locale = getCurrentLocale();
  const insets = useSafeAreaInsets();
  const {
    myName,
    partnerName,
    todayDate,
    pairStartDate,
    historyDays,
    fetchHistory,
    isSupabaseReady,
    hasPair,
  } = useApp();

  const [periodType, setPeriodType] = useState<RecapPeriodType>('monthly');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() =>
    getPeriodKeyFromDate(todayDate, 'monthly')
  );
  const [selectedYearKey, setSelectedYearKey] = useState<string>(() =>
    getPeriodKeyFromDate(todayDate, 'yearly')
  );
  const [extendedHistory, setExtendedHistory] = useState<HistoryDayItem[] | null>(null);
  const [isLoadingExtended, setIsLoadingExtended] = useState(false);
  const [sharingImage, setSharingImage] = useState(false);

  const shareCardRef = useRef<CaptureViewRef | null>(null);
  const lastCapturedUriRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      safeReleaseCapture(lastCapturedUriRef.current);
      lastCapturedUriRef.current = null;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isSupabaseReady && hasPair) {
        void fetchHistory();
      }
    }, [isSupabaseReady, hasPair, fetchHistory])
  );

  const needsExtendedHistory = isSupabaseReady && hasPair && historyDays.length >= 60;

  // 年間集計や半年〜1年前比較のため、履歴が60日以上の場合はページネーション補完
  useEffect(() => {
    if (!needsExtendedHistory) {
      return;
    }

    let cancelled = false;
    void (async () => {
      setIsLoadingExtended(true);
      try {
        const full = await loadExtendedRecapHistory(supabase, historyDays, locale);
        if (!cancelled) setExtendedHistory(full);
      } catch {
        if (!cancelled) setExtendedHistory(null);
      } finally {
        if (!cancelled) setIsLoadingExtended(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [needsExtendedHistory, historyDays, locale]);

  const effectiveHistory = needsExtendedHistory && extendedHistory ? extendedHistory : historyDays;
  const currentMaxPeriodKey = useMemo(
    () => getPeriodKeyFromDate(todayDate, periodType),
    [todayDate, periodType]
  );
  const earliestPeriodKey = useMemo(
    () => getEarliestPeriodKey(effectiveHistory, todayDate, pairStartDate, periodType),
    [effectiveHistory, todayDate, pairStartDate, periodType]
  );

  const rawSelectedKey = periodType === 'monthly' ? selectedMonthKey : selectedYearKey;
  const activePeriodKey =
    rawSelectedKey > currentMaxPeriodKey
      ? currentMaxPeriodKey
      : rawSelectedKey < earliestPeriodKey
        ? earliestPeriodKey
        : rawSelectedKey;

  const canGoPrev = activePeriodKey > earliestPeriodKey;
  const canGoNext = activePeriodKey < currentMaxPeriodKey;

  const handleStepPeriod = (delta: number) => {
    const next = shiftPeriodKey(activePeriodKey, periodType, delta);
    if (next < earliestPeriodKey || next > currentMaxPeriodKey) return;
    if (periodType === 'monthly') {
      setSelectedMonthKey(next);
    } else {
      setSelectedYearKey(next);
    }
  };

  const summary = useMemo(
    () => buildRecapSummary(effectiveHistory, periodType, activePeriodKey),
    [effectiveHistory, periodType, activePeriodKey]
  );

  const periodLabel = useMemo(() => {
    if (periodType === 'yearly') {
      return t('recap.yearLabel', { year: activePeriodKey });
    }
    const [yStr, mStr] = activePeriodKey.split('-');
    return formatYearMonth(Number(yStr), Number(mStr), locale);
  }, [periodType, activePeriodKey, locale, t]);

  const cardHeadlineComment = useMemo(() => {
    if (summary.matchRate === null) return '';
    if (summary.matchRate >= 85) return t('recap.comments.high');
    if (summary.matchRate >= 65) return t('recap.comments.good');
    if (summary.matchRate >= 45) return t('recap.comments.mixed');
    return t('recap.comments.discover');
  }, [summary.matchRate, t]);

  const formatChangedSummaryLine = useCallback(
    (item: RecapChangedAnswer): string => {
      if (item.becameMatched) {
        return t('recap.changed.becameMatchedBadge');
      }
      if (item.whoChanged === 'both') return t('recap.changed.bothChanged');
      if (item.whoChanged === 'me') return t('recap.changed.personChanged', { name: myName });
      return t('recap.changed.personChanged', { name: partnerName });
    },
    [myName, partnerName, t]
  );

  const handleShareText = async () => {
    const storeUrl = getAppStoreShareUrl();
    const lines: string[] = [
      t('recap.share.textHeader', {
        brand: APP_DISPLAY_NAME,
        period: periodLabel,
      }),
      t('recap.share.textMatchLine', {
        rate: summary.matchRate ?? 0,
        days: summary.answeredDaysCount,
        questions: summary.totalBothAnsweredQuestions,
      }),
    ];
    if (summary.topCategory) {
      lines.push(
        t('recap.share.textTopCategory', {
          category: summary.topCategory.category,
          rate: summary.topCategory.percentage,
        })
      );
    }
    if (summary.featuredChangedAnswer) {
      lines.push(
        t('recap.share.textChangedLine', {
          days: summary.featuredChangedAnswer.daysApart,
          title: summary.featuredChangedAnswer.title,
        })
      );
    }
    lines.push('', t('recap.share.textFooter', { url: storeUrl }));
    const message = lines.join('\n');

    try {
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(message);
        showAlert(t('recap.share.copiedTitle'), t('recap.share.copiedBody'));
        return;
      }
      await runWithAppLockBypass(
        () =>
          Share.share({
            message,
            title: t('recap.share.dialogTitle', { brand: APP_DISPLAY_NAME }),
          }),
        { maxDurationMs: 120_000 }
      );
    } catch {
      // キャンセル時は何もしない
    }
  };

  const handleShareImage = async () => {
    if (sharingImage) return;
    if (!isNativeImageCaptureSupported) {
      await handleShareText();
      return;
    }

    setSharingImage(true);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        await handleShareText();
        return;
      }

      const prevUri = lastCapturedUriRef.current;
      const uri = await captureViewAsPng(
        shareCardRef,
        `kotaeai-recap-${activePeriodKey}`
      );
      lastCapturedUriRef.current = uri;
      if (prevUri && prevUri !== uri) {
        safeReleaseCapture(prevUri);
      }

      await runWithAppLockBypass(
        () =>
          Sharing.shareAsync(uri, {
            mimeType: 'image/png',
            UTI: 'public.png',
            dialogTitle: t('recap.share.dialogTitle', { brand: APP_DISPLAY_NAME }),
          }),
        { maxDurationMs: 120_000 }
      );
    } catch {
      showAlert(t('recap.share.imageErrorTitle'), t('recap.share.imageErrorBody'));
    } finally {
      setSharingImage(false);
    }
  };

  const hasData = summary.answeredDaysCount > 0 && summary.matchRate !== null;

  return (
    <>
      <Stack.Screen
        options={{
          title: t('nav.recap'),
          headerBackTitle: t('common.back'),
        }}
      />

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
        {/* 期間モード切替（月間 / 年間） */}
        <View style={styles.segmentWrap}>
          <TouchableOpacity
            style={[
              styles.segmentBtn,
              periodType === 'monthly' && styles.segmentBtnActive,
              periodType === 'monthly' && shadows.cardSmall,
            ]}
            activeOpacity={0.8}
            onPress={() => setPeriodType('monthly')}
          >
            <Text
              style={[
                styles.segmentBtnText,
                periodType === 'monthly' && styles.segmentBtnTextActive,
              ]}
            >
              {t('recap.tabs.monthly')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.segmentBtn,
              periodType === 'yearly' && styles.segmentBtnActive,
              periodType === 'yearly' && shadows.cardSmall,
            ]}
            activeOpacity={0.8}
            onPress={() => setPeriodType('yearly')}
          >
            <Text
              style={[
                styles.segmentBtnText,
                periodType === 'yearly' && styles.segmentBtnTextActive,
              ]}
            >
              {t('recap.tabs.yearly')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 対象月 / 対象年ナビゲーター */}
        <View style={[styles.periodNav, shadows.cardSmall]}>
          <TouchableOpacity
            style={[styles.periodNavBtn, !canGoPrev && styles.periodNavBtnDisabled]}
            disabled={!canGoPrev}
            onPress={() => handleStepPeriod(-1)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="chevron-back"
              size={20}
              color={canGoPrev ? colors.text : colors.border}
            />
          </TouchableOpacity>

          <View style={styles.periodNavCenter}>
            <Text style={styles.periodNavTitle}>{periodLabel}</Text>
            {isLoadingExtended ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
          </View>

          <TouchableOpacity
            style={[styles.periodNavBtn, !canGoNext && styles.periodNavBtnDisabled]}
            disabled={!canGoNext}
            onPress={() => handleStepPeriod(1)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="chevron-forward"
              size={20}
              color={canGoNext ? colors.text : colors.border}
            />
          </TouchableOpacity>
        </View>

        {hasData ? (
          <>
            {/* Wrapped 風 1枚まとめ画像シェアカード */}
            <View
              ref={shareCardRef}
              collapsable={false}
              style={styles.shareCardCaptureFrame}
            >
              <View style={[styles.wrappedCard, shadows.darkCardFloating]}>
                <View style={styles.wrappedAccentBar} />
                <View style={styles.wrappedGlowTop} pointerEvents="none" />
                <View style={styles.wrappedGlowBottom} pointerEvents="none" />

                <View style={styles.wrappedBody}>
                  {/* ヘッダー行 */}
                  <View style={styles.wrappedTopRow}>
                    <View style={styles.brandPill}>
                      <Ionicons name="sparkles" size={12} color={colors.secondary} />
                      <Text style={styles.brandPillText}>{APP_DISPLAY_NAME}</Text>
                    </View>
                    <View style={styles.periodTagPill}>
                      <Text style={styles.periodTagText}>
                        {periodType === 'monthly'
                          ? t('recap.card.badgeMonthly')
                          : t('recap.card.badgeYearly')}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.wrappedPeriodTitle}>{periodLabel}</Text>
                  <Text style={styles.wrappedCoupleNames} numberOfLines={1}>
                    {myName} × {partnerName}
                  </Text>

                  {/* ヒーロー一致率 */}
                  <View style={styles.heroRateBox}>
                    <Text style={styles.heroRateCaption}>
                      {periodType === 'monthly'
                        ? t('recap.card.rateCaptionMonthly')
                        : t('recap.card.rateCaptionYearly')}
                    </Text>
                    <Text style={styles.heroRateValue}>{summary.matchRate}%</Text>
                    <Text style={styles.heroRateComment}>{cardHeadlineComment}</Text>
                  </View>

                  {/* 3指標チップ */}
                  <View style={styles.miniMetricsRow}>
                    <View style={styles.miniMetricItem}>
                      <Text style={styles.miniMetricValue}>
                        {t('common.daysCount', { count: summary.answeredDaysCount })}
                      </Text>
                      <Text style={styles.miniMetricLabel} numberOfLines={2}>
                        {t('recap.card.metricDays')}
                      </Text>
                    </View>
                    <View style={styles.miniMetricDivider} />
                    <View style={styles.miniMetricItem}>
                      <Text style={styles.miniMetricValue}>
                        {t('recap.card.questionsValue', {
                          count: summary.totalBothAnsweredQuestions,
                        })}
                      </Text>
                      <Text style={styles.miniMetricLabel} numberOfLines={2}>
                        {t('recap.card.metricQuestions')}
                      </Text>
                    </View>
                    <View style={styles.miniMetricDivider} />
                    <View style={styles.miniMetricItem}>
                      <Text style={styles.miniMetricValue}>
                        {t('common.daysCount', { count: summary.longestStreakDays })}
                      </Text>
                      <Text style={styles.miniMetricLabel} numberOfLines={2}>
                        {t('recap.card.metricBestStreak')}
                      </Text>
                    </View>
                  </View>

                  {/* ハイライト1: 一番盛り上がったカテゴリ */}
                  {summary.topCategory ? (
                    <View style={styles.highlightBox}>
                      <View style={styles.highlightHeader}>
                        <Ionicons name="flame" size={14} color={colors.secondary} />
                        <Text style={styles.highlightLabel}>
                          {t('recap.card.topCategoryLabel')}
                        </Text>
                      </View>
                      <View style={styles.highlightRow}>
                        <Text style={styles.highlightTitle} numberOfLines={1}>
                          {summary.topCategory.category}
                        </Text>
                        <Text style={styles.highlightMeta}>
                          {summary.topCategory.percentage}% ({summary.topCategory.matched}/
                          {summary.topCategory.total})
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  {/* ハイライト2: 過去から答えが変わった質問 */}
                  <View style={styles.highlightBox}>
                    <View style={styles.highlightHeader}>
                      <Ionicons name="sync-outline" size={14} color="#8CC5A3" />
                      <Text style={styles.highlightLabel}>
                        {t('recap.card.changedQuestionLabel')}
                      </Text>
                    </View>
                    {summary.featuredChangedAnswer ? (
                      <>
                        <Text style={styles.highlightQuestion} numberOfLines={2}>
                          {summary.featuredChangedAnswer.title}
                        </Text>
                        <View style={styles.changedChipRow}>
                          <View style={styles.changedDaysPill}>
                            <Text style={styles.changedDaysPillText}>
                              {t('recap.changed.daysApart', {
                                count: summary.featuredChangedAnswer.daysApart,
                              })}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.changedStatusPill,
                              summary.featuredChangedAnswer.becameMatched &&
                                styles.changedStatusPillMatched,
                            ]}
                          >
                            <Text
                              style={[
                                styles.changedStatusPillText,
                                summary.featuredChangedAnswer.becameMatched &&
                                  styles.changedStatusPillTextMatched,
                              ]}
                              numberOfLines={1}
                            >
                              {formatChangedSummaryLine(summary.featuredChangedAnswer)}
                            </Text>
                          </View>
                        </View>
                      </>
                    ) : (
                      <Text style={styles.highlightEmptyText}>
                        {t('recap.card.noChangedYet')}
                      </Text>
                    )}
                  </View>

                  {/* フッター */}
                  <Text style={styles.wrappedFooterTag}>
                    {t('recap.card.footerTag', { brand: APP_DISPLAY_NAME })}
                  </Text>
                </View>
              </View>
            </View>

            {/* シェアアクション */}
            <View style={styles.shareActionsWrap}>
              {isNativeImageCaptureSupported ? (
                <>
                  <TouchableOpacity
                    style={[
                      styles.primaryShareBtn,
                      shadows.cardSmall,
                      sharingImage && styles.btnDisabled,
                    ]}
                    activeOpacity={0.85}
                    disabled={sharingImage}
                    onPress={() => void handleShareImage()}
                  >
                    {sharingImage ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="image-outline" size={18} color="#FFFFFF" />
                    )}
                    <Text style={styles.primaryShareBtnText}>
                      {sharingImage
                        ? t('recap.share.generating')
                        : t('recap.share.imageBtn')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryShareBtn}
                    activeOpacity={0.8}
                    disabled={sharingImage}
                    onPress={() => void handleShareText()}
                  >
                    <Ionicons name="paper-plane-outline" size={15} color={colors.primaryDark} />
                    <Text style={styles.secondaryShareBtnText}>
                      {t('recap.share.textBtn')}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={[styles.primaryShareBtn, shadows.cardSmall]}
                  activeOpacity={0.85}
                  onPress={() => void handleShareText()}
                >
                  <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryShareBtnText}>{t('recap.share.textBtn')}</Text>
                </TouchableOpacity>
              )}
              <Text style={styles.shareHint}>{t('recap.share.privacyHint')}</Text>
            </View>

            {/* カテゴリ別ランキング詳細 */}
            {summary.categoryStats.length > 0 ? (
              <View style={[styles.detailCard, shadows.cardSmall]}>
                <Text style={styles.detailHeading}>{t('recap.sections.categoryRanking')}</Text>
                <View style={styles.catList}>
                  {summary.categoryStats.slice(0, 6).map((stat) => {
                    const barColor =
                      stat.percentage >= 75
                        ? colors.directions.UP.color
                        : stat.percentage >= 50
                          ? colors.primary
                          : colors.directions.RIGHT.color;
                    return (
                      <View key={stat.categoryKey ?? stat.category} style={styles.catRow}>
                        <View style={styles.catRowTop}>
                          <Text style={styles.catName} numberOfLines={1}>
                            {stat.category}
                          </Text>
                          <Text style={[styles.catScore, { color: barColor }]}>
                            {stat.percentage}% ({stat.matched}/{stat.total})
                          </Text>
                        </View>
                        <View style={styles.catTrack}>
                          <View
                            style={[
                              styles.catFill,
                              { width: `${stat.percentage}%`, backgroundColor: barColor },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* 過去から答えが変わった質問リスト（詳細 Before → After） */}
            <View style={[styles.detailCard, shadows.cardSmall]}>
              <Text style={styles.detailHeading}>{t('recap.sections.changedAnswers')}</Text>
              {summary.changedAnswers.length > 0 ? (
                <View style={styles.changedList}>
                  {summary.changedAnswers.slice(0, 8).map((item) => (
                    <View
                      key={`${item.questionId}-${item.laterDate}`}
                      style={styles.changedItemCard}
                    >
                      <View style={styles.changedItemTop}>
                        <View style={styles.catBadge}>
                          <Text style={styles.catBadgeText}>{item.category}</Text>
                        </View>
                        <Text style={styles.changedDaysText}>
                          {t('recap.changed.daysApart', { count: item.daysApart })}
                        </Text>
                      </View>
                      <Text style={styles.changedQuestionTitle}>{item.title}</Text>

                      <View style={styles.compareBox}>
                        <Text style={styles.compareDateLabel}>
                          {formatIsoShortDate(item.earlierDate, locale)}
                        </Text>
                        {item.myBeforeLabel ? (
                          <Text style={styles.compareLine}>
                            {t('history.answerLine', {
                              name: myName,
                              choice: item.myBeforeLabel,
                            })}
                          </Text>
                        ) : null}
                        {item.partnerBeforeLabel ? (
                          <Text style={styles.compareLine}>
                            {t('history.answerLine', {
                              name: partnerName,
                              choice: item.partnerBeforeLabel,
                            })}
                          </Text>
                        ) : null}
                      </View>

                      <View style={styles.compareArrow}>
                        <Ionicons name="arrow-down" size={14} color={colors.primary} />
                      </View>

                      <View style={[styles.compareBox, styles.compareBoxAfter]}>
                        <View style={styles.compareAfterHeader}>
                          <Text style={[styles.compareDateLabel, styles.compareDateLabelAfter]}>
                            {formatIsoShortDate(item.laterDate, locale)}
                          </Text>
                          {item.becameMatched ? (
                            <View style={styles.matchedNowPill}>
                              <Text style={styles.matchedNowPillText}>
                                {t('recap.changed.becameMatchedBadge')}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {item.myAfterLabel ? (
                          <Text style={[styles.compareLine, styles.compareLineAfter]}>
                            {t('history.answerLine', {
                              name: myName,
                              choice: item.myAfterLabel,
                            })}
                          </Text>
                        ) : null}
                        {item.partnerAfterLabel ? (
                          <Text style={[styles.compareLine, styles.compareLineAfter]}>
                            {t('history.answerLine', {
                              name: partnerName,
                              choice: item.partnerAfterLabel,
                            })}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyChangedHint}>{t('recap.changed.emptyHint')}</Text>
              )}
            </View>
          </>
        ) : (
          <View style={[styles.emptyCard, shadows.cardSmall]}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="sparkles-outline" size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {!hasPair ? t('recap.empty.noPairTitle') : t('recap.empty.noDataTitle')}
            </Text>
            <Text style={styles.emptyDesc}>
              {!hasPair
                ? t('recap.empty.noPairDesc')
                : t('recap.empty.noDataDesc', { period: periodLabel })}
            </Text>
            <View style={styles.emptyActions}>
              {periodType === 'monthly' && hasPair ? (
                <TouchableOpacity
                  style={styles.emptyPrimaryBtn}
                  activeOpacity={0.85}
                  onPress={() => setPeriodType('yearly')}
                >
                  <Text style={styles.emptyPrimaryBtnText}>
                    {t('recap.empty.switchToYearly')}
                  </Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={styles.emptySecondaryBtn}
                activeOpacity={0.8}
                onPress={() => router.back()}
              >
                <Text style={styles.emptySecondaryBtnText}>{t('common.back')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    paddingTop: 14,
    gap: 14,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.card,
  },
  segmentBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  segmentBtnTextActive: {
    color: colors.primaryDark,
  },
  periodNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  periodNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  periodNavBtnDisabled: {
    opacity: 0.45,
  },
  periodNavCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  periodNavTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  shareCardCaptureFrame: {
    backgroundColor: colors.background,
    padding: 4,
    borderRadius: 26,
  },
  wrappedCard: {
    backgroundColor: colors.darkCard,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.darkCardBorder,
    position: 'relative',
  },
  wrappedAccentBar: {
    height: 5,
    backgroundColor: colors.primary,
  },
  wrappedGlowTop: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(224, 109, 83, 0.14)',
  },
  wrappedGlowBottom: {
    position: 'absolute',
    bottom: -50,
    left: -35,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(242, 160, 126, 0.1)',
  },
  wrappedBody: {
    padding: 20,
    gap: 14,
  },
  wrappedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(242, 160, 126, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  brandPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.secondary,
    letterSpacing: 0.3,
  },
  periodTagPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  periodTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.darkCardText,
    letterSpacing: 0.5,
  },
  wrappedPeriodTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.darkCardText,
    textAlign: 'center',
    marginTop: 2,
  },
  wrappedCoupleNames: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.darkCardMuted,
    textAlign: 'center',
    marginTop: -8,
  },
  heroRateBox: {
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  heroRateCaption: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.darkCardMuted,
    marginBottom: 2,
  },
  heroRateValue: {
    fontSize: 48,
    fontWeight: '900',
    color: colors.secondary,
    letterSpacing: -1,
    lineHeight: 56,
  },
  heroRateComment: {
    fontSize: 12.5,
    color: colors.darkCardText,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 4,
  },
  miniMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  miniMetricItem: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  miniMetricValue: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.darkCardText,
    marginBottom: 2,
  },
  miniMetricLabel: {
    fontSize: 10.5,
    color: colors.darkCardMuted,
    textAlign: 'center',
    lineHeight: 14,
  },
  miniMetricDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  highlightBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    gap: 6,
  },
  highlightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highlightLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.darkCardMuted,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  highlightTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '800',
    color: colors.darkCardText,
  },
  highlightMeta: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.secondary,
  },
  highlightQuestion: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.darkCardText,
    lineHeight: 19,
  },
  highlightEmptyText: {
    fontSize: 12,
    color: colors.darkCardMuted,
    lineHeight: 18,
  },
  changedChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  changedDaysPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  changedDaysPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.darkCardText,
  },
  changedStatusPill: {
    backgroundColor: 'rgba(242, 160, 126, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  changedStatusPillMatched: {
    backgroundColor: 'rgba(140, 197, 163, 0.22)',
  },
  changedStatusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.secondary,
  },
  changedStatusPillTextMatched: {
    color: '#A7DFBD',
  },
  wrappedFooterTag: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.darkCardMuted,
    textAlign: 'center',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  shareActionsWrap: {
    gap: 8,
  },
  primaryShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 15,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  primaryShareBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: 13,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryShareBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  shareHint: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  detailCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  detailHeading: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.text,
  },
  catList: {
    gap: 10,
  },
  catRow: {
    gap: 5,
  },
  catRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  catName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  catScore: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  catTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  catFill: {
    height: '100%',
    borderRadius: 4,
  },
  changedList: {
    gap: 12,
  },
  changedItemCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  changedItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  changedDaysText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  changedQuestionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 20,
  },
  compareBox: {
    backgroundColor: colors.card,
    borderRadius: 10,
    padding: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  compareBoxAfter: {
    borderColor: isDark ? 'rgba(230, 125, 99, 0.42)' : 'rgba(224, 109, 83, 0.35)',
    backgroundColor: colors.talkStarterBg,
  },
  compareAfterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  compareDateLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  compareDateLabelAfter: {
    color: colors.primaryDark,
  },
  matchedNowPill: {
    backgroundColor: colors.successBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  matchedNowPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.successText,
  },
  compareLine: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 18,
  },
  compareLineAfter: {
    color: colors.text,
    fontWeight: '600',
  },
  compareArrow: {
    alignItems: 'center',
    marginVertical: -2,
  },
  emptyChangedHint: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 19,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActions: {
    width: '100%',
    gap: 8,
    marginTop: 6,
  },
  emptyPrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 13,
    paddingVertical: 12,
    alignItems: 'center',
  },
  emptyPrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  emptySecondaryBtn: {
    backgroundColor: colors.surface,
    borderRadius: 13,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptySecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
  },
});
