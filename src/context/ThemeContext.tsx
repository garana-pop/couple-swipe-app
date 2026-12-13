import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import {
  DARK_SILHOUETTE_TREE_PALETTE,
  SILHOUETTE_TREE_PALETTE,
  SilhouetteTreePalette,
} from '../constants/coupleTree';
import {
  DARK_COLORS,
  DARK_SHADOWS,
  LIGHT_COLORS,
  LIGHT_SHADOWS,
  ResolvedColorScheme,
  ThemeColors,
  ThemePreference,
  ThemeShadows,
} from '../constants/theme';
import { getThemePreference, setThemePreferenceStorage } from '../lib/storage';

export interface ThemeContextValue {
  themePreference: ThemePreference;
  resolvedScheme: ResolvedColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  shadows: ThemeShadows;
  treePalette: SilhouetteTreePalette;
  setThemePreference: (next: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined
): ResolvedColorScheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('system');

  useEffect(() => {
    let active = true;
    void getThemePreference().then((saved) => {
      if (active) setThemePreferenceState(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const setThemePreference = useCallback(async (next: ThemePreference) => {
    setThemePreferenceState(next);
    await setThemePreferenceStorage(next);
  }, []);

  const resolvedScheme = resolveColorScheme(themePreference, systemScheme);
  const isDark = resolvedScheme === 'dark';

  const value = useMemo<ThemeContextValue>(
    () => ({
      themePreference,
      resolvedScheme,
      isDark,
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
      shadows: isDark ? DARK_SHADOWS : LIGHT_SHADOWS,
      treePalette: isDark ? DARK_SILHOUETTE_TREE_PALETTE : SILHOUETTE_TREE_PALETTE,
      setThemePreference,
    }),
    [themePreference, resolvedScheme, isDark, setThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Fallback for isolated unit tests / previews without provider
    return {
      themePreference: 'light',
      resolvedScheme: 'light',
      isDark: false,
      colors: LIGHT_COLORS,
      shadows: LIGHT_SHADOWS,
      treePalette: SILHOUETTE_TREE_PALETTE,
      setThemePreference: async () => {},
    };
  }
  return ctx;
}

export function useThemedStyles<T>(
  factory: (colors: ThemeColors, isDark: boolean) => T
): T {
  const { colors, isDark } = useTheme();
  return useMemo(() => factory(colors, isDark), [factory, colors, isDark]);
}
