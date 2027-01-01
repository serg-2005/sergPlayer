import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, Check, ChevronRight, Lock, Pencil, Plus, RotateCcw, Send, Smartphone } from 'lucide-preact';
import type { SourceConfig, SourceType } from '../../data/models';
import { activeScopeId, focusElement, focusFirst, focusedElement, recoverFocusInScope, setActiveScope, type ScopeId } from '../../core/focus';
import { t, lang, localizeText } from '../../core/i18n';
import { pushKeyHandler } from '../../core/input';
import {
  openDialog,
  closeDialog,
  dialogStack,
  type DialogRequest,
  type ReorderItem,
  type SelectOption,
} from '../../store/ui';
import { playerOpen } from '../../media/player-state';
import { phoneSearchRequest } from '../../store/search';
import { navigate } from '../../core/router';
import { addSource, removeSource, sources, updateSource } from '../../store/sources';
import { settings, updateSettings } from '../../core/settings';
import { forgetSourceRuntime, ensurePlaylist } from '../../store/data';
import { deletePlaylistCache } from '../../data/cache';
import { toast } from '../../store/ui';
import { loadSourceConfig } from '../../data/source-loader';
import { describeFetchError } from '../../data/fetch';
import { phonePageUrl, phonePlaylistName, type PhoneServerInfo } from '../../core/phone-add';
import { activePhoneServer } from '../../core/phone-active';
import { createHostDeps, isPhoneKeepAlive } from '../../modules/deps';
import { installModuleZip, setModuleEnabled, uninstallModule } from '../../modules/installer';
import { engines, findEngine, moduleRecords } from '../../modules/registry';
import {
  ackPhoneActions,
  ackPhoneModuleActions,
  ackPhoneModules,
  ackPhonePending,
  fetchPhoneActions,
  takePhoneSearch,
  fetchPhoneModuleActions,
  pendingPhoneModules,
  pendingPhonePlaylists,
  phoneServiceSupported,
  startPhoneServer,
  stopPhoneServer,
  syncPhoneModules,
  syncPhoneSources,
} from '../../core/phone-service';
import { QrCode } from './QrCode';
import { Spinner } from './common';
import { VirtualKeyboard } from './VirtualKeyboard';
import { launchHomebrewChannel, skipUpdateVersion, type UpdateInfo } from '../../core/updates';
import {
  activeProfileId,
  activeProfiles,
  createProfile,
  DEFAULT_PROFILE_ID,
  deleteProfile,
  PROFILE_COLORS,
  switchProfile,
  updateProfile,
  type FamilyProfile,
} from '../../store/profiles';

function DialogShell({
  title,
  wide,
  children,
  foot,
}: {
  title: string;
  wide?: boolean;
  children: ComponentChildren;
  foot?: JSX.Element;
}): JSX.Element {
  return (
    <div class={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
      <div class="dialog-head">
        <div class="dialog-title">{title}</div>
      </div>
      <div class="dialog-body">{children}</div>
      {foot ? <div class="dialog-foot">{foot}</div> : null}
    </div>
  );
}

function ConfirmDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'confirm' }> }): JSX.Element {
  return (
    <DialogShell
      title={dialog.title}
      foot={
        <>
          <button class="btn" data-focusable data-autofocus onClick={() => closeDialog()}>
            {dialog.cancelLabel || t('common.cancel')}
          </button>
          <button
            class={`btn ${dialog.danger ? 'danger' : 'primary'}`}
            data-focusable
            onClick={() => {
              closeDialog();
              dialog.onConfirm();
            }}
          >
            {dialog.confirmLabel || t('common.yes')}
          </button>
        </>
      }
    >
      {dialog.text ? <div class="dialog-text" style={{ padding: 0 }}>{dialog.text}</div> : <span />}
    </DialogShell>
  );
}

function renderSelectOptionLabel(label: string): JSX.Element | string {
  if (label.startsWith('✓ ')) {
    return (
      <>
        <span style={{ color: '#4ade80', fontWeight: 700 }}>✓</span>
        {label.slice(1)}
      </>
    );
  }
  if (label.startsWith('✗ ')) {
    return (
      <>
        <span style={{ color: '#f87171', fontWeight: 700 }}>✗</span>
        {label.slice(1)}
      </>
    );
  }
  return label;
}

function SelectDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'select' }> }): JSX.Element {
  return (
    <DialogShell
      title={dialog.title}
      foot={
        <button class="btn" data-focusable onClick={() => closeDialog()}>
          {t('common.cancel')}
        </button>
      }
    >
      {dialog.text ? <div class="dialog-text" style={{ padding: '0 0 0.8rem' }}>{dialog.text}</div> : null}
      <div class="dialog-options">
        {dialog.options.map((option: SelectOption) => {
          const selected = option.value === dialog.value;
          return (
            <button
              class="option-row"
              data-focusable
              data-autofocus={selected ? '' : undefined}
              onClick={() => {
                closeDialog();
                dialog.onSelect(option.value);
              }}
            >
              {option.badge ? <span class="option-lang-badge">{option.badge}</span> : null}
              <span class="list-main">
                <span class="list-title">{renderSelectOptionLabel(option.label)}</span>
                {option.description || option.chips?.length ? (
                  <span class="list-sub option-meta-row">
                    {option.description ? <span>{option.description}</span> : null}
                    {option.chips?.length ? (
                      <span class="option-chips">
                        {option.chips.map((chip) => (
                          <span class="option-chip" key={chip}>
                            {chip}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </span>
              {selected ? (
                <span class="option-check">
                  <Check size={20} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </DialogShell>
  );
}

function ReorderDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'reorder' }> }): JSX.Element {
  const [items, setItems] = useState<ReorderItem[]>(() => dialog.items);
  const listRef = useRef<HTMLDivElement | null>(null);

  const move = (index: number, delta: -1 | 1): void => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setItems(next);
    dialog.onChange(next.map((item) => item.id));
    const preferDir = delta === -1 ? (target > 0 ? 'up' : 'down') : (target < next.length - 1 ? 'down' : 'up');
    const fallbackDir = preferDir === 'up' ? 'down' : 'up';
    requestAnimationFrame(() => {
      const root = listRef.current;
      if (!root) return;
      const escapedId = moved.id.replace(/"/g, '\\"');
      const primary = root.querySelector<HTMLButtonElement>(`button[data-reorder-btn="${escapedId}:${preferDir}"]:not([disabled])`);
      const secondary = root.querySelector<HTMLButtonElement>(`button[data-reorder-btn="${escapedId}:${fallbackDir}"]:not([disabled])`);
      const btn = primary || secondary || root.querySelector<HTMLButtonElement>('button[data-reorder-btn]:not([disabled])');
      if (btn) focusElement(btn);
    });
  };

  const reset = (): void => {
    if (!dialog.onReset) return;
    const next = dialog.onReset();
    setItems(next);
    dialog.onChange(next.map((item) => item.id));
  };

  return (
    <DialogShell
      title={dialog.title}
      foot={
        <>
          {dialog.onReset ? (
            <button class="btn" data-focusable onClick={reset}>
              <RotateCcw size={16} /> {t('home.reset')}
            </button>
          ) : null}
          <button
            class="btn primary"
            data-focusable
            data-autofocus={items.length <= 1 ? '' : undefined}
            onClick={() => closeDialog()}
          >
            {t('common.done')}
          </button>
        </>
      }
    >
      {dialog.subtitle ? <div class="dialog-text" style={{ padding: '0 0 0.8rem' }}>{dialog.subtitle}</div> : null}
      <div class="row-order-list" ref={listRef}>
        {items.map((item, index) => {
          const isFirst = index === 0;
          const isLast = index === items.length - 1;
          return (
            <div class="row-order-item" key={item.id}>
              <span class="row-order-num">{index + 1}</span>
              <span class="row-order-label">
                {item.label}
                {item.detail ? <span class="list-sub" style={{ display: 'block', fontWeight: 400 }}>{item.detail}</span> : null}
              </span>
              <div class="row-order-actions">
                <button
                  class="btn"
                  data-focusable
                  data-reorder-btn={`${item.id}:up`}
                  data-disabled={isFirst ? 'true' : undefined}
                  disabled={isFirst}
                  onClick={() => move(index, -1)}
                  aria-label={t('home.moveUp', { label: item.label })}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  class="btn"
                  data-focusable
                  data-reorder-btn={`${item.id}:down`}
                  data-autofocus={index === 0 && items.length > 1 ? '' : undefined}
                  data-disabled={isLast ? 'true' : undefined}
                  disabled={isLast}
                  onClick={() => move(index, 1)}
                  aria-label={t('home.moveDown', { label: item.label })}
                >
                  <ArrowDown size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </DialogShell>
  );
}

function InputDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'input' }> }): JSX.Element {
  const [value, setValue] = useState(dialog.value);
  const apply = (): void => {
    dialog.onApply(value.trim());
    closeDialog();
  };
  return (
    <DialogShell
      title={dialog.title}
      wide
      foot={
        <>
          <button class="btn" data-focusable onClick={() => closeDialog()}>
            {t('common.cancel')}
          </button>
          <button class="btn primary" data-focusable onClick={apply}>
            {t('common.ok')}
          </button>
        </>
      }
    >
      <div class="dialog-label" style={{ marginBottom: '0.45rem' }}>{dialog.label || ''}</div>
      {(dialog.native ?? settings.value.nativeKeyboard) ? (
        <input
          class="text-input"
          data-focusable
          data-autofocus
          autofocus
          type={dialog.password ? 'password' : 'text'}
          value={value}
          maxLength={dialog.maxLength}
          placeholder={dialog.placeholder}
          onInput={(event) => setValue((event.currentTarget as HTMLInputElement).value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') apply();
          }}
        />
      ) : (
        <VirtualKeyboard
          value={value}
          onChange={setValue}
          onDone={apply}
          language={dialog.language || 'en'}
          maxLength={dialog.maxLength}
          placeholder={dialog.placeholder}
          masked={dialog.password}
        />
      )}
    </DialogShell>
  );
}

/** Module credentials: login and password in one dialog, password masked. */
function AuthDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'auth' }> }): JSX.Element {
  const [login, setLogin] = useState(dialog.login);
  const [password, setPassword] = useState(dialog.password);
  const ask = (title: string, value: string, onApply: (next: string) => void, masked = false): void => {
    openDialog({ kind: 'input', title, value, language: 'en', password: masked, onApply });
  };
  return (
    <DialogShell
      wide
      title={dialog.title}
      foot={
        <>
          <button class="btn" data-focusable onClick={() => closeDialog()}>
            {t('common.cancel')}
          </button>
          <button
            class="btn primary"
            data-focusable
            onClick={() => {
              dialog.onSubmit(login.trim(), password.trim());
              closeDialog();
            }}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.login')}</div>
          <button class="field-button" data-focusable data-autofocus onClick={() => ask(t('sources.login'), login, setLogin)}>
            <span class={`value ${login ? '' : 'is-empty'}`}>{login || t('sources.login')}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.password')}</div>
          <button class="field-button" data-focusable onClick={() => ask(t('sources.password'), password, setPassword, true)}>
            <span class={`value ${password ? '' : 'is-empty'}`}>{password ? '••••••••' : t('sources.password')}</span>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </DialogShell>
  );
}

function InfoDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'info' }> }): JSX.Element {
  return (
    <DialogShell
      title={dialog.title}
      foot={
        <button class="btn primary" data-focusable data-autofocus onClick={() => closeDialog()}>
          {t('common.close')}
        </button>
      }
    >
      <div class="dialog-text" style={{ padding: 0, whiteSpace: 'pre-wrap' }}>{dialog.text}</div>
    </DialogShell>
  );
}

/** Presentation order of the source-type picker (membership comes from the engine registry). */
const TYPE_ORDER: SourceType[] = ['auto', 'm3u', 'xtream', 'fxml', 'torrserve', 'json'];

function typeOptions(): { value: SourceType; label: string; description: string }[] {
  const byId = new Map(
    engines.value
      .filter((engine) => engine.kind === 'playlist' || engine.kind === 'api')
      .map((engine) => [engine.id, engine] as const),
  );
  return TYPE_ORDER.map((type) => {
    if (type === 'auto') {
      return { value: 'auto' as SourceType, label: t('sources.auto'), description: 'M3U, Xtream, FXML, JSON' };
    }
    const engine = byId.get(type);
    if (!engine) return null;
    return { value: type, label: engine.name, description: engine.meta?.description || '' };
  }).filter((option): option is NonNullable<typeof option> => option != null);
}

/** Downscales a picked image into a small cover data URL (max 640×360). */
function coverDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 640 / image.width, 360 / image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('no canvas'));
        return;
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('bad image'));
    };
    image.src = objectUrl;
  });
}

function SourceDialogView({
  dialog,
}: {
  dialog: Extract<DialogRequest, { kind: 'source' }>;
}): JSX.Element {
  const existing = dialog.source;
  const [type, setType] = useState<SourceType>(existing?.type ?? 'auto');
  const [name, setName] = useState(existing?.name ?? '');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [username, setUsername] = useState(existing?.username ?? '');
  const [password, setPassword] = useState(existing?.password ?? '');
  const [epgUrl, setEpgUrl] = useState(existing?.epgUrl ?? '');
  const [poster, setPoster] = useState(existing?.poster ?? '');
  const [makeDefault, setMakeDefault] = useState(!!existing && settings.value.defaultSourceId === existing.id);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{ ok: boolean; text: string } | null>(null);
  const options = typeOptions();
  const typeLabel = options.find((option) => option.value === type)?.label ?? type;

  const pickType = (): void => {
    openDialog({
      kind: 'select',
      title: t('dialog.sourceType'),
      options,
      value: type,
      onSelect: (value) => {
        setType(value as SourceType);
        setCheckResult(null);
      },
    });
  };

  const ask = (title: string, value: string, onApply: (next: string) => void, language: 'ru' | 'en' = 'en'): void => {
    openDialog({
      kind: 'input',
      title,
      value,
      language,
      placeholder: language === 'ru' ? t('sources.namePlaceholder') : t('sources.urlPlaceholder'),
      onApply,
    });
  };

  const validate = (): string => {
    if (!name.trim()) return t('sources.requiredName');
    if (!url.trim()) return t('sources.requiredUrl');
    if (type === 'xtream' && (!username.trim() || !password.trim())) return t('dialog.xtreamNeedCreds');
    // Module engines validate their own URL shape (custom URL schemes) — the
    // engine's meta.validateUrl decides.
    const engine = findEngine(type);
    if (engine?.meta?.validateUrl) {
      return engine.meta.validateUrl(url.trim()) ?? '';
    }
    if (!/^https?:\/\//i.test(url) && !/^\.?\//i.test(url) && !/^player_api\.php/i.test(url)) {
      return t('sources.invalidUrl');
    }
    return '';
  };

  const draft = (): SourceConfig => ({
    id: existing?.id || 'draft',
    name: name.trim(),
    type,
    url: url.trim(),
    username: username.trim() || undefined,
    password: password.trim() || undefined,
    epgUrl: epgUrl.trim() || undefined,
    createdAt: existing?.createdAt || Date.now(),
  });

  const check = async (): Promise<void> => {
    const validation = validate();
    if (validation) {
      setError(validation);
      setCheckResult(null);
      return;
    }
    setError('');
    setChecking(true);
    setCheckResult(null);
    try {
      const playlist = await loadSourceConfig(draft(), {
        includeVod: false,
        timeoutMs: settings.value.timeoutSec * 1000,
      });
      setCheckResult({
        ok: true,
        text: t('sources.checkOk', { n: playlist.items.length, g: playlist.groups.length }),
      });
    } catch (caught) {
      setCheckResult({ ok: false, text: `${t('sources.checkFail')}: ${describeFetchError(caught)}` });
    } finally {
      setChecking(false);
    }
  };

  const save = async (): Promise<void> => {
    const validation = validate();
    if (validation) {
      setError(validation);
      return;
    }
    setError('');
    let saved: SourceConfig;
    if (existing) {
      updateSource(existing.id, {
        name: name.trim(),
        type,
        url: url.trim(),
        username: username.trim() || undefined,
        password: password.trim() || undefined,
        epgUrl: epgUrl.trim() || undefined,
        poster: poster || undefined,
      });
      await deletePlaylistCache(existing.id);
      forgetSourceRuntime(existing.id);
      saved = {
        ...existing,
        name: name.trim(),
        type,
        url: url.trim(),
        username: username.trim() || undefined,
        password: password.trim() || undefined,
        epgUrl: epgUrl.trim() || undefined,
        poster: poster || undefined,
        updatedAt: Date.now(),
      };
      toast(t('sources.updatedToast'), 'success');
    } else {
      saved = addSource({
        name: name.trim(),
        type,
        url: url.trim(),
        username: username.trim() || undefined,
        password: password.trim() || undefined,
        epgUrl: epgUrl.trim() || undefined,
        poster: poster || undefined,
      });
      toast(t('sources.added'), 'success');
    }
    if (makeDefault) updateSettings({ defaultSourceId: saved.id });
    else if (settings.value.defaultSourceId === saved.id) updateSettings({ defaultSourceId: '' });
    closeDialog();
    dialog.onSaved?.(saved);
  };

  const onCoverFile = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      setPoster(await coverDataUrl(file));
    } catch {
      setError(t('sources.posterFailed'));
    }
  };

  const isXstream = type === 'xtream' || /player_api\.php|get\.php\?/i.test(url);

  return (
    <DialogShell
      wide
      title={existing ? t('dialog.editSource') : t('dialog.addSource')}
      foot={
        <>
          <button class="btn" data-focusable onClick={() => closeDialog()}>
            {t('common.cancel')}
          </button>
          <button class="btn" data-focusable data-disabled={checking ? 'true' : undefined} onClick={() => void check()} disabled={checking}>
            {checking ? t('sources.checking') : t('sources.check')}
          </button>
          <button class="btn primary" data-focusable onClick={() => void save()}>
            {existing ? t('dialog.saveEdit') : t('dialog.save')}
          </button>
        </>
      }
    >
      <div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.type')}</div>
          <button class="field-button" data-focusable onClick={pickType}>
            <span class="value">{typeLabel}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.name')}</div>
          <button class="field-button" data-focusable onClick={() => ask(t('sources.name'), name, setName, 'ru')}>
            <span class={`value ${name ? '' : 'is-empty'}`}>{name || t('sources.requiredName')}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.url')}</div>
          <button class="field-button" data-focusable onClick={() => ask(t('sources.url'), url, setUrl, 'en')}>
            <span class={`value ${url ? '' : 'is-empty'}`}>{url || 'https://…'}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.poster')}</div>
          <div class="source-poster-row">
            {poster ? (
              <img class="source-poster-thumb" src={poster} alt="" />
            ) : (
              <span class="source-poster-empty">{t('sources.posterNone')}</span>
            )}
            <button class="btn" data-focusable onClick={() => fileInput.current?.click()}>
              {t('sources.posterPick')}
            </button>
            {poster ? (
              <button
                class="btn"
                data-focusable
                onClick={() => {
                  setPoster('');
                  requestAnimationFrame(() => recoverFocusInScope('overlay'));
                }}
              >
                {t('sources.posterRemove')}
              </button>
            ) : null}
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => void onCoverFile(event)} />
          </div>
        </div>
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.defaultTitle')}</div>
          <button class="field-button" data-focusable onClick={() => setMakeDefault(!makeDefault)}>
            <span class="value">{makeDefault ? t('common.on') : t('common.off')}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        {isXstream ? (
          <>
            <div class="dialog-field">
              <div class="dialog-label">{t('sources.login')}</div>
              <button class="field-button" data-focusable onClick={() => ask(t('sources.login'), username, setUsername, 'en')}>
                <span class={`value ${username ? '' : 'is-empty'}`}>{username || '—'}</span>
                <ChevronRight size={18} />
              </button>
            </div>
            <div class="dialog-field">
              <div class="dialog-label">{t('sources.password')}</div>
              <button class="field-button" data-focusable onClick={() => ask(t('sources.password'), password, setPassword, 'en')}>
                <span class={`value ${password ? '' : 'is-empty'}`}>{password ? '•'.repeat(Math.min(18, password.length)) : '—'}</span>
                <ChevronRight size={18} />
              </button>
            </div>
          </>
        ) : null}
        <div class="dialog-field">
          <div class="dialog-label">{t('sources.epg')}</div>
          <button class="field-button" data-focusable onClick={() => ask(t('sources.epg'), epgUrl, setEpgUrl, 'en')}>
            <span class={`value ${epgUrl ? '' : 'is-empty'}`}>{epgUrl || 'https://…/xmltv.xml'}</span>
            <ChevronRight size={18} />
          </button>
        </div>
        {checkResult ? <div class={`check-result ${checkResult.ok ? 'ok' : 'err'}`}>{checkResult.text}</div> : null}
        {error ? <div class="dialog-error">{error}</div> : null}
      </div>
    </DialogShell>
  );
}

function PhoneImportDialogView({ search = false }: { search?: boolean }): JSX.Element {
  const [server, setServer] = useState<PhoneServerInfo | null>(null);
  const [phase, setPhase] = useState<'starting' | 'waiting' | 'imported' | 'error'>('starting');
  const [message, setMessage] = useState('');
  const url = phonePageUrl(server);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let token = '';
    let serverInfo: PhoneServerInfo | null = null;
    const handledPending = new Set<string>();
    const handledActions = new Set<string>();
    const handledModuleUploads = new Set<string>();
    const handledModuleActions = new Set<string>();
    const moduleDeps = createHostDeps();

    const moduleInfos = (): { id: string; name: string; kind: 'engine' | 'parser' | 'plugin' | 'skin'; version: string; enabled: boolean; builtin: boolean }[] =>
      moduleRecords.value.map((record) => ({
        id: record.id,
        name: localizeText(record.manifest.name, lang.value, record.id),
        kind: record.manifest.kind,
        version: record.manifest.version,
        enabled: record.enabled,
        builtin: record.builtin,
      }));

    if (!phoneServiceSupported()) {
      setPhase('error');
      setMessage(t('phone.onlyTv'));
      return;
    }

    const applyAction = async (action: Awaited<ReturnType<typeof fetchPhoneActions>>[number]): Promise<boolean> => {
      const existing = sources.value.find((source) => source.id === action.source.id);
      if (!existing) return false;
      if (action.action === 'delete') {
        removeSource(existing.id);
        forgetSourceRuntime(existing.id);
        toast(t('phone.deleted'), 'info');
        return true;
      }
      const patch: Partial<SourceConfig> = {
        name: action.source.name,
        type: action.source.type as SourceConfig['type'],
        url: action.source.url,
        epgUrl: action.source.epgUrl || undefined,
        username: action.source.username || undefined,
      };
      if (action.source.password) patch.password = action.source.password;
      updateSource(existing.id, patch);
      forgetSourceRuntime(existing.id);
      const updated = sources.value.find((source) => source.id === existing.id);
      if (updated) void ensurePlaylist(updated).catch(() => undefined);
      toast(t('phone.updated'), 'success');
      return true;
    };

    const poll = async (): Promise<void> => {
      if (cancelled || !token || !serverInfo) return;
      let items;
      try {
        items = await pendingPhonePlaylists(serverInfo, token, t('phone.defaultName'));
      } catch (error) {
        if (cancelled) return;
        setPhase('error');
        setMessage(error instanceof Error ? error.message : t('phone.offline'));
        timer = window.setTimeout(() => void poll(), 1500);
        return;
      }
      const actions = await fetchPhoneActions(serverInfo, token).catch(() => []);
      if (cancelled) return;

      // A query typed on the phone: leave the dialog and run it on the TV.
      const phoneQuery = await takePhoneSearch(serverInfo, token).catch(() => '');
      if (cancelled) return;
      if (phoneQuery) {
        phoneSearchRequest.value = { query: phoneQuery, at: Date.now() };
        closeDialog();
        navigate({ name: 'search' });
        return;
      }

      let changed = false;
      const actionIds: string[] = [];
      for (const action of actions) {
        if (handledActions.has(action.id)) continue;
        if (await applyAction(action)) {
          handledActions.add(action.id);
          actionIds.push(action.id);
          changed = true;
        }
      }
      if (actionIds.length) {
        await ackPhoneActions(serverInfo, token, actionIds).catch(() => undefined);
      }

      for (const item of items) {
        if (handledPending.has(item.url)) continue;
        const existing = sources.value.find((source) => source.url === item.url);
        if (existing) {
          const fallback = phonePlaylistName(item.url, t('phone.defaultName'));
          const patch: Partial<SourceConfig> = {
            type: item.type === 'auto' ? existing.type : item.type,
            epgUrl: item.epgUrl || existing.epgUrl,
            username: item.username || existing.username,
          };
          if (item.name !== fallback) patch.name = item.name;
          if (item.password) patch.password = item.password;
          updateSource(existing.id, patch);
          forgetSourceRuntime(existing.id);
          const updated = sources.value.find((source) => source.id === existing.id);
          if (updated) void ensurePlaylist(updated).catch(() => undefined);
          handledPending.add(item.url);
          toast(t('phone.updated'), 'success');
          changed = true;
        } else {
          const source = addSource({
            name: item.name,
            type: item.type,
            url: item.url,
            epgUrl: item.epgUrl,
            username: item.username,
            password: item.password,
          });
          handledPending.add(item.url);
          void ensurePlaylist(source).catch(() => undefined);
          changed = true;
        }
      }
      if (items.length) await ackPhonePending(serverInfo, token).catch(() => undefined);
      if (changed) {
        void syncPhoneSources(serverInfo, token, sources.value).catch(() => undefined);
        setPhase('imported');
        setMessage(items.length ? t('phone.added') : t('phone.updated'));
        if (items.length) toast(t('phone.added'), 'success');
      }

      // Modules from the phone: uploaded zips and enable/disable/delete commands.
      let modulesChanged = false;
      const uploads = await pendingPhoneModules(serverInfo, token).catch(() => []);
      if (cancelled) return;
      const uploadIds: string[] = [];
      for (const upload of uploads) {
        if (handledModuleUploads.has(upload.id)) continue;
        try {
          const bytes = Uint8Array.from(atob(upload.bytesBase64), (c) => c.charCodeAt(0));
          const result = await installModuleZip(bytes, moduleDeps);
          if (result.ok) toast(t('modules.toastInstalled'), 'success');
          else toast(`${t('modules.installFailed')}: ${result.error}`, 'error', 4500);
        } catch {
          toast(t('modules.invalidZip'), 'error', 4500);
        }
        handledModuleUploads.add(upload.id);
        uploadIds.push(upload.id);
        modulesChanged = true;
      }
      if (uploadIds.length) await ackPhoneModules(serverInfo, token, uploadIds).catch(() => undefined);

      const moduleActions = await fetchPhoneModuleActions(serverInfo, token).catch(() => []);
      if (cancelled) return;
      const moduleActionIds: string[] = [];
      for (const action of moduleActions) {
        if (handledModuleActions.has(action.id)) continue;
        if (!moduleRecords.value.some((record) => record.id === action.moduleId)) continue;
        try {
          if (action.action === 'enable') {
            const result = await setModuleEnabled(action.moduleId, true, moduleDeps);
            toast(result.ok ? t('modules.toastEnabled') : t('modules.installFailed'), result.ok ? 'success' : 'error');
          } else if (action.action === 'disable') {
            const result = await setModuleEnabled(action.moduleId, false, moduleDeps);
            toast(result.ok ? t('modules.toastDisabled') : t('modules.installFailed'), result.ok ? 'success' : 'error');
          } else {
            const result = await uninstallModule(action.moduleId);
            toast(result.ok ? t('modules.toastRemoved') : t('modules.installFailed'), result.ok ? 'success' : 'error');
          }
        } catch {
          toast(t('modules.installFailed'), 'error', 4000);
        }
        handledModuleActions.add(action.id);
        moduleActionIds.push(action.id);
        modulesChanged = true;
      }
      if (moduleActionIds.length) await ackPhoneModuleActions(serverInfo, token, moduleActionIds).catch(() => undefined);
      if (modulesChanged) void syncPhoneModules(serverInfo, token, moduleInfos()).catch(() => undefined);

      timer = window.setTimeout(() => void poll(), 800);
    };

    const boot = async (): Promise<void> => {
      try {
        const started = await startPhoneServer();
        if (cancelled) {
          void stopPhoneServer(started.token);
          return;
        }
        serverInfo = started;
        token = started.token;
        setServer(started);
        // Publish the room for the backup panel (F1b): it polls the same
        // server the phone page is talking to.
        activePhoneServer.value = started;
        if (!phonePageUrl(started)) {
          setPhase('error');
          setMessage(t('phone.noIp'));
          return;
        }
        await syncPhoneSources(started, token, sources.value).catch(() => undefined);
        void syncPhoneModules(started, token, moduleInfos()).catch(() => undefined);
        setPhase('waiting');
        void poll();
      } catch (error) {
        setPhase('error');
        setMessage(error instanceof Error ? error.message : t('phone.startFailed'));
      }
    };

    void boot();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      // Do not stop the service while a module (the torrent engine) holds a
      // keep-alive: stopping it wipes the engine and the module would keep
      // reporting "ready" while /torrent/* is dead.
      if (token && !isPhoneKeepAlive()) void stopPhoneServer(token);
      if (activePhoneServer.value && activePhoneServer.value.token === token) {
        activePhoneServer.value = null;
      }
    };
  }, []);

  return (
    <DialogShell
      wide
      title={search ? t('phone.searchTitle') : t('phone.title')}
      foot={
        <button class="btn" data-focusable data-autofocus onClick={() => closeDialog()}>
          {t('common.close')}
        </button>
      }
    >
      <div class="phone-add">
        <div class="phone-add-code">
          {url ? <QrCode value={url} label={t('phone.qrLabel')} /> : <Smartphone size={92} />}
        </div>
        <div class="phone-add-copy">
          <div class="phone-add-lead">{search ? t('phone.searchLead') : t('phone.lead')}</div>
          <ol class="phone-add-steps">
            <li>{t('phone.step1')}</li>
            <li>{t('phone.step2')}</li>
            <li>{t('phone.step3')}</li>
          </ol>
          {url ? (
            <div class="phone-add-url" title={url}>
              {url}
            </div>
          ) : null}
          {phase === 'error' ? (
            <div class="phone-add-status err">
              <span>{message}</span>
              <span class="phone-add-hint">{t('phone.offline')}</span>
            </div>
          ) : phase === 'imported' ? (
            <div class="phone-add-status ok">{message}</div>
          ) : (
            <div class="phone-add-status">
              <Spinner label="" />
              <span>{phase === 'starting' ? t('phone.starting') : t('phone.waiting')}</span>
            </div>
          )}
          <div class="phone-add-note">{t('phone.searchHint')}</div>
          <div class="phone-add-note">{t('phone.sameNetwork')}</div>
        </div>
      </div>
    </DialogShell>
  );
}

function FeedbackDialogView(): JSX.Element {
  return (
    <DialogShell
      title={t('feedback.title')}
      foot={
        <button class="btn" data-focusable data-autofocus onClick={() => closeDialog()}>
          {t('common.close')}
        </button>
      }
    >
      <div class="feedback-card">
        <img class="feedback-qr" src="./feedback-qr.png" alt={t('feedback.qrAlt')} />
        <div class="feedback-copy">
          <div class="feedback-title">
            <Send size={22} /> @sergplayer_bot
          </div>
          <div class="feedback-text">{t('feedback.text')}</div>
          <div class="feedback-hint">{t('feedback.hint')}</div>
        </div>
      </div>
    </DialogShell>
  );
}

function UpdateDialogView({ info }: { info: UpdateInfo }): JSX.Element {
  return (
    <DialogShell
      wide
      title={t('update.title')}
      foot={
        <>
          <button class="btn" data-focusable onClick={() => closeDialog()}>
            {t('update.later')}
          </button>
          <button
            class="btn"
            data-focusable
            onClick={() => {
              skipUpdateVersion(info.version);
              closeDialog();
            }}
          >
            {t('update.skipVersion')}
          </button>
          <button
            class="btn"
            data-focusable
            onClick={() => {
              void launchHomebrewChannel(true).then((ok) => {
                if (!ok) toast(t('update.homebrewMissing'), 'info');
              });
            }}
          >
            {t('update.addRepo')}
          </button>
          <button
            class="btn primary"
            data-focusable
            data-autofocus
            onClick={() => {
              void launchHomebrewChannel(false).then((ok) => {
                if (!ok) toast(t('update.homebrewMissing'), 'info');
              });
            }}
          >
            {t('update.openHomebrew')}
          </button>
        </>
      }
    >
      <div class="feedback-card">
        <QrCode value={info.ipkUrl || info.htmlUrl} />
        <div class="feedback-copy">
          <div class="feedback-title">{t('update.versions', { current: info.currentVersion, next: info.version })}</div>
          <div class="feedback-hint" style={{ marginTop: '0.35rem' }}>{t('update.whatsNew')}</div>
          <div class="update-notes">{info.notes || t('update.noNotes')}</div>
          <div class="feedback-hint" style={{ whiteSpace: 'pre-line' }}>{t('update.howToInstall')}</div>
        </div>
      </div>
    </DialogShell>
  );
}

function QrDialogView({ dialog }: { dialog: Extract<DialogRequest, { kind: 'qr' }> }): JSX.Element {
  return (
    <DialogShell
      wide
      title={dialog.title}
      foot={
        <button class="btn" data-focusable data-autofocus onClick={() => closeDialog()}>
          {dialog.cancelLabel || t('common.cancel')}
        </button>
      }
    >
      <div class={`qr-dialog ${dialog.qrUrl ? '' : 'no-qr'}`}>
        {dialog.qrUrl ? (
          <div class="phone-add-code">
            <QrCode value={dialog.qrUrl} label={dialog.qrLabel || dialog.title} />
          </div>
        ) : null}
        <div class="qr-dialog-copy">
          {dialog.code ? (
            <div class="qr-dialog-pin-wrap">
              {dialog.codeLabel ? <div class="qr-dialog-pin-label">{dialog.codeLabel}</div> : null}
              <div class="qr-dialog-pin">{dialog.code}</div>
            </div>
          ) : null}
          <div class="qr-dialog-text">{dialog.text}</div>
          {dialog.url ? (
            <div class="phone-add-url" title={dialog.url}>
              {dialog.url}
            </div>
          ) : null}
          {dialog.statusText ? (
            <div class="phone-add-status">
              {settings.value.animations ? <Spinner label="" /> : null}
              <span>{dialog.statusText}</span>
            </div>
          ) : null}
        </div>
      </div>
    </DialogShell>
  );
}

function ProfilesDialogView({ initialManage }: { initialManage: boolean }): JSX.Element {
  const [manage, setManage] = useState(initialManage);
  const profiles = activeProfiles.value;
  const currentId = activeProfileId.value;

  const COLOR_LABELS: Record<string, string> = {
    '#3b82f6': t('profiles.colors.blue'),
    '#8b5cf6': t('profiles.colors.violet'),
    '#10b981': t('profiles.colors.green'),
    '#f59e0b': t('profiles.colors.amber'),
    '#ef4444': t('profiles.colors.red'),
    '#ec4899': t('profiles.colors.pink'),
  };

  const askPin = (profile: FamilyProfile, onOk: () => void): void => {
    if (!profile.pin) {
      onOk();
      return;
    }
    openDialog({
      kind: 'input',
      title: t('profiles.pinEnter', { name: profile.name }),
      value: '',
      password: true,
      maxLength: 4,
      language: 'en',
      onApply: (entered) => {
        if (entered.trim() === profile.pin) {
          // InputDialogView closes itself right after onApply; open the next dialog afterwards.
          setTimeout(onOk, 0);
        } else {
          toast(t('profiles.pinWrong'), 'error', 2500);
        }
      },
    });
  };

  const askPinThenSwitch = (profile: FamilyProfile): void => {
    if (!profile.pin || profile.id === currentId) {
      switchProfile(profile.id);
      closeDialog();
      toast(t('profiles.switched', { name: profile.name }), 'success', 2000);
      return;
    }
    askPin(profile, () => {
      switchProfile(profile.id);
      closeDialog();
      toast(t('profiles.switched', { name: profile.name }), 'success', 2000);
    });
  };

  const askAddProfile = (): void => {
    openDialog({
      kind: 'input',
      title: t('profiles.add'),
      value: '',
      placeholder: t('profiles.namePlaceholder'),
      maxLength: 32,
      onApply: (rawName) => {
        const name = rawName.trim();
        if (!name) return;
        const created = createProfile({ name });
        toast(t('profiles.created', { name: created.name }), 'success', 2500);
      },
    });
  };

  const openEditMenu = (profile: FamilyProfile): void => {
    const options: SelectOption[] = [
      { value: 'rename', label: t('profiles.rename') },
      { value: 'color', label: t('profiles.color') },
      {
        value: 'kids',
        label: `${profile.kids ? '✓ ' : ''}${t('profiles.kidsToggle')}`,
      },
      {
        value: 'pin',
        label: profile.pin ? t('profiles.pinRemove') : t('profiles.pinSet'),
      },
    ];
    if (profile.id !== DEFAULT_PROFILE_ID && profiles.length > 1) {
      options.push({ value: 'delete', label: t('profiles.delete') });
    }
    openDialog({
      kind: 'select',
      title: profile.name,
      options,
      onSelect: (action) => {
        if (action === 'rename') {
          openDialog({
            kind: 'input',
            title: t('profiles.rename'),
            value: profile.name,
            maxLength: 32,
            onApply: (val) => {
              const name = val.trim();
              if (name) updateProfile(profile.id, { name });
            },
          });
        } else if (action === 'color') {
          openDialog({
            kind: 'select',
            title: t('profiles.color'),
            value: profile.color,
            options: PROFILE_COLORS.map((hex) => ({
              value: hex,
              label: COLOR_LABELS[hex] || hex,
            })),
            onSelect: (hex) => updateProfile(profile.id, { color: hex }),
          });
        } else if (action === 'kids') {
          updateProfile(profile.id, { kids: !profile.kids });
        } else if (action === 'pin') {
          if (profile.pin) {
            updateProfile(profile.id, { pin: undefined });
          } else {
            openDialog({
              kind: 'input',
              title: t('profiles.pinSet'),
              value: '',
              password: true,
              maxLength: 4,
              language: 'en',
              onApply: (val) => {
                const digits = val.replace(/\D+/g, '');
                if (digits.length === 4) {
                  updateProfile(profile.id, { pin: digits });
                } else {
                  toast(t('profiles.pinInvalid'), 'error', 2500);
                }
              },
            });
          }
        } else if (action === 'delete') {
          openDialog({
            kind: 'confirm',
            title: t('profiles.delete'),
            text: t('profiles.deleteConfirm', { name: profile.name }),
            danger: true,
            confirmLabel: t('common.delete'),
            onConfirm: () => {
              if (deleteProfile(profile.id)) {
                toast(t('profiles.deleted', { name: profile.name }), 'info', 2500);
              }
            },
          });
        }
      },
    });
  };

  return (
    <DialogShell
      title={manage ? t('profiles.manageTitle') : t('profiles.title')}
      foot={
        <>
          <button class="btn" data-focusable onClick={() => setManage(!manage)}>
            <Pencil size={16} /> {manage ? t('common.done') : t('profiles.edit')}
          </button>
          <button class="btn primary" data-focusable onClick={askAddProfile}>
            <Plus size={16} /> {t('profiles.add')}
          </button>
          <button class="btn" data-focusable onClick={() => closeDialog()}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <div class="dialog-options">
        {profiles.map((profile, idx) => {
          const isCurrent = profile.id === currentId;
          const initial = (profile.name.trim()[0] || '?').toUpperCase();
          return (
            <button
              key={profile.id}
              class="option-row profile-row"
              data-focusable
              data-autofocus={isCurrent || (idx === 0 && !profiles.some((p) => p.id === currentId)) ? '' : undefined}
              onClick={() => (manage ? askPin(profile, () => openEditMenu(profile)) : askPinThenSwitch(profile))}
            >
              <span class="profile-avatar" style={{ background: profile.color }} aria-hidden="true">
                {initial}
              </span>
              <span class="list-main">
                <span class="list-title">
                  {profile.name}
                  {profile.kids ? <span class="profile-pill-tag">{t('profiles.kids')}</span> : null}
                  {profile.pin ? <Lock size={14} class="profile-lock-icon" /> : null}
                </span>
                {isCurrent ? <span class="list-sub">{t('profiles.current')}</span> : null}
              </span>
              {manage ? (
                <ChevronRight size={18} />
              ) : isCurrent ? (
                <span class="option-check">
                  <Check size={20} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </DialogShell>
  );
}

function renderDialog(dialog: DialogRequest): JSX.Element {
  switch (dialog.kind) {
    case 'confirm':
      return <ConfirmDialogView dialog={dialog} />;
    case 'select':
      return <SelectDialogView dialog={dialog} />;
    case 'reorder':
      return <ReorderDialogView dialog={dialog} />;
    case 'input':
      return <InputDialogView dialog={dialog} />;
    case 'info':
      return <InfoDialogView dialog={dialog} />;
    case 'auth':
      return <AuthDialogView dialog={dialog} />;
    case 'source':
      return <SourceDialogView dialog={dialog} />;
    case 'phone':
      return <PhoneImportDialogView search={Boolean(dialog.search)} />;
    case 'feedback':
      return <FeedbackDialogView />;
    case 'update':
      return <UpdateDialogView info={dialog.info} />;
    case 'qr':
      return <QrDialogView dialog={dialog} />;
    case 'profiles':
      return <ProfilesDialogView initialManage={Boolean(dialog.manage)} />;
    default:
      return <div />;
  }
}

export function DialogLayer(): JSX.Element | null {
  const stack = dialogStack.value;
  const previousScope = useRef<ScopeId>('content');
  const previousLength = useRef(0);
  const activeBackdropRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const length = stack.length;
    let raf = 0;
    let fallbackTimer = 0;
    if (length) {
      if (previousLength.current === 0) previousScope.current = activeScopeId();
      setActiveScope('overlay', { focus: false });
      if (length > previousLength.current) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!dialogStack.value.length) return;
          if (!focusFirst('overlay')) {
            fallbackTimer = window.setTimeout(() => {
              fallbackTimer = 0;
              if (!dialogStack.value.length) return;
              focusFirst('overlay');
            }, 220);
          }
        });
      } else if (length < previousLength.current) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (dialogStack.value.length) recoverFocusInScope('overlay');
        });
      }
    } else if (playerOpen.value) {
      const cur = focusedElement();
      if (!cur || !cur.closest('.player-layer')) {
        setActiveScope('overlay', { focus: false });
      }
    } else {
      setActiveScope(previousScope.current);
    }
    previousLength.current = length;
    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [stack.length]);

  useEffect(() => {
    const root = activeBackdropRef.current;
    if (!stack.length || !root || typeof MutationObserver === 'undefined') return;
    let raf = 0;
    const observer = new MutationObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (dialogStack.value.length && activeScopeId() === 'overlay') {
          recoverFocusInScope('overlay');
        }
      });
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'data-disabled', 'hidden'],
    });
    return () => {
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [stack.length]);

  useEffect(() => {
    const remove = pushKeyHandler((command) => {
      if (command === 'back' && dialogStack.value.length) {
        closeDialog();
        return true;
      }
      return false;
    });
    return remove;
  }, []);

  if (!stack.length) return null;

  return (
    <>
      {stack.map((dialog, index) => {
        const active = index === stack.length - 1;
        // The platform keyboard owns the lower third of the screen: lift the
        // dialogs that use it. The effective setting counts, not only the
        // per-request `native` flag (the search box relies on the setting).
        const top =
          dialog.kind === 'input' &&
          (dialog.top ?? (dialog.native ?? settings.value.nativeKeyboard));
        return (
          <div
            key={index}
            ref={active ? activeBackdropRef : undefined}
            class={`overlay-backdrop ${active && top ? 'dialog-top' : ''}`}
            data-nav-scope={active ? 'overlay' : undefined}
            style={active ? undefined : { display: 'none' }}
            aria-hidden={!active}
          >
            {renderDialog(dialog)}
          </div>
        );
      })}
    </>
  );
}

export function openInfoDialog(title: string, text: string): void {
  openDialog({ kind: 'info', title, text });
}

export function openSourceDialog(source?: SourceConfig, onSaved?: (source: SourceConfig) => void): void {
  openDialog({ kind: 'source', source, onSaved });
}

export function openPhoneImportDialog(): void {
  openDialog({ kind: 'phone' });
}

export function openUpdateDialog(info: UpdateInfo): void {
  openDialog({ kind: 'update', info });
}

export function openPhoneSearchDialog(): void {
  openDialog({ kind: 'phone', search: true });
}

export function openFeedbackDialog(): void {
  openDialog({ kind: 'feedback' });
}

export function openProfileSwitcherDialog(manage = false): void {
  openDialog({ kind: 'profiles', manage });
}
