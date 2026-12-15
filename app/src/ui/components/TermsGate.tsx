import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ScrollText } from 'lucide-preact';
import { t } from '../../core/i18n';
import { focusFirst } from '../../core/focus';
import { acceptTerms, EULA_URL } from '../../core/legal';
import { exitApp } from '../../core/platform';
import { openExternalUrl } from '../../core/external';

/** First-run terms: the app is an empty shell, user-added sources are theirs. */
export function TermsGate({ onAccept }: { onAccept: () => void }): JSX.Element {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => focusFirst('content'));
    return () => cancelAnimationFrame(raf);
  }, []);
  const lines = [
    t('gate.terms1'),
    t('gate.terms2'),
    t('gate.terms3'),
    t('gate.terms4'),
    t('gate.terms5'),
    t('gate.terms6'),
  ];
  return (
    <div class="terms-gate" data-nav-scope="content">
      <div class="terms-card">
        <div class="terms-head">
          <ScrollText size={26} />
          <span>{t('gate.termsTitle')}</span>
        </div>
        <div class="terms-body">
          {lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
          <button
            class="terms-link"
            data-focusable
            onClick={() => {
              if (!openExternalUrl(EULA_URL)) setBusy(false);
            }}
          >
            {t('gate.termsFull')}
          </button>
        </div>
        <div class="terms-actions">
          <button class="btn" data-focusable onClick={() => exitApp()}>
            {t('gate.termsExit')}
          </button>
          <button
            class="btn primary"
            data-focusable
            data-autofocus
            data-disabled={busy ? 'true' : undefined}
            onClick={() => {
              setBusy(true);
              acceptTerms();
              onAccept();
            }}
          >
            {t('gate.termsAccept')}
          </button>
        </div>
      </div>
    </div>
  );
}
