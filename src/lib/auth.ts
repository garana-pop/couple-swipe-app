import { Platform } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import i18n from '../i18n';
import { runWithAppLockBypass } from './appLock';
import { supabase } from './supabase';

// Web で OAuth ポップアップ/リダイレクトから復帰した際のセッション完了処理
WebBrowser.maybeCompleteAuthSession();

const OAUTH_PENDING_TTL_MS = 10 * 60 * 1000; // 10分以内の自アプリ起点 OAuth のみコールバックを受理
let oauthFlowStartedAtMs = 0;

export function markOAuthFlowStarted(): void {
  oauthFlowStartedAtMs = Date.now();
}

export function clearOAuthFlowPending(): void {
  oauthFlowStartedAtMs = 0;
}

export function isOAuthFlowPending(): boolean {
  if (oauthFlowStartedAtMs <= 0) return false;
  if (Date.now() - oauthFlowStartedAtMs > OAUTH_PENDING_TTL_MS) {
    oauthFlowStartedAtMs = 0;
    return false;
  }
  return true;
}

function isTrustedAuthCallbackUrl(url: string): boolean {
  if (!url) return false;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return url.startsWith(`${window.location.origin}/`);
  }
  return /^couple-swipe-app:\/\/auth\/callback(?:[?#]|$)/i.test(url);
}

function parseRedirectParams(url: string): Record<string, string> {
  const result: Record<string, string> = {};
  const [withoutHash, hashPart] = url.split('#');
  const queryIndex = withoutHash.indexOf('?');
  const queryPart = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '';

  for (const segment of [queryPart, hashPart ?? '']) {
    if (!segment) continue;
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
      const rawVal = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
      try {
        const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
        const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
        if (key) result[key] = val;
      } catch {
        if (rawKey) result[rawKey] = rawVal;
      }
    }
  }

  return result;
}

export interface AccountAuthInfo {
  isAnonymous: boolean;
  email: string | null;
  isGoogleLinked: boolean;
}

export function extractAccountAuthInfo(user: User | null | undefined): AccountAuthInfo {
  if (!user) {
    return { isAnonymous: true, email: null, isGoogleLinked: false };
  }
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const hasGoogle = identities.some((identity) => identity.provider === 'google');
  const isAnonymous = Boolean(user.is_anonymous) && !hasGoogle && !user.email;
  return {
    isAnonymous,
    email: user.email ?? null,
    isGoogleLinked: hasGoogle,
  };
}

export function getAuthRedirectUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/settings`;
  }
  return makeRedirectUri({
    scheme: 'couple-swipe-app',
    path: 'auth/callback',
  });
}

function formatOAuthError(rawMessage: string, allowRawDetail = true): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('manual linking') || lower.includes('manual_linking')) {
    return i18n.t('errors.oauth.manualLinking');
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return i18n.t('errors.oauth.providerDisabled');
  }
  if (
    lower.includes('identity_already_exists') ||
    lower.includes('already linked') ||
    lower.includes('already registered')
  ) {
    return i18n.t('errors.oauth.identityAlreadyExists');
  }
  if (!allowRawDetail) {
    return i18n.t('errors.oauth.receiveFailed');
  }
  return i18n.t('errors.oauth.generic', { detail: rawMessage.slice(0, 120) });
}

/**
 * OAuth リダイレクト URL から PKCE code を検証してセッションを確定する
 * セキュリティ対策:
 * - 外部ディープリンク経由の任意 access_token / refresh_token 注入（セッション固定化攻撃）を完全拒否
 * - 信頼されたコールバック URL かつ PKCE (exchangeCodeForSession) のみ受理
 */
export async function completeAuthFromUrl(
  url: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  if (!isTrustedAuthCallbackUrl(url)) {
    return { ok: false, error: i18n.t('errors.oauth.receiveFailed') };
  }

  const params = parseRedirectParams(url);
  if (params.error || params.error_description || params.error_code) {
    // 外部URL由来エラー文字列の無加工表示によるフィッシング誘導を防ぐため既知エラーのみ変換
    return {
      ok: false,
      error: formatOAuthError(
        params.error_code ?? params.error ?? params.error_description ?? 'unknown_error',
        false
      ),
    };
  }

  // PKCE 認可コードのみ受理（ローカルに保存された code_verifier と一致しない外部コードは Supabase が拒否する）
  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(params.code);
    clearOAuthFlowPending();
    if (error) {
      return { ok: false, error: formatOAuthError(error.message, true) };
    }
    return { ok: true };
  }

  // implicit flow の生トークン（access_token / refresh_token）によるセッション上書きはセキュリティ上拒否する
  if (params.access_token || params.refresh_token) {
    clearOAuthFlowPending();
    return { ok: false, error: i18n.t('errors.oauth.receiveFailed') };
  }

  // linkIdentity 完了時に既にセッションが更新されているケースを確認（自アプリ起点のOAuth中のみ）
  if (isOAuthFlowPending()) {
    clearOAuthFlowPending();
    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) {
      return { ok: true };
    }
  }

  return { ok: false, error: i18n.t('errors.oauth.receiveFailed') };
}

/**
 * 7-3: 現在の匿名アカウントに Google を紐づけて永続アカウントへ昇格する（ペア・履歴を維持）
 */
export async function linkGoogleIdentity(): Promise<{
  ok: boolean;
  redirecting?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const redirectTo = getAuthRedirectUrl();
  const isWeb = Platform.OS === 'web';
  markOAuthFlowStarted();

  const { data, error } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: !isWeb,
    },
  });

  if (error) {
    clearOAuthFlowPending();
    return { ok: false, error: formatOAuthError(error.message) };
  }

  if (isWeb) {
    return { ok: true, redirecting: true };
  }

  if (!data?.url) {
    clearOAuthFlowPending();
    return { ok: false, error: i18n.t('errors.oauth.authUrlFailed') };
  }

  const res = await runWithAppLockBypass(
    () => WebBrowser.openAuthSessionAsync(data.url, redirectTo),
    { maxDurationMs: 180_000 }
  );
  if (res.type === 'cancel' || res.type === 'dismiss') {
    clearOAuthFlowPending();
    return { ok: false, cancelled: true };
  }
  if (res.type !== 'success' || !res.url) {
    clearOAuthFlowPending();
    return { ok: false, error: i18n.t('errors.oauth.linkCancelled') };
  }

  const completed = await completeAuthFromUrl(res.url);
  if (!completed.ok) return completed;

  // 最新のユーザー情報（identities / email）を反映
  await supabase.auth.refreshSession();
  return { ok: true };
}

/**
 * 7-3: 機種変更後の新端末などで、既に Google 連携済みの既存アカウントへログインしてデータを復元する
 */
export async function signInWithGoogleAccount(): Promise<{
  ok: boolean;
  redirecting?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  if (!supabase) {
    return { ok: false, error: i18n.t('errors.supabaseNotConfigured') };
  }

  const redirectTo = getAuthRedirectUrl();
  const isWeb = Platform.OS === 'web';
  markOAuthFlowStarted();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: !isWeb,
    },
  });

  if (error) {
    clearOAuthFlowPending();
    return { ok: false, error: formatOAuthError(error.message) };
  }

  if (isWeb) {
    return { ok: true, redirecting: true };
  }

  if (!data?.url) {
    clearOAuthFlowPending();
    return { ok: false, error: i18n.t('errors.oauth.loginUrlFailed') };
  }

  const res = await runWithAppLockBypass(
    () => WebBrowser.openAuthSessionAsync(data.url, redirectTo),
    { maxDurationMs: 180_000 }
  );
  if (res.type === 'cancel' || res.type === 'dismiss') {
    clearOAuthFlowPending();
    return { ok: false, cancelled: true };
  }
  if (res.type !== 'success' || !res.url) {
    clearOAuthFlowPending();
    return { ok: false, error: i18n.t('errors.oauth.loginCancelled') };
  }

  return completeAuthFromUrl(res.url);
}
