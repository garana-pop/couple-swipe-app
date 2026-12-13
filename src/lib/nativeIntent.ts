import { extractInviteCodeFromUrl } from './links';

const APP_LINKS_HOST = 'garana-pop.github.io';
const APP_LINKS_PATH_PREFIX = '/couple-swipe-app';

/**
 * Rewrites external Android App Links / Universal Links (e.g.
 * https://garana-pop.github.io/couple-swipe-app/?code=ABC123) into internal
 * Expo Router routes so Expo Router does not hit an unmatched route.
 */
export function normalizeNativeIntentPath(rawPath: string): string {
  if (!rawPath) return '/';

  try {
    const isAbsoluteHttp = /^https?:\/\//i.test(rawPath);
    if (isAbsoluteHttp) {
      const parsed = new URL(rawPath);
      if (
        parsed.hostname.toLowerCase() === APP_LINKS_HOST &&
        (parsed.pathname === APP_LINKS_PATH_PREFIX ||
          parsed.pathname.startsWith(`${APP_LINKS_PATH_PREFIX}/`))
      ) {
        const inviteCode = extractInviteCodeFromUrl(rawPath);
        return inviteCode ? `/?code=${encodeURIComponent(inviteCode)}` : '/';
      }
    }
  } catch {
    // Fall through to path-based normalization
  }

  // Handle already-stripped subpath form such as `/couple-swipe-app/?code=ABC123`
  if (
    rawPath === APP_LINKS_PATH_PREFIX ||
    rawPath.startsWith(`${APP_LINKS_PATH_PREFIX}/`) ||
    rawPath.startsWith(`${APP_LINKS_PATH_PREFIX}?`)
  ) {
    const inviteCode = extractInviteCodeFromUrl(rawPath);
    return inviteCode ? `/?code=${encodeURIComponent(inviteCode)}` : '/';
  }

  return rawPath;
}
