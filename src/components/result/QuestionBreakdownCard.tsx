import React, { useMemo } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import type { MatchSummaryDetail } from '../../lib/pairStats';
import type { Question, SwipeDirection } from '../../types';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface QuestionBreakdownCardProps {
  item: MatchSummaryDetail;
  index: number;
  myName: string;
  partnerName: string;
  /** 当日結果の初回表示時のみ軽いスタッガー入場を付与する */
  animateEntrance?: boolean;
}

function getDirectionBadge(colors: ThemeColors, dir?: SwipeDirection) {
  if (!dir) return { color: colors.textLight, icon: 'help' as const };
  switch (dir) {
    case 'UP':
      return { color: colors.directions.UP.color, icon: 'arrow-up' as const };
    case 'DOWN':
      return { color: colors.directions.DOWN.color, icon: 'arrow-down' as const };
    case 'LEFT':
      return { color: colors.directions.LEFT.color, icon: 'arrow-back' as const };
    case 'RIGHT':
      return { color: colors.directions.RIGHT.color, icon: 'arrow-forward' as const };
  }
}

export const QuestionBreakdownCard = React.memo(function QuestionBreakdownCard({
  item,
  index,
  myName,
  partnerName,
  animateEntrance = false,
}: QuestionBreakdownCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);

  const enteringAnimation = useMemo(() => {
    if (!animateEntrance) return undefined;
    return FadeInDown.duration(220)
      .delay(60 + Math.min(index, 5) * 45)
      .easing(EASE_OUT)
      .reduceMotion(ReduceMotion.System);
  }, [animateEntrance, index]);

  const getConversationStarter = (q: Question): string => {
    switch (q.categoryKey) {
      case 'lifestyle':
        return t('result.starters.lifestyle');
      case 'holidays':
        return t('result.starters.holidays');
      case 'travel':
        return t('result.starters.travel');
      case 'anniversary':
        return t('result.starters.anniversary');
      case 'communication':
        return t('result.starters.communication');
      case 'food':
        return t('result.starters.food');
      case 'money_future':
        return t('result.starters.money_future');
      case 'affection':
        return t('result.starters.affection');
      case 'relationship':
        return t('result.starters.relationship');
      default:
        return t('result.starters.default');
    }
  };

  const myBadge = getDirectionBadge(colors, item.myAnswer);
  const partnerBadge = getDirectionBadge(colors, item.partnerAnswer);
  const history = item.question.pastHistory;
  const hasBoth = Boolean(item.myAnswer && item.partnerAnswer);

  return (
    <Animated.View entering={enteringAnimation} style={[styles.detailCard, shadows.cardSmall]}>
      <View style={styles.detailCardHeader}>
        <View style={styles.qNumBox}>
          <Text style={styles.qNumText}>Q{index + 1}</Text>
        </View>
        <Text style={styles.qTitleText}>{item.question.title}</Text>
        <View
          style={[
            styles.matchBadge,
            !hasBoth
              ? styles.matchBadgeSingle
              : item.isMatched
                ? styles.matchBadgeMatched
                : styles.matchBadgeDiff,
          ]}
        >
          <Text
            style={[
              styles.matchBadgeText,
              !hasBoth
                ? styles.matchTextSingle
                : item.isMatched
                  ? styles.matchTextMatched
                  : styles.matchTextDiff,
            ]}
            numberOfLines={1}
          >
            {!hasBoth
              ? t('result.badgeSingle')
              : item.isMatched
                ? t('result.badgeMatched')
                : t('result.badgeDiff')}
          </Text>
        </View>
      </View>

      <View style={styles.answersCompareBox}>
        <View style={styles.answerRow}>
          <View style={styles.userTag}>
            <Text style={styles.userTagText} numberOfLines={1} ellipsizeMode="tail">
              {t('common.youSuffix', { name: myName })}
            </Text>
          </View>
          <View style={styles.answerContent}>
            <View style={[styles.dirIconBox, { backgroundColor: myBadge.color }]}>
              <Ionicons name={myBadge.icon} size={13} color="#FFFFFF" />
            </View>
            <Text style={styles.answerText}>
              {item.myAnswer ? item.question.choices[item.myAnswer] : t('common.unanswered')}
            </Text>
          </View>
        </View>

        <View style={styles.answerRow}>
          <View style={[styles.userTag, { backgroundColor: colors.partnerTagBg }]}>
            <Text
              style={[styles.userTagText, { color: colors.partnerTagText }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {partnerName}
            </Text>
          </View>
          <View style={styles.answerContent}>
            <View style={[styles.dirIconBox, { backgroundColor: partnerBadge.color }]}>
              <Ionicons name={partnerBadge.icon} size={13} color="#FFFFFF" />
            </View>
            <Text style={styles.answerText}>
              {item.partnerAnswer
                ? item.question.choices[item.partnerAnswer]
                : t('common.unanswered')}
            </Text>
          </View>
        </View>
      </View>

      {hasBoth && !item.isMatched && (
        <View style={styles.talkStarterBox}>
          <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.primaryDark} />
          <View style={styles.talkStarterTextCol}>
            <Text style={styles.talkStarterLabel}>{t('result.talkStarterLabel')}</Text>
            <Text style={styles.talkStarterText}>{getConversationStarter(item.question)}</Text>
          </View>
        </View>
      )}

      {history && (
        <View style={styles.historyCompareContainer}>
          <View style={styles.historyHeader}>
            <Ionicons name="git-compare-outline" size={13} color={colors.primaryDark} />
            <Text style={styles.historyHeaderText}>
              {t('result.historyCompareHeader', { date: history.date })}
            </Text>
          </View>
          <View style={styles.historyBox}>
            <Text style={styles.historyAnswerText}>
              <Text style={styles.historyLabelInline}>{t('result.historyPrevLabel')}: </Text>
              {t('result.historyPairLine', {
                me: myName,
                myChoice: history.myAnswer
                  ? item.question.choices[history.myAnswer]
                  : t('common.unanswered'),
                partner: partnerName,
                partnerChoice: history.partnerAnswer
                  ? item.question.choices[history.partnerAnswer]
                  : t('common.unanswered'),
              })}
            </Text>
            <Text style={[styles.historyAnswerText, styles.historyAnswerTextCurrent]}>
              <Text style={styles.historyLabelInline}>{t('result.historyCurrLabel')}: </Text>
              {t('result.historyPairLine', {
                me: myName,
                myChoice: item.myAnswer
                  ? item.question.choices[item.myAnswer]
                  : t('common.unanswered'),
                partner: partnerName,
                partnerChoice: item.partnerAnswer
                  ? item.question.choices[item.partnerAnswer]
                  : t('common.unanswered'),
              })}
            </Text>
            {history.note && <Text style={styles.historyNoteText}>{history.note}</Text>}
          </View>
        </View>
      )}
    </Animated.View>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    detailCard: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    detailCardHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      marginBottom: 12,
    },
    qNumBox: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      flexShrink: 0,
    },
    qNumText: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.primary,
    },
    qTitleText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      flex: 1,
      minWidth: 0,
      lineHeight: 20,
    },
    matchBadge: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 10,
      flexShrink: 0,
    },
    matchBadgeMatched: {
      backgroundColor: colors.successBg,
    },
    matchBadgeDiff: {
      backgroundColor: colors.warningBg,
    },
    matchBadgeSingle: {
      backgroundColor: colors.surface,
    },
    matchBadgeText: {
      fontSize: 11,
      fontWeight: '800',
      lineHeight: 15,
    },
    matchTextMatched: {
      color: colors.successText,
    },
    matchTextDiff: {
      color: colors.warningText,
    },
    matchTextSingle: {
      color: colors.textMuted,
    },
    answersCompareBox: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 12,
      gap: 10,
    },
    answerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    userTag: {
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 6,
      minWidth: 68,
      maxWidth: 122,
      flexShrink: 0,
      alignItems: 'center',
    },
    userTagText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      lineHeight: 16,
    },
    answerContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
      minWidth: 0,
    },
    dirIconBox: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    answerText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.text,
      flex: 1,
      lineHeight: 19,
    },
    talkStarterBox: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      backgroundColor: colors.talkStarterBg,
      borderWidth: 1,
      borderColor: colors.talkStarterBorder,
      borderRadius: 12,
      padding: 10,
    },
    talkStarterTextCol: {
      flex: 1,
      gap: 2,
    },
    talkStarterLabel: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.primaryDark,
      lineHeight: 16,
    },
    talkStarterText: {
      fontSize: 11.5,
      color: colors.text,
      lineHeight: 19,
    },
    historyCompareContainer: {
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    historyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginBottom: 6,
    },
    historyHeaderText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      flex: 1,
      lineHeight: 16,
    },
    historyBox: {
      backgroundColor: colors.historyBoxBg,
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.historyBoxBorder,
      gap: 5,
    },
    historyLabelInline: {
      fontWeight: '700',
      color: colors.textMuted,
    },
    historyAnswerText: {
      fontSize: 11.5,
      color: colors.textMuted,
      lineHeight: 18,
    },
    historyAnswerTextCurrent: {
      fontWeight: '700',
      color: colors.text,
    },
    historyNoteText: {
      fontSize: 10.5,
      color: colors.textMuted,
      marginTop: 2,
      fontStyle: 'italic',
      lineHeight: 16,
    },
  });
