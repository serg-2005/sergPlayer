/**
 * Family Profiles registry and per-profile localStorage namespace helper.
 *
 * The default profile (`id: 'default'`) intentionally maps every storage key
 * straight to its legacy `asp4.*` name so existing TV data and unit/E2E tests
 * work with zero migration risk. Additional profiles live under
 * `asp4.p.<profileId>.<suffix>`.
 */
import { computed, signal } from '@preact/signals';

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

export interface FamilyProfile {
  id: string;
  name: string;
  color: string;
  kids?: boolean;
  pin?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface ProfilesRegistry {
  schema: 1;
  activeId: string;
  askOnStart: boolean;
  profiles: FamilyProfile[];
}

function defaultProfile(now = Date.now()): FamilyProfile {
  return {
    id: DEFAULT_PROFILE_ID,
    name: 'Основной',
    color: PROFILE_COLORS[0],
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
  const digits = raw.replace(/\D+/g, '').slice(0, 4);
  return digits.length === 4 ? digits : undefined;
}

export function sanitizeFamilyProfile(raw: unknown): FamilyProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Partial<FamilyProfile>;
  const id = sanitizeProfileId(obj.id);
  if (!id) return null;
  const name = String(obj.name || '').trim().slice(0, 32) || (id === DEFAULT_PROFILE_ID ? 'Основной' : id);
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
  const pin = sanitizePin(obj.pin);
  if (pin) profile.pin = pin;
  if (typeof obj.deletedAt === 'number' && Number.isFinite(obj.deletedAt) && obj.deletedAt > 0) {
    profile.deletedAt = obj.deletedAt;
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
    return {
      schema: 1,
      activeId,
      askOnStart: parsed.askOnStart === true,
      profiles,
    };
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
  kids?: boolean;
  pin?: string;
}): FamilyProfile {
  const reg = profilesRegistry.value;
  const usedColors = new Set(reg.profiles.filter((p) => !p.deletedAt).map((p) => p.color));
  const fallbackColor = PROFILE_COLORS.find((c) => !usedColors.has(c)) || PROFILE_COLORS[reg.profiles.length % PROFILE_COLORS.length];
  const now = Date.now();
  const profile: FamilyProfile = {
    id: generateProfileId(),
    name: String(input.name || '').trim().slice(0, 32) || 'Профиль',
    color: input.color && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : fallbackColor,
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
  return profile;
}

export function upsertProfileMetadata(incoming: FamilyProfile): FamilyProfile {
  const clean = sanitizeFamilyProfile(incoming);
  if (!clean) return defaultProfile();
  const reg = profilesRegistry.value;
  const idx = reg.profiles.findIndex((p) => p.id === clean.id);
  const nextProfiles = [...reg.profiles];
  let effective: FamilyProfile;
  if (idx >= 0) {
    const existing = nextProfiles[idx];
    if (clean.updatedAt < existing.updatedAt) return existing;
    effective = clean.id === DEFAULT_PROFILE_ID ? { ...clean, deletedAt: undefined } : clean;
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

export function updateProfile(
  id: string,
  patch: Partial<Pick<FamilyProfile, 'name' | 'color' | 'kids' | 'pin'>>,
): void {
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

export function deleteProfile(id: string): boolean {
  if (!id || id === DEFAULT_PROFILE_ID) return false;
  const reg = profilesRegistry.value;
  const alive = reg.profiles.filter((p) => !p.deletedAt);
  if (alive.length <= 1) return false;
  const idx = reg.profiles.findIndex((p) => p.id === id);
  if (idx < 0) return false;

  const wasActive = activeProfileId.value === id;
  if (wasActive) {
    switchProfile(DEFAULT_PROFILE_ID);
  }

  const now = Date.now();
  const nextProfiles = [...profilesRegistry.value.profiles];
  const curIdx = nextProfiles.findIndex((p) => p.id === id);
  if (curIdx >= 0) {
    nextProfiles[curIdx] = { ...nextProfiles[curIdx], deletedAt: now, updatedAt: now };
  }
  const next: ProfilesRegistry = {
    ...profilesRegistry.value,
    profiles: nextProfiles,
  };
  profilesRegistry.value = next;
  persistRegistry(next);
  purgeProfileStorageKeys(id);
  return true;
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
  runAfterSwitch(id, prevId);
  return true;
}

export function setAskProfileOnStart(ask: boolean): void {
  const next: ProfilesRegistry = { ...profilesRegistry.value, askOnStart: Boolean(ask) };
  profilesRegistry.value = next;
  persistRegistry(next);
}

export function reloadProfilesRegistry(): void {
  const prevId = activeProfileId.value;
  const next = loadProfilesRegistry();
  runBeforeSwitch(prevId);
  profilesRegistry.value = next;
  runAfterSwitch(resolveActiveId(next), prevId);
}
