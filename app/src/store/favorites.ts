import { computed, signal } from '@preact/signals';

const FAV_KEY = 'asp4.favorites.v1';

function load(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

export const favorites = signal<string[]>(load());
export const favoriteSet = computed(() => new Set(favorites.value));

export function favoriteKey(sourceId: string, itemId: string): string {
  return `${sourceId}|${itemId}`;
}

export function isFavorite(sourceId: string, itemId: string): boolean {
  return favoriteSet.value.has(favoriteKey(sourceId, itemId));
}

export function pruneFavoritesForSource(sourceId: string): void {
  const prefix = `${sourceId}|`;
  const next = favorites.value.filter((key) => !key.startsWith(prefix));
  if (next.length === favorites.value.length) return;
  favorites.value = next;
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function toggleFavorite(sourceId: string, itemId: string): boolean {
  const key = favoriteKey(sourceId, itemId);
  const set = new Set(favorites.value);
  let added: boolean;
  if (set.has(key)) {
    set.delete(key);
    added = false;
  } else {
    set.add(key);
    added = true;
  }
  favorites.value = Array.from(set);
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(favorites.value));
  } catch {
    /* ignore quota errors */
  }
  return added;
}
