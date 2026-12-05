import { describe, expect, it } from 'vitest';
import { countryName, countryOf, flagOf } from '../../src/core/countries';

describe('country flags', () => {
  it('reads the ISO code from a flag in a section name', () => {
    expect(countryOf('StarNet (VPN 🇳🇱)')).toBe('NL');
    expect(countryOf('Наш Нет 🇺🇦')).toBe('UA');
    expect(countryOf('АСАРТА (🇷🇺VPN)')).toBe('RU');
  });

  it('returns null when there is no flag', () => {
    expect(countryOf('TEST (VPN)')).toBeNull();
    expect(countryOf(undefined)).toBeNull();
    expect(countryOf('')).toBeNull();
  });

  it('round-trips a code through the flag and back', () => {
    expect(countryOf(flagOf('UZ'))).toBe('UZ');
    expect(flagOf('nl')).toBe('');
    expect(countryName('UA', 'ru')).not.toBe('');
  });
});
