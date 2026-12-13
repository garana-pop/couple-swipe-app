import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import type { PairStats } from '../../types';

interface CompactPairHeaderProps {
  myName: string;
  partnerName: string;
  pairStats: PairStats;
  onSaveName: (name: string) => Promise<boolean>;
  onOpenHistory: () => void;
}

export const CompactPairHeader = React.memo(function CompactPairHeader({
  myName,
  partnerName,
  pairStats,
  onSaveName,
  onOpenHistory,
}: CompactPairHeaderProps) {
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
    <View style={[styles.compactPairBar, shadows.cardSmall]}>
      <View style={styles.compactPairBarMain}>
        <View style={styles.compactPairIdentity}>
          <View style={styles.compactAvatars}>
            <View style={[styles.compactAvatarCircle, styles.compactAvatarCirclePrimary]}>
              <Text style={styles.compactAvatarInitial}>{myName.slice(0, 1)}</Text>
            </View>
            <View style={[styles.compactAvatarCircle, styles.compactAvatarCirclePartner]}>
              <Text style={styles.compactAvatarInitial}>{partnerName.slice(0, 1)}</Text>
            </View>
          </View>
          <Text style={styles.compactPairNames} numberOfLines={1}>
            {myName} & {partnerName}
          </Text>
        </View>

        <View style={styles.compactPairActions}>
          <TouchableOpacity
            style={styles.compactActionChip}
            activeOpacity={0.7}
            onPress={handleToggleEdit}
          >
            <Ionicons name="create-outline" size={13} color={colors.primaryDark} />
            <Text style={styles.compactActionChipText}>{t('home.editNameChip')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {isEditingName && (
        <View style={styles.compactNameEditBox}>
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

      <TouchableOpacity style={styles.streakStatsRow} activeOpacity={0.75} onPress={onOpenHistory}>
        <View style={styles.streakPill}>
          <Ionicons
            name={pairStats.currentStreak > 0 ? 'flame' : 'flame-outline'}
            size={14}
            color={pairStats.currentStreak > 0 ? colors.primary : colors.textMuted}
          />
          <Text
            style={[
              styles.streakPillText,
              pairStats.currentStreak > 0 && styles.streakPillTextActive,
            ]}
          >
            {t('home.streak', { count: pairStats.currentStreak })}
          </Text>
        </View>

        <View style={styles.streakMetaGroup}>
          <Text
            style={[
              styles.streakMetaText,
              pairStats.myUnansweredDays > 0 && styles.streakMetaUnanswered,
            ]}
          >
            {t('home.unansweredDays', { count: pairStats.myUnansweredDays })}
          </Text>
          {pairStats.overallMatchRate !== null ? (
            <>
              <Text style={styles.streakMetaDot}>•</Text>
              <Text style={styles.streakMetaText}>
                {t('home.matchRateShort', { percentage: pairStats.overallMatchRate })}
              </Text>
            </>
          ) : null}
        </View>
      </TouchableOpacity>
    </View>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    compactPairBar: {
      backgroundColor: colors.card,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginBottom: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    compactPairBarMain: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    compactPairIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
      minWidth: 0,
    },
    compactAvatars: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
    },
    compactAvatarCircle: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.card,
    },
    compactAvatarCirclePrimary: {
      backgroundColor: colors.avatarPrimaryBg,
      zIndex: 2,
    },
    compactAvatarCirclePartner: {
      backgroundColor: colors.surface,
      marginLeft: -7,
      zIndex: 1,
    },
    compactAvatarInitial: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.text,
    },
    compactPairNames: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
      flexShrink: 1,
      lineHeight: 19,
    },
    compactPairActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    compactActionChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.surface,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
    },
    compactActionChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primaryDark,
      lineHeight: 16,
    },
    compactNameEditBox: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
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
    streakStatsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 9,
      paddingTop: 9,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    streakPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.streakPillBg,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 10,
    },
    streakPillText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textMuted,
      lineHeight: 16,
    },
    streakPillTextActive: {
      color: colors.primaryDark,
      fontWeight: '800',
    },
    streakMetaGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 5,
      flexShrink: 1,
    },
    streakMetaText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textMuted,
      lineHeight: 16,
    },
    streakMetaUnanswered: {
      color: colors.warningAccent,
      fontWeight: '800',
    },
    streakMetaDot: {
      fontSize: 11,
      color: colors.textLight,
    },
  });
