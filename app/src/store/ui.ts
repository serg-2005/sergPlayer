import { signal } from '@preact/signals';
import type { SourceConfig, ToastMessage } from '../data/models';
import { focusElement, focusFirst } from '../core/focus';

export const toasts = signal<ToastMessage[]>([]);
let toastId = 1;

export function toast(text: string, tone: ToastMessage['tone'] = 'info', ttl = 3200): void {
  const message: ToastMessage = { id: toastId++, text, tone, ttl };
  toasts.value = [...toasts.value.slice(-3), message];
  setTimeout(() => {
    toasts.value = toasts.value.filter((item) => item.id !== message.id);
  }, ttl);
}

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

export type DialogRequest =
  | {
      kind: 'confirm';
      title: string;
      text?: string;
      confirmLabel?: string;
      cancelLabel?: string;
      danger?: boolean;
      onConfirm: () => void;
    }
  | {
      kind: 'select';
      title: string;
      text?: string;
      options: SelectOption[];
      value?: string;
      onSelect: (value: string) => void;
    }
  | {
      kind: 'input';
      title: string;
      label?: string;
      value: string;
      placeholder?: string;
      maxLength?: number;
      language?: 'ru' | 'en';
      /** Mask the typed value (PIN entry): the field shows dots, never text. */
      password?: boolean;
      /** Use the platform text field (system keyboard) instead of the on-screen one. */
      native?: boolean;
      onApply: (value: string) => void;
    }
  | {
      kind: 'info';
      title: string;
      text: string;
    }
  | {
      kind: 'auth';
      title: string;
      login: string;
      password: string;
      onSubmit: (login: string, password: string) => void;
    }
  | {
      kind: 'source';
      source?: SourceConfig;
      onSaved?: (source: SourceConfig) => void;
    }
  | {
      kind: 'phone';
      /** Phone page is opened to run a search on the TV, not to add a source. */
      search?: boolean;
    }
  | {
      kind: 'feedback';
    };

export const dialogStack = signal<DialogRequest[]>([]);
const focusMemory: (HTMLElement | null)[] = [];
export const currentDialog = () => dialogStack.value[dialogStack.value.length - 1] ?? null;

export function openDialog(dialog: DialogRequest): void {
  focusMemory.push(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  dialogStack.value = [...dialogStack.value, dialog];
}

export function closeDialog(): boolean {
  if (!dialogStack.value.length) return false;
  const previous = focusMemory.pop() || null;
  dialogStack.value = dialogStack.value.slice(0, -1);
  requestAnimationFrame(() => {
    if (previous && document.contains(previous) && previous.offsetParent !== null) {
      focusElement(previous);
      return;
    }
    if (dialogStack.value.length) focusFirst('overlay');
  });
  return true;
}

export function hasDialog(): boolean {
  return dialogStack.value.length > 0;
}
