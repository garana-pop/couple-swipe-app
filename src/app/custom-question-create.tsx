import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { ThemeColors } from '../constants/theme';
import { getCurrentLocale } from '../i18n';
import {
  formatIsoFullDate,
  formatIsoShortDate,
  formatYearMonth,
  getCalendarWeekdayLabels,
} from '../i18n/format';
import { getDeviceFirstWeekday } from '../i18n/locale';
import { showAlert } from '../lib/alert';
import {
  CUSTOM_QUESTION_CHOICE_MAX,
  CUSTOM_QUESTION_TITLE_MAX,
  containsDisallowedLinkOrContact,
  sanitizeCustomInputText,
} from '../lib/customQuestions';
import type { MatchRule, QuestionCategoryKey, SwipeDirection } from '../types';

const CATEGORY_KEYS: QuestionCategoryKey[] = [
  'lifestyle',
  'holidays',
  'anniversary',
  'food',
  'communication',
  'affection',
  'money_future',
  'travel',
  'relationship',
  'other',
];

const DIRECTIONS: SwipeDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function parseYearMonth(isoDate: string): { year: number; month: number } {
  const parts = isoDate.split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    return { year: parts[0], month: parts[1] };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function getNextYearMonth(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

function formatDateIso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function CustomQuestionCreateScreen() {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const locale = getCurrentLocale();
  const weekStartsOn = getDeviceFirstWeekday(locale);

  const {
    todayDate,
    customMaxScheduledDate,
    skipCustomQuestionConfirm,
    setSkipCustomQuestionConfirm,
    createCustomQuestion,
  } = useApp();

  const tomorrowDate = useMemo(() => shiftIsoDate(todayDate, 1), [todayDate]);
  const baseYm = useMemo(() => parseYearMonth(todayDate), [todayDate]);
  const nextYm = useMemo(
    () => getNextYearMonth(baseYm.year, baseYm.month),
    [baseYm.year, baseYm.month]
  );

  const [scheduledDate, setScheduledDate] = useState<string>(todayDate);
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState<0 | 1>(0);

  const [categoryKey, setCategoryKey] = useState<QuestionCategoryKey>('lifestyle');
  const [title, setTitle] = useState('');
  const [choices, setChoices] = useState<Record<SwipeDirection, string>>({
    UP: '',
    DOWN: '',
    LEFT: '',
    RIGHT: '',
  });
  const [matchRule, setMatchRule] = useState<MatchRule>('exact');

  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [mirrorExampleVisible, setMirrorExampleVisible] = useState(false);
  const [dontShowAgainChecked, setDontShowAgainChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdTodayId, setCreatedTodayId] = useState<string | null>(null);

  const activeYm = calendarMonthOffset === 0 ? baseYm : nextYm;
  const weekdayLabels = useMemo(
    () => getCalendarWeekdayLabels(locale, weekStartsOn),
    [locale, weekStartsOn]
  );

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(activeYm.year, activeYm.month - 1, 1)).getUTCDay();
    const leadingBlanks = (firstDow - weekStartsOn + 7) % 7;
    const daysInMonth = new Date(Date.UTC(activeYm.year, activeYm.month, 0)).getUTCDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(formatDateIso(activeYm.year, activeYm.month, d));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [activeYm.year, activeYm.month, weekStartsOn]);

  const hasDisallowedLink = useMemo(() => {
    return (
      containsDisallowedLinkOrContact(title) ||
      DIRECTIONS.some((dir) => containsDisallowedLinkOrContact(choices[dir]))
    );
  }, [title, choices]);

  const validateForm = (): {
    ok: boolean;
    cleanTitle?: string;
    cleanChoices?: Record<SwipeDirection, string>;
    error?: string;
  } => {
    const cleanTitle = sanitizeCustomInputText(title);
    if (!cleanTitle) {
      return { ok: false, error: t('customQuestions.create.validationTitleEmpty') };
    }
    if (cleanTitle.length > CUSTOM_QUESTION_TITLE_MAX) {
      return {
        ok: false,
        error: t('customQuestions.create.validationTitleTooLong', {
          max: CUSTOM_QUESTION_TITLE_MAX,
        }),
      };
    }

    const cleanChoices: Record<SwipeDirection, string> = {
      UP: sanitizeCustomInputText(choices.UP),
      DOWN: sanitizeCustomInputText(choices.DOWN),
      LEFT: sanitizeCustomInputText(choices.LEFT),
      RIGHT: sanitizeCustomInputText(choices.RIGHT),
    };

    if (DIRECTIONS.some((dir) => !cleanChoices[dir])) {
      return { ok: false, error: t('customQuestions.create.validationChoicesEmpty') };
    }
    if (DIRECTIONS.some((dir) => cleanChoices[dir].length > CUSTOM_QUESTION_CHOICE_MAX)) {
      return {
        ok: false,
        error: t('customQuestions.create.validationChoicesTooLong', {
          max: CUSTOM_QUESTION_CHOICE_MAX,
        }),
      };
    }
    if (
      containsDisallowedLinkOrContact(cleanTitle) ||
      DIRECTIONS.some((dir) => containsDisallowedLinkOrContact(cleanChoices[dir]))
    ) {
      return { ok: false, error: t('customQuestions.create.validationUrlNotAllowed') };
    }
    if (scheduledDate < todayDate || scheduledDate > customMaxScheduledDate) {
      return { ok: false, error: t('customQuestions.errors.invalidScheduledDate') };
    }

    return { ok: true, cleanTitle, cleanChoices };
  };

  const executeCreate = async () => {
    const validated = validateForm();
    if (!validated.ok || !validated.cleanTitle || !validated.cleanChoices) {
      showAlert(t('common.error'), validated.error ?? t('customQuestions.errors.generic'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await createCustomQuestion({
        categoryKey,
        title: validated.cleanTitle,
        choices: validated.cleanChoices,
        matchRule,
        scheduledDate,
      });

      if (!res.ok || !res.question) {
        showAlert(t('common.error'), res.error ?? t('customQuestions.errors.generic'));
        return;
      }

      if (res.question.scheduledDate <= todayDate) {
        setCreatedTodayId(res.question.id);
      } else {
        showAlert(
          t('customQuestions.create.createdTitleFuture'),
          t('customQuestions.create.createdBodyFuture', {
            date: formatIsoFullDate(res.question.scheduledDate, locale),
          })
        );
        router.back();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePressSubmit = () => {
    if (submitting) return;
    const validated = validateForm();
    if (!validated.ok) {
      showAlert(t('common.error'), validated.error ?? t('customQuestions.errors.generic'));
      return;
    }

    if (skipCustomQuestionConfirm) {
      void executeCreate();
      return;
    }

    setDontShowAgainChecked(false);
    setConfirmModalVisible(true);
  };

  const handleConfirmCreate = async () => {
    setConfirmModalVisible(false);
    if (dontShowAgainChecked) {
      await setSkipCustomQuestionConfirm(true);
    }
    await executeCreate();
  };

  const isSelectedToday = scheduledDate === todayDate;
  const formattedSelectedDate = formatIsoFullDate(scheduledDate, locale);
  const formattedMaxDate = formatIsoShortDate(customMaxScheduledDate, locale);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: 44 + insets.bottom,
            paddingLeft: 18 + insets.left,
            paddingRight: 18 + insets.right,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. 公開予定日 */}
        <View style={[styles.card, shadows.cardSmall]}>
          <Text style={styles.sectionLabel}>{t('customQuestions.create.scheduleLabel')}</Text>
          <Text style={styles.helperText}>
            {t('customQuestions.create.scheduleHint', { maxDate: formattedMaxDate })}
          </Text>

          <View style={styles.quickDateRow}>
            <TouchableOpacity
              style={[
                styles.quickDateChip,
                scheduledDate === todayDate && !showCalendar && styles.quickDateChipActive,
              ]}
              onPress={() => {
                setScheduledDate(todayDate);
                setShowCalendar(false);
              }}
            >
              <Text
                style={[
                  styles.quickDateChipText,
                  scheduledDate === todayDate && !showCalendar && styles.quickDateChipTextActive,
                ]}
              >
                {t('customQuestions.create.quickToday')}
              </Text>
            </TouchableOpacity>

            {tomorrowDate <= customMaxScheduledDate ? (
              <TouchableOpacity
                style={[
                  styles.quickDateChip,
                  scheduledDate === tomorrowDate && !showCalendar && styles.quickDateChipActive,
                ]}
                onPress={() => {
                  setScheduledDate(tomorrowDate);
                  setShowCalendar(false);
                }}
              >
                <Text
                  style={[
                    styles.quickDateChipText,
                    scheduledDate === tomorrowDate &&
                      !showCalendar &&
                      styles.quickDateChipTextActive,
                  ]}
                >
                  {t('customQuestions.create.quickTomorrow')}
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[
                styles.quickDateChip,
                (showCalendar || (scheduledDate !== todayDate && scheduledDate !== tomorrowDate)) &&
                  styles.quickDateChipActive,
              ]}
              onPress={() => setShowCalendar((prev) => !prev)}
            >
              <Ionicons
                name="calendar-outline"
                size={14}
                color={
                  showCalendar || (scheduledDate !== todayDate && scheduledDate !== tomorrowDate)
                    ? '#FFFFFF'
                    : colors.text
                }
              />
              <Text
                style={[
                  styles.quickDateChipText,
                  (showCalendar ||
                    (scheduledDate !== todayDate && scheduledDate !== tomorrowDate)) &&
                    styles.quickDateChipTextActive,
                ]}
              >
                {t('customQuestions.create.quickPickDate')}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.selectedDateBanner}>
            <Ionicons
              name={isSelectedToday ? 'flash-outline' : 'time-outline'}
              size={15}
              color={isSelectedToday ? colors.primaryDark : colors.warningText}
            />
            <Text style={styles.selectedDateText}>
              {isSelectedToday
                ? t('customQuestions.create.selectedDateToday', { date: formattedSelectedDate })
                : t('customQuestions.create.selectedDateFuture', { date: formattedSelectedDate })}
            </Text>
          </View>

          {showCalendar ? (
            <View style={styles.calendarBox}>
              <View style={styles.calendarHeader}>
                <TouchableOpacity
                  style={[styles.calNavBtn, calendarMonthOffset === 0 && styles.calNavBtnDisabled]}
                  disabled={calendarMonthOffset === 0}
                  onPress={() => setCalendarMonthOffset(0)}
                >
                  <Ionicons
                    name="chevron-back"
                    size={18}
                    color={calendarMonthOffset === 0 ? colors.textLight : colors.text}
                  />
                </TouchableOpacity>
                <Text style={styles.calMonthTitle}>
                  {formatYearMonth(activeYm.year, activeYm.month, locale)}
                </Text>
                <TouchableOpacity
                  style={[styles.calNavBtn, calendarMonthOffset === 1 && styles.calNavBtnDisabled]}
                  disabled={calendarMonthOffset === 1}
                  onPress={() => setCalendarMonthOffset(1)}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={calendarMonthOffset === 1 ? colors.textLight : colors.text}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.calWeekRow}>
                {weekdayLabels.map((lbl, idx) => (
                  <Text key={`${lbl}-${idx}`} style={styles.calWeekLabel}>
                    {lbl}
                  </Text>
                ))}
              </View>

              <View style={styles.calGrid}>
                {calendarCells.map((iso, idx) => {
                  if (!iso) {
                    return <View key={`blank-${idx}`} style={styles.calCell} />;
                  }
                  const disabled = iso < todayDate || iso > customMaxScheduledDate;
                  const selected = iso === scheduledDate;
                  const dayNum = Number(iso.slice(8, 10));
                  return (
                    <TouchableOpacity
                      key={iso}
                      style={[
                        styles.calCell,
                        selected && styles.calCellSelected,
                        disabled && styles.calCellDisabled,
                      ]}
                      disabled={disabled}
                      onPress={() => setScheduledDate(iso)}
                    >
                      <Text
                        style={[
                          styles.calCellText,
                          selected && styles.calCellTextSelected,
                          disabled && styles.calCellTextDisabled,
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>

        {/* 2. カテゴリ */}
        <View style={[styles.card, shadows.cardSmall]}>
          <Text style={styles.sectionLabel}>{t('customQuestions.create.categoryLabel')}</Text>
          <View style={styles.categoryWrap}>
            {CATEGORY_KEYS.map((key) => {
              const active = categoryKey === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.catChip, active && styles.catChipActive]}
                  activeOpacity={0.8}
                  onPress={() => setCategoryKey(key)}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                    {t(`categories.${key}`, { ns: 'questions' })}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. 質問文 */}
        <View style={[styles.card, shadows.cardSmall]}>
          <View style={styles.labelRow}>
            <Text style={styles.sectionLabel}>
              {t('customQuestions.create.titleLabel', { max: CUSTOM_QUESTION_TITLE_MAX })}
            </Text>
            <Text
              style={[
                styles.counterText,
                title.length > CUSTOM_QUESTION_TITLE_MAX && styles.counterOver,
              ]}
            >
              {title.length}/{CUSTOM_QUESTION_TITLE_MAX}
            </Text>
          </View>
          <TextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder={t('customQuestions.create.titlePlaceholder')}
            placeholderTextColor={colors.textLight}
            maxLength={CUSTOM_QUESTION_TITLE_MAX}
            multiline
          />
        </View>

        {/* 4. 4方向の選択肢 */}
        <View style={[styles.card, shadows.cardSmall]}>
          <Text style={styles.sectionLabel}>
            {t('customQuestions.create.choicesLabel', { max: CUSTOM_QUESTION_CHOICE_MAX })}
          </Text>

          <View style={styles.choicesList}>
            {DIRECTIONS.map((dir) => {
              const dirMeta = colors.directions[dir];
              const iconName =
                dir === 'UP'
                  ? 'arrow-up'
                  : dir === 'DOWN'
                    ? 'arrow-down'
                    : dir === 'LEFT'
                      ? 'arrow-back'
                      : 'arrow-forward';
              const dirLabel = t(`directions.short.${dir}`);
              const val = choices[dir];
              return (
                <View key={dir} style={styles.choiceRow}>
                  <View style={[styles.dirBadge, { backgroundColor: dirMeta.bg }]}>
                    <Ionicons name={iconName} size={14} color={dirMeta.activeText} />
                    <Text style={[styles.dirBadgeText, { color: dirMeta.activeText }]}>
                      {dirLabel}
                    </Text>
                  </View>
                  <TextInput
                    style={styles.choiceInput}
                    value={val}
                    onChangeText={(next) => setChoices((prev) => ({ ...prev, [dir]: next }))}
                    placeholder={t('customQuestions.create.choicePlaceholder', { dir: dirLabel })}
                    placeholderTextColor={colors.textLight}
                    maxLength={CUSTOM_QUESTION_CHOICE_MAX}
                  />
                  <Text
                    style={[
                      styles.choiceCounter,
                      val.length > CUSTOM_QUESTION_CHOICE_MAX && styles.counterOver,
                    ]}
                  >
                    {val.length}/{CUSTOM_QUESTION_CHOICE_MAX}
                  </Text>
                </View>
              );
            })}
          </View>

          {hasDisallowedLink ? (
            <View style={styles.urlWarnBox}>
              <Ionicons name="warning-outline" size={15} color={colors.dangerText} />
              <Text style={styles.urlWarnText}>{t('customQuestions.create.urlWarning')}</Text>
            </View>
          ) : null}
        </View>

        {/* 5. 一致判定ルール */}
        <View style={[styles.card, shadows.cardSmall]}>
          <Text style={styles.sectionLabel}>{t('customQuestions.create.matchRuleLabel')}</Text>
          <View style={styles.ruleList}>
            {(
              [
                {
                  key: 'exact',
                  title: t('customQuestions.create.matchRuleExact'),
                  desc: t('customQuestions.create.matchRuleExactDesc'),
                },
                {
                  key: 'mirror_up_down',
                  title: t('customQuestions.create.matchRuleMirror'),
                  desc: t('customQuestions.create.matchRuleMirrorDesc'),
                },
              ] as { key: MatchRule; title: string; desc: string }[]
            ).map((opt) => {
              const active = matchRule === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.ruleOption, active && styles.ruleOptionActive]}
                  activeOpacity={0.8}
                  onPress={() => setMatchRule(opt.key)}
                >
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={active ? colors.primary : colors.textLight}
                  />
                  <View style={styles.ruleOptionTexts}>
                    <Text style={[styles.ruleOptionTitle, active && styles.ruleOptionTitleActive]}>
                      {opt.title}
                    </Text>
                    <Text style={styles.ruleOptionDesc}>{opt.desc}</Text>
                    {opt.key === 'mirror_up_down' ? (
                      <TouchableOpacity
                        style={styles.exampleLinkBtn}
                        activeOpacity={0.65}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 10 }}
                        onPress={(e) => {
                          e.stopPropagation();
                          setMirrorExampleVisible(true);
                        }}
                      >
                        <Ionicons
                          name="help-circle-outline"
                          size={13}
                          color={colors.textMuted}
                        />
                        <Text style={styles.exampleLinkText}>
                          {t('customQuestions.create.mirrorExampleLink')}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <Text style={styles.sameTimingHint}>{t('customQuestions.create.sameTimingHint')}</Text>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
          activeOpacity={0.85}
          disabled={submitting}
          onPress={handlePressSubmit}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.submitBtnText}>{t('customQuestions.create.submitBtn')}</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* 上下ペア一致の作成例モーダル */}
      <Modal
        visible={mirrorExampleVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMirrorExampleVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setMirrorExampleVisible(false)}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <View style={styles.modalHeader}>
              <Ionicons name="sparkles-outline" size={20} color={colors.primary} />
              <Text style={styles.modalTitle}>
                {t('customQuestions.create.mirrorExample.title')}
              </Text>
            </View>

            <View style={styles.exampleQuestionBox}>
              <Text style={styles.exampleQuestionLabel}>
                {t('customQuestions.create.mirrorExample.questionLabel')}
              </Text>
              <Text style={styles.exampleQuestionText}>
                {t('customQuestions.create.mirrorExample.question')}
              </Text>
            </View>

            <View style={styles.exampleChoicesList}>
              {DIRECTIONS.map((dir) => {
                const dirMeta = colors.directions[dir];
                const iconName =
                  dir === 'UP'
                    ? 'arrow-up'
                    : dir === 'DOWN'
                      ? 'arrow-down'
                      : dir === 'LEFT'
                        ? 'arrow-back'
                        : 'arrow-forward';
                const dirLabel = t(`directions.short.${dir}`);
                const isPairedDir = dir === 'UP' || dir === 'DOWN';
                return (
                  <View
                    key={dir}
                    style={[
                      styles.exampleChoiceRow,
                      isPairedDir && styles.exampleChoiceRowPaired,
                    ]}
                  >
                    <View style={[styles.exampleDirBadge, { backgroundColor: dirMeta.bg }]}>
                      <Ionicons name={iconName} size={12} color={dirMeta.activeText} />
                      <Text style={[styles.exampleDirBadgeText, { color: dirMeta.activeText }]}>
                        {dirLabel}
                      </Text>
                    </View>
                    <Text style={styles.exampleChoiceText}>
                      {t(`customQuestions.create.mirrorExample.choices.${dir}`)}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.exampleExplainBox}>
              <Text style={styles.exampleExplainText}>
                {t('customQuestions.create.mirrorExample.howItMatches')}
              </Text>
              <Text style={styles.exampleSideNote}>
                {t('customQuestions.create.mirrorExample.sideNote')}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.exampleCloseBtn}
              activeOpacity={0.8}
              onPress={() => setMirrorExampleVisible(false)}
            >
              <Text style={styles.exampleCloseBtnText}>
                {t('customQuestions.create.mirrorExample.closeBtn')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 作成前「編集不可」確認ポップアップ（次回以降非表示チェック付き） */}
      <Modal
        visible={confirmModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setConfirmModalVisible(false)}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <View style={styles.modalHeader}>
              <Ionicons name="alert-circle-outline" size={22} color={colors.warningAccent} />
              <Text style={styles.modalTitle}>{t('customQuestions.create.confirmTitle')}</Text>
            </View>

            <Text style={styles.modalBody}>
              {isSelectedToday
                ? t('customQuestions.create.confirmBodyToday', { date: formattedSelectedDate })
                : t('customQuestions.create.confirmBodyFuture', { date: formattedSelectedDate })}
            </Text>

            <View style={styles.confirmPreview}>
              <Text style={styles.confirmPreviewTitle} numberOfLines={2}>
                {t('common.quoted', { text: sanitizeCustomInputText(title) })}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.checkboxRow}
              activeOpacity={0.75}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: dontShowAgainChecked }}
              onPress={() => setDontShowAgainChecked((prev) => !prev)}
            >
              <Ionicons
                name={dontShowAgainChecked ? 'checkbox' : 'square-outline'}
                size={21}
                color={dontShowAgainChecked ? colors.primary : colors.textMuted}
              />
              <Text style={styles.checkboxLabel}>
                {t('customQuestions.create.dontShowAgain')}
              </Text>
            </TouchableOpacity>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setConfirmModalVisible(false)}
              >
                <Text style={styles.modalCancelBtnText}>
                  {t('customQuestions.create.confirmCancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={() => void handleConfirmCreate()}
              >
                <Text style={styles.modalSubmitBtnText}>
                  {t('customQuestions.create.confirmSubmit')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 今日公開の作成完了モーダル（今すぐ回答する導線） */}
      <Modal
        visible={Boolean(createdTodayId)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setCreatedTodayId(null);
          router.back();
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              setCreatedTodayId(null);
              router.back();
            }}
          />
          <View style={[styles.modalCard, shadows.cardFloating]}>
            <View style={styles.modalHeader}>
              <Ionicons name="checkmark-circle" size={22} color={colors.directions.UP.color} />
              <Text style={styles.modalTitle}>
                {t('customQuestions.create.createdTitleToday')}
              </Text>
            </View>
            <Text style={styles.modalBody}>{t('customQuestions.create.createdBodyToday')}</Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => {
                  setCreatedTodayId(null);
                  router.back();
                }}
              >
                <Text style={styles.modalCancelBtnText}>
                  {t('customQuestions.create.laterBtn')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={() => {
                  const targetId = createdTodayId;
                  setCreatedTodayId(null);
                  if (targetId) {
                    router.replace({
                      pathname: '/custom-question-play',
                      params: { id: targetId },
                    });
                  } else {
                    router.back();
                  }
                }}
              >
                <Text style={styles.modalSubmitBtnText}>
                  {t('customQuestions.create.answerNowBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  content: {
    paddingTop: 14,
    gap: 14,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.text,
  },
  helperText: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  quickDateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickDateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickDateChipActive: {
    backgroundColor: colors.primary,
    borderColor: isDark ? colors.primary : colors.primaryDark,
  },
  quickDateChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text,
  },
  quickDateChipTextActive: {
    color: '#FFFFFF',
  },
  selectedDateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  selectedDateText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
  },
  calendarBox: {
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calNavBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  calNavBtnDisabled: {
    opacity: 0.4,
  },
  calMonthTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  calWeekRow: {
    flexDirection: 'row',
  },
  calWeekLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  calCellSelected: {
    backgroundColor: colors.primary,
  },
  calCellDisabled: {
    opacity: 0.3,
  },
  calCellText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  calCellTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  calCellTextDisabled: {
    color: colors.textLight,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: {
    backgroundColor: isDark ? colors.primary : colors.darkCard,
    borderColor: isDark ? colors.primary : colors.darkCardBorder,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  catChipTextActive: {
    color: '#FFFFFF',
  },
  counterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  counterOver: {
    color: colors.dangerText,
  },
  titleInput: {
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
    padding: 12,
    fontSize: 14.5,
    color: colors.text,
    textAlignVertical: 'top',
  },
  choicesList: {
    gap: 10,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dirBadge: {
    width: 52,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  dirBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  choiceInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13.5,
    color: colors.text,
  },
  choiceCounter: {
    width: 34,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '600',
    color: colors.textLight,
  },
  urlWarnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.dangerBg,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  urlWarnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.dangerText,
    flex: 1,
  },
  ruleList: {
    gap: 8,
  },
  ruleOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 11,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ruleOptionActive: {
    backgroundColor: colors.primaryLight,
    borderColor: isDark ? colors.primary : '#E8B6A8',
  },
  ruleOptionTexts: {
    flex: 1,
    gap: 2,
  },
  ruleOptionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  ruleOptionTitleActive: {
    color: colors.primaryDark,
  },
  ruleOptionDesc: {
    fontSize: 11.5,
    color: colors.textMuted,
    lineHeight: 16,
  },
  exampleLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 5,
    paddingVertical: 2,
  },
  exampleLinkText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
    textDecorationLine: 'underline',
  },
  exampleQuestionBox: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 3,
  },
  exampleQuestionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.textLight,
  },
  exampleQuestionText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  exampleChoicesList: {
    gap: 6,
  },
  exampleChoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  exampleChoiceRowPaired: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: isDark ? 'rgba(240, 131, 106, 0.35)' : '#F0CFC5',
  },
  exampleDirBadge: {
    width: 46,
    paddingVertical: 5,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  exampleDirBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  exampleChoiceText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text,
  },
  exampleExplainBox: {
    gap: 4,
    paddingHorizontal: 2,
  },
  exampleExplainText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: colors.text,
  },
  exampleSideNote: {
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textMuted,
  },
  exampleCloseBtn: {
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  exampleCloseBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
  },
  sameTimingHint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
    paddingHorizontal: 4,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 15,
    paddingVertical: 15,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlayBg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    flex: 1,
  },
  modalBody: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 20,
  },
  confirmPreview: {
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
  },
  confirmPreviewTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  checkboxLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  modalSubmitBtn: {
    flex: 1.3,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
