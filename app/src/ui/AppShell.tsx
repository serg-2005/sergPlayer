import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Blocks,
  History,
  Home,
  Layers,
  Search,
  Settings,
  Star,
  Wifi,
  WifiOff,
} from 'lucide-preact';
import type { Route } from '../data/models';
import { navigate } from '../core/router';
import { setActiveScope } from '../core/focus';
import { settings } from '../core/settings';
import { t } from '../core/i18n';
import { formatCalendar, formatClock } from '../core/utils';
import { cancelRailHide, closeRail, pinRail, railOpen, releaseRail, scheduleRailHide } from '../core/rail-state';
import type { IconComponent } from './components/common';
import { HomeScreen } from './screens/Home';
import { TvScreen } from './screens/Tv';
import { SourcesScreen } from './screens/Sources';
import { PortalScreen } from './screens/Portal';
import { SearchScreen } from './screens/Search';
import { FavoritesScreen } from './screens/Favorites';
import { HistoryScreen } from './screens/History';
import { SettingsScreen } from './screens/Settings';
import { DiagnosticsScreen } from './screens/Diagnostics';
import { ModulesScreen } from './screens/Modules';

interface NavItem {
  id: 'home' | 'sources' | 'search' | 'favorites' | 'history' | 'settings' | 'modules';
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
      return 'sources';
    case 'search':
      return 'search';
    case 'favorites':
      return 'favorites';
    case 'history':
      return 'history';
    case 'settings':
    case 'diagnostics':
      return 'settings';
    case 'modules':
      return 'modules';
  }
}

const ITEMS: NavItem[] = [
  { id: 'home', label: 'nav.home', icon: Home },
  { id: 'sources', label: 'nav.sources', icon: Layers },
  { id: 'search', label: 'nav.search', icon: Search },
  { id: 'favorites', label: 'nav.favorites', icon: Star },
  { id: 'history', label: 'nav.history', icon: History },
  { id: 'settings', label: 'nav.settings', icon: Settings },
  { id: 'modules', label: 'nav.modules', icon: Blocks },
];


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
      return <PortalScreen sourceId={route.sourceId} url={route.url} title={route.title} />;
    case 'search':
      return <SearchScreen />;
    case 'favorites':
      return <FavoritesScreen />;
    case 'history':
      return <HistoryScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'diagnostics':
      return <DiagnosticsScreen />;
    case 'modules':
      return <ModulesScreen />;
    default:
      return <HomeScreen />;
  }
}

function RailEdge(): JSX.Element {
  return (
    <div
      class="rail-edge"
      aria-hidden="true"
      onMouseEnter={() => {
        pinRail('edge');
        // The ear disappears when the menu opens; by then the rail's own
        // hover pin has taken over, so this temporary pin can be released.
        window.setTimeout(() => releaseRail('edge', 0), 500);
      }}
    >
      {t('nav.menu')}
    </div>
  );
}

export function AppShell({ route }: { route: Route }): JSX.Element {
  const [now, setNow] = useState(new Date());
  const [online, setOnline] = useState(navigator.onLine);
  const open = railOpen.value;
  const current = activeId(route);
  /** A click on a menu item must not be undone by the hover that is still
   *  over the top bar: ignore mouse-enter for a moment afterwards. */
  const pickedAt = useRef(0);
  /** A pointer parked over the open menu must not keep it open for ever. */
  const hoverTimer = useRef(0);
  const pointerMode = useRef(false);
  const armHoverHide = (): void => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => {
      // The TV pointer keeps hovering menu items and takes TV focus with it,
      // so the focus pin would hold the menu open forever. After a pointer
      // idle, drop focus back to the content and close the menu outright;
      // keyboard users keep the menu open while they navigate it.
      if (pointerMode.current) {
        setActiveScope('content');
        closeRail();
      } else {
        releaseRail('hover');
      }
    }, 3500);
  };
  const disarmHoverHide = (): void => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = 0;
  };

  useEffect(() => {
    const onKey = (): void => {
      pointerMode.current = false;
    };
    const onMove = (): void => {
      pointerMode.current = true;
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousemove', onMove, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousemove', onMove, true);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    const onOnline = (): void => setOnline(true);
    const onOffline = (): void => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    // The drawer is closed from the start; when it is opened it gets out of
    // the way again once the remote/mouse is working with the content.
    scheduleRailHide(8000);
    return () => {
      clearInterval(timer);
      cancelRailHide();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div class={`app-shell ${open ? 'rail-open' : 'rail-hidden'}`}>
      <header
        class="topbar"
        onMouseEnter={() => {
          if (Date.now() - pickedAt.current < 1000) return;
          pinRail('topbar');
        }}
        onMouseLeave={() => releaseRail('topbar')}
      >
        <div class="brand">
          <span class="brand-mark">
            <img src="./app-icon-film.png" alt="" draggable={false} />
          </span>
          <span class="brand-title">{t('app.name')}</span>
        </div>
        <div class="topbar-right">
          {online ? (
            <span class="topbar-note">
              <Wifi size={15} /> {t('common.online')}
            </span>
          ) : (
            <span class="topbar-note">
              <WifiOff size={15} /> {t('common.offline')}
            </span>
          )}
          <span class="topbar-date">{formatCalendar(now, settings.value.timezoneOffset, settings.value.language)}</span>
          <span class="topbar-clock">{formatClock(now, settings.value.timezoneOffset)}</span>
        </div>
      </header>


      <nav
        class={`rail ${open ? 'open' : ''}`}
        data-nav-scope="rail"
        aria-label="Основная навигация"
        onMouseEnter={() => {
          if (Date.now() - pickedAt.current < 1000) return;
          pinRail('hover');
          armHoverHide();
        }}
        onMouseMove={() => {
          if (railOpen.value) armHoverHide();
        }}
        onMouseLeave={() => {
          disarmHoverHide();
          releaseRail('hover');
        }}
      >
        {ITEMS.map((item) => (
          <button
            key={item.id}
            class={`rail-item ${current === item.id ? 'active' : ''}`}
            data-focusable
            onClick={() => {
              pickedAt.current = Date.now();
              // Stay visible for a moment after switching screens: the menu
              // should not vanish under the finger/remote right away.
              pinRail('pick');
              window.setTimeout(() => releaseRail('pick', 0), 4500);
              navigate({ name: item.id } as Route);
            }}
            aria-label={t(item.label)}
          >
            <item.icon size={22} />
            <span>{t(item.label)}</span>
          </button>
        ))}
        <div class="rail-foot">
          <span>sergPlayer</span>
          <span>{__APP_VERSION__}</span>
          <span>← → пульт · OK выбор</span>
        </div>
        <RailEdge />
      </nav>

      <main class="screen-host" data-nav-scope="content">
        <ScreenForRoute route={route} />
      </main>
    </div>
  );
}
