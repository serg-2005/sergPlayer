import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Blocks,
  Home,
  Layers,
  Pencil,
  Search,
  Settings,
} from 'lucide-preact';
import type { Route } from '../data/models';
import { resetRoute, routeStack } from '../core/router';
import { focusElement, focusedElement, focusFirst } from '../core/focus';
import { settings } from '../core/settings';
import { SHOW_HOME } from '../core/build';
import { t } from '../core/i18n';
import { formatCalendar, formatClock } from '../core/utils';
import type { IconComponent } from './components/common';
import { HomeScreen } from './screens/Home';
import { activeProfile } from '../store/profiles';
import { hasAdultPin } from '../store/security';
import { toast } from '../store/ui';
import { openAccountEditorDialog, openAccountMenuDialog, requireAdultPin } from './components/Dialogs';
import { ProfileAvatar } from './components/ProfileAvatar';
import { TvScreen } from './screens/Tv';
import { SourcesScreen } from './screens/Sources';
import { PortalScreen } from './screens/Portal';
import { SearchScreen } from './screens/Search';
import { FavoritesScreen } from './screens/Favorites';
import { HistoryScreen } from './screens/History';
import { SettingsScreen } from './screens/Settings';
import { DiagnosticsScreen } from './screens/Diagnostics';
import { ModulesScreen } from './screens/Modules';
import { DlnaScreen } from './screens/Dlna';

interface NavItem {
  id: 'home' | 'sources' | 'search' | 'settings' | 'modules';
  label: string;
  icon: IconComponent;
}

/** Which menu item owns the current route. */
function activeId(route: Route): NavItem['id'] {
  switch (route.name) {
    case 'home':
      return 'home';
    case 'tv':
    case 'sources':
    case 'source':
    case 'portal':
    case 'dlna':
      return 'sources';
    case 'search':
      return 'search';
    case 'favorites': {
      const stack = routeStack.value;
      const prev = stack[stack.length - 2];
      return prev?.name === 'home' ? 'home' : 'sources';
    }
    case 'history':
      return SHOW_HOME ? 'home' : 'sources';
    case 'settings':
    case 'diagnostics':
      return 'settings';
    case 'modules':
      return 'modules';
  }
}

const ALL_ITEMS: NavItem[] = [
  { id: 'home', label: 'nav.home', icon: Home },
  { id: 'sources', label: 'nav.sources', icon: Layers },
  { id: 'search', label: 'nav.search', icon: Search },
  { id: 'settings', label: 'nav.settings', icon: Settings },
  { id: 'modules', label: 'nav.modules', icon: Blocks },
];
// Empty store/clean builds ship without the Home showcase; home/--full keep it.
const ITEMS: NavItem[] = SHOW_HOME ? ALL_ITEMS : ALL_ITEMS.filter((item) => item.id !== 'home');


function ScreenForRoute({ route }: { route: Route }): JSX.Element {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'tv':
      return <TvScreen sourceId={route.sourceId} />;
    case 'sources':
    case 'source':
      return <SourcesScreen />;
    case 'portal':
      return <PortalScreen sourceId={route.sourceId} url={route.url} title={route.title} categoryLabel={route.categoryLabel} />;
    case 'search':
      return <SearchScreen initialQuery={route.query} />;
    case 'favorites':
      return <FavoritesScreen category={route.category || 'playlists'} />;
    case 'history':
      return <HistoryScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'diagnostics':
      return <DiagnosticsScreen />;
    case 'dlna':
      return <DlnaScreen />;
    case 'modules':
      return <ModulesScreen moduleId={route.moduleId} section={route.section} />;
    default:
      return <HomeScreen />;
  }
}

function TopbarStatus(): JSX.Element {
  const [now, setNow] = useState(new Date());
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    const onOnline = (): void => setOnline(true);
    const onOffline = (): void => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div class="topbar-right">
      {online ? (
        <span class="topbar-note online">
          <span class="status-dot" aria-hidden="true" />
          {t('common.online')}
        </span>
      ) : (
        <span class="topbar-note offline">
          <span class="status-dot" aria-hidden="true" />
          {t('common.offline')}
        </span>
      )}
      <span class="topbar-date">{formatCalendar(now, settings.value.timezoneOffset, settings.value.language)}</span>
      <span class="topbar-clock">{formatClock(now, settings.value.timezoneOffset)}</span>
    </div>
  );
}

export function AppShell({ route }: { route: Route }): JSX.Element {
  const current = activeId(route);
  const homeMounted = useRef(route.name === 'home');
  if (route.name === 'home') homeMounted.current = true;
  const lastHomeFocus = useRef<HTMLElement | null>(null);
  const prevRouteName = useRef(route.name);
  if (prevRouteName.current === 'home' && route.name !== 'home') {
    const active = focusedElement();
    if (active && active.closest('.home-showcase')) lastHomeFocus.current = active;
  }
  const returnedToHome = prevRouteName.current !== 'home' && route.name === 'home';
  prevRouteName.current = route.name;

  useEffect(() => {
    if (!returnedToHome) return;
    const target = lastHomeFocus.current;
    if (!target) return;
    const raf = window.requestAnimationFrame(() => {
      if (document.contains(target) && !target.closest('[aria-hidden="true"]')) {
        focusElement(target);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [returnedToHome, route]);

  return (
    <div class="app-shell">
      <header class="topbar" data-nav-scope="rail">
        <div class="brand">
          <span class="brand-mark">
            <img src="./app-icon-film.png" alt="" draggable={false} />
          </span>
          <span class="brand-title">{t('app.name')}</span>
          <span class="brand-version">{__APP_VERSION__}</span>
        </div>

        <nav class="topbar-nav" aria-label={t('nav.ariaLabel')}>
          {ITEMS.map((item) => (
            <button
              key={item.id}
              class={`topbar-nav-item rail-item ${current === item.id ? 'active' : ''}`}
              data-focusable
              data-nav-active={current === item.id ? 'true' : undefined}
              onClick={() => {
                const go = (): void => {
                  resetRoute({ name: item.id } as Route);
                  window.requestAnimationFrame(() => focusFirst('content'));
                };
                const restricted = item.id === 'settings' || item.id === 'sources' || item.id === 'modules';
                if (restricted && activeProfile.value.kids) {
                  if (hasAdultPin()) {
                    requireAdultPin(go, { alwaysPrompt: true });
                  } else {
                    toast(t('profiles.kidsRestricted'), 'info', 2500);
                  }
                  return;
                }
                go();
              }}
              aria-label={t(item.label)}
            >
              <item.icon size={18} />
              <span>{t(item.label)}</span>
            </button>
          ))}
        </nav>

        <TopbarStatus />

        <div class="topbar-account-group" role="group" aria-label={t('account.menuTitle')}>
          <button
            class="topbar-account-part topbar-account-main"
            data-focusable
            onClick={() => openAccountMenuDialog()}
            aria-label={t('account.button')}
          >
            <ProfileAvatar profile={activeProfile.value} className="topbar-account-avatar" />
            <span class="topbar-account-name">{activeProfile.value.name}</span>
          </button>
          <button
            class="topbar-account-part topbar-account-edit"
            data-focusable
            onClick={() => openAccountEditorDialog()}
            aria-label={t('account.editButton')}
            title={t('account.editButton')}
          >
            <Pencil size={17} />
          </button>
        </div>
      </header>

      <main class="screen-host" data-nav-scope="content">
        {homeMounted.current ? (
          <div
            class={`screen-keepalive ${route.name === 'home' ? '' : 'is-hidden'}`}
            aria-hidden={route.name !== 'home'}
          >
            <HomeScreen active={route.name === 'home'} />
          </div>
        ) : null}
        {route.name !== 'home' ? <ScreenForRoute route={route} /> : null}
      </main>
    </div>
  );
}
