import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { ScrollText } from 'lucide-preact';
import { t } from '../../core/i18n';
import { acceptTerms, EULA_URL } from '../../core/legal';
import { exitApp } from '../../core/platform';
import { openExternalUrl } from '../../core/external';

const RU = [
  'Сервис предоставляется «как есть», без гарантий работоспособности и пригодности для конкретных целей.',
  'Пользователь обязуется использовать приложение только для доступа к контенту, права на который у него есть, либо к контенту, свободному от ограничений правообладателя.',
  'Пользовательские парсеры, плагины и плейлисты создаются и подключаются пользователем самостоятельно. Владелец приложения не является их автором, не размещает, не модерирует и не поддерживает их; ответственность за содержание и использование несёт пользователь.',
  'Запрещается использовать приложение для обхода технических средств защиты, доступа к контенту без разрешения правообладателя и его распространения.',
  'Владелец приложения вправе ограничивать или отключать функции, источники и плагины при получении обоснованных жалоб.',
  'Владелец приложения не несёт ответственности за действия пользователей и третьих лиц, связанные с использованием приложения.',
];

const EN = [
  'The service is provided "as is", without warranties of availability or fitness for a particular purpose.',
  'You agree to use the app only for content you are authorized to access, or content free of rights-holder restrictions.',
  'User parsers, plugins and playlists are created and connected by the user. The app owner is not their author, does not host, curate or support them; the user is responsible for their content and use.',
  'Using the app to circumvent technical protection measures, access unauthorized content or redistribute it is prohibited.',
  'The app owner may restrict or disable features, sources and plugins upon substantiated complaints.',
  'The app owner is not liable for the actions of users or third parties related to the app.',
];

/** First-run terms: the app is an empty shell, user-added sources are theirs. */
export function TermsGate({ onAccept }: { onAccept: () => void }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const ru = t('common.cancel') === 'Отмена';
  const lines = ru ? RU : EN;
  return (
    <div class="terms-gate" data-nav-scope="content">
      <div class="terms-card">
        <div class="terms-head">
          <ScrollText size={26} />
          <span>{ru ? 'Пользовательское соглашение' : 'Terms of use'}</span>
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
            {ru ? 'Полный текст соглашения' : 'Full agreement text'}
          </button>
        </div>
        <div class="terms-actions">
          <button class="btn" data-focusable onClick={() => exitApp()}>
            {ru ? 'Выйти' : 'Exit'}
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
            {ru ? 'Принимаю' : 'Accept'}
          </button>
        </div>
      </div>
    </div>
  );
}
