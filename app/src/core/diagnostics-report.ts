import { signal } from '@preact/signals';
import { STORE_SHELL } from './build';
import { t } from './i18n';
import { logger, type LogEntry } from './logger';
import { platformInfo } from './platform';
import { settings } from './settings';
import { moduleRecords } from '../modules/registry';
import { openDialog, toast } from '../store/ui';

const REPORT_KEY = 'sp4rep_7c2e9a4f1b8d3065';

const REPORT_ENDPOINTS = [
  'https://sp-edge-gw-de.vercel.app/report',
  'https://sp-edge-gw-se.vercel.app/report',
  'https://sp-edge-gw-uk.vercel.app/report',
];

const AUTO_REPORT_COOLDOWN_MS = 5 * 60 * 1000;
let lastAutoReportAt = 0;
let lastAutoReportSignature = '';

export const reportSending = signal(false);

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
  return entries.slice(-limit).map((entry) => {
    const lvl = entry.level.toUpperCase();
    const extra = serializeData(entry.data);
    const line = `${formatLogTime(entry.at)} [${lvl}] ${entry.category}: ${entry.message}${extra ? ` ${extra}` : ''}`;
    return redactSensitive(line).slice(0, 260);
  });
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
    const activeModules = moduleRecords.value
      .filter((record) => record.enabled)
      .map((record) => `${record.id}@${record.manifest.version}`);

    const payload = JSON.stringify({
      kind: opts.kind,
      appVersion: __APP_VERSION__,
      buildTime: __BUILD_TIME__,
      platform: platformInfo(),
      comment: opts.comment ? redactSensitive(opts.comment.trim()).slice(0, 500) : undefined,
      error: opts.error ? redactSensitive(opts.error.trim()).slice(0, 400) : undefined,
      activeModules,
      logs: formatLogEntries(logger.snapshot(), 45),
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
