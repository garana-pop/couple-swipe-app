import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Share,
  Platform,
} from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ExpoLinking from 'expo-linking';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  useAppSettings,
  useAuthPair,
  useCustomQuestions,
  useDailyQuiz,
  useHistory,
} from '../context/AppContext';
import { useAppLock } from '../context/AppLockContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { KotaeaiLogo } from '../components/KotaeaiLogo';
import { CoupleTreeView } from '../components/CoupleTreeView';
import { PairingQrModal } from '../components/PairingQrModal';
import { QrScannerModal } from '../components/QrScannerModal';
import { TutorialModal } from '../components/TutorialModal';
import { CompactPairHeader } from '../components/home/CompactPairHeader';
import { HomeMenuDrawer } from '../components/home/HomeMenuDrawer';
import { LeavePairModal } from '../components/home/LeavePairModal';
import { PastCatchUpCard } from '../components/home/PastCatchUpCard';
import { RelinkCodeModal } from '../components/home/RelinkCodeModal';
import { TodayActionCard } from '../components/home/TodayActionCard';
import { UnpairedCard } from '../components/home/UnpairedCard';
import { ThemeColors } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import { showAlert, showConfirm } from '../lib/alert';
import { runWithAppLockBypass } from '../lib/appLock';
import {
  APP_DISPLAY_NAME,
  extractInviteCodeFromUrl,
  getInviteShareUrl,
  getStoreName,
  sanitizeInviteCodeParam,
} from '../lib/links';
import { buildInviteQrPayload } from '../lib/qrPairing';

export default function HomeScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const storeName = getStoreName();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { isOverlayVisible: isAppLockOverlayVisible } = useAppLock();

  const {
    isInitialized,
    isLoading,
    isSupabaseReady,
    authError,
    accountAuth,
    pairId,
    hasPair,
    isPairConnected,
    pairCode,
    myName,
    partnerName,
    todayDate,
    isPairPremium,
    createPair,
    joinPair,
    issuePairRelinkCode,
    leavePair,
    leavePairAndBlock,
    regenerateInviteCode,
    updateMyName,
    refreshState,
    syncLatestState,
    deleteAccount,
  } = useAuthPair();

  const { questions, isMyCompleted, isPartnerCompleted, matchSummary } = useDailyQuiz();
  const { pairStats } = useHistory();
  const { unansweredCustomQuestionsCount } = useCustomQuestions();
  const { isTutorialVisible, completeTutorial, showTutorial } = useAppSettings();

  const [manualInputCode, setManualInputCode] = useState<string | null>(null);
  const [deepLinkCode, setDeepLinkCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isRelinkModalOpen, setIsRelinkModalOpen] = useState(false);
  const [isInviteQrModalOpen, setIsInviteQrModalOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retryingConnect, setRetryingConnect] = useState(false);

  const searchParams = useLocalSearchParams<{ code?: string; invite?: string }>();
  const paramInviteCode =
    sanitizeInviteCodeParam(searchParams.code) ?? sanitizeInviteCodeParam(searchParams.invite);

  useEffect(() => {
    let active = true;
    const applyFromUrl = (url: string | null) => {
      if (!active) return;
      const extracted = extractInviteCodeFromUrl(url);
      if (!extracted) return;
      setDeepLinkCode(extracted);
      setManualInputCode(null);
    };

    void ExpoLinking.getInitialURL().then(applyFromUrl).catch(() => {});
    const sub = ExpoLinking.addEventListener('url', ({ url }) => {
      applyFromUrl(url);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const resolvedDeepLinkCode = deepLinkCode ?? paramInviteCode;
  const inputCode =
    manualInputCode !== null
      ? manualInputCode
      : !hasPair && resolvedDeepLinkCode
        ? resolvedDeepLinkCode
        : '';
  const autoFilledFromLink = !hasPair && manualInputCode === null && Boolean(resolvedDeepLinkCode);

  const handleRetryConnect = useCallback(async () => {
    if (retryingConnect) return;
    setRetryingConnect(true);
    try {
      await refreshState();
    } finally {
      setRetryingConnect(false);
    }
  }, [retryingConnect, refreshState]);

  const handleCopyCode = useCallback(async () => {
    if (!pairCode) return;
    await Clipboard.setStringAsync(pairCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showAlert(
      t('home.alerts.codeCopiedTitle'),
      t('home.alerts.codeCopiedBody', { code: pairCode })
    );
  }, [pairCode, t]);

  const handleShareInvite = useCallback(async () => {
    if (!pairCode) return;
    const message = t('home.inviteShare.message', {
      brand: APP_DISPLAY_NAME,
      code: pairCode,
      url: getInviteShareUrl(pairCode, locale),
    });
    try {
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(message);
        showAlert(t('home.inviteShare.copiedTitle'), t('home.inviteShare.copiedBody'));
        return;
      }
      await runWithAppLockBypass(() => Share.share({ message }), { maxDurationMs: 120_000 });
    } catch {
      showAlert(t('home.inviteShare.errorTitle'), t('home.inviteShare.errorBody'));
    }
  }, [pairCode, locale, t]);

  const handleCreatePair = useCallback(async () => {
    setSubmitting(true);
    const res = await createPair();
    setSubmitting(false);
    if (!res.ok) {
      showAlert(t('home.alerts.createErrorTitle'), res.error ?? t('home.alerts.createErrorBody'));
    }
  }, [createPair, t]);

  const clearInviteInputsAfterJoin = useCallback(() => {
    setManualInputCode('');
    setDeepLinkCode(null);
    if (searchParams.code || searchParams.invite) {
      try {
        router.setParams({ code: undefined, invite: undefined });
      } catch {
        // クエリ除去失敗時は無視
      }
    }
  }, [searchParams.code, searchParams.invite]);

  const handleJoinCompletedFeedback = useCallback(
    (relinked: boolean) => {
      if (relinked) {
        showAlert(t('home.alerts.relinkedTitle'), t('home.alerts.relinkedBody'));
      } else {
        showAlert(t('home.alerts.connectedTitle'), t('home.alerts.connectedBody'));
      }
      clearInviteInputsAfterJoin();
    },
    [clearInviteInputsAfterJoin, t]
  );

  const handleConnect = useCallback(async () => {
    if (!inputCode.trim()) {
      showAlert(t('home.alerts.inputErrorTitle'), t('home.alerts.inputErrorBody'));
      return;
    }
    setSubmitting(true);
    const res = await joinPair(inputCode.trim());
    setSubmitting(false);
    if (!res.ok) {
      showAlert(
        t('home.alerts.connectErrorTitle'),
        res.error ?? t('home.alerts.connectErrorBody')
      );
      return;
    }
    handleJoinCompletedFeedback(Boolean(res.relinked));
  }, [inputCode, joinPair, handleJoinCompletedFeedback, t]);

  const inviteQrPayload = pairCode ? buildInviteQrPayload(pairCode, locale) : '';

  const handlePollInviteConnection = useCallback(async () => {
    const snap = await syncLatestState({ silent: true });
    return { ok: snap.ok, isPairConnected: snap.isPairConnected };
  }, [syncLatestState]);

  const handleInviteQrConnectedDetected = useCallback(() => {
    setIsInviteQrModalOpen(false);
    showAlert(
      t('home.qr.inviteModal.connectedTitle'),
      t('home.qr.inviteModal.connectedBody')
    );
  }, [t]);

  const handleSaveName = useCallback(
    async (name: string): Promise<boolean> => {
      const res = await updateMyName(name);
      if (!res.ok) {
        showAlert(t('common.error'), res.error ?? t('errors.displayNameUpdateFailed'));
        return false;
      }
      return true;
    },
    [updateMyName, t]
  );

  const handleRegenerateInviteCode = useCallback(async () => {
    const res = await regenerateInviteCode();
    if (!res.ok) showAlert(t('common.error'), res.error);
  }, [regenerateInviteCode, t]);

  const handleDeleteAccount = useCallback(() => {
    showConfirm(
      t('home.alerts.deleteConfirmTitle'),
      t('home.alerts.deleteConfirmBody', { storeName }),
      t('home.alerts.deleteConfirmAction'),
      async () => {
        setIsMenuOpen(false);
        const res = await deleteAccount();
        if (res.ok) {
          showAlert(t('home.alerts.deletedTitle'), t('home.alerts.deletedBody'));
        } else {
          showAlert(t('common.error'), res.error ?? t('home.alerts.deleteFailedBody'));
        }
      }
    );
  }, [deleteAccount, storeName, t]);

  const handleQuizAction = useCallback(() => {
    if (!isInitialized) return;
    if (!isMyCompleted) {
      router.push('/quiz');
    } else if (!isPartnerCompleted) {
      router.push('/waiting');
    } else {
      router.push('/result');
    }
  }, [isInitialized, isMyCompleted, isPartnerCompleted]);

  const handleOpenHistory = useCallback(() => {
    router.push('/history');
  }, []);

  const handleOpenCalendar = useCallback(() => {
    router.push({ pathname: '/history', params: { openCalendar: '1' } });
  }, []);

  const handleOpenPlans = useCallback(() => {
    router.push({ pathname: '/ai-report', params: { focus: 'plans' } });
  }, []);

  const handleOpenLeaveModal = useCallback(() => {
    setIsMenuOpen(false);
    setIsLeaveModalOpen(true);
  }, []);

  const handleOpenRelinkModal = useCallback(() => {
    setIsMenuOpen(false);
    setIsRelinkModalOpen(true);
  }, []);

  const handleOpenReflectionBeforeLeave = useCallback(() => {
    setIsLeaveModalOpen(false);
    router.push({ pathname: '/ai-report', params: { mode: 'reflection' } });
  }, []);

  const actionCard = (
    <TodayActionCard
      questions={questions}
      todayDate={todayDate}
      locale={locale}
      isMyCompleted={isMyCompleted}
      isPartnerCompleted={isPartnerCompleted}
      matchPercentage={matchSummary.percentage}
      onPressAction={handleQuizAction}
    />
  );

  return (
    <View style={styles.outerContainer}>
      <TutorialModal
        visible={isTutorialVisible && !isAppLockOverlayVisible}
        onClose={completeTutorial}
      />

      <Stack.Screen
        options={{
          title: 'Kotaeai',
          headerTitleAlign: 'left',
          headerTitle: () => <KotaeaiLogo />,
          headerRight: () => (
            <TouchableOpacity
              onPress={() => setIsMenuOpen(true)}
              style={styles.headerMenuButton}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="menu-outline" size={26} color={colors.text} />
            </TouchableOpacity>
          ),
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
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={refreshState}
            tintColor={colors.primary}
          />
        }
      >
        {!isSupabaseReady && (
          <View style={styles.noticeBanner}>
            <Ionicons name="information-circle-outline" size={18} color={colors.warningText} />
            <Text style={styles.noticeBannerText}>{t('home.supabaseLocalNotice')}</Text>
          </View>
        )}

        {authError && (
          <View style={styles.authErrorBanner}>
            <View style={styles.authErrorRow}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.dangerText} />
              <Text style={[styles.noticeBannerText, { color: colors.dangerText }]}>
                {authError}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.retryConnectBtn}
              activeOpacity={0.8}
              disabled={retryingConnect || isLoading}
              onPress={() => void handleRetryConnect()}
            >
              {retryingConnect || isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh-outline" size={15} color="#FFFFFF" />
              )}
              <Text style={styles.retryConnectBtnText}>{t('home.retryConnect')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {isInitialized && isPairConnected ? (
          <>
            <CompactPairHeader
              myName={myName}
              partnerName={partnerName}
              pairStats={pairStats}
              onSaveName={handleSaveName}
              onOpenHistory={handleOpenHistory}
            />

            {actionCard}

            <TouchableOpacity
              style={[styles.customEntryCard, shadows.cardSmall]}
              activeOpacity={0.82}
              onPress={() => router.push('/custom-questions')}
            >
              <View style={styles.customEntryIconBox}>
                <Ionicons name="create-outline" size={20} color={colors.primaryDark} />
              </View>
              <View style={styles.customEntryTexts}>
                <View style={styles.customEntryTitleRow}>
                  <Text style={styles.customEntryTitle}>{t('home.customCard.title')}</Text>
                  {!isPairPremium ? (
                    <View style={styles.customEntryPremiumPill}>
                      <Ionicons name="diamond" size={10} color={colors.warningText} />
                      <Text style={styles.customEntryPremiumPillText}>
                        {t('home.customCard.badgePremium')}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.customEntrySub} numberOfLines={2}>
                  {unansweredCustomQuestionsCount > 0
                    ? t('home.customCard.subUnanswered', {
                        count: unansweredCustomQuestionsCount,
                      })
                    : isPairPremium
                      ? t('home.customCard.subReady')
                      : t('home.customCard.subFree')}
                </Text>
              </View>
              {unansweredCustomQuestionsCount > 0 ? (
                <View style={styles.customEntryBadge}>
                  <Text style={styles.customEntryBadgeText}>{unansweredCustomQuestionsCount}</Text>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            <PastCatchUpCard
              isPairPremium={isPairPremium}
              partnerName={partnerName}
              myPastUnansweredDays={pairStats.myPastUnansweredDays}
              pastPartnerAnsweredUnansweredDays={pairStats.pastPartnerAnsweredUnansweredDays}
              onOpenCalendar={handleOpenCalendar}
              onOpenPlans={handleOpenPlans}
            />

            <CoupleTreeView
              totalRevealedDays={pairStats.totalRevealedDays}
              pairSeed={pairId}
            />
          </>
        ) : (
          <>
            <UnpairedCard
              isInitialized={isInitialized}
              hasPair={hasPair}
              pairCode={pairCode}
              myName={myName}
              inputCode={inputCode}
              autoFilledFromLink={autoFilledFromLink}
              copied={copied}
              submitting={submitting}
              onChangeInputCode={setManualInputCode}
              onSaveName={handleSaveName}
              onCreatePair={() => void handleCreatePair()}
              onConnect={() => void handleConnect()}
              onOpenQrScanner={() => setIsQrScannerOpen(true)}
              onOpenInviteQrModal={() => setIsInviteQrModalOpen(true)}
              onShareInvite={() => void handleShareInvite()}
              onCopyCode={() => void handleCopyCode()}
              onRefreshState={() => void refreshState()}
              onRegenerateInviteCode={() => void handleRegenerateInviteCode()}
              onLeavePair={handleOpenLeaveModal}
            />

            {isInitialized && (!isSupabaseReady || hasPair) && actionCard}
          </>
        )}
      </ScrollView>

      <HomeMenuDrawer
        visible={isMenuOpen}
        isPairConnected={isPairConnected}
        hasPair={hasPair}
        isSupabaseReady={isSupabaseReady}
        isAnonymous={accountAuth.isAnonymous}
        pairCode={pairCode}
        myName={myName}
        partnerName={partnerName}
        myUnansweredDays={pairStats.myUnansweredDays}
        unansweredCustomQuestionsCount={unansweredCustomQuestionsCount}
        onClose={() => setIsMenuOpen(false)}
        onOpenHistory={() => {
          setIsMenuOpen(false);
          router.push('/history');
        }}
        onOpenCustomQuestions={() => {
          setIsMenuOpen(false);
          router.push('/custom-questions');
        }}
        onOpenAiReport={() => {
          setIsMenuOpen(false);
          router.push('/ai-report');
        }}
        onOpenSettings={() => {
          setIsMenuOpen(false);
          router.push('/settings');
        }}
        onOpenTutorial={() => {
          setIsMenuOpen(false);
          showTutorial();
        }}
        onOpenRelinkModal={handleOpenRelinkModal}
        onShareInvite={() => {
          setIsMenuOpen(false);
          void handleShareInvite();
        }}
        onOpenLeavePair={handleOpenLeaveModal}
        onDeleteAccount={handleDeleteAccount}
      />

      <LeavePairModal
        visible={isLeaveModalOpen}
        isPairConnected={isPairConnected}
        onClose={() => setIsLeaveModalOpen(false)}
        onLeavePair={leavePair}
        onLeavePairAndBlock={leavePairAndBlock}
        onOpenReflection={handleOpenReflectionBeforeLeave}
      />

      <RelinkCodeModal
        visible={isRelinkModalOpen}
        onClose={() => setIsRelinkModalOpen(false)}
        onIssueRelinkCode={issuePairRelinkCode}
      />

      <PairingQrModal
        visible={isInviteQrModalOpen && Boolean(pairCode) && !isPairConnected}
        pairCode={pairCode}
        qrValue={inviteQrPayload}
        copied={copied}
        isPairConnected={isPairConnected}
        isSupabaseReady={isSupabaseReady}
        onClose={() => setIsInviteQrModalOpen(false)}
        onCopyCode={handleCopyCode}
        onShareInvite={handleShareInvite}
        onPollConnection={handlePollInviteConnection}
        onConnectedDetected={handleInviteQrConnectedDetected}
      />

      <QrScannerModal
        visible={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onJoinWithCode={(code) => joinPair(code)}
        onJoinSuccess={handleJoinCompletedFeedback}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    outerContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    headerMenuButton: {
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    contentContainer: {
      padding: 18,
      paddingBottom: 40,
    },
    noticeBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.warningBg,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 14,
      padding: 12,
      marginBottom: 14,
    },
    authErrorBanner: {
      backgroundColor: colors.dangerBg,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      borderRadius: 14,
      padding: 12,
      marginBottom: 14,
      gap: 10,
    },
    authErrorRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
    },
    retryConnectBtn: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.dangerButton,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 10,
    },
    retryConnectBtnText: {
      color: '#FFFFFF',
      fontSize: 12.5,
      fontWeight: '700',
      lineHeight: 18,
    },
    noticeBannerText: {
      flex: 1,
      fontSize: 12,
      color: colors.warningText,
      lineHeight: 19,
    },
    customEntryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.card,
      borderRadius: 16,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 14,
    },
    customEntryIconBox: {
      width: 38,
      height: 38,
      borderRadius: 11,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customEntryTexts: {
      flex: 1,
      gap: 2,
    },
    customEntryTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexWrap: 'wrap',
    },
    customEntryTitle: {
      fontSize: 14.5,
      fontWeight: '800',
      color: colors.text,
    },
    customEntryPremiumPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: colors.warningBg,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 1.5,
    },
    customEntryPremiumPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: colors.warningText,
    },
    customEntrySub: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
    },
    customEntryBadge: {
      minWidth: 22,
      height: 22,
      borderRadius: 11,
      paddingHorizontal: 6,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    customEntryBadgeText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: '#FFFFFF',
    },
  });
