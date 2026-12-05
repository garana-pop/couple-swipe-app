import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

export type CaptureViewRef = ComponentRef<typeof View>;

export const isNativeImageCaptureSupported = false;

export async function captureViewAsPng(
  _viewRef: RefObject<CaptureViewRef | null>,
  _fileName?: string
): Promise<string> {
  throw new Error('Native image capture is not supported on web');
}

export function safeReleaseCapture(_uri: string | null): void {
  // Web では一時ファイル解放不要
}
