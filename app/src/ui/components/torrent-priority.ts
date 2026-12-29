import { t } from '../../core/i18n';
import {
  DEFAULT_TORRENT_ENGINE_PRIORITY,
  settings,
  updateSettings,
  type TorrentEngineId,
} from '../../core/settings';
import type { ModuleRecord } from '../../modules/types';
import { openDialog, toast } from '../../store/ui';

export const TORRENT_ENGINE_IDS: readonly TorrentEngineId[] = DEFAULT_TORRENT_ENGINE_PRIORITY;

export function torrentEngineLabel(id: TorrentEngineId): string {
  switch (id) {
    case 'sp.seedpipe':
      return t('settings.torrentEngineSeedpipe');
    case 'sp.torrent.local':
      return t('settings.torrentEngineLocal');
    case 'sp.torrserve':
      return t('settings.torrentEngineTorrserve');
  }
}

/** Returns installed torrent engines ordered by the current priority setting (falls back to all 3 if none installed). */
export function installedTorrentEngines(records: readonly ModuleRecord[]): TorrentEngineId[] {
  const present = new Set(records.map((r) => r.id));
  const current = settings.value?.torrentEnginePriority?.length
    ? settings.value.torrentEnginePriority
    : DEFAULT_TORRENT_ENGINE_PRIORITY;
  const ordered = current.filter((id) => present.has(id));
  return ordered.length > 0 ? ordered : [...current];
}

export function formatTorrentPriority(
  order: readonly TorrentEngineId[],
  records: readonly ModuleRecord[],
): string {
  const present = new Set(records.map((r) => r.id));
  const filtered = order.filter((id) => present.has(id));
  const list = filtered.length > 0 ? filtered : order;
  return list.map(torrentEngineLabel).join(' → ');
}

export function torrentPriorityPermutations(ids: readonly TorrentEngineId[]): TorrentEngineId[][] {
  if (ids.length <= 1) return [[...ids]];
  const out: TorrentEngineId[][] = [];
  for (let i = 0; i < ids.length; i++) {
    const head = ids[i];
    const rest = [...ids.slice(0, i), ...ids.slice(i + 1)];
    for (const tail of torrentPriorityPermutations(rest)) {
      out.push([head, ...tail]);
    }
  }
  return out;
}

function mergePriorityWithDefaults(orderedIds: readonly string[]): TorrentEngineId[] {
  const next: TorrentEngineId[] = orderedIds.filter((id): id is TorrentEngineId =>
    DEFAULT_TORRENT_ENGINE_PRIORITY.includes(id as TorrentEngineId),
  );
  for (const id of DEFAULT_TORRENT_ENGINE_PRIORITY) {
    if (!next.includes(id)) next.push(id);
  }
  return next;
}

export function openTorrentPriorityDialog(records: readonly ModuleRecord[]): void {
  const active = installedTorrentEngines(records);
  const present = new Set(records.map((r) => r.id));
  openDialog({
    kind: 'reorder',
    title: t('settings.torrentPriority'),
    items: active.map((id) => ({ id, label: torrentEngineLabel(id) })),
    onChange: (orderedIds) => {
      updateSettings({ torrentEnginePriority: mergePriorityWithDefaults(orderedIds) });
      toast(t('toast.settingsSaved'), 'success', 1200);
    },
    onReset: () => {
      const defaults = DEFAULT_TORRENT_ENGINE_PRIORITY.filter((id) => present.has(id));
      const list = defaults.length > 0 ? defaults : DEFAULT_TORRENT_ENGINE_PRIORITY;
      return list.map((id) => ({ id, label: torrentEngineLabel(id) }));
    },
  });
}
