export interface PlatformInfo {
  isWebOS: boolean;
  isTizen: boolean;
  isAndroid: boolean;
  webOSVersion: string;
  screen: string;
  userAgent: string;
}

interface AndroidHostLike {
  exitApp?: () => void;
}

export function platformInfo(): PlatformInfo {
  const ua = navigator.userAgent;
  const webosMatch = ua.match(/webOS\/([\d.]+)/i) || ua.match(/web0s/i);
  const win = window as unknown as { webOS?: unknown; AndroidHost?: AndroidHostLike };
  return {
    isWebOS: /web0s|webos/i.test(ua) || !!win.webOS,
    isTizen: /tizen/i.test(ua),
    isAndroid: /android/i.test(ua) || !!win.AndroidHost,
    webOSVersion: webosMatch ? (webosMatch[1] ?? '') : '',
    screen: `${window.innerWidth}×${window.innerHeight}`,
    userAgent: ua,
  };
}

/** Close the application the way webOS expects, with browser fallbacks. */
export function exitApp(): void {
  const w = window as unknown as {
    webOS?: { platformBack?: () => void };
    PalmSystem?: { platformBack?: () => void; activate?: () => void };
    AndroidHost?: AndroidHostLike;
    close?: () => void;
  };
  if (typeof w.AndroidHost?.exitApp === 'function') {
    try {
      w.AndroidHost.exitApp();
      return;
    } catch {
      /* fall through */
    }
  }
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

/** Bring the webOS application window back to foreground on relaunch. */
export function activateAppWindow(): void {
  const w = window as unknown as {
    PalmSystem?: { activate?: () => void };
  };
  try {
    if (typeof w.PalmSystem?.activate === 'function') {
      w.PalmSystem.activate();
    }
  } catch {
    /* ignore */
  }
}
