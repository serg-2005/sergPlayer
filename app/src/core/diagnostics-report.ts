import { signal } from '@preact/signals';
import { STORE_SHELL } from './build';
import { t } from './i18n';
import { maskUrl } from './utils';
import { logger, type LogEntry } from './logger';
import { fetchWebOSDeviceInfo, platformInfo } from './platform';
import { settings } from './settings';
import { getSkin } from './skins';
import { estimateStorage } from '../data/cache';
import { moduleRecords, networkRelays } from '../modules/registry';
import { sources } from '../store/sources';
import type { NetworkRelayEndpointProbe } from '../modules/types';
import { openDialog, toast } from '../store/ui';

const AUTO_REPORT_COOLDOWN_MS = 5 * 60 * 1000;
let lastAutoReportAt = 0;
let lastAutoReportSignature = '';

export const reportSending = signal(false);

function redactSensitive(raw: string): string {
  return maskUrl(raw)
    .replace(/([?&](?:pwd|access_token|apikey|secret|auth)=)[^&\s#]+/gi, '$1***');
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

async function collectNetworkDiagnostics(): Promise<{
  [key: string]: unknown;
  gatewaysEnabled?: boolean;
  gateways?: { name: string; ok: boolean; ms: number; error?: string }[];
} | null> {
  const relays = networkRelays.value;
  const endpointProbers = relays.filter((relay) => typeof relay.probeEndpoints === 'function');
  const relayWithProbe = relays.find((relay) => typeof relay.probeGateways === 'function');
  if (!endpointProbers.length && !relayWithProbe) return null;

  const [endpointMaps, gwProbe] = await Promise.all([
    Promise.all(endpointProbers.map((relay) => relay.probeEndpoints!(3500).catch(() => null))),
    relayWithProbe?.probeGateways ? relayWithProbe.probeGateways(3500).catch(() => null) : Promise.resolve(null),
  ]);
  const merged: Record<string, NetworkRelayEndpointProbe> = {};
  for (const map of endpointMaps) {
    if (map) Object.assign(merged, map);
  }
  return {
    ...merged,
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

    const reporter = networkRelays.value.find((relay) => typeof relay.submitReport === 'function');
    if (!reporter?.submitReport) {
      if (!opts.silent) {
        toast(t('diagnostics.reportFailed'), 'error', 4200);
      }
      return false;
    }

    const res = await reporter.submitReport(payload, 6500);
    if (res.ok) {
      if (!opts.silent) {
        toast(t('diagnostics.reportSent'), 'success', 3200);
      }
      return true;
    }
    const lastErr = res.error || '';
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
