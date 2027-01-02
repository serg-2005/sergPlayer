/** Pending cloud-deletion notices shown on TVs where the deleted profile is active or startup. */
import { signal } from '@preact/signals';

export interface PendingProfileDeletion {
  noticeId: string;
  profileId: string;
  profileName: string;
  fromDevice: string;
  revision: number;
  deletedAt: number;
}

const NOTICES_KEY = 'asp4.profileDeletions.v1';

function sanitizeNotice(raw: unknown): PendingProfileDeletion | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<PendingProfileDeletion>;
  if (typeof obj.profileId !== 'string' || !obj.profileId) return null;
  const noticeId = typeof obj.noticeId === 'string' && obj.noticeId ? obj.noticeId : '';
  if (!noticeId) return null;
  return {
    noticeId,
    profileId: obj.profileId,
    profileName: typeof obj.profileName === 'string' && obj.profileName ? obj.profileName : obj.profileId,
    fromDevice: typeof obj.fromDevice === 'string' ? obj.fromDevice : '',
    revision: typeof obj.revision === 'number' && Number.isFinite(obj.revision) ? obj.revision : 0,
    deletedAt: typeof obj.deletedAt === 'number' && Number.isFinite(obj.deletedAt) ? obj.deletedAt : 0,
  };
}

function loadNotices(): PendingProfileDeletion[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(NOTICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: PendingProfileDeletion[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const clean = sanitizeNotice(item);
      if (!clean || seen.has(clean.noticeId)) continue;
      seen.add(clean.noticeId);
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

function persistNotices(list: PendingProfileDeletion[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!list.length) localStorage.removeItem(NOTICES_KEY);
    else localStorage.setItem(NOTICES_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export const profileDeletionNotices = signal<PendingProfileDeletion[]>(loadNotices());

export function enqueueProfileDeletionNotice(
  input: Omit<PendingProfileDeletion, 'noticeId'>,
): PendingProfileDeletion {
  const noticeId = `${input.profileId}:${input.revision}:${input.deletedAt}`;
  const kept = profileDeletionNotices.value.filter(
    (n) => n.noticeId !== noticeId && n.profileId !== input.profileId,
  );
  const notice: PendingProfileDeletion = { ...input, noticeId };
  const next = [...kept, notice];
  profileDeletionNotices.value = next;
  persistNotices(next);
  return notice;
}

export function removeProfileDeletionNotice(noticeId: string): void {
  const next = profileDeletionNotices.value.filter((n) => n.noticeId !== noticeId);
  if (next.length === profileDeletionNotices.value.length) return;
  profileDeletionNotices.value = next;
  persistNotices(next);
}

export function clearAllProfileDeletionNotices(): void {
  profileDeletionNotices.value = [];
  persistNotices([]);
}

export function hasPendingProfileDeletion(profileId: string): boolean {
  return profileDeletionNotices.value.some((n) => n.profileId === profileId);
}
