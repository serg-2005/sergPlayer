/** Domain model shared by parsers, storage, UI and the player. */

export type SourceType = 'm3u' | 'xtream' | 'fxml' | 'json' | 'xmltv' | 'torrserve' | 'auto';

export type MediaKind = 'live' | 'movie' | 'page' | 'item';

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
  /** Per-item HTTP headers requested by the playlist (User-Agent / Referer). */
  headers?: Record<string, string>;
  /** Names for alternate audio tracks, in the order exposed by HLS.js. */
  audioNames?: string[];
  /** Prefer HLS.js over native playback to expose quality/audio track menus. */
  forceHlsjs?: boolean;
  /** VOD length in seconds when known. */
  duration?: number;
}

/** Optional per-source overrides of the provider identity. An unset field
 *  inherits the global Settings value; an empty string means "explicitly
 *  empty" (e.g. send no MAC for this playlist). */
export interface SourceProvider {
  proxyTemplate?: string;
  deviceMac?: string;
  deviceId?: string;
  userAgent?: string;
  /** Override the global "send identity" switch for this playlist. */
  sendIdentity?: boolean;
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
  demo?: boolean;
  /** Cover image for the tile view: a downscaled data URL. */
  poster?: string;
  /** Provider identity overrides for this playlist (see SourceProvider). */
  provider?: SourceProvider;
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
  | { name: 'portal'; sourceId: string; url: string; title?: string }
  | { name: 'search' }
  | { name: 'favorites' }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'diagnostics' }
  | { name: 'modules' };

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
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'info' | 'success' | 'error';
  ttl?: number;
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
