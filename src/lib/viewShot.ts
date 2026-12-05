import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';

export type CaptureViewRef = ComponentRef<typeof View>;

export const isNativeImageCaptureSupported = true;

export async function captureViewAsPng(
  viewRef: RefObject<CaptureViewRef | null>,
  fileName = 'kotaeai-match-card'
): Promise<string> {
  if (!viewRef.current) {
    throw new Error('View ref is not mounted');
  }
  return captureRef(viewRef as unknown as Parameters<typeof captureRef>[0], {
    format: 'png',
    quality: 1,
    result: 'tmpfile',
    fileName,
  });
}

export function safeReleaseCapture(uri: string | null): void {
  if (!uri) return;
  try {
    releaseCapture(uri);
  } catch {
    // キャッシュ解放エラーは無視
  }
}
