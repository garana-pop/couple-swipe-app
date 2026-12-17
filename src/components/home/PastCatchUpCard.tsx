import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { PressableScale } from '../PressableScale';

interface PastCatchUpCardProps {
  isPairPremium: boolean;
  partnerName: string;
  myPastUnansweredDays: number;
  pastPartnerAnsweredUnansweredDays: number;
  onOpenCalendar: () => void;
  onOpenPlans: () => void;
}

export const PastCatchUpCard = React.memo(function PastCatchUpCard({
  isPairPremium,
  partnerName,
  myPastUnansweredDays,
  pastPartnerAnsweredUnansweredDays,
  onOpenCalendar,
  onOpenPlans,
}: PastCatchUpCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);

  if (myPastUnansweredDays <= 0) return null;

  return (
    <View style={[styles.pastCatchUpCard, shadows.cardSmall]}>
      <View style={styles.pastCatchUpHeader}>
        <View style={styles.pastCatchUpTitleRow}>
          <Ionicons
            name={isPairPremium ? 'calendar' : 'diamond'}
            size={15}
            color={colors.warningText}
          />
          <Text style={styles.pastCatchUpTitle}>
            {t('home.pastCatchUp.title', { count: myPastUnansweredDays })}
          </Text>
        </View>
      </View>
      <Text style={styles.pastCatchUpDesc}>
        {isPairPremium
          ? t('home.pastCatchUp.descPremium')
          : pastPartnerAnsweredUnansweredDays > 0
            ? t('home.pastCatchUp.descPartnerAnswered', {
                partnerName,
                count: pastPartnerAnsweredUnansweredDays,
              })
            : t('home.pastCatchUp.descFree')}
      </Text>

      {isPairPremium ? (
        <PressableScale style={styles.pastCatchUpSubtleBtn} onPress={onOpenCalendar}>
          <Ionicons name="calendar-outline" size={14} color={colors.warningSubtext} />
          <Text style={styles.pastCatchUpSubtleBtnText}>{t('home.pastCatchUp.ctaPremium')}</Text>
          <Ionicons name="chevron-forward" size={13} color={colors.warningSubtext} />
        </PressableScale>
      ) : (
        <View style={styles.pastCatchUpActions}>
          <PressableScale
            containerStyle={styles.flexAction}
            style={styles.pastCatchUpOutlineBtn}
            onPress={onOpenCalendar}
          >
            <Ionicons name="calendar-outline" size={14} color={colors.warningText} />
            <Text style={styles.pastCatchUpOutlineBtnText} numberOfLines={2}>
              {t('home.pastCatchUp.ctaCalendar')}
            </Text>
          </PressableScale>
          <PressableScale
            containerStyle={styles.flexAction}
            style={styles.pastCatchUpPremiumBtn}
            onPress={onOpenPlans}
          >
            <Ionicons name="diamond" size={14} color="#FFFFFF" />
            <Text style={styles.pastCatchUpPrimaryBtnText} numberOfLines={2}>
              {t('home.pastCatchUp.ctaUpgrade')}
            </Text>
          </PressableScale>
        </View>
      )}
    </View>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pastCatchUpCard: {
      backgroundColor: colors.warningBg,
      borderRadius: 18,
      padding: 15,
      marginTop: 2,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: colors.warningBorder,
    },
    pastCatchUpHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    },
    pastCatchUpTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    pastCatchUpTitle: {
      flex: 1,
      fontSize: 13,
      fontWeight: '800',
      color: colors.warningText,
      lineHeight: 19,
    },
    pastCatchUpDesc: {
      fontSize: 11.5,
      color: colors.warningSubtext,
      lineHeight: 19,
      marginBottom: 12,
    },
    pastCatchUpActions: {
      flexDirection: 'row',
      gap: 8,
    },
    flexAction: {
      flex: 1,
    },
    pastCatchUpOutlineBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 11,
      paddingVertical: 10,
      paddingHorizontal: 8,
    },
    pastCatchUpOutlineBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: colors.warningText,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 16,
    },
    pastCatchUpPremiumBtn: {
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
    pastCatchUpSubtleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 11,
      paddingVertical: 9.5,
      paddingHorizontal: 12,
    },
    pastCatchUpSubtleBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.warningSubtext,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 17,
    },
    pastCatchUpPrimaryBtnText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: '#FFFFFF',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 16,
    },
  });
