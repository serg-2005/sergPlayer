export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: number;
  at: number;
  level: LogLevel;
  category: string;
  message: string;
  data?: unknown;
}

type Listener = (entries: LogEntry[]) => void;

const MAX_ENTRIES = 400;
const entries: LogEntry[] = [];
const listeners = new Set<Listener>();
let nextId = 1;
let mirrorToConsole = true;
let mirrorDebug = false;

function emit(): void {
  const snapshot = entries.slice();
  for (const listener of listeners) listener(snapshot);
}

export function setDebugMirror(on: boolean): void {
  mirrorDebug = on;
}

export function log(level: LogLevel, category: string, message: string, data?: unknown): void {
  const entry: LogEntry = { id: nextId++, at: Date.now(), level, category, message, data };
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  if (mirrorToConsole && (level !== 'debug' || mirrorDebug)) {
    const prefix = `[asp:${category}]`;
    const args: unknown[] = [prefix, message];
    if (data !== undefined) args.push(data);
    if (level === 'error') console.error(...args);
    else if (level === 'warn') console.warn(...args);
    else if (level === 'debug') console.debug(...args);
    else console.info(...args);
  }
  emit();
}

export const logger = {
  debug: (category: string, message: string, data?: unknown) => log('debug', category, message, data),
  info: (category: string, message: string, data?: unknown) => log('info', category, message, data),
  warn: (category: string, message: string, data?: unknown) => log('warn', category, message, data),
  error: (category: string, message: string, data?: unknown) => log('error', category, message, data),
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener(entries.slice());
    return () => listeners.delete(listener);
  },
  snapshot(): LogEntry[] {
    return entries.slice();
  },
  clear(): void {
    entries.length = 0;
    emit();
  },
};

export function installGlobalErrorHandlers(): void {
  window.addEventListener('error', (event) => {
    logger.error('window', event.message || 'Unhandled error', {
      file: event.filename,
      line: event.lineno,
      column: event.colno,
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    logger.error('promise', reason instanceof Error ? reason.message : String(reason));
  });
}
