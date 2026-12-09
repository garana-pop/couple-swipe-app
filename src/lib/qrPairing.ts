import type { SupportedLocale } from '../i18n/locale';

const INVITE_WEB_HOST = 'garana-pop.github.io';
const INVITE_WEB_BASE_PATH = '/couple-swipe-app';
const APP_CUSTOM_SCHEME = 'couple-swipe-app';

const MIN_PAIRING_CODE_LENGTH = 6;
const MAX_PAIRING_CODE_LENGTH = 16;
const MAX_QR_PAYLOAD_LENGTH = 512;

/**
 * 招待コード／再連携コードを正規化する（英数字のみ・大文字・6〜16文字）。
 * DB の join_pair RPC は 6文字未満を INVALID_INVITE_CODE として拒否するため、
 * クライアント側でも 6〜16 文字に厳格化し不要なレート制限消費を防ぐ。
 */
export function normalizePairingCode(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (!/^[A-Za-z0-9\s-]+$/.test(trimmed)) return null;
  const cleaned = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < MIN_PAIRING_CODE_LENGTH || cleaned.length > MAX_PAIRING_CODE_LENGTH) {
    return null;
  }
  return cleaned;
}

/**
 * 通常の招待コード用 QR ペイロードを生成する。
 * 公式 LP の招待 URL を埋め込むことで、アプリ内スキャナーでは即コード抽出して連携でき、
 * アプリ未導入端末の OS 標準カメラで読み取った場合も公式 LP の招待バナー＆ストア導線へ案内できる。
 */
export function buildInviteQrPayload(code: string, locale: SupportedLocale = 'ja'): string {
  const normalized = normalizePairingCode(code);
  if (!normalized) return '';
  const pathPrefix = locale === 'ja' ? `${INVITE_WEB_BASE_PATH}/` : `${INVITE_WEB_BASE_PATH}/en/`;
  return `https://${INVITE_WEB_HOST}${pathPrefix}?code=${encodeURIComponent(normalized)}`;
}

/**
 * パートナー再連携コード（5分・1回限り）用の QR ペイロードを生成する。
 * 機密性の高いワンタイムコードが外部 Web アクセスログやブラウザ履歴に残らないよう、
 * カスタムスキーム専用形式とする。
 */
export function buildRelinkQrPayload(code: string): string {
  const normalized = normalizePairingCode(code);
  if (!normalized) return '';
  return `${APP_CUSTOM_SCHEME}://?code=${encodeURIComponent(normalized)}`;
}

function extractQueryParamFromRawQuery(queryString: string, keys: readonly string[]): string | null {
  const trimmed = queryString.startsWith('?') ? queryString.slice(1) : queryString;
  if (!trimmed) return null;
  const pairs = trimmed.split('&');
  for (const pair of pairs) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const rawKey = pair.slice(0, eqIndex).toLowerCase();
    if (!keys.includes(rawKey)) continue;
    const rawVal = pair.slice(eqIndex + 1);
    try {
      return decodeURIComponent(rawVal.replace(/\+/g, ' '));
    } catch {
      return rawVal;
    }
  }
  return null;
}

/**
 * QR コードの読み取り文字列を厳格なホワイトリストで検証し、ペアリングコードを抽出する。
 * 許可パターン:
 *   1. 公式招待 LP HTTPS URL（https://garana-pop.github.io/couple-swipe-app/... の ?code= / ?invite=）
 *   2. 公式アプリカスタムスキーム（couple-swipe-app://... の ?code= / ?invite=）
 *   3. 生の招待／再連携コード文字列（空白・ハイフン除去後に英数字 6〜16 文字）
 *
 * それ以外の無関係な QR（他サイト URL・Wi-Fi・決済 QR 等）はすべて null を返し、
 * join_pair のレート制限消費や意図しない外部アクセスを防止する。
 */
export function parsePairingQrPayload(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_QR_PAYLOAD_LENGTH) return null;

  // 1. カスタムスキーム（couple-swipe-app://?code=XXXX 等）
  if (/^couple-swipe-app:/i.test(trimmed)) {
    const queryIdx = trimmed.indexOf('?');
    if (queryIdx === -1) return null;
    const hashIdx = trimmed.indexOf('#', queryIdx);
    const queryPart = hashIdx === -1 ? trimmed.slice(queryIdx + 1) : trimmed.slice(queryIdx + 1, hashIdx);
    const param = extractQueryParamFromRawQuery(queryPart, ['code', 'invite']);
    return normalizePairingCode(param);
  }

  // 2. 公式招待 LP HTTPS URL のみ許可（http や他ドメイン・認証情報付き URL は拒否）
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (url.protocol !== 'https:') return null;
      if (url.username || url.password) return null;
      if (url.port && url.port !== '443') return null;
      if (url.hostname.toLowerCase() !== INVITE_WEB_HOST) return null;
      const pathname = url.pathname;
      if (pathname !== INVITE_WEB_BASE_PATH && !pathname.startsWith(`${INVITE_WEB_BASE_PATH}/`)) {
        return null;
      }
      const param = url.searchParams.get('code') ?? url.searchParams.get('invite');
      return normalizePairingCode(param);
    } catch {
      return null;
    }
  }

  // 3. その他のスキームや記号付きペイロード（WIFI:, mailto:, tel: 等）は拒否し、生コードのみ受理
  return normalizePairingCode(trimmed);
}
