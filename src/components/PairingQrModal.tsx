import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { QrCodeSvg } from './QrCodeSvg';

const POLL_FAST_MS = 5_000; // 最初の 30 秒: 5 秒間隔
const POLL_MEDIUM_MS = 10_000; // 30 秒〜2 分: 10 秒間隔
const POLL_SLOW_MS = 20_000; // 2 分〜5 分: 20 秒間隔
const POLL_MAX_DURATION_MS = 5 * 60 * 1000; // 5 分経過で自動停止（放置時の負荷防止）
const POLL_MAX_ERROR_MS = 60_000;

function computeNextPollDelay(elapsedMs: number, consecutiveErrors: number): number {
  const base =
    elapsedMs < 30_000 ? POLL_FAST_MS : elapsedMs < 120_000 ? POLL_MEDIUM_MS : POLL_SLOW_MS;
  if (consecutiveErrors <= 0) return base;
  const multiplier = Math.min(2 ** consecutiveErrors, 8);
  return Math.min(base * multiplier, POLL_MAX_ERROR_MS);
}

interface PairingQrModalProps {
  visible: boolean;
  pairCode: string;
  qrValue: string;
  copied: boolean;
  isPairConnected: boolean;
  isSupabaseReady: boolean;
  onClose: () => void;
  onCopyCode: () => void | Promise<void>;
  onShareInvite: () => void | Promise<void>;
  onPollConnection: () => Promise<{ ok: boolean; isPairConnected: boolean }>;
  onConnectedDetected: () => void;
}

export const PairingQrModal: React.FC<PairingQrModalProps> = ({
  visible,
  pairCode,
  qrValue,
  copied,
  isPairConnected,
  isSupabaseReady,
  onClose,
  onCopyCode,
  onShareInvite,
  onPollConnection,
  onConnectedDetected,
}) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();

  const [pausedEpoch, setPausedEpoch] = useState<number | null>(null);
  const [checkingNow, setCheckingNow] = useState(false);
  const [pollEpoch, setPollEpoch] = useState(0);

  const autoDetectPaused = visible && pausedEpoch === pollEpoch;

  const onPollRef = useRef(onPollConnection);
  const onConnectedRef = useRef(onConnectedDetected);
  const notifiedConnectedRef = useRef(false);

  useEffect(() => {
    onPollRef.current = onPollConnection;
  }, [onPollConnection]);

  useEffect(() => {
    onConnectedRef.current = onConnectedDetected;
  }, [onConnectedDetected]);

  // モーダルが開いている間だけ段階的バックオフでパートナー参加を自動検知（最大 5 分・BG 停止）
  useEffect(() => {
    if (!visible) {
      notifiedConnectedRef.current = false;
      return;
    }
    if (!isSupabaseReady || isPairConnected) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let startedAt = Date.now();
    let consecutiveErrors = 0;
    let currentAppState: AppStateStatus =
      (AppState.currentState as AppStateStatus | null | undefined) ?? 'active';

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (cancelled) return;
      if (Platform.OS !== 'web' && currentAppState !== 'active') return;
      const elapsed = Date.now() - startedAt;
      if (elapsed >= POLL_MAX_DURATION_MS) {
        setPausedEpoch(pollEpoch);
        return;
      }
      const delay = computeNextPollDelay(elapsed, consecutiveErrors);
      timer = setTimeout(() => {
        void runPoll();
      }, delay);
    };

    const runPoll = async () => {
      if (cancelled) return;
      if (Platform.OS !== 'web' && currentAppState !== 'active') return;
      try {
        const res = await onPollRef.current();
        if (cancelled) return;
        if (res.isPairConnected) {
          if (!notifiedConnectedRef.current) {
            notifiedConnectedRef.current = true;
            onConnectedRef.current();
          }
          return;
        }
        consecutiveErrors = res.ok ? 0 : consecutiveErrors + 1;
      } catch {
        if (cancelled) return;
        consecutiveErrors += 1;
      }
      scheduleNext();
    };

    // 初回は表示直後の負荷を避け 4 秒後に 1 回目をチェック
    timer = setTimeout(() => {
      void runPoll();
    }, 4_000);

    const appStateSub =
      Platform.OS === 'web'
        ? null
        : AppState.addEventListener('change', (nextState) => {
            const prevState = currentAppState;
            currentAppState = nextState;
            if (nextState !== 'active') {
              clearTimer();
            } else if (prevState !== 'active') {
              startedAt = Date.now();
              consecutiveErrors = 0;
              setPausedEpoch(null);
              void runPoll();
            }
          });

    return () => {
      cancelled = true;
      clearTimer();
      appStateSub?.remove();
    };
  }, [visible, isSupabaseReady, isPairConnected, pollEpoch]);

  // ポーリング以外の経路（背景更新等）で isPairConnected が true になった場合も自動閉鎖
  useEffect(() => {
    if (visible && isPairConnected && !notifiedConnectedRef.current) {
      notifiedConnectedRef.current = true;
      onConnectedRef.current();
    }
  }, [visible, isPairConnected]);

  const handleClose = () => {
    setPausedEpoch(null);
    onClose();
  };

  const handleManualCheck = async () => {
    if (checkingNow || !isSupabaseReady) return;
    setCheckingNow(true);
    try {
      const res = await onPollRef.current();
      if (res.isPairConnected && !notifiedConnectedRef.current) {
        notifiedConnectedRef.current = true;
        onConnectedRef.current();
        return;
      }
      if (autoDetectPaused) {
        setPausedEpoch(null);
        setPollEpoch((prev) => prev + 1);
      }
    } finally {
      setCheckingNow(false);
    }
  };

  const qrSize = Math.max(176, Math.min(screenWidth - 116, 224));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View
        style={[
          styles.overlay,
          {
            paddingTop: Math.max(insets.top + 12, 20),
            paddingBottom: Math.max(insets.bottom + 12, 20),
            paddingLeft: Math.max(insets.left + 16, 18),
            paddingRight: Math.max(insets.right + 16, 18),
          },
        ]}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />

        <View
          style={[
            styles.dialog,
            shadows.cardFloating,
            { width: Math.min(screenWidth - 36, 376) },
          ]}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <View style={styles.headerIconCircle}>
                <Ionicons name="qr-code-outline" size={18} color={colors.primaryDark} />
              </View>
              <Text style={styles.title} numberOfLines={1}>
                {t('home.qr.inviteModal.title')}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeIconBtn}
              onPress={handleClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
            >
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.desc}>{t('home.qr.inviteModal.desc')}</Text>

            <View style={[styles.qrFrame, shadows.cardSmall]}>
              {qrValue ? (
                <QrCodeSvg
                  value={qrValue}
                  size={qrSize}
                  color="#2D2522"
                  backgroundColor="#FFFFFF"
                  ecc="M"
                  border={4}
                  accessibilityLabel={t('home.qr.inviteModal.title')}
                />
              ) : null}
            </View>

            <View style={styles.codeSummaryBox}>
              <Text style={styles.codeValue} selectable>
                {pairCode}
              </Text>
              <Text style={styles.validityText}>{t('home.qr.inviteModal.validity')}</Text>
            </View>

            {isSupabaseReady ? (
              <View style={styles.autoDetectRow}>
                <View
                  style={[
                    styles.autoDetectDot,
                    autoDetectPaused && styles.autoDetectDotPaused,
                  ]}
                />
                <Text style={styles.autoDetectText}>
                  {autoDetectPaused
                    ? t('home.qr.inviteModal.autoDetectPaused')
                    : t('home.qr.inviteModal.autoDetectActive')}
                </Text>
              </View>
            ) : null}

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.secondaryActionBtn}
                activeOpacity={0.8}
                onPress={() => void onCopyCode()}
              >
                <Ionicons
                  name={copied ? 'checkmark-circle' : 'copy-outline'}
                  size={15}
                  color={colors.primaryDark}
                />
                <Text style={styles.secondaryActionText} numberOfLines={1}>
                  {copied ? t('home.pairCard.copied') : t('home.pairCard.copy')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.primaryActionBtn}
                activeOpacity={0.85}
                onPress={() => void onShareInvite()}
              >
                <Ionicons name="share-outline" size={15} color="#FFFFFF" />
                <Text style={styles.primaryActionText} numberOfLines={1}>
                  {t('home.pairCard.share')}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.footerRow}>
              {isSupabaseReady ? (
                <TouchableOpacity
                  style={styles.checkBtn}
                  activeOpacity={0.75}
                  disabled={checkingNow}
                  onPress={() => void handleManualCheck()}
                >
                  {checkingNow ? (
                    <ActivityIndicator size="small" color={colors.primaryDark} />
                  ) : (
                    <>
                      <Ionicons name="refresh-outline" size={14} color={colors.primaryDark} />
                      <Text style={styles.checkBtnText}>
                        {t('home.qr.inviteModal.checkNow')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={styles.closeBtn}
                activeOpacity={0.75}
                onPress={handleClose}
              >
                <Text style={styles.closeBtnText}>{t('common.close')}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(30, 24, 20, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dialog: {
    maxHeight: '90%',
    backgroundColor: colors.background,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  headerIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
    lineHeight: 22,
  },
  closeIconBtn: {
    padding: 4,
  },
  desc: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 19,
    marginBottom: 14,
  },
  qrFrame: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
  },
  codeSummaryBox: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
  },
  codeValue: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.primaryDark,
    letterSpacing: 3,
    lineHeight: 26,
  },
  validityText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  autoDetectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 14,
    paddingHorizontal: 6,
  },
  autoDetectDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.directions.UP.color,
    flexShrink: 0,
  },
  autoDetectDotPaused: {
    backgroundColor: colors.textLight,
  },
  autoDetectText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 16,
    flexShrink: 1,
    textAlign: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  secondaryActionText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primaryDark,
    flexShrink: 1,
  },
  primaryActionBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  primaryActionText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  checkBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    minHeight: 40,
  },
  checkBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  closeBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    minHeight: 40,
  },
  closeBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  });
