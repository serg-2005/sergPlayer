export interface PlatformInfo {
  isWebOS: boolean;
  isTizen: boolean;
  webOSVersion: string;
  screen: string;
  userAgent: string;
}

export function platformInfo(): PlatformInfo {
  const ua = navigator.userAgent;
  const webosMatch = ua.match(/webOS\/([\d.]+)/i) || ua.match(/web0s/i);
  return {
    isWebOS: /web0s|webos/i.test(ua) || !!(window as unknown as { webOS?: unknown }).webOS,
    isTizen: /tizen/i.test(ua),
    webOSVersion: webosMatch ? (webosMatch[1] ?? '') : '',
    screen: `${window.innerWidth}×${window.innerHeight}`,
    userAgent: ua,
  };
}

/** Close the application the way webOS expects, with browser fallbacks. */
export function exitApp(): void {
  const w = window as unknown as {
    webOS?: { platformBack?: () => void };
    PalmSystem?: { platformBack?: () => void };
    close?: () => void;
  };
  if (typeof w.webOS?.platformBack === 'function') {
    try {
      w.webOS.platformBack();
      return;
    } catch {
      /* fall through */
    }
  }
  if (typeof w.PalmSystem?.platformBack === 'function') {
    try {
      w.PalmSystem.platformBack();
      return;
    } catch {
      /* fall through */
    }
  }
  try {
    if (typeof w.close === 'function') {
      w.close();
      return;
    }
  } catch {
    /* ignore */
  }
  try {
    history.back();
  } catch {
    /* ignore */
  }
}
