/**
 * Country codes from flag emoji in playlist names.
 *
 * IPTV playlists label sections like "StarNet (VPN 🇳🇱)" — the flag is two
 * regional-indicator code points, each offset from 'A'. Everything else is
 * left as "no country": unknown sections are never filtered out.
 */
const FLAG = /([\u{1F1E6}-\u{1F1FF}]{2})/u;

function letter(codePoint: number): string {
  return String.fromCharCode(codePoint - 0x1f1e6 + 65);
}

export function countryOf(text: string | undefined): string | null {
  const match = FLAG.exec(text || '');
  if (!match) return null;
  const [first, second] = [...match[1]];
  const code = letter(first.codePointAt(0)!) + letter(second.codePointAt(0)!);
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function flagOf(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(0x1f1e6 + code.charCodeAt(0) - 65, 0x1f1e6 + code.charCodeAt(1) - 65);
}

/** Localized country name; falls back to the code where Intl lacks the data. */
export function countryName(code: string, lang: string): string {
  try {
    const names = new Intl.DisplayNames([lang], { type: 'region' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}
