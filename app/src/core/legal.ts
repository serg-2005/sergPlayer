/** Legal surface: terms acceptance and the public docs/демо repository. */
export const TERMS_VERSION = '2026-12-05';

/** Public repo with the plugin docs, the AI prompt and the legal demo. */
export const PLUGINS_REPO = 'https://github.com/Webos-play/sergPlayer';
export const DEMO_PLAYLIST_URL = `${PLUGINS_REPO}/raw/main/oss/demo/demo.m3u`;
export const PLUGIN_DOC_URL = `${PLUGINS_REPO}/blob/main/oss/PLUGIN_API.md`;
export const AI_PROMPT_URL = `${PLUGINS_REPO}/blob/main/oss/AI_PROMPT.md`;
export const EULA_URL = `${PLUGINS_REPO}/blob/main/oss/EULA.md`;

const ACCEPTED_KEY = 'asp4.terms.accepted';

export function termsAccepted(): boolean {
  try {
    return localStorage.getItem(ACCEPTED_KEY) === TERMS_VERSION;
  } catch {
    return true;
  }
}

export function acceptTerms(): void {
  try {
    localStorage.setItem(ACCEPTED_KEY, TERMS_VERSION);
  } catch {
    /* storage unavailable: the session continues without persistence */
  }
}
