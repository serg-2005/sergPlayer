import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Delete, X } from 'lucide-preact';
import { pushKeyHandler } from '../../core/input';
import { focusElement, focusedElement, recoverFocusInScope } from '../../core/focus';
import { t } from '../../core/i18n';

const ROWS_EN = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const ROWS_RU = ['1234567890', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
const ROWS_SYMBOLS = ['!@#$%^&*()', '-_=+[]{}', ';:\'",.<>/', '`~\\|?№'];

export interface VirtualKeyboardProps {
  value: string;
  onChange: (value: string) => void;
  onDone?: () => void;
  language?: 'ru' | 'en';
  maxLength?: number;
  placeholder?: string;
  /** Password entry: the display shows one dot per character, never the text. */
  masked?: boolean;
  /** Digits-only keypad (PIN entry): no letters, symbols or language switch. */
  numeric?: boolean;
}

export function VirtualKeyboard({
  value,
  onChange,
  onDone,
  language = 'en',
  maxLength = 2048,
  placeholder,
  masked = false,
  numeric = false,
}: VirtualKeyboardProps): JSX.Element {
  const [layout, setLayout] = useState<'ru' | 'en'>(language);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [symbols, setSymbols] = useState(false);
  const [shift, setShift] = useState(false);
  const kbRootRef = useRef<HTMLDivElement | null>(null);
  const pendingKeyPosRef = useRef<{ row: number; col: number } | null>(null);

  const rows = useMemo(() => {
    if (numeric) return ['123', '456', '789', '0'];
    if (symbols) return ROWS_SYMBOLS;
    return layout === 'ru' ? ROWS_RU : ROWS_EN;
  }, [layout, symbols, numeric]);

  useEffect(() => {
    const pos = pendingKeyPosRef.current;
    pendingKeyPosRef.current = null;
    const root = kbRootRef.current;
    if (!root) return;
    if (pos) {
      const rowEls = root.querySelectorAll<HTMLElement>('.kb-rows .kb-row');
      const targetRow = rowEls[Math.min(pos.row, Math.max(0, rowEls.length - 1))];
      const keys = targetRow?.querySelectorAll<HTMLElement>('[data-focusable]');
      const target = keys?.[Math.min(pos.col, Math.max(0, (keys?.length || 1) - 1))];
      if (target) {
        focusElement(target);
        return;
      }
    }
    const cur = focusedElement();
    if (!cur || !document.contains(cur)) {
      recoverFocusInScope('overlay');
    }
  }, [layout, symbols]);

  const rememberKeyPos = (): void => {
    const cur = focusedElement();
    const root = kbRootRef.current;
    if (!cur || !root || !root.contains(cur)) return;
    const rowEl = cur.closest<HTMLElement>('.kb-rows .kb-row');
    if (!rowEl) return;
    const rowEls = Array.from(root.querySelectorAll<HTMLElement>('.kb-rows .kb-row'));
    const row = rowEls.indexOf(rowEl);
    const col = Array.from(rowEl.querySelectorAll<HTMLElement>('[data-focusable]')).indexOf(cur);
    if (row >= 0 && col >= 0) pendingKeyPosRef.current = { row, col };
  };

  const append = (char: string): void => {
    if (numeric && !/^\d$/.test(char)) return;
    const current = valueRef.current;
    if (current.length >= maxLength) return;
    let text = char;
    if (!numeric && shift && !symbols && /[a-zа-яё]/i.test(char)) text = char.toUpperCase();
    const next = current + text;
    valueRef.current = next;
    onChange(next);
    if (shift) setShift(false);
  };

  const backspace = (): void => {
    const current = valueRef.current;
    if (!current.length) return;
    // Remove one code point (emoji-safe).
    const next = Array.from(current).slice(0, -1).join('');
    valueRef.current = next;
    onChange(next);
  };

  useEffect(() => {
    const remove = pushKeyHandler((command, event) => {
      if (command === 'back') {
        const keyCode = event.keyCode;
        if (keyCode === 8) {
          backspace();
          return true;
        }
        return false;
      }
      return false;
    });
    return remove;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length === 1) {
        event.preventDefault();
        append(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        backspace();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div class="kb" ref={kbRootRef}>
      <div class="kb-display" aria-live="polite">
        {value ? (
          // Masked entry shows one bullet per code point; the real text is
          // never rendered, so a shoulder-surfer cannot read the PIN.
          <span aria-label={masked ? t('kb.masked') : undefined}>{masked ? '•'.repeat(Array.from(value).length) : value}</span>
        ) : (
          <span class="placeholder">{placeholder || ''}</span>
        )}
        <span class="kb-caret" />
      </div>

      {!numeric && !symbols && layout === 'en' && !masked ? (
        <div class="kb-row kb-quick">
          {['http://', 'https://', '/', '.'].map((value) => (
            <button class="kb-key quick" key={value} data-focusable onClick={() => append(value)} aria-label={value}>
              {value}
            </button>
          ))}
        </div>
      ) : null}

      <div class={`kb-rows ${numeric ? 'kb-rows-numeric' : ''}`}>
        {rows.map((row, rowIndex) => (
          <div
            class={`kb-row ${numeric && row === '0' ? 'kb-row-center' : ''}`}
            key={`${numeric ? 'num' : layout}-${numeric ? '' : symbols}-${rowIndex}`}
          >
            {numeric && row === '0' ? (
              <button
                class="kb-key kb-clear-red"
                data-focusable
                onClick={() => onChange('')}
                aria-label={t('kb.clear')}
              >
                {t('kb.clearShort')}
              </button>
            ) : null}
            {row.split('').map((char) => {
              const label = !symbols && shift ? char.toUpperCase() : char;
              return (
                <button
                  class="kb-key"
                  key={char}
                  data-focusable
                  data-autofocus={numeric && rowIndex === 0 && char === '1' ? '' : undefined}
                  onClick={() => append(char)}
                  aria-label={label}
                >
                  {label}
                </button>
              );
            })}
            {numeric && row === '0' ? (
              <button
                class="kb-key action kb-backspace"
                data-focusable
                onClick={backspace}
                aria-label={t('kb.backspace')}
              >
                <Delete size={20} />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {numeric ? null : (
      <div class="kb-tools">
        <button
          class={`kb-key wide ${shift ? 'action' : ''}`}
          data-focusable
          onClick={() => setShift((current) => !current)}
          aria-label={t('kb.shift')}
        >
          ⇧ {t('kb.shift')}
        </button>
        <button
          class="kb-key wide"
          data-focusable
          onClick={() => {
            rememberKeyPos();
            setSymbols(false);
            setLayout((current) => (current === 'ru' ? 'en' : 'ru'));
          }}
        >
          {layout === 'ru' ? t('kb.ru') : t('kb.en')}
        </button>
        <button
          class={`kb-key wide ${symbols ? 'action' : ''}`}
          data-focusable
          onClick={() => {
            rememberKeyPos();
            setSymbols((current) => !current);
          }}
        >
          !#+
        </button>
        <button class="kb-key space" data-focusable onClick={() => append(' ')}>
          {t('kb.space')}
        </button>
        <button class="kb-key wide action" data-focusable onClick={backspace} aria-label={t('kb.backspace')}>
          <Delete size={20} /> {t('kb.backspace')}
        </button>
        <button class="kb-key wide" data-focusable onClick={() => onChange('')} aria-label={t('kb.clear')}>
          <X size={18} /> {t('kb.clear')}
        </button>
        <button class="kb-key wide action" data-focusable onClick={() => (onDone ? onDone() : undefined)}>
          {t('kb.done')}
        </button>
      </div>
      )}
      {numeric ? null : <div class="kb-hint">{t('kb.hint')}</div>}
    </div>
  );
}
