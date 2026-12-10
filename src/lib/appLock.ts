import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';

export const APP_LOCK_SCREEN_CAPTURE_KEY = 'kotaeai-app-lock-privacy';

export type AppLockAuthKind =
  | 'face'
  | 'fingerprint'
  | 'iris'
  | 'device_credential'
  | 'none';

export interface AppLockAvailability {
  /** Web プラットフォームか（OS 生体認証・端末ロックは非対応） */
  isWeb: boolean;
  /** 端末に生体認証または画面ロック（PIN・パターン・パスコード等）が設定済みか */
  canUseAppLock: boolean;
  /** 生体認証ハードウェアを搭載しているか */
  hasHardware: boolean;
  /** 生体認証（指紋・顔認証等）が登録済みか */
  isBiometricEnrolled: boolean;
  /** OS から報告された最高の認証セキュリティレベル */
  securityLevel: LocalAuthentication.SecurityLevel;
  /** UI アイコン・案内表示に使う代表的な認証方式 */
  primaryKind: AppLockAuthKind;
}

export type DeviceAuthFailureReason =
  | 'cancelled'
  | 'not_enrolled'
  | 'lockout'
  | 'failed'
  | 'unsupported';

export type DeviceAuthOutcome =
  | { ok: true }
  | {
      ok: false;
      reason: DeviceAuthFailureReason;
      errorCode?: string;
    };

export interface DeviceAuthPromptOptions {
  promptMessage: string;
  promptDescription?: string;
  cancelLabel?: string;
  fallbackLabel?: string;
}

export const INITIAL_APP_LOCK_AVAILABILITY: AppLockAvailability = {
  isWeb: Platform.OS === 'web',
  canUseAppLock: false,
  hasHardware: false,
  isBiometricEnrolled: false,
  securityLevel: LocalAuthentication.SecurityLevel.NONE,
  primaryKind: 'none',
};

const DEFAULT_BYPASS_MAX_MS = 120_000;
const DEFAULT_BYPASS_SETTLE_MS = 1_500;
const AUTH_POST_SETTLE_MS = 1_200;

interface BypassEntry {
  id: number;
  expiresAt: number;
}

/**
 * 一時的な外部画面（Google ログイン・共有シート・権限ダイアログ・課金・端末設定等）や
 * OS 認証ダイアログ自身の表示に伴う AppState 遷移で誤って再ロックしないための制御器。
 * テストしやすいように純粋なクラスとして切り出し、アプリ全体でシングルトンを共有する。
 */
export class AppLockBypassController {
  private nextId = 1;
  private activeEntries = new Map<number, BypassEntry>();
  private settleUntilMs = 0;
  private oneShotReturnUntilMs = 0;
  private authInProgress = false;
  private authSettleUntilMs = 0;

  isAuthenticating(now = Date.now()): boolean {
    return this.authInProgress || now < this.authSettleUntilMs;
  }

  beginAuth(): void {
    this.authInProgress = true;
  }

  endAuth(now = Date.now()): void {
    this.authInProgress = false;
    this.authSettleUntilMs = Math.max(this.authSettleUntilMs, now + AUTH_POST_SETTLE_MS);
  }

  beginBypass(maxDurationMs = DEFAULT_BYPASS_MAX_MS, now = Date.now()): number {
    const id = this.nextId++;
    const safeDuration = Math.max(1_000, maxDurationMs);
    this.activeEntries.set(id, { id, expiresAt: now + safeDuration });
    return id;
  }

  endBypass(id: number, settleMs = DEFAULT_BYPASS_SETTLE_MS, now = Date.now()): void {
    const entry = this.activeEntries.get(id);
    this.activeEntries.delete(id);
    if (!entry) return;
    if (now < entry.expiresAt) {
      const candidate = Math.min(entry.expiresAt, now + Math.max(0, settleMs));
      this.settleUntilMs = Math.max(this.settleUntilMs, candidate);
    }
  }

  /**
   * Linking.openSettings() / Linking.openURL() のように
   * 「呼び出し直後に Promise が解決し、その後ユーザーが外部画面から戻ってくる」フロー向け。
   */
  suppressNextReturn(maxDurationMs = 60_000, now = Date.now()): void {
    const safeDuration = Math.max(1_000, maxDurationMs);
    this.oneShotReturnUntilMs = Math.max(this.oneShotReturnUntilMs, now + safeDuration);
  }

  /**
   * 現在の AppState 遷移（inactive / background）に対してプライバシーカバーや再ロックをスキップすべきか。
   * スキップする場合はバイパス有効期限（Unix ms）を返す。スキップしない場合は null。
   */
  getActiveBypassDeadline(now = Date.now()): number | null {
    this.pruneExpired(now);

    let maxDeadline = 0;
    for (const entry of this.activeEntries.values()) {
      if (entry.expiresAt > maxDeadline) {
        maxDeadline = entry.expiresAt;
      }
    }
    if (this.settleUntilMs > now && this.settleUntilMs > maxDeadline) {
      maxDeadline = this.settleUntilMs;
    }
    if (this.oneShotReturnUntilMs > now && this.oneShotReturnUntilMs > maxDeadline) {
      maxDeadline = this.oneShotReturnUntilMs;
    }

    return maxDeadline > now ? maxDeadline : null;
  }

  /**
   * バックグラウンド突入時に one-shot 抑制を消費し、有効期限を返す。
   */
  consumeBackgroundBypassDeadline(now = Date.now()): number | null {
    const deadline = this.getActiveBypassDeadline(now);
    if (this.oneShotReturnUntilMs > 0) {
      this.oneShotReturnUntilMs = 0;
    }
    return deadline;
  }

  private pruneExpired(now: number): void {
    for (const [id, entry] of this.activeEntries.entries()) {
      if (entry.expiresAt <= now) {
        this.activeEntries.delete(id);
      }
    }
    if (this.settleUntilMs <= now) {
      this.settleUntilMs = 0;
    }
    if (this.oneShotReturnUntilMs <= now) {
      this.oneShotReturnUntilMs = 0;
    }
    if (this.authSettleUntilMs <= now) {
      this.authSettleUntilMs = 0;
    }
  }
}

export const appLockBypassController = new AppLockBypassController();

export async function runWithAppLockBypass<T>(
  fn: () => Promise<T>,
  options?: { maxDurationMs?: number; settleMs?: number }
): Promise<T> {
  if (Platform.OS === 'web') {
    return fn();
  }
  const id = appLockBypassController.beginBypass(options?.maxDurationMs);
  try {
    return await fn();
  } finally {
    appLockBypassController.endBypass(id, options?.settleMs);
  }
}

export function suppressNextAppLockReturn(maxDurationMs = 60_000): void {
  if (Platform.OS === 'web') return;
  appLockBypassController.suppressNextReturn(maxDurationMs);
}

export function resolvePrimaryAuthKind(
  platformOS: string,
  canUseAppLock: boolean,
  isBiometricEnrolled: boolean,
  types: LocalAuthentication.AuthenticationType[]
): AppLockAuthKind {
  if (!canUseAppLock) return 'none';
  if (!isBiometricEnrolled) return 'device_credential';

  const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const hasFingerprint = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
  const hasIris = types.includes(LocalAuthentication.AuthenticationType.IRIS);

  if (platformOS === 'ios') {
    if (hasFace) return 'face';
    if (hasFingerprint) return 'fingerprint';
  } else {
    if (hasFingerprint) return 'fingerprint';
    if (hasFace) return 'face';
    if (hasIris) return 'iris';
  }

  return 'device_credential';
}

export function mapLocalAuthErrorToReason(errorCode?: string): DeviceAuthFailureReason {
  if (!errorCode) return 'failed';
  const normalized = errorCode.toLowerCase();

  if (
    normalized === 'user_cancel' ||
    normalized === 'system_cancel' ||
    normalized === 'app_cancel'
  ) {
    return 'cancelled';
  }
  if (
    normalized === 'not_enrolled' ||
    normalized === 'passcode_not_set' ||
    normalized === 'not_available'
  ) {
    return 'not_enrolled';
  }
  if (normalized === 'lockout') {
    return 'lockout';
  }
  return 'failed';
}

export async function checkAppLockAvailability(): Promise<AppLockAvailability> {
  if (Platform.OS === 'web') {
    return {
      isWeb: true,
      canUseAppLock: false,
      hasHardware: false,
      isBiometricEnrolled: false,
      securityLevel: LocalAuthentication.SecurityLevel.NONE,
      primaryKind: 'none',
    };
  }

  try {
    const [hasHardware, isBiometricEnrolled, securityLevel, supportedTypes] = await Promise.all([
      LocalAuthentication.hasHardwareAsync().catch(() => false),
      LocalAuthentication.isEnrolledAsync().catch(() => false),
      LocalAuthentication.getEnrolledLevelAsync().catch(
        () => LocalAuthentication.SecurityLevel.NONE
      ),
      LocalAuthentication.supportedAuthenticationTypesAsync().catch(
        () => [] as LocalAuthentication.AuthenticationType[]
      ),
    ]);

    const canUseAppLock =
      securityLevel !== LocalAuthentication.SecurityLevel.NONE || isBiometricEnrolled;

    return {
      isWeb: false,
      canUseAppLock,
      hasHardware,
      isBiometricEnrolled,
      securityLevel,
      primaryKind: resolvePrimaryAuthKind(
        Platform.OS,
        canUseAppLock,
        isBiometricEnrolled,
        supportedTypes
      ),
    };
  } catch {
    return {
      isWeb: false,
      canUseAppLock: false,
      hasHardware: false,
      isBiometricEnrolled: false,
      securityLevel: LocalAuthentication.SecurityLevel.NONE,
      primaryKind: 'none',
    };
  }
}

let inFlightAuthPromise: Promise<DeviceAuthOutcome> | null = null;

/**
 * OS の生体認証（指紋・Face ID 等）または端末の画面ロック（PIN・パターン・パスコード）で本人確認する。
 * 同時多重呼び出しを防ぎ、認証ダイアログ表示中の AppState 変化による誤ロックも抑止する。
 */
export async function authenticateWithDeviceLock(
  options: DeviceAuthPromptOptions
): Promise<DeviceAuthOutcome> {
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'unsupported' };
  }

  if (inFlightAuthPromise) {
    return inFlightAuthPromise;
  }

  const run = (async (): Promise<DeviceAuthOutcome> => {
    appLockBypassController.beginAuth();
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: options.promptMessage,
        promptDescription: options.promptDescription,
        cancelLabel: options.cancelLabel,
        fallbackLabel: options.fallbackLabel,
        disableDeviceFallback: false,
      });

      if (result.success) {
        return { ok: true };
      }

      const errorCode = 'error' in result ? result.error : undefined;
      return {
        ok: false,
        reason: mapLocalAuthErrorToReason(errorCode),
        errorCode,
      };
    } catch {
      return { ok: false, reason: 'failed' };
    } finally {
      appLockBypassController.endAuth();
      inFlightAuthPromise = null;
    }
  })();

  inFlightAuthPromise = run;
  return run;
}

/**
 * アプリロック有効時に OS レベルの画面保護を適用する。
 * - Android: FLAG_SECURE によりタスクスイッチャー（アプリ履歴）のサムネイル露出およびスクリーンショット／画面録画を防止
 * - iOS: スクリーンショット・録画抑止に加え、アプリ切替時のネイティブブラー保護を有効化
 */
export async function applyAppLockScreenProtection(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    if (enabled) {
      await ScreenCapture.preventScreenCaptureAsync(APP_LOCK_SCREEN_CAPTURE_KEY);
      if (
        Platform.OS === 'ios' &&
        typeof ScreenCapture.enableAppSwitcherProtectionAsync === 'function'
      ) {
        await ScreenCapture.enableAppSwitcherProtectionAsync(0.8);
      }
    } else {
      await ScreenCapture.allowScreenCaptureAsync(APP_LOCK_SCREEN_CAPTURE_KEY);
      if (
        Platform.OS === 'ios' &&
        typeof ScreenCapture.disableAppSwitcherProtectionAsync === 'function'
      ) {
        await ScreenCapture.disableAppSwitcherProtectionAsync();
      }
    }
  } catch {
    // 非対応環境・一時的なエラー時は安全に無視
  }
}
