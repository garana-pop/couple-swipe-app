import { normalizeNativeIntentPath } from '../lib/nativeIntent';

export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  return normalizeNativeIntentPath(path);
}
