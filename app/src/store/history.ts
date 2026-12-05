import { computed, signal } from '@preact/signals';
import type { HistoryEntry, MediaItem } from '../data/models';

const HISTORY_KEY = 'asp4.history.v1';
const MAX_ENTRIES = 100;

function load(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is HistoryEntry =>
        !!entry && typeof entry === 'object' && typeof (entry as HistoryEntry).key === 'string',
    );
  } catch {
    return [];
  }
}

export const history = signal<HistoryEntry[]>(load());

export const continueList = computed(() =>
  history.value
    .filter((entry) => entry.kind !== 'page' && entry.position > 5)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12),
);

function persist(): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value.slice(0, MAX_ENTRIES)));
  } catch {
    /* ignore */
  }
}

export function historyKey(sourceId: string, itemId: string): string {
  return `${sourceId}|${itemId}`;
}

export function recordPlay(sourceId: string, item: MediaItem): HistoryEntry {
  const key = historyKey(sourceId, item.id);
  const existing = history.value.find((entry) => entry.key === key);
  const entry: HistoryEntry = {
    key,
    sourceId,
    itemId: item.id,
    name: item.name,
    url: item.url,
    logo: item.logo,
    group: item.group,
    kind: item.kind,
    position: existing?.position ?? 0,
    duration: item.duration ?? existing?.duration ?? 0,
    updatedAt: Date.now(),
  };
  history.value = [entry, ...history.value.filter((item2) => item2.key !== key)].slice(0, MAX_ENTRIES);
  persist();
  return entry;
}

export function updatePosition(key: string, position: number, duration: number): void {
  const found = history.value.find((entry) => entry.key === key);
  if (!found) return;
  const rounded = Math.max(0, position);
  if (Math.abs(found.position - rounded) < 2 && Math.abs(found.duration - duration) < 2) return;
  history.value = history.value.map((entry) =>
    entry.key === key ? { ...entry, position: rounded, duration, updatedAt: Date.now() } : entry,
  );
  persist();
}

export function clearHistory(): void {
  history.value = [];
  persist();
}

export function removeHistory(key: string): void {
  history.value = history.value.filter((entry) => entry.key !== key);
  persist();
}
