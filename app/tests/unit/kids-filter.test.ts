import { describe, expect, it } from 'vitest';
import {
  extractAgeRating,
  isAllowedForKidsCatalogItem,
  isAllowedForKidsItem,
  isAllowedForKidsMeta,
  isAllowedForKidsRow,
  isBlockedKidsSearchQuery,
} from '../../src/core/kids-filter';
import type { MediaItem } from '../../src/data/models';

const baseItem = (overrides: Partial<MediaItem>): MediaItem => ({
  id: 'id-1',
  name: 'Test',
  url: 'https://example.com/item',
  kind: 'movie',
  ...overrides,
});

describe('kids-filter (16+)', () => {
  it('extracts numeric, string, badge and MPAA/TV age ratings', () => {
    expect(extractAgeRating({ age: 0 })).toBe(0);
    expect(extractAgeRating({ age: 12 })).toBe(12);
    expect(extractAgeRating({ age: 16 })).toBe(16);
    expect(extractAgeRating({ age: 18 })).toBe(18);
    expect(extractAgeRating({ age: 'age16' })).toBe(16);
    expect(extractAgeRating({ age: '18+' })).toBe(18);
    expect(extractAgeRating({ title: 'Фильм [12+]' })).toBe(12);
    expect(extractAgeRating({ badge: '16+' })).toBe(16);
    expect(extractAgeRating({ title: 'Series PG-13' })).toBe(12);
    expect(extractAgeRating({ title: 'Drama TV-14' })).toBe(14);
    expect(extractAgeRating({ title: 'Adult Show TV-MA' })).toBe(18);
    expect(extractAgeRating({ title: 'Film NC-17' })).toBe(18);
    expect(extractAgeRating({ title: 'Просто мультик' })).toBeNull();
  });

  it('allows 0+/6+/12+/PG-13/TV-14 and blocks 16+/18+/21+/NC-17/TV-MA', () => {
    expect(isAllowedForKidsCatalogItem({ age: 0, title: 'Маша и Медведь' })).toBe(true);
    expect(isAllowedForKidsCatalogItem({ age: 6, title: 'Три кота' })).toBe(true);
    expect(isAllowedForKidsCatalogItem({ age: 12, title: 'Человек-паук' })).toBe(true);
    expect(isAllowedForKidsMeta({ title: 'Family Adventure PG-13' })).toBe(true);
    expect(isAllowedForKidsMeta({ title: 'Teen Mystery TV-14' })).toBe(true);

    expect(isAllowedForKidsCatalogItem({ age: 16, title: 'Обычный сериал' })).toBe(false);
    expect(isAllowedForKidsCatalogItem({ age: 18, title: 'Драма' })).toBe(false);
    expect(isAllowedForKidsCatalogItem({ age: 21, title: 'Шоу' })).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Movie [16+]' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Movie TV-MA' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Movie NC-17' }))).toBe(false);
  });

  it('blocks explicit adult keywords and 18+ stand-up shows', () => {
    expect(isAllowedForKidsItem(baseItem({ name: 'Эротика ночи' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Ночной выпуск', description: 'только для взрослых' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Камеди Клаб. Новый выпуск' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Женский стендап' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Stand Up Show' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Что было дальше?' }))).toBe(false);
  });

  it('blocks untagged horror, thriller, and crime unless family/children tagged (except anime)', () => {
    expect(isAllowedForKidsItem(baseItem({ name: 'Nightmare', genres: 'ужасы' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Dark Road', genres: 'триллер, драма' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Heist', genres: 'криминал' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Scary Story', genres: 'horror' }))).toBe(false);

    expect(isAllowedForKidsItem(baseItem({ name: 'Охотники за привидениями', genres: 'семейный, триллер' }))).toBe(true);
    expect(isAllowedForKidsItem(baseItem({ name: 'Детский детектив', genres: 'детский, криминал' }))).toBe(true);
    expect(
      isAllowedForKidsCatalogItem({ title: 'Dark Anime', genres: 'семейный, ужасы', kind: 'anime' }),
    ).toBe(false);
  });

  it('blocks mature preset rows and custom categories', () => {
    expect(isAllowedForKidsRow('preset:horror')).toBe(false);
    expect(isAllowedForKidsRow('preset:crime')).toBe(false);
    expect(isAllowedForKidsRow('preset:action')).toBe(false);
    expect(isAllowedForKidsRow('preset:cartoons')).toBe(true);
    expect(
      isAllowedForKidsRow('custom:1', { id: 'custom:1', label: 'Триллеры на вечер', query: 'thriller' }),
    ).toBe(false);
    expect(
      isAllowedForKidsRow('custom:2', { id: 'custom:2', label: 'Уральские сказки', query: 'сказки' }),
    ).toBe(true);
  });

  it('blocks adult search queries ("секс", "сексуальный", "интим", "sex", "striptease") without false positives', () => {
    expect(isBlockedKidsSearchQuery('секс')).toBe(true);
    expect(isBlockedKidsSearchQuery('сексуальный')).toBe(true);
    expect(isBlockedKidsSearchQuery('интим')).toBe(true);
    expect(isBlockedKidsSearchQuery('sex')).toBe(true);
    expect(isBlockedKidsSearchQuery('striptease')).toBe(true);
    expect(isBlockedKidsSearchQuery('семейный мультфильм')).toBe(false);
    expect(isBlockedKidsSearchQuery('Essex')).toBe(false);
    expect(isBlockedKidsSearchQuery('Sussex')).toBe(false);

    expect(isAllowedForKidsItem(baseItem({ name: 'Секс в большом городе' }))).toBe(false);
    expect(isAllowedForKidsItem(baseItem({ name: 'Путешествие в Essex' }))).toBe(true);
    expect(isAllowedForKidsItem(baseItem({ name: 'Sussex Mystery', genres: 'семейный' }))).toBe(true);
  });
});
