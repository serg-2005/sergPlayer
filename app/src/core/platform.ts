import { signal } from '@preact/signals';
import { sha256SyncHex } from '../store/security';

export interface WebOSDeviceInfo {
  modelName?: string;
  version?: string;
  sdkVersion?: string;
  firmwareVersion?: string;
  uhd?: boolean;
  hdr10?: boolean;
  dolbyVision?: boolean;
}

export interface PlatformInfo {
  isWebOS: boolean;
  isTizen: boolean;
  isAndroid: boolean;
  webOSVersion: string;
  modelName?: string;
  capabilities?: string[];
  screen: string;
  userAgent: string;
}

export const webOSDeviceInfo = signal<WebOSDeviceInfo | null>(null);
let deviceInfoPromise: Promise<WebOSDeviceInfo | null> | null = null;
let deviceInfoRetryAt = 0;

export function fetchWebOSDeviceInfo(): Promise<WebOSDeviceInfo | null> {
  if (webOSDeviceInfo.value) return Promise.resolve(webOSDeviceInfo.value);
  if (deviceInfoPromise) return deviceInfoPromise;
  if (deviceInfoRetryAt && Date.now() < deviceInfoRetryAt) return Promise.resolve(null);

  const w = window as unknown as {
    webOS?: {
      deviceInfo?: (cb: (info: WebOSDeviceInfo) => void) => void;
      service?: {
        request?: (
          uri: string,
          opts: {
            method?: string;
            parameters?: Record<string, unknown>;
            onSuccess?: (res: Record<string, unknown>) => void;
            onFailure?: () => void;
          },
        ) => void;
      };
    };
    PalmServiceBridge?: new () => {
      call: (uri: string, payload: string) => void;
      onservicecallback: (raw: string) => void;
    };
  };

  deviceInfoPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (info: WebOSDeviceInfo | null) => {
      if (settled) return;
      settled = true;
      if (info && (info.modelName || info.version || info.sdkVersion || info.uhd || info.hdr10 || info.dolbyVision)) {
        webOSDeviceInfo.value = info;
      } else {
        deviceInfoRetryAt = Date.now() + 10_000;
      }
      deviceInfoPromise = null;
      resolve(webOSDeviceInfo.value);
    };

    const timer = window.setTimeout(() => finish(null), 3000);
    const done = (info: WebOSDeviceInfo | null) => {
      window.clearTimeout(timer);
      finish(info);
    };

    if (typeof w.webOS?.deviceInfo === 'function') {
      try {
        w.webOS.deviceInfo((info) => done(info || null));
        return;
      } catch {
        /* fall through to Luna systemproperty */
      }
    }

    const keys = ['modelName', 'firmwareVersion', 'sdkVersion', 'UHD'];
    const mapLuna = (res: Record<string, unknown> | null): WebOSDeviceInfo | null => {
      if (!res) return null;
      return {
        modelName: typeof res.modelName === 'string' ? res.modelName : undefined,
        version: typeof res.sdkVersion === 'string' ? res.sdkVersion : typeof res.firmwareVersion === 'string' ? res.firmwareVersion : undefined,
        sdkVersion: typeof res.sdkVersion === 'string' ? res.sdkVersion : undefined,
        firmwareVersion: typeof res.firmwareVersion === 'string' ? res.firmwareVersion : undefined,
        uhd: res.UHD === 'true' || res.UHD === true,
      };
    };

    if (typeof w.webOS?.service?.request === 'function') {
      try {
        w.webOS.service.request('luna://com.webos.service.tv.systemproperty', {
          method: 'getSystemInfo',
          parameters: { keys },
          onSuccess: (res) => done(mapLuna(res)),
          onFailure: () => done(null),
        });
        return;
      } catch {
        /* fall through */
      }
    }

    if (typeof w.PalmServiceBridge === 'function') {
      try {
        const bridge = new w.PalmServiceBridge();
        bridge.onservicecallback = (raw: string) => {
          try {
            done(mapLuna(JSON.parse(raw) as Record<string, unknown>));
          } catch {
            done(null);
          }
        };
        bridge.call('luna://com.webos.service.tv.systemproperty/getSystemInfo', JSON.stringify({ keys }));
        return;
      } catch {
        /* fall through */
      }
    }

    done(null);
  });
  return deviceInfoPromise;
}

interface AndroidHostLike {
  exitApp?: () => void;
}

function formatWebOSVersion(dev: WebOSDeviceInfo | null, uaVersion: string): string {
  const sdk = dev?.sdkVersion || dev?.version || uaVersion || '';
  const fw = dev?.firmwareVersion || '';
  if (!sdk) return fw ? `FW ${fw}` : '';
  const m = sdk.match(/^(\d+)\.(\d+)/);
  const major = m ? Number(m[1]) : 0;
  // LG maps internal SDK 7->22, 8->23, 9->24, 10->25, 11->26...
  const marketing = major >= 7 && major <= 20 ? String(major + 15) : '';
  const details = [sdk ? `SDK ${sdk}` : '', fw ? `FW ${fw}` : ''].filter(Boolean).join(', ');
  if (marketing) return `${marketing} (${details})`;
  return fw ? `${sdk} (FW ${fw})` : sdk;
}

export function platformInfo(): PlatformInfo {
  const ua = navigator.userAgent;
  const webosMatch = ua.match(/webOS\/([\d.]+)/i) || ua.match(/web0s/i);
  const win = window as unknown as { webOS?: unknown; AndroidHost?: AndroidHostLike };
  const dev = webOSDeviceInfo.value;
  const capabilities: string[] = [];
  if (dev?.uhd) capabilities.push('4K UHD');
  if (dev?.hdr10) capabilities.push('HDR10');
  if (dev?.dolbyVision) capabilities.push('Dolby Vision');
  return {
    isWebOS: /web0s|webos/i.test(ua) || !!win.webOS,
    isTizen: /tizen/i.test(ua),
    isAndroid: /android/i.test(ua) || !!win.AndroidHost,
    webOSVersion: formatWebOSVersion(dev, webosMatch ? (webosMatch[1] ?? '') : ''),
    modelName: dev?.modelName || undefined,
    capabilities: capabilities.length ? capabilities : undefined,
    screen: `${window.innerWidth}×${window.innerHeight}`,
    userAgent: ua,
  };
}


/**
 * Compact human-readable identity for server device list:
 * "model (name) OS version" (e.g. "43UA73006LA.CDKSKH (sergPlayer) webOS 25").
 */
export async function currentDeviceLabel(): Promise<string> {
  const dev = await fetchWebOSDeviceInfo().catch(() => null);
  const p = platformInfo();
  let model = 'Device';
  let name = 'sergPlayer';
  let osType = 'OS';
  let osVersion = '';
  if (p.isWebOS || dev) {
    osType = 'webOS';
    const rawVersion = p.webOSVersion || '';
    const m = rawVersion.match(/^(\d+(?:\.\d+)?)/);
    osVersion = m ? m[1] : '';
    model = String(dev?.modelName || p.modelName || '').trim() || 'Device';
    name = 'sergPlayer';
  } else if (p.isAndroid) {
    osType = 'Android';
    const ua = p.userAgent || '';
    const m = ua.match(/Android\s+([\d.]+)(?:;\s*([^;)]+))?/i);
    osVersion = m?.[1] || '';
    model = (m?.[2] || '').replace(/\s+Build\/.*$/i, '').trim() || 'Device';
    name = 'sergPlayer';
  }
  const osPart = [osType, osVersion].filter(Boolean).join(' ');
  return [model, `(${name})`, osPart].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

const INSTALL_ID_KEY = 'asp4.device.installId.v1';
let deviceFpPromise: Promise<string> | null = null;

function readWebOSDeviceId(): Promise<string> {
  const w = window as unknown as {
    webOS?: {
      service?: {
        request?: (
          uri: string,
          opts: {
            method?: string;
            parameters?: Record<string, unknown>;
            onSuccess?: (res: Record<string, unknown>) => void;
            onFailure?: () => void;
          },
        ) => void;
      };
    };
    PalmServiceBridge?: new () => {
      call: (uri: string, payload: string) => void;
      onservicecallback: (raw: string) => void;
    };
  };
  const extract = (res: Record<string, unknown> | null): string => {
    if (!res || !Array.isArray(res.idList)) return '';
    for (const item of res.idList as Array<Record<string, unknown>>) {
      if (item && typeof item.idValue === 'string' && item.idValue.trim()) {
        return item.idValue.trim();
      }
    }
    return '';
  };
  return new Promise((resolve) => {
    let settled = false;
    const finish = (id: string) => {
      if (settled) return;
      settled = true;
      resolve(id);
    };
    const timer = window.setTimeout(() => finish(''), 2000);
    const done = (id: string) => {
      window.clearTimeout(timer);
      finish(id);
    };
    if (typeof w.webOS?.service?.request === 'function') {
      try {
        w.webOS.service.request('luna://com.webos.service.sm', {
          method: 'deviceid/getIDs',
          parameters: { idType: ['LGUDID'] },
          onSuccess: (res) => done(extract(res)),
          onFailure: () => done(''),
        });
        return;
      } catch {
        /* fall through */
      }
    }
    if (typeof w.PalmServiceBridge === 'function') {
      try {
        const bridge = new w.PalmServiceBridge();
        bridge.onservicecallback = (raw: string) => {
          try {
            done(extract(JSON.parse(raw) as Record<string, unknown>));
          } catch {
            done('');
          }
        };
        bridge.call('luna://com.webos.service.sm/deviceid/getIDs', JSON.stringify({ idType: ['LGUDID'] }));
        return;
      } catch {
        /* fall through */
      }
    }
    done('');
  });
}

function localInstallId(): string {
  try {
    const existing = typeof localStorage !== 'undefined' ? localStorage.getItem(INSTALL_ID_KEY) : null;
    if (existing && existing.length >= 16) return existing;
    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    if (typeof localStorage !== 'undefined') localStorage.setItem(INSTALL_ID_KEY, id);
    return id;
  } catch {
    return 'fallback-device';
  }
}

/**
 * Privacy-preserving 64-hex SHA-256 fingerprint for this device.
 * Uses webOS LGUDID when available (survives app reinstall), falling back to a persistent install ID.
 */
export function currentDeviceFingerprint(): Promise<string> {
  if (deviceFpPromise) return deviceFpPromise;
  deviceFpPromise = (async () => {
    const hwId = typeof window !== 'undefined' ? await readWebOSDeviceId().catch(() => '') : '';
    const raw = hwId ? `lg:${hwId}` : `inst:${localInstallId()}`;
    return sha256SyncHex(`sp-devfp:${raw}`);
  })();
  return deviceFpPromise;
}

/** Close the application the way webOS expects, with browser fallbacks. */
export function exitApp(): void {
  const w = window as unknown as {
    webOS?: { platformBack?: () => void };
    PalmSystem?: { platformBack?: () => void; activate?: () => void };
    AndroidHost?: AndroidHostLike;
    close?: () => void;
  };
  if (typeof w.AndroidHost?.exitApp === 'function') {
    try {
      w.AndroidHost.exitApp();
      return;
    } catch {
      /* fall through */
    }
  }
  if (typeof w.webOS?.platformBack === 'function') {
    try {
      w.webOS.platformBack();
      return;
    } catch {
      /* fall through */
    }
  }
  if (typeof w.PalmSystem?.platformBack === 'function') {
    try {
      w.PalmSystem.platformBack();
      return;
    } catch {
      /* fall through */
    }
  }
  try {
    if (typeof w.close === 'function') {
      w.close();
      return;
    }
  } catch {
    /* ignore */
  }
  try {
    history.back();
  } catch {
    /* ignore */
  }
}

/** Bring the webOS application window back to foreground on relaunch. */
export function activateAppWindow(): void {
  const w = window as unknown as {
    PalmSystem?: { activate?: () => void };
  };
  try {
    if (typeof w.PalmSystem?.activate === 'function') {
      w.PalmSystem.activate();
    }
  } catch {
    /* ignore */
  }
}
