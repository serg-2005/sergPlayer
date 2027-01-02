/** Domain model shared by parsers, storage, UI and the player. */

export type SourceType = 'm3u' | 'xtream' | 'fxml' | 'json' | 'xmltv' | 'torrserve' | 'auto';

export type FavoriteCategory = 'playlists' | 'parsers';

export type MediaKind = 'live' | 'movie' | 'page' | 'item';

export interface ActorCredit {
  name: string;
  photo?: string;
  slug?: string;
  id?: string;
}

export interface ExternalSubtitle {
  label: string;
  lang?: string;
  url: string;
  format?: 'srt' | 'vtt' | 'ass';
}

export interface MediaItem {
  /** Play standalone (no auto-advance queue) — e.g. a torrent selected in a list. */
  standalone?: boolean;
  /** Internal URL the owning parser can resolve to a detail (synopsis/poster). */
  detailUrl?: string;
  /** Parser id that owns this item when `url` is a play link (e.g. a magnet). */
  parserId?: string;
  /** `false` keeps a one-item page visible instead of auto-playing it: the
   *  page then works as a "read the description, then press play" screen. */
  directPlay?: boolean;
  /** Keep that one-item page in the list view too (an unknown multi-file
   *  release: the page is the only place its description is shown). */
  keepInList?: boolean;
  /** Release size as the catalog shows it ("3.85 ГБ"). */
  size?: string;
  /** Torrent swarm: how many peers seed and leech it. */
  seeds?: number;
  leeches?: number;
  /** Stable identifier inside a source (tvg-id, stream id or content hash). */
  id: string;
  /** Optional owning source id when items from multiple sources share a queue. */
  sourceId?: string;
  name: string;
  url: string;
  kind: MediaKind;
  logo?: string;
  group?: string;
  description?: string;
  /** Raw HTML description from the catalog; sanitized before rendering. */
  descriptionHtml?: string;
  /** Optional inline markup for the title (legacy <font color> quality marks). */
  nameHtml?: string;
  /** Prompt of a ForkPlayer search item (search_on). */
  searchOn?: string;
  number?: number;
  tvgId?: string;
  catchup?: string;
  catchupSource?: string;
  /** Additional URLs to try when the primary one fails (e.g. .ts next to .m3u8). */
  altUrls?: string[];
  /** External subtitle tracks bundled with the release (SRT/VTT/ASS). */
  subtitles?: ExternalSubtitle[];
  /** Per-item HTTP headers requested by the playlist (User-Agent / Referer). */
  headers?: Record<string, string>;
  /** Names for alternate audio tracks, in the order exposed by HLS.js. */
  audioNames?: string[];
  /** Prefer HLS.js over native playback to expose quality/audio track menus. */
  forceHlsjs?: boolean;
  /** Prefer native `<video>` HLS over HLS.js (e.g. CORS-restricted trailer streams). */
  forceNative?: boolean;
  /** Skip watch history, resume prompts, and skip-intro lookups (e.g. trailers). */
  noHistory?: boolean;
  /** Rating chip for catalog tiles (e.g. "КП 5.6"). */
  rating?: string;
  /** Quality mark at the bottom of the tile poster (e.g. «TS» / «CAM»). */
  quality?: string;
  /** VOD length in seconds when known. */
  duration?: number;
  /** Rich catalog metadata for structured description cards. */
  origTitle?: string;
  ratingImdb?: string;
  translation?: string;
  year?: string;
  country?: string;
  genres?: string;
  durationMin?: number;
  actors?: string[];
  actorProfiles?: ActorCredit[];
  directors?: string[];
  badge?: string;
  /** Numeric age rating (0, 6, 12, 16, 18, 21) used by Kids profile filtering. */
  age?: number;
}

export interface SourceConfig {
  id: string;
  name: string;
  type: SourceType;
  url: string;
  epgUrl?: string;
  username?: string;
  password?: string;
  /** Engine id from the module registry; defaults to the detected source type. */
  engine?: string;
  createdAt: number;
  updatedAt?: number;
  /** Cover image for the tile view: a downscaled data URL. */
  poster?: string;
}

export interface SortOption {
  value: string;
  label: string;
}

export interface PortalControlValue {
  value: string;
  label: string;
}

/** Optional header control declared by a catalog page (FXML extension). */
export interface PortalControl {
  id: string;
  type: 'select' | 'search';
  label: string;
  param: string;
  value?: string;
  values?: PortalControlValue[];
  placeholder?: string;
}

export interface LoadedPlaylist {
  sourceId: string;
  type: Exclude<SourceType, 'auto'>;
  title?: string;
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  fetchedAt: number;
  /** EPG endpoint discovered from the source (Xtream). */
  epgUrl?: string;
}

export interface CardQuery {
  id?: string;
  title: string;
  origTitle?: string;
  ru?: boolean;
  country?: string;
  year?: string;
  kind?: 'movie' | 'series';
  /** Original catalog kind (`movie` | `series` | `tvshow` | `humor`) for similar-releases lookup. */
  catalogKind?: 'movie' | 'series' | 'tvshow' | 'humor';
  kpId?: string;
  imdbId?: string;
  poster?: string;
  description?: string;
  /** True when invoked from the global Search screen (allows partial token matching). */
  freeSearch?: boolean;
}

export interface CardSearchContext {
  meta: MediaItem;
  /** Resource codes not yet scanned on the catalog server (auto-search on open). */
  missingResources?: string[];
  /** Optional human labels by resource code for progress indicator. */
  missingLabels?: Record<string, string>;
  /** Enables the "Find more" button on the card. */
  canSearchMore?: boolean;
  query: CardQuery;
}

/** A catalog page produced by an engine (portal-style browsing). */
export interface ParserPage {
  url: string;
  title: string;
  items: MediaItem[];
  groups: string[];
  warnings: string[];
  fetchedAt: number;
  nextPageUrl?: string;
  sorts?: SortOption[];
  sort?: string;
  sortParam?: string;
  /** Two-value sort shown as one A↕Z icon button (flips on click). */
  sortToggle?: boolean;
  controls?: PortalControl[];
  /** A release/file-list page renders as a list in both views: its value is
   *  the description panel and the file rows, not tiles. */
  forceList?: boolean;
  /** Page-level artwork and synopsis (a release page, a file list). */
  logo?: string;
  description?: string;
  descriptionHtml?: string;
  /** Optional card search context for background missing-resource & "Find more" resolution. */
  card?: CardSearchContext;
}

export interface EpgProgramme {
  channelId: string;
  title: string;
  description?: string;
  category?: string;
  start: number;
  stop: number;
}

export interface EpgChannel {
  id: string;
  names: string[];
  icon?: string;
}

export interface EpgData {
  channels: EpgChannel[];
  programmes: EpgProgramme[];
  fetchedAt: number;
}

export type Route =
  | { name: 'home' }
  | { name: 'tv'; sourceId?: string }
  | { name: 'sources' }
  | { name: 'source'; sourceId: string }
  | { name: 'portal'; sourceId: string; url: string; title?: string; categoryLabel?: string }
  | { name: 'search'; query?: string }
  | { name: 'favorites'; category?: FavoriteCategory }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'diagnostics' }
  | { name: 'dlna' }
  | { name: 'modules'; moduleId?: string; section?: 'engine' | 'parser' | 'plugin' | 'skin' | 'manage' | 'installed' | 'torrents' };

/** Release/file-list page an item was played from (a file inside a torrent
 *  release). Kept in history so reopening the entry can return to the file
 *  list instead of a single detached stream. */
export interface PlaybackListContext {
  /** Catalog page URL that renders the file rows (e.g. `rutor://torrent/123`). */
  pageUrl?: string;
  pageTitle?: string;
  /** Id of the played row on that page. */
  itemId?: string;
  /** Row position in the list, used when the page is rebuilt without ids. */
  index?: number;
  /** Linked catalog card id (e.g. `series:хутор:2026`) for progress & new-episode tracking. */
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  seriesTitle?: string;
  totalEpisodes?: number;
  poster?: string;
  catalogLatestNum?: number;
}

export interface HistoryEntry {
  key: string;
  sourceId: string;
  itemId: string;
  name: string;
  url: string;
  logo?: string;
  group?: string;
  kind: MediaKind;
  position: number;
  duration: number;
  updatedAt: number;
  /** Set when the item was a file of a release/file-list page. */
  list?: PlaybackListContext;
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  btih?: string;
  seriesKey?: string;
  seriesTitle?: string;
  season?: number;
  episode?: number;
  totalEpisodes?: number;
  watched?: boolean;
  /** Explicit "start over" marker; newer than the other side updatedAt -> reset wins. */
  restartAt?: number;
}

export interface SeriesWatchRecord {
  seriesKey: string;
  cardId?: string;
  kpId?: string;
  imdbId?: string;
  btih?: string;
  title: string;
  logo?: string;
  sourceId: string;
  pageUrl?: string;
  lastEntryKey?: string;
  lastItemUrl?: string;
  lastItemName?: string;
  lastPosition: number;
  lastDuration: number;
  watchedEpisodes: string[];
  lastSeason?: number;
  lastEpisode?: number;
  totalEpisodes?: number;
  knownLatestNum: number;
  newEpisodeLabel?: string;
  syncVer?: number;
  updatedAt: number;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'info' | 'success' | 'error';
  ttl?: number;
}

export interface FavoriteEntry {
  key: string;
  category: FavoriteCategory;
  sourceId: string;
  sourceName: string;
  item: MediaItem;
  addedAt: number;
  list?: PlaybackListContext;
}

export type DownloadState = 'idle' | 'loading' | 'ready' | 'error' | 'empty';

export interface SourceRuntime {
  sourceId: string;
  state: DownloadState;
  playlist?: LoadedPlaylist;
  epg?: EpgData;
  error?: string;
  progress?: string;
}
