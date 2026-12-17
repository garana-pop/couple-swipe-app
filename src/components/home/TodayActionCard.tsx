import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { PressableScale } from '../PressableScale';
import { formatIsoShortDate } from '../../i18n/format';
import type { SupportedLocale } from '../../i18n/locale';
import type { Question } from '../../types';

interface TodayActionCardProps {
  questions: Question[];
  todayDate: string;
  locale: SupportedLocale;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  matchPercentage: number;
  onPressAction: () => void;
}

export const TodayActionCard = React.memo(function TodayActionCard({
  questions,
  todayDate,
  locale,
  isMyCompleted,
  isPartnerCompleted,
  matchPercentage,
  onPressAction,
}: TodayActionCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);

  const badge = !isMyCompleted
    ? { text: t('home.status.unanswered'), bg: colors.surface, color: colors.text }
    : !isPartnerCompleted
      ? { text: t('home.status.waitingPartner'), bg: colors.background, color: colors.textMuted }
      : { text: t('home.status.bothCompleted'), bg: colors.surface, color: colors.text };

  const quizButtonText = !isMyCompleted
    ? t('home.quizButton.start', { count: questions.length })
    : !isPartnerCompleted
      ? t('home.quizButton.waiting')
      : t('home.quizButton.result', { percentage: matchPercentage });

  return (
    <View style={[styles.card, shadows.card]}>
      <View style={styles.actionHeader}>
        <View style={styles.actionHeaderLeft}>
          <Text style={styles.actionTitle}>
            {t('home.todayQuestionsTitle', { count: questions.length })}
          </Text>
          <Text style={styles.actionDate}>
            {t('home.todayTopicDate', { date: formatIsoShortDate(todayDate, locale) })}
          </Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
          <Text
            style={[styles.statusBadgeText, { color: badge.color }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {badge.text}
          </Text>
        </View>
      </View>

      <View style={styles.questionPreviewList}>
        {questions.map((q, idx) => (
          <View key={q.id} style={styles.previewItem}>
            <Text style={styles.previewNumber}>Q{idx + 1}</Text>
            <Text style={styles.previewText} numberOfLines={1}>
              {q.title}
            </Text>
          </View>
        ))}
      </View>

      <PressableScale style={styles.mainButton} onPress={onPressAction}>
        <Ionicons
          name={!isMyCompleted ? 'play' : !isPartnerCompleted ? 'lock-closed' : 'sparkles'}
          size={18}
          color="#FFFFFF"
        />
        <Text style={styles.mainButtonText}>{quizButtonText}</Text>
        <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
      </PressableScale>

      {isMyCompleted && isPartnerCompleted && (
        <View style={styles.nextQuestionsNoticeRow}>
          <Ionicons name="time-outline" size={13} color={colors.textMuted} />
          <Text style={styles.nextQuestionsNoticeText}>{t('common.nextQuestionsNotice')}</Text>
        </View>
      )}
    </View>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: 22,
      padding: 18,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 8,
      marginBottom: 12,
    },
    actionHeaderLeft: {
      flex: 1,
      minWidth: 0,
    },
    actionTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.text,
      lineHeight: 24,
    },
    actionDate: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
      lineHeight: 18,
    },
    statusBadge: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      maxWidth: '48%',
      flexShrink: 0,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      lineHeight: 16,
    },
    questionPreviewList: {
      gap: 8,
      marginBottom: 16,
      backgroundColor: colors.surface,
      padding: 12,
      borderRadius: 14,
    },
    previewItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    previewNumber: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.primary,
      width: 24,
    },
    previewText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
      lineHeight: 19,
    },
    mainButton: {
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      paddingHorizontal: 14,
      borderRadius: 16,
      gap: 8,
    },
    mainButtonText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 21,
    },
    nextQuestionsNoticeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      marginTop: 10,
    },
    nextQuestionsNoticeText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textMuted,
      lineHeight: 16,
    },
  });
