import { Linking, Platform } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import i18n, { getCurrentLocale } from '../i18n';
import type { SupportedLocale } from '../i18n/locale';
import { showAlert } from './alert';
import { runWithAppLockBypass, suppressNextAppLockReturn } from './appLock';

export const APP_DISPLAY_NAME = 'Kotaeai';
export const APP_SHORT_NAME = 'Kotaeai';

const BASE_LEGAL_ORIGIN = 'https://garana-pop.github.io/couple-swipe-app';

export const STORE_APP_URLS = {
  android: 'https://play.google.com/store/apps/details?id=com.garanapop.coupleswipeapp',
  landing: `${BASE_LEGAL_ORIGIN}/`,
} as const;

export function getAppStoreShareUrl(): string {
  return STORE_APP_URLS.android;
}

export function sanitizeInviteCodeParam(
  raw: string | string[] | null | undefined
): string | null {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return null;
  const cleaned = first.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 4 || cleaned.length > 16) return null;
  return cleaned;
}

export function extractInviteCodeFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = ExpoLinking.parse(url);
    const fromParams =
      sanitizeInviteCodeParam(parsed.queryParams?.code as string | string[] | undefined) ??
      sanitizeInviteCodeParam(parsed.queryParams?.invite as string | string[] | undefined);
    if (fromParams) return fromParams;
  } catch {
    // フォールバック正規表現で抽出
  }
  const match = url.match(/[?&](?:code|invite)=([^&#]+)/i);
  if (!match?.[1]) return null;
  try {
    return sanitizeInviteCodeParam(decodeURIComponent(match[1]));
  } catch {
    return sanitizeInviteCodeParam(match[1]);
  }
}

export function getInviteShareUrl(
  code: string,
  locale: SupportedLocale = getCurrentLocale()
): string {
  const sanitized = sanitizeInviteCodeParam(code);
  if (!sanitized) return STORE_APP_URLS.android;
  const base = locale === 'ja' ? `${BASE_LEGAL_ORIGIN}/` : `${BASE_LEGAL_ORIGIN}/en/`;
  return `${base}?code=${encodeURIComponent(sanitized)}`;
}

export const STORE_SUBSCRIPTION_URLS = {
  android: 'https://play.google.com/store/account/subscriptions',
  ios: 'https://apps.apple.com/account/subscriptions',
} as const;

export function getStoreSubscriptionsUrl(): string {
  return Platform.OS === 'ios' ? STORE_SUBSCRIPTION_URLS.ios : STORE_SUBSCRIPTION_URLS.android;
}

export function getStoreName(): string {
  return Platform.OS === 'ios'
    ? i18n.t('common.storeNameIos')
    : i18n.t('common.storeNameAndroid');
}

export function getLegalUrls(locale: SupportedLocale = getCurrentLocale()) {
  const prefix = locale === 'ja' ? BASE_LEGAL_ORIGIN : `${BASE_LEGAL_ORIGIN}/en`;
  return {
    privacyPolicy: `${prefix}/privacy.html`,
    termsOfService: `${prefix}/terms.html`,
    accountDeletion: `${prefix}/account-deletion.html`,
    subscriptions: getStoreSubscriptionsUrl(),
    googlePlaySubscriptions: STORE_SUBSCRIPTION_URLS.android,
  };
}

export const LEGAL_URLS = {
  privacyPolicy: `${BASE_LEGAL_ORIGIN}/privacy.html`,
  termsOfService: `${BASE_LEGAL_ORIGIN}/terms.html`,
  accountDeletion: `${BASE_LEGAL_ORIGIN}/account-deletion.html`,
  googlePlaySubscriptions: STORE_SUBSCRIPTION_URLS.android,
} as const;

export async function openExternalLink(url: string, label: string): Promise<void> {
  if (!/^https:\/\//i.test(url)) {
    showAlert(
      i18n.t('links.openErrorTitle'),
      i18n.t('links.openErrorBody', { label, url: '' })
    );
    return;
  }

  try {
    if (Platform.OS === 'web') {
      await Linking.openURL(url);
      return;
    }
    if (
      url.startsWith('https://play.google.com/') ||
      url.startsWith('https://apps.apple.com/')
    ) {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        suppressNextAppLockReturn(60_000);
        await Linking.openURL(url);
        return;
      }
    }
    await runWithAppLockBypass(() => WebBrowser.openBrowserAsync(url), { maxDurationMs: 120_000 });
  } catch {
    showAlert(
      i18n.t('links.openErrorTitle'),
      i18n.t('links.openErrorBody', { label, url })
    );
  }
}
