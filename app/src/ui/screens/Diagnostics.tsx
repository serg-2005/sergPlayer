import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ArrowLeft, Database, Send, Trash2 } from 'lucide-preact';
import { STORE_SHELL } from '../../core/build';
import { formatLogEntries, promptAndSendDiagnosticReport, reportSending } from '../../core/diagnostics-report';
import { logger, type LogEntry } from '../../core/logger';
import { fetchWebOSDeviceInfo, platformInfo, webOSDeviceInfo } from '../../core/platform';
import { goBack } from '../../core/router';
import { t } from '../../core/i18n';
import { estimateStorage } from '../../data/cache';
import { collectLoadedItems, epgRuntimes, runtimes } from '../../store/data';
import { sources } from '../../store/sources';
import { ScreenHeader } from '../components/common';

function bytes(value: number): string {
  if (value > 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} ${t('diagnostics.gb')}`;
  if (value > 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} ${t('diagnostics.mb')}`;
  if (value > 1024) return `${(value / 1024).toFixed(0)} ${t('diagnostics.kb')}`;
  return `${value} ${t('diagnostics.b')}`;
}

export function DiagnosticsScreen(): JSX.Element {
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>(() => logger.snapshot());
  void webOSDeviceInfo.value;
  const platform = platformInfo();
  const sending = reportSending.value;

  useEffect(() => {
    void estimateStorage().then(setStorage);
    void fetchWebOSDeviceInfo();
    return logger.subscribe(setLogs);
  }, []);

  const counts = useMemo(() => {
    const items = collectLoadedItems().length;
    let programmes = 0;
    for (const runtime of Object.values(epgRuntimes.value)) programmes += runtime.data?.programmes.length || 0;
    return { items, programmes };
  }, [sources.value.length, epgRuntimes.value, runtimes.value]);

  return (
    <div class="screen">
      <ScreenHeader
        title={t('diagnostics.title')}
        actions={
          <>
            {!STORE_SHELL ? (
              <button
                class="btn portal-footer-btn primary"
                data-focusable
                data-autofocus
                disabled={sending}
                onClick={() => promptAndSendDiagnosticReport()}
              >
                <Send size={18} /> {t('diagnostics.sendReport')}
              </button>
            ) : null}
            {logs.length > 0 ? (
              <button class="btn portal-footer-btn" data-focusable onClick={() => logger.clear()}>
                <Trash2 size={18} /> {t('diagnostics.clearLogs')}
              </button>
            ) : null}
            <button
              class="btn portal-footer-btn"
              data-focusable
              data-autofocus={STORE_SHELL ? '' : undefined}
              onClick={() => goBack()}
              aria-label={t('common.back')}
            >
              <ArrowLeft size={19} /> {t('common.back')}
            </button>
          </>
        }
      />

      <div class="diag-grid">
        <div class="diag-card">
          <div class="player-panel-title">{t('diagnostics.app')}</div>
          <div class="diag-kv">
            <span>{t('diagnostics.version')}</span>
            <b>{__APP_VERSION__}</b>
          </div>
          <div class="diag-kv">
            <span>{t('diagnostics.build')}</span>
            <b>{__BUILD_TIME__.slice(0, 19).replace('T', ' ')}</b>
          </div>
        </div>

        <div class="diag-card">
          <div class="player-panel-title">{t('diagnostics.platform')}</div>
          <div class="diag-kv">
            <span>webOS</span>
            <b>{platform.isWebOS ? platform.webOSVersion || t('diagnostics.yes') : t('diagnostics.browserNo')}</b>
          </div>
          {platform.modelName ? (
            <div class="diag-kv">
              <span>{t('diagnostics.model')}</span>
              <b>
                {platform.modelName}
                {platform.capabilities?.length ? ` (${platform.capabilities.join(', ')})` : ''}
              </b>
            </div>
          ) : null}
          <div class="diag-kv">
            <span>{t('diagnostics.screen')}</span>
            <b>{platform.screen}</b>
          </div>
          <div class="diag-kv">
            <span>{t('diagnostics.ua')}</span>
            <b style={{ maxWidth: '60%' }}>{platform.userAgent}</b>
          </div>
        </div>

        <div class="diag-card">
          <div class="player-panel-title">{t('diagnostics.sources')}</div>
          <div class="diag-kv">
            <span>{t('diagnostics.sourcesLabel')}</span>
            <b>{sources.value.length}</b>
          </div>
          <div class="diag-kv">
            <span>{t('diagnostics.itemsLabel')}</span>
            <b>{counts.items}</b>
          </div>
          <div class="diag-kv">
            <span>EPG</span>
            <b>{counts.programmes}</b>
          </div>
        </div>

        <div class="diag-card">
          <div class="player-panel-title">{t('diagnostics.storage')}</div>
          <div class="diag-kv">
            <span>{t('diagnostics.usage')}</span>
            <b>{storage ? bytes(storage.usage) : '…'}</b>
          </div>
          <div class="diag-kv">
            <span>{t('diagnostics.quota')}</span>
            <b>{storage ? bytes(storage.quota) : '…'}</b>
          </div>
        </div>
      </div>

      <section class="section">
        <div class="hero-steps">
          <span class="hero-step">
            <Database size={15} /> {t('diagnostics.counts', { n: counts.items, m: counts.programmes })}
          </span>
        </div>
      </section>

      <section class="section">
        <div class="diag-card">
          <div class="player-panel-title">{t('diagnostics.logs')} ({logs.length})</div>
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-3)', fontSize: '0.88rem' }}>{t('diagnostics.logEmpty')}</div>
          ) : (
            <pre
              style={{
                margin: '0.4rem 0 0',
                maxHeight: '16rem',
                overflowY: 'auto',
                fontSize: '0.78rem',
                lineHeight: 1.4,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                color: 'var(--text-2)',
              }}
            >
              {formatLogEntries(logs, 35).join('\n')}
            </pre>
          )}
        </div>
      </section>
    </div>
  );
}
