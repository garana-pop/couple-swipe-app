import { normalizeNativeIntentPath } from '../lib/nativeIntent';

describe('normalizeNativeIntentPath (Android App Links)', () => {
  it('maps Japanese App Link invite URL to root with code query param', () => {
    expect(
      normalizeNativeIntentPath('https://garana-pop.github.io/couple-swipe-app/?code=ab12cd')
    ).toBe('/?code=AB12CD');
  });

  it('maps English App Link invite URL with ?invite= param', () => {
    expect(
      normalizeNativeIntentPath('https://garana-pop.github.io/couple-swipe-app/en/?invite=XY7890')
    ).toBe('/?code=XY7890');
  });

  it('maps plain LP URL without invite code to root', () => {
    expect(normalizeNativeIntentPath('https://garana-pop.github.io/couple-swipe-app/')).toBe('/');
    expect(normalizeNativeIntentPath('/couple-swipe-app/en/')).toBe('/');
  });

  it('maps stripped subpath invite URL cleanly', () => {
    expect(normalizeNativeIntentPath('/couple-swipe-app/?code=QWER12')).toBe('/?code=QWER12');
  });

  it('leaves internal routes and custom scheme paths untouched', () => {
    expect(normalizeNativeIntentPath('/quiz')).toBe('/quiz');
    expect(normalizeNativeIntentPath('/result?date=2026-12-13')).toBe('/result?date=2026-12-13');
    expect(normalizeNativeIntentPath('/auth/callback#access_token=abc')).toBe(
      '/auth/callback#access_token=abc'
    );
  });

  it('does not rewrite unrelated external hosts', () => {
    expect(normalizeNativeIntentPath('https://example.com/couple-swipe-app/?code=ABC123')).toBe(
      'https://example.com/couple-swipe-app/?code=ABC123'
    );
  });
});
