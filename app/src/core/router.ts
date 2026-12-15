import { computed, signal } from '@preact/signals';
import type { Route } from '../data/models';
import { logger } from './logger';
import { setActiveScope } from './focus';
import { SHOW_HOME } from './build';

export const routeStack = signal<Route[]>([SHOW_HOME ? { name: 'home' } : { name: 'sources' }]);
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
  // Empty store/clean builds ship without the Home showcase; home/--full open on Home.
  return SHOW_HOME ? { name: 'home' } : { name: 'sources' };
}
