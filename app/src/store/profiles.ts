/**
 * Family Profiles registry and per-profile localStorage namespace helper.
 *
 * The default profile (`id: 'default'`) intentionally maps every storage key
 * straight to its legacy `asp4.*` name so existing TV data and unit/E2E tests
 * work with zero migration risk. Additional profiles live under
 * `asp4.p.<profileId>.<suffix>`.
 */
import { computed, signal } from '@preact/signals';
import { markSyncDirty } from '../data/sync-dirty';
import { t } from '../core/i18n';
import { clearAllProfileDeletionNotices } from './profile-deletions';
import { encodePinSecret, isHashedPin, verifyPinSecret } from './security';

export const PROFILES_REGISTRY_KEY = 'asp4.profiles.v1';
export const DEFAULT_PROFILE_ID = 'default';
export const PROFILE_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
] as const;

export const PROFILE_AVATARS = [
  'man',
  'woman',
  'boy',
  'girl',
  'anime_girl',
  'anime_girl_smile',
  'anime_boy',
  'anime_boy_wave',
  'anime_man',
  'anime_man_hoodie',
  'anime_woman',
  'anime_woman_dark',
  'anime_woman_white',
  'anime_grandfather',
  'anime_grandfather_green',
  'anime_grandmother',
  'anime_grandmother_yellow',
  'grandfather',
  'grandmother',
  'rick',
  'morty',
  'rick_family',
  'sp_cartman',
  'sp_stan',
  'sp_kyle',
  'sp_kenny',
  'sp_wendy',
  'buratino_family',
  'family',
  'couple',
  'line_man',
  'line_woman',
  'line_boy',
  'line_girl',
  'line_grandfather',
  'line_grandmother',
] as const;
export type ProfileAvatar = (typeof PROFILE_AVATARS)[number];

export interface FamilyProfile {
  id: string;
  name: string;
  color: string;
  avatar?: ProfileAvatar;
  kids?: boolean;
  pin?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  /** Device label that deleted the profile (for the notice on other TVs). */
  deletedBy?: string;
  /** Deleted locally while profile had cloud sync disabled (must not reach other TVs). */
  localOnlyDeletion?: boolean;
  /** Timestamp of an explicit "restore" override of a cloud tombstone. */
  restoredAt?: number;
}

export interface ProfilesRegistry {
  schema: 1;
  activeId: string;
  askOnStart: boolean;
  /** Profile selected on launch when askOnStart is off; undefined = keep last active. */
  startupProfileId?: string;
  profiles: FamilyProfile[];
}

function sanitizeProfileAvatar(raw: unknown): ProfileAvatar | undefined {
  return typeof raw === 'string' && (PROFILE_AVATARS as readonly string[]).includes(raw)
    ? (raw as ProfileAvatar)
    : undefined;
}

export function profileAvatar(profile: Pick<FamilyProfile, 'avatar' | 'kids'>): ProfileAvatar {
  return sanitizeProfileAvatar(profile.avatar) || (profile.kids ? 'boy' : 'man');
}

function defaultProfile(now = Date.now()): FamilyProfile {
  return {
    id: DEFAULT_PROFILE_ID,
    name: t('profiles.defaultFamilyName'),
    color: PROFILE_COLORS[0],
    avatar: 'man',
    createdAt: now,
    updatedAt: now,
  };
}

function sanitizeProfileId(raw: unknown): string {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return s.slice(0, 32);
}

function sanitizePin(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (isHashedPin(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D+/g, '').slice(0, 4);
  return digits.length === 4 ? encodePinSecret(digits) : undefined;
}

export function verifyProfilePin(profile: Pick<FamilyProfile, 'pin'>, input: string): boolean {
  return verifyPinSecret(profile.pin, input);
}

export function sanitizeFamilyProfile(raw: unknown): FamilyProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<FamilyProfile>;
  const id = sanitizeProfileId(obj.id);
  if (!id) return null;
  let name = String(obj.name || '').trim().slice(0, 32) || (id === DEFAULT_PROFILE_ID ? t('profiles.defaultFamilyName') : id);
  if (id === DEFAULT_PROFILE_ID && name === 'Основной') name = t('profiles.defaultFamilyName');
  const color =
    typeof obj.color === 'string' && /^#[0-9a-f]{6}$/i.test(obj.color.trim())
      ? obj.color.trim()
      : PROFILE_COLORS[0];
  const now = Date.now();
  const profile: FamilyProfile = {
    id,
    name,
    color,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : now,
  };
  if (obj.kids === true) profile.kids = true;
  profile.avatar = sanitizeProfileAvatar(obj.avatar) || (profile.kids ? 'boy' : 'man');
  const pin = sanitizePin(obj.pin);
  if (pin) profile.pin = pin;
  if (typeof obj.deletedAt === 'number' && Number.isFinite(obj.deletedAt) && obj.deletedAt > 0) {
    profile.deletedAt = obj.deletedAt;
  }
  if (typeof obj.deletedBy === 'string' && obj.deletedBy.trim()) {
    profile.deletedBy = obj.deletedBy.trim().slice(0, 80);
  }
  if (obj.localOnlyDeletion === true) {
    profile.localOnlyDeletion = true;
  }
  if (typeof obj.restoredAt === 'number' && Number.isFinite(obj.restoredAt) && obj.restoredAt > 0) {
    profile.restoredAt = obj.restoredAt;
  }
  return profile;
}

function defaultRegistry(): ProfilesRegistry {
  return {
    schema: 1,
    activeId: DEFAULT_PROFILE_ID,
    askOnStart: false,
    profiles: [defaultProfile()],
  };
}

function loadProfilesRegistry(): ProfilesRegistry {
  try {
    if (typeof localStorage === 'undefined') return defaultRegistry();
    const raw = localStorage.getItem(PROFILES_REGISTRY_KEY);
    if (!raw) return defaultRegistry();
    const parsed = JSON.parse(raw) as Partial<ProfilesRegistry> | null;
    if (!parsed || typeof parsed !== 'object') return defaultRegistry();
    const seen = new Set<string>();
    const profiles: FamilyProfile[] = [];
    const rawDefault = (
      Array.isArray(parsed.profiles)
        ? parsed.profiles.find(
            (entry) =>
              entry && typeof entry === 'object' && (entry as { id?: unknown }).id === DEFAULT_PROFILE_ID,
          )
        : undefined
    ) as { name?: unknown } | undefined;
    const hadOldDefaultName =
      !rawDefault || String(rawDefault.name || '').trim() === '' || String(rawDefault.name || '').trim() === 'Основной';
    const hadPlainPin =
      Array.isArray(parsed.profiles) &&
      parsed.profiles.some(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          typeof (entry as { pin?: unknown }).pin === 'string' &&
          /^\d{4}$/.test(String((entry as { pin?: unknown }).pin).trim()),
      );
    if (Array.isArray(parsed.profiles)) {
      for (const entry of parsed.profiles) {
        const clean = sanitizeFamilyProfile(entry);
        if (!clean || seen.has(clean.id)) continue;
        seen.add(clean.id);
        profiles.push(clean);
      }
    }
    if (!profiles.some((p) => p.id === DEFAULT_PROFILE_ID)) {
      profiles.unshift(defaultProfile());
    }
    const activeAlive = profiles.filter((p) => !p.deletedAt);
    const requestedActive = sanitizeProfileId(parsed.activeId);
    const activeId = activeAlive.some((p) => p.id === requestedActive)
      ? requestedActive
      : activeAlive[0]?.id || DEFAULT_PROFILE_ID;
    const requestedStartup = sanitizeProfileId(parsed.startupProfileId);
    const startupProfileId = requestedStartup && activeAlive.some((p) => p.id === requestedStartup)
      ? requestedStartup
      : undefined;
    const reg: ProfilesRegistry = {
      schema: 1,
      activeId,
      askOnStart: parsed.askOnStart === true,
      ...(startupProfileId ? { startupProfileId } : {}),
      profiles,
    };
    if (hadOldDefaultName || hadPlainPin) {
      const def = profiles.find((p) => p.id === DEFAULT_PROFILE_ID);
      if (hadOldDefaultName && def) {
        const wasNamedOld = String(rawDefault?.name || '').trim() === 'Основной';
        if (wasNamedOld) {
          def.name = t('profiles.defaultFamilyName');
          def.updatedAt = Date.now();
        }
        persistRegistry(reg);
        if (wasNamedOld) markSyncDirty();
      } else if (hadPlainPin) {
        persistRegistry(reg);
      }
    }
    return reg;
  } catch {
    return defaultRegistry();
  }
}

function persistRegistry(reg: ProfilesRegistry): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PROFILES_REGISTRY_KEY, JSON.stringify(reg));
  } catch {
    /* quota / private mode */
  }
}

export const profilesRegistry = signal<ProfilesRegistry>(loadProfilesRegistry());

function resolveActiveId(reg: ProfilesRegistry): string {
  const alive = reg.profiles.filter((p) => !p.deletedAt);
  if (alive.some((p) => p.id === reg.activeId)) return reg.activeId;
  return alive[0]?.id || DEFAULT_PROFILE_ID;
}

export const activeProfiles = computed<FamilyProfile[]>(() =>
  profilesRegistry.value.profiles.filter((p) => !p.deletedAt),
);

export const activeProfileId = computed<string>(() => resolveActiveId(profilesRegistry.value));

export const activeProfile = computed<FamilyProfile>(() => {
  const id = activeProfileId.value;
  return activeProfiles.value.find((p) => p.id === id) || defaultProfile();
});

/**
 * Resolves a localStorage key scoped to `profileId`.
 * The default profile preserves the original `asp4.*` keys verbatim.
 */
export function profileStorageKey(baseKey: string, profileId?: string): string {
  const id = profileId ? sanitizeProfileId(profileId) : activeProfileId.value;
  if (!id || id === DEFAULT_PROFILE_ID) return baseKey;
  const suffix = baseKey.replace(/^asp4\./, '');
  return `asp4.p.${id}.${suffix}`;
}

function notifyAccountChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('asp4-account-changed'));
  } catch {
    /* ignore */
  }
}

type BeforeSwitchHook = (prevProfileId: string) => void;
type AfterSwitchHook = (newProfileId: string, prevProfileId: string) => void;

const beforeSwitchHooks = new Set<BeforeSwitchHook>();
const afterSwitchHooks = new Set<AfterSwitchHook>();

export function onBeforeProfileSwitch(fn: BeforeSwitchHook): () => void {
  beforeSwitchHooks.add(fn);
  return () => beforeSwitchHooks.delete(fn);
}

export function onProfileSwitch(fn: AfterSwitchHook): () => void {
  afterSwitchHooks.add(fn);
  return () => afterSwitchHooks.delete(fn);
}

function runBeforeSwitch(prevId: string): void {
  for (const fn of beforeSwitchHooks) {
    try {
      fn(prevId);
    } catch {
      /* isolate hook errors */
    }
  }
}

function runAfterSwitch(nextId: string, prevId: string): void {
  for (const fn of afterSwitchHooks) {
    try {
      fn(nextId, prevId);
    } catch {
      /* isolate hook errors */
    }
  }
}

function generateProfileId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `u_${ts}${rand}`.slice(0, 16);
}

export function createProfile(input: {
  name: string;
  color?: string;
  avatar?: ProfileAvatar;
  kids?: boolean;
  pin?: string;
}): FamilyProfile {
  markSyncDirty();
  const reg = profilesRegistry.value;
  const usedColors = new Set(reg.profiles.filter((p) => !p.deletedAt).map((p) => p.color));
  const fallbackColor = PROFILE_COLORS.find((c) => !usedColors.has(c)) || PROFILE_COLORS[reg.profiles.length % PROFILE_COLORS.length];
  const now = Date.now();
  const profile: FamilyProfile = {
    id: generateProfileId(),
    name: String(input.name || '').trim().slice(0, 32) || t('profiles.fallbackName'),
    color: input.color && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : fallbackColor,
    avatar: sanitizeProfileAvatar(input.avatar) || (input.kids ? 'boy' : 'man'),
    createdAt: now,
    updatedAt: now,
  };
  if (input.kids) profile.kids = true;
  const pin = sanitizePin(input.pin);
  if (pin) profile.pin = pin;

  const next: ProfilesRegistry = {
    ...reg,
    profiles: [...reg.profiles, profile],
  };
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
  return profile;
}

export function upsertProfileMetadata(
  incoming: FamilyProfile,
  options?: { force?: boolean; preserveExistingPin?: boolean },
): FamilyProfile {
  const clean = sanitizeFamilyProfile(incoming);
  if (!clean) return defaultProfile();
  const reg = profilesRegistry.value;
  const idx = reg.profiles.findIndex((p) => p.id === clean.id);
  const nextProfiles = [...reg.profiles];
  let effective: FamilyProfile;
  if (idx >= 0) {
    const existing = nextProfiles[idx];
    if (!options?.force && clean.updatedAt < existing.updatedAt) return existing;
    effective = clean.id === DEFAULT_PROFILE_ID ? { ...clean, deletedAt: undefined } : clean;
    if (options?.preserveExistingPin && clean.pin === undefined && existing.pin) {
      effective = { ...effective, pin: existing.pin };
    }
    nextProfiles[idx] = effective;
  } else {
    effective = clean;
    nextProfiles.push(clean);
  }
  const next: ProfilesRegistry = { ...reg, profiles: nextProfiles };
  const prevActive = activeProfileId.value;
  const nextActive = resolveActiveId(next);
  if (nextActive !== prevActive) runBeforeSwitch(prevActive);
  profilesRegistry.value = next;
  persistRegistry(next);
  if (nextActive !== prevActive) runAfterSwitch(nextActive, prevActive);
  return effective;
}

/**
 * Lowers the default profile metadata timestamp to 0 when a fresh device joins
 * an existing family cloud group for the first time, so the group's name/avatar
 * wins without wiping any local favorites or history.
 */
export function demoteDefaultProfileTimestamp(): void {
  const reg = profilesRegistry.value;
  const idx = reg.profiles.findIndex((p) => p.id === DEFAULT_PROFILE_ID);
  if (idx < 0) return;
  const existing = reg.profiles[idx];
  if (existing.updatedAt === 0) return;
  const nextProfiles = [...reg.profiles];
  nextProfiles[idx] = { ...existing, updatedAt: 0 };
  const next: ProfilesRegistry = { ...reg, profiles: nextProfiles };
  profilesRegistry.value = next;
  persistRegistry(next);
}

/**
 * Clean switch to a different family cloud group: removes synced non-default
 * profiles and resets default metadata timestamp to 0 so the incoming group's
 * default profile wins cleanly instead of being overwritten by local data.
 */
export function resetProfilesForGroupSwitch(): void {
  const prevId = activeProfileId.value;
  runBeforeSwitch(prevId);
  const reg = profilesRegistry.value;
  for (const p of reg.profiles) {
    if (p.id !== DEFAULT_PROFILE_ID) purgeProfileStorageKeys(p.id);
  }
  // Clear default profile's per-profile storage keys so previous group's data doesn't leak.
  try {
    if (typeof localStorage !== 'undefined') {
      for (const k of [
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
      ]) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    /* ignore */
  }
  clearAllProfileDeletionNotices();
  const freshDefault: FamilyProfile = {
    ...defaultProfile(0),
    createdAt: 0,
    updatedAt: 0,
  };
  const next: ProfilesRegistry = {
    schema: 1,
    activeId: DEFAULT_PROFILE_ID,
    askOnStart: false,
    profiles: [freshDefault],
  };
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
  runAfterSwitch(DEFAULT_PROFILE_ID, prevId);
}

export function updateProfile(
  id: string,
  patch: Partial<Pick<FamilyProfile, 'name' | 'color' | 'avatar' | 'kids' | 'pin'>>,
): void {
  markSyncDirty();
  const reg = profilesRegistry.value;
  const idx = reg.profiles.findIndex((p) => p.id === id);
  if (idx < 0) return;
  const current = reg.profiles[idx];
  const updated: FamilyProfile = {
    ...current,
    updatedAt: Date.now(),
  };
  if (patch.name !== undefined) {
    const trimmed = String(patch.name).trim().slice(0, 32);
    if (trimmed) updated.name = trimmed;
  }
  if (patch.color !== undefined && /^#[0-9a-f]{6}$/i.test(patch.color)) {
    updated.color = patch.color;
  }
  if (patch.avatar !== undefined) {
    const avatar = sanitizeProfileAvatar(patch.avatar);
    if (avatar) updated.avatar = avatar;
  }
  if (patch.kids !== undefined) {
    if (patch.kids) updated.kids = true;
    else delete updated.kids;
  }
  if ('pin' in patch) {
    const pin = sanitizePin(patch.pin);
    if (pin) updated.pin = pin;
    else delete updated.pin;
  }
  const nextProfiles = [...reg.profiles];
  nextProfiles[idx] = updated;
  const next: ProfilesRegistry = { ...reg, profiles: nextProfiles };
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
}

function purgeProfileStorageKeys(id: string): void {
  if (!id || id === DEFAULT_PROFILE_ID) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const prefix = `asp4.p.${id}.`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) toRemove.push(k);
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

export function deleteProfile(
  id: string,
  options?: { localOnly?: boolean; deletedBy?: string },
): boolean {
  markSyncDirty();
  if (!id || id === DEFAULT_PROFILE_ID) return false;
  const reg = profilesRegistry.value;
  const alive = reg.profiles.filter((p) => !p.deletedAt);
  if (alive.length <= 1) return false;
  const idx = reg.profiles.findIndex((p) => p.id === id && !p.deletedAt);
  if (idx < 0) return false;

  const wasActive = activeProfileId.value === id;
  if (wasActive) {
    switchProfile(DEFAULT_PROFILE_ID);
  }

  const now = Date.now();
  const nextProfiles = [...profilesRegistry.value.profiles];
  const curIdx = nextProfiles.findIndex((p) => p.id === id && !p.deletedAt);
  if (curIdx >= 0) {
    const current = nextProfiles[curIdx];
    const tombstone: FamilyProfile = {
      id: current.id,
      name: current.name,
      color: current.color,
      createdAt: current.createdAt,
      updatedAt: now,
      deletedAt: now,
    };
    if (options?.localOnly) tombstone.localOnlyDeletion = true;
    if (options?.deletedBy && options.deletedBy.trim()) tombstone.deletedBy = options.deletedBy.trim().slice(0, 80);
    nextProfiles[curIdx] = tombstone;
  }
  const next: ProfilesRegistry = {
    ...profilesRegistry.value,
    profiles: nextProfiles,
    ...(profilesRegistry.value.startupProfileId === id ? { startupProfileId: undefined } : {}),
  };
  if (!next.startupProfileId) delete next.startupProfileId;
  profilesRegistry.value = next;
  persistRegistry(next);
  purgeProfileStorageKeys(id);
  notifyAccountChanged();
  return true;
}

/** Marks an active profile so its next sync re-uploads it over a remote cloud tombstone. */
export function markProfileRestoreRequested(id: string, minTimestamp = 0): void {
  const reg = profilesRegistry.value;
  const idx = reg.profiles.findIndex((p) => p.id === id && !p.deletedAt);
  if (idx < 0) return;
  const nextProfiles = [...reg.profiles];
  const existing = nextProfiles[idx];
  const now = Math.max(Date.now(), existing.updatedAt + 1, minTimestamp);
  const updated: FamilyProfile = { ...existing, updatedAt: now, restoredAt: now };
  delete updated.localOnlyDeletion;
  delete updated.deletedBy;
  nextProfiles[idx] = updated;
  const next: ProfilesRegistry = { ...reg, profiles: nextProfiles };
  profilesRegistry.value = next;
  persistRegistry(next);
  markSyncDirty();
  notifyAccountChanged();
}

export function switchProfile(id: string): boolean {
  const reg = profilesRegistry.value;
  const target = reg.profiles.find((p) => p.id === id && !p.deletedAt);
  if (!target) return false;
  const prevId = activeProfileId.value;
  if (prevId === id) return true;
  runBeforeSwitch(prevId);
  const next: ProfilesRegistry = { ...reg, activeId: id };
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
  runAfterSwitch(id, prevId);
  return true;
}

export function setStartupProfile(id: string | undefined): void {
  const reg = profilesRegistry.value;
  const alive = reg.profiles.some((p) => p.id === id && !p.deletedAt);
  const next: ProfilesRegistry = { ...reg };
  if (id && alive) next.startupProfileId = id;
  else delete next.startupProfileId;
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
}

export function setAskProfileOnStart(ask: boolean): void {
  const next: ProfilesRegistry = { ...profilesRegistry.value, askOnStart: Boolean(ask) };
  profilesRegistry.value = next;
  persistRegistry(next);
  notifyAccountChanged();
}

export function reloadProfilesRegistry(): void {
  const prevId = activeProfileId.value;
  const next = loadProfilesRegistry();
  runBeforeSwitch(prevId);
  profilesRegistry.value = next;
  runAfterSwitch(resolveActiveId(next), prevId);
}
