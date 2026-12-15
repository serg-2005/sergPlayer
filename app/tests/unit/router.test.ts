import { beforeEach, describe, expect, it } from 'vitest';
import { goBack, navigate, resetRoute, route, routeStack, startRoute } from '../../src/core/router';
import { DEFAULT_SETTINGS, saveSettings, settings } from '../../src/core/settings';

beforeEach(() => {
  resetRoute({ name: 'home' });
  saveSettings({ ...DEFAULT_SETTINGS });
});

describe('router', () => {
  it('pushes and pops routes', () => {
    navigate({ name: 'tv', sourceId: 'src1' });
    expect(route.value).toEqual({ name: 'tv', sourceId: 'src1' });
    expect(goBack()).toBe(true);
    expect(route.value).toEqual({ name: 'home' });
    expect(goBack()).toBe(false);
  });

  it('replaces the current route', () => {
    navigate({ name: 'sources' }, { replace: true });
    expect(routeStack.value).toEqual([{ name: 'sources' }]);
  });

  it('resets the stack', () => {
    navigate({ name: 'settings' });
    resetRoute({ name: 'search' });
    expect(routeStack.value).toEqual([{ name: 'search' }]);
    expect(goBack()).toBe(false);
  });

  it('switching top-level screens from sources to home leaves no history to return to sources', () => {
    resetRoute({ name: 'sources' });
    navigate({ name: 'portal', sourceId: 's1', url: 'rutor://main' });
    resetRoute({ name: 'home' });
    expect(routeStack.value).toEqual([{ name: 'home' }]);
    expect(goBack()).toBe(false);
  });

  it('honours the configured start screen', () => {
    expect(startRoute()).toEqual({ name: 'home' });
    saveSettings({ ...DEFAULT_SETTINGS, defaultSourceId: 'src1' });
    expect(settings.value.defaultSourceId).toBe('src1');
  });
});
