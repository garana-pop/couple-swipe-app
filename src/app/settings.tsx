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
import { IS_PROMO_STUDIO_ENABLED, usePromoMode } from '../context/PromoModeContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ThemeColors, ThemePreference } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import { formatTimeHHMM } from '../i18n/format';
import { showAlert, showConfirm } from '../lib/alert';
import { suppressNextAppLockReturn } from '../lib/appLock';
import { openFeedbackEmail } from '../lib/feedback';
import { getLegalUrls, getStoreName, openExternalLink } from '../lib/links';

type SettingsSectionKey =
  | 'appearance'
  | 'reminder'
  | 'push'
  | 'appLock'
  | 'account'
  | 'legal';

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
  const { colors } = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.border}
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
  const { colors, shadows, isDark, themePreference, setThemePreference } = useTheme();
  const styles = useThemedStyles(createStyles);

  const {
    isSupabaseReady,
    hasPair,
    accountAuth,
    dailyReminder,
    partnerNotificationEnabled,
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
  const { state: promoState, openStudio: openPromoStudio } = usePromoMode();

  const [expandedSections, setExpandedSections] = useState<Record<SettingsSectionKey, boolean>>({
    appearance: false,
    reminder: false,
    push: false,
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

  const appearanceBadgeText =
    themePreference === 'light'
      ? t('settings.appearance.statusLight')
      : themePreference === 'dark'
        ? t('settings.appearance.statusDark')
        : isDark
          ? t('settings.appearance.statusSystemDark')
          : t('settings.appearance.statusSystemLight');

  const themeOptions: { key: ThemePreference; label: string; icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline' }[] = [
    { key: 'system', label: t('settings.appearance.system'), icon: 'phone-portrait-outline' },
    { key: 'light', label: t('settings.appearance.light'), icon: 'sunny-outline' },
    { key: 'dark', label: t('settings.appearance.dark'), icon: 'moon-outline' },
  ];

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
      {/* 0. 外観・テーマ（ライト / ダーク / OS連動） */}
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.appearance }}
          onPress={() => toggleSection('appearance')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons
                name={isDark ? 'moon-outline' : 'sunny-outline'}
                size={20}
                color={colors.primary}
              />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.appearance.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.appearance.sub')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <View style={[styles.statusBadge, styles.statusBadgeNeutral]}>
              <Text
                style={[styles.statusBadgeText, styles.statusBadgeTextNeutral]}
                numberOfLines={1}
              >
                {appearanceBadgeText}
              </Text>
            </View>
            <Ionicons
              name={expandedSections.appearance ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.appearance && (
          <View style={styles.accordionBody}>
            <Text style={styles.descText}>{t('settings.appearance.desc')}</Text>
            <View style={styles.themeSegmentRow}>
              {themeOptions.map((opt) => {
                const active = themePreference === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.themeSegmentBtn, active && styles.themeSegmentBtnActive]}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => void setThemePreference(opt.key)}
                  >
                    <Ionicons
                      name={opt.icon}
                      size={16}
                      color={active ? '#FFFFFF' : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.themeSegmentBtnText,
                        active && styles.themeSegmentBtnTextActive,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </View>

      {/* 1. 毎日のローカル通知 */}
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.reminder }}
          onPress={() => toggleSection('reminder')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="notifications-outline" size={20} color={colors.primary} />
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
              color={colors.textMuted}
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
                  <Ionicons name="remove" size={18} color={colors.primaryDark} />
                </TouchableOpacity>
                <Text style={styles.timeValue}>{reminderTimeText}</Text>
                <TouchableOpacity
                  style={styles.stepBtn}
                  disabled={reminderBusy || Platform.OS === 'web'}
                  onPress={() => handleStepTime(30)}
                >
                  <Ionicons name="add" size={18} color={colors.primaryDark} />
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
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.push }}
          onPress={() => toggleSection('push')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.partnerTagBg }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.partnerTagText} />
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
              color={colors.textMuted}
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

      {/* 2.8. アプリロック（プライバシー保護） */}
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.appLock }}
          onPress={() => toggleSection('appLock')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.surface }]}>
              <Ionicons name="lock-closed-outline" size={20} color={colors.text} />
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
              color={colors.textMuted}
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
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.account }}
          onPress={() => toggleSection('account')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.successBg }]}>
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.successText} />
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
              color={colors.textMuted}
            />
          </View>
        </TouchableOpacity>

        {expandedSections.account && (
          <View style={styles.accordionBody}>
            {!accountAuth.isAnonymous ? (
              <View style={styles.linkedInfoBox}>
                <Ionicons name="logo-google" size={18} color={colors.successText} />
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
                  <Ionicons name="log-in-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.googleSecondaryBtnText}>
                    {t('settings.account.restoreBtn')}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </View>

      {/* 3.5. ご意見・不具合の報告 */}
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          onPress={() => void openFeedbackEmail()}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="mail-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.cardHeaderTexts}>
              <Text style={styles.cardTitle}>{t('settings.feedback.title')}</Text>
              <Text style={styles.cardSubtitle} numberOfLines={1}>
                {t('settings.feedback.subtitle')}
              </Text>
            </View>
          </View>
          <View style={styles.headerRightGroup}>
            <Ionicons name="open-outline" size={16} color={colors.textMuted} />
          </View>
        </TouchableOpacity>
      </View>

      {/* 4. 規約・プライバシーポリシー・解約案内 */}
      <View style={[styles.card, shadows.cardSmall]}>
        <TouchableOpacity
          style={styles.accordionHeader}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: expandedSections.legal }}
          onPress={() => toggleSection('legal')}
        >
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconBox, { backgroundColor: colors.surface }]}>
              <Ionicons name="document-text-outline" size={20} color={colors.primaryDark} />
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
              color={colors.textMuted}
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
                  <Ionicons name="shield-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.privacy')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={colors.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalRow}
                activeOpacity={0.75}
                onPress={() =>
                  void openExternalLink(legalUrls.termsOfService, t('links.termsOfService'))
                }
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="reader-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.terms')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={colors.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.legalRow}
                activeOpacity={0.75}
                onPress={() => void openExternalLink(legalUrls.subscriptions, subscriptionsLabel)}
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="card-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.legalRowText}>
                    {t('settings.legal.subscriptions', { storeName })}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={15} color={colors.textMuted} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.legalRow, styles.legalRowLast]}
                activeOpacity={0.75}
                onPress={() =>
                  void openExternalLink(legalUrls.accountDeletion, t('links.accountDeletion'))
                }
              >
                <View style={styles.legalRowLeft}>
                  <Ionicons name="person-remove-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.legalRowText}>{t('settings.legal.accountDeletion')}</Text>
                </View>
                <Ionicons name="open-outline" size={15} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>

      {IS_PROMO_STUDIO_ENABLED ? (
        <View style={[styles.card, shadows.cardSmall]}>
          <TouchableOpacity
            style={styles.accordionHeader}
            activeOpacity={0.75}
            onPress={openPromoStudio}
          >
            <View style={styles.cardHeaderLeft}>
              <Ionicons name="videocam-outline" size={20} color={colors.primaryDark} />
              <View style={styles.cardHeaderTexts}>
                <Text style={styles.cardTitle}>撮影スタジオ（Promo Mode）</Text>
                <Text style={styles.cardSubtitle}>
                  木の種類・成長再生・質問カード・課金状態・演出の切替（開発限定）
                </Text>
              </View>
            </View>
            <View style={styles.headerRightGroup}>
              <View
                style={[
                  styles.statusBadge,
                  promoState.enabled ? styles.statusBadgePositive : styles.statusBadgeNeutral,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    promoState.enabled
                      ? styles.statusBadgeTextPositive
                      : styles.statusBadgeTextNeutral,
                  ]}
                >
                  {promoState.enabled ? 'ON' : 'OFF'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
          </TouchableOpacity>
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.backButton}
        activeOpacity={0.8}
        onPress={() => router.back()}
      >
        <Ionicons name="arrow-back" size={16} color={colors.text} />
        <Text style={styles.backButtonText}>{t('common.backHome')}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    contentContainer: {
      padding: 18,
      paddingBottom: 40,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 18,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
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
      borderTopColor: colors.border,
    },
    themeSegmentRow: {
      flexDirection: 'row',
      gap: 8,
    },
    themeSegmentBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    themeSegmentBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    themeSegmentBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
      flexShrink: 1,
    },
    themeSegmentBtnTextActive: {
      color: '#FFFFFF',
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      backgroundColor: colors.surface,
      borderRadius: 12,
      paddingHorizontal: 13,
      paddingVertical: 10,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    toggleRowLast: {
      marginBottom: 0,
    },
    toggleRowLabel: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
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
      color: colors.text,
      lineHeight: 20,
    },
    cardSubtitle: {
      fontSize: 11,
      color: colors.textMuted,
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
      backgroundColor: colors.successBg,
    },
    statusBadgeWarn: {
      backgroundColor: colors.warningBg,
    },
    statusBadgeNeutral: {
      backgroundColor: colors.surface,
    },
    statusBadgeText: {
      fontSize: 11,
      fontWeight: '800',
      lineHeight: 15,
    },
    statusBadgeTextPositive: {
      color: colors.successText,
    },
    statusBadgeTextWarn: {
      color: colors.warningText,
    },
    statusBadgeTextNeutral: {
      color: colors.textMuted,
    },
    descText: {
      fontSize: 12.5,
      color: colors.textMuted,
      lineHeight: 20,
      marginBottom: 14,
    },
    timeBox: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    timeBoxLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textMuted,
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
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    timeValue: {
      fontSize: 28,
      fontWeight: '900',
      color: colors.text,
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
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    presetChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    presetChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
    },
    presetChipTextActive: {
      color: '#FFFFFF',
    },
    linkedInfoBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.successBg,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.successBorder,
    },
    linkedTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.successText,
      lineHeight: 19,
      marginBottom: 2,
    },
    linkedEmail: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.text,
    },
    googlePrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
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
      backgroundColor: colors.card,
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    googleSecondaryBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 19,
    },
    legalLinksList: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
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
      borderBottomColor: colors.border,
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
      color: colors.text,
      lineHeight: 19,
    },
    backButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: colors.border,
      gap: 6,
      marginTop: 6,
    },
    backButtonText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      lineHeight: 20,
    },
  });
