import { buildFeedbackMailtoUrl, SUPPORT_EMAIL } from '../lib/feedback';
import { getConfiguredSentryDsn, sanitizeSentryEvent } from '../lib/sentry';

describe('feedback mailto builder (T-060)', () => {
  it('builds a mailto URL addressed to support email with encoded version & OS metadata', () => {
    const url = buildFeedbackMailtoUrl({
      version: '1.0.3',
      platform: 'android',
      osVersion: '35',
      locale: 'ja',
    });
    expect(url.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true);
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain('1.0.3');
    expect(decoded).toContain('android');
    expect(decoded).toContain('35');
    expect(decoded).toContain('ja');
  });
});

describe('sentry privacy & config helpers (T-061)', () => {
  const originalDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  afterEach(() => {
    if (originalDsn === undefined) {
      delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    } else {
      process.env.EXPO_PUBLIC_SENTRY_DSN = originalDsn;
    }
  });

  it('rejects empty or invalid DSNs and accepts valid https Sentry DSNs', () => {
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    expect(getConfiguredSentryDsn()).toBeNull();

    process.env.EXPO_PUBLIC_SENTRY_DSN = 'http://insecure.example/123';
    expect(getConfiguredSentryDsn()).toBeNull();

    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://abc123@o12345.ingest.sentry.io/67890';
    expect(getConfiguredSentryDsn()).toBe('https://abc123@o12345.ingest.sentry.io/67890');
  });

  it('strips user object, headers, cookies, URL query strings, and sensitive breadcrumb fields', () => {
    const cleaned = sanitizeSentryEvent({
      user: { id: 'secret-uuid', email: 'user@example.com' },
      request: {
        url: 'https://garana-pop.github.io/couple-swipe-app/?code=ABC123',
        headers: { Authorization: 'Bearer secret' },
        cookies: 'sid=123',
      },
      breadcrumbs: [
        {
          category: 'navigation',
          data: {
            email: 'user@example.com',
            to: '/?code=ABC123&token=xyz',
            safeField: 'home',
          },
        },
      ],
    });

    expect('user' in cleaned).toBe(false);
    expect(cleaned.request.url).toBe('https://garana-pop.github.io/couple-swipe-app/');
    expect('headers' in cleaned.request).toBe(false);
    expect('cookies' in cleaned.request).toBe(false);
    expect(cleaned.breadcrumbs[0].data.email).toBe('[Filtered]');
    expect(cleaned.breadcrumbs[0].data.to).toBe('/?code=[Filtered]&token=[Filtered]');
    expect(cleaned.breadcrumbs[0].data.safeField).toBe('home');
  });
});
