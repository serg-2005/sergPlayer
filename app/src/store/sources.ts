import { signal } from '@preact/signals';
import type { SourceConfig, SourceType } from '../data/models';
import { logger } from '../core/logger';
import { uid } from '../core/utils';
import { deletePlaylistCache } from '../data/cache';
import { emitModuleEvent } from '../modules/events';
import { pruneFavoritesForSource } from './favorites';
import { settings, updateSettings } from '../core/settings';

const SOURCES_KEY = 'asp4.sources.v1';

function load(): SourceConfig[] {
  try {
    const raw = localStorage.getItem(SOURCES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    // A half-written record used to crash SourceCard on source.name.trim();
    // drop malformed and duplicate entries instead of trusting storage.
    return parsed
      .filter((item): item is SourceConfig => {
        const candidate = item as SourceConfig | null;
        if (!candidate || typeof candidate !== 'object') return false;
        if (typeof candidate.id !== 'string' || !candidate.id) return false;
        if (typeof candidate.name !== 'string' || !candidate.name.trim()) return false;
        if (typeof candidate.url !== 'string' || !candidate.url.trim()) return false;
        if (seen.has(candidate.id)) return false;
        seen.add(candidate.id);
        return true;
      })
      .map((item) => ({ ...item, type: (item.type || 'auto') as SourceType }));
  } catch {
    return [];
  }
}

export const sources = signal<SourceConfig[]>(load());

function persist(): void {
  try {
    localStorage.setItem(SOURCES_KEY, JSON.stringify(sources.value));
  } catch (error) {
    logger.warn('sources', 'Не удалось сохранить список источников', error);
  }
}

export function getSource(id: string | undefined): SourceConfig | undefined {
  if (!id) return undefined;
  return sources.value.find((source) => source.id === id);
}

export function addSource(config: Omit<SourceConfig, 'id' | 'createdAt'> & { id?: string }): SourceConfig {
  const source: SourceConfig = {
    ...config,
    id: config.id || uid('src'),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  sources.value = [...sources.value, source];
  persist();
  logger.info('sources', `Добавлен источник ${source.name}`, { type: source.type, url: source.url });
  emitModuleEvent('source:added', { id: source.id, name: source.name, type: source.type });
  return source;
}

export function updateSource(id: string, patch: Partial<SourceConfig>): void {
  sources.value = sources.value.map((source) =>
    source.id === id ? { ...source, ...patch, id, updatedAt: Date.now() } : source,
  );
  persist();
  void deletePlaylistCache(id);
  logger.info('sources', `Источник обновлён: ${id}`);
  // Upsert semantics: an update re-announces the source so modules refresh
  // their context (the event contract has no separate source:updated).
  const updated = sources.value.find((source) => source.id === id);
  if (updated) emitModuleEvent('source:added', { id: updated.id, name: updated.name, type: updated.type });
}

export function removeSource(id: string): void {
  sources.value = sources.value.filter((source) => source.id !== id);
  persist();
  void deletePlaylistCache(id);
  pruneFavoritesForSource(id);
  if (settings.value.defaultSourceId === id) updateSettings({ defaultSourceId: '' });
  logger.info('sources', `Источник удалён: ${id}`);
  emitModuleEvent('source:removed', { id });
}

export function reloadSources(): void {
  sources.value = load();
}

const DEMO_SOURCE_ID = 'demo-m3u';
const DEMO_PORTAL_ID = 'demo-fxml';

export function demoSourceConfigs(): SourceConfig[] {
  return [
    {
      id: DEMO_SOURCE_ID,
      name: 'Демо: тестовое ТВ',
      type: 'm3u',
      url: 'demo/demo.m3u',
      epgUrl: 'demo/demo.xmltv',
      createdAt: Date.now(),
      demo: true,
    },
    {
      id: DEMO_PORTAL_ID,
      name: 'Демо: каталог FXML',
      type: 'fxml',
      url: 'demo/demo.fxml',
      createdAt: Date.now(),
      demo: true,
    },
  ];
}

const DEFAULTS_KEY = 'asp4.defaults.v1';
/** Developer-only test playlist. The URL comes from the build environment, so
 *  the store package never carries it (see .env.production / .env.store). */
const TEST_SOURCE_URL = String(import.meta.env.VITE_TEST_SOURCE || '').trim();

export function addTestSource(): SourceConfig | null {
  if (!TEST_SOURCE_URL) return null;
  const existing = sources.value.find((source) => source.url === TEST_SOURCE_URL);
  if (existing) return existing;
  return addSource({ name: 'Домашний плейлист', type: 'auto', url: TEST_SOURCE_URL });
}

/** First-run test playlist requested by the owner (not added in automation). */
export function ensureDefaultSources(): void {
  try {
    if (localStorage.getItem(DEFAULTS_KEY)) return;
    localStorage.setItem(DEFAULTS_KEY, '1');
    if (navigator.webdriver || localStorage.getItem('asp4.noSeed') === '1') return;
    if (sources.value.length) return;
    if (!addTestSource()) return;
    logger.info('sources', 'Добавлен тестовый плейлист по умолчанию', { url: TEST_SOURCE_URL });
  } catch {
    /* storage unavailable */
  }
}

export function addDemoSources(): number {
  const existing = new Set(sources.value.map((source) => source.id));
  const additions = demoSourceConfigs().filter((source) => !existing.has(source.id));
  sources.value = [...sources.value, ...additions];
  persist();
  logger.info('sources', `Добавлены демо-источники: ${additions.length}`);
  for (const source of additions) {
    emitModuleEvent('source:added', { id: source.id, name: source.name, type: source.type });
  }
  return additions.length;
}
