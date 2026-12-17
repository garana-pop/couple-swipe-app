import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { usePromoMode } from '../context/PromoModeContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { buildPromoDemoAiReport, buildPromoEntitlement } from '../lib/promoPresets';
import { ThemeColors } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import { formatDateOnlyFromIso, formatDateTimeFromIso } from '../i18n/format';
import { showAlert } from '../lib/alert';
import { getLegalUrls, getStoreName, openExternalLink } from '../lib/links';
import { shouldReconcileServerEntitlement } from '../lib/billingEntitlement';
import {
  BillingOfferingPrices,
  checkStoreActiveEntitlement,
  fetchPairAllAiReports,
  fetchPairEntitlement,
  generateServerAiReport,
  generateServerBreakupReflection,
  getDefaultBillingOfferingPrices,
  initializeBilling,
  normalizeRiskLevel,
  purchaseSubscriptionPlan,
  restoreSubscriptionPurchases,
  syncAndFetchPairEntitlement,
} from '../lib/billing';
import type {
  AiReportData,
  BreakupReflectionData,
  PairAiReportRecord,
  PairBreakupReflectionRecord,
  PairEntitlement,
} from '../types';

type RelationshipStyleKey = 'sync' | 'harmony' | 'complementary' | 'discovery';

function getRelationshipStyleMeta(
  score: number,
  colors: ThemeColors
): {
  key: RelationshipStyleKey;
  color: string;
  bg: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (score >= 80) {
    return {
      key: 'sync',
      color: colors.successText,
      bg: colors.successBg,
      icon: 'sparkles',
    };
  }
  if (score >= 60) {
    return {
      key: 'harmony',
      color: colors.primaryDark,
      bg: colors.primaryLight,
      icon: 'leaf-outline',
    };
  }
  if (score >= 40) {
    return {
      key: 'complementary',
      color: colors.warningText,
      bg: colors.warningBg,
      icon: 'extension-puzzle-outline',
    };
  }
  return {
    key: 'discovery',
    color: colors.partnerTagText,
    bg: colors.partnerTagBg,
    icon: 'compass-outline',
  };
}

export default function AiReportScreen() {
  const { t, i18n } = useTranslation();
  const { colors, shadows, isDark } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const legalUrls = getLegalUrls(locale);
  const storeName = getStoreName();
  const subscriptionsLabel =
    Platform.OS === 'ios' ? t('links.subscriptionsIos') : t('links.subscriptionsAndroid');

  const { mode, focus } = useLocalSearchParams<{ mode?: string; focus?: string }>();
  const {
    userId,
    pairId,
    hasPair,
    isSupabaseReady,
    isPairConnected,
    partnerName,
    myName,
    pairStartDate,
    getQuestionsById,
    fetchHistory,
    setPairPremium,
  } = useApp();
  const promo = usePromoMode();
  const isPromoBillingActive =
    promo.isAvailable && promo.state.enabled && promo.state.billingMode !== 'real';

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const reportDetailYRef = useRef<number>(0);
  const reflectionSectionYRef = useRef<number>(0);
  const subCardYRef = useRef<number>(0);
  const didAutoScrollReflectionRef = useRef(false);
  const didAutoScrollPlansRef = useRef(false);

  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [loadingEntitlement, setLoadingEntitlement] = useState(true);
  const [entitlement, setEntitlement] = useState<PairEntitlement | null>(null);
  const [reportHistory, setReportHistory] = useState<PairAiReportRecord[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [reflectionHistory, setReflectionHistory] = useState<PairBreakupReflectionRecord[]>([]);
  const [reflectionExpandedOverride, setReflectionExpandedOverride] = useState<boolean | null>(null);
  const isReflectionOpen = reflectionExpandedOverride ?? mode === 'reflection';
  const [isSampleOpen, setIsSampleOpen] = useState(false);
  const [generatingReflection, setGeneratingReflection] = useState(false);
  const [offering, setOffering] = useState<BillingOfferingPrices>(() =>
    getDefaultBillingOfferingPrices()
  );
  const [generating, setGenerating] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  const sampleReport = useMemo<AiReportData>(
    () => ({
      overallScore: 84,
      myType: {
        tag: t('aiReport.sampleReport.myTag'),
        desc: t('aiReport.sampleReport.myDesc'),
      },
      partnerType: {
        tag: t('aiReport.sampleReport.partnerTag'),
        desc: t('aiReport.sampleReport.partnerDesc'),
      },
      chemistrySummary: t('aiReport.sampleReport.chemistrySummary'),
      riskPoints: [
        {
          title: t('aiReport.sampleReport.risk1Title'),
          level: 'medium',
          desc: t('aiReport.sampleReport.risk1Desc'),
          advice: t('aiReport.sampleReport.risk1Advice'),
        },
        {
          title: t('aiReport.sampleReport.risk2Title'),
          level: 'low',
          desc: t('aiReport.sampleReport.risk2Desc'),
          advice: t('aiReport.sampleReport.risk2Advice'),
        },
      ],
      nextActionTip: t('aiReport.sampleReport.nextActionTip'),
    }),
    [t]
  );

  const sampleReflection = useMemo<BreakupReflectionData>(
    () => ({
      reportType: 'breakup_reflection',
      warmMessage: t('aiReport.sampleReflection.warmMessage'),
      goodMemoriesSummary: t('aiReport.sampleReflection.goodMemoriesSummary'),
      rootCauses: [
        {
          title: t('aiReport.sampleReflection.cause1Title'),
          background: t('aiReport.sampleReflection.cause1Background'),
          takeaway: t('aiReport.sampleReflection.cause1Takeaway'),
        },
      ],
      myStrengthForNextLove: t('aiReport.sampleReflection.myStrengthForNextLove'),
      gentleNextStep: t('aiReport.sampleReflection.gentleNextStep'),
    }),
    [t]
  );

  useEffect(() => {
    if (
      mode === 'reflection' &&
      !loadingEntitlement &&
      isReflectionOpen &&
      !didAutoScrollReflectionRef.current
    ) {
      didAutoScrollReflectionRef.current = true;
      setTimeout(() => {
        if (reflectionSectionYRef.current > 0) {
          scrollViewRef.current?.scrollTo({
            y: Math.max(0, reflectionSectionYRef.current - 16),
            animated: true,
          });
        } else {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }
      }, 220);
    }
  }, [mode, loadingEntitlement, isReflectionOpen]);

  useEffect(() => {
    if (
      focus === 'plans' &&
      !loadingEntitlement &&
      !entitlement?.isPremium &&
      !didAutoScrollPlansRef.current
    ) {
      didAutoScrollPlansRef.current = true;
      setTimeout(() => {
        if (subCardYRef.current > 0) {
          scrollViewRef.current?.scrollTo({
            y: Math.max(0, subCardYRef.current - 16),
            animated: true,
          });
        }
      }, 240);
    }
  }, [focus, loadingEntitlement, entitlement?.isPremium]);

  const applyEntitlement = useCallback(
    async (ent: PairEntitlement | null) => {
      if (!ent) return;
      setEntitlement(ent);
      setPairPremium(Boolean(ent.isPremium));
      if (ent.isPremium && pairId) {
        const { compatibilityReports, reflectionReports } = await fetchPairAllAiReports(
          pairId,
          30
        );
        setReflectionHistory(reflectionReports);
        if (compatibilityReports.length > 0) {
          setReportHistory(compatibilityReports);
          setSelectedReportId((prev) =>
            prev && compatibilityReports.some((r) => r.id === prev)
              ? prev
              : compatibilityReports[0].id
          );
        } else if (ent.latestReport) {
          setReportHistory([ent.latestReport]);
          setSelectedReportId(ent.latestReport.id);
        } else {
          setReportHistory([]);
          setSelectedReportId(null);
        }
      } else {
        setReflectionHistory([]);
        setReportHistory(ent.latestReport ? [ent.latestReport] : []);
        setSelectedReportId(ent.latestReport?.id ?? null);
      }
    },
    [pairId, setPairPremium]
  );

  const refreshEntitlementAndBilling = useCallback(async () => {
    if (isPromoBillingActive && promo.state.billingMode !== 'real') {
      const demoReport = promo.state.injectDemoData
        ? buildPromoDemoAiReport(myName, partnerName, promo.state.treeDaysOverride ?? 64)
        : null;
      const promoEnt = buildPromoEntitlement({
        billingMode: promo.state.billingMode,
        billingPlan: promo.state.billingPlan,
        pairStartDate: pairStartDate ?? '2026-09-01',
        revealedDaysCount: promo.state.treeDaysOverride ?? 64,
        latestReport: demoReport,
      });
      setEntitlement(promoEnt);
      setPairPremium(Boolean(promoEnt.isPremium));
      setReflectionHistory([]);
      if (promoEnt.isPremium && demoReport) {
        setReportHistory([demoReport]);
        setSelectedReportId(demoReport.id);
      } else {
        setReportHistory([]);
        setSelectedReportId(null);
      }
      return;
    }

    const [initialEnt, offer] = await Promise.all([
      isSupabaseReady ? fetchPairEntitlement() : Promise.resolve(null),
      userId ? initializeBilling(userId) : Promise.resolve(getDefaultBillingOfferingPrices()),
    ]);
    if (offer) {
      setOffering(offer);
    }

    let finalEnt = initialEnt;
    // DB上が非プレミアムでも、ストア側で契約中または自動更新遅延の可能性がある場合は即時サーバー同期を試行
    if (isSupabaseReady && userId && !initialEnt?.isPremium) {
      const storeActive = await checkStoreActiveEntitlement(userId);
      const shouldSyncServer = shouldReconcileServerEntitlement(initialEnt, storeActive);
      if (shouldSyncServer) {
        const syncedEnt = await syncAndFetchPairEntitlement(storeActive);
        if (syncedEnt) {
          finalEnt = syncedEnt;
        }
      }
    }

    await applyEntitlement(finalEnt);
    if (finalEnt?.isPremium && !initialEnt?.isPremium) {
      void fetchHistory();
    }
  }, [
    isPromoBillingActive,
    promo.state.billingMode,
    promo.state.billingPlan,
    promo.state.injectDemoData,
    promo.state.treeDaysOverride,
    myName,
    partnerName,
    pairStartDate,
    isSupabaseReady,
    userId,
    applyEntitlement,
    fetchHistory,
    setPairPremium,
  ]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await refreshEntitlementAndBilling();
      } finally {
        if (active) setLoadingEntitlement(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshEntitlementAndBilling, i18n.language]);

  const isPremium = Boolean(entitlement?.isPremium);
  const latestReportRecord = reportHistory[0] ?? entitlement?.latestReport ?? null;
  const activeReportRecord =
    reportHistory.find((r) => r.id === selectedReportId) ?? latestReportRecord;
  const isViewingOlderReport = Boolean(
    isPremium &&
      activeReportRecord &&
      latestReportRecord &&
      activeReportRecord.id !== latestReportRecord.id
  );
  const displayReport: AiReportData =
    isPremium && activeReportRecord ? activeReportRecord.report : sampleReport;
  const isShowingSample = !isPremium || !activeReportRecord;

  const latestReflectionRecord = reflectionHistory[0] ?? null;

  const handleSelectArchiveReport = useCallback((reportId: string) => {
    setSelectedReportId(reportId);
    setTimeout(() => {
      if (reportDetailYRef.current > 0) {
        scrollViewRef.current?.scrollTo({
          y: Math.max(0, reportDetailYRef.current - 12),
          animated: true,
        });
      }
    }, 60);
  }, []);

  const handleGenerateReflection = async (forceRefresh: boolean) => {
    if (!isSupabaseReady) {
      showAlert(t('aiReport.alerts.notConnectedTitle'), t('aiReport.alerts.notConnectedBody'));
      return;
    }
    if (!hasPair) {
      showAlert(t('aiReport.alerts.noHistoryTitle'), t('aiReport.alerts.noHistoryBody'));
      return;
    }
    setGeneratingReflection(true);
    try {
      const res = await generateServerBreakupReflection(getQuestionsById(), forceRefresh);
      if (!res.ok) {
        showAlert(
          t('aiReport.alerts.reflectionErrorTitle'),
          res.error ?? t('aiReport.alerts.reflectionErrorBody')
        );
        return;
      }
      if (res.reflectionRecord) {
        const nextRec = res.reflectionRecord;
        setReflectionHistory((prev) => {
          const withoutDup = prev.filter((item) => item.id !== nextRec.id);
          return [nextRec, ...withoutDup];
        });
      }
      if (res.cached) {
        showAlert(
          t('aiReport.alerts.reflectionCachedTitle'),
          t('aiReport.alerts.reflectionCachedBody')
        );
      } else {
        showAlert(
          t('aiReport.alerts.reflectionDoneTitle'),
          t('aiReport.alerts.reflectionDoneBody')
        );
      }
    } finally {
      setGeneratingReflection(false);
    }
  };

  const handleGenerateReport = async (forceRefresh: boolean) => {
    if (!isSupabaseReady) {
      showAlert(t('aiReport.alerts.notConnectedTitle'), t('aiReport.alerts.notConnectedBody'));
      return;
    }
    setGenerating(true);
    try {
      const res = await generateServerAiReport(getQuestionsById(), forceRefresh);
      if (!res.ok) {
        showAlert(
          t('aiReport.alerts.reportErrorTitle'),
          res.error ?? t('aiReport.alerts.reportErrorBody')
        );
        return;
      }
      if (res.reportRecord) {
        const nextRec = res.reportRecord;
        setReportHistory((prev) => {
          const withoutDup = prev.filter((item) => item.id !== nextRec.id);
          return [nextRec, ...withoutDup];
        });
        setSelectedReportId(nextRec.id);
      }
      if (res.cached) {
        showAlert(t('aiReport.alerts.reportCachedTitle'), t('aiReport.alerts.reportCachedBody'));
      } else {
        showAlert(t('aiReport.alerts.reportDoneTitle'), t('aiReport.alerts.reportDoneBody'));
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleSubscribe = async () => {
    if (!offering.isStoreReady) {
      showAlert(
        t('aiReport.alerts.storeBillingTitle'),
        offering.unavailableReason ?? t('errors.billing.notReady')
      );
      return;
    }

    setPurchasing(true);
    try {
      const res = await purchaseSubscriptionPlan(selectedPlan);
      if (res.cancelled) return;
      if (res.alreadySubscribed) {
        // すでにストア側で定期購入中の場合は自動で復元・サーバー同期してプレミアムを解放
        await restoreSubscriptionPurchases();
        const restoredEnt = await syncAndFetchPairEntitlement(true);
        await applyEntitlement(restoredEnt);
        if (restoredEnt?.isPremium) {
          void fetchHistory();
          showAlert(t('aiReport.alerts.restoredTitle'), t('aiReport.alerts.restoredBody'));
        } else {
          showAlert(
            t('aiReport.alerts.restorePendingTitle'),
            t('aiReport.alerts.restorePendingBody')
          );
        }
        return;
      }
      if (!res.ok) {
        showAlert(
          t('aiReport.alerts.purchaseErrorTitle'),
          res.error ?? t('aiReport.alerts.purchaseErrorBody')
        );
        return;
      }

      const syncedEnt = await syncAndFetchPairEntitlement(true);
      await applyEntitlement(syncedEnt);
      if (syncedEnt?.isPremium) {
        void fetchHistory();
        showAlert(
          t('aiReport.alerts.subscribedTitle'),
          t('aiReport.alerts.subscribedBody', { me: myName, partner: partnerName })
        );
      } else {
        showAlert(
          t('aiReport.alerts.subscribedPendingTitle'),
          t('aiReport.alerts.subscribedPendingBody')
        );
      }
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    setPurchasing(true);
    try {
      const res = await restoreSubscriptionPurchases();
      if (!res.ok) {
        showAlert(
          t('aiReport.alerts.restoreErrorTitle'),
          res.error ?? t('aiReport.alerts.restoreErrorBody')
        );
        return;
      }

      const syncedEnt = await syncAndFetchPairEntitlement(Boolean(res.hasActiveEntitlement));
      await applyEntitlement(syncedEnt);
      if (syncedEnt?.isPremium) {
        void fetchHistory();
        showAlert(t('aiReport.alerts.restoredTitle'), t('aiReport.alerts.restoredBody'));
      } else if (!res.hasActiveEntitlement) {
        showAlert(t('aiReport.alerts.noActiveSubTitle'), t('aiReport.alerts.noActiveSubBody'));
      } else {
        showAlert(
          t('aiReport.alerts.restorePendingTitle'),
          t('aiReport.alerts.restorePendingBody')
        );
      }
    } finally {
      setPurchasing(false);
    }
  };

  const renderLegalLinks = () => (
    <View style={styles.legalLinksRow}>
      <TouchableOpacity
        onPress={() => void openExternalLink(legalUrls.termsOfService, t('links.termsOfService'))}
      >
        <Text style={styles.legalLinkText}>{t('aiReport.paywall.linkTerms')}</Text>
      </TouchableOpacity>
      <Text style={styles.legalDot}>•</Text>
      <TouchableOpacity
        onPress={() => void openExternalLink(legalUrls.privacyPolicy, t('links.privacyPolicy'))}
      >
        <Text style={styles.legalLinkText}>{t('aiReport.paywall.linkPrivacy')}</Text>
      </TouchableOpacity>
      <Text style={styles.legalDot}>•</Text>
      <TouchableOpacity
        onPress={() => void openExternalLink(legalUrls.subscriptions, subscriptionsLabel)}
      >
        <Text style={styles.legalLinkText}>{t('aiReport.paywall.linkManage')}</Text>
      </TouchableOpacity>
      <Text style={styles.legalDot}>•</Text>
      <TouchableOpacity
        onPress={() => void openExternalLink(legalUrls.accountDeletion, t('links.accountDeletion'))}
      >
        <Text style={styles.legalLinkText}>{t('aiReport.paywall.linkDeletion')}</Text>
      </TouchableOpacity>
    </View>
  );

  const renderReportCards = () => {
    const styleMeta = getRelationshipStyleMeta(displayReport.overallScore, colors);
    return (
    <>
      <View
        style={[styles.card, shadows.card]}
        onLayout={(e) => {
          reportDetailYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <View style={styles.cardHeaderBetween}>
          <View style={styles.cardHeaderInline}>
            <Ionicons name="analytics" size={19} color={colors.primary} />
            <Text style={styles.cardTitle}>{t('aiReport.reportCard.title')}</Text>
          </View>
          <View
            style={[
              styles.scoreBadge,
              !isShowingSample && { backgroundColor: styleMeta.bg },
            ]}
          >
            {!isShowingSample && (
              <Ionicons name={styleMeta.icon} size={12} color={styleMeta.color} />
            )}
            <Text
              style={[
                styles.scoreBadgeText,
                !isShowingSample && { color: styleMeta.color },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {isShowingSample
                ? t('aiReport.reportCard.sampleBadge')
                : t(`aiReport.styles.${styleMeta.key}`)}
            </Text>
          </View>
        </View>

        <View style={styles.coupleTypes}>
          <View style={styles.typeBox}>
            <View style={styles.typeUserPill}>
              <Text style={styles.typeUser} numberOfLines={1}>
                {myName}
              </Text>
            </View>
            <Text style={styles.typeTag} textBreakStrategy="balanced">
              {displayReport.myType.tag}
            </Text>
            <Text style={styles.typeDesc}>{displayReport.myType.desc}</Text>
          </View>
          <View style={styles.chemistryDivider}>
            <View style={styles.chemistryDividerLine} />
            <View style={styles.plusSign}>
              <Text style={styles.plusText}>×</Text>
            </View>
            <View style={styles.chemistryDividerLine} />
          </View>
          <View style={styles.typeBox}>
            <View style={styles.typeUserPill}>
              <Text style={styles.typeUser} numberOfLines={1}>
                {partnerName}
              </Text>
            </View>
            <Text style={styles.typeTag} textBreakStrategy="balanced">
              {displayReport.partnerType.tag}
            </Text>
            <Text style={styles.typeDesc}>{displayReport.partnerType.desc}</Text>
          </View>
        </View>

        <View style={styles.chemistryNote}>
          <Text style={styles.chemistryTitle}>{t('aiReport.reportCard.summaryTitle')}</Text>
          <Text style={styles.chemistryText}>{displayReport.chemistrySummary}</Text>
        </View>
      </View>

      <View style={[styles.card, shadows.card, styles.riskCard]}>
        <View style={styles.riskHeader}>
          <View style={styles.riskBadge}>
            <Ionicons name="warning" size={13} color={colors.dangerText} />
            <Text style={styles.riskBadgeText}>
              {isShowingSample
                ? t('aiReport.reportCard.riskSampleBadge')
                : t('aiReport.reportCard.riskCautionBadge')}
            </Text>
          </View>
          <Text style={styles.riskTitle}>{t('aiReport.reportCard.riskTitle')}</Text>
        </View>

        {displayReport.riskPoints.map((risk, idx) => {
          const levelKey = normalizeRiskLevel(risk.level);
          const levelLabel = t(`aiReport.riskLevels.${levelKey}`);
          return (
            <View key={`${risk.title}-${idx}`} style={styles.riskItem}>
              <View style={styles.riskMeterRow}>
                <Text style={styles.riskItemTitle}>
                  {idx + 1}. {risk.title}
                </Text>
                <Text style={styles.riskItemLevel}>
                  {t('aiReport.reportCard.riskLevel', { level: levelLabel })}
                </Text>
              </View>
              <Text style={styles.riskItemDesc}>{risk.desc}</Text>
              {risk.advice ? (
                <View style={styles.rxBox}>
                  <Text style={styles.rxTitle}>{t('aiReport.reportCard.adviceTitle')}</Text>
                  <Text style={styles.rxText}>{risk.advice}</Text>
                </View>
              ) : null}
            </View>
          );
        })}

        {displayReport.nextActionTip ? (
          <View style={styles.nextActionBox}>
            <Ionicons name="bulb-outline" size={15} color={colors.primaryDark} />
            <Text style={styles.nextActionText}>{displayReport.nextActionTip}</Text>
          </View>
        ) : null}

        {!isShowingSample && displayReport.customQuestionsExcluded ? (
          <Text style={styles.customExcludedNotice}>
            {t('aiReport.reportCard.customExcludedNotice')}
          </Text>
        ) : null}
      </View>
    </>
    );
  };

  const selectedPriceLabel =
    selectedPlan === 'yearly' ? offering.yearlyPriceLabel : offering.monthlyPriceLabel;

  return (
    <ScrollView
      ref={scrollViewRef}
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
      {loadingEntitlement ? (
        <View style={[styles.card, shadows.card, styles.loadingBox]}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>{t('aiReport.loading')}</Text>
        </View>
      ) : isPremium ? (
        <View style={[styles.card, shadows.card, styles.premiumControlCard]}>
          {(entitlement?.pastUnansweredDaysCount ?? 0) > 0 && (
            <TouchableOpacity
              style={styles.pastCatchUpBtn}
              activeOpacity={0.85}
              onPress={() =>
                router.push({ pathname: '/history', params: { openCalendar: '1' } })
              }
            >
              <Ionicons name="calendar-outline" size={16} color={colors.warningText} />
              <Text style={styles.pastCatchUpBtnText}>
                {t('aiReport.premiumCard.pastCatchUpBtn', {
                  count: entitlement?.pastUnansweredDaysCount ?? 0,
                })}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.warningText} />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.generateBtn}
            activeOpacity={0.85}
            disabled={generating || !isPairConnected}
            onPress={() => void handleGenerateReport(Boolean(latestReportRecord))}
          >
            {generating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="sparkles-outline" size={17} color="#FFFFFF" />
                <Text style={styles.generateBtnText}>
                  {latestReportRecord
                    ? t('aiReport.premiumCard.updateReportBtn')
                    : t('aiReport.premiumCard.generateReportBtn')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View
          style={[styles.card, shadows.card, styles.subCard]}
          onLayout={(e) => {
            subCardYRef.current = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.subHeader}>
            <Ionicons name="diamond" size={22} color={colors.warningAccent} />
            <Text style={styles.subTitle}>{t('aiReport.paywall.title')}</Text>
          </View>
          <Text style={styles.subSubtitle}>{t('aiReport.paywall.subtitle')}</Text>

          {(entitlement?.pastUnansweredDaysCount ?? 0) > 0 && (
            <View style={styles.subUnansweredCallout}>
              <Ionicons name="calendar" size={15} color={colors.warningText} />
              <Text style={styles.subUnansweredCalloutText}>
                {t('aiReport.paywall.unansweredCallout', {
                  past: entitlement?.pastUnansweredDaysCount ?? 0,
                  partnerPart:
                    (entitlement?.pastPartnerOnlyDaysCount ?? 0) > 0
                      ? t('aiReport.paywall.unansweredPartnerPart', {
                          count: entitlement?.pastPartnerOnlyDaysCount ?? 0,
                        })
                      : '',
                })}
              </Text>
            </View>
          )}

          <View style={styles.perksBox}>
            <View style={styles.perkRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.directions.UP.color} />
              <Text style={styles.perkText}>{t('aiReport.paywall.perk1Bold')}</Text>
            </View>
            <View style={styles.perkRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.directions.UP.color} />
              <Text style={styles.perkText}>{t('aiReport.paywall.perk2Bold')}</Text>
            </View>
            <View style={styles.perkRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.directions.UP.color} />
              <Text style={styles.perkText}>{t('aiReport.paywall.perk4Bold')}</Text>
            </View>
          </View>

          <View style={styles.planSelector}>
            <TouchableOpacity
              style={[
                styles.planCard,
                selectedPlan === 'yearly' && styles.planCardActive,
              ]}
              onPress={() => setSelectedPlan('yearly')}
            >
              <View style={styles.planBestBadge}>
                <Text
                  style={styles.planBestText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {offering.yearlyDiscountBadge}
                </Text>
              </View>
              <Text style={styles.planName} numberOfLines={2}>
                {t('aiReport.plans.yearly')}
              </Text>
              <Text
                style={styles.planPrice}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {offering.yearlyPriceLabel}
              </Text>
              <Text style={styles.planSubPrice} numberOfLines={2}>
                ({offering.yearlyPerMonthLabel})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.planCard,
                selectedPlan === 'monthly' && styles.planCardActive,
              ]}
              onPress={() => setSelectedPlan('monthly')}
            >
              <Text style={styles.planName} numberOfLines={2}>
                {t('aiReport.plans.monthly')}
              </Text>
              <Text
                style={styles.planPrice}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {offering.monthlyPriceLabel}
              </Text>
              <Text style={styles.planSubPrice} numberOfLines={2}>
                {t('aiReport.plans.monthlySubLabel')}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.subscribeBtn}
            activeOpacity={0.8}
            disabled={purchasing}
            onPress={handleSubscribe}
          >
            {purchasing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="lock-open" size={17} color="#FFFFFF" />
                <Text style={styles.subscribeBtnText}>
                  {offering.isStoreReady
                    ? t('aiReport.paywall.subscribeBtn', { price: selectedPriceLabel })
                    : t('aiReport.paywall.subscribeBtnGeneric')}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.restoreBtn}
            disabled={purchasing}
            onPress={handleRestore}
          >
            <Text style={styles.restoreBtnText}>{t('aiReport.paywall.restoreBtn')}</Text>
          </TouchableOpacity>

          <Text style={styles.subNotes}>
            {t('aiReport.paywall.notes', { storeName })}
          </Text>

          {renderLegalLinks()}
        </View>
      )}

      {/* 過去のAI診断アーカイブ */}
      {isPremium && reportHistory.length > 0 && (
        <View style={styles.archiveSection}>
          <View style={styles.archiveHeader}>
            <View style={styles.archiveTitleRow}>
              <Ionicons name="albums-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.archiveTitle}>
                {t('aiReport.archive.title', { count: reportHistory.length })}
              </Text>
            </View>
            {isViewingOlderReport && latestReportRecord && (
              <TouchableOpacity
                style={styles.backLatestBtn}
                onPress={() => handleSelectArchiveReport(latestReportRecord.id)}
              >
                <Text style={styles.backLatestBtnText}>{t('aiReport.archive.backToLatest')}</Text>
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.archiveScrollContent}
          >
            {reportHistory.map((item, idx) => {
              const isSelected = activeReportRecord?.id === item.id;
              const itemStyleMeta = getRelationshipStyleMeta(item.report.overallScore, colors);

              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.archiveCard,
                    shadows.cardSmall,
                    isSelected && styles.archiveCardActive,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => handleSelectArchiveReport(item.id)}
                >
                  <View style={styles.archiveCardTop}>
                    <Text style={[styles.archiveDate, isSelected && styles.archiveDateActive]}>
                      {formatDateOnlyFromIso(item.createdAt, locale)}
                    </Text>
                    <View style={styles.archiveChipRow}>
                      {isSelected && (
                        <View style={styles.viewingChip}>
                          <Text style={styles.viewingChipText}>
                            {t('aiReport.archive.viewing')}
                          </Text>
                        </View>
                      )}
                      {idx === 0 && (
                        <View style={styles.latestChip}>
                          <Text style={styles.latestChipText}>
                            {t('aiReport.archive.latest')}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>

                  <View style={styles.archiveStyleRow}>
                    <View
                      style={[
                        styles.archiveStyleIconBadge,
                        { backgroundColor: itemStyleMeta.bg },
                      ]}
                    >
                      <Ionicons
                        name={itemStyleMeta.icon}
                        size={13}
                        color={itemStyleMeta.color}
                      />
                    </View>
                    <Text
                      style={[
                        styles.archiveStyleLabel,
                        { color: isSelected ? itemStyleMeta.color : colors.text },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                    >
                      {t(`aiReport.styles.${itemStyleMeta.key}`)}
                    </Text>
                  </View>

                  <Text style={styles.archiveMeta}>
                    {t('aiReport.archive.meta', {
                      days: item.analyzedDays,
                      answers: item.analyzedAnswers,
                    })}
                  </Text>
                  <Text style={styles.archiveTags} numberOfLines={1}>
                    {item.report.myType.tag} × {item.report.partnerType.tag}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {isViewingOlderReport && activeReportRecord && (
            <View style={styles.olderViewingBanner}>
              <Ionicons name="time-outline" size={14} color={colors.primaryDark} />
              <Text style={styles.olderViewingText}>
                {t('aiReport.archive.olderBanner', {
                  datetime: formatDateTimeFromIso(activeReportRecord.createdAt, locale),
                })}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* 実レポート / サンプルプレビュー */}
      {!loadingEntitlement &&
        (isShowingSample ? (
          <View style={styles.sampleAccordionOuter}>
            <TouchableOpacity
              style={styles.sampleToggleBtn}
              activeOpacity={0.75}
              onPress={() => setIsSampleOpen((prev) => !prev)}
            >
              <Ionicons name="eye-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.sampleToggleText}>{t('aiReport.sampleToggle')}</Text>
              <Ionicons
                name={isSampleOpen ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            {isSampleOpen && <View style={styles.sampleAccordionBody}>{renderReportCards()}</View>}
          </View>
        ) : (
          renderReportCards()
        ))}

      {isPremium && (
        <View style={styles.premiumLegalFooter}>
          <Text style={styles.subNotes}>
            {t('aiReport.paywall.premiumNotes', { storeName })}
          </Text>
          {renderLegalLinks()}
        </View>
      )}

      {/* すれ違い・別れの原因 AI 振り返り診断 */}
      <View
        style={styles.reflectionOuter}
        onLayout={(e) => {
          reflectionSectionYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <TouchableOpacity
          style={styles.reflectionToggleBtn}
          activeOpacity={0.75}
          onPress={() => setReflectionExpandedOverride(!isReflectionOpen)}
        >
          <Ionicons name="book-outline" size={15} color={colors.reflectionText} />
          <Text style={styles.reflectionToggleText}>{t('aiReport.reflection.toggle')}</Text>
          <Ionicons
            name={isReflectionOpen ? 'chevron-up' : 'chevron-down'}
            size={15}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {isReflectionOpen && (
          <View style={[styles.card, shadows.cardSmall, styles.reflectionCard]}>
            <View style={styles.reflectionHeader}>
              <View style={styles.reflectionTitleRow}>
                <Ionicons name="leaf-outline" size={17} color={colors.reflectionText} />
                <Text style={styles.reflectionTitle}>{t('aiReport.reflection.title')}</Text>
              </View>
              {latestReflectionRecord && isPremium ? (
                <Text style={styles.reflectionMeta}>
                  {t('aiReport.reflection.meta', {
                    datetime: formatDateTimeFromIso(latestReflectionRecord.createdAt, locale),
                    days: latestReflectionRecord.analyzedDays,
                    answers: latestReflectionRecord.analyzedAnswers,
                  })}
                </Text>
              ) : null}
            </View>

            <Text style={styles.reflectionLead}>
              {!isPairConnected && hasPair
                ? t('aiReport.reflection.leadSolo')
                : t('aiReport.reflection.leadDefault')}
            </Text>

            {isPremium ? (
              <TouchableOpacity
                style={[styles.reflectionActionBtn, !hasPair && styles.reflectionActionBtnDisabled]}
                activeOpacity={0.85}
                disabled={generatingReflection || !hasPair}
                onPress={() =>
                  void handleGenerateReflection(Boolean(latestReflectionRecord))
                }
              >
                {generatingReflection ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="sparkles-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.reflectionActionBtnText}>
                      {latestReflectionRecord
                        ? t('aiReport.reflection.updateBtn')
                        : t('aiReport.reflection.generateBtn')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <View style={styles.reflectionPremiumNotice}>
                <Text style={styles.reflectionPremiumNoticeText}>
                  {t('aiReport.reflection.freeNotice')}
                </Text>
                <TouchableOpacity
                  style={styles.reflectionScrollToSubBtn}
                  activeOpacity={0.8}
                  onPress={() => {
                    scrollViewRef.current?.scrollTo({
                      y: Math.max(0, subCardYRef.current - 16),
                      animated: true,
                    });
                  }}
                >
                  <Text style={styles.reflectionScrollToSubText}>
                    {t('aiReport.reflection.checkPlansBtn')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {(() => {
              const reflection =
                isPremium && latestReflectionRecord
                  ? latestReflectionRecord.report
                  : sampleReflection;
              const isReflectionSample = !isPremium || !latestReflectionRecord;

              return (
                <View style={styles.reflectionBody}>
                  {isReflectionSample && (
                    <View style={styles.reflectionSampleTag}>
                      <Text style={styles.reflectionSampleTagText}>
                        {t('aiReport.reflection.sampleTag')}
                      </Text>
                    </View>
                  )}

                  <View style={styles.warmMessageBox}>
                    <View style={styles.warmMessageHeader}>
                      <Ionicons
                        name="sunny-outline"
                        size={15}
                        color={isDark ? '#E0A8B8' : '#8E5D6D'}
                      />
                      <Text style={styles.warmMessageLabel}>
                        {t('aiReport.reflection.warmMessageLabel')}
                      </Text>
                    </View>
                    <Text style={styles.warmMessageText}>{reflection.warmMessage}</Text>
                  </View>

                  {reflection.goodMemoriesSummary ? (
                    <View style={styles.goodMemoriesBox}>
                      <Text style={styles.goodMemoriesLabel}>
                        {t('aiReport.reflection.goodMemoriesLabel')}
                      </Text>
                      <Text style={styles.goodMemoriesText}>{reflection.goodMemoriesSummary}</Text>
                    </View>
                  ) : null}

                  {reflection.rootCauses.length > 0 && (
                    <View style={styles.causesList}>
                      <Text style={styles.causesHeading}>
                        {t('aiReport.reflection.causesHeading')}
                      </Text>
                      {reflection.rootCauses.map((cause, idx) => (
                        <View key={`${cause.title}-${idx}`} style={styles.causeItem}>
                          <Text style={styles.causeTitle}>
                            {idx + 1}. {cause.title}
                          </Text>
                          <Text style={styles.causeBackground}>{cause.background}</Text>
                          {cause.takeaway ? (
                            <View style={styles.takeawayBox}>
                              <Text style={styles.takeawayLabel}>
                                {t('aiReport.reflection.takeawayLabel')}
                              </Text>
                              <Text style={styles.takeawayText}>{cause.takeaway}</Text>
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  )}

                  {reflection.myStrengthForNextLove ? (
                    <View style={styles.strengthBox}>
                      <Text style={styles.strengthLabel}>
                        {t('aiReport.reflection.strengthLabel')}
                      </Text>
                      <Text style={styles.strengthText}>{reflection.myStrengthForNextLove}</Text>
                    </View>
                  ) : null}

                  {reflection.gentleNextStep ? (
                    <View style={styles.gentleStepBox}>
                      <Ionicons
                        name="sunny-outline"
                        size={15}
                        color={isDark ? '#D4B09A' : '#7A5D4F'}
                      />
                      <Text style={styles.gentleStepText}>{reflection.gentleNextStep}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })()}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  contentContainer: {
    padding: 18,
    paddingBottom: 40,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  premiumControlCard: {
    backgroundColor: colors.successBg,
    borderColor: colors.successBorder,
    padding: 14,
  },
  pastCatchUpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  pastCatchUpBtnText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: colors.warningText,
    lineHeight: 18,
  },
  generateBtn: {
    backgroundColor: isDark ? '#4E8A61' : '#4A7C59',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    gap: 8,
  },
  generateBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 20,
  },
  sampleAccordionOuter: {
    marginBottom: 12,
  },
  sampleToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  sampleToggleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDark,
    lineHeight: 19,
  },
  sampleAccordionBody: {
    marginTop: 12,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  cardHeaderInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
    lineHeight: 21,
  },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 10,
    maxWidth: '46%',
    flexShrink: 0,
  },
  scoreBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 16,
    flexShrink: 1,
  },
  coupleTypes: {
    marginBottom: 14,
  },
  typeBox: {
    backgroundColor: colors.surface,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: 'flex-start',
  },
  typeUserPill: {
    backgroundColor: colors.historyBoxBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 6,
    maxWidth: '100%',
  },
  typeUser: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
    lineHeight: 16,
  },
  typeTag: {
    width: '100%',
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 20,
    marginBottom: 4,
  },
  typeDesc: {
    width: '100%',
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  chemistryDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 7,
    paddingHorizontal: 12,
  },
  chemistryDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  plusSign: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: isDark ? '#5A3A32' : '#F3D7CC',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 10,
  },
  plusText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 16,
  },
  chemistryNote: {
    backgroundColor: colors.successBg,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  chemistryTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.directions.UP.color,
    lineHeight: 18,
    marginBottom: 4,
  },
  chemistryText: {
    fontSize: 12,
    color: colors.successText,
    lineHeight: 19,
  },
  riskCard: {
    borderColor: colors.dangerBorder,
    borderWidth: 1.5,
  },
  riskHeader: {
    marginBottom: 12,
  },
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.dangerBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  riskBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.dangerText,
    lineHeight: 16,
  },
  riskTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 22,
  },
  riskItem: {
    backgroundColor: isDark ? '#2F211F' : '#FDF6F4',
    padding: 12,
    borderRadius: 14,
    marginBottom: 10,
  },
  riskMeterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  riskItemTitle: {
    flex: 1,
    minWidth: '60%',
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 19,
  },
  riskItemLevel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.dangerText,
    flexShrink: 0,
    lineHeight: 17,
  },
  riskItemDesc: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 19,
    marginBottom: 8,
  },
  rxBox: {
    backgroundColor: colors.card,
    padding: 10,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  rxTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 16,
    marginBottom: 2,
  },
  rxText: {
    fontSize: 11.5,
    color: colors.text,
    lineHeight: 18,
  },
  nextActionBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 12,
    marginTop: 4,
  },
  nextActionText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 19,
  },
  subCard: {
    borderWidth: 1.5,
    borderColor: colors.warningBorder,
    backgroundColor: isDark ? colors.card : '#FFFEFA',
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  subTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
    lineHeight: 22,
  },
  subSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 12,
    lineHeight: 19,
  },
  subUnansweredCallout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  subUnansweredCalloutText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.warningText,
    lineHeight: 19,
  },
  perksBox: {
    backgroundColor: colors.historyBoxBg,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  perkText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 18,
  },
  planSelector: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    marginBottom: 16,
  },
  planCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 16,
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  planCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  planBestBadge: {
    position: 'absolute',
    top: -10,
    backgroundColor: colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    maxWidth: '94%',
  },
  planBestText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 13,
  },
  planName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 3,
  },
  planPrice: {
    fontSize: 14.5,
    fontWeight: '900',
    color: colors.primaryDark,
    textAlign: 'center',
    lineHeight: 20,
  },
  planSubPrice: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 3,
    textAlign: 'center',
    lineHeight: 15,
  },
  subscribeBtn: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
    gap: 8,
    marginBottom: 10,
  },
  subscribeBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 20,
  },
  restoreBtn: {
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 6,
  },
  restoreBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    textDecorationLine: 'underline',
    lineHeight: 18,
  },
  subNotes: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  legalLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  legalLinkText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
    textDecorationLine: 'underline',
    lineHeight: 17,
  },
  legalDot: {
    fontSize: 11,
    color: colors.textLight,
  },
  premiumLegalFooter: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  archiveSection: {
    marginBottom: 16,
  },
  archiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  archiveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  archiveTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
    lineHeight: 19,
  },
  backLatestBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    flexShrink: 0,
  },
  backLatestBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 16,
  },
  archiveScrollContent: {
    gap: 10,
    paddingVertical: 2,
    paddingRight: 6,
  },
  archiveCard: {
    width: 194,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  archiveCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  archiveCardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    marginBottom: 6,
  },
  archiveChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  archiveDate: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  archiveDateActive: {
    color: colors.primaryDark,
  },
  viewingChip: {
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  viewingChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  latestChip: {
    backgroundColor: isDark ? '#4E8A61' : '#4A7C59',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  latestChipText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  archiveStyleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
    marginTop: 2,
  },
  archiveStyleIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  archiveStyleLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 20,
  },
  archiveMeta: {
    fontSize: 10.5,
    color: colors.textMuted,
    marginBottom: 4,
    lineHeight: 15,
  },
  archiveTags: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 15,
  },
  olderViewingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  olderViewingText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primaryDark,
    lineHeight: 17,
  },
  reflectionOuter: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  reflectionToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.reflectionBg,
    borderWidth: 1,
    borderColor: colors.reflectionBorder,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  reflectionToggleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.reflectionText,
    lineHeight: 18,
  },
  reflectionCard: {
    marginTop: 12,
    backgroundColor: colors.reflectionBg,
    borderColor: colors.reflectionBorder,
    marginBottom: 4,
  },
  reflectionHeader: {
    marginBottom: 8,
  },
  reflectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 4,
  },
  reflectionTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: isDark ? '#EDE0EC' : '#4F3E4B',
    lineHeight: 21,
  },
  reflectionMeta: {
    fontSize: 11,
    color: isDark ? '#B9A6B6' : '#7E6E7A',
    lineHeight: 17,
  },
  reflectionLead: {
    fontSize: 12,
    color: colors.reflectionText,
    lineHeight: 19,
    marginBottom: 14,
  },
  reflectionActionBtn: {
    backgroundColor: isDark ? '#7B5F74' : '#7A6174',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginBottom: 16,
  },
  reflectionActionBtnDisabled: {
    opacity: 0.5,
  },
  reflectionActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 19,
  },
  reflectionPremiumNotice: {
    backgroundColor: isDark ? '#352A34' : '#F3ECF1',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.reflectionBorder,
    marginBottom: 14,
    gap: 10,
  },
  reflectionPremiumNoticeText: {
    fontSize: 11.5,
    color: colors.reflectionText,
    lineHeight: 19,
  },
  reflectionScrollToSubBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.reflectionBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  reflectionScrollToSubText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.reflectionText,
    lineHeight: 18,
  },
  reflectionBody: {
    gap: 12,
  },
  reflectionSampleTag: {
    alignSelf: 'flex-start',
    backgroundColor: isDark ? '#3B2F39' : '#EFE6ED',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },
  reflectionSampleTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.reflectionText,
    lineHeight: 16,
  },
  warmMessageBox: {
    backgroundColor: isDark ? '#33262C' : '#FFF9FA',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: isDark ? '#543C46' : '#EFDDE3',
  },
  warmMessageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  warmMessageLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: isDark ? '#E0A8B8' : '#8E5D6D',
    lineHeight: 18,
  },
  warmMessageText: {
    fontSize: 12.5,
    color: isDark ? '#EFE4E8' : '#4C3D44',
    lineHeight: 20,
  },
  goodMemoriesBox: {
    backgroundColor: colors.successBg,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.successBorder,
  },
  goodMemoriesLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.directions.UP.color,
    lineHeight: 17,
    marginBottom: 5,
  },
  goodMemoriesText: {
    fontSize: 12,
    color: colors.successText,
    lineHeight: 19,
  },
  causesList: {
    gap: 10,
  },
  causesHeading: {
    fontSize: 12.5,
    fontWeight: '800',
    color: isDark ? '#E6D6E3' : '#574653',
    lineHeight: 19,
    marginBottom: 2,
  },
  causeItem: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.reflectionBorder,
  },
  causeTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 19,
    marginBottom: 5,
  },
  causeBackground: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 19,
    marginBottom: 9,
  },
  takeawayBox: {
    backgroundColor: isDark ? '#332932' : '#F8F4F7',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: isDark ? '#B28EA8' : '#9E7B94',
  },
  takeawayLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.reflectionText,
    lineHeight: 17,
    marginBottom: 3,
  },
  takeawayText: {
    fontSize: 11.5,
    color: colors.text,
    lineHeight: 19,
  },
  strengthBox: {
    backgroundColor: colors.warningBg,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.warningBorder,
  },
  strengthLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.warningText,
    lineHeight: 17,
    marginBottom: 5,
  },
  strengthText: {
    fontSize: 12,
    color: colors.warningSubtext,
    lineHeight: 19,
  },
  gentleStepBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.talkStarterBg,
    borderWidth: isDark ? 1 : 0,
    borderColor: colors.talkStarterBorder,
    borderRadius: 12,
    padding: 12,
  },
  gentleStepText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: isDark ? '#EBDED6' : '#5B463B',
    lineHeight: 19,
  },
  customExcludedNotice: {
    marginTop: 10,
    fontSize: 11.5,
    color: colors.textMuted,
    lineHeight: 17,
  },
});
