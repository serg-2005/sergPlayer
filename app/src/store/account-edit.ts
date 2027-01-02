/** Snapshot/apply bridge shared by the TV account editor and the phone page. */
import { cloudStatus, cloudSyncBusy, disableCloudSync, enableCloudSync } from '../data/cloud-sync';
import {
  PROFILE_AVATARS,
  activeProfileId,
  activeProfiles,
  createProfile,
  profileAvatar,
  profilesRegistry,
  setAskProfileOnStart,
  setStartupProfile,
  switchProfile,
  updateProfile,
  verifyProfilePin,
  type FamilyProfile,
  type ProfileAvatar,
} from './profiles';
import { readSyncPrefs, writeSyncPrefs, type ProfileSyncPrefs } from './sync-prefs';
import {
  DEFAULT_ROW_ORDER,
  PRESET_CATEGORIES,
  listVitrineRows,
  readCategoriesConfig,
  readViewMode,
  writeCategoriesConfig,
} from './vitrine';
import { getAdultPin, getPinLockoutRemainingSec, hasAdultPin, setAdultPin, verifyAdultPin } from './security';

export interface AccountRowSnapshot {
  id: string;
  label: string;
  visible: boolean;
  custom: boolean;
}

export interface AccountProfileSnapshot {
  id: string;
  name: string;
  color: string;
  avatar: ProfileAvatar;
  kids: boolean;
  hasPin: boolean;
  syncPrefs: ProfileSyncPrefs;
  vitrine: AccountRowSnapshot[];
  viewMode: 'grid' | 'list';
}

export interface AccountEditResult {
  id?: string;
  ok: boolean;
  error?: string;
}

export interface AccountSnapshot {
  version: 1;
  activeProfileId: string;
  askOnStart: boolean;
  startupProfileId?: string;
  hasAdultPin: boolean;
  profiles: AccountProfileSnapshot[];
  cloud: {
    enabled: boolean;
    configured: boolean;
    accountId: string;
    lastSyncAt?: number;
    lastError?: string;
    busy: boolean;
  };
  lastEdit?: AccountEditResult;
}

export interface AccountEditPatch {
  editId?: string;
  adultCurrent?: string;
  /** Required when no adult PIN is set and changing/clearing a protected profile's PIN or kids flag. */
  profilePinCurrent?: string;
  profileId?: string;
  profile?: {
    name?: string;
    color?: string;
    avatar?: ProfileAvatar;
    kids?: boolean;
    /** 4 digits to set, empty string/null to remove, omitted to keep. */
    pin?: string | null;
  };
  syncPrefs?: Partial<ProfileSyncPrefs>;
  /** Visible vitrine row ids in desired order; omitted rows become hidden. */
  vitrineOrder?: string[];
  adultPin?: string | null;
  cloudEnabled?: boolean;
  askOnStart?: boolean;
  startupProfileId?: string | null;
  activeProfileId?: string;
  /** Phone page can add a new profile. */
  addProfileName?: string;
}

function profileSnapshot(p: FamilyProfile): AccountProfileSnapshot {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    avatar: profileAvatar(p),
    kids: Boolean(p.kids),
    hasPin: Boolean(p.pin),
    syncPrefs: readSyncPrefs(p.id),
    vitrine: listVitrineRows(p.id).map((row) => ({
      id: row.id,
      label: row.label,
      visible: row.visible,
      custom: row.custom,
    })),
    viewMode: readViewMode(p.id),
  };
}

export function buildAccountSnapshot(lastEdit?: AccountEditResult): AccountSnapshot {
  const cloud = cloudStatus.value;
  return {
    version: 1,
    activeProfileId: activeProfileId.value,
    askOnStart: profilesRegistry.value.askOnStart,
    ...(profilesRegistry.value.startupProfileId ? { startupProfileId: profilesRegistry.value.startupProfileId } : {}),
    hasAdultPin: hasAdultPin(),
    profiles: activeProfiles.value.map(profileSnapshot),
    cloud: {
      enabled: cloud.enabled,
      configured: cloud.configured,
      accountId: cloud.accountId,
      lastSyncAt: cloud.lastSyncAt,
      lastError: cloud.lastError,
      busy: cloudSyncBusy.value,
    },
    ...(lastEdit ? { lastEdit } : {}),
  };
}

function knownVitrineIds(profileId: string): Set<string> {
  const cfg = readCategoriesConfig(profileId);
  const ids = new Set<string>();
  for (const id of DEFAULT_ROW_ORDER) ids.add(id);
  for (const p of PRESET_CATEGORIES) ids.add(p.id);
  for (const c of cfg.custom) ids.add(c.id);
  return ids;
}

function applyVitrineOrder(profileId: string, visibleOrder: string[]): void {
  const cfg = readCategoriesConfig(profileId);
  const known = knownVitrineIds(profileId);
  const order: string[] = [];
  for (const id of visibleOrder) {
    if (typeof id === 'string' && known.has(id) && !order.includes(id)) order.push(id);
  }
  const hidden = DEFAULT_ROW_ORDER.filter((id) => !order.includes(id));
  writeCategoriesConfig({ ...cfg, order, hidden, custom: cfg.custom, updatedAt: Date.now() }, profileId);
}

function requireAdult(patch: AccountEditPatch): void {
  const saved = getAdultPin();
  if (!saved) return;
  if (getPinLockoutRemainingSec() > 0) throw new Error('pin_locked');
  if (!patch.adultCurrent || !verifyAdultPin(patch.adultCurrent)) {
    throw new Error('adult_pin');
  }
}

/** Applies a patch coming from the phone page (or the TV dialog). Throws Error('adult_pin') on PIN mismatch. */
export async function applyAccountPatch(patch: AccountEditPatch): Promise<void> {
  if (!patch || typeof patch !== 'object') throw new Error('bad_patch');
  const touchesData =
    patch.profile !== undefined ||
    patch.syncPrefs !== undefined ||
    patch.vitrineOrder !== undefined ||
    patch.cloudEnabled !== undefined ||
    patch.askOnStart !== undefined ||
    patch.startupProfileId !== undefined ||
    patch.activeProfileId !== undefined ||
    patch.addProfileName !== undefined ||
    patch.adultPin !== undefined ||
    patch.profileId !== undefined;
  if (touchesData || hasAdultPin()) requireAdult(patch);

  if (patch.addProfileName !== undefined) {
    const name = String(patch.addProfileName || '').trim().slice(0, 32);
    if (!name) throw new Error('bad_name');
    const created = createProfile({ name });
    switchProfile(created.id);
  }

  const targetProfileId = patch.profileId || activeProfileId.value;
  const target = activeProfiles.value.find((p) => p.id === targetProfileId);
  if (patch.profile !== undefined) {
    if (!target) throw new Error('profile_not_found');
    const p = patch.profile;
    const patchFields: Partial<Pick<FamilyProfile, 'name' | 'color' | 'avatar' | 'kids' | 'pin'>> = {};
    if (p.name !== undefined) {
      const name = String(p.name).trim().slice(0, 32);
      if (!name) throw new Error('bad_name');
      patchFields.name = name;
    }
    if (p.color !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(String(p.color))) throw new Error('bad_color');
      patchFields.color = String(p.color);
    }
    if (p.avatar !== undefined) {
      if (!(PROFILE_AVATARS as readonly string[]).includes(String(p.avatar))) throw new Error('bad_avatar');
      patchFields.avatar = p.avatar as ProfileAvatar;
    }
    if (p.kids !== undefined) {
      if (!hasAdultPin() && target.pin && target.kids && !p.kids) {
        if (getPinLockoutRemainingSec() > 0) throw new Error('pin_locked');
        if (!patch.profilePinCurrent || !verifyProfilePin(target, patch.profilePinCurrent)) {
          throw new Error('profile_pin');
        }
      }
      patchFields.kids = Boolean(p.kids);
    }
    if (p.pin !== undefined) {
      if (!hasAdultPin() && target.pin) {
        if (getPinLockoutRemainingSec() > 0) throw new Error('pin_locked');
        if (!patch.profilePinCurrent || !verifyProfilePin(target, patch.profilePinCurrent)) {
          throw new Error('profile_pin');
        }
      }
      if (p.pin === null || p.pin === '') patchFields.pin = undefined;
      else if (/^\d{4}$/.test(String(p.pin))) patchFields.pin = String(p.pin);
      else throw new Error('bad_pin');
    }
    if (Object.keys(patchFields).length) updateProfile(target.id, patchFields);
  }

  if (patch.syncPrefs !== undefined) {
    if (!target) throw new Error('profile_not_found');
    const prev = readSyncPrefs(target.id);
    const next: ProfileSyncPrefs = { ...prev };
    for (const key of ['enabled', 'favorites', 'watch', 'skip', 'tracks', 'vitrine'] as const) {
      if (patch.syncPrefs[key] !== undefined) next[key] = Boolean(patch.syncPrefs[key]);
    }
    writeSyncPrefs(next, target.id);
  }

  if (patch.vitrineOrder !== undefined) {
    if (!target) throw new Error('profile_not_found');
    if (!Array.isArray(patch.vitrineOrder)) throw new Error('bad_vitrine');
    applyVitrineOrder(target.id, patch.vitrineOrder);
  }

  if (patch.askOnStart !== undefined) {
    setAskProfileOnStart(Boolean(patch.askOnStart));
  }

  if (patch.startupProfileId !== undefined) {
    const startupId = patch.startupProfileId === null || patch.startupProfileId === ''
      ? undefined
      : String(patch.startupProfileId);
    if (startupId && !activeProfiles.value.some((p) => p.id === startupId)) throw new Error('profile_not_found');
    setStartupProfile(startupId);
  }

  if (patch.activeProfileId !== undefined && patch.activeProfileId !== activeProfileId.value) {
    const dest = activeProfiles.value.find((p) => p.id === String(patch.activeProfileId));
    if (dest && dest.pin && !hasAdultPin()) {
      if (getPinLockoutRemainingSec() > 0) throw new Error('pin_locked');
      if (!patch.profilePinCurrent || !verifyProfilePin(dest, patch.profilePinCurrent)) {
        throw new Error('profile_pin');
      }
    }
    switchProfile(String(patch.activeProfileId));
  }

  if (patch.adultPin !== undefined) {
    if (patch.adultPin === null || patch.adultPin === '') {
      setAdultPin(undefined);
    } else {
      const pin = String(patch.adultPin);
      if (!/^\d{4}$/.test(pin)) throw new Error('bad_pin');
      // Setting adult PIN from phone must not unlock the TV session.
      setAdultPin(pin, { unlock: false });
    }
  }

  if (patch.cloudEnabled !== undefined) {
    if (patch.cloudEnabled) {
      const currentPrefs = readSyncPrefs(targetProfileId);
      if (!currentPrefs.enabled) writeSyncPrefs({ ...currentPrefs, enabled: true }, targetProfileId);
      await enableCloudSync();
    } else {
      disableCloudSync();
    }
  }
}
