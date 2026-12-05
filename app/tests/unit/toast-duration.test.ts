/**
 * Regression: modules call `sp.ui.toast(text, tone, durationMs)`. The host
 * facade must forward that third argument to the store's TTL instead of
 * silently dropping it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHostDeps } from '../../src/modules/deps';
import { toasts } from '../../src/store/ui';

describe('sp.ui.toast duration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toasts.value = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    toasts.value = [];
  });

  it('forwards the optional duration as the toast ttl', () => {
    const ui = createHostDeps().ui;
    ui.toast('Saved', 'success', 4500);

    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0]).toMatchObject({ text: 'Saved', tone: 'success', ttl: 4500 });
  });

  it('keeps the store default when no duration is passed', () => {
    const ui = createHostDeps().ui;
    ui.toast('Saved', 'success');

    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0]).toMatchObject({ text: 'Saved', tone: 'success', ttl: 3200 });
  });
});
