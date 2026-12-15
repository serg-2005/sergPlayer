export interface ParsedEpisodeInfo {
  season?: number;
  episode: number;
  totalEpisodes?: number;
  episodeKey: string;
}

const IGNORE_NUMBERS_RE = /\b(19\d{2}|20\d{2}|480p|720p|1080p|2160p|4k|x264|x265|h264|h265|mp4|mkv|avi|ac3|aac)\b/gi;

/**
 * Extracts season, episode, and optional total episode count from a file name,
 * torrent title, or catalog badge (e.g. `S02E07/17`, `2 сезон 7 серия`, `07.mkv`).
 */
export function parseEpisodeInfo(
  raw: string,
  indexHint?: number,
  totalHint?: number,
): ParsedEpisodeInfo | null {
  const text = String(raw || '').trim();
  const safeTotalHint = totalHint && totalHint > 1 ? Math.round(totalHint) : undefined;
  if (!text) {
    if (indexHint != null && indexHint >= 0) {
      const ep = indexHint + 1;
      return { episode: ep, totalEpisodes: safeTotalHint, episodeKey: `e${ep}` };
    }
    return null;
  }

  // S02E07/17 or S02E07 из 17 or S02E07
  let m = /\bs(\d{1,2})\s*[.\-_ ]?\s*e(\d{1,4})(?:\s*(?:\/|из|of)\s*(\d{1,4}))?/i.exec(text);
  if (m) {
    const season = Number(m[1]);
    const episode = Number(m[2]);
    const parsedTotal = m[3] ? Number(m[3]) : undefined;
    const totalEpisodes = Math.max(parsedTotal || 0, safeTotalHint || 0) || undefined;
    return { season, episode, totalEpisodes, episodeKey: `s${season}e${episode}` };
  }

  // 2x07 or 2x07/17
  m = /\b(\d{1,2})x(\d{1,4})(?:\s*(?:\/|из|of)\s*(\d{1,4}))?\b/i.exec(text);
  if (m) {
    const season = Number(m[1]);
    const episode = Number(m[2]);
    const parsedTotal = m[3] ? Number(m[3]) : undefined;
    const totalEpisodes = Math.max(parsedTotal || 0, safeTotalHint || 0) || undefined;
    return { season, episode, totalEpisodes, episodeKey: `s${season}e${episode}` };
  }

  // "2 сезон 7 серия" / "сезон 2 серия 7 из 12"
  m = /(?:(\d{1,2})\s*(?:сезон|season)|(?:сезон|season)\s*(\d{1,2}))[^\d]{0,20}(?:(\d{1,4})\s*(?:серия|сер\.?|эпизод|episode|ep\.?)|(?:серия|сер\.?|эпизод|episode|ep\.?)\s*(\d{1,4}))(?:\s*(?:\/|из|of)\s*(\d{1,4}))?/i.exec(
    text,
  );
  if (m) {
    const season = Number(m[1] || m[2]);
    const episode = Number(m[3] || m[4]);
    const parsedTotal = m[5] ? Number(m[5]) : undefined;
    const totalEpisodes = Math.max(parsedTotal || 0, safeTotalHint || 0) || undefined;
    return { season, episode, totalEpisodes, episodeKey: `s${season}e${episode}` };
  }

  // "Серия 7 из 12" / "7 серия" / "Episode 7" / "E07"
  m = /(?:(?:серия|сер\.?|эпизод|episode|ep\.?)\s*(\d{1,4})|(\d{1,4})\s*(?:серия|сер\.?|эпизод|episode))(?:\s*(?:\/|из|of)\s*(\d{1,4}))?/i.exec(
    text,
  );
  if (m) {
    const episode = Number(m[1] || m[2]);
    const parsedTotal = m[3] ? Number(m[3]) : undefined;
    const totalEpisodes = Math.max(parsedTotal || 0, safeTotalHint || 0) || undefined;
    return { episode, totalEpisodes, episodeKey: `e${episode}` };
  }

  // Standalone E07/12 or E07
  m = /\be(\d{1,4})(?:\s*(?:\/|из|of)\s*(\d{1,4}))?\b/i.exec(text);
  if (m) {
    const episode = Number(m[1]);
    const parsedTotal = m[2] ? Number(m[2]) : undefined;
    const totalEpisodes = Math.max(parsedTotal || 0, safeTotalHint || 0) || undefined;
    return { episode, totalEpisodes, episodeKey: `e${episode}` };
  }

  // Leading episode number in file names like "07. Title.mkv" or "07 - Title"
  const stripped = text.replace(IGNORE_NUMBERS_RE, ' ');
  m = /^(?:\[[^\]]*\]\s*)?(\d{1,3})\s*(?:[.\-_)]|\s+-)\s+/.exec(stripped);
  if (m) {
    const episode = Number(m[1]);
    if (episode > 0 && episode < 1000) {
      return { episode, totalEpisodes: safeTotalHint, episodeKey: `e${episode}` };
    }
  }

  if (indexHint != null && indexHint >= 0 && safeTotalHint) {
    const episode = indexHint + 1;
    return { episode, totalEpisodes: safeTotalHint, episodeKey: `e${episode}` };
  }
  return null;
}

export function episodeOrdinal(info: { season?: number; episode: number } | null | undefined): number {
  if (!info || !Number.isFinite(info.episode)) return 0;
  return (info.season || 1) * 10000 + info.episode;
}

export function compareEpisode(
  a: { season?: number; episode: number },
  b: { season?: number; episode: number },
): number {
  return episodeOrdinal(a) - episodeOrdinal(b);
}

export function formatEpisodeBadge(season?: number, episode?: number): string {
  if (!episode || !Number.isFinite(episode)) return '';
  const epStr = String(episode).padStart(2, '0');
  if (season && Number.isFinite(season)) {
    return `S${String(season).padStart(2, '0')}E${epStr}`;
  }
  return `E${epStr}`;
}

export function normalizeSeriesKey(title: string): string {
  return String(title || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bs\d{1,2}\s*[.\-_ ]?\s*e\d{1,4}.*$/i, '')
    .replace(/\b\d+\s*(?:сезон|season).*$/i, '')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, '');
}
