/**
 * Shared TV-side bridge for the phone account editor page.
 * All mounted consumers (Settings QR card, Account editor) share one phone
 * server, one snapshot push loop and one edit-polling loop.
 */
import { lang, t } from '../core/i18n';
import {
  ackPhoneAccountEdit,
  acquirePhoneServer,
  pendingPhoneAccountEdit,
  phoneServiceSupported,
  pushPhoneAccountState,
  releasePhoneServer,
} from '../core/phone-service';
import { phoneAccountUrl, type PhoneServerInfo } from '../core/phone-add';
import { refreshCloudStatus } from './cloud-sync';
import {
  applyAccountPatch,
  buildAccountSnapshot,
  type AccountEditPatch,
  type AccountEditResult,
} from '../store/account-edit';

export interface AccountPhoneBridgeState {
  url: string;
  error: string;
  starting: boolean;
  revision: number;
  lastApplied?: AccountEditResult;
}

type Listener = (state: AccountPhoneBridgeState) => void;

const initial: AccountPhoneBridgeState = { url: '', error: '', starting: false, revision: 0 };
let state: AccountPhoneBridgeState = initial;
const listeners = new Set<Listener>();

let refs = 0;
let info: PhoneServerInfo | null = null;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let pushTimer: ReturnType<typeof setInterval> | undefined;
let working = false;
let applyingPatch = false;
let lastEdit: AccountEditResult | undefined;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function emit(patch: Partial<AccountPhoneBridgeState>): void {
  state = { ...state, ...patch, revision: state.revision + 1 };
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      /* isolate listener errors */
    }
  }
}

export function getAccountPhoneState(): AccountPhoneBridgeState {
  return state;
}

export function subscribeAccountPhone(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function pushSnapshot(edit?: AccountEditResult): Promise<void> {
  const s = info;
  if (!s) return;
  try {
    await pushPhoneAccountState(s, s.token, buildAccountSnapshot(edit ?? lastEdit));
  } catch {
    /* phone service busy/unavailable */
  }
}

export function pushAccountPhoneSnapshot(): void {
  void pushSnapshot(lastEdit);
}

function onLocalChange(): void {
  if (info && !applyingPatch) void pushSnapshot();
}

async function pollOnce(): Promise<void> {
  const s = info;
  if (!s || working) return;
  working = true;
  try {
    const edit = await pendingPhoneAccountEdit(s, s.token);
    if (!edit) return;
    const patch = { ...(edit.patch as unknown as AccountEditPatch), editId: edit.id };
    let result: AccountEditResult;
    applyingPatch = true;
    try {
      await applyAccountPatch(patch);
      result = { id: edit.id, ok: true };
    } catch (error) {
      result = { id: edit.id, ok: false, error: errorText(error) };
    } finally {
      applyingPatch = false;
    }
    lastEdit = result;
    await ackPhoneAccountEdit(s, s.token, edit.id).catch(() => undefined);
    await pushSnapshot(result);
    emit({ lastApplied: result });
  } catch {
    /* service unavailable: keep polling */
  } finally {
    working = false;
  }
}

function startTimers(): void {
  stopTimers();
  pollTimer = setInterval(() => void pollOnce(), 1500);
  pushTimer = setInterval(() => {
    if (!info) return;
    refreshCloudStatus();
    void pushSnapshot();
    emit({});
  }, 5000);
}

function stopTimers(): void {
  if (pollTimer) clearInterval(pollTimer);
  if (pushTimer) clearInterval(pushTimer);
  pollTimer = undefined;
  pushTimer = undefined;
}

async function startBridge(): Promise<void> {
  if (!phoneServiceSupported()) {
    emit({ starting: false, error: t('account.phoneUnsupported'), url: '' });
    return;
  }
  emit({ starting: true, error: '', url: '' });
  try {
    const started = await acquirePhoneServer();
    if (refs <= 0) {
      void releasePhoneServer(started.token).catch(() => undefined);
      return;
    }
    info = started;
    lastEdit = undefined;
    emit({ starting: false, error: '', url: phoneAccountUrl(started, lang.value) });
    void pushSnapshot();
    startTimers();
  } catch (error) {
    if (refs > 0) emit({ starting: false, error: errorText(error), url: '' });
  }
}

function stopBridge(): void {
  stopTimers();
  const current = info;
  info = null;
  lastEdit = undefined;
  working = false;
  state = initial;
  if (current) void releasePhoneServer(current.token).catch(() => undefined);
}

export function acquireAccountPhoneBridge(): () => void {
  refs += 1;
  if (refs === 1) {
    if (typeof window !== 'undefined') {
      window.addEventListener('asp4-account-changed', onLocalChange);
      window.addEventListener('asp4-vitrine-changed', onLocalChange);
    }
    void startBridge();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    refs = Math.max(0, refs - 1);
    if (refs === 0) {
      if (typeof window !== 'undefined') {
        window.removeEventListener('asp4-account-changed', onLocalChange);
        window.removeEventListener('asp4-vitrine-changed', onLocalChange);
      }
      stopBridge();
    }
  };
}
