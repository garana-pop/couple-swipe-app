import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TreeSpeciesId } from '../constants/coupleTree';
import { PROMO_QUESTION_PRESETS } from '../lib/promoPresets';
import type { Question, SwipeDirection } from '../types';

/**
 * プロモ動画撮影用スタジオの有効化判定。
 * 開発ビルド（__DEV__）または環境変数 EXPO_PUBLIC_PROMO_MODE=1 指定時のみ有効。
 * 本番ストア配信ビルドには一切表示・有効化されない。
 */
export const IS_PROMO_STUDIO_ENABLED =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  process.env.EXPO_PUBLIC_PROMO_MODE === '1';

export type PromoBillingMode = 'real' | 'free' | 'premium_me' | 'premium_partner';
export type PromoBillingPlan = 'monthly' | 'yearly';
export type PromoPairConnectionOverride = 'real' | 'connected' | 'unpaired_waiting_qr';
export type PromoScenePreset =
  | 'quiz_ready'
  | 'waiting_lock'
  | 'result_mismatch'
  | 'result_match';

export interface PromoTreeTimelapseConfig {
  startDay: number;
  endDay: number;
  /** 1ティックあたりの増加日数 */
  stepDays: number;
  /** 1ティックあたりの間隔（ms） */
  intervalMs: number;
  /** 成長中に自動で木を揺らして葉/花びらを落とすか */
  autoTapLeaves: boolean;
  /** パネルを閉じてから再生開始するまでの待機秒数 */
  delaySec: number;
}

export interface PromoSimulatedNotification {
  visible: boolean;
  title: string;
  body: string;
  targetRoute: '/result' | '/quiz' | '/';
}

export interface PromoModeState {
  enabled: boolean;
  // 木（CoupleTree）
  treeDaysOverride: number | null;
  treeSpeciesOverride: TreeSpeciesId | 'auto';
  treeSecondSpeciesOverride: TreeSpeciesId | 'auto';
  timelapseConfig: PromoTreeTimelapseConfig;
  // カード・質問・回答
  questionsOverride: Question[] | null;
  myAnswersOverride: Record<string, SwipeDirection>;
  partnerAnswersOverride: Record<string, SwipeDirection>;
  forceMyCompleted: boolean | null;
  forcePartnerCompleted: boolean | null;
  // 課金・ペア・その他値
  billingMode: PromoBillingMode;
  billingPlan: PromoBillingPlan;
  myNameOverride: string;
  partnerNameOverride: string;
  pairConnectionOverride: PromoPairConnectionOverride;
  streakOverride: number | null;
  injectDemoData: boolean;
}

export interface PromoModeContextValue {
  isAvailable: boolean;
  state: PromoModeState;
  isStudioOpen: boolean;
  isTimelapseRunning: boolean;
  treeLeafTriggerCount: number;
  notificationBanner: PromoSimulatedNotification | null;
  openStudio: () => void;
  closeStudio: () => void;
  setEnabled: (enabled: boolean) => void;
  updateState: (patch: Partial<PromoModeState>) => void;
  updateTimelapseConfig: (patch: Partial<PromoTreeTimelapseConfig>) => void;
  startTreeTimelapse: (options?: { closeModalFirst?: boolean }) => void;
  stopTreeTimelapse: () => void;
  triggerTreeLeafDropNow: () => void;
  applyQuestionPreset: (presetId: string) => void;
  setQuestionAt: (index: number, question: Question) => void;
  setPartnerAnswerForQuestion: (questionId: string, direction: SwipeDirection) => void;
  recordPromoAnswer: (questionId: string, direction: SwipeDirection) => void;
  resetTodayAnswers: () => void;
  applyScenePreset: (scene: PromoScenePreset) => void;
  scheduleSimulatedNotification: (options?: {
    delayMs?: number;
    unlockPartner?: boolean;
    closeModalFirst?: boolean;
  }) => void;
  dismissNotificationBanner: () => void;
  resetAll: () => void;
}

const DEFAULT_PRESET = PROMO_QUESTION_PRESETS[0];

const DEFAULT_TIMELAPSE_CONFIG: PromoTreeTimelapseConfig = {
  startDay: 0,
  endDay: 135,
  stepDays: 3,
  intervalMs: 140,
  autoTapLeaves: true,
  delaySec: 2,
};

const DEFAULT_STATE: PromoModeState = {
  enabled: false,
  treeDaysOverride: 64,
  treeSpeciesOverride: 'broadleaf',
  treeSecondSpeciesOverride: 'sakura',
  timelapseConfig: DEFAULT_TIMELAPSE_CONFIG,
  questionsOverride: DEFAULT_PRESET.questions,
  myAnswersOverride: {},
  partnerAnswersOverride: { ...DEFAULT_PRESET.recommendedPartnerMismatchAnswers },
  forceMyCompleted: false,
  forcePartnerCompleted: false,
  billingMode: 'premium_me',
  billingPlan: 'yearly',
  myNameOverride: 'はるき',
  partnerNameOverride: 'みお',
  pairConnectionOverride: 'connected',
  streakOverride: 24,
  injectDemoData: true,
};

const NOOP = () => {};

const DISABLED_CONTEXT_VALUE: PromoModeContextValue = {
  isAvailable: false,
  state: DEFAULT_STATE,
  isStudioOpen: false,
  isTimelapseRunning: false,
  treeLeafTriggerCount: 0,
  notificationBanner: null,
  openStudio: NOOP,
  closeStudio: NOOP,
  setEnabled: NOOP,
  updateState: NOOP,
  updateTimelapseConfig: NOOP,
  startTreeTimelapse: NOOP,
  stopTreeTimelapse: NOOP,
  triggerTreeLeafDropNow: NOOP,
  applyQuestionPreset: NOOP,
  setQuestionAt: NOOP,
  setPartnerAnswerForQuestion: NOOP,
  recordPromoAnswer: NOOP,
  resetTodayAnswers: NOOP,
  applyScenePreset: NOOP,
  scheduleSimulatedNotification: NOOP,
  dismissNotificationBanner: NOOP,
  resetAll: NOOP,
};

const PromoModeContext = createContext<PromoModeContextValue>(DISABLED_CONTEXT_VALUE);

function ActivePromoModeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PromoModeState>(DEFAULT_STATE);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [isTimelapseRunning, setIsTimelapseRunning] = useState(false);
  const [treeLeafTriggerCount, setTreeLeafTriggerCount] = useState(0);
  const [notificationBanner, setNotificationBanner] =
    useState<PromoSimulatedNotification | null>(null);

  const timelapseDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timelapseIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const clearTimelapseTimers = useCallback(() => {
    if (timelapseDelayTimerRef.current) {
      clearTimeout(timelapseDelayTimerRef.current);
      timelapseDelayTimerRef.current = null;
    }
    if (timelapseIntervalRef.current) {
      clearInterval(timelapseIntervalRef.current);
      timelapseIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimelapseTimers();
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
        notifTimerRef.current = null;
      }
    };
  }, [clearTimelapseTimers]);

  const openStudio = useCallback(() => setIsStudioOpen(true), []);
  const closeStudio = useCallback(() => setIsStudioOpen(false), []);

  const setEnabled = useCallback(
    (enabled: boolean) => {
      if (!enabled) {
        clearTimelapseTimers();
        setIsTimelapseRunning(false);
        setNotificationBanner(null);
      }
      setState((prev) => ({ ...prev, enabled }));
    },
    [clearTimelapseTimers]
  );

  const updateState = useCallback((patch: Partial<PromoModeState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateTimelapseConfig = useCallback((patch: Partial<PromoTreeTimelapseConfig>) => {
    setState((prev) => ({
      ...prev,
      timelapseConfig: { ...prev.timelapseConfig, ...patch },
    }));
  }, []);

  const stopTreeTimelapse = useCallback(() => {
    clearTimelapseTimers();
    setIsTimelapseRunning(false);
  }, [clearTimelapseTimers]);

  const triggerTreeLeafDropNow = useCallback(() => {
    setTreeLeafTriggerCount((c) => c + 1);
  }, []);

  const startTreeTimelapse = useCallback(
    (options?: { closeModalFirst?: boolean }) => {
      clearTimelapseTimers();
      const cfg = stateRef.current.timelapseConfig;
      const startDay = Math.max(0, Math.min(500, Math.floor(cfg.startDay)));
      const endDay = Math.max(startDay, Math.min(500, Math.floor(cfg.endDay)));
      const stepDays = Math.max(1, Math.min(50, Math.floor(cfg.stepDays)));
      const intervalMs = Math.max(40, Math.min(2000, Math.floor(cfg.intervalMs)));
      const delayMs = Math.max(0, Math.floor(cfg.delaySec * 1000));

      setState((prev) => ({
        ...prev,
        enabled: true,
        treeDaysOverride: startDay,
      }));
      if (options?.closeModalFirst) {
        setIsStudioOpen(false);
      }
      setIsTimelapseRunning(true);

      let currentDay = startDay;
      let tickCount = 0;

      const beginLoop = () => {
        timelapseIntervalRef.current = setInterval(() => {
          currentDay = Math.min(endDay, currentDay + stepDays);
          tickCount += 1;
          setState((prev) => ({
            ...prev,
            treeDaysOverride: currentDay,
          }));
          if (cfg.autoTapLeaves && currentDay >= 20 && tickCount % 8 === 0) {
            setTreeLeafTriggerCount((c) => c + 1);
          }
          if (currentDay >= endDay) {
            clearTimelapseTimers();
            setIsTimelapseRunning(false);
            if (cfg.autoTapLeaves && endDay >= 10) {
              setTreeLeafTriggerCount((c) => c + 1);
            }
          }
        }, intervalMs);
      };

      if (delayMs > 0) {
        timelapseDelayTimerRef.current = setTimeout(beginLoop, delayMs);
      } else {
        beginLoop();
      }
    },
    [clearTimelapseTimers]
  );

  const applyQuestionPreset = useCallback((presetId: string) => {
    const preset =
      PROMO_QUESTION_PRESETS.find((p) => p.id === presetId) ?? PROMO_QUESTION_PRESETS[0];
    setState((prev) => ({
      ...prev,
      enabled: true,
      questionsOverride: preset.questions.map((q) => ({
        ...q,
        choices: { ...q.choices },
      })),
      myAnswersOverride: {},
      partnerAnswersOverride: { ...preset.recommendedPartnerMismatchAnswers },
      forceMyCompleted: false,
      forcePartnerCompleted: false,
    }));
  }, []);

  const setQuestionAt = useCallback((index: number, question: Question) => {
    setState((prev) => {
      const base =
        prev.questionsOverride && prev.questionsOverride.length > 0
          ? [...prev.questionsOverride]
          : [...DEFAULT_PRESET.questions];
      base[index] = {
        ...question,
        choices: { ...question.choices },
      };
      return {
        ...prev,
        enabled: true,
        questionsOverride: base,
      };
    });
  }, []);

  const setPartnerAnswerForQuestion = useCallback(
    (questionId: string, direction: SwipeDirection) => {
      setState((prev) => ({
        ...prev,
        enabled: true,
        partnerAnswersOverride: {
          ...prev.partnerAnswersOverride,
          [questionId]: direction,
        },
      }));
    },
    []
  );

  const recordPromoAnswer = useCallback((questionId: string, direction: SwipeDirection) => {
    setState((prev) => {
      const nextMy = {
        ...prev.myAnswersOverride,
        [questionId]: direction,
      };
      const qs = prev.questionsOverride ?? DEFAULT_PRESET.questions;
      const allDone = qs.length > 0 && qs.every((q) => Boolean(nextMy[q.id]));
      return {
        ...prev,
        myAnswersOverride: nextMy,
        forceMyCompleted: allDone,
      };
    });
  }, []);

  const resetTodayAnswers = useCallback(() => {
    setState((prev) => ({
      ...prev,
      enabled: true,
      myAnswersOverride: {},
      forceMyCompleted: false,
      forcePartnerCompleted: false,
    }));
  }, []);

  const applyScenePreset = useCallback((scene: PromoScenePreset) => {
    setState((prev) => {
      const qs =
        prev.questionsOverride && prev.questionsOverride.length > 0
          ? prev.questionsOverride
          : DEFAULT_PRESET.questions;
      const matchingPreset = PROMO_QUESTION_PRESETS.find((p) => p.questions[0]?.id === qs[0]?.id);

      const defaultMy: Record<string, SwipeDirection> = {};
      const defaultMismatchPartner: Record<string, SwipeDirection> = {};
      const defaultMatchPartner: Record<string, SwipeDirection> = {};
      const dirs: SwipeDirection[] = ['RIGHT', 'DOWN', 'UP', 'LEFT'];

      qs.forEach((q, idx) => {
        const myDir = matchingPreset?.recommendedMyAnswers[q.id] ?? dirs[idx % dirs.length];
        defaultMy[q.id] = myDir;
        defaultMatchPartner[q.id] =
          matchingPreset?.recommendedPartnerMatchAnswers[q.id] ?? myDir;
        defaultMismatchPartner[q.id] =
          matchingPreset?.recommendedPartnerMismatchAnswers[q.id] ??
          (idx === 1 ? myDir : dirs[(idx + 1) % dirs.length]);
      });

      if (scene === 'quiz_ready') {
        return {
          ...prev,
          enabled: true,
          pairConnectionOverride: 'connected',
          myAnswersOverride: {},
          partnerAnswersOverride: defaultMismatchPartner,
          forceMyCompleted: false,
          forcePartnerCompleted: false,
        };
      }
      if (scene === 'waiting_lock') {
        return {
          ...prev,
          enabled: true,
          pairConnectionOverride: 'connected',
          myAnswersOverride: defaultMy,
          partnerAnswersOverride: {},
          forceMyCompleted: true,
          forcePartnerCompleted: false,
        };
      }
      if (scene === 'result_mismatch') {
        return {
          ...prev,
          enabled: true,
          pairConnectionOverride: 'connected',
          myAnswersOverride: defaultMy,
          partnerAnswersOverride: defaultMismatchPartner,
          forceMyCompleted: true,
          forcePartnerCompleted: true,
        };
      }
      return {
        ...prev,
        enabled: true,
        pairConnectionOverride: 'connected',
        myAnswersOverride: defaultMy,
        partnerAnswersOverride: defaultMatchPartner,
        forceMyCompleted: true,
        forcePartnerCompleted: true,
      };
    });
  }, []);

  const scheduleSimulatedNotification = useCallback(
    (options?: { delayMs?: number; unlockPartner?: boolean; closeModalFirst?: boolean }) => {
      if (notifTimerRef.current) {
        clearTimeout(notifTimerRef.current);
        notifTimerRef.current = null;
      }
      const delayMs = options?.delayMs ?? 2000;
      const unlockPartner = options?.unlockPartner ?? true;

      if (options?.closeModalFirst) {
        setIsStudioOpen(false);
      }

      notifTimerRef.current = setTimeout(() => {
        const current = stateRef.current;
        const partnerLabel = current.partnerNameOverride.trim() || 'みお';

        if (unlockPartner) {
          const qs =
            current.questionsOverride && current.questionsOverride.length > 0
              ? current.questionsOverride
              : DEFAULT_PRESET.questions;
          const matchingPreset = PROMO_QUESTION_PRESETS.find(
            (p) => p.questions[0]?.id === qs[0]?.id
          );
          const dirs: SwipeDirection[] = ['RIGHT', 'DOWN', 'UP', 'LEFT'];
          const nextMy: Record<string, SwipeDirection> = { ...current.myAnswersOverride };
          const nextPartner: Record<string, SwipeDirection> = { ...current.partnerAnswersOverride };

          qs.forEach((q, idx) => {
            if (!nextMy[q.id]) {
              nextMy[q.id] = matchingPreset?.recommendedMyAnswers[q.id] ?? dirs[idx % dirs.length];
            }
            if (!nextPartner[q.id]) {
              nextPartner[q.id] =
                matchingPreset?.recommendedPartnerMismatchAnswers[q.id] ??
                (idx === 1 ? nextMy[q.id] : dirs[(idx + 1) % dirs.length]);
            }
          });

          setState((prev) => ({
            ...prev,
            enabled: true,
            myAnswersOverride: nextMy,
            partnerAnswersOverride: nextPartner,
            forceMyCompleted: true,
            forcePartnerCompleted: true,
          }));
        }

        setNotificationBanner({
          visible: true,
          title: 'Kotaeai',
          body: `${partnerLabel}さんが今日の3問に回答しました。タップして結果を見る`,
          targetRoute: '/result',
        });
      }, delayMs);
    },
    []
  );

  const dismissNotificationBanner = useCallback(() => {
    setNotificationBanner(null);
  }, []);

  const resetAll = useCallback(() => {
    clearTimelapseTimers();
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    setIsTimelapseRunning(false);
    setNotificationBanner(null);
    setState(DEFAULT_STATE);
  }, [clearTimelapseTimers]);

  const value = useMemo<PromoModeContextValue>(
    () => ({
      isAvailable: true,
      state,
      isStudioOpen,
      isTimelapseRunning,
      treeLeafTriggerCount,
      notificationBanner,
      openStudio,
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
      recordPromoAnswer,
      resetTodayAnswers,
      applyScenePreset,
      scheduleSimulatedNotification,
      dismissNotificationBanner,
      resetAll,
    }),
    [
      state,
      isStudioOpen,
      isTimelapseRunning,
      treeLeafTriggerCount,
      notificationBanner,
      openStudio,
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
      recordPromoAnswer,
      resetTodayAnswers,
      applyScenePreset,
      scheduleSimulatedNotification,
      dismissNotificationBanner,
      resetAll,
    ]
  );

  return <PromoModeContext.Provider value={value}>{children}</PromoModeContext.Provider>;
}

export const PromoModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!IS_PROMO_STUDIO_ENABLED) {
    return (
      <PromoModeContext.Provider value={DISABLED_CONTEXT_VALUE}>
        {children}
      </PromoModeContext.Provider>
    );
  }
  return <ActivePromoModeProvider>{children}</ActivePromoModeProvider>;
};

export function usePromoMode(): PromoModeContextValue {
  return useContext(PromoModeContext);
}
