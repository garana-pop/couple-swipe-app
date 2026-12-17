import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  computeCoupleTreeProgress,
  TreeSpeciesId,
} from '../constants/coupleTree';
import { getBundledQuestions } from '../constants/questions';
import { ThemeColors } from '../constants/theme';
import {
  IS_PROMO_STUDIO_ENABLED,
  PromoBillingMode,
  PromoBillingPlan,
  PromoPairConnectionOverride,
  usePromoMode,
} from '../context/PromoModeContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { PROMO_QUESTION_PRESETS } from '../lib/promoPresets';
import type { Question, SwipeDirection } from '../types';

type StudioTab = 'tree' | 'cards' | 'scene' | 'params';

const SPECIES_OPTIONS: { id: TreeSpeciesId | 'auto'; label: string }[] = [
  { id: 'auto', label: '自動' },
  { id: 'broadleaf', label: '広葉樹' },
  { id: 'sakura', label: '桜' },
  { id: 'maple', label: '紅葉' },
  { id: 'winter', label: '冬木' },
];

const DAY_MILESTONES = [0, 7, 30, 50, 80, 100, 135, 210];

const TIMELAPSE_SPEEDS: { label: string; stepDays: number; intervalMs: number }[] = [
  { label: 'ゆっくり', stepDays: 1, intervalMs: 240 },
  { label: '標準', stepDays: 3, intervalMs: 140 },
  { label: '高速', stepDays: 5, intervalMs: 90 },
  { label: '超高速', stepDays: 8, intervalMs: 60 },
];

const TIMELAPSE_RANGES: { label: string; startDay: number; endDay: number }[] = [
  { label: '0→100日 (1本目完成)', startDay: 0, endDay: 100 },
  { label: '0→135日 (2本目出現)', startDay: 0, endDay: 135 },
  { label: '85→135日 (ズーム演出)', startDay: 85, endDay: 135 },
  { label: '0→220日 (3本目まで)', startDay: 0, endDay: 220 },
];

const DIRECTIONS: { key: SwipeDirection; label: string }[] = [
  { key: 'UP', label: '↑ 上' },
  { key: 'DOWN', label: '↓ 下' },
  { key: 'LEFT', label: '← 左' },
  { key: 'RIGHT', label: '→ 右' },
];

const BILLING_MODES: { id: PromoBillingMode; label: string }[] = [
  { id: 'real', label: '実データ' },
  { id: 'free', label: '無料' },
  { id: 'premium_me', label: '有料(自分)' },
  { id: 'premium_partner', label: '有料(相手共有)' },
];

const PAIR_MODES: { id: PromoPairConnectionOverride; label: string }[] = [
  { id: 'connected', label: 'ペア接続済み' },
  { id: 'unpaired_waiting_qr', label: 'QR招待待ち' },
  { id: 'real', label: '実データ' },
];

export const PromoStudioModal: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const {
    isAvailable,
    state,
    isStudioOpen,
    isTimelapseRunning,
    closeStudio,
    setEnabled,
    updateState,
    updateTimelapseConfig,
    startTreeTimelapse,
    stopTreeTimelapse,
    triggerTreeLeafDropNow,
    applyQuestionPreset,
    setQuestionAt,
    setPartnerAnswerForQuestion,
    resetTodayAnswers,
    applyScenePreset,
    scheduleSimulatedNotification,
    resetAll,
  } = usePromoMode();

  const [activeTab, setActiveTab] = useState<StudioTab>('tree');
  const [editingQuestionIdx, setEditingQuestionIdx] = useState<number>(0);
  const [questionSearch, setQuestionSearch] = useState('');

  const bundledQuestions = useMemo(() => getBundledQuestions('ja'), []);
  const filteredBundled = useMemo(() => {
    const q = questionSearch.trim().toLowerCase();
    if (!q) return bundledQuestions.slice(0, 12);
    return bundledQuestions
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [bundledQuestions, questionSearch]);

  if (!IS_PROMO_STUDIO_ENABLED || !isAvailable || !isStudioOpen) {
    return null;
  }

  const currentQuestions: Question[] =
    state.questionsOverride && state.questionsOverride.length > 0
      ? state.questionsOverride
      : PROMO_QUESTION_PRESETS[0].questions;
  const editingQuestion = currentQuestions[editingQuestionIdx] ?? currentQuestions[0];
  const effectiveTreeDays = state.treeDaysOverride ?? 0;
  const treeProgress = computeCoupleTreeProgress(effectiveTreeDays);

  const handleAdjustDays = (delta: number) => {
    const next = Math.max(0, Math.min(500, effectiveTreeDays + delta));
    updateState({ enabled: true, treeDaysOverride: next });
  };

  const handleEditQuestionField = (
    field: 'title' | 'category' | SwipeDirection,
    value: string
  ) => {
    if (!editingQuestion) return;
    if (field === 'title' || field === 'category') {
      setQuestionAt(editingQuestionIdx, {
        ...editingQuestion,
        [field]: value,
      });
    } else {
      setQuestionAt(editingQuestionIdx, {
        ...editingQuestion,
        choices: {
          ...editingQuestion.choices,
          [field]: value,
        },
      });
    }
  };

  const jumpTo = (
    pathname:
      | '/'
      | '/quiz'
      | '/waiting'
      | '/result'
      | '/history'
      | '/recap'
      | '/ai-report'
      | '/custom-questions'
      | '/settings'
  ) => {
    closeStudio();
    router.push(pathname);
  };

  return (
    <Modal
      visible={isStudioOpen}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={closeStudio}
    >
      <View
        style={[
          styles.root,
          {
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        {/* ヘッダー */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.badge}>
              <Ionicons name="videocam" size={14} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.headerTitle}>撮影スタジオ（Promo Mode）</Text>
              <Text style={styles.headerSub}>開発ビルド限定・Supabaseには書き込みません</Text>
            </View>
          </View>
          <TouchableOpacity onPress={closeStudio} style={styles.closeBtn} hitSlop={8}>
            <Ionicons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>

        {/* マスタースイッチ */}
        <View style={styles.masterBar}>
          <View style={styles.masterBarLeft}>
            <Text style={styles.masterTitle}>
              撮影モード：{state.enabled ? 'ON（上書き中）' : 'OFF（通常動作）'}
            </Text>
            <Text style={styles.masterSub}>
              ONにすると以下の設定がアプリ全体の表示に反映されます
            </Text>
          </View>
          <Switch
            value={state.enabled}
            onValueChange={setEnabled}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {/* タブ切替 */}
        <View style={styles.tabRow}>
          {(
            [
              { id: 'tree', label: '木・成長', icon: 'leaf-outline' },
              { id: 'cards', label: 'カード質問', icon: 'albums-outline' },
              { id: 'scene', label: 'ロック・演出', icon: 'sparkles-outline' },
              { id: 'params', label: '課金・値', icon: 'options-outline' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setActiveTab(tab.id)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={tab.icon}
                  size={15}
                  color={active ? '#FFFFFF' : colors.textMuted}
                />
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* ========== タブ1: 木・成長 ========== */}
          {activeTab === 'tree' && (
            <>
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>累計日数・成長ステージ</Text>
                <Text style={styles.metaText}>
                  現在：{effectiveTreeDays}日（{treeProgress.currentTreeNumber}本目 / ステージ{' '}
                  {treeProgress.stageIndex + 1}/14: {treeProgress.stage.id}）
                </Text>

                <View style={styles.stepperRow}>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => handleAdjustDays(-10)}
                  >
                    <Text style={styles.stepBtnText}>-10</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => handleAdjustDays(-1)}
                  >
                    <Text style={styles.stepBtnText}>-1</Text>
                  </TouchableOpacity>
                  <Text style={styles.dayBigValue}>{effectiveTreeDays}日</Text>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => handleAdjustDays(1)}
                  >
                    <Text style={styles.stepBtnText}>+1</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepBtn}
                    onPress={() => handleAdjustDays(10)}
                  >
                    <Text style={styles.stepBtnText}>+10</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.chipWrap}>
                  {DAY_MILESTONES.map((d) => {
                    const active = effectiveTreeDays === d;
                    return (
                      <TouchableOpacity
                        key={d}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => updateState({ enabled: true, treeDaysOverride: d })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {d}日
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>木の種類（1本目／全体）</Text>
                <View style={styles.chipWrap}>
                  {SPECIES_OPTIONS.map((sp) => {
                    const active = state.treeSpeciesOverride === sp.id;
                    return (
                      <TouchableOpacity
                        key={sp.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateState({ enabled: true, treeSpeciesOverride: sp.id })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {sp.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.sectionTitle, { marginTop: 14 }]}>
                  2本目の木の種類（101日以上で表示）
                </Text>
                <View style={styles.chipWrap}>
                  {SPECIES_OPTIONS.map((sp) => {
                    const active = state.treeSecondSpeciesOverride === sp.id;
                    return (
                      <TouchableOpacity
                        key={sp.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateState({ enabled: true, treeSecondSpeciesOverride: sp.id })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {sp.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>タイムラプス自動成長再生</Text>
                <Text style={styles.metaText}>
                  設定：{state.timelapseConfig.startDay}日 → {state.timelapseConfig.endDay}日（
                  {state.timelapseConfig.intervalMs}ms毎に+{state.timelapseConfig.stepDays}日 /{' '}
                  {state.timelapseConfig.delaySec}秒後開始）
                </Text>

                <Text style={styles.subLabel}>成長区間プリセット</Text>
                <View style={styles.chipWrap}>
                  {TIMELAPSE_RANGES.map((r) => {
                    const active =
                      state.timelapseConfig.startDay === r.startDay &&
                      state.timelapseConfig.endDay === r.endDay;
                    return (
                      <TouchableOpacity
                        key={r.label}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateTimelapseConfig({
                            startDay: r.startDay,
                            endDay: r.endDay,
                          })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {r.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.subLabel}>成長速度</Text>
                <View style={styles.chipWrap}>
                  {TIMELAPSE_SPEEDS.map((sp) => {
                    const active =
                      state.timelapseConfig.stepDays === sp.stepDays &&
                      state.timelapseConfig.intervalMs === sp.intervalMs;
                    return (
                      <TouchableOpacity
                        key={sp.label}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateTimelapseConfig({
                            stepDays: sp.stepDays,
                            intervalMs: sp.intervalMs,
                          })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {sp.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.subLabel}>開始ディレイ（パネルを閉じて録画準備する猶予）</Text>
                <View style={styles.chipWrap}>
                  {[0, 2, 3, 5].map((sec) => {
                    const active = state.timelapseConfig.delaySec === sec;
                    return (
                      <TouchableOpacity
                        key={sec}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => updateTimelapseConfig({ delaySec: sec })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {sec === 0 ? '即時' : `${sec}秒後`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>成長中に自動で葉・花びらを舞わせる</Text>
                  <Switch
                    value={state.timelapseConfig.autoTapLeaves}
                    onValueChange={(v) => updateTimelapseConfig({ autoTapLeaves: v })}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1 }]}
                    onPress={() => {
                      router.replace('/');
                      startTreeTimelapse({ closeModalFirst: true });
                    }}
                  >
                    <Ionicons name="play" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      閉じてホームで自動成長を再生
                    </Text>
                  </TouchableOpacity>
                  {isTimelapseRunning && (
                    <TouchableOpacity style={styles.dangerBtn} onPress={stopTreeTimelapse}>
                      <Text style={styles.dangerBtnText}>停止</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => {
                    closeStudio();
                    setTimeout(() => triggerTreeLeafDropNow(), 350);
                  }}
                >
                  <Ionicons name="sparkles-outline" size={15} color={colors.primaryDark} />
                  <Text style={styles.secondaryBtnText}>閉じて木を揺らす・葉を落とす</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {/* ========== タブ2: カード質問 ========== */}
          {activeTab === 'cards' && (
            <>
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>動画フック用プリセット（3問セット）</Text>
                {PROMO_QUESTION_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset.id}
                    style={styles.presetCard}
                    onPress={() => applyQuestionPreset(preset.id)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetTitle}>{preset.label}</Text>
                      <Text style={styles.presetDesc}>{preset.description}</Text>
                      <Text style={styles.presetSample} numberOfLines={1}>
                        1問目：{preset.questions[0]?.title}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
                  </TouchableOpacity>
                ))}

                <TouchableOpacity
                  style={[styles.secondaryBtn, { marginTop: 8 }]}
                  onPress={() => {
                    resetTodayAnswers();
                    jumpTo('/quiz');
                  }}
                >
                  <Ionicons name="refresh-outline" size={15} color={colors.primaryDark} />
                  <Text style={styles.secondaryBtnText}>
                    回答をリセットしてクイズ画面へ（何度でも撮り直し）
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>各カードの自由編集</Text>
                <View style={styles.chipWrap}>
                  {[0, 1, 2].map((idx) => {
                    const active = editingQuestionIdx === idx;
                    return (
                      <TouchableOpacity
                        key={idx}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setEditingQuestionIdx(idx)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {idx + 1}問目を編集
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {editingQuestion && (
                  <View style={styles.formBlock}>
                    <Text style={styles.subLabel}>カテゴリー</Text>
                    <TextInput
                      style={styles.input}
                      value={editingQuestion.category}
                      onChangeText={(v) => handleEditQuestionField('category', v)}
                      placeholder="休日"
                      placeholderTextColor={colors.textLight}
                    />
                    <Text style={styles.subLabel}>質問文</Text>
                    <TextInput
                      style={styles.input}
                      value={editingQuestion.title}
                      onChangeText={(v) => handleEditQuestionField('title', v)}
                      placeholder="質問文を入力"
                      placeholderTextColor={colors.textLight}
                    />
                    {DIRECTIONS.map((dir) => (
                      <View key={dir.key}>
                        <Text style={styles.subLabel}>選択肢（{dir.label}）</Text>
                        <TextInput
                          style={styles.input}
                          value={editingQuestion.choices[dir.key]}
                          onChangeText={(v) => handleEditQuestionField(dir.key, v)}
                          placeholderTextColor={colors.textLight}
                        />
                      </View>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>
                  同梱質問から {editingQuestionIdx + 1}問目 へ差し替え
                </Text>
                <TextInput
                  style={styles.input}
                  value={questionSearch}
                  onChangeText={setQuestionSearch}
                  placeholder="キーワード検索（例：休日、旅行、連絡、q2）"
                  placeholderTextColor={colors.textLight}
                />
                {filteredBundled.map((q) => (
                  <TouchableOpacity
                    key={q.id}
                    style={styles.bundledRow}
                    onPress={() => setQuestionAt(editingQuestionIdx, q)}
                  >
                    <Text style={styles.bundledCat}>
                      [{q.id}] {q.category}
                    </Text>
                    <Text style={styles.bundledTitle}>{q.title}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}

          {/* ========== タブ3: ロック・演出 ========== */}
          {activeTab === 'scene' && (
            <>
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>ワンタップ撮影シナリオ切替</Text>
                <Text style={styles.metaText}>
                  タップすると該当の状態にセットして自動で対象画面へ移動します
                </Text>

                <TouchableOpacity
                  style={styles.sceneBtn}
                  onPress={() => {
                    applyScenePreset('quiz_ready');
                    jumpTo('/quiz');
                  }}
                >
                  <Ionicons name="hand-left-outline" size={18} color={colors.primaryDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sceneTitle}>① スワイプ前（未回答）→ クイズ画面</Text>
                    <Text style={styles.sceneDesc}>3問をテンポよくスワイプするカット用</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sceneBtn}
                  onPress={() => {
                    applyScenePreset('waiting_lock');
                    jumpTo('/waiting');
                  }}
                >
                  <Ionicons name="lock-closed-outline" size={18} color={colors.primaryDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sceneTitle}>② 秘密ロック（相手待ち🔒）→ 待機画面</Text>
                    <Text style={styles.sceneDesc}>自分のみ回答済み・鍵ロック状態の撮影用</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sceneBtn}
                  onPress={() => {
                    applyScenePreset('result_mismatch');
                    jumpTo('/result');
                  }}
                >
                  <Ionicons name="chatbubbles-outline" size={18} color={colors.primaryDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sceneTitle}>
                      ③ 結果（あえて不一致・おすすめ）→ 結果画面
                    </Text>
                    <Text style={styles.sceneDesc}>
                      「違う答えこそ、会話のタネに」のカット用
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sceneBtn}
                  onPress={() => {
                    applyScenePreset('result_match');
                    jumpTo('/result');
                  }}
                >
                  <Ionicons name="heart-outline" size={18} color={colors.primaryDark} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sceneTitle}>④ 結果（100%一致）→ 結果画面</Text>
                    <Text style={styles.sceneDesc}>パーフェクト一致サークル表示用</Text>
                  </View>
                </TouchableOpacity>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>擬似プッシュ通知 → 秘密ロック解除演出</Text>
                <Text style={styles.metaText}>
                  1台のエミュレータだけで「待機画面🔒 → 上から通知バナー出現 →
                  タップで結果画面が開く」一連の流れを録画できます。
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    applyScenePreset('waiting_lock');
                    router.replace('/waiting');
                    scheduleSimulatedNotification({
                      delayMs: 2500,
                      unlockPartner: true,
                      closeModalFirst: true,
                    });
                  }}
                >
                  <Ionicons name="notifications-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    待機画面へ → 2.5秒後に通知バナーを表示
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>パートナー回答の個別指定</Text>
                {currentQuestions.map((q, idx) => {
                  const currentDir = state.partnerAnswersOverride[q.id];
                  return (
                    <View key={q.id} style={styles.partnerRow}>
                      <Text style={styles.partnerQ} numberOfLines={1}>
                        Q{idx + 1}: {q.title}
                      </Text>
                      <View style={styles.chipWrap}>
                        {DIRECTIONS.map((dir) => {
                          const active = currentDir === dir.key;
                          return (
                            <TouchableOpacity
                              key={dir.key}
                              style={[styles.chip, active && styles.chipActive]}
                              onPress={() => setPartnerAnswerForQuestion(q.id, dir.key)}
                            >
                              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                                {dir.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>各画面へクイック移動</Text>
                <View style={styles.chipWrap}>
                  {(
                    [
                      { path: '/', label: 'ホーム' },
                      { path: '/quiz', label: 'クイズ' },
                      { path: '/waiting', label: '待機' },
                      { path: '/result', label: '結果' },
                      { path: '/history', label: '履歴/カレンダー' },
                      { path: '/recap', label: 'リキャップ' },
                      { path: '/ai-report', label: 'AI診断/プラン' },
                      { path: '/custom-questions', label: '二人の質問' },
                      { path: '/settings', label: '設定' },
                    ] as const
                  ).map((item) => (
                    <TouchableOpacity
                      key={item.path}
                      style={styles.chip}
                      onPress={() => jumpTo(item.path)}
                    >
                      <Text style={styles.chipText}>{item.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </>
          )}

          {/* ========== タブ4: 課金・値 ========== */}
          {activeTab === 'params' && (
            <>
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>課金状態（プレミアム）の切替</Text>
                <Text style={styles.metaText}>
                  実際のGoogle Play課金は発生せず、無料／自分加入／パートナー加入共有の表示を自由に切り替えられます。
                </Text>
                <View style={styles.chipWrap}>
                  {BILLING_MODES.map((m) => {
                    const active = state.billingMode === m.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => updateState({ enabled: true, billingMode: m.id })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {m.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {state.billingMode !== 'free' && state.billingMode !== 'real' && (
                  <>
                    <Text style={styles.subLabel}>契約プラン表示</Text>
                    <View style={styles.chipWrap}>
                      {(
                        [
                          { id: 'monthly', label: '月額プラン' },
                          { id: 'yearly', label: '年額プラン' },
                        ] as { id: PromoBillingPlan; label: string }[]
                      ).map((p) => {
                        const active = state.billingPlan === p.id;
                        return (
                          <TouchableOpacity
                            key={p.id}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => updateState({ enabled: true, billingPlan: p.id })}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {p.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}
              </View>

              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>ペア状態・表示名・連続日数</Text>
                <Text style={styles.subLabel}>ペア接続状態</Text>
                <View style={styles.chipWrap}>
                  {PAIR_MODES.map((pm) => {
                    const active = state.pairConnectionOverride === pm.id;
                    return (
                      <TouchableOpacity
                        key={pm.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() =>
                          updateState({ enabled: true, pairConnectionOverride: pm.id })
                        }
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {pm.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.subLabel}>自分の名前</Text>
                <TextInput
                  style={styles.input}
                  value={state.myNameOverride}
                  onChangeText={(v) => updateState({ enabled: true, myNameOverride: v })}
                  placeholder="はるき"
                  placeholderTextColor={colors.textLight}
                />

                <Text style={styles.subLabel}>パートナーの名前</Text>
                <TextInput
                  style={styles.input}
                  value={state.partnerNameOverride}
                  onChangeText={(v) => updateState({ enabled: true, partnerNameOverride: v })}
                  placeholder="みお"
                  placeholderTextColor={colors.textLight}
                />

                <View style={[styles.chipWrap, { marginTop: 8 }]}>
                  {[
                    { my: 'はるき', partner: 'みお' },
                    { my: 'ゆうた', partner: 'あかり' },
                    { my: 'Ren', partner: 'Hana' },
                  ].map((pair) => (
                    <TouchableOpacity
                      key={pair.my}
                      style={styles.chip}
                      onPress={() =>
                        updateState({
                          enabled: true,
                          myNameOverride: pair.my,
                          partnerNameOverride: pair.partner,
                        })
                      }
                    >
                      <Text style={styles.chipText}>
                        {pair.my} & {pair.partner}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.subLabel}>連続回答日数（ストリーク）</Text>
                <View style={styles.chipWrap}>
                  {[0, 3, 7, 14, 24, 50, 100].map((st) => {
                    const active = state.streakOverride === st;
                    return (
                      <TouchableOpacity
                        key={st}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => updateState({ enabled: true, streakOverride: st })}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {st}日連続
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.sectionTitle}>撮影用デモデータ注入</Text>
                    <Text style={styles.metaText}>
                      回答カレンダー・履歴・月間/年間リキャップ・AI相性診断・二人の質問に自然なデモデータを表示します
                    </Text>
                  </View>
                  <Switch
                    value={state.injectDemoData}
                    onValueChange={(v) => updateState({ enabled: true, injectDemoData: v })}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                <TouchableOpacity
                  style={[styles.dangerBtn, { marginTop: 14, alignItems: 'center' }]}
                  onPress={resetAll}
                >
                  <Text style={styles.dangerBtnText}>撮影スタジオ設定をすべて初期化（OFF）</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    badge: {
      width: 30,
      height: 30,
      borderRadius: 10,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.text,
    },
    headerSub: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1,
    },
    closeBtn: {
      padding: 6,
    },
    masterBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    masterBarLeft: {
      flex: 1,
      paddingRight: 10,
    },
    masterTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.text,
    },
    masterSub: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1,
    },
    tabRow: {
      flexDirection: 'row',
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 6,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    tabBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tabBtnActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    tabLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textMuted,
    },
    tabLabelActive: {
      color: '#FFFFFF',
    },
    body: {
      flex: 1,
    },
    bodyContent: {
      padding: 14,
      gap: 12,
      paddingBottom: 32,
    },
    sectionCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.text,
      marginBottom: 6,
    },
    subLabel: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textMuted,
      marginTop: 10,
      marginBottom: 6,
    },
    metaText: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
      marginBottom: 8,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginVertical: 8,
      gap: 6,
    },
    stepBtn: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    stepBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.text,
    },
    dayBigValue: {
      fontSize: 22,
      fontWeight: '900',
      color: colors.primaryDark,
      minWidth: 74,
      textAlign: 'center',
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.text,
    },
    chipTextActive: {
      color: '#FFFFFF',
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    switchLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.text,
      flex: 1,
      paddingRight: 10,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 12,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 12,
    },
    primaryBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: '#FFFFFF',
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      marginTop: 8,
    },
    secondaryBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    dangerBtn: {
      backgroundColor: colors.dangerBg,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 12,
      justifyContent: 'center',
    },
    dangerBtnText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.dangerText,
    },
    presetCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 11,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 8,
    },
    presetTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.text,
    },
    presetDesc: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 2,
    },
    presetSample: {
      fontSize: 11,
      color: colors.primaryDark,
      marginTop: 3,
      fontWeight: '600',
    },
    formBlock: {
      marginTop: 6,
    },
    input: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 11,
      paddingVertical: 8,
      fontSize: 13,
      color: colors.text,
    },
    bundledRow: {
      paddingVertical: 9,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    bundledCat: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.primaryDark,
    },
    bundledTitle: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.text,
      marginTop: 2,
    },
    sceneBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      padding: 12,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 8,
    },
    sceneTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.text,
    },
    sceneDesc: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginTop: 2,
    },
    partnerRow: {
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    partnerQ: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 6,
    },
  });
