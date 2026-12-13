import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ThemeColors } from '../constants/theme';
import { evaluateMatch } from '../constants/questions';
import { getCurrentLocale } from '../i18n';
import { formatIsoShortDate } from '../i18n/format';
import { showAlert, showConfirm } from '../lib/alert';
import {
  CUSTOM_QUESTION_DAILY_LIMIT,
  CUSTOM_QUESTION_MONTHLY_LIMIT,
  CUSTOM_QUESTION_PAIR_ACTIVE_LIMIT,
} from '../lib/customQuestions';
import { getLegalUrls, openExternalLink } from '../lib/links';
import { CustomQuestionReportModal } from '../components/CustomQuestionReportModal';
import type { CustomQuestionItem, UgcReportReason } from '../types';

type TabKey = 'unanswered' | 'waiting' | 'revealed' | 'scheduled';

export default function CustomQuestionsScreen() {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const legalUrls = getLegalUrls(locale);

  const {
    hasPair,
    isPairConnected,
    isPairPremium,
    partnerName,
    todayDate,
    customQuestions,
    customQuota,
    ugcTermsAccepted,
    isCustomQuestionsSyncing,
    syncCustomQuestions,
    acceptUgcTerms,
    deleteCustomQuestion,
    hideCustomQuestion,
    reportCustomQuestion,
    leavePairAndBlock,
  } = useApp();

  const [activeTab, setActiveTab] = useState<TabKey>('unanswered');
  const [refreshing, setRefreshing] = useState(false);
  const [ugcModalVisible, setUgcModalVisible] = useState(false);
  const [acceptingTerms, setAcceptingTerms] = useState(false);
  const [menuTarget, setMenuTarget] = useState<CustomQuestionItem | null>(null);
  const [reportTarget, setReportTarget] = useState<CustomQuestionItem | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [postReportModalVisible, setPostReportModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (hasPair) {
        void syncCustomQuestions({ force: false });
      }
    }, [hasPair, syncCustomQuestions])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await syncCustomQuestions({ force: true });
    } finally {
      setRefreshing(false);
    }
  };

  const buckets = useMemo(() => {
    const unanswered: CustomQuestionItem[] = [];
    const waiting: CustomQuestionItem[] = [];
    const revealed: CustomQuestionItem[] = [];
    const scheduled: CustomQuestionItem[] = [];

    for (const q of customQuestions) {
      if (q.scheduledDate > todayDate) {
        scheduled.push(q);
      } else if (q.isRevealed) {
        revealed.push(q);
      } else if (q.myAnswer) {
        waiting.push(q);
      } else {
        unanswered.push(q);
      }
    }

    return { unanswered, waiting, revealed, scheduled };
  }, [customQuestions, todayDate]);

  const displayedItems = buckets[activeTab];

  const handlePressCreate = () => {
    if (!hasPair || !isPairConnected) {
      showAlert(t('common.error'), t('customQuestions.errors.partnerNotConnected'));
      return;
    }
    if (!isPairPremium) {
      router.push({ pathname: '/ai-report', params: { focus: 'plans' } });
      return;
    }
    if (!ugcTermsAccepted) {
      setUgcModalVisible(true);
      return;
    }
    if (customQuota && customQuota.pairActiveCount >= customQuota.pairActiveLimit) {
      showAlert(
        t('common.error'),
        t('customQuestions.errors.pairLimitExceeded', { limit: customQuota.pairActiveLimit })
      );
      return;
    }
    if (customQuota && customQuota.dailyRemaining <= 0) {
      showAlert(
        t('common.error'),
        t('customQuestions.errors.dailyLimitExceeded', { limit: customQuota.dailyLimit })
      );
      return;
    }
    if (customQuota && customQuota.monthlyRemaining <= 0) {
      showAlert(
        t('common.error'),
        t('customQuestions.errors.monthlyLimitExceeded', { limit: customQuota.monthlyLimit })
      );
      return;
    }
    router.push('/custom-question-create');
  };

  const handleAcceptUgcTerms = async () => {
    setAcceptingTerms(true);
    try {
      const res = await acceptUgcTerms();
      if (!res.ok) {
        showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        return;
      }
      setUgcModalVisible(false);
      router.push('/custom-question-create');
    } finally {
      setAcceptingTerms(false);
    }
  };

  const handleOpenQuestion = (q: CustomQuestionItem) => {
    router.push({ pathname: '/custom-question-play', params: { id: q.id } });
  };

  const handleDeleteQuestion = (q: CustomQuestionItem) => {
    setMenuTarget(null);
    showConfirm(
      t('customQuestions.deleteConfirm.title'),
      t('customQuestions.deleteConfirm.body'),
      t('customQuestions.deleteConfirm.confirmBtn'),
      async () => {
        const res = await deleteCustomQuestion(q.id);
        if (!res.ok) {
          showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        } else {
          showAlert(
            t('customQuestions.deleteConfirm.doneTitle'),
            t('customQuestions.deleteConfirm.doneBody')
          );
        }
      }
    );
  };

  const handleHideQuestion = (q: CustomQuestionItem) => {
    setMenuTarget(null);
    showConfirm(
      t('customQuestions.hideConfirm.title'),
      t('customQuestions.hideConfirm.body'),
      t('customQuestions.hideConfirm.confirmBtn'),
      async () => {
        const res = await hideCustomQuestion(q.id);
        if (!res.ok) {
          showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        }
      }
    );
  };

  const handleStartReport = (q: CustomQuestionItem) => {
    setMenuTarget(null);
    setReportTarget(q);
  };

  const handleSubmitReport = async (reason: UgcReportReason, detail: string) => {
    if (!reportTarget) return;
    setSubmittingReport(true);
    try {
      const res = await reportCustomQuestion(reportTarget.id, reason, detail);
      if (!res.ok) {
        showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        return;
      }
      setReportTarget(null);
      setPostReportModalVisible(true);
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleBlockAndLeave = () => {
    setMenuTarget(null);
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

  const quotaDailyUsed = customQuota?.dailyUsed ?? 0;
  const quotaDailyLimit = customQuota?.dailyLimit ?? CUSTOM_QUESTION_DAILY_LIMIT;
  const quotaMonthlyUsed = customQuota?.monthlyUsed ?? 0;
  const quotaMonthlyLimit = customQuota?.monthlyLimit ?? CUSTOM_QUESTION_MONTHLY_LIMIT;
  const quotaActiveCount = customQuota?.pairActiveCount ?? customQuestions.length;
  const quotaActiveLimit = customQuota?.pairActiveLimit ?? CUSTOM_QUESTION_PAIR_ACTIVE_LIMIT;

  const canDeleteTarget = Boolean(menuTarget && (menuTarget.isMine || !isPairConnected));

  return (
    <View style={styles.root}>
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* ヒーロー＆作成ボタンカード */}
        <View style={[styles.heroCard, shadows.cardSmall]}>
          <View style={styles.heroHeaderRow}>
            <View style={styles.heroIconBox}>
              <Ionicons name="create-outline" size={20} color={colors.primaryDark} />
            </View>
            <View style={styles.heroTexts}>
              <Text style={styles.heroTitle}>{t('customQuestions.title')}</Text>
              <Text style={styles.heroSubtitle}>{t('customQuestions.subtitle')}</Text>
            </View>
          </View>

          {isPairPremium ? (
            <>
              <View style={styles.quotaBar}>
                <Ionicons name="stats-chart-outline" size={14} color={colors.textMuted} />
                <Text style={styles.quotaText}>
                  {t('customQuestions.quota.summary', {
                    dailyUsed: quotaDailyUsed,
                    dailyLimit: quotaDailyLimit,
                    monthlyUsed: quotaMonthlyUsed,
                    monthlyLimit: quotaMonthlyLimit,
                    active: quotaActiveCount,
                    activeLimit: quotaActiveLimit,
                  })}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.createBtn}
                activeOpacity={0.85}
                onPress={handlePressCreate}
              >
                <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.createBtnText}>{t('customQuestions.createBtn')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.premiumBanner}>
              <View style={styles.premiumBannerTop}>
                <Ionicons name="diamond" size={16} color={colors.warningText} />
                <Text style={styles.premiumBannerTitle}>
                  {t('customQuestions.premiumBannerTitle')}
                </Text>
              </View>
              <Text style={styles.premiumBannerDesc}>
                {customQuestions.length > 0
                  ? t('customQuestions.expiredNotice')
                  : t('customQuestions.premiumBannerDesc')}
              </Text>
              <TouchableOpacity
                style={styles.upgradeBtn}
                activeOpacity={0.85}
                onPress={() => router.push({ pathname: '/ai-report', params: { focus: 'plans' } })}
              >
                <Ionicons name="diamond" size={14} color="#FFFFFF" />
                <Text style={styles.upgradeBtnText}>{t('customQuestions.upgradeBtn')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* タブバー */}
        <View style={styles.tabRow}>
          {(
            [
              { key: 'unanswered', count: buckets.unanswered.length },
              { key: 'waiting', count: buckets.waiting.length },
              { key: 'revealed', count: buckets.revealed.length },
              { key: 'scheduled', count: buckets.scheduled.length },
            ] as { key: TabKey; count: number }[]
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                activeOpacity={0.8}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text
                  style={[styles.tabLabel, active && styles.tabLabelActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t(`customQuestions.tabs.${tab.key}`)}
                </Text>
                {tab.count > 0 && (
                  <View style={[styles.tabBadge, active && styles.tabBadgeActive]}>
                    <Text style={[styles.tabBadgeText, active && styles.tabBadgeTextActive]}>
                      {tab.count}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 一覧 */}
        {isCustomQuestionsSyncing && customQuestions.length === 0 ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : displayedItems.length === 0 ? (
          <View style={[styles.emptyBox, shadows.cardSmall]}>
            <Ionicons name="chatbubbles-outline" size={30} color={colors.textLight} />
            <Text style={styles.emptyText}>
              {customQuestions.length === 0 && activeTab === 'unanswered'
                ? t('customQuestions.empty.noQuestions')
                : t(`customQuestions.empty.${activeTab}`)}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {displayedItems.map((q) => {
              const isScheduled = q.scheduledDate > todayDate;
              const categoryLabel = t(`categories.${q.categoryKey}`, { ns: 'questions' });
              const dateLabel = formatIsoShortDate(q.scheduledDate, locale);
              const matched =
                q.isRevealed &&
                q.myAnswer &&
                q.partnerAnswer &&
                evaluateMatch(
                  {
                    id: q.id,
                    category: categoryLabel,
                    title: q.title,
                    choices: q.choices,
                    matchRule: q.matchRule,
                  },
                  q.myAnswer,
                  q.partnerAnswer
                );

              return (
                <TouchableOpacity
                  key={q.id}
                  style={[styles.qCard, shadows.cardSmall]}
                  activeOpacity={0.8}
                  onPress={() => handleOpenQuestion(q)}
                >
                  <View style={styles.qCardTopRow}>
                    <View style={styles.qBadgesRow}>
                      <View style={styles.categoryChip}>
                        <Text style={styles.categoryChipText} numberOfLines={1}>
                          {categoryLabel}
                        </Text>
                      </View>
                      <View style={styles.authorChip}>
                        <Text style={styles.authorChipText} numberOfLines={1}>
                          {q.isMine
                            ? t('customQuestions.badges.mine')
                            : t('customQuestions.badges.partner', { name: partnerName })}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.moreBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      onPress={() => setMenuTarget(q)}
                    >
                      <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.qTitle}>{q.title}</Text>

                  <View style={styles.qCardBottomRow}>
                    <View style={styles.dateRow}>
                      <Ionicons
                        name={isScheduled ? 'time-outline' : 'calendar-outline'}
                        size={13}
                        color={isScheduled ? colors.warningText : colors.textMuted}
                      />
                      <Text style={[styles.dateText, isScheduled && styles.dateTextScheduled]}>
                        {isScheduled
                          ? t('customQuestions.badges.scheduledDate', { date: dateLabel })
                          : t('customQuestions.badges.publishedDate', { date: dateLabel })}
                      </Text>
                    </View>

                    {isScheduled ? null : q.isRevealed ? (
                      <View
                        style={[
                          styles.statusPill,
                          matched ? styles.statusPillMatch : styles.statusPillDiff,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            matched ? styles.statusPillTextMatch : styles.statusPillTextDiff,
                          ]}
                        >
                          {matched
                            ? t('customQuestions.badges.matched')
                            : t('customQuestions.badges.different')}
                        </Text>
                      </View>
                    ) : q.myAnswer ? (
                      <View style={styles.statusPillWaiting}>
                        <Ionicons name="lock-closed-outline" size={11} color={colors.textMuted} />
                        <Text style={styles.statusPillWaitingText}>
                          {t('customQuestions.badges.waitingPartner', { name: partnerName })}
                        </Text>
                      </View>
                    ) : isPairPremium ? (
                      <View style={styles.statusPillAction}>
                        <Text style={styles.statusPillActionText}>
                          {t('customQuestions.badges.answerNow')}
                        </Text>
                        <Ionicons name="chevron-forward" size={12} color={colors.primaryDark} />
                      </View>
                    ) : (
                      <View style={styles.statusPillLocked}>
                        <Ionicons name="diamond" size={11} color={colors.warningText} />
                        <Text style={styles.statusPillLockedText}>
                          {t('customQuestions.badges.locked')}
                        </Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* UGC ガイドライン初回同意モーダル */}
      <Modal
        visible={ugcModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!acceptingTerms) setUgcModalVisible(false);
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => !acceptingTerms && setUgcModalVisible(false)}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <View style={styles.modalHeader}>
              <Ionicons name="shield-checkmark-outline" size={22} color={colors.primaryDark} />
              <Text style={styles.modalTitle}>{t('customQuestions.ugcTerms.title')}</Text>
            </View>
            <Text style={styles.modalIntro}>{t('customQuestions.ugcTerms.intro')}</Text>
            <View style={styles.rulesList}>
              <Text style={styles.ruleItem}>・{t('customQuestions.ugcTerms.rule1')}</Text>
              <Text style={styles.ruleItem}>・{t('customQuestions.ugcTerms.rule2')}</Text>
              <Text style={styles.ruleItem}>・{t('customQuestions.ugcTerms.rule3')}</Text>
              <Text style={styles.ruleItem}>・{t('customQuestions.ugcTerms.rule4')}</Text>
            </View>
            <TouchableOpacity
              style={styles.termsLinkBtn}
              onPress={() =>
                void openExternalLink(legalUrls.termsOfService, t('links.termsOfService'))
              }
            >
              <Ionicons name="open-outline" size={14} color={colors.primaryDark} />
              <Text style={styles.termsLinkText}>{t('customQuestions.ugcTerms.viewTermsLink')}</Text>
            </TouchableOpacity>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                disabled={acceptingTerms}
                onPress={() => setUgcModalVisible(false)}
              >
                <Text style={styles.modalSecondaryBtnText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalPrimaryBtn}
                disabled={acceptingTerms}
                onPress={() => void handleAcceptUgcTerms()}
              >
                {acceptingTerms ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.modalPrimaryBtnText}>
                    {t('customQuestions.ugcTerms.agreeBtn')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 質問ごとの操作メニューモーダル */}
      <Modal
        visible={Boolean(menuTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => setMenuTarget(null)} />
          <View style={[styles.sheetCard, shadows.cardFloating]}>
            {menuTarget ? (
              <Text style={styles.sheetTitle} numberOfLines={2}>
                {t('common.quoted', { text: menuTarget.title })}
              </Text>
            ) : null}

            {canDeleteTarget && menuTarget ? (
              <TouchableOpacity
                style={styles.sheetItem}
                onPress={() => handleDeleteQuestion(menuTarget)}
              >
                <Ionicons name="trash-outline" size={18} color={colors.dangerText} />
                <Text style={[styles.sheetItemText, styles.sheetItemDanger]}>
                  {t('customQuestions.menu.delete')}
                </Text>
              </TouchableOpacity>
            ) : null}

            {menuTarget ? (
              <TouchableOpacity
                style={styles.sheetItem}
                onPress={() => handleHideQuestion(menuTarget)}
              >
                <Ionicons name="eye-off-outline" size={18} color={colors.text} />
                <Text style={styles.sheetItemText}>{t('customQuestions.menu.hide')}</Text>
              </TouchableOpacity>
            ) : null}

            {menuTarget && !menuTarget.isMine ? (
              <TouchableOpacity
                style={styles.sheetItem}
                onPress={() => handleStartReport(menuTarget)}
              >
                <Ionicons name="flag-outline" size={18} color={colors.dangerText} />
                <Text style={[styles.sheetItemText, styles.sheetItemDanger]}>
                  {t('customQuestions.menu.report')}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.sheetItem, styles.sheetCancelItem]}
              onPress={() => setMenuTarget(null)}
            >
              <Text style={styles.sheetCancelText}>{t('customQuestions.menu.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* UGC アプリ内通報モーダル */}
      <CustomQuestionReportModal
        visible={Boolean(reportTarget)}
        questionTitle={reportTarget?.title ?? ''}
        submitting={submittingReport}
        onClose={() => setReportTarget(null)}
        onSubmit={handleSubmitReport}
      />

      {/* 通報完了後のブロック導線モーダル */}
      <Modal
        visible={postReportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPostReportModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setPostReportModalVisible(false)}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <View style={styles.modalHeader}>
              <Ionicons
                name="checkmark-circle-outline"
                size={22}
                color={colors.directions.UP.color}
              />
              <Text style={styles.modalTitle}>{t('customQuestions.report.doneTitle')}</Text>
            </View>
            <Text style={styles.modalIntro}>{t('customQuestions.report.doneBody')}</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalSecondaryBtn}
                onPress={() => setPostReportModalVisible(false)}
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

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  content: {
    paddingTop: 14,
    gap: 14,
  },
  heroCard: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTexts: {
    flex: 1,
    gap: 2,
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 18,
  },
  quotaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.background,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  quotaText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
    flexShrink: 1,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
  },
  createBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  premiumBanner: {
    backgroundColor: colors.warningBg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    gap: 8,
  },
  premiumBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  premiumBannerTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.warningText,
  },
  premiumBannerDesc: {
    fontSize: 12.5,
    color: colors.warningSubtext,
    lineHeight: 18,
  },
  upgradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.warningAccent,
    borderRadius: 12,
    paddingVertical: 10,
  },
  upgradeBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabBtnActive: {
    backgroundColor: isDark ? colors.primary : colors.darkCard,
    borderColor: isDark ? colors.primary : colors.darkCardBorder,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    flexShrink: 1,
  },
  tabLabelActive: {
    color: '#FFFFFF',
  },
  tabBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeActive: {
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.24)' : colors.primary,
  },
  tabBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.text,
  },
  tabBadgeTextActive: {
    color: '#FFFFFF',
  },
  emptyBox: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: {
    fontSize: 13.5,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  list: {
    gap: 10,
  },
  qCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  qCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  qBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1,
  },
  categoryChip: {
    backgroundColor: colors.primaryLight,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  categoryChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  authorChip: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  authorChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  moreBtn: {
    padding: 2,
  },
  qTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 22,
  },
  qCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600',
  },
  dateTextScheduled: {
    color: colors.warningText,
  },
  statusPill: {
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillMatch: {
    backgroundColor: colors.successBg,
  },
  statusPillDiff: {
    backgroundColor: colors.primaryLight,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  statusPillTextMatch: {
    color: colors.successText,
  },
  statusPillTextDiff: {
    color: colors.primaryDark,
  },
  statusPillWaiting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillWaitingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  statusPillAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillActionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  statusPillLocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningBg,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillLockedText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.warningText,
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
  },
  modalIntro: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  rulesList: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ruleItem: {
    fontSize: 12.5,
    color: colors.text,
    lineHeight: 18,
  },
  termsLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
  },
  termsLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primaryDark,
    textDecorationLine: 'underline',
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
    justifyContent: 'center',
  },
  modalSecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  modalPrimaryBtn: {
    flex: 1.4,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sheetCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  sheetTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 4,
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  sheetItemText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.text,
  },
  sheetItemDanger: {
    color: colors.dangerText,
  },
  sheetCancelItem: {
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 4,
    paddingTop: 14,
  },
  sheetCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
});
