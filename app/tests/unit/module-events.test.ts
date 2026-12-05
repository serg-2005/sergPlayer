/**
 * Core module events are actually emitted (task A): source add/update/remove,
 * settings saves and playback opens. Also covers the module-facing event API:
 * core events cannot be emitted by modules, emitLocal/onLocal are namespaced,
 * settings.changed returns an unsubscribe.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../../src/data/models';
import { DEFAULT_SETTINGS, saveSettings, updateSettings } from '../../src/core/settings';
import { PlayerController } from '../../src/media/player';
import { createHostApi, emitModuleEvent, onModuleEvent, type HostApiDeps } from '../../src/modules/host-api';
import { addSource, removeSource, updateSource } from '../../src/store/sources';

const stubDeps: HostApiDeps = {
  ui: { toast: () => {}, confirm: async () => false, select: async () => null, input: async () => null },
  openPlayer: () => {},
  listSources: () => [],
};

const ITEM: MediaItem = { id: 'ch1', name: 'Channel 1', url: 'http://127.0.0.1:8090/stream/1.mp4', kind: 'movie' };

beforeEach(() => {
  saveSettings({ ...DEFAULT_SETTINGS });
});

describe('host event emits', () => {
  it('source:added fires on add and on update (upsert), source:removed on remove', () => {
    const added: { id: string; name: string; type: string }[] = [];
    const removed: { id: string }[] = [];
    const offAdded = onModuleEvent('source:added', (payload) => added.push(payload));
    const offRemoved = onModuleEvent('source:removed', (payload) => removed.push(payload));
    try {
      const source = addSource({ name: 'Events test', type: 'm3u', url: 'http://127.0.0.1/events.m3u' });
      expect(added).toHaveLength(1);
      expect(added[0]).toEqual({ id: source.id, name: 'Events test', type: 'm3u' });

      updateSource(source.id, { name: 'Renamed' });
      expect(added).toHaveLength(2);
      expect(added[1]).toMatchObject({ id: source.id, name: 'Renamed' });

      removeSource(source.id);
      expect(removed).toEqual([{ id: source.id }]);
    } finally {
      offAdded();
      offRemoved();
    }
  });

  it('settings:changed fires on saveSettings/updateSettings', () => {
    let count = 0;
    const off = onModuleEvent('settings:changed', () => count++);
    try {
      updateSettings({ language: 'en' });
      expect(count).toBe(1);
      saveSettings({ ...DEFAULT_SETTINGS });
      expect(count).toBe(2);
    } finally {
      off();
    }
  });

  it('playback:start fires when the player opens a stream and on channel zap', () => {
    const starts: { url: string; sourceId?: string }[] = [];
    const off = onModuleEvent('playback:start', (payload) => starts.push(payload));
    try {
      const controller = new PlayerController();
      const second: MediaItem = { ...ITEM, id: 'ch2', url: 'http://127.0.0.1:8090/stream/2.mp4' };
      controller.open([ITEM, second], 0, 'src1', 'Source');
      expect(starts).toEqual([{ url: ITEM.url, sourceId: 'src1' }]);
      controller.zap(1);
      expect(starts[1]).toEqual({ url: second.url, sourceId: 'src1' });
      controller.close();
    } finally {
      off();
    }
  });

  it('a throwing listener does not break the emit', () => {
    const seen: string[] = [];
    const offBad = onModuleEvent('settings:changed', () => {
      throw new Error('boom');
    });
    const offGood = onModuleEvent('settings:changed', () => seen.push('ok'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => updateSettings({ language: 'en' })).not.toThrow();
      expect(seen).toEqual(['ok']);
    } finally {
      offBad();
      offGood();
      spy.mockRestore();
    }
  });
});

describe('module-facing event API', () => {
  it('sp.events.emit of a core event is ignored with a warning', () => {
    const api = createHostApi('sp.test.events', stubDeps);
    const received: unknown[] = [];
    const off = onModuleEvent('source:added', (payload) => received.push(payload));
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      api.events.emit('source:added', { id: 'forged', name: 'x', type: 'm3u' });
      expect(received).toHaveLength(0);
      expect(spy).toHaveBeenCalled();
      // The host itself can still emit it.
      emitModuleEvent('source:added', { id: 'real', name: 'y', type: 'm3u' });
      expect(received).toHaveLength(1);
    } finally {
      off();
      spy.mockRestore();
    }
  });

  it('emitLocal/onLocal are namespaced per module', () => {
    const a = createHostApi('sp.test.a', stubDeps);
    const b = createHostApi('sp.test.b', stubDeps);
    const gotA: unknown[] = [];
    const gotB: unknown[] = [];
    const offA = a.events.onLocal('ping', (payload) => gotA.push(payload));
    const offB = b.events.onLocal('ping', (payload) => gotB.push(payload));
    try {
      a.events.emitLocal('ping', 42);
      expect(gotA).toEqual([42]);
      expect(gotB).toEqual([]);
    } finally {
      offA();
      offB();
    }
  });

  it('custom (non-core) events pass through sp.events.emit', () => {
    const api = createHostApi('sp.test.custom', stubDeps);
    const got: unknown[] = [];
    const off = api.events.onLocal('x', (p) => got.push(p));
    // A raw name matching the local namespace reaches the same subscribers.
    api.events.emit(`${api.moduleId}:x`, 'hello');
    expect(got).toEqual(['hello']);
    off();
  });

  it('settings.changed returns a working unsubscribe', async () => {
    const api = createHostApi('sp.test.changed', stubDeps);
    const values: unknown[] = [];
    const unsubscribe = api.settings.changed('host', (value) => values.push(value));
    await api.settings.set('host', 'one');
    expect(values).toEqual(['one']);
    unsubscribe();
    await api.settings.set('host', 'two');
    expect(values).toEqual(['one']);
  });
});