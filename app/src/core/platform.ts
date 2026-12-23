import { signal } from '@preact/signals';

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
let deviceInfoRequested = false;

export function fetchWebOSDeviceInfo(): Promise<WebOSDeviceInfo | null> {
  if (webOSDeviceInfo.value) return Promise.resolve(webOSDeviceInfo.value);
  if (deviceInfoRequested) return Promise.resolve(webOSDeviceInfo.value);
  deviceInfoRequested = true;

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

  return new Promise((resolve) => {
    let settled = false;
    const finish = (info: WebOSDeviceInfo | null) => {
      if (settled) return;
      settled = true;
      if (info && (info.modelName || info.version || info.sdkVersion || info.uhd || info.hdr10 || info.dolbyVision)) {
        webOSDeviceInfo.value = info;
      }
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
