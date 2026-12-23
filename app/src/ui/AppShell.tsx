import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  Blocks,
  History,
  Home,
  Layers,
  Search,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-preact';
import type { Route } from '../data/models';
import { resetRoute, routeStack } from '../core/router';
import { activeScopeId, focusElement, focusedElement, setActiveScope } from '../core/focus';
import { settings } from '../core/settings';
import { SHOW_HOME } from '../core/build';
import { isPointerActive } from '../core/pointer-activity';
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
import { DlnaScreen } from './screens/Dlna';

interface NavItem {
  id: 'home' | 'sources' | 'search' | 'history' | 'settings' | 'modules';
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
      return 'history';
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
  { id: 'history', label: 'nav.history', icon: History },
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
      return <ModulesScreen moduleId={route.moduleId} />;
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
        if (!isPointerActive()) return;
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
  );
}

export function AppShell({ route }: { route: Route }): JSX.Element {
  const open = railOpen.value;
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
        if (activeScopeId() !== 'overlay') setActiveScope('content');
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
    // Notify lists/grids that cannot rely on ResizeObserver (webOS 3/4 / Chrome 53).
    const fire = () => window.dispatchEvent(new Event('sp-content-resize'));
    fire();
    const timer = window.setTimeout(fire, 260);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    // The drawer is closed from the start; when it is opened it gets out of
    // the way again once the remote/mouse is working with the content.
    scheduleRailHide(8000);
    return () => {
      cancelRailHide();
    };
  }, []);

  return (
    <div class={`app-shell ${open ? 'rail-open' : 'rail-hidden'}`}>
      <header
        class="topbar"
        onMouseEnter={() => {
          if (!isPointerActive()) return;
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
        <TopbarStatus />
      </header>


      <nav
        class={`rail ${open ? 'open' : ''}`}
        data-nav-scope="rail"
        aria-label={t('nav.ariaLabel')}
        onMouseEnter={() => {
          if (!isPointerActive()) return;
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
              resetRoute({ name: item.id } as Route);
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
          <span>{t('nav.remoteHint')}</span>
        </div>
        <RailEdge />
      </nav>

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
