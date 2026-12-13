import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { runWithAppLockBypass, suppressNextAppLockReturn } from '../lib/appLock';
import { parsePairingQrPayload } from '../lib/qrPairing';

type ScannerPhase = 'scanning' | 'invalid' | 'joining' | 'join_error' | 'camera_error';

const INVALID_RESET_MS = 2_200;

interface QrScannerModalProps {
  visible: boolean;
  onClose: () => void;
  onJoinWithCode: (
    code: string
  ) => Promise<{ ok: boolean; relinked?: boolean; error?: string }>;
  onJoinSuccess: (relinked: boolean) => void;
}

interface NativeQrScannerContentProps {
  onClose: () => void;
  onJoinWithCode: (
    code: string
  ) => Promise<{ ok: boolean; relinked?: boolean; error?: string }>;
  onJoinSuccess: (relinked: boolean) => void;
  onJoiningStateChange: (joining: boolean) => void;
}

/**
 * ネイティブ（iOS / Android）でのみマウントするスキャナー本体。
 * モーダル非表示時や Web 環境では useCameraPermissions / CameraView をマウントせず、
 * 起動負荷・Web 権限 API エラー・カメラセッション残留を防ぐ。
 */
const NativeQrScannerContent: React.FC<NativeQrScannerContentProps> = ({
  onClose,
  onJoinWithCode,
  onJoinSuccess,
  onJoiningStateChange,
}) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();

  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detectedCode, setDetectedCode] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [requestingPermission, setRequestingPermission] = useState(false);

  const scanLockRef = useRef(false);
  const invalidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (invalidTimerRef.current) {
        clearTimeout(invalidTimerRef.current);
        invalidTimerRef.current = null;
      }
      onJoiningStateChange(false);
    };
  }, [onJoiningStateChange]);

  useEffect(() => {
    onJoiningStateChange(phase === 'joining');
  }, [phase, onJoiningStateChange]);

  const clearInvalidTimer = useCallback(() => {
    if (invalidTimerRef.current) {
      clearTimeout(invalidTimerRef.current);
      invalidTimerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    if (phase === 'joining') return;
    clearInvalidTimer();
    setTorchOn(false);
    onClose();
  }, [phase, clearInvalidTimer, onClose]);

  const handleRetryScan = useCallback(() => {
    clearInvalidTimer();
    scanLockRef.current = false;
    setErrorMessage(null);
    setDetectedCode(null);
    setPhase('scanning');
  }, [clearInvalidTimer]);

  const handleRequestPermission = async () => {
    if (requestingPermission) return;
    setRequestingPermission(true);
    try {
      await runWithAppLockBypass(() => requestPermission(), { maxDurationMs: 30_000 });
    } finally {
      if (mountedRef.current) {
        setRequestingPermission(false);
      }
    }
  };

  const handleOpenSettings = async () => {
    try {
      suppressNextAppLockReturn(60_000);
      await Linking.openSettings();
    } catch {
      // 設定画面を開けない環境では何もしない
    }
  };

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (scanLockRef.current || phase !== 'scanning') return;
      scanLockRef.current = true;

      const parsedCode = parsePairingQrPayload(result?.data);
      if (!parsedCode) {
        setPhase('invalid');
        setErrorMessage(t('home.qr.scanner.invalidQr'));
        clearInvalidTimer();
        invalidTimerRef.current = setTimeout(() => {
          if (!mountedRef.current) return;
          scanLockRef.current = false;
          setPhase('scanning');
          setErrorMessage(null);
        }, INVALID_RESET_MS);
        return;
      }

      setDetectedCode(parsedCode);
      setErrorMessage(null);
      setPhase('joining');
      setTorchOn(false);

      void (async () => {
        try {
          const res = await onJoinWithCode(parsedCode);
          if (!mountedRef.current) return;
          if (res.ok) {
            onClose();
            onJoinSuccess(Boolean(res.relinked));
            return;
          }
          setErrorMessage(res.error ?? t('home.alerts.connectErrorBody'));
          setPhase('join_error');
        } catch {
          if (!mountedRef.current) return;
          setErrorMessage(t('home.alerts.connectErrorBody'));
          setPhase('join_error');
        }
      })();
    },
    [phase, t, clearInvalidTimer, onJoinWithCode, onClose, onJoinSuccess]
  );

  const frameSize = Math.max(210, Math.min(screenWidth - 96, 260));

  if (!permission) {
    return (
      <View style={styles.permissionScreen}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    const canAskAgain = permission.canAskAgain !== false;
    return (
      <View
        style={[
          styles.permissionScreen,
          {
            paddingTop: Math.max(insets.top + 16, 24),
            paddingBottom: Math.max(insets.bottom + 20, 28),
          },
        ]}
      >
        <View style={[styles.permissionCard, shadows.cardFloating]}>
          <View style={styles.permissionIconCircle}>
            <Ionicons name="camera-outline" size={28} color={colors.primaryDark} />
          </View>
          <Text style={styles.permissionTitle}>{t('home.qr.scanner.permissionTitle')}</Text>
          <Text style={styles.permissionBody}>
            {canAskAgain
              ? t('home.qr.scanner.permissionBody')
              : t('home.qr.scanner.permissionDeniedBody')}
          </Text>

          {canAskAgain ? (
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              disabled={requestingPermission}
              onPress={() => void handleRequestPermission()}
            >
              {requestingPermission ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="camera" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {t('home.qr.scanner.permissionAllowBtn')}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => void handleOpenSettings()}
            >
              <Ionicons name="settings-outline" size={16} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>{t('home.qr.scanner.openSettingsBtn')}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.secondaryBtn}
            activeOpacity={0.75}
            onPress={handleClose}
          >
            <Text style={styles.secondaryBtnText}>{t('home.qr.scanner.manualFallback')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.cameraRoot}>
      {phase !== 'camera_error' ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torchOn}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={phase === 'scanning' ? handleBarcodeScanned : undefined}
          onMountError={() => {
            setPhase('camera_error');
            setErrorMessage(t('home.qr.scanner.cameraError'));
          }}
        />
      ) : null}

      {/* カメラプレビュー上のオーバーレイ（CameraView の兄弟要素として配置） */}
      <View style={styles.overlayRoot} pointerEvents="box-none">
        {/* 上部バー */}
        <View
          style={[
            styles.topBar,
            {
              paddingTop: Math.max(insets.top + 10, 20),
              paddingLeft: Math.max(insets.left + 16, 16),
              paddingRight: Math.max(insets.right + 16, 16),
            },
          ]}
        >
          <TouchableOpacity
            style={styles.headerCircleBtn}
            activeOpacity={0.75}
            disabled={phase === 'joining'}
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <Text style={styles.topTitle} numberOfLines={1}>
            {t('home.qr.scanner.title')}
          </Text>

          <TouchableOpacity
            style={[styles.headerCircleBtn, torchOn && styles.headerCircleBtnActive]}
            activeOpacity={0.75}
            disabled={phase === 'joining' || phase === 'camera_error'}
            onPress={() => setTorchOn((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={
              torchOn ? t('home.qr.scanner.torchOn') : t('home.qr.scanner.torchOff')
            }
          >
            <Ionicons
              name={torchOn ? 'flashlight' : 'flashlight-outline'}
              size={20}
              color={torchOn ? '#2D2522' : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>

        {/* 中央ビューファインダー */}
        <View style={styles.middleArea} pointerEvents="box-none">
          <View style={[styles.scanFrame, { width: frameSize, height: frameSize }]}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />

            {phase === 'joining' ? (
              <View style={styles.joiningOverlay}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.joiningLabel}>{t('home.qr.scanner.joining')}</Text>
                {detectedCode ? (
                  <Text style={styles.joiningCode}>{detectedCode}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {/* 下部ガイド・フィードバック */}
        <View
          style={[
            styles.bottomArea,
            {
              paddingBottom: Math.max(insets.bottom + 20, 28),
              paddingLeft: Math.max(insets.left + 20, 20),
              paddingRight: Math.max(insets.right + 20, 20),
            },
          ]}
        >
          {phase === 'invalid' && errorMessage ? (
            <View style={styles.invalidPill}>
              <Ionicons name="alert-circle" size={16} color="#FFD8CE" />
              <Text style={styles.invalidPillText}>{errorMessage}</Text>
            </View>
          ) : null}

          {phase === 'join_error' || phase === 'camera_error' ? (
            <View style={[styles.errorCard, shadows.card]}>
              <View style={styles.errorHeader}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.dangerText} />
                <Text style={styles.errorText}>
                  {errorMessage ?? t('home.alerts.connectErrorBody')}
                </Text>
              </View>
              <View style={styles.errorActionsRow}>
                {phase === 'join_error' ? (
                  <TouchableOpacity
                    style={styles.retryScanBtn}
                    activeOpacity={0.85}
                    onPress={handleRetryScan}
                  >
                    <Ionicons name="scan-outline" size={15} color="#FFFFFF" />
                    <Text style={styles.retryScanBtnText}>
                      {t('home.qr.scanner.retryBtn')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={styles.closeErrorBtn}
                  activeOpacity={0.8}
                  onPress={handleClose}
                >
                  <Text style={styles.closeErrorBtnText}>
                    {phase === 'camera_error'
                      ? t('home.qr.scanner.manualFallback')
                      : t('common.close')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              <Text style={styles.guideText}>{t('home.qr.scanner.guide')}</Text>
              <TouchableOpacity
                style={styles.manualFallbackBtn}
                activeOpacity={0.75}
                disabled={phase === 'joining'}
                onPress={handleClose}
              >
                <Ionicons name="keypad-outline" size={15} color="#F5EFE7" />
                <Text style={styles.manualFallbackText}>
                  {t('home.qr.scanner.manualFallback')}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </View>
  );
};

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  visible,
  onClose,
  onJoinWithCode,
  onJoinSuccess,
}) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [isJoining, setIsJoining] = useState(false);

  const handleRequestClose = useCallback(() => {
    if (isJoining) return;
    onClose();
  }, [isJoining, onClose]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleRequestClose}
    >
      {!visible ? null : Platform.OS === 'web' ? (
        <View
          style={[
            styles.permissionScreen,
            {
              paddingTop: Math.max(insets.top + 16, 24),
              paddingBottom: Math.max(insets.bottom + 20, 28),
            },
          ]}
        >
          <View style={[styles.permissionCard, shadows.cardFloating]}>
            <View style={styles.permissionIconCircle}>
              <Ionicons name="phone-portrait-outline" size={28} color={colors.primaryDark} />
            </View>
            <Text style={styles.permissionTitle}>
              {t('home.qr.scanner.webUnsupportedTitle')}
            </Text>
            <Text style={styles.permissionBody}>
              {t('home.qr.scanner.webUnsupportedBody')}
            </Text>
            <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={onClose}>
              <Text style={styles.primaryBtnText}>{t('home.qr.scanner.manualFallback')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <NativeQrScannerContent
          onClose={onClose}
          onJoinWithCode={onJoinWithCode}
          onJoinSuccess={onJoinSuccess}
          onJoiningStateChange={setIsJoining}
        />
      )}
    </Modal>
  );
};

const CORNER_SIZE = 28;
const CORNER_THICKNESS = 4;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  permissionScreen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  permissionCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  permissionIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  permissionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 8,
  },
  permissionBody: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 20,
  },
  secondaryBtn: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    lineHeight: 19,
  },
  cameraRoot: {
    flex: 1,
    backgroundColor: '#171311',
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(20, 16, 14, 0.34)',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
  },
  headerCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(24, 19, 17, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCircleBtnActive: {
    backgroundColor: '#F5EFE7',
    borderColor: '#F5EFE7',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  middleArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: colors.primary,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 20,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 20,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 20,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 20,
  },
  joiningOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(24, 19, 17, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
  },
  joiningLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  joiningCode: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.secondary,
    letterSpacing: 2,
  },
  bottomArea: {
    alignItems: 'center',
    gap: 12,
  },
  guideText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 20,
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  manualFallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(24, 19, 17, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  manualFallbackText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F5EFE7',
  },
  invalidPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(184, 74, 57, 0.92)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  invalidPillText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 18,
  },
  errorCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: isDark ? colors.card : colors.background,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 19,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  retryScanBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  retryScanBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  closeErrorBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  closeErrorBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  });
