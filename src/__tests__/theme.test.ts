import { resolveColorScheme } from '../context/ThemeContext';
import { DARK_COLORS, LIGHT_COLORS } from '../constants/theme';
import {
  DARK_SILHOUETTE_TREE_PALETTE,
  SILHOUETTE_TREE_PALETTE,
} from '../constants/coupleTree';

describe('ThemeContext color scheme resolution & palettes', () => {
  it('resolves explicit light and dark preferences regardless of OS scheme', () => {
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('light', 'light')).toBe('light');
    expect(resolveColorScheme('dark', 'light')).toBe('dark');
    expect(resolveColorScheme('dark', 'dark')).toBe('dark');
  });

  it('follows OS color scheme when preference is system (defaulting to light on null)', () => {
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
    expect(resolveColorScheme('system', null)).toBe('light');
    expect(resolveColorScheme('system', undefined)).toBe('light');
  });

  it('defines matching token keys across light and dark palettes and distinct tree palettes', () => {
    expect(Object.keys(DARK_COLORS).sort()).toEqual(Object.keys(LIGHT_COLORS).sort());
    expect(Object.keys(DARK_COLORS.directions).sort()).toEqual(
      Object.keys(LIGHT_COLORS.directions).sort()
    );
    expect(DARK_COLORS.background).not.toBe(LIGHT_COLORS.background);
    expect(DARK_SILHOUETTE_TREE_PALETTE.silhouetteColor).not.toBe(
      SILHOUETTE_TREE_PALETTE.silhouetteColor
    );
  });
});
