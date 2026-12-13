import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Pressable,
} from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { SwipeCard } from '../components/SwipeCard';
import { CustomQuestionReportModal } from '../components/CustomQuestionReportModal';
import { ThemeColors } from '../constants/theme';
import { evaluateMatch } from '../constants/questions';
import { getCurrentLocale } from '../i18n';
import { formatIsoFullDate } from '../i18n/format';
import { showAlert, showConfirm } from '../lib/alert';
import type { Question, SwipeDirection, UgcReportReason } from '../types';

export default function CustomQuestionPlayScreen() {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const params = useLocalSearchParams<{ id?: string }>();
  const questionId = typeof params.id === 'string' ? params.id : '';

  const {
    isPairConnected,
    isPairPremium,
    myName,
    partnerName,
    todayDate,
    customQuestions,
    syncCustomQuestions,
    answerCustomQuestion,
    deleteCustomQuestion,
    hideCustomQuestion,
    reportCustomQuestion,
    leavePairAndBlock,
  } = useApp();

  const [submitting, setSubmitting] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [postReportModalVisible, setPostReportModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void syncCustomQuestions({ force: false });
    }, [syncCustomQuestions])
  );

  const item = useMemo(
    () => customQuestions.find((q) => q.id === questionId) ?? null,
    [customQuestions, questionId]
  );

  const categoryLabel = item
    ? t(`categories.${item.categoryKey}`, { ns: 'questions' })
    : t('common.otherCategory');

  const cardQuestion: Question | null = useMemo(() => {
    if (!item) return null;
    return {
      id: item.id,
      categoryKey: item.categoryKey,
      category: categoryLabel,
      title: item.title,
      choices: item.choices,
      matchRule: item.matchRule,
    };
  }, [item, categoryLabel]);

  const handleSwipe = async (direction: SwipeDirection) => {
    if (!item || submitting) return;
    setSubmitting(true);
    try {
      const res = await answerCustomQuestion(item.id, direction);
      if (!res.ok) {
        if (res.errorCode === 'PREMIUM_REQUIRED') {
          showAlert(t('customQuestions.play.premiumLockedTitle'), res.error);
        } else {
          showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (!item) return;
    showConfirm(
      t('customQuestions.deleteConfirm.title'),
      t('customQuestions.deleteConfirm.body'),
      t('customQuestions.deleteConfirm.confirmBtn'),
      async () => {
        const res = await deleteCustomQuestion(item.id);
        if (!res.ok) {
          showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
          return;
        }
        router.back();
      }
    );
  };

  const handleHide = () => {
    if (!item) return;
    showConfirm(
      t('customQuestions.hideConfirm.title'),
      t('customQuestions.hideConfirm.body'),
      t('customQuestions.hideConfirm.confirmBtn'),
      async () => {
        const res = await hideCustomQuestion(item.id);
        if (!res.ok) {
          showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
          return;
        }
        router.back();
      }
    );
  };

  const handleSubmitReport = async (reason: UgcReportReason, detail: string) => {
    if (!item) return;
    setSubmittingReport(true);
    try {
      const res = await reportCustomQuestion(item.id, reason, detail);
      if (!res.ok) {
        showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        return;
      }
      setReportModalVisible(false);
      setPostReportModalVisible(true);
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleBlockAndLeave = () => {
    setPostReportModalVisible(false);
    showConfirm(
      t('customQuestions.blockConfirm.title'),
      t('customQuestions.blockConfirm.body'),
      t('customQuestions.blockConfirm.confirmBtn'),
      async () => {
        const res = await leavePairAndBlock();
        if (!res.ok) {
          showAlert(t('common.error'), res.error ?? t('errors.leavePairFailed'));
          return;
        }
        showAlert(
          t('customQuestions.blockConfirm.doneTitle'),
          t('customQuestions.blockConfirm.doneBody')
        );
        router.replace('/');
      }
    );
  };

  if (!item || !cardQuestion) {
    return (
      <View style={styles.emptyRoot}>
        <Text style={styles.emptyText}>{t('customQuestions.errors.notFound')}</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>{t('customQuestions.play.backToList')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isScheduled = item.scheduledDate > todayDate;
  const formattedDate = formatIsoFullDate(item.scheduledDate, locale);
  const canDelete = item.isMine || !isPairConnected;
  const isMatched =
    item.isRevealed &&
    item.myAnswer &&
    item.partnerAnswer &&
    evaluateMatch(cardQuestion, item.myAnswer, item.partnerAnswer);

  // 1) 公開済み＆未回答＆プレミアム有効 -> フルスクリーンの SwipeCard 回答画面
  if (!isScheduled && !item.myAnswer && isPairPremium) {
    return (
      <View style={[styles.playRoot, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.playTopBar}>
          <View style={styles.authorPill}>
            <Text style={styles.authorPillText}>
              {item.isMine
                ? t('customQuestions.badges.mine')
                : t('customQuestions.badges.partner', { name: partnerName })}
            </Text>
          </View>
          <View style={styles.playTopActions}>
            {!item.isMine ? (
              <TouchableOpacity
                style={styles.iconActionBtn}
                onPress={() => setReportModalVisible(true)}
              >
                <Ionicons name="flag-outline" size={16} color={colors.dangerText} />
              </TouchableOpacity>
            ) : null}
            {canDelete ? (
              <TouchableOpacity style={styles.iconActionBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={colors.dangerText} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.iconActionBtn} onPress={handleHide}>
                <Ionicons name="eye-off-outline" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {submitting ? (
          <View style={styles.submittingBox}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <SwipeCard key={item.id} question={cardQuestion} onSwipe={handleSwipe} />
        )}

        <CustomQuestionReportModal
          visible={reportModalVisible}
          questionTitle={item.title}
          submitting={submittingReport}
          onClose={() => setReportModalVisible(false)}
          onSubmit={handleSubmitReport}
        />

        <Modal
          visible={postReportModalVisible}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setPostReportModalVisible(false);
            router.back();
          }}
        >
          <View style={styles.modalOverlay}>
            <Pressable
              style={styles.modalBackdrop}
              onPress={() => {
                setPostReportModalVisible(false);
                router.back();
              }}
            />
            <View style={[styles.modalCard, shadows.cardFloating]}>
              <Text style={styles.modalTitle}>{t('customQuestions.report.doneTitle')}</Text>
              <Text style={styles.modalBody}>{t('customQuestions.report.doneBody')}</Text>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalSecondaryBtn}
                  onPress={() => {
                    setPostReportModalVisible(false);
                    router.back();
                  }}
                >
                  <Text style={styles.modalSecondaryBtnText}>
                    {t('customQuestions.report.closeBtn')}
                  </Text>
                </TouchableOpacity>
                {isPairConnected ? (
                  <TouchableOpacity
                    style={[styles.modalPrimaryBtn, { backgroundColor: colors.dangerButton }]}
                    onPress={handleBlockAndLeave}
                  >
                    <Text style={styles.modalPrimaryBtnText}>
                      {t('customQuestions.report.blockNowBtn')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  // 2) 予約中 / プレミアムロック / 相手待ち / 結果公開ビュー
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingBottom: 40 + insets.bottom,
          paddingLeft: 18 + insets.left,
          paddingRight: 18 + insets.right,
        },
      ]}
    >
      {/* 質問サマリーカード */}
      <View style={[styles.card, shadows.card]}>
        <View style={styles.metaRow}>
          <View style={styles.categoryChip}>
            <Text style={styles.categoryChipText}>{categoryLabel}</Text>
          </View>
          <View style={styles.authorPill}>
            <Text style={styles.authorPillText}>
              {item.isMine
                ? t('customQuestions.badges.mine')
                : t('customQuestions.badges.partner', { name: partnerName })}
            </Text>
          </View>
        </View>
        <Text style={styles.questionTitle}>{item.title}</Text>
        <Text style={styles.dateMeta}>{formattedDate}</Text>

        {/* 選択肢一覧（予約中・結果・ロック時に見やすく表示） */}
        <View style={styles.choicesPreview}>
          {(['UP', 'DOWN', 'LEFT', 'RIGHT'] as SwipeDirection[]).map((dir) => (
            <View key={dir} style={styles.choicePreviewRow}>
              <Text style={[styles.choiceDirTag, { color: colors.directions[dir].activeText }]}>
                {t(`directions.short.${dir}`)}
              </Text>
              <Text style={styles.choicePreviewText}>{item.choices[dir]}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 状態別パネル */}
      {isScheduled ? (
        <View style={[styles.statusCard, styles.scheduledCard, shadows.cardSmall]}>
          <Ionicons name="time-outline" size={26} color={colors.warningText} />
          <Text style={styles.statusTitle}>
            {t('customQuestions.play.scheduledTitle', { date: formattedDate })}
          </Text>
          <Text style={styles.statusBody}>{t('customQuestions.play.scheduledBody')}</Text>
        </View>
      ) : !item.myAnswer && !isPairPremium ? (
        <View style={[styles.statusCard, styles.scheduledCard, shadows.cardSmall]}>
          <Ionicons name="diamond" size={26} color={colors.warningText} />
          <Text style={styles.statusTitle}>{t('customQuestions.play.premiumLockedTitle')}</Text>
          <Text style={styles.statusBody}>{t('customQuestions.play.premiumLockedBody')}</Text>
          <TouchableOpacity
            style={styles.upgradeBtn}
            onPress={() => router.push({ pathname: '/ai-report', params: { focus: 'plans' } })}
          >
            <Text style={styles.upgradeBtnText}>{t('customQuestions.upgradeBtn')}</Text>
          </TouchableOpacity>
        </View>
      ) : item.myAnswer && !item.isRevealed ? (
        <View style={[styles.statusCard, shadows.cardSmall]}>
          <Ionicons name="lock-closed-outline" size={26} color={colors.primaryDark} />
          <Text style={styles.statusTitle}>
            {t('customQuestions.play.waitingTitle', { name: partnerName })}
          </Text>
          <Text style={styles.statusBody}>
            {t('customQuestions.play.waitingBody', { name: partnerName })}
          </Text>
          <View style={styles.answerBox}>
            <Text style={styles.answerBoxLabel}>
              {t('customQuestions.play.yourAnswerLabel', { name: myName })}
            </Text>
            <Text style={styles.answerBoxValue}>{item.choices[item.myAnswer]}</Text>
          </View>
        </View>
      ) : item.isRevealed && item.myAnswer && item.partnerAnswer ? (
        <View style={[styles.statusCard, shadows.cardSmall]}>
          <View
            style={[
              styles.resultBanner,
              isMatched ? styles.resultBannerMatch : styles.resultBannerDiff,
            ]}
          >
            <Ionicons
              name={isMatched ? 'sparkles' : 'chatbubbles-outline'}
              size={18}
              color={isMatched ? colors.successText : colors.primaryDark}
            />
            <Text
              style={[
                styles.resultBannerText,
                { color: isMatched ? colors.successText : colors.primaryDark },
              ]}
            >
              {isMatched
                ? t('customQuestions.play.matchBanner')
                : t('customQuestions.play.diffBanner')}
            </Text>
          </View>

          <View style={styles.compareRow}>
            <View style={styles.compareBox}>
              <Text style={styles.answerBoxLabel} numberOfLines={1}>
                {t('customQuestions.play.yourAnswerLabel', { name: myName })}
              </Text>
              <Text style={styles.answerBoxValue}>{item.choices[item.myAnswer]}</Text>
            </View>
            <View style={styles.compareBox}>
              <Text style={styles.answerBoxLabel} numberOfLines={1}>
                {t('customQuestions.play.partnerAnswerLabel', { name: partnerName })}
              </Text>
              <Text style={styles.answerBoxValue}>{item.choices[item.partnerAnswer]}</Text>
            </View>
          </View>

          <Text style={styles.resultHint}>{t('customQuestions.play.resultHint')}</Text>
        </View>
      ) : null}

      {/* 下部操作ボタン（削除・非表示・通報） */}
      <View style={styles.footerActions}>
        {canDelete ? (
          <TouchableOpacity style={styles.dangerOutlineBtn} onPress={handleDelete}>
            <Ionicons name="trash-outline" size={16} color={colors.dangerText} />
            <Text style={styles.dangerOutlineBtnText}>{t('customQuestions.menu.delete')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.neutralOutlineBtn} onPress={handleHide}>
          <Ionicons name="eye-off-outline" size={16} color={colors.textMuted} />
          <Text style={styles.neutralOutlineBtnText}>{t('customQuestions.menu.hide')}</Text>
        </TouchableOpacity>

        {!item.isMine ? (
          <TouchableOpacity
            style={styles.dangerOutlineBtn}
            onPress={() => setReportModalVisible(true)}
          >
            <Ionicons name="flag-outline" size={16} color={colors.dangerText} />
            <Text style={styles.dangerOutlineBtnText}>{t('customQuestions.menu.report')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <CustomQuestionReportModal
        visible={reportModalVisible}
        questionTitle={item.title}
        submitting={submittingReport}
        onClose={() => setReportModalVisible(false)}
        onSubmit={handleSubmitReport}
      />

      <Modal
        visible={postReportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setPostReportModalVisible(false);
          router.back();
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              setPostReportModalVisible(false);
              router.back();
            }}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <Text style={styles.modalTitle}>{t('customQuestions.report.doneTitle')}</Text>
            <Text style={styles.modalBody}>{t('customQuestions.report.doneBody')}</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() => {
                  setPostReportModalVisible(false);
                  router.back();
                }}
              >
                <Text style={styles.modalSecondaryBtnText}>
                  {t('customQuestions.report.closeBtn')}
                </Text>
              </TouchableOpacity>
              {isPairConnected ? (
                <TouchableOpacity
                  style={[styles.modalPrimaryBtn, { backgroundColor: colors.dangerButton }]}
                  onPress={handleBlockAndLeave}
                >
                  <Text style={styles.modalPrimaryBtnText}>
                    {t('customQuestions.report.blockNowBtn')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
  playRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  playTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  playTopActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submittingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyRoot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  emptyText: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
  },
  backBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingTop: 14,
    gap: 14,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  categoryChip: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  authorPill: {
    backgroundColor: colors.surface,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  authorPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  questionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 26,
  },
  dateMeta: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
  },
  choicesPreview: {
    marginTop: 4,
    gap: 6,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
  },
  choicePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  choiceDirTag: {
    width: 28,
    fontSize: 12,
    fontWeight: '800',
  },
  choicePreviewText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
    fontWeight: '600',
  },
  statusCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 10,
  },
  scheduledCard: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warningBorder,
  },
  statusTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  statusBody: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  upgradeBtn: {
    marginTop: 4,
    backgroundColor: colors.warningAccent,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  upgradeBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13.5,
  },
  answerBox: {
    width: '100%',
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 4,
  },
  answerBoxLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  answerBoxValue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  resultBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  resultBannerMatch: {
    backgroundColor: colors.successBg,
  },
  resultBannerDiff: {
    backgroundColor: colors.primaryLight,
  },
  resultBannerText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  compareRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  compareBox: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 5,
  },
  resultHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 17,
  },
  footerActions: {
    gap: 8,
  },
  dangerOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerBg,
  },
  dangerOutlineBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.dangerText,
  },
  neutralOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  neutralOutlineBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlayBg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  modalBody: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalSecondaryBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  modalSecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  modalPrimaryBtn: {
    flex: 1.3,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  modalPrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
