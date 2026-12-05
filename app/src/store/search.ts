import { signal } from '@preact/signals';

/** Last searches, newest first (at most ten). */
const KEY = 'asp4.search.history';
const MAX = 10;

function load(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

function persist(items: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable */
  }
}

export const searchHistory = signal<string[]>(load());

export function rememberSearch(query: string): void {
  const value = query.trim();
  if (!value) return;
  const rest = searchHistory.value.filter((item) => item.toLowerCase() !== value.toLowerCase());
  searchHistory.value = [value, ...rest].slice(0, MAX);
  persist(searchHistory.value);
}

export function forgetSearch(query: string): void {
  searchHistory.value = searchHistory.value.filter((item) => item !== query);
  persist(searchHistory.value);
}

export function clearSearchHistory(): void {
  searchHistory.value = [];
  persist([]);
}

/** A query typed on the phone page; the Search screen consumes and clears it. */
export const phoneSearchRequest = signal<{ query: string; at: number } | null>(null);
