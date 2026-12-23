import type { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { ArrowLeft, Film, Folder, HardDrive, Music, RefreshCw, Server } from 'lucide-preact';
import { t } from '../../core/i18n';
import { pushKeyHandler } from '../../core/input';
import { goBack } from '../../core/router';
import { browseDlnaContainer, discoverDlnaServers, type DlnaEntry, type DlnaServer } from '../../data/dlna';
import type { MediaItem } from '../../data/models';
import { playerController } from '../../media/player';
import { hasDialog, toast } from '../../store/ui';
import { EmptyState, ListRow, ScreenHeader, Spinner } from '../components/common';

interface FolderCrumb {
  id: string;
  title: string;
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ${t('diagnostics.gb')}`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} ${t('diagnostics.mb')}`;
  return `${Math.round(bytes / 1024)} ${t('diagnostics.kb')}`;
}

export function DlnaScreen(): JSX.Element {
  const [servers, setServers] = useState<DlnaServer[]>([]);
  const [activeServer, setActiveServer] = useState<DlnaServer | null>(null);
  const [folderStack, setFolderStack] = useState<FolderCrumb[]>([]);
  const [entries, setEntries] = useState<DlnaEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadServers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await discoverDlnaServers();
      if (!res.ok) {
        setError(res.error === 'service-unavailable' ? t('dlna.serviceRequired') : res.error || t('common.error'));
        setServers([]);
      } else {
        setServers(res.servers);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
      setServers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFolder = useCallback(async (server: DlnaServer, objectId: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await browseDlnaContainer(server.controlUrl, objectId);
      if (!res.ok) {
        setError(res.error || t('common.error'));
        setEntries([]);
      } else {
        setEntries(res.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'));
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadServers();
  }, [loadServers]);

  const handleBack = useCallback(() => {
    if (!activeServer) {
      goBack();
      return;
    }
    if (folderStack.length > 0) {
      const next = folderStack.slice(0, -1);
      setFolderStack(next);
      const parentId = next.length ? next[next.length - 1].id : '0';
      void loadFolder(activeServer, parentId);
      return;
    }
    setActiveServer(null);
    setEntries([]);
    setError('');
  }, [activeServer, folderStack, loadFolder]);

  useEffect(() => {
    return pushKeyHandler((command) => {
      if (hasDialog()) return false;
      if (command === 'back' && activeServer) {
        handleBack();
        return true;
      }
      return false;
    });
  }, [activeServer, handleBack]);

  const openServer = (server: DlnaServer): void => {
    setActiveServer(server);
    setFolderStack([]);
    void loadFolder(server, '0');
  };

  const openFolder = (entry: DlnaEntry): void => {
    if (!activeServer) return;
    const next = [...folderStack, { id: entry.id, title: entry.title }];
    setFolderStack(next);
    void loadFolder(activeServer, entry.id);
  };

  const playMedia = (entry: DlnaEntry): void => {
    const playable = entries.filter((e) => e.kind === 'media' && e.url);
    const queue: MediaItem[] = playable.map((e) => ({
      id: `dlna:${e.id}`,
      sourceId: 'dlna',
      name: e.title,
      url: e.url!,
      kind: 'movie',
      logo: e.poster,
      group: activeServer?.name || 'DLNA',
    }));
    const idx = playable.findIndex((e) => e.id === entry.id);
    if (idx < 0 || !queue.length) {
      toast(t('player.error'), 'error', 2500);
      return;
    }
    playerController.open(queue, idx, 'dlna', activeServer?.name || 'DLNA');
  };

  const breadcrumbs: { label: string; onClick?: () => void }[] = [
    {
      label: t('dlna.title'),
      onClick: activeServer
        ? () => {
            setActiveServer(null);
            setFolderStack([]);
            setEntries([]);
          }
        : undefined,
    },
  ];
  if (activeServer) {
    breadcrumbs.push({
      label: activeServer.name,
      onClick: folderStack.length
        ? () => {
            setFolderStack([]);
            void loadFolder(activeServer, '0');
          }
        : undefined,
    });
    folderStack.forEach((crumb, idx) => {
      const isLast = idx === folderStack.length - 1;
      breadcrumbs.push({
        label: crumb.title,
        onClick: isLast
          ? undefined
          : () => {
              const sliced = folderStack.slice(0, idx + 1);
              setFolderStack(sliced);
              void loadFolder(activeServer, crumb.id);
            },
      });
    });
  }

  const refreshCurrent = (): void => {
    if (!activeServer) {
      void loadServers();
    } else {
      const curId = folderStack.length ? folderStack[folderStack.length - 1].id : '0';
      void loadFolder(activeServer, curId);
    }
  };

  return (
    <div class="screen">
      <ScreenHeader
        title={activeServer ? (folderStack.length ? folderStack[folderStack.length - 1].title : activeServer.name) : t('dlna.title')}
        subtitle={activeServer ? activeServer.host : t('dlna.subtitle')}
        breadcrumbs={breadcrumbs}
        actions={
          <>
            <button
              class={`btn portal-footer-btn ${loading ? 'is-spinning' : ''}`}
              data-focusable
              onClick={refreshCurrent}
            >
              <RefreshCw size={18} /> {t('dlna.refresh')}
            </button>
            <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={handleBack} aria-label={t('common.back')}>
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </>
        }
      />

      {loading ? (
        <div style={{ padding: '3rem 0', display: 'flex', justifyContent: 'center' }}>
          <Spinner label={activeServer ? t('dlna.loading') : t('dlna.searching')} />
        </div>
      ) : error ? (
        <EmptyState icon={HardDrive} title={t('common.error')} text={error}>
          <button class="btn portal-footer-btn primary" data-focusable data-autofocus onClick={refreshCurrent}>
            <RefreshCw size={18} /> {t('common.retry')}
          </button>
        </EmptyState>
      ) : !activeServer ? (
        servers.length === 0 ? (
          <EmptyState icon={Server} title={t('dlna.emptyServers')} text={t('dlna.emptyServersText')}>
            <button class="btn portal-footer-btn primary" data-focusable data-autofocus onClick={() => void loadServers()}>
              <RefreshCw size={18} /> {t('dlna.refresh')}
            </button>
          </EmptyState>
        ) : (
          <section class="section">
            <div class="list">
              {servers.map((srv) => (
                <ListRow
                  key={srv.controlUrl}
                  icon={Server}
                  title={srv.name}
                  subtitle={srv.host}
                  chevron
                  onClick={() => openServer(srv)}
                />
              ))}
            </div>
          </section>
        )
      ) : entries.length === 0 ? (
        <EmptyState icon={Folder} title={t('dlna.emptyFolder')} text={t('dlna.emptyFolderText')}>
          <button class="btn portal-footer-btn" data-focusable data-autofocus onClick={handleBack}>
            <ArrowLeft size={19} /> {t('common.back')}
          </button>
        </EmptyState>
      ) : (
        <section class="section">
          <div class="list">
            {entries.map((entry) => {
              const subParts: string[] = [];
              if (entry.kind === 'folder' && typeof entry.childCount === 'number') {
                subParts.push(t('dlna.itemsCount', { n: entry.childCount }));
              }
              if (entry.duration) subParts.push(entry.duration);
              const sz = formatSize(entry.size);
              if (sz) subParts.push(sz);
              return (
                <ListRow
                  key={`${entry.kind}:${entry.id}`}
                  icon={entry.kind === 'folder' ? Folder : entry.isAudio ? Music : Film}
                  title={entry.title}
                  subtitle={subParts.join(' · ') || undefined}
                  chevron={entry.kind === 'folder'}
                  onClick={() => (entry.kind === 'folder' ? openFolder(entry) : playMedia(entry))}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
