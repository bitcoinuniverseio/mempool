import { describe, expect, it } from 'vitest';
import { themeForPreference } from '@app/services/theme.service';

describe('themeForPreference', () => {
  it('follows the device until somebody chooses', () => {
    expect(themeForPreference(null, true)).toBe('dark');
    expect(themeForPreference(null, false)).toBe('default');
  });

  it('treats the value older versions saved on every visit as no choice', () => {
    expect(themeForPreference('default', true)).toBe('dark');
    expect(themeForPreference('default', false)).toBe('default');
  });

  it('keeps a choice whatever the device says', () => {
    expect(themeForPreference('light', true)).toBe('default');
    expect(themeForPreference('dark', false)).toBe('dark');
    expect(themeForPreference('contrast', false)).toBe('contrast');
  });

  it('ignores an unknown value', () => {
    expect(themeForPreference('neon', false)).toBe('default');
  });
});
