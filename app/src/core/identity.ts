import { settings } from './settings';
import { platformInfo } from './platform';
import type { SourceConfig } from '../data/models';

export interface DeviceIdentity {
  mac: string;
  id: string;
  userAgent: string;
}

export interface ResolvedProvider {
  sendIdentity: boolean;
  mac: string;
  id: string;
  userAgent: string;
  proxyTemplate: string;
}

/** Effective provider identity for a source: per-source fields win over the
 *  global Settings; undefined inherits, '' stays empty on purpose. */
export function resolveProvider(source?: SourceConfig | null): ResolvedProvider {
  const global = settings.value;
  const provider = source?.provider;
  const pick = <T>(value: T | undefined, fallback: T): T => (value !== undefined ? value : fallback);
  const mac = pick(provider?.deviceMac, global.deviceMac).trim();
  const rawId = pick(provider?.deviceId, global.deviceId).trim();
  return {
    sendIdentity: pick(provider?.sendIdentity, global.sendIdentity),
    mac,
    id: rawId || mac,
    userAgent: pick(provider?.userAgent, global.userAgent).trim() || navigator.userAgent,
    proxyTemplate: pick(provider?.proxyTemplate, global.proxyTemplate).trim(),
  };
}

export function effectiveUserAgent(source?: SourceConfig | null): string {
  return resolveProvider(source).userAgent;
}

export function currentIdentity(source?: SourceConfig | null): DeviceIdentity {
  const resolved = resolveProvider(source);
  return { mac: resolved.mac, id: resolved.id, userAgent: resolved.userAgent };
}

/** Query parameters compatible with the legacy ForkPlayer identity contract. */
export function identityParams(source?: SourceConfig | null): Record<string, string> {
  const resolved = resolveProvider(source);
  if (!resolved.sendIdentity) return {};
  const identity = currentIdentity(source);
  const params: Record<string, string> = {
    box_client: 'lg',
    platform: platformInfo().isWebOS ? 'webos' : 'browser',
    ua: identity.userAgent,
  };
  if (identity.mac || identity.id) params.box_mac = identity.mac || identity.id;
  if (identity.id) params.device_id = identity.id;
  params.initial = `lg|${identity.mac}|${platformInfo().webOSVersion || ''}|${identity.id}|0x0|sergPlayer`;
  return params;
}

export function applyIdentityToUrl(url: string, source?: SourceConfig | null): string {
  if (!resolveProvider(source).sendIdentity || !/^https?:\/\//i.test(url)) return url;
  if (/[?&]box_mac=/.test(url)) return url;
  try {
    const parsed = new URL(url);
    for (const [key, value] of Object.entries(identityParams(source))) {
      if (!parsed.searchParams.has(key)) parsed.searchParams.set(key, value);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Optional proxy that can turn X-User-Agent / X-Device-Mac into real headers. */
export function applyProxyTemplate(url: string, source?: SourceConfig | null): string {
  const template = resolveProvider(source).proxyTemplate;
  if (!template || !/^https?:\/\//i.test(template) || !/^https?:\/\//i.test(url)) return url;
  const target = encodeURIComponent(url);
  if (template.includes('{url}')) return template.replace(/\{url\}/g, target);
  return `${template}${template.includes('?') ? '&' : '?'}url=${target}`;
}

function bridgeRequest(service: string, method: string, parameters: Record<string, unknown>): Promise<unknown> {
  const anyWindow = window as unknown as {
    webOS?: {
      service?: {
        request: (
          service: string,
          options: { method: string; parameters: Record<string, unknown>; onSuccess: (result: unknown) => void; onFailure: () => void },
        ) => void;
      };
    };
    PalmServiceBridge?: new () => {
      call: (uri: string, params: string) => void;
      onservicecallback: ((response: string) => void) | null;
    };
  };
  if (anyWindow.webOS?.service?.request) {
    return new Promise((resolve) => {
      try {
        anyWindow.webOS!.service!.request(service, {
          method,
          parameters,
          onSuccess: resolve,
          onFailure: () => resolve(null),
        });
      } catch {
        resolve(null);
      }
    });
  }
  if (anyWindow.PalmServiceBridge) {
    return new Promise((resolve) => {
      const bridge = new anyWindow.PalmServiceBridge!();
      const timer = setTimeout(() => resolve(null), 3000);
      bridge.onservicecallback = (response) => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(response));
        } catch {
          resolve(null);
        }
      };
      try {
        bridge.call(`${service}/${method}`, JSON.stringify(parameters));
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  }
  return Promise.resolve(null);
}

export async function detectDeviceIdentity(): Promise<Partial<DeviceIdentity>> {
  const result: Partial<DeviceIdentity> = {};
  const anyWindow = window as unknown as { webOS?: { deviceInfo?: () => Record<string, unknown> } };
  try {
    const info = anyWindow.webOS?.deviceInfo?.();
    if (info) {
      const mac = String(info.macAddress || info.wifiMacAddress || '').trim();
      const id = String(info.deviceId || info.serialNumber || '').trim();
      if (mac) result.mac = mac;
      if (id) result.id = id;
    }
  } catch {
    /* ignore */
  }

  if (!result.id) {
    const response = (await bridgeRequest('luna://com.webos.service.sm', 'deviceid/getIDs', {
      idType: ['LGUDID'],
    })) as { ids?: { idType?: string; idValue?: string }[] } | null;
    const lgudid = response?.ids?.find((entry) => entry.idType === 'LGUDID')?.idValue;
    if (lgudid) result.id = lgudid;
  }

  if (!result.mac) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const response = await fetch('file:///sys/class/net/eth0/address', { signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) {
        const value = (await response.text()).trim();
        if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(value)) result.mac = value.toUpperCase();
      }
    } catch {
      /* not available outside the TV */
    }
  }
  return result;
}

/** Fills empty identity fields from the TV services without overriding user input. */
export async function applyDetectedIdentity(): Promise<void> {
  const detected = await detectDeviceIdentity();
  const patch: { deviceMac?: string; deviceId?: string } = {};
  if (!settings.value.deviceMac && detected.mac) patch.deviceMac = detected.mac;
  if (!settings.value.deviceId && detected.id) patch.deviceId = detected.id;
  if (!settings.value.deviceId && !patch.deviceId) {
    // Stable fallback like the legacy box id when the TV does not expose one.
    patch.deviceId = `asp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
  if (Object.keys(patch).length) {
    settings.value = { ...settings.value, ...patch };
    try {
      localStorage.setItem('asp4.settings.v1', JSON.stringify(settings.value));
    } catch {
      /* ignore */
    }
  }
}
