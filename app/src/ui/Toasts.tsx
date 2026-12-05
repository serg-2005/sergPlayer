import type { JSX } from 'preact';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-preact';
import { toasts } from '../store/ui';

export function Toasts(): JSX.Element {
  return (
    <div class="toasts" aria-live="polite">
      {toasts.value.map((message) => (
        <div class={`toast ${message.tone || ''}`} key={message.id}>
          {message.tone === 'success' ? (
            <CheckCircle2 size={18} />
          ) : message.tone === 'error' ? (
            <AlertTriangle size={18} />
          ) : (
            <Info size={18} />
          )}
          <span>{message.text}</span>
        </div>
      ))}
    </div>
  );
}
