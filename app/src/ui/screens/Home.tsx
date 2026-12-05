import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ArrowRight, Clapperboard, FileCode2, Layers, ListVideo, Play, Plus, Settings, Smartphone, Sparkles, Star, Tv } from 'lucide-preact';
import type { FavoriteHit } from '../../data/search-service';
import { favoriteItems } from '../../data/search-service';
import { continueList } from '../../store/history';
import { favorites } from '../../store/favorites';
import { runtimes, ensureAllPlaylists, collectLoadedItems, epgRuntimes, findItem } from '../../store/data';
import { getSource, sources, addDemoSources, addSource } from '../../store/sources';
import { DEMO_PLAYLIST_URL, PLUGIN_DOC_URL } from '../../core/legal';
import { openExternalUrl } from '../../core/external';
import { STORE_BUILD } from '../../core/build';
import { toast } from '../../store/ui';
import { lang, plural, t } from '../../core/i18n';
import { navigate } from '../../core/router';
import { Icon, SectionHead, Tile } from '../components/common';
import { SourceCard } from '../components/SourceCard';
import { openPhoneImportDialog, openSourceDialog } from '../components/Dialogs';
import { openSource, playSingle } from '../navigation';

export function HomeScreen(): JSX.Element {
  const sourceList = sources.value;
  const continueEntries = continueList.value;
  const [favHits, setFavHits] = useState<FavoriteHit[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!sourceList.length) {
        setFavHits([]);
        return;
      }
      await ensureAllPlaylists();
      const hits = await favoriteItems();
      if (!cancelled) setFavHits(hits.slice(0, 12));
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceList.length, favorites.value]);

  const loaded = collectLoadedItems().length;
  const demo = (): void => {
    const added = addDemoSources();
    toast(added ? t('toast.demoAdded') : t('toast.error'), added ? 'success' : 'info');
    // Demo content opens in the catalog too; the old TV screen is not a
    // user-facing destination.
    navigate({ name: 'portal', sourceId: 'demo-fxml', url: 'demo/demo.fxml', title: t('sources.demoName') });
  };

  /** Legal demo from the public repo: a plain playlist, no bundled parsers. */
  const githubDemo = (): void => {
    const existing = sources.value.find((source) => source.url === DEMO_PLAYLIST_URL);
    const source = existing || addSource({ name: t('home.githubDemoName'), type: 'auto', url: DEMO_PLAYLIST_URL });
    toast(t('home.githubDemoAdded'), 'success');
    openSource(source);
  };

  const openParserGuide = (): void => {
    if (!openExternalUrl(PLUGIN_DOC_URL)) toast(t('home.guideFailed'), 'error');
  };

  const openFirstSource = (): void => {
    const first = sourceList[0];
    if (first) openSource(first);
    else navigate({ name: 'sources' });
  };

  return (
    <div class="screen">
      {sourceList.length === 0 ? (
        <>
        <section class="hero">
          <div class="hero-inner">
            <div class="hero-kicker">
              <Sparkles size={16} /> {t('app.name')}
            </div>
            <h1 class="hero-title">{t('onboarding.title')}</h1>
            <p class="hero-text">{t('onboarding.text')}</p>
            <div class="hero-actions">
              <button class="btn primary" data-focusable data-autofocus onClick={() => openSourceDialog()}>
                <Plus size={20} /> {t('onboarding.add')}
              </button>
              {!STORE_BUILD ? (
                <button class="btn" data-focusable onClick={demo}>
                  <Clapperboard size={20} /> {t('onboarding.demo')}
                </button>
              ) : null}
              <button class="btn" data-focusable onClick={githubDemo}>
                <Layers size={20} /> {t('home.githubDemo')}
              </button>
              <button class="btn" data-focusable onClick={openPhoneImportDialog}>
                <Smartphone size={20} /> {t('sources.fromPhone')}
              </button>
            </div>
            <div class="hero-steps">
              <span class="hero-step">
                <span class="hero-step-index">1</span> {t('onboarding.step1')}
              </span>
              <span class="hero-step">
                <span class="hero-step-index">2</span> {t('onboarding.step2')}
              </span>
              <span class="hero-step">
                <span class="hero-step-index">3</span> {t('onboarding.step3')}
              </span>
            </div>
          </div>
        </section>
        <div class="grid cols-3" style={{ marginTop: '1.4rem' }}>
          <div class="card" data-focusable onClick={openParserGuide} role="button" aria-label={t('home.guideTitle')}>
            <div class="card-row">
              <span class="card-icon"><Sparkles size={24} /></span>
              <span>
                <span class="card-title">{t('home.guideTitle')}</span>
                <span class="card-text" style={{ display: 'block' }}>{t('home.guideText')}</span>
              </span>
            </div>
          </div>
          <div class="card">
            <div class="card-row">
              <span class="card-icon"><ListVideo size={24} /></span>
              <span>
                <span class="card-title">{t('home.cardIptvTitle')}</span>
                <span class="card-text" style={{ display: 'block' }}>{t('home.cardIptvText')}</span>
              </span>
            </div>
          </div>
          <div class="card">
            <div class="card-row">
              <span class="card-icon"><FileCode2 size={24} /></span>
              <span>
                <span class="card-title">{t('home.cardPortalTitle')}</span>
                <span class="card-text" style={{ display: 'block' }}>{t('home.cardPortalText')}</span>
              </span>
            </div>
          </div>
          <div class="card">
            <div class="card-row">
              <span class="card-icon"><Tv size={24} /></span>
              <span>
                <span class="card-title">{t('home.cardRemoteTitle')}</span>
                <span class="card-text" style={{ display: 'block' }}>{t('home.cardRemoteText')}</span>
              </span>
            </div>
          </div>
        </div>
        </>
      ) : (
        <>
          <section class="hero">
            <div class="hero-inner">
              <h1 class="hero-title">{t('home.greeting')}</h1>
              <p class="hero-text">{t('home.subtitle')}</p>
              <div class="hero-actions">
                <button class="btn primary" data-focusable data-autofocus onClick={openFirstSource}>
                  <Play size={20} /> {t('home.watch')}
                </button>
                <button class="btn" data-focusable onClick={() => openSourceDialog()}>
                  <Plus size={20} /> {t('home.addSource')}
                </button>
                <button class="btn" data-focusable onClick={openPhoneImportDialog}>
                  <Smartphone size={20} /> {t('sources.fromPhone')}
                </button>
                <span class="chip">
                  {sourceList.length} {lang.value === 'ru' ? plural(sourceList.length, 'источник', 'источника', 'источников') : sourceList.length === 1 ? 'source' : 'sources'}
                </span>
                <span class="chip">{loaded} {t('common.items')}</span>
              </div>
            </div>
          </section>

          {continueEntries.length ? (
            <section class="section">
              <SectionHead title={t('home.continue')} />
              <div class="row-scroll">
                {continueEntries.map((entry) => {
                  const item =
                    findItem(entry.sourceId, entry.itemId) || {
                      id: entry.itemId,
                      name: entry.name,
                      url: entry.url,
                      kind: entry.kind,
                      logo: entry.logo,
                      group: entry.group,
                    };
                  const source = getSource(entry.sourceId);
                  return (
                    <Tile
                      key={entry.key}
                      item={item}
                      subtitle={source?.name || entry.group || t('common.channel')}
                      badge={entry.duration > 0 ? `${Math.round((entry.position / entry.duration) * 100)}%` : undefined}
                      progress={entry.duration > 0 ? entry.position / entry.duration : undefined}
                      onClick={() => playSingle(item, entry.sourceId, source?.name || t('nav.history'), entry.position)}
                    />
                  );
                })}
              </div>
            </section>
          ) : null}

          {favHits.length ? (
            <section class="section">
              <SectionHead title={t('home.favChannels')} more={`${favHits.length}`} />
              <div class="row-scroll">
                {favHits.map((hit) => (
                  <Tile
                    key={`${hit.source.id}-${hit.item.id}`}
                    item={hit.item}
                    subtitle={hit.source.name}
                    badge={hit.item.kind === 'live' ? t('common.live') : undefined}
                    onClick={() => playSingle(hit.item, hit.source.id, hit.source.name)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          <section class="section">
            <SectionHead title={t('home.mySources')} />
            <div class="grid cols-3">
              {sourceList.slice(0, 5).map((source) => {
                const runtime = runtimes.value[source.id];
                return (
                  <SourceCard
                    key={source.id}
                    source={source}
                    status={runtime?.state || 'idle'}
                    count={runtime?.playlist?.items.length}
                    error={runtime?.state === 'error' ? runtime.error : undefined}
                    onClick={() => openSource(source)}
                  />
                );
              })}
              <button class="card source-add" data-focusable onClick={() => openSourceDialog()}>
                <span class="plus">
                  <Plus size={26} />
                </span>
                <span class="card-title">{t('sources.add')}</span>
                <span class="card-text">M3U · Xtream · FXML · JSON</span>
              </button>
            </div>
          </section>

          <section class="section">
            <SectionHead title={t('home.quick')} />
            <div class="grid cols-3">
              <button class="card" data-focusable onClick={openFirstSource}>
                <div class="card-row">
                  <span class="card-icon">
                    <Icon icon={Tv} size={24} />
                  </span>
                  <span>
                    <span class="card-title">{t('home.quickTv')}</span>
                    <span class="card-text" style={{ display: 'block' }}>{t('home.quickTvText')}</span>
                  </span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-3)' }}>
                    <ArrowRight size={20} />
                  </span>
                </div>
              </button>
              <button class="card" data-focusable onClick={() => navigate({ name: 'sources' })}>
                <div class="card-row">
                  <span class="card-icon">
                    <Icon icon={Layers} size={24} />
                  </span>
                  <span>
                    <span class="card-title">{t('home.quickSources')}</span>
                    <span class="card-text" style={{ display: 'block' }}>{t('home.quickSourcesText')}</span>
                  </span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-3)' }}>
                    <ArrowRight size={20} />
                  </span>
                </div>
              </button>
              <button class="card" data-focusable onClick={() => navigate({ name: 'settings' })}>
                <div class="card-row">
                  <span class="card-icon">
                    <Icon icon={Settings} size={24} />
                  </span>
                  <span>
                    <span class="card-title">{t('home.quickSettings')}</span>
                    <span class="card-text" style={{ display: 'block' }}>{t('home.quickSettingsText')}</span>
                  </span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-3)' }}>
                    <ArrowRight size={20} />
                  </span>
                </div>
              </button>
            </div>
          </section>

          <section class="section">
            <div class="hero-steps">
              <span class="hero-step">
                <Star size={16} /> {t('nav.favorites')}: {favorites.value.length}
              </span>
              <span class="hero-step">
                <Layers size={16} /> {Object.keys(epgRuntimes.value).length} EPG
              </span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
