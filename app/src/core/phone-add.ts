import type { SourceType } from '../data/models';
import type { ModuleKind } from '../modules/types';
import { engines } from '../modules/registry';

export interface PhonePlaylist {
  url: string;
  name: string;
  type: SourceType;
  epgUrl?: string;
  username?: string;
  password?: string;
}

/** What the webOS service reports after starting its HTTP server. */
export interface PhoneServerInfo {
  port: number;
  token: string;
  ips: string[];
}

/** One installed module as the TV reports it to the phone page. */
export interface ModuleInfo {
  id: string;
  name: string;
  kind: ModuleKind;
  version: string;
  enabled: boolean;
  builtin: boolean;
}

export type ModuleActionType = 'enable' | 'disable' | 'delete';

/** An enable/disable/delete command queued by the phone page. */
export interface ModuleActionItem {
  id: string;
  moduleId: string;
  action: ModuleActionType;
}

/** A zip payload (module or backup) exchanged with the phone service as base64. */
export interface ModuleUploadItem {
  id: string;
  name: string;
  bytesBase64: string;
}

/** Metadata of the backup archive held by the phone service. */
export interface BackupMeta {
  id: string;
  name: string;
  createdAt: number;
  size: number;
}

/** Any scheme-like URL prefix is forwarded (http/https or a custom scheme). */
const URL_PREFIX = /^(https?:\/\/|[a-z][a-z0-9+.-]*:)/i;
/** Schemes the phone page must never forward. */
const BLOCKED_URL_PREFIX = /^(javascript|data|vbscript|file):/i;

/**
 * Source types the phone form may submit, derived from the engine registry
 * (playlist + api engines plus `auto`). Read at call time: the registry fills
 * during boot, after this module is evaluated.
 */
function phoneTypes(): SourceType[] {
  return [
    'auto',
    ...engines.value
      .filter((engine) => engine.kind === 'playlist' || engine.kind === 'api')
      .map((engine) => engine.id as SourceType),
  ];
}
function ipRank(ip: string): number {
  if (/^192\.168\./.test(ip)) return 0;
  if (/^10\./.test(ip)) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
  return 3;
}

/** Prefers a real LAN address over loopback, Docker and link-local ones. */
export function choosePhoneIp(ips: string[] | undefined): string {
  const usable = (ips || []).filter(
    (ip) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && !ip.startsWith('127.') && !ip.startsWith('169.254.'),
  );
  usable.sort((a, b) => ipRank(a) - ipRank(b));
  return usable[0] || '';
}

/** QR target: the phone page served by the TV itself. */
export function phonePageUrl(info: PhoneServerInfo | null): string {
  if (!info || !Number.isInteger(info.port) || info.port < 1 || info.port > 65535 || !info.token) return '';
  const ip = choosePhoneIp(info.ips);
  if (!ip) return '';
  return `http://${ip}:${info.port}/?room=${encodeURIComponent(info.token)}&v=2`;
}

/** Phone page for editing the account/profile settings (opened from the QR dialog). */
export function phoneAccountUrl(info: PhoneServerInfo | null, language?: string): string {
  if (!info || !Number.isInteger(info.port) || info.port < 1 || info.port > 65535 || !info.token) return '';
  const ip = choosePhoneIp(info.ips);
  if (!ip) return '';
  const langParam = language ? `&lang=${encodeURIComponent(language)}` : '';
  return `http://${ip}:${info.port}/account?room=${encodeURIComponent(info.token)}${langParam}`;
}

/** Direct download link of the TV-held backup archive (shown to the user). */
export function phoneBackupUrl(info: PhoneServerInfo | null, id: string): string {
  if (!info || !info.port || !info.token || !id) return '';
  const ip = choosePhoneIp(info.ips);
  if (!ip) return '';
  return `http://${ip}:${info.port}/api/backup/${encodeURIComponent(id)}?room=${encodeURIComponent(info.token)}`;
}

/** A readable source name when the phone form left the name empty. */
export function phonePlaylistName(url: string, fallback: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (!host) return fallback;
    const file = parsed.pathname.split('/').filter(Boolean).pop() || '';
    if (!file || /^(index|get|player_api|xmltv)\.(php|xml)$/i.test(file)) return host;
    return `${host} · ${decodeURIComponent(file)}`.slice(0, 120);
  } catch {
    return fallback;
  }
}

/** Validates and trims one item submitted from the phone page. */
export function normalisePhoneItem(raw: unknown, fallbackName: string): PhonePlaylist | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  if (!url || url.length > 4096 || !URL_PREFIX.test(url) || BLOCKED_URL_PREFIX.test(url)) return null;
  const rawType = typeof value.type === 'string' ? value.type : 'auto';
  const type = phoneTypes().includes(rawType as SourceType) ? (rawType as SourceType) : 'auto';
  const rawEpg = typeof value.epgUrl === 'string' ? value.epgUrl.trim() : '';
  const epgUrl = /^https?:\/\//i.test(rawEpg) && rawEpg.length <= 2000 ? rawEpg : '';
  const username = typeof value.username === 'string' ? value.username.trim().slice(0, 120) : '';
  const password = typeof value.password === 'string' ? value.password.trim().slice(0, 120) : '';
  const nameValue = typeof value.name === 'string' ? value.name.trim().slice(0, 120) : '';
  return {
    url,
    name: nameValue || phonePlaylistName(url, fallbackName),
    type,
    epgUrl: epgUrl || undefined,
    username: username || undefined,
    password: password || undefined,
  };
}
