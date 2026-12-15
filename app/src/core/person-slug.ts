const PERSON_CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** Transliterates Russian/Latin actor names into TorrentKino person slugs. */
export function slugifyPersonName(name: string): string {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return '';
  let out = '';
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i];
    out += ch in PERSON_CYR_TO_LAT ? PERSON_CYR_TO_LAT[ch] : ch;
  }
  return out
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
