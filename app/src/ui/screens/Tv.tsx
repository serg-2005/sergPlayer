import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  CircleHelp,
  Info,
  ListFilter,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Tv,
} from 'lucide-preact';
import type { MediaItem } from '../../data/models';
import { nowNext } from '../../data/parsers/xmltv';
import {
  channelEpgId,
  ensureEpg,
  ensurePlaylist,
  epgProgrammeIndex,
  epgRuntimes,
  runtimes,
} from '../../store/data';
import { favoriteSet, toggleFavorite } from '../../store/favorites';
import { getSource, sources } from '../../store/sources';
import { openDialog, toast } from '../../store/ui';
import { lang, t } from '../../core/i18n';
import { settings } from '../../core/settings';
import { focusElement, focusFirst, focusedElement } from '../../core/focus';
import { hasDialog } from '../../store/ui';
import { history } from '../../store/history';
import { formatClock, sortRu } from '../../core/utils';
import { EmptyState, ScreenHeader, Spinner } from '../components/common';
import { VirtualList } from '../components/VirtualList';
import { openSourceDialog } from '../components/Dialogs';
import { player } from '../../media/player-state';
import { playItems } from '../navigation';

interface GroupEntry {
  id: string;
  name: string;
  count: number;
}

export function TvScreen({ sourceId }: { sourceId?: string }): JSX.Element {
  const list = sources.value;
  const favSet = favoriteSet.value;
  const [activeId, setActiveId] = useState<string | undefined>(sourceId || list[0]?.id);
  const [groupKey, setGroupKey] = useState('all');
  const [groupIndex, setGroupIndex] = useState(0);
  const [channelIndex, setChannelIndex] = useState(0);
  const [nameFilter, setNameFilter] = useState('');
  const [clock, setClock] = useState(Date.now());
  const tz = settings.value.timezoneOffset;
  const channelListRef = useRef<HTMLDivElement | null>(null);
  const groupListRef = useRef<HTMLDivElement | null>(null);
  const hadPlaylist = useRef(false);

  useEffect(() => {
    if (sourceId) setActiveId(sourceId);
  }, [sourceId]);

  useEffect(() => {
    if (!list.length) {
      setActiveId(undefined);
      return;
    }
    if (!activeId || !list.some((source) => source.id === activeId)) setActiveId(list[0].id);
  }, [list, activeId]);

  const source = getSource(activeId);
  const runtime = activeId ? runtimes.value[activeId] : undefined;
  const playlist = runtime?.playlist;
  const epgRuntime = activeId ? epgRuntimes.value[activeId] : undefined;
  const epg = epgRuntime?.data;
  const epgIndex = useMemo(() => (epg ? epgProgrammeIndex(epg) : undefined), [epg]);
  const epgProgress = epgRuntime?.progress;
  const epgPercent =
    epgProgress && epgProgress.total > 0
      ? Math.min(100, Math.round((epgProgress.loaded / epgProgress.total) * 100))
      : -1;

  useEffect(() => {
    if (!source) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void ensurePlaylist(source).then((loaded) => {
      if (!loaded) return;
      // A 50 MB guide for a 3000-channel playlist freezes navigation. The
      // player still loads the guide for the channel being watched; the list
      // stays responsive without it.
      if (loaded.items.length > 1500) return;
      // Let the channel list render and the first remote presses go through
      // before a large guide download/parse starts competing with the UI.
      timer = setTimeout(() => void ensureEpg(source, loaded), 1500);
    });
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [source?.id, source?.updatedAt, source?.url, source?.type]);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (runtime?.state === 'error' && !playlist) {
      requestAnimationFrame(() => {
        if (!focusedElement()) focusFirst('content');
      });
    }
  }, [runtime?.state, playlist]);

  useEffect(() => {
    if (!playlist) {
      hadPlaylist.current = false;
      return;
    }
    if (hadPlaylist.current) return;
    hadPlaylist.current = true;
    requestAnimationFrame(() => {
      if (hasDialog() || player.value.open) return;
      if (groupListRef.current) focusElement(groupListRef.current);
    });
  }, [playlist]);

  const groups = useMemo<GroupEntry[]>(() => {
    if (!playlist) return [];
    const counts = new Map<string, number>();
    for (const item of playlist.items) {
      const group = item.group || t('portal.noGroup');
      counts.set(group, (counts.get(group) || 0) + 1);
    }
    const entries: GroupEntry[] = [
      { id: 'all', name: t('tv.allChannels'), count: playlist.items.length },
      ...Array.from(counts.entries())
        .sort((a, b) => sortRu(a[0], b[0]))
        .map(([name, count]) => ({ id: `g:${name}`, name, count })),
    ];
    if (favSet.size) {
      const favCount = playlist.items.filter((item) => favSet.has(`${source?.id}|${item.id}`)).length;
      if (favCount) entries.splice(1, 0, { id: 'fav', name: `★ ${t('common.favorites')}`, count: favCount });
    }
    return entries;
  }, [playlist, favSet.size, source?.id, lang.value]);

  useEffect(() => {
    setGroupIndex(0);
    setChannelIndex(0);
    setGroupKey('all');
    setNameFilter('');
  }, [activeId]);

  const filtered = useMemo<MediaItem[]>(() => {
    if (!playlist) return [];
    const needle = nameFilter.trim().toLowerCase();
    return playlist.items.filter((item) => {
      if (groupKey === 'fav') {
        if (!favSet.has(`${source?.id}|${item.id}`)) return false;
      } else if (groupKey.startsWith('g:')) {
        if ((item.group || t('portal.noGroup')) !== groupKey.slice(2)) return false;
      }
      if (needle && !item.name.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [playlist, groupKey, nameFilter, favSet, source?.id, lang.value]);

  const openFilter = (): void => {
    openDialog({
      kind: 'input',
      title: t('tv.searchPlaceholder'),
      value: nameFilter,
      language: 'ru',
      placeholder: t('tv.searchPlaceholder'),
      onApply: (value) => {
        setNameFilter(value);
        setChannelIndex(0);
      },
    });
  };

  const playIndex = (index: number): void => {
    const item = filtered[index];
    if (!item || !source) return;
    const saved = history.value.find((entry) => entry.sourceId === source.id && entry.itemId === item.id);
    // URL handlers of installed modules intercept custom schemes here.
    playItems(filtered, index, source.id, source.name, saved?.position ?? 0);
  };

  const channelInfo = (item: MediaItem): void => {
    const epgId = epg ? channelEpgId(epg, item) : null;
    const programmes = epgId ? epgIndex?.get(epgId) : undefined;
    const { now, next } = nowNext(programmes, clock);
    const lines = [
      item.name,
      `${t('common.channel')}: ${item.number ?? '—'}`,
      `${t('common.groups')}: ${item.group || t('portal.noGroup')}`,
      `${t('common.now')}: ${now ? `${formatClock(new Date(now.start), tz)} ${now.title}` : t('tv.epgNone')}`,
      `${t('common.next')}: ${next ? `${formatClock(new Date(next.start), tz)} ${next.title}` : '—'}`,
      now?.description || '',
      item.url,
    ];
    openDialog({ kind: 'info', title: t('tv.channelActions'), text: lines.filter(Boolean).join('\n') });
  };

  const channelActions = (item: MediaItem, index: number): void => {
    const key = `${source?.id}|${item.id}`;
    const fav = favSet.has(key);
    openDialog({
      kind: 'select',
      title: item.name,
      options: [
        { value: 'play', label: t('home.watch') },
        { value: 'fav', label: fav ? t('tv.favRemove') : t('tv.favAdd') },
        { value: 'info', label: t('player.info') },
        { value: 'refresh', label: t('tv.refresh') },
      ],
      onSelect: (value) => {
        if (value === 'play') playIndex(index);
        else if (value === 'fav') {
          if (!source) return;
          const added = toggleFavorite(source.id, item.id);
          toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1800);
        } else if (value === 'info') channelInfo(item);
        else if (value === 'refresh' && source) void ensurePlaylist(source, { force: true });
      },
    });
  };

  const handleCommand = (command: string, index: number): boolean => {
    const item = filtered[index];
    if (!item || !source) return false;
    if (command === 'red') {
      const added = toggleFavorite(source.id, item.id);
      toast(added ? t('toast.favAdded') : t('toast.favRemoved'), added ? 'success' : 'info', 1600);
      return true;
    }
    if (command === 'green') {
      void ensurePlaylist(source, { force: true });
      toast(t('toast.refreshed'), 'success');
      return true;
    }
    if (command === 'yellow') {
      openFilter();
      return true;
    }
    if (command === 'blue' || command === 'info') {
      channelInfo(item);
      return true;
    }
    if (command === 'menu') {
      channelActions(item, index);
      return true;
    }
    return false;
  };

  const selectGroup = (index: number): void => {
    const group = groups[index];
    if (!group) return;
    setGroupKey(group.id);
    setGroupIndex(index);
    setChannelIndex(0);
    requestAnimationFrame(() => {
      if (channelListRef.current) focusElement(channelListRef.current);
    });
  };

  const refresh = (): void => {
    if (source) void ensurePlaylist(source, { force: true });
  };

  return (
    <div class="screen" style={{ display: 'flex', flexDirection: 'column' }}>
      <ScreenHeader
        title={t('tv.title')}
        subtitle={source ? `${source.name} · ${playlist ? playlist.items.length : 0} ${t('common.channels')}` : t('tv.subtitle')}
        actions={
          <>
            {source ? (
              <button class="btn" data-focusable onClick={refresh} aria-label={t('tv.refresh')}>
                <RefreshCw size={19} /> {t('common.refresh')}
              </button>
            ) : null}
            <button class="btn" data-focusable onClick={openFilter}>
              <ListFilter size={19} /> {t('tv.filter')}
            </button>
            {source ? (
              <button class="btn icon-only" data-focusable onClick={() => openSourceDialog(source)} aria-label={t('common.edit')}>
                <Pencil size={19} />
              </button>
            ) : null}
          </>
        }
      />

      {list.length > 1 ? (
        <div class="tv-source" style={{ marginBottom: '0.9rem' }}>
          {list.map((entry) => (
            <button
              key={entry.id}
              class={`tab ${entry.id === activeId ? 'active' : ''}`}
              data-focusable
              onClick={() => setActiveId(entry.id)}
            >
              {entry.name}
            </button>
          ))}
        </div>
      ) : null}

      {!list.length ? (
        <EmptyState icon={Tv} title={t('sources.empty')} text={t('sources.emptyText')}>
          <button class="btn primary" data-focusable onClick={() => openSourceDialog()}>
            <Plus size={20} /> {t('sources.add')}
          </button>
        </EmptyState>
      ) : runtime?.state === 'error' && !playlist ? (
        <EmptyState icon={CircleHelp} title={t('tv.loadFailed')} text={runtime.error}>
          <button class="btn primary" data-focusable data-autofocus onClick={refresh}>
            {t('common.retry')}
          </button>
        </EmptyState>
      ) : !playlist ? (
        <div class="empty-state">
          <Spinner label={t('tv.loadingPlaylist')} />
        </div>
      ) : (
        <>
          {nameFilter ? (
            <div class="chip warn" style={{ alignSelf: 'flex-start', marginBottom: '0.7rem' }}>
              <Search size={15} /> {nameFilter}
            </div>
          ) : null}
          <div class="tv-layout">
            <div class="tv-pane">
              <div class="tv-pane-head">
                <span>{t('tv.groups')}</span>
                <span>{groups.length}</span>
              </div>
              <VirtualList
                items={groups}
                selected={groupIndex}
                onSelect={(index) => setGroupIndex(index)}
                onActivate={selectGroup}
                rowHeightRem={3.2}
                ariaLabel={t('tv.groups')}
                className="group-list"
                autofocus
                onReady={(element) => {
                  groupListRef.current = element;
                }}
                activateOnClick
                renderRow={(group, _index, selected) => (
                  <div
                    class="group-item"
                    style={{
                      width: '100%',
                      height: '100%',
                      background: selected ? 'rgba(91,140,255,.16)' : undefined,
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: group.id === groupKey ? '#fff' : undefined,
                      }}
                    >
                      {group.name}
                    </span>
                    <span class="group-count">{group.count}</span>
                  </div>
                )}
              />
            </div>

            <div class="tv-pane">
              <div class="tv-pane-head">
                <span>
                  {groups.find((group) => group.id === groupKey)?.name || t('tv.allChannels')}
                </span>
                <span style={{ display: 'flex', alignItems: 'center' }}>
                  {epgRuntime?.state === 'loading' ? (
                    <span class="chip">
                      <Spinner label="" />
                      <span style={{ marginLeft: '0.4rem' }}>{epgPercent >= 0 ? `EPG ${epgPercent}%` : 'EPG'}</span>
                    </span>
                  ) : epg ? (
                    <span class="chip ok">EPG</span>
                  ) : null}
                  <span style={{ marginLeft: '0.7rem' }}>{filtered.length}</span>
                </span>
              </div>
              <VirtualList
                items={filtered}
                selected={channelIndex}
                onSelect={(index) => setChannelIndex(index)}
                onActivate={playIndex}
                onCommand={(command, index) => handleCommand(command, index)}
                rowHeightRem={5.3}
                ariaLabel={t('tv.title')}
                className="channels-list"
                onReady={(element) => {
                  channelListRef.current = element;
                }}
                empty={<div class="tv-empty">{t('tv.emptyGroup')}</div>}
                renderRow={(item, _index, _selected) => {
                  const fav = source ? favSet.has(`${source.id}|${item.id}`) : false;
                  const epgId = epg ? channelEpgId(epg, item) : null;
                  const programmes = epgId ? epgIndex?.get(epgId) : undefined;
                  const { now } = nowNext(programmes, clock);
                  return (
                    <>
                      <div class="channel-logo">
                        {item.logo ? (
                          <img
                            src={item.logo}
                            alt=""
                            loading="lazy"
                            onError={(event) => {
                              (event.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <span class="logo-initial">{item.name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                      <div class="channel-main">
                        <div class="channel-name">
                          {item.name}
                          {item.kind === 'movie' ? <span class="chip">VOD</span> : null}
                        </div>
                        <div class="channel-epg">
                          {now ? (
                            <>
                              <span class="now">{now.title}</span>
                              <span>
                                {formatClock(new Date(now.start), tz)}–{formatClock(new Date(now.stop), tz)}
                              </span>
                            </>
                          ) : (
                            <span>{item.group || t('tv.epgNone')}</span>
                          )}
                        </div>
                      </div>
                      {fav ? (
                        <span class="channel-fav">
                          <Star size={17} />
                        </span>
                      ) : null}
                      <span class="channel-num">{item.number ?? ''}</span>
                    </>
                  );
                }}
              />
            </div>
          </div>
          <div class="hero-steps" style={{ marginTop: '0.7rem', fontSize: '0.8rem' }}>
            <span class="hero-step">
              <Info size={14} /> {t('tv.hint')}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
