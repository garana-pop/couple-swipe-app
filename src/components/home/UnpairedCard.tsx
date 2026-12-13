import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';

interface UnpairedCardProps {
  isInitialized: boolean;
  hasPair: boolean;
  pairCode: string;
  myName: string;
  inputCode: string;
  autoFilledFromLink: boolean;
  copied: boolean;
  submitting: boolean;
  onChangeInputCode: (text: string) => void;
  onSaveName: (name: string) => Promise<boolean>;
  onCreatePair: () => void;
  onConnect: () => void;
  onOpenQrScanner: () => void;
  onOpenInviteQrModal: () => void;
  onShareInvite: () => void;
  onCopyCode: () => void;
  onRefreshState: () => void;
  onRegenerateInviteCode: () => void;
  onLeavePair: () => void;
}

export const UnpairedCard = React.memo(function UnpairedCard({
  isInitialized,
  hasPair,
  pairCode,
  myName,
  inputCode,
  autoFilledFromLink,
  copied,
  submitting,
  onChangeInputCode,
  onSaveName,
  onCreatePair,
  onConnect,
  onOpenQrScanner,
  onOpenInviteQrModal,
  onShareInvite,
  onCopyCode,
  onRefreshState,
  onRegenerateInviteCode,
  onLeavePair,
}: UnpairedCardProps) {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');

  const handleToggleEdit = () => {
    setNameInput(myName);
    setIsEditingName((v) => !v);
  };

  const handleSave = async () => {
    const ok = await onSaveName(nameInput);
    if (ok) {
      setIsEditingName(false);
    }
  };

  return (
    <>
      <View style={styles.heroSection}>
        <View style={styles.heroBadge}>
          <Ionicons name="layers-outline" size={13} color={colors.primary} />
          <Text style={styles.heroBadgeText}>{t('home.hero.badge')}</Text>
        </View>
        <Text style={styles.heroSubtitle}>{t('home.hero.subtitle')}</Text>
      </View>

      <View style={[styles.card, shadows.card]}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeader}>
            <Ionicons name="people" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>{t('home.pairCard.title')}</Text>
          </View>
          <TouchableOpacity style={styles.editNameTrigger} onPress={handleToggleEdit}>
            <Ionicons name="create-outline" size={14} color={colors.primaryDark} />
            <Text style={styles.editNameTriggerText} numberOfLines={1}>
              {t('home.editNameTrigger', { name: myName })}
            </Text>
          </TouchableOpacity>
        </View>

        {isEditingName && (
          <View style={styles.nameEditBox}>
            <TextInput
              style={styles.input}
              placeholder={t('home.namePlaceholder')}
              placeholderTextColor={colors.textLight}
              value={nameInput}
              onChangeText={setNameInput}
              maxLength={20}
            />
            <TouchableOpacity style={styles.connectButton} onPress={() => void handleSave()}>
              <Text style={styles.connectButtonText}>{t('common.save')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {!isInitialized ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.loadingText}>{t('home.pairCard.checking')}</Text>
          </View>
        ) : hasPair ? (
          <View style={styles.unpairedContainer}>
            <Text style={styles.unpairedDesc}>{t('home.pairCard.codeIssuedDesc')}</Text>

            <View style={styles.myCodeBox}>
              <Text style={styles.inputLabel}>{t('home.pairCard.yourInviteCode')}</Text>
              <View style={styles.codeRow}>
                <Text
                  style={styles.myCodeText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {pairCode}
                </Text>
                <View style={styles.codeActionsRow}>
                  <TouchableOpacity
                    style={styles.codeQrIconBtn}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={t('home.pairCard.showQr')}
                    onPress={onOpenInviteQrModal}
                  >
                    <Ionicons name="qr-code-outline" size={16} color={colors.primaryDark} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.codeShareIconBtn}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={t('home.pairCard.share')}
                    onPress={onShareInvite}
                  >
                    <Ionicons name="share-outline" size={15} color={colors.textMuted} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.codeCopyBtn} onPress={onCopyCode}>
                    <Text style={styles.codeCopyBtnText}>
                      {copied ? t('home.pairCard.copied') : t('home.pairCard.copy')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.pendingActionsRow}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onRefreshState}>
                <Ionicons name="refresh-outline" size={15} color={colors.primaryDark} />
                <Text
                  style={styles.secondaryBtnText}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t('home.pairCard.checkJoin')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onRegenerateInviteCode}>
                <Ionicons name="key-outline" size={15} color={colors.primaryDark} />
                <Text
                  style={styles.secondaryBtnText}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t('home.pairCard.regenerateCode')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={onLeavePair}>
                <Ionicons name="close-circle-outline" size={15} color={colors.dangerText} />
                <Text
                  style={[styles.secondaryBtnText, { color: colors.dangerText }]}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {t('home.pairCard.leave')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.unpairedContainer}>
            <Text style={styles.unpairedDesc}>{t('home.pairCard.unpairedDesc')}</Text>

            <TouchableOpacity
              style={styles.createPairBtn}
              activeOpacity={0.8}
              disabled={submitting}
              onPress={onCreatePair}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.createPairBtnText}>{t('home.pairCard.createPairBtn')}</Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>{t('home.pairCard.enterCodeLabel')}</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  placeholder={t('home.pairCard.codePlaceholder')}
                  placeholderTextColor={colors.textLight}
                  value={inputCode}
                  onChangeText={onChangeInputCode}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.connectButton}
                  disabled={submitting}
                  onPress={onConnect}
                >
                  <Text style={styles.connectButtonText}>{t('home.pairCard.connectBtn')}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={styles.scanQrBtn}
                activeOpacity={0.8}
                disabled={submitting}
                onPress={onOpenQrScanner}
              >
                <Ionicons name="qr-code-outline" size={16} color={colors.primaryDark} />
                <Text style={styles.scanQrBtnText}>{t('home.pairCard.scanQrBtn')}</Text>
              </TouchableOpacity>
              {autoFilledFromLink && (
                <View style={styles.autoFilledHintRow}>
                  <Ionicons name="checkmark-circle-outline" size={14} color={colors.primaryDark} />
                  <Text style={styles.autoFilledHintText}>{t('home.pairCard.autoFilledHint')}</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </View>
    </>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    heroSection: {
      alignItems: 'center',
      marginTop: 4,
      marginBottom: 16,
    },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 20,
      marginBottom: 8,
      maxWidth: '100%',
    },
    heroBadgeText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
      flexShrink: 1,
      lineHeight: 18,
    },
    heroSubtitle: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 21,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: 22,
      padding: 18,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 12,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.text,
      flexShrink: 1,
      lineHeight: 21,
    },
    editNameTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surface,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
      maxWidth: '48%',
      flexShrink: 0,
    },
    editNameTriggerText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      flexShrink: 1,
      lineHeight: 16,
    },
    nameEditBox: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 12,
    },
    loadingBox: {
      paddingVertical: 20,
      alignItems: 'center',
      gap: 8,
    },
    loadingText: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 18,
    },
    unpairedContainer: {},
    unpairedDesc: {
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 20,
      marginBottom: 12,
    },
    createPairBtn: {
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 12,
      marginBottom: 14,
    },
    createPairBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 19,
    },
    myCodeBox: {
      backgroundColor: colors.surface,
      padding: 12,
      borderRadius: 14,
      marginBottom: 12,
    },
    codeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 6,
    },
    myCodeText: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.primaryDark,
      letterSpacing: 2,
      flexShrink: 1,
    },
    codeActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    codeQrIconBtn: {
      width: 32,
      height: 30,
      borderRadius: 8,
      backgroundColor: colors.primaryLight,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeShareIconBtn: {
      width: 32,
      height: 30,
      borderRadius: 8,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeCopyBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      flexShrink: 0,
    },
    codeCopyBtnText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '700',
      lineHeight: 17,
    },
    pendingActionsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'space-between',
    },
    secondaryBtn: {
      flex: 1,
      minWidth: '30%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 9,
      paddingHorizontal: 8,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    secondaryBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 15,
    },
    inputSection: {
      marginTop: 4,
    },
    inputLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMuted,
      lineHeight: 18,
      marginBottom: 6,
    },
    inputRow: {
      flexDirection: 'row',
      gap: 8,
    },
    input: {
      flex: 1,
      minHeight: 42,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 12,
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
      backgroundColor: colors.inputBg,
    },
    connectButton: {
      backgroundColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 16,
      borderRadius: 10,
      flexShrink: 0,
    },
    connectButtonText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
      lineHeight: 19,
    },
    scanQrBtn: {
      marginTop: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 11,
      paddingVertical: 10.5,
      paddingHorizontal: 14,
    },
    scanQrBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primaryDark,
      lineHeight: 18,
    },
    autoFilledHintRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 7,
    },
    autoFilledHintText: {
      flex: 1,
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.primaryDark,
      lineHeight: 17,
    },
  });
