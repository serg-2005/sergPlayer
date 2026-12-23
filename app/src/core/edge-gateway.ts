/**
 * Neutral dispatcher for optional network-relay plugins (e.g. `sp.net.edge`).
 * Contains NO hardcoded gateway URLs, keys, or domain lists — if no relay
 * plugin is installed/enabled, every function cleanly becomes a no-op.
 */
import { findNetworkRelay, networkRelays } from '../modules/registry';
import type { NetworkRelayFetchOptions } from '../modules/types';

export function isEdgeGatewayCandidate(rawUrl: string): boolean {
  return Boolean(findNetworkRelay(rawUrl));
}

export function activeEdgeProxyTemplate(): string {
  for (const relay of networkRelays.value) {
    const tpl = relay.proxyTemplate?.();
    if (tpl) return tpl;
  }
  return '';
}

export async function fetchViaEdgeCascade(
  targetUrl: string,
  options?: {
    headers?: Record<string, string>;
    post?: { body: string };
    withCookies?: boolean;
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
    signal: options?.signal,
  };
  return relay.fetchText(targetUrl, relayOpts);
}

const CATALOG_PRIMARY_ORIGIN = 'https://sergplayer-catalog.alconet.workers.dev/';
const CATALOG_GITHUB_MIRROR = 'https://raw.githubusercontent.com/serg-2005/sergPlayer/catalog-mirror/';

/**
 * `<img onError>` helper:
 * 1) Automatically fails over catalog `/img/*` thumbnails from `alconet.workers.dev`
 *    to the GitHub `catalog-mirror` branch (works even with `sp.net.edge` disabled).
 * 2) Delegates further retries to an installed network-relay plugin (`sp.net.edge`).
 */
export function tryImageEdgeFallback(img: HTMLImageElement, originalUrl?: string): boolean {
  if (!img) return false;
  const raw = (originalUrl || img.dataset.origSrc || '').trim();
  if (!raw) return false;
  if (!img.dataset.origSrc) img.dataset.origSrc = raw;

  if (raw.startsWith(CATALOG_PRIMARY_ORIGIN) && img.dataset.mirrorTried !== '1') {
    img.dataset.mirrorTried = '1';
    img.src = CATALOG_GITHUB_MIRROR + raw.slice(CATALOG_PRIMARY_ORIGIN.length);
    return true;
  }

  const relay = findNetworkRelay(raw);
  if (!relay?.imageUrl) return false;

  const step = Number(img.dataset.gwStep || '0');
  const nextUrl = relay.imageUrl(raw, step);
  if (!nextUrl) return false;

  img.dataset.gwStep = String(step + 1);
  img.src = nextUrl;
  return true;
}
