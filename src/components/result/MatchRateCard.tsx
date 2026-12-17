import React, { useEffect } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { PressableScale } from '../PressableScale';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface MatchRateCardProps {
  isPastResult: boolean;
  shortTargetDate: string;
  percentage: number;
  matchedCount: number;
  total: number;
  detailsCount: number;
  overallComment: string;
  onOpenShareModal: () => void;
  onQuickShareText: () => void;
}

export const MatchRateCard = React.memo(function MatchRateCard({
  isPastResult,
  shortTargetDate,
  percentage,
  matchedCount,
  total,
  detailsCount,
  overallComment,
  onOpenShareModal,
  onQuickShareText,
}: MatchRateCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();

  // 当日の結果発表（1日1回の特別イベント）のみ控えめな入場演出を行う（過去履歴閲覧時は即時表示）
  const shouldAnimate = !isPastResult && !reducedMotion;
  const circleScale = useSharedValue(shouldAnimate ? 0.95 : 1);
  const circleOpacity = useSharedValue(shouldAnimate ? 0 : 1);

  useEffect(() => {
    if (!shouldAnimate) {
      circleScale.set(1);
      circleOpacity.set(1);
      return;
    }
    circleScale.set(
      withTiming(1, {
        duration: 260,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
    circleOpacity.set(
      withTiming(1, {
        duration: 240,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [shouldAnimate, circleScale, circleOpacity]);

  const circleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: circleOpacity.get(),
    transform: [{ scale: circleScale.get() }],
  }));

  return (
    <View style={[styles.rateCard, shadows.card]}>
      <Text style={styles.rateSubtitle}>
        {isPastResult
          ? t('result.rateSubtitlePast', { date: shortTargetDate })
          : t('result.rateSubtitleToday')}
      </Text>
      <Animated.View style={[styles.percentageCircle, circleAnimatedStyle]}>
        <Text style={styles.percentageText}>{percentage}%</Text>
        <Text
          style={styles.matchedFractionText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {t('result.matchedFraction', { matched: matchedCount, total })}
        </Text>
      </Animated.View>
      <Text style={styles.overallCommentText}>{overallComment}</Text>
      {isPastResult && total < detailsCount ? (
        <Text style={styles.partialNoteText}>{t('result.partialNote', { count: total })}</Text>
      ) : null}

      {total > 0 && (
        <View style={styles.shareTriggerRow}>
          <PressableScale style={styles.shareTriggerBtn} onPress={onOpenShareModal}>
            <Ionicons name="share-social-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.shareTriggerBtnText}>{t('result.shareTrigger')}</Text>
          </PressableScale>
          <PressableScale
            style={styles.shareQuickIconBtn}
            accessibilityRole="button"
            accessibilityLabel={t('result.shareQuickA11y')}
            hitSlop={6}
            onPress={onQuickShareText}
          >
            <Ionicons name="paper-plane-outline" size={15} color={colors.textMuted} />
          </PressableScale>
        </View>
      )}
    </View>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    rateCard: {
      backgroundColor: colors.card,
      borderRadius: 24,
      padding: 22,
      alignItems: 'center',
      marginBottom: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    rateSubtitle: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textMuted,
      lineHeight: 19,
      marginBottom: 14,
    },
    percentageCircle: {
      width: 132,
      height: 132,
      borderRadius: 66,
      backgroundColor: colors.surface,
      borderWidth: 5,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
    },
    percentageText: {
      fontSize: 36,
      fontWeight: '900',
      color: colors.primary,
      letterSpacing: -1,
    },
    matchedFractionText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textMuted,
      marginTop: -2,
      textAlign: 'center',
      lineHeight: 17,
    },
    overallCommentText: {
      marginTop: 14,
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.text,
      textAlign: 'center',
      lineHeight: 20,
    },
    partialNoteText: {
      marginTop: 6,
      fontSize: 11,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 17,
    },
    shareTriggerRow: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    shareTriggerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 16,
      paddingVertical: 9,
      borderRadius: 14,
    },
    shareQuickIconBtn: {
      width: 38,
      height: 38,
      borderRadius: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    shareTriggerBtnText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.primaryDark,
      lineHeight: 18,
    },
  });
