import { startPhoneServer } from '../core/phone-service';

export interface DlnaServer {
  id: string;
  name: string;
  host: string;
  controlUrl: string;
}

export interface DlnaEntry {
  kind: 'folder' | 'media';
  id: string;
  title: string;
  childCount?: number;
  url?: string;
  poster?: string;
  duration?: string;
  size?: number;
  isAudio?: boolean;
}

async function serviceBase(): Promise<{ base: string; token: string } | null> {
  const svc = await startPhoneServer().catch(() => null);
  if (!svc?.port || !svc.token) return null;
  const hostIp = svc.ips?.[0] || '127.0.0.1';
  return { base: `http://${hostIp}:${svc.port}`, token: svc.token };
}

export async function discoverDlnaServers(): Promise<{ ok: boolean; servers: DlnaServer[]; error?: string }> {
  const conn = await serviceBase();
  if (!conn) return { ok: false, servers: [], error: 'service-unavailable' };
  const res = await fetch(`${conn.base}/api/dlna/discover?room=${encodeURIComponent(conn.token)}`, {
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; servers?: DlnaServer[]; error?: string } | null;
  if (!res.ok || !data?.ok) {
    return { ok: false, servers: [], error: data?.error || `HTTP ${res.status}` };
  }
  return { ok: true, servers: Array.isArray(data.servers) ? data.servers : [] };
}

export async function browseDlnaContainer(
  controlUrl: string,
  objectId = '0',
): Promise<{ ok: boolean; items: DlnaEntry[]; error?: string }> {
  const conn = await serviceBase();
  if (!conn) return { ok: false, items: [], error: 'service-unavailable' };
  const url =
    `${conn.base}/api/dlna/browse?room=${encodeURIComponent(conn.token)}` +
    `&controlUrl=${encodeURIComponent(controlUrl)}` +
    `&objectId=${encodeURIComponent(objectId)}`;
  const res = await fetch(url, { cache: 'no-store' });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; items?: DlnaEntry[]; error?: string } | null;
  if (!res.ok || !data?.ok) {
    return { ok: false, items: [], error: data?.error || `HTTP ${res.status}` };
  }
  return { ok: true, items: Array.isArray(data.items) ? data.items : [] };
}
