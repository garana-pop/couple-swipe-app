import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import i18n, { getCurrentLocale } from '../i18n';
import { showAlert, showConfirm } from './alert';
import { suppressNextAppLockReturn } from './appLock';

export const SUPPORT_EMAIL = 'hoshimi1006@gmail.com';

export interface FeedbackDiagnostics {
  version: string;
  platform: string;
  osVersion: string;
  locale: string;
}

export function getFeedbackDiagnostics(): FeedbackDiagnostics {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const platform = Platform.OS;
  const osVersion = Platform.Version != null ? String(Platform.Version) : 'unknown';
  const locale = getCurrentLocale();
  return { version, platform, osVersion, locale };
}

export function buildFeedbackMailtoUrl(diag: FeedbackDiagnostics = getFeedbackDiagnostics()): string {
  const subject = i18n.t('settings.feedback.mailSubject', { version: diag.version });
  const body = i18n.t('settings.feedback.mailBody', {
    version: diag.version,
    platform: diag.platform,
    osVersion: diag.osVersion,
    locale: diag.locale,
  });
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export async function openFeedbackEmail(): Promise<void> {
  const mailtoUrl = buildFeedbackMailtoUrl();

  const showFallback = () => {
    showConfirm(
      i18n.t('settings.feedback.fallbackTitle'),
      i18n.t('settings.feedback.fallbackBody', { email: SUPPORT_EMAIL }),
      i18n.t('settings.feedback.copyEmailBtn'),
      () => {
        void Clipboard.setStringAsync(SUPPORT_EMAIL).then(() => {
          showAlert(
            i18n.t('settings.feedback.copiedTitle'),
            i18n.t('settings.feedback.copiedBody', { email: SUPPORT_EMAIL })
          );
        });
      }
    );
  };

  try {
    if (Platform.OS !== 'web') {
      const canOpen = await Linking.canOpenURL(mailtoUrl);
      if (!canOpen) {
        showFallback();
        return;
      }
      suppressNextAppLockReturn(60_000);
    }
    await Linking.openURL(mailtoUrl);
  } catch {
    showFallback();
  }
}
