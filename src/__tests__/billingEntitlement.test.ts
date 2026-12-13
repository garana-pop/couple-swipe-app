import {
  evaluatePairPremiumEligibility,
  hasAnyActivePremiumEntitlement,
  isSubscriptionActiveWithGrace,
  normalizeRiskLevel,
  shouldReconcileServerEntitlement,
} from '../lib/billingEntitlement';

describe('billingEntitlement (grace period & pair premium rules)', () => {
  const NOW_MS = Date.parse('2026-12-13T12:00:00Z');

  it('treats active and grace_period subscriptions as valid before expiresAt', () => {
    expect(
      isSubscriptionActiveWithGrace(
        { status: 'active', expiresAt: '2026-12-14T00:00:00Z' },
        NOW_MS
      )
    ).toBe(true);

    expect(
      isSubscriptionActiveWithGrace(
        { status: 'grace_period', expiresAt: '2026-12-13T12:00:01Z' },
        NOW_MS
      )
    ).toBe(true);

    // Null expiresAt (lifetime/open-ended) is valid for active/grace_period
    expect(
      isSubscriptionActiveWithGrace({ status: 'grace_period', expiresAt: null }, NOW_MS)
    ).toBe(true);
  });

  it('rejects expired, exact-boundary, cancelled, inactive, or malformed records', () => {
    // Exact boundary (expires_at <= now()) is NOT active
    expect(
      isSubscriptionActiveWithGrace(
        { status: 'grace_period', expiresAt: '2026-12-13T12:00:00Z' },
        NOW_MS
      )
    ).toBe(false);

    expect(
      isSubscriptionActiveWithGrace(
        { status: 'active', expiresAt: '2026-12-13T11:59:59Z' },
        NOW_MS
      )
    ).toBe(false);

    expect(
      isSubscriptionActiveWithGrace(
        { status: 'cancelled', expiresAt: '2027-01-01T00:00:00Z' },
        NOW_MS
      )
    ).toBe(false);

    expect(
      isSubscriptionActiveWithGrace(
        { status: 'expired', expiresAt: '2027-01-01T00:00:00Z' },
        NOW_MS
      )
    ).toBe(false);

    expect(
      isSubscriptionActiveWithGrace({ status: 'active', expiresAt: 'not-a-date' }, NOW_MS)
    ).toBe(false);

    expect(isSubscriptionActiveWithGrace(null, NOW_MS)).toBe(false);
  });

  it('grants pair premium when either user or partner is active or in grace_period', () => {
    const partnerGrace = evaluatePairPremiumEligibility(
      { status: 'expired', expiresAt: '2026-12-01T00:00:00Z' },
      { status: 'grace_period', expiresAt: '2026-12-15T00:00:00Z' },
      NOW_MS
    );
    expect(partnerGrace).toEqual({
      isPremium: true,
      paidByMe: false,
      paidByPartner: true,
    });

    const bothExpired = evaluatePairPremiumEligibility(
      { status: 'grace_period', expiresAt: '2026-12-12T00:00:00Z' },
      { status: 'inactive', expiresAt: null },
      NOW_MS
    );
    expect(bothExpired).toEqual({
      isPremium: false,
      paidByMe: false,
      paidByPartner: false,
    });
  });

  it('triggers server reconciliation when DB is non-premium but store/grace/willRenew indicates possible entitlement', () => {
    expect(
      shouldReconcileServerEntitlement(
        { isPremium: true, status: 'active', willRenew: true },
        true
      )
    ).toBe(false);

    expect(
      shouldReconcileServerEntitlement(
        { isPremium: false, status: 'grace_period', willRenew: false },
        false
      )
    ).toBe(true);

    expect(
      shouldReconcileServerEntitlement(
        { isPremium: false, status: 'inactive', willRenew: true },
        false
      )
    ).toBe(true);

    expect(
      shouldReconcileServerEntitlement(
        { isPremium: false, status: 'inactive', willRenew: false },
        true
      )
    ).toBe(true);

    expect(
      shouldReconcileServerEntitlement(
        { isPremium: false, status: 'inactive', willRenew: false },
        false
      )
    ).toBe(false);
  });

  it('checks RevenueCat CustomerInfo active premium entitlement safely', () => {
    expect(hasAnyActivePremiumEntitlement({ entitlements: { active: { premium: {} } } })).toBe(true);
    expect(hasAnyActivePremiumEntitlement({ entitlements: { active: { other: {} } } })).toBe(false);
    expect(hasAnyActivePremiumEntitlement(null)).toBe(false);
  });

  it('normalizes risk level labels in EN and JA', () => {
    expect(normalizeRiskLevel('low')).toBe('low');
    expect(normalizeRiskLevel('低')).toBe('low');
    expect(normalizeRiskLevel('HIGH')).toBe('high');
    expect(normalizeRiskLevel('高')).toBe('high');
    expect(normalizeRiskLevel('unknown')).toBe('medium');
    expect(normalizeRiskLevel(null)).toBe('medium');
  });
});
