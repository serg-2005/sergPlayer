import { computed, signal } from '@preact/signals';
import type { Route } from '../data/models';
import { logger } from './logger';
import { setActiveScope } from './focus';

export const routeStack = signal<Route[]>([{ name: 'home' }]);
export const route = computed(() => routeStack.value[routeStack.value.length - 1]);

export function navigate(next: Route, options: { replace?: boolean } = {}): void {
  const current = routeStack.value;
  if (options.replace) {
    routeStack.value = [...current.slice(0, -1), next];
  } else {
    routeStack.value = [...current, next];
  }
  logger.info('router', `→ ${next.name}`, next);
  setActiveScope('content');
}

export function goBack(): boolean {
  if (routeStack.value.length <= 1) return false;
  routeStack.value = routeStack.value.slice(0, -1);
  setActiveScope('content');
  return true;
}

/** Truncates the stack to an existing route (breadcrumb navigation). */
export function goToRoute(index: number): boolean {
  if (index < 0 || index >= routeStack.value.length) return false;
  if (index === routeStack.value.length - 1) return false;
  routeStack.value = routeStack.value.slice(0, index + 1);
  setActiveScope('content');
  return true;
}

export function resetRoute(next: Route): void {
  routeStack.value = [next];
  setActiveScope('content');
}

export function startRoute(): Route {
  // main.tsx replaces this with the explicitly selected default playlist.
  // With no default playlist the app starts on Sources.
  return { name: 'sources' };
}
