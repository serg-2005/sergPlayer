import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPinLockoutRemainingSec,
  resetPinLockoutForTest,
  setAdultPin,
  sha256SyncHex,
  verifyAdultPin,
  verifyPinSecret,
} from '../../src/store/security';
import { applyAccountPatch } from '../../src/store/account-edit';
import {
  activeProfileId,
  createProfile,
  DEFAULT_PROFILE_ID,
  demoteDefaultProfileTimestamp,
  profilesRegistry,
  reloadProfilesRegistry,
  resetProfilesForGroupSwitch,
  switchProfile,
  upsertProfileMetadata,
} from '../../src/store/profiles';
import { syncCloudNow } from '../../src/data/cloud-sync';
import { updateProfile } from '../../src/store/profiles';
import {
  findResumeFromSeriesProgress,
  findResumeHistoryEntry,
  history,
  readProfileWatchSnapshot,
  recordPlay,
  seriesProgress,
  watchedShowcaseEntries,
} from '../../src/store/history';
import { applyProfileSyncPayload, exportProfileSyncPayload } from '../../src/data/profile-sync';
import { addSource } from '../../src/store/sources';
import { moveFocus, setActiveScope } from '../../src/core/focus';
import { isLocalEphemeralStreamUrl } from '../../src/core/watch-identity';
import type { HistoryEntry } from '../../src/data/models';
import {
  enqueueProfileDeletionNotice,
  profileDeletionNotices,
} from '../../src/store/profile-deletions';
import { buildBackup, defaultBackupSelection, restoreBackup } from '../../src/data/backup';
import { readProfileFavoritesSnapshot, toggleFavorite } from '../../src/store/favorites';
import type { MediaItem } from '../../src/data/models';

const itemA: MediaItem = {
  id: 'fav-a',
  name: 'Alpha Movie',
  url: 'https://example.com/a',
  kind: 'movie',
};

const itemB: MediaItem = {
  id: 'fav-b',
  name: 'Beta Movie',
  url: 'https://example.com/b',
  kind: 'movie',
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetPinLockoutForTest();
  reloadProfilesRegistry();
});

describe('security PIN lockout & sha256 fallback', () => {
  it('locks PIN verification for 30s after 5 failed attempts and resets on success', () => {
    setAdultPin('1234', { unlock: false });
    for (let i = 0; i < 4; i++) {
      expect(verifyAdultPin('0000')).toBe(false);
      expect(getPinLockoutRemainingSec()).toBe(0);
    }
    expect(verifyAdultPin('0000')).toBe(false);
    expect(getPinLockoutRemainingSec()).toBeGreaterThan(0);
    // While locked, even the correct PIN is rejected.
    expect(verifyAdultPin('1234')).toBe(false);

    resetPinLockoutForTest();
    expect(getPinLockoutRemainingSec()).toBe(0);
    expect(verifyAdultPin('1234')).toBe(true);
    expect(verifyPinSecret('1234', '1234')).toBe(true);
  });

  it('produces valid sha256 hex digest synchronously', () => {
    expect(sha256SyncHex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('account-edit profile_pin & pin_locked guards without adultPin', () => {
  it('requires current profile PIN to change/clear PIN, turn off kids, or switch to PIN-protected profile', async () => {
    const kid = createProfile({ name: 'Kids', kids: true, pin: '4321' });
    const protectedAdult = createProfile({ name: 'Dad', pin: '2468' });

    await expect(
      applyAccountPatch({
        profileId: kid.id,
        profile: { kids: false },
      }),
    ).rejects.toThrow('profile_pin');

    await expect(
      applyAccountPatch({
        profileId: kid.id,
        profile: { pin: '' },
      }),
    ).rejects.toThrow('profile_pin');

    await expect(
      applyAccountPatch({
        activeProfileId: protectedAdult.id,
      }),
    ).rejects.toThrow('profile_pin');

    await applyAccountPatch({
      profileId: kid.id,
      profilePinCurrent: '4321',
      profile: { kids: false },
    });

    await applyAccountPatch({
      activeProfileId: protectedAdult.id,
      profilePinCurrent: '2468',
    });
    expect(activeProfileId.value).toBe(protectedAdult.id);
  });

  it('returns pin_locked after 5 failed adult/profile PIN checks', async () => {
    setAdultPin('9999', { unlock: false });
    const kid = createProfile({ name: 'Kids', kids: true });
    for (let i = 0; i < 5; i++) {
      await applyAccountPatch({
        profileId: kid.id,
        profile: { kids: false },
        adultCurrent: '0000',
      }).catch(() => undefined);
    }
    await expect(
      applyAccountPatch({
        profileId: kid.id,
        profile: { kids: false },
        adultCurrent: '9999',
      }),
    ).rejects.toThrow('pin_locked');
  });
});

describe('profiles reset & preserveExistingPin', () => {
  it('clears all real per-profile storage keys and deletion notices on group switch', () => {
    const keys = [
      'asp4.favorites.v1',
      'asp4.favorites.items.v2',
      'asp4.favorites.tombstones.v1',
      'asp4.history.v1',
      'asp4.seriesProgress.v1',
      'asp4.watch.tombstones.v1',
      'asp4.seriesSkipRanges.v1',
      'asp4.seriesSkipRanges.tombstones.v1',
      'asp4.seriesTracks.v1',
      'asp4.homeCategories.v1',
      'asp4.homeRowOrder.v1',
      'asp4.homeView',
      'asp4.syncCategoryReset.v1',
      'asp4.syncPrefs.v1',
      'asp4.profileDeletions.v1',
    ];
    for (const k of keys) localStorage.setItem(k, '{"test":1}');
    enqueueProfileDeletionNotice({
      profileId: 'p-1',
      profileName: 'Old',
      fromDevice: 'TV',
      revision: 1,
      deletedAt: Date.now(),
    });
    expect(profileDeletionNotices.value.length).toBe(1);

    resetProfilesForGroupSwitch();

    for (const k of keys) {
      expect(localStorage.getItem(k), `expected ${k} to be cleared`).toBeNull();
    }
    expect(profileDeletionNotices.value.length).toBe(0);
  });

  it('keeps existing PIN when preserveExistingPin is true and incoming pin is stripped', () => {
    const p = createProfile({ name: 'Mom', pin: '5555' });
    const pinBefore = p.pin;
    expect(pinBefore).toBeTruthy();

    upsertProfileMetadata(
      { ...p, name: 'Mom Updated', pin: undefined, updatedAt: p.updatedAt + 1000 },
      { force: true, preserveExistingPin: true },
    );
    const updated = profilesRegistry.value.profiles.find((x) => x.id === p.id)!;
    expect(updated.name).toBe('Mom Updated');
    expect(updated.pin).toBe(pinBefore);
  });
});

describe('backup multi-profile restore isolation', () => {
  it('does not leak default profile favorites into another active profile when profiles-sync.json is present', async () => {
    const second = createProfile({ name: 'Second' });
    switchProfile(DEFAULT_PROFILE_ID);
    toggleFavorite('src-1', itemA.id, { item: itemA, sourceName: 'Src' });

    switchProfile(second.id);
    toggleFavorite('src-1', itemB.id, { item: itemB, sourceName: 'Src' });

    // Build backup while `default` is active so root favorites.json holds itemA.
    switchProfile(DEFAULT_PROFILE_ID);
    const sel = defaultBackupSelection();
    sel.favorites = true;
    sel.history = true;
    const archive = await buildBackup(sel);

    // Clear state, recreate second profile (same id), switch to second, and restore.
    const secondId = second.id;
    const secondObj = profilesRegistry.value.profiles.find((p) => p.id === secondId)!;
    localStorage.clear();
    reloadProfilesRegistry();
    upsertProfileMetadata(secondObj, { force: true });
    switchProfile(secondId);

    await restoreBackup(archive);

    const defaultFavIds = readProfileFavoritesSnapshot(DEFAULT_PROFILE_ID).entries.map((e) => e.item.id);
    const secondFavIds = readProfileFavoritesSnapshot(secondId).entries.map((e) => e.item.id);
    expect(defaultFavIds).toContain('fav-a');
    expect(secondFavIds).toContain('fav-b');
    expect(secondFavIds).not.toContain('fav-a');
  });
});

describe('cloud sync local uploads & fresh-TV first join metadata', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('demotes default profile timestamp to 0 without wiping local favorites', () => {
    toggleFavorite('src-1', itemA.id, { item: itemA, sourceName: 'Src' });
    demoteDefaultProfileTimestamp();
    const def = profilesRegistry.value.profiles.find((p) => p.id === DEFAULT_PROFILE_ID)!;
    expect(def.updatedAt).toBe(0);
    expect(readProfileFavoritesSnapshot(DEFAULT_PROFILE_ID).entries.map((e) => e.item.id)).toContain('fav-a');
  });

  it('uploads local edits on an already-synced profile (remoteChanged === false) to revision 2', async () => {
    const p = createProfile({ name: 'Сергей', avatar: 'man' });
    switchProfile(p.id);
    updateProfile(p.id, { avatar: 'rick' });
    toggleFavorite('src-1', itemA.id, { item: itemA, sourceName: 'Src' });
    recordPlay('src-1', itemA);

    const mkBytes = new Uint8Array(32);
    mkBytes.fill(7);
    const masterKey = btoa(String.fromCharCode(...mkBytes));
    localStorage.setItem('asp4.cloud.enabled.v1', '1');
    localStorage.setItem(
      'asp4.cloud.v1',
      JSON.stringify({
        accountId: 'a_test',
        deviceId: 'd_test',
        accessToken: 'tok_test',
        refreshToken: 'ref_test',
        accessExpiresAt: Date.now() + 600_000,
        masterKey,
        recoveryCode: '',
        profiles: {
          [p.id]: { revision: 1, hash: 'old-hash', deleted: false },
        },
      }),
    );

    const putBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u.endsWith('/v1/devices/self')) {
          return new Response(JSON.stringify({ ok: true, active: true }), { status: 200 });
        }
        if (u.endsWith('/v1/sync/manifest')) {
          return new Response(
            JSON.stringify({
              ok: true,
              profiles: [{ id: p.id, revision: 1, deleted: false, updatedAt: 1000 }],
            }),
            { status: 200 },
          );
        }
        if (u.endsWith('/v1/sync/put')) {
          const parsed = JSON.parse(String(init?.body || '{}')) as { items?: Array<Record<string, unknown>> };
          putBodies.push(...(parsed.items || []));
          return new Response(
            JSON.stringify({
              ok: true,
              results: (parsed.items || []).map((it) => ({
                id: it.id,
                status: 'ok',
                revision: Number(it.baseRevision || 0) + 1,
              })),
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );

    await syncCloudNow();
    const uploaded = putBodies.find((it) => it.id === p.id);
    expect(uploaded).toBeTruthy();
    expect(uploaded?.baseRevision).toBe(1);
    const saved = JSON.parse(localStorage.getItem('asp4.cloud.v1') || '{}') as {
      profiles?: Record<string, { revision?: number }>;
    };
    expect(saved.profiles?.[p.id]?.revision).toBe(2);
  });

  it('skips overwriting when remoteChanged === true and remote blob is corrupt/undecryptable', async () => {
    const p = createProfile({ name: 'Сергей', avatar: 'man' });
    switchProfile(p.id);
    toggleFavorite('src-1', itemA.id, { item: itemA, sourceName: 'Src' });

    const mkBytes = new Uint8Array(32);
    mkBytes.fill(9);
    const masterKey = btoa(String.fromCharCode(...mkBytes));
    localStorage.setItem('asp4.cloud.enabled.v1', '1');
    localStorage.setItem(
      'asp4.cloud.v1',
      JSON.stringify({
        accountId: 'a_test',
        deviceId: 'd_test',
        accessToken: 'tok_test',
        refreshToken: 'ref_test',
        accessExpiresAt: Date.now() + 600_000,
        masterKey,
        recoveryCode: '',
        profiles: {
          [p.id]: { revision: 1, hash: 'old-hash', deleted: false },
        },
      }),
    );

    const putBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = String(url);
        if (u.endsWith('/v1/devices/self')) {
          return new Response(JSON.stringify({ ok: true, active: true }), { status: 200 });
        }
        if (u.endsWith('/v1/sync/manifest')) {
          return new Response(
            JSON.stringify({
              ok: true,
              profiles: [{ id: p.id, revision: 2, deleted: false, updatedAt: 2000 }],
            }),
            { status: 200 },
          );
        }
        if (u.endsWith('/v1/sync/get')) {
          return new Response(
            JSON.stringify({
              ok: true,
              profiles: [{ id: p.id, revision: 2, deleted: false, blob: '{"v":1,"c":"invalid"}' }],
            }),
            { status: 200 },
          );
        }
        if (u.endsWith('/v1/sync/put')) {
          const parsed = JSON.parse(String(init?.body || '{}')) as { items?: Array<Record<string, unknown>> };
          putBodies.push(...(parsed.items || []));
          return new Response(JSON.stringify({ ok: true, results: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );

    await syncCloudNow();
    expect(putBodies.find((it) => it.id === p.id)).toBeUndefined();
  });
});

describe('cross-TV resume lookup, source remapping & stale overlay recovery', () => {
  it('matches saved resume entries across different TV sourceIds by itemId, btih, or cardId', () => {
    const movieEntry: HistoryEntry = {
      key: 'tvA_novinki|rutor:1121527:play',
      sourceId: 'tvA_novinki',
      itemId: 'rutor:1121527:play',
      name: 'Diva.2026.WEB-DL.1080p.mkv',
      url: 'http://192.168.1.98:8977/stream?link=magnet:?xt=urn:btih:de21a498453ac0d8ce5114836b946414a035164f',
      kind: 'movie',
      position: 4110,
      duration: 7520,
      updatedAt: 1798908995222,
      btih: 'de21a498453ac0d8ce5114836b946414a035164f',
      cardId: 'movie:дива:2026',
      kpId: '8168841',
    };
    const epEntry: HistoryEntry = {
      key: 'tvA_novinki|sp.torrent.local:file:0',
      sourceId: 'tvA_novinki',
      itemId: 'sp.torrent.local:file:0',
      name: 'Trigger.S04.E01.2026.mkv',
      url: 'http://192.168.1.98:8977/stream?link=magnet:?xt=urn:btih:a77827008e32c74d5bd1dfdffc808d568ea5b7fe',
      kind: 'movie',
      position: 300,
      duration: 3300,
      updatedAt: 1798908081962,
      btih: 'a77827008e32c74d5bd1dfdffc808d568ea5b7fe',
      cardId: 'series:триггер:2026',
      season: 4,
      episode: 1,
    };

    // Match by specific itemId across TVs.
    expect(
      findResumeHistoryEntry([movieEntry], {
        sourceId: 'tvB_novinki',
        wantedId: 'rutor:1121527:play',
        itemId: 'rutor:1121527:play',
      })?.position,
    ).toBe(4110);

    // Match by btih across TVs even with different itemId.
    expect(
      findResumeHistoryEntry([movieEntry], {
        sourceId: 'tvB_novinki',
        wantedId: 'sp.torrent.local:file:0',
        url: 'http://192.168.1.139:8977/stream?link=magnet:?xt=urn:btih:DE21A498453AC0D8CE5114836B946414A035164F',
      })?.position,
    ).toBe(4110);

    // Match by cardId across TVs.
    expect(
      findResumeHistoryEntry([movieEntry], {
        sourceId: 'tvB_novinki',
        cardId: 'movie:дива:2026',
      })?.position,
    ).toBe(4110);

    // Generic `sp.torrent.local:file:0` must NOT falsely match unrelated show.
    expect(
      findResumeHistoryEntry([epEntry], {
        sourceId: 'tvB_novinki',
        wantedId: 'sp.torrent.local:file:0',
        cardId: 'series:другой:2026',
        name: 'Other.S01.E01.mkv',
      }),
    ).toBeUndefined();

    // Episode mismatch must be rejected even with same cardId/btih.
    expect(
      findResumeHistoryEntry([epEntry], {
        sourceId: 'tvB_novinki',
        cardId: 'series:триггер:2026',
        url: epEntry.url,
        name: 'Trigger.S04.E02.2026.mkv',
      }),
    ).toBeUndefined();
  });

  it('remaps synced watch.history sourceId to local novinki:// source on applyProfileSyncPayload', () => {
    const localNovinki = addSource({ name: 'Новинки', type: 'auto', url: 'novinki://' });
    const base = exportProfileSyncPayload(DEFAULT_PROFILE_ID);
    const remote = {
      ...base,
      watch: {
        history: [
          {
            key: 'other_tv_src|rutor:1121527:play',
            sourceId: 'other_tv_src',
            itemId: 'rutor:1121527:play',
            name: 'Diva.2026.mkv',
            url: 'http://192.168.1.98:8977/stream',
            kind: 'movie' as const,
            position: 4110,
            duration: 7520,
            updatedAt: Date.now(),
            cardId: 'movie:дива:2026',
            list: { pageUrl: 'novinki://item/movies/movie%3A%D0%B4%D0%B8%D0%B2%D0%B0%3A2026' },
          },
        ],
        seriesProgress: [],
        tombstones: {},
      },
    };
    applyProfileSyncPayload(remote, 'replace');
    const saved = readProfileWatchSnapshot(DEFAULT_PROFILE_ID).history;
    expect(saved.length).toBe(1);
    expect(saved[0].sourceId).toBe(localNovinki.id);
    expect(saved[0].key).toBe(`${localNovinki.id}|rutor:1121527:play`);
  });

  it('recovers from stale overlay scope in moveFocus when no overlay exists in DOM', () => {
    document.body.innerHTML = '<div data-nav-scope="content"><button data-focusable id="btn1">One</button></div>';
    const btn1 = document.getElementById('btn1')!;
    btn1.getBoundingClientRect = () =>
      ({ top: 10, left: 10, bottom: 50, right: 110, width: 100, height: 40, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect;
    setActiveScope('overlay', { focus: false });
    expect(moveFocus('down')).toBe(true);
    expect(btn1.classList.contains('focused')).toBe(true);
  });

  it('detects device-local/LAN ephemeral torrent stream URLs', () => {
    expect(isLocalEphemeralStreamUrl('http://127.0.0.1:8977/torrent/stream/ep1.mkv?room=abc')).toBe(true);
    expect(isLocalEphemeralStreamUrl('http://192.168.1.98:8977/stream?link=magnet:?xt=urn:btih:de21')).toBe(true);
    expect(isLocalEphemeralStreamUrl('http://10.56.192.232:8977/torrent/stream/01.mkv')).toBe(true);
    expect(isLocalEphemeralStreamUrl('http://localhost:7373/stream/abc')).toBe(true);
    expect(isLocalEphemeralStreamUrl('http://192.168.0.10:8090/stream?play')).toBe(true);
    expect(isLocalEphemeralStreamUrl('https://cdn.example.com/hls/master.m3u8')).toBe(false);
    expect(isLocalEphemeralStreamUrl('https://example.com:8977/torrent/stream/file.mkv')).toBe(false);
    expect(isLocalEphemeralStreamUrl('magnet:?xt=urn:btih:de21a498453ac0d8ce5114836b946414a035164f')).toBe(false);
    expect(isLocalEphemeralStreamUrl(undefined)).toBe(false);
  });

  it('matches synced episode resume by title + season/episode (Tier 5) and never bleeds to another episode', () => {
    const ep3: HistoryEntry = {
      key: 'tvA|sp.torrent.local:file:2',
      sourceId: 'tvA',
      itemId: 'sp.torrent.local:file:2',
      name: 'Tiazhelyi.liuks.S01.E03.2026.WEB-DL.1080p.mkv',
      url: 'http://192.168.1.98:8977/torrent/stream/Tiazhelyi.liuks.S01.E03.mkv',
      kind: 'movie',
      position: 756,
      duration: 3092,
      updatedAt: 1798909400000,
      seriesTitle: 'Тяжёлый люкс',
      season: 1,
      episode: 3,
    };

    expect(
      findResumeHistoryEntry([ep3], {
        sourceId: 'tvB',
        itemId: 'other-release:2',
        seriesTitle: 'Тяжёлый люкс',
        name: 'Tiazhelyi.liuks.S01.E03.2026.720p.mkv',
      })?.position,
    ).toBe(756);

    expect(
      findResumeHistoryEntry([ep3], {
        sourceId: 'tvB',
        itemId: 'other-release:1',
        seriesTitle: 'Тяжёлый люкс',
        name: 'Tiazhelyi.liuks.S01.E01.2026.720p.mkv',
      }),
    ).toBeUndefined();
  });

  it('falls back to synced seriesProgress for matching episode and isolates new profiles', () => {
    const rec = {
      seriesKey: 'kp:12643436',
      kpId: '12643436',
      cardId: 'series:тяжелыйлюкс:2026',
      title: 'Тяжёлый люкс',
      sourceId: 'tvA',
      lastPosition: 756,
      lastDuration: 2669,
      watchedEpisodes: [],
      lastSeason: 1,
      lastEpisode: 3,
      knownLatestNum: 3,
      updatedAt: 1798909400000,
    };
    expect(
      findResumeFromSeriesProgress([rec], {
        seriesTitle: 'Тяжёлый люкс',
        name: 'S01E03.mkv',
        kpId: '12643436',
      }),
    ).toEqual({ position: 756, duration: 2669 });
    expect(
      findResumeFromSeriesProgress([rec], {
        seriesTitle: 'Тяжёлый люкс',
        name: 'S01E02.mkv',
        kpId: '12643436',
      }),
    ).toBeUndefined();

    // New profile starts completely clean with no leaked watch progress.
    recordPlay('src-1', { id: 'ep1', name: 'Show S01E01.mkv', url: 'https://example.com/1.mp4', kind: 'movie' });
    expect(history.value.length).toBeGreaterThan(0);
    const fresh = createProfile({ name: 'Новый' });
    switchProfile(fresh.id);
    expect(history.value.length).toBe(0);
    expect(seriesProgress.value.length).toBe(0);
    expect(watchedShowcaseEntries.value.length).toBe(0);
  });

  it('never collides different torrents sharing sp.torrent.local:file:1 in findResumeHistoryEntry or recordPlay', () => {
    const harry = recordPlay(
      'src_1',
      {
        id: 'sp.torrent.local:file:1',
        name: 'Harry.Potter.S01.E02.Rus.avi',
        url: 'http://192.168.1.98:8977/torrent/stream/hp2.avi?link=magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        kind: 'movie',
        duration: 3765,
      },
      {
        itemId: 'sp.torrent.local:file:1',
        list: {
          cardId: 'series:гаррипоттер:2026',
          seriesTitle: 'Гарри Поттер · S01',
          pageTitle: 'Гарри Поттер · S01',
        },
      },
    );
    expect(harry.position).toBe(0);
    // Simulate watched progress on Harry Potter S01E02.
    const harryWatched: HistoryEntry = { ...harry, position: 1950 };
    history.value = [harryWatched];

    // Opening Tulsa King S04E02 (`sp.torrent.local:file:1`) must NOT offer Harry Potter's resume!
    expect(
      findResumeHistoryEntry(history.value, {
        sourceId: 'src_1',
        wantedId: 'sp.torrent.local:file:1',
        itemId: 'sp.torrent.local:file:1',
        url: 'http://192.168.1.98:8977/torrent/stream/tulsa2.avi?link=magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        cardId: 'series:корольталсы:2026',
        seriesTitle: 'Король Талсы',
        name: 'Tulsa.King.S04E02.WEB-DLRip.avi',
      }),
    ).toBeUndefined();

    // Recording Tulsa King S04E02 must start at position 0 with its own distinct key and cardId!
    const tulsa = recordPlay(
      'src_1',
      {
        id: 'sp.torrent.local:file:1',
        name: 'Tulsa.King.S04E02.WEB-DLRip.avi',
        url: 'http://192.168.1.98:8977/torrent/stream/tulsa2.avi?link=magnet:?xt=urn:btih:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        kind: 'movie',
        duration: 2800,
      },
      {
        itemId: 'sp.torrent.local:file:1',
        list: {
          cardId: 'series:корольталсы:2026',
          seriesTitle: 'Король Талсы',
          pageTitle: 'Король Талсы',
        },
      },
    );
    expect(tulsa.position).toBe(0);
    expect(tulsa.cardId).toBe('series:корольталсы:2026');
    expect(tulsa.key).not.toBe(harry.key);
    expect(history.value.length).toBe(2);
  });
});
