/**
 * Neutral dispatcher for optional network-relay plugins.
 * Contains NO hardcoded URLs, keys, or domain lists — if no relay plugin is
 * installed/enabled, every function cleanly becomes a no-op.
 */
import { findNetworkRelay, networkRelays } from '../modules/registry';
import type { NetworkRelayFetchOptions } from '../modules/types';

export function isNetworkRelayCandidate(rawUrl: string): boolean {
  return Boolean(findNetworkRelay(rawUrl));
}

export function activeRelayProxyTemplate(): string {
  for (const relay of networkRelays.value) {
    const tpl = relay.proxyTemplate?.();
    if (tpl) return tpl;
  }
  return '';
}

export async function fetchViaNetworkRelay(
  targetUrl: string,
  options?: {
    headers?: Record<string, string>;
    post?: { body: string };
    withCookies?: boolean;
    timeoutMs?: number;
    signal?: AbortSignal;
  },
): Promise<string> {
  const relay = findNetworkRelay(targetUrl);
  if (!relay) {
    throw new Error('No network relay plugin installed');
  }
  const relayOpts: NetworkRelayFetchOptions = {
    headers: options?.headers,
    method: options?.post ? 'POST' : 'GET',
    body: options?.post?.body,
    cookies: options?.withCookies,
    ...(options?.timeoutMs != null ? { timeoutMs: options.timeoutMs } : {}),
    signal: options?.signal,
  };
  return relay.fetchText(targetUrl, relayOpts);
}

export async function postJsonViaNetworkRelay(
  targetUrl: string,
  headers: Record<string, string>,
  bodyText: string,
  timeoutMs = 9_000,
): Promise<{ status: number; value: Record<string, unknown> }> {
  const relay = findNetworkRelay(targetUrl);
  if (!relay || typeof relay.postJson !== 'function') {
    throw new Error('No JSON network relay plugin installed');
  }
  return relay.postJson(targetUrl, headers, bodyText, timeoutMs);
}

/**
 * `<img onError>` helper: delegates image retries to installed network-relay
 * plugins ordered by `imagePriority` (lower runs first, default 10).
 */
export function tryImageRelayFallback(img: HTMLImageElement, originalUrl?: string): boolean {
  if (!img) return false;
  const raw = (originalUrl || img.dataset.origSrc || '').trim();
  if (!raw) return false;
  if (!img.dataset.origSrc) img.dataset.origSrc = raw;

  const candidates = networkRelays.value
    .filter((relay) => typeof relay.imageUrl === 'function')
    .slice()
    .sort((a, b) => (a.imagePriority ?? 10) - (b.imagePriority ?? 10));
  if (!candidates.length) return false;

  let idx = Number(img.dataset.relayIdx || '0');
  let step = Number(img.dataset.relayStep || '0');
  if (!Number.isFinite(idx) || idx < 0) idx = 0;
  if (!Number.isFinite(step) || step < 0) step = 0;

  while (idx < candidates.length) {
    const relay = candidates[idx];
    const nextUrl = relay.imageUrl!(raw, step);
    if (nextUrl) {
      img.dataset.relayIdx = String(idx);
      img.dataset.relayStep = String(step + 1);
      img.src = nextUrl;
      return true;
    }
    idx += 1;
    step = 0;
  }

  img.dataset.relayIdx = String(candidates.length);
  img.dataset.relayStep = '0';
  return false;
}
