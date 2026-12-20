/**
 * Opening an external http(s) link from the app. The core had no such helper:
 * on webOS the system browser is launched through Luna (applicationManager),
 * with a PalmServiceBridge fallback; elsewhere a noopener window.open is used.
 * Only http(s) is allowed — javascript:/data:/file: and friends are rejected.
 */
import { logger } from './logger';
import { platformInfo } from './platform';

const BROWSER_APP = 'com.webos.app.browser';
const LAUNCH_SERVICE = 'luna://com.webos.applicationManager';

interface ExternalHost {
  webOS?: {
    service?: {
      request: (
        service: string,
        options: {
          method: string;
          parameters: Record<string, unknown>;
          onSuccess: (result: unknown) => void;
          onFailure: (error: unknown) => void;
        },
      ) => void;
    };
  };
  PalmServiceBridge?: new () => {
    call: (uri: string, params: string) => void;
    onservicecallback: ((response: string) => void) | null;
  };
  AndroidHost?: {
    openExternalUrl?: (url: string) => boolean;
  };
}

function host(): ExternalHost {
  return window as unknown as ExternalHost;
}

function launchViaLuna(url: string): boolean {
  const current = host();
  const parameters = { id: BROWSER_APP, params: { target: url } };
  if (current.webOS?.service?.request) {
    try {
      current.webOS.service.request(LAUNCH_SERVICE, {
        method: 'launch',
        parameters,
        onSuccess: () => undefined,
        onFailure: (error) => logger.warn('external', 'Не удалось открыть браузер', error),
      });
      return true;
    } catch (error) {
      logger.warn('external', 'Ошибка запуска браузера', error);
    }
  }
  if (current.PalmServiceBridge) {
    try {
      const bridge = new current.PalmServiceBridge();
      bridge.onservicecallback = (response) => {
        try {
          const parsed = JSON.parse(response) as { returnValue?: boolean; errorText?: string };
          if (parsed.returnValue === false) logger.warn('external', parsed.errorText || 'Браузер не открылся');
        } catch {
          /* ignore malformed callback */
        }
      };
      bridge.call(`${LAUNCH_SERVICE}/launch`, JSON.stringify(parameters));
      return true;
    } catch (error) {
      logger.warn('external', 'Ошибка PalmServiceBridge', error);
    }
  }
  return false;
}

/** Opens an http(s) URL externally; returns false for unsafe/unsupported URLs. */
export function openExternalUrl(url: string): boolean {
  const target = String(url || '').trim();
  if (!/^https?:\/\//i.test(target)) {
    logger.warn('external', `Отклонён небезопасный адрес: ${target.slice(0, 80)}`);
    return false;
  }
  try {
    new URL(target);
  } catch {
    logger.warn('external', 'Некорректный адрес');
    return false;
  }

  if (platformInfo().isWebOS && launchViaLuna(target)) return true;

  const androidHost = host().AndroidHost;
  if (typeof androidHost?.openExternalUrl === 'function') {
    try {
      if (androidHost.openExternalUrl(target)) return true;
    } catch (error) {
      logger.warn('external', 'Ошибка AndroidHost.openExternalUrl', error);
    }
  }

  try {
    // noopener severs the opener reference; a successful call returns null in
    // some browsers, so success is "did not throw" rather than a truthy handle.
    window.open(target, '_blank', 'noopener');
    return true;
  } catch (error) {
    logger.warn('external', 'window.open не сработал', error);
    return false;
  }
}