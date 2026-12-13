import { SwipeDirection } from '../types';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedColorScheme = 'light' | 'dark';

export interface DirectionColorPalette {
  color: string;
  activeText: string;
  bg: string;
  border: string;
  shadow: string;
}

export interface ThemeColors {
  primary: string;
  primaryLight: string;
  primaryDark: string;
  secondary: string;
  background: string;
  card: string;
  darkCard: string;
  darkCardBorder: string;
  darkCardBehind: string;
  darkCardBehindBorder: string;
  darkCardText: string;
  darkCardMuted: string;
  text: string;
  textMuted: string;
  textLight: string;
  border: string;
  surface: string;
  // Semantic tints for light/dark parity
  inputBg: string;
  subtleDivider: string;
  overlayBg: string;
  webOuterBg: string;
  iconNeutral: string;
  avatarPrimaryBg: string;
  streakPillBg: string;
  dangerBg: string;
  dangerBorder: string;
  dangerText: string;
  dangerButton: string;
  warningBg: string;
  warningBorder: string;
  warningText: string;
  warningSubtext: string;
  warningAccent: string;
  successBg: string;
  successBorder: string;
  successText: string;
  partnerTagBg: string;
  partnerTagText: string;
  reflectionBg: string;
  reflectionBorder: string;
  reflectionText: string;
  talkStarterBg: string;
  talkStarterBorder: string;
  historyBoxBg: string;
  historyBoxBorder: string;
  directions: Record<SwipeDirection, DirectionColorPalette>;
}

export const LIGHT_COLORS: ThemeColors = {
  primary: '#E06D53', // 温かみのあるテラコッタコーラル
  primaryLight: '#FDF1EC',
  primaryDark: '#C85338',
  secondary: '#F2A07E', // ほっこりアプリコット
  background: '#F5EFE7', // 輪郭が引き締まるリネン・ラテベージュ
  card: '#FFFFFF',
  darkCard: '#3A302C', // 質問カード主役用ダークエスプレッソ
  darkCardBorder: '#2C2320',
  darkCardBehind: '#6B5C55',
  darkCardBehindBorder: '#574A44',
  darkCardText: '#FFFFFF',
  darkCardMuted: '#E2D6CE',
  text: '#2D2522', // 温かみのあるダークブラウン
  textMuted: '#7D716A', // ウォームトープ
  textLight: '#B0A59E',
  border: '#E4D8CA',
  surface: '#ECE3D8',
  inputBg: '#FFFFFF',
  subtleDivider: '#F5ECE3',
  overlayBg: 'rgba(24, 18, 15, 0.45)',
  webOuterBg: '#E8E0D6',
  iconNeutral: '#5C504A',
  avatarPrimaryBg: '#F4DDD2',
  streakPillBg: '#FDF3EC',
  dangerBg: '#FDECEC',
  dangerBorder: '#F5C2C2',
  dangerText: '#B84A39',
  dangerButton: '#B84A39',
  warningBg: '#FFFBF3',
  warningBorder: '#EED9B7',
  warningText: '#8C5A1B',
  warningSubtext: '#7A5B32',
  warningAccent: '#C87D28',
  successBg: '#F0F6F2',
  successBorder: '#C8E2D1',
  successText: '#3B6347',
  partnerTagBg: '#F0F5F9',
  partnerTagText: '#4D779E',
  reflectionBg: '#F7F3F6',
  reflectionBorder: '#E5DCE2',
  reflectionText: '#5E4B5B',
  talkStarterBg: '#FFF9F4',
  talkStarterBorder: '#F3DFD0',
  historyBoxBg: '#FAF5EF',
  historyBoxBorder: '#ECE0D2',

  // 4方向のカラー（落ち着きと温もりのあるアース＆パステルトーン）
  directions: {
    UP: {
      color: '#4A7C59', // セージグリーン
      activeText: '#2F593C',
      bg: '#CFE5D6',
      border: '#C8E2D1',
      shadow: 'rgba(74, 124, 89, 0.25)',
    },
    DOWN: {
      color: '#D45D6E', // ダスティローズ
      activeText: '#A83B4B',
      bg: '#F6D0D7',
      border: '#F8CBD2',
      shadow: 'rgba(212, 93, 110, 0.25)',
    },
    LEFT: {
      color: '#4D779E', // スモーキーブルー
      activeText: '#33587A',
      bg: '#CCE0EF',
      border: '#CBE0ED',
      shadow: 'rgba(77, 119, 158, 0.25)',
    },
    RIGHT: {
      color: '#C97A2B', // ハニーアンバー
      activeText: '#9B5816',
      bg: '#F6D8B4',
      border: '#F7DEC1',
      shadow: 'rgba(201, 122, 43, 0.25)',
    },
  },
};

export const DARK_COLORS: ThemeColors = {
  primary: '#E67D63', // 夜間でも眩しすぎないウォームテラコッタ
  primaryLight: '#362420',
  primaryDark: '#F4A28C',
  secondary: '#F2A889',
  background: '#1A1614', // 就寝前にも優しいウォームチャコール
  card: '#241F1C',
  darkCard: '#2E2623', // 質問カード主役用エスプレッソ
  darkCardBorder: '#473B36',
  darkCardBehind: '#3C322E',
  darkCardBehindBorder: '#4E413B',
  darkCardText: '#F8F2EC',
  darkCardMuted: '#CABEB6',
  text: '#F3ECE4',
  textMuted: '#B5A79D',
  textLight: '#877A71',
  border: '#3E3530',
  surface: '#2E2724',
  inputBg: '#1E1A18',
  subtleDivider: '#332C28',
  overlayBg: 'rgba(0, 0, 0, 0.68)',
  webOuterBg: '#110E0D',
  iconNeutral: '#C7BAB0',
  avatarPrimaryBg: '#472E26',
  streakPillBg: '#33251F',
  dangerBg: '#36211F',
  dangerBorder: '#5C3430',
  dangerText: '#F08C7E',
  dangerButton: '#C45544',
  warningBg: '#2C2419',
  warningBorder: '#4F3E26',
  warningText: '#E8BC75',
  warningSubtext: '#CCB083',
  warningAccent: '#D99438',
  successBg: '#1E2E24',
  successBorder: '#324F3D',
  successText: '#8CC99E',
  partnerTagBg: '#1F2D3A',
  partnerTagText: '#8EBCE3',
  reflectionBg: '#2C242B',
  reflectionBorder: '#473A45',
  reflectionText: '#D6BED3',
  talkStarterBg: '#2D2420',
  talkStarterBorder: '#4B3A32',
  historyBoxBg: '#29221F',
  historyBoxBorder: '#413732',

  directions: {
    UP: {
      color: '#62A877',
      activeText: '#A9DFB8',
      bg: '#213328',
      border: '#33523E',
      shadow: 'rgba(98, 168, 119, 0.28)',
    },
    DOWN: {
      color: '#E37484',
      activeText: '#F8B5BF',
      bg: '#382226',
      border: '#57333A',
      shadow: 'rgba(227, 116, 132, 0.28)',
    },
    LEFT: {
      color: '#6999C4',
      activeText: '#B2D2EE',
      bg: '#1F2D3A',
      border: '#31495E',
      shadow: 'rgba(105, 153, 196, 0.28)',
    },
    RIGHT: {
      color: '#DF9547',
      activeText: '#F6CA95',
      bg: '#382B1E',
      border: '#57412B',
      shadow: 'rgba(223, 149, 71, 0.28)',
    },
  },
};

export const LIGHT_SHADOWS = {
  card: {
    shadowColor: '#8E6E5D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 4,
  },
  cardSmall: {
    shadowColor: '#8E6E5D',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  cardFloating: {
    shadowColor: '#6B4E3D',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  darkCardFloating: {
    shadowColor: '#2D2522',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 10,
  },
  depthSlot: {
    shadowColor: '#785A48',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.09,
    shadowRadius: 10,
    elevation: 3,
  },
  depthSlotActive: {
    shadowColor: '#523A2C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 7,
  },
};

export const DARK_SHADOWS: typeof LIGHT_SHADOWS = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 16,
    elevation: 4,
  },
  cardSmall: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.26,
    shadowRadius: 8,
    elevation: 2,
  },
  cardFloating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 8,
  },
  darkCardFloating: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 10,
  },
  depthSlot: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 3,
  },
  depthSlotActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.44,
    shadowRadius: 16,
    elevation: 7,
  },
};

export type ThemeShadows = typeof LIGHT_SHADOWS;

// Backward-compatible default exports (light palette)
export const COLORS = LIGHT_COLORS;
export const SHADOWS = LIGHT_SHADOWS;
