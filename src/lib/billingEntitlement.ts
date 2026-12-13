import type { PairEntitlement, RiskLevelKey } from '../types';

export type SubscriptionStatus =
  | 'active'
  | 'grace_period'
  | 'cancelled'
  | 'expired'
  | 'inactive'
  | string;

export interface SubscriptionEntitlementRecord {
  status: SubscriptionStatus;
  expiresAt: string | null;
}

/**
 * サーバー側（Supabase `is_pair_premium` / `get_pair_entitlement`）と同一のルールで
 * 課金契約および請求猶予期間（grace_period）の有効性を判定する純粋関数。
 * - status が 'active' または 'grace_period'
 * - かつ expiresAt が null（無期限）または現在時刻より未来
 */
export function isSubscriptionActiveWithGrace(
  record: SubscriptionEntitlementRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!record) return false;
  if (record.status !== 'active' && record.status !== 'grace_period') {
    return false;
  }
  if (record.expiresAt === null) {
    return true;
  }
  const expiresMs = Date.parse(record.expiresAt);
  if (Number.isNaN(expiresMs)) {
    return false;
  }
  return expiresMs > nowMs;
}

/**
 * ペア全体としてプレミアム有効かを判定（自分またはパートナーのどちらかが有効なら有効）。
 */
export function evaluatePairPremiumEligibility(
  mySub: SubscriptionEntitlementRecord | null | undefined,
  partnerSub: SubscriptionEntitlementRecord | null | undefined,
  nowMs: number = Date.now()
): {
  isPremium: boolean;
  paidByMe: boolean;
  paidByPartner: boolean;
} {
  const paidByMe = isSubscriptionActiveWithGrace(mySub, nowMs);
  const paidByPartner = isSubscriptionActiveWithGrace(partnerSub, nowMs);
  return {
    isPremium: paidByMe || paidByPartner,
    paidByMe,
    paidByPartner,
  };
}

/**
 * DB 上の entitlement が非プレミアムであっても、ストア側の契約状態・自動更新・猶予期間から
 * サーバー再同期（sync-subscription）を試行すべきか判定する。
 */
export function shouldReconcileServerEntitlement(
  entitlement: Pick<PairEntitlement, 'isPremium' | 'status' | 'willRenew'> | null | undefined,
  storeActive: boolean
): boolean {
  if (entitlement?.isPremium) return false;
  return (
    storeActive ||
    entitlement?.status === 'active' ||
    entitlement?.status === 'grace_period' ||
    Boolean(entitlement?.willRenew)
  );
}

/**
 * RevenueCat の CustomerInfo オブジェクトに有効な premium エンタイトルメントが含まれるか判定する。
 */
export function hasAnyActivePremiumEntitlement(info: unknown): boolean {
  if (!info || typeof info !== 'object') return false;
  const active = (info as { entitlements?: { active?: Record<string, unknown> } }).entitlements?.active;
  if (!active || typeof active !== 'object') return false;
  return Boolean(active.premium);
}

export function normalizeRiskLevel(level: unknown): RiskLevelKey {
  if (typeof level !== 'string') return 'medium';
  const normalized = level.trim().toLowerCase();
  if (normalized === 'low' || normalized === '低') return 'low';
  if (normalized === 'high' || normalized === '高') return 'high';
  return 'medium';
}
