import { Platform } from 'react-native';
import Constants from 'expo-constants';

type SentryModule = typeof import('@sentry/react-native');

let sentryModuleCache: SentryModule | null | undefined;
let sentryInitialized = false;

function loadSentryModule(): SentryModule | null {
  if (sentryModuleCache !== undefined) {
    return sentryModuleCache;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sentryModuleCache = require('@sentry/react-native') as SentryModule;
  } catch {
    sentryModuleCache = null;
  }
  return sentryModuleCache;
}

export function getConfiguredSentryDsn(): string | null {
  const raw = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  if (!raw || !/^https:\/\/[^@\s]+@[^/\s]+\/\d+$/i.test(raw)) {
    return null;
  }
  return raw;
}

/**
 * Strips any PII or sensitive invite/auth query parameters before an event leaves the device.
 */
export function sanitizeSentryEvent<T extends Record<string, unknown>>(event: T): T {
  const sanitized: Record<string, unknown> = { ...event };
  if ('user' in sanitized) {
    delete sanitized.user;
  }

  if (sanitized.request && typeof sanitized.request === 'object') {
    const req = { ...(sanitized.request as Record<string, unknown>) };
    delete req.headers;
    delete req.cookies;
    if (typeof req.url === 'string') {
      req.url = req.url.replace(/[?#].*$/, '');
    }
    sanitized.request = req;
  }

  if (Array.isArray(sanitized.breadcrumbs)) {
    sanitized.breadcrumbs = sanitized.breadcrumbs.map((crumb) => {
      if (!crumb || typeof crumb !== 'object') return crumb;
      const nextCrumb = { ...(crumb as Record<string, unknown>) };
      if (nextCrumb.data && typeof nextCrumb.data === 'object') {
        const nextData: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(nextCrumb.data as Record<string, unknown>)) {
          if (/token|secret|password|email|code|invite|authorization/i.test(k)) {
            nextData[k] = '[Filtered]';
          } else if (typeof v === 'string') {
            nextData[k] = v.replace(
              /(code|invite|token|access_token|refresh_token)=[^&#\s]+/gi,
              '$1=[Filtered]'
            );
          } else {
            nextData[k] = v;
          }
        }
        nextCrumb.data = nextData;
      }
      return nextCrumb;
    });
  }

  return sanitized as T;
}

export function initSentryIfConfigured(): boolean {
  if (sentryInitialized) return true;
  const dsn = getConfiguredSentryDsn();
  if (!dsn) return false;

  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (isDev) return false;

  const Sentry = loadSentryModule();
  if (!Sentry) return false;

  try {
    const appVersion = Constants.expoConfig?.version ?? '1.0.3';
    Sentry.init({
      dsn,
      enabled: true,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      release: `kotaeai@${appVersion}`,
      environment: 'production',
      initialScope: {
        tags: {
          platform: Platform.OS,
        },
      },
      beforeSend(event) {
        return sanitizeSentryEvent(
          event as unknown as Record<string, unknown>
        ) as unknown as typeof event;
      },
    });
    sentryInitialized = true;
    return true;
  } catch {
    return false;
  }
}

export function captureAppException(
  error: unknown,
  extras?: Record<string, unknown>
): void {
  if (!sentryInitialized) return;
  const Sentry = loadSentryModule();
  if (!Sentry) return;

  try {
    Sentry.withScope((scope) => {
      if (extras) {
        for (const [key, value] of Object.entries(extras)) {
          if (typeof value === 'string') {
            scope.setExtra(key, value.slice(0, 2000));
          } else {
            scope.setExtra(key, value);
          }
        }
      }
      Sentry.captureException(error);
    });
  } catch {
    // Telemetry failures must never crash the fallback UI
  }
}
