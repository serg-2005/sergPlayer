/** Pending "removed from family group" notice shown on a device removed by another device. */
import { signal } from '@preact/signals';

export interface DeviceRemovalNotice {
  fromDevice: string;
  at: number;
}

const NOTICE_KEY = 'asp4.cloud.removalNotice.v1';

function loadNotice(): DeviceRemovalNotice | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(NOTICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceRemovalNotice> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      fromDevice: typeof parsed.fromDevice === 'string' ? parsed.fromDevice.slice(0, 80) : '',
      at: typeof parsed.at === 'number' && Number.isFinite(parsed.at) ? parsed.at : Date.now(),
    };
  } catch {
    return null;
  }
}

function persistNotice(notice: DeviceRemovalNotice | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!notice) localStorage.removeItem(NOTICE_KEY);
    else localStorage.setItem(NOTICE_KEY, JSON.stringify(notice));
  } catch {
    /* ignore */
  }
}

export const deviceRemovalNotice = signal<DeviceRemovalNotice | null>(loadNotice());

export function showDeviceRemovalNotice(fromDevice: string): void {
  const name = String(fromDevice || '').trim().slice(0, 80);
  const prev = deviceRemovalNotice.value;
  const notice: DeviceRemovalNotice = {
    fromDevice: name,
    at: prev && prev.fromDevice === name ? prev.at : Date.now(),
  };
  persistNotice(notice);
  deviceRemovalNotice.value = notice;
}

export function clearDeviceRemovalNotice(): void {
  persistNotice(null);
  if (deviceRemovalNotice.value) deviceRemovalNotice.value = null;
}
