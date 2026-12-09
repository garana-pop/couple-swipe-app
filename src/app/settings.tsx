import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useAppLock } from '../context/AppLockContext';
import { COLORS, SHADOWS } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import { formatTimeHHMM } from '../i18n/format';
import { showAlert, showConfirm } from '../lib/alert';
import { suppressNextAppLockReturn } from '../lib/appLock';
import { getLegalUrls, getStoreName, openExternalLink } from '../lib/links';

type SettingsSectionKey = 'reminder' | 'push' | 'customQuestions' | 'appLock' | 'account' | 'legal';

const TIME_PRESETS: { label: string; hour: number; minute: number }[] = [
  { label: '02:00', hour: 2, minute: 0 },
  { label: '07:00', hour: 7, minute: 0 },
  { label: '12:00', hour: 12, minute: 0 },
  { label: '18:00', hour: 18, minute: 0 },
  { label: '22:00', hour: 22, minute: 0 },
];

const SWITCH_WEB_THUMB_PROPS =
  Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as Record<string, unknown>) : {};

function SettingsSwitch({
  value,
  onValueChange,
  disabled,
}: {
  value: boolean;
  onValueChange: (nextValue: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: COLORS.border, true: COLORS.primary }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={COLORS.border}
      {...SWITCH_WEB_THUMB_PROPS}
    />
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const legalUrls = getLegalUrls(locale);
  const storeName = getStoreName();

  const {
    isSupabaseReady,
    hasPair,
    accountAuth,
    dailyReminder,
    partnerNotificationEnabled,
    skipCustomQuestionConfirm,
    setSkipCustomQuestionConfirm,
    enableDailyReminder,
    disableDailyReminder,
    enablePartnerNotification,
    disablePartnerNotification,
    linkGoogle,
    signInWithGoogle,
  } = useApp();

  const {
    isEnabled: isAppLockEnabled,
    isAuthenticating: appLockAuthenticating,
    enableAppLock,
    disableAppLock,
  } = useAppLock();

  const [expandedSections, setExpandedSections] = useState<Record<SettingsSectionKey, boolean>>({
    reminder: false,
    push: false,
    customQuestions: false,
    appLock: false,
    account: false,
    legal: false,
  });
  const [reminderBusy, setReminderBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [appLockBusy, setAppLockBusy] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const toggleSection = (key: SettingsSectionKey) => {
    setExpandedSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleToggleReminder = async (nextValue: boolean) => {
    setReminderBusy(true);
    try {
      if (nextValue) {
        const res = await enableDailyReminder(dailyReminder.hour, dailyReminder.minute);
        if (!res.ok) {
          showAlert(
            t('settings.reminder.errorTitle'),
            res.error ?? t('settings.reminder.enableFailed')
          );
        } else {
          showAlert(
            t('settings.reminder.enabledTitle'),
            t('settings.reminder.enabledBody', {
              time: formatTimeHHMM(dailyReminder.hour, dailyReminder.minute),
            })
          );
        }
      } else {
        await disableDailyReminder();
      }
    } finally {
      setReminderBusy(false);
    }
  };

  const handleChangeTime = async (hour: number, minute: number) => {
    setReminderBusy(true);
    try {
      const res = await enableDailyReminder(hour, minute);
      if (!res.ok) {
        showAlert(
          t('settings.reminder.errorTitle'),
          res.error ?? t('settings.reminder.timeUpdateFailed')
        );
      }
    } finally {
      setReminderBusy(false);
    }
  };

  const handleStepTime = (deltaMinutes: number) => {
    const totalMinutes = (dailyReminder.hour * 60 + dailyReminder.minute + deltaMinutes + 1440) % 1440;
    const nextHour = Math.floor(totalMinutes / 60);
    const nextMinute = totalMinutes % 60;
    void handleChangeTime(nextHour, nextMinute);
  };

  const handleTogglePartnerNotification = async (nextValue: boolean) => {
    setPushBusy(true);
    try {
      if (nextValue) {
        const res = await enablePartnerNotification();
        if (!res.ok && (res.status === 'permission_denied' || res.status === 'error')) {
          showAlert(
            t('settings.push.statusAlertTitle'),
            res.error ?? t('settings.push.statusAlertFallback')
          );
        }
      } else {
        await disablePartnerNotification();
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleOpenDeviceSettings = async () => {
    try {
      suppressNextAppLockReturn(60_000);
      await Linking.openSettings();
    } catch {
      // 設定画面を開けない環境では無視
    }
  };

  const handleToggleAppLock = async (nextValue: boolean) => {
    if (appLockBusy || appLockAuthenticating) return;
    setAppLockBusy(true);
    try {
      if (nextValue) {
        const res = await enableAppLock();
        if (!res.ok) {
          if (res.reason === 'cancelled') return;
          if (res.reason === 'not_enrolled') {
            showConfirm(
              t('settings.appLock.notEnrolledTitle'),
              t('settings.appLock.notEnrolledAlertBody'),
              t('appLock.screen.openSettingsButton'),
              () => {
                void handleOpenDeviceSettings();
              }
            );
          } else if (res.reason === 'lockout') {
            showAlert(t('settings.appLock.errorTitle'), t('settings.appLock.lockoutError'));
          } else if (res.reason === 'web_unsupported') {
            showAlert(t('settings.appLock.errorTitle'), t('settings.appLock.webUnsupported'));
          } else {
            showAlert(t('settings.appLock.errorTitle'), t('settings.appLock.enableFailed'));
          }
        }
      } else {
        const res = await disableAppLock();
        if (!res.ok) {
          if (res.reason === 'cancelled') return;
          if (res.reason === 'lockout') {
            showAlert(t('settings.appLock.errorTitle'), t('settings.appLock.lockoutError'));
          } else {
            showAlert(t('settings.appLock.errorTitle'), t('settings.appLock.disableFailed'));
          }
        }
      }
    } finally {
      setAppLockBusy(false);
    }
  };

  const handleLinkGoogle = async () => {
    setAuthBusy(true);
    try {
      const res = await linkGoogle();
      if (res.cancelled || res.redirecting) return;
      if (res.ok) {
        showAlert(t('settings.account.linkedAlertTitle'), t('settings.account.linkedAlertBody'));
      } else {
        showAlert(
          t('settings.account.linkErrorTitle'),
          res.error ?? t('settings.account.linkErrorBody')
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignInWithGoogle = () => {
    const runSignIn = async () => {
      setAuthBusy(true);
      try {
        const res = await signInWithGoogle();
        if (res.cancelled || res.redirecting) return;
        if (res.ok) {
          showAlert(t('settings.account.restoredTitle'), t('settings.account.restoredBody'));
          router.replace('/');
        } else {
          showAlert(
            t('settings.account.loginErrorTitle'),
            res.error ?? t('settings.account.loginErrorBody')
          );
        }
      } finally {
        setAuthBusy(false);
      }
    };

    if (hasPair && accountAuth.isAnonymous) {
      showConfirm(
        t('settings.account.restoreConfirmTitle'),
        t('settings.account.restoreConfirmBody'),
        t('settings.account.restoreConfirmAction'),
        runSignIn
      );
      return;
    }

    void runSignIn();
  };

  const reminderTimeText = formatTimeHHMM(dailyReminder.hour, dailyReminder.minute);
  const subscriptionsLabel =
    Platform.OS === 'ios' ? t('links.subscriptionsIos') : t('links.subscriptionsAndroid');

  return (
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
      {/* 1. 毎日のローカル通知 */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.reminder }}
          onPress={() => toggleSection('reminder')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FDF1EC' }]}>
              <Ionicons name="notifications-outline" size={20} color={COLORS.primary} />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.reminder.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.reminder.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.statusBadge,
                dailyReminder.enabled ? styles.statusBadgePositive : styles.statusBadgeNeutral,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  dailyReminder.enabled
                    ? styles.statusBadgeTextPositive
                    : styles.statusBadgeTextNeutral,
                ]}
                numberOfLines={1}
              >
                {dailyReminder.enabled ? reminderTimeText : t('settings.reminder.badgeOff')}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.reminder ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.reminder && (
          <View style={styles.accordionBody}>
            <View style={styles.toggleRow}>
              <Text style={styles.toggleRowLabel}>{t('settings.reminder.toggleLabel')}</Text>
              <SettingsSwitch
                value={dailyReminder.enabled}
                onValueChange={handleToggleReminder}
                disabled={reminderBusy || Platform.OS === 'web'}
              />
            </View>

            <View style={styles.timeBox}>
              <Text style={styles.timeBoxLabel}>{t('settings.reminder.timeLabel')}</Text>
              <View style={styles.timeStepperRow}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  disabled={reminderBusy || Platform.OS === 'web'}
                  onPress={() => handleStepTime(-30)}
                >
                  <Ionicons name="remove" size={18} color={COLORS.primaryDark} />
                </TouchableOpacity>
                <Text style={styles.timeValue}>{reminderTimeText}</Text>
                <TouchableOpacity
                  style={styles.stepBtn}
                  disabled={reminderBusy || Platform.OS === 'web'}
                  onPress={() => handleStepTime(30)}
                >
                  <Ionicons name="add" size={18} color={COLORS.primaryDark} />
                </TouchableOpacity>
              </View>

              <View style={styles.presetRow}>
                {TIME_PRESETS.map((preset) => {
                  const selected =
                    dailyReminder.hour === preset.hour && dailyReminder.minute === preset.minute;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[styles.presetChip, selected && styles.presetChipActive]}
                      disabled={reminderBusy || Platform.OS === 'web'}
                      onPress={() => void handleChangeTime(preset.hour, preset.minute)}
                    >
                      <Text style={[styles.presetChipText, selected && styles.presetChipTextActive]}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </View>

      {/* 2. パートナー回答プッシュ通知 */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.push }}
          onPress={() => toggleSection('push')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#F0F5F9' }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color="#4D779E" />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.push.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.push.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.statusBadge,
                partnerNotificationEnabled ? styles.statusBadgePositive : styles.statusBadgeNeutral,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  partnerNotificationEnabled
                    ? styles.statusBadgeTextPositive
                    : styles.statusBadgeTextNeutral,
                ]}
                numberOfLines={1}
              >
                {partnerNotificationEnabled
                  ? t('settings.push.badgeOn')
                  : t('settings.push.badgeOff')}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.push ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.push && (
          <View style={styles.accordionBody}>
            <View style={[styles.toggleRow, styles.toggleRowLast]}>
              <Text style={styles.toggleRowLabel}>{t('settings.push.toggleLabel')}</Text>
              <SettingsSwitch
                value={partnerNotificationEnabled}
                onValueChange={handleTogglePartnerNotification}
                disabled={pushBusy || Platform.OS === 'web'}
              />
            </View>
          </View>
        )}
      </View>

      {/* 2.5. ふたり専用質問の作成確認設定 */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.customQuestions }}
          onPress={() => toggleSection('customQuestions')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FDF1EC' }]}>
              <Ionicons name="create-outline" size={20} color={COLORS.primaryDark} />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.customQuestions.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.customQuestions.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.statusBadge,
                !skipCustomQuestionConfirm ? styles.statusBadgePositive : styles.statusBadgeNeutral,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  !skipCustomQuestionConfirm
                    ? styles.statusBadgeTextPositive
                    : styles.statusBadgeTextNeutral,
                ]}
                numberOfLines={1}
              >
                {!skipCustomQuestionConfirm
                  ? t('settings.push.badgeOn')
                  : t('settings.push.badgeOff')}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.customQuestions ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.customQuestions && (
          <View style={styles.accordionBody}>
            <View style={[styles.toggleRow, styles.toggleRowLast]}>
              <Text style={styles.toggleRowLabel}>
                {t('settings.customQuestions.confirmToggleTitle')}
              </Text>
              <SettingsSwitch
                value={!skipCustomQuestionConfirm}
                onValueChange={(showConfirmPopup) => {
                  void setSkipCustomQuestionConfirm(!showConfirmPopup);
                }}
              />
            </View>
          </View>
        )}
      </View>

      {/* 2.8. アプリロック（プライバシー保護） */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.appLock }}
          onPress={() => toggleSection('appLock')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#EFE9E1' }]}>
              <Ionicons name="lock-closed-outline" size={20} color={COLORS.darkCard} />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.appLock.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.appLock.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.statusBadge,
                isAppLockEnabled ? styles.statusBadgePositive : styles.statusBadgeNeutral,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  isAppLockEnabled
                    ? styles.statusBadgeTextPositive
                    : styles.statusBadgeTextNeutral,
                ]}
                numberOfLines={1}
              >
                {isAppLockEnabled ? t('settings.push.badgeOn') : t('settings.push.badgeOff')}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.appLock ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.appLock && (
          <View style={styles.accordionBody}>
            <View style={[styles.toggleRow, styles.toggleRowLast]}>
              <Text style={styles.toggleRowLabel}>{t('settings.appLock.toggleLabel')}</Text>
              <SettingsSwitch
                value={isAppLockEnabled}
                onValueChange={handleToggleAppLock}
                disabled={appLockBusy || appLockAuthenticating || Platform.OS === 'web'}
              />
            </View>
          </View>
        )}
      </View>

      {/* 3. アカウント保護・機種変更引き継ぎ */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.account }}
          onPress={() => toggleSection('account')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#F2F7F4' }]}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#4A7C59" />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.account.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.account.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View
              style={[
                styles.statusBadge,
                accountAuth.isAnonymous ? styles.statusBadgeWarn : styles.statusBadgePositive,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  accountAuth.isAnonymous
                    ? styles.statusBadgeTextWarn
                    : styles.statusBadgeTextPositive,
                ]}
                numberOfLines={1}
              >
                {accountAuth.isAnonymous
                  ? t('settings.account.badgeAnon')
                  : t('settings.account.badgeLinked')}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.account ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.account && (
          <View style={styles.accordionBody}>
            {!accountAuth.isAnonymous ? (
              <View style={styles.linkedInfoBox}>
                <Ionicons name="logo-google" size={18} color="#4A7C59" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.linkedTitle}>{t('settings.account.linkedTitle')}</Text>
                  {accountAuth.email ? (
                    <Text style={styles.linkedEmail}>{accountAuth.email}</Text>
                  ) : null}
                </View>
              </View>
            ) : (
              <>
                <Text style={styles.descText}>{t('settings.account.anonDesc')}</Text>

                <TouchableOpacity
                  style={styles.googlePrimaryBtn}
                  activeOpacity={0.85}
                  disabled={authBusy || !isSupabaseReady}
                  onPress={handleLinkGoogle}
                >
                  {authBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="logo-google" size={17} color="#FFFFFF" />
                      <Text style={styles.googlePrimaryBtnText}>
                        {t('settings.account.linkBtn')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.googleSecondaryBtn}
                  activeOpacity={0.8}
                  disabled={authBusy || !isSupabaseReady}
                  onPress={handleSignInWithGoogle}
                >
                  <Ionicons name="log-in-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.googleSecondaryBtnText}>
                    {t('settings.account.restoreBtn')}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </View>

      {/* 4. 規約・プライバシーポリシー・解約案内 */}
      <View style={[styles.card, SHADOWS.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.legal }}
          onPress={() => toggleSection('legal')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#F5EFE8' }]}>
              <Ionicons name="document-text-outline" size={20} color={COLORS.primaryDark} />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.legal.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.legal.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <Ionicons
              name={expandedSections.legal ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.legal && (
          <View style={styles.accordionBody}>
            <View style={styles.legalLinksList}>
              <TouchableOpacity
                style={styles.legalRow}
                activeOpacity={0.75}
                onPress={() =>
                  void openExternalLink(legalUrls.privacyPolicy, t('links.privacyPolicy'))
                }
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="shield-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.privacy')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={COLORS.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalRow}
                activeOpacity={0.75}
                onPress={() =>
                  void openExternalLink(legalUrls.termsOfService, t('links.termsOfService'))
                }
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="reader-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.terms')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={COLORS.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalRow}
                activeOpacity={0.75}
                onPress={() => void openExternalLink(legalUrls.subscriptions, subscriptionsLabel)}
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="card-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.legalRowText}>
                    {t('settings.legal.subscriptions', { storeName })}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={15} color={COLORS.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.legalRow, styles.legalRowLast]}
                activeOpacity={0.75}
                onPress={() =>
                  void openExternalLink(legalUrls.accountDeletion, t('links.accountDeletion'))
                }
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="person-remove-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.accountDeletion')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      <TouchableOpacity
        style={styles.backButton}
        activeOpacity={0.8}
        onPress={() => router.back()}
      >
        <Ionicons name="arrow-back" size={16} color={COLORS.text} />
        <Text style={styles.backButtonText}>{t('common.backHome')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  contentContainer: {
    padding: 18,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
    minWidth: 0,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  accordionBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toggleRowLast: {
    marginBottom: 0,
  },
  toggleRowLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    lineHeight: 19,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardHeaderTexts: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.text,
    lineHeight: 20,
  },
  cardSubtitle: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
    lineHeight: 16,
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 9,
    flexShrink: 0,
  },
  statusBadgePositive: {
    backgroundColor: '#F0F6F2',
  },
  statusBadgeWarn: {
    backgroundColor: '#FDF3E7',
  },
  statusBadgeNeutral: {
    backgroundColor: COLORS.surface,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 15,
  },
  statusBadgeTextPositive: {
    color: '#4A7C59',
  },
  statusBadgeTextWarn: {
    color: '#C97A2B',
  },
  statusBadgeTextNeutral: {
    color: COLORS.textMuted,
  },
  descText: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    lineHeight: 20,
    marginBottom: 14,
  },
  timeBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  timeBoxLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: 8,
  },
  timeStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    marginBottom: 12,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeValue: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.text,
    letterSpacing: 1,
    minWidth: 92,
    textAlign: 'center',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  presetChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  presetChipTextActive: {
    color: '#FFFFFF',
  },
  linkedInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F2F7F4',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C8E2D1',
  },
  linkedTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#3B6347',
    lineHeight: 19,
    marginBottom: 2,
  },
  linkedEmail: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  googlePrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  googlePrimaryBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 19,
  },
  googleSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  googleSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 19,
  },
  legalLinksList: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  legalRowLast: {
    borderBottomWidth: 0,
  },
  legalRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  legalRowText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    lineHeight: 19,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    gap: 6,
    marginTop: 6,
  },
  backButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
    lineHeight: 20,
  },
});
