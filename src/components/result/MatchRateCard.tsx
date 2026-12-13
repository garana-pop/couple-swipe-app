import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';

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

  return (
    <View style={[styles.rateCard, shadows.card]}>
      <Text style={styles.rateSubtitle}>
        {isPastResult
          ? t('result.rateSubtitlePast', { date: shortTargetDate })
          : t('result.rateSubtitleToday')}
      </Text>
      <View style={styles.percentageCircle}>
        <Text style={styles.percentageText}>{percentage}%</Text>
        <Text
          style={styles.matchedFractionText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {t('result.matchedFraction', { matched: matchedCount, total })}
        </Text>
      </View>
      <Text style={styles.overallCommentText}>{overallComment}</Text>
      {isPastResult && total < detailsCount ? (
        <Text style={styles.partialNoteText}>{t('result.partialNote', { count: total })}</Text>
      ) : null}

      {total > 0 && (
        <View style={styles.shareTriggerRow}>
          <TouchableOpacity
            style={styles.shareTriggerBtn}
            activeOpacity={0.8}
            onPress={onOpenShareModal}
          >
            <Ionicons name="share-social-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.shareTriggerBtnText}>{t('result.shareTrigger')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.shareQuickIconBtn}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={t('result.shareQuickA11y')}
            onPress={onQuickShareText}
          >
            <Ionicons name="paper-plane-outline" size={15} color={colors.textMuted} />
          </TouchableOpacity>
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
