import { signal } from '@preact/signals';
import { STORE_SHELL } from './build';
import { t } from './i18n';
import { logger, type LogEntry } from './logger';
import { fetchWebOSDeviceInfo, platformInfo } from './platform';
import { settings } from './settings';
import { getSkin } from './skins';
import { estimateStorage } from '../data/cache';
import { moduleRecords, networkRelays } from '../modules/registry';
import { sources } from '../store/sources';
import { openDialog, toast } from '../store/ui';

const REPORT_KEY = 'sp4rep_7c2e9a4f1b8d3065';

const REPORT_ENDPOINTS = [
  'https://sp-edge-gw-de.vercel.app/report',
  'https://sp-edge-gw-se.vercel.app/report',
  'https://sp-edge-gw-uk.vercel.app/report',
];

const CATALOG_PROBE_URL = 'https://sergplayer-catalog.alconet.workers.dev/index.json';
const MIRROR_PROBE_URL = 'https://raw.githubusercontent.com/serg-2005/sergPlayer/catalog-mirror/index.json';

const AUTO_REPORT_COOLDOWN_MS = 5 * 60 * 1000;
let lastAutoReportAt = 0;
let lastAutoReportSignature = '';

export const reportSending = signal(false);

interface EndpointProbe {
  ok: boolean;
  ms: number;
  status?: number;
  error?: string;
}

function redactSensitive(raw: string): string {
  return raw
    .replace(/(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1***:***@')
    .replace(/([?&](?:password|pass|pwd|token|access_token|api_key|apikey|key|secret|auth)=)[^&\s]+/gi, '$1***');
}

function formatLogTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function serializeData(data: unknown): string {
  if (data === undefined || data === null) return '';
  if (typeof data === 'string') return data.slice(0, 160);
  if (typeof data === 'number' || typeof data === 'boolean') return String(data);
  try {
    return JSON.stringify(data).slice(0, 160);
  } catch {
    return '';
  }
}

export function formatLogEntries(entries: LogEntry[], limit = 45): string[] {
  return entries
    .filter((entry) => entry.category !== 'legacy')
    .slice(-limit)
    .map((entry) => {
      const lvl = entry.level.toUpperCase();
      const extra = serializeData(entry.data);
      const line = `${formatLogTime(entry.at)} [${lvl}] ${entry.category}: ${entry.message}${extra ? ` ${extra}` : ''}`;
      return redactSensitive(line).slice(0, 260);
    });
}

async function probeUrl(url: string, timeoutMs = 3500): Promise<EndpointProbe> {
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', cache: 'no-store', signal: ctrl.signal });
    const ms = Date.now() - t0;
    if (!res.ok) return { ok: false, ms, status: res.status, error: `HTTP ${res.status}` };
    return { ok: true, ms, status: res.status };
  } catch (err) {
    const ms = Date.now() - t0;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = isAbort ? 'timeout' : err instanceof Error ? err.message : String(err);
    return { ok: false, ms, error: msg.slice(0, 60) };
  } finally {
    window.clearTimeout(timer);
  }
}

async function collectNetworkDiagnostics(): Promise<{
  catalog: EndpointProbe;
  mirror: EndpointProbe;
  gatewaysEnabled?: boolean;
  gateways?: { name: string; ok: boolean; ms: number; error?: string }[];
}> {
  const relayWithProbe = networkRelays.value.find((relay) => typeof relay.probeGateways === 'function');
  const [catalog, mirror, gwProbe] = await Promise.all([
    probeUrl(CATALOG_PROBE_URL, 3500),
    probeUrl(MIRROR_PROBE_URL, 3500),
    relayWithProbe?.probeGateways ? relayWithProbe.probeGateways(3500).catch(() => null) : Promise.resolve(null),
  ]);
  return {
    catalog,
    mirror,
    ...(gwProbe ? { gatewaysEnabled: gwProbe.enabled, gateways: gwProbe.items } : {}),
  };
}

export interface DiagnosticReportOptions {
  kind: 'manual' | 'player-error';
  comment?: string;
  error?: string;
  silent?: boolean;
}

export async function sendDiagnosticReport(opts: DiagnosticReportOptions): Promise<boolean> {
  if (STORE_SHELL) return false;
  if (reportSending.value && !opts.silent) return false;
  if (!opts.silent) {
    reportSending.value = true;
    toast(t('diagnostics.reportSending'), 'info', 2200);
  }

  try {
    const [, storage, network] = await Promise.all([
      fetchWebOSDeviceInfo().catch(() => null),
      Promise.race([
        estimateStorage().catch(() => null),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
      ]),
      collectNetworkDiagnostics().catch(() => null),
    ]);

    const activeModules = moduleRecords.value
      .filter((record) => record.enabled)
      .map((record) => `${record.id}@${record.manifest.version}`);

    const curSettings = settings.value;
    const payload = JSON.stringify({
      kind: opts.kind,
      appVersion: __APP_VERSION__,
      buildTime: __BUILD_TIME__,
      platform: platformInfo(),
      appInfo: {
        language: curSettings.language,
        skin: getSkin(curSettings.skin, curSettings.customSkins).name,
        playerEngine: curSettings.playerEngine,
        sourcesCount: sources.value.length,
        storage: storage ? { usageMb: +(storage.usage / (1024 * 1024)).toFixed(1), quotaMb: +(storage.quota / (1024 * 1024)).toFixed(0) } : undefined,
      },
      network: network || undefined,
      comment: opts.comment ? redactSensitive(opts.comment.trim()).slice(0, 500) : undefined,
      error: opts.error ? redactSensitive(opts.error.trim()).slice(0, 400) : undefined,
      activeModules,
      logs: formatLogEntries(logger.snapshot(), 35),
    });

    let lastErr = '';
    for (const url of REPORT_ENDPOINTS) {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 6500);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-SP-Report-Key': REPORT_KEY,
          },
          body: payload,
          signal: ctrl.signal,
        });
        if (res.ok) {
          if (!opts.silent) {
            toast(t('diagnostics.reportSent'), 'success', 3200);
          }
          return true;
        }
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        lastErr = errBody?.error || `HTTP ${res.status}`;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      } finally {
        window.clearTimeout(timer);
      }
    }

    if (!opts.silent) {
      toast(
        lastErr ? `${t('diagnostics.reportFailed')}: ${lastErr}` : t('diagnostics.reportFailed'),
        'error',
        4200,
      );
    }
    return false;
  } finally {
    if (!opts.silent) {
      reportSending.value = false;
    }
  }
}

export function promptAndSendDiagnosticReport(errorContext?: string): void {
  if (STORE_SHELL) return;
  openDialog({
    kind: 'select',
    title: t('diagnostics.reportCommentTitle'),
    text: t('diagnostics.reportPromptText'),
    value: 'now',
    options: [
      { value: 'now', label: t('diagnostics.reportSendNow') },
      { value: 'comment', label: t('diagnostics.reportAddComment') },
    ],
    onSelect: (choice) => {
      if (choice === 'now') {
        void sendDiagnosticReport({
          kind: errorContext ? 'player-error' : 'manual',
          error: errorContext,
        });
      } else if (choice === 'comment') {
        openDialog({
          kind: 'input',
          title: t('diagnostics.reportCommentTitle'),
          label: t('diagnostics.reportCommentLabel'),
          value: '',
          language: 'ru',
          maxLength: 400,
          placeholder: t('diagnostics.reportCommentPlaceholder'),
          onApply: (comment) => {
            void sendDiagnosticReport({
              kind: errorContext ? 'player-error' : 'manual',
              comment,
              error: errorContext,
            });
          },
        });
      }
    },
  });
}

export function maybeAutoReportPlayerError(errorText: string): void {
  if (STORE_SHELL || !settings.value.autoReportErrors) return;
  const clean = errorText.trim();
  if (!clean) return;
  const now = Date.now();
  if (clean === lastAutoReportSignature && now - lastAutoReportAt < AUTO_REPORT_COOLDOWN_MS * 3) {
    return;
  }
  if (now - lastAutoReportAt < AUTO_REPORT_COOLDOWN_MS) {
    return;
  }
  lastAutoReportAt = now;
  lastAutoReportSignature = clean;
  void sendDiagnosticReport({
    kind: 'player-error',
    error: clean,
    silent: true,
  });
}
