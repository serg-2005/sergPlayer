import { signal } from '@preact/signals';
import type { SourceConfig, ToastMessage } from '../data/models';
import type { UpdateInfo } from '../core/updates';
import { activeScopeId, focusElement, focusedElement, recoverFocusInScope, setActiveScope } from '../core/focus';
import { playerOpen } from '../media/player-state';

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
  badge?: string;
  chips?: string[];
}

export interface ReorderItem {
  id: string;
  label: string;
  detail?: string;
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
      kind: 'reorder';
      title: string;
      subtitle?: string;
      items: ReorderItem[];
      onChange: (orderedIds: string[]) => void;
      onReset?: () => ReorderItem[];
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
      /** Show the digits-only keypad (pin/quick code entry). */
      numeric?: boolean;
      /** Use the platform text field (system keyboard) instead of the on-screen one. */
      native?: boolean;
      /** Keep the dialog in the upper third (the system keyboard covers the
       *  bottom of the screen). Defaults to true for a native input field. */
      top?: boolean;
      /** Return `false` to keep the dialog open and clear the input (e.g. wrong PIN). */
      onApply: (value: string) => boolean | void;
      /** Optional callback invoked when the dialog is dismissed without applying. */
      onCancel?: () => void;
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
    }
  | {
      kind: 'update';
      info: UpdateInfo;
    }
  | {
      kind: 'qr';
      title: string;
      code?: string;
      codeLabel?: string;
      text: string;
      url?: string;
      qrUrl?: string;
      qrLabel?: string;
      statusText?: string;
      cancelLabel?: string;
    }
  | {
      kind: 'accountMenu';
      /** When true (startup askOnStart), Back/backdrop click cannot dismiss the picker. */
      locked?: boolean;
      onUnlocked?: () => void;
    }
  | {
      kind: 'accountEditor';
    }
  | {
      kind: 'avatar';
      title?: string;
      profileId: string;
      value?: string;
    }
  | {
      kind: 'devices';
    }
  | {
      kind: 'profileDeletedNotice';
      noticeId: string;
      profileId: string;
      profileName: string;
      fromDevice: string;
    }
  | {
      kind: 'deviceRemovedNotice';
      fromDevice: string;
    };

export const dialogStack = signal<DialogRequest[]>([]);
const focusMemory: (HTMLElement | null)[] = [];
let pendingRestore: HTMLElement | null = null;
export const currentDialog = () => dialogStack.value[dialogStack.value.length - 1] ?? null;

export function peekPendingRestore(): HTMLElement | null {
  return pendingRestore;
}

export function openDialog(dialog: DialogRequest): void {
  const remembered =
    pendingRestore && document.contains(pendingRestore)
      ? pendingRestore
      : focusedElement() || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  pendingRestore = null;
  focusMemory.push(remembered);
  dialogStack.value = [...dialogStack.value, dialog];
}

export function updateSelectDialog(target: DialogRequest, options: SelectOption[], text?: string): DialogRequest | null {
  const idx = dialogStack.value.indexOf(target);
  if (idx < 0 || target.kind !== 'select') return null;
  const updated: DialogRequest = {
    ...target,
    options: [...options],
    ...(text !== undefined ? { text } : {}),
  };
  const next = [...dialogStack.value];
  next[idx] = updated;
  dialogStack.value = next;
  return updated;
}

export function closeDialog(): boolean {
  if (!dialogStack.value.length) return false;
  const previous = focusMemory.pop() || null;
  pendingRestore = previous;
  dialogStack.value = dialogStack.value.slice(0, -1);
  requestAnimationFrame(() => {
    const target = pendingRestore;
    pendingRestore = null;
    if (dialogStack.value.length === 0 && playerOpen.value) {
      if (target && document.contains(target) && target.closest('.player-layer') && !target.hasAttribute('data-disabled')) {
        focusElement(target);
      }
      return;
    }
    if (
      target &&
      document.contains(target) &&
      target.offsetParent !== null &&
      !target.hasAttribute('data-disabled') &&
      !(target as HTMLButtonElement).disabled
    ) {
      focusElement(target);
      return;
    }
    if (dialogStack.value.length) {
      recoverFocusInScope('overlay');
    } else {
      const curScope = activeScopeId();
      if (curScope === 'overlay') setActiveScope('content');
      else recoverFocusInScope(curScope);
    }
  });
  return true;
}

export function hasDialog(): boolean {
  return dialogStack.value.length > 0;
}
