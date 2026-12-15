import type { LoadedPlaylist, SourceConfig, SourceType } from './models';
import type { EngineLoadOptions, EngineParseContext } from '../modules/types';
import { engineForContent, engineForSource, findEngine, parserForUrl } from '../modules/registry';
import { fetchText } from './fetch';
import { t } from '../core/i18n';
import { normalizeGithubUrl, resolveUrl } from '../core/utils';

export type LoadSourceOptions = EngineLoadOptions;

/**
 * Loads a source end-to-end through the engine registry: catalog parsers
 * claim their URLs first, an explicitly configured type resolves by engine id,
 * `auto` sources are sniffed with the engine detectors after the download.
 */
export async function loadSourceContent(
  sourceId: string,
  url: string,
  type: SourceType,
  options: LoadSourceOptions = {},
): Promise<LoadedPlaylist> {
  const ctx: EngineParseContext = { sourceId, url, type, options, source: options.source };

  // (a) Catalog parsers registered as modules own their URLs outright.
  const catalogParser = parserForUrl(url);
  if (catalogParser?.loadRoot) return catalogParser.loadRoot(ctx);

  // (b) An explicitly configured type resolves to the engine with that id.
  if (type !== 'auto') {
    const engine = findEngine(type);
    if (!engine) throw new Error(t('data.loaderParserDisabled', { type }));
    return engine.parse(ctx);
  }

  // (c) `auto` sources whose URL is claimed by an engine (custom URL
  // schemes, Xtream endpoints, page-parser sites) resolve before the download — their
  // responses carry no playlist markup a content sniffer could read.
  const claiming = engineForSource({ type, url });
  if (claiming) return claiming.parse(ctx);

  // (d) Fetch the payload and sniff the format with the engine detectors.
  const targetUrl = normalizeGithubUrl(url);
  const text = options.text ?? (await fetchText(targetUrl, options));
  const detected = engineForContent(text, targetUrl);
  if (!detected) throw new Error(t('data.loaderUnknownFormat'));
  return detected.parse({ ...ctx, url: targetUrl, options: { ...options, text } });
}

/**
 * Loads a saved source config. The engine claims the source through its
 * `engine` override or its matchSource rules; Xtream credentials travel in
 * `ctx.source` so the engine reads them itself. An explicitly configured
 * engine that is missing (disabled/uninstalled) is an error, not a silent
 * fallback to format sniffing.
 */
export async function loadSourceConfig(
  source: SourceConfig,
  options: LoadSourceOptions = {},
): Promise<LoadedPlaylist> {
  const url = resolveUrl(source.url);
  // Provider identity (MAC/UA/proxy) travels with the load options as well:
  // `auto` sources fetch before an engine is chosen.
  const withSource: LoadSourceOptions = { ...options, source };
  const ctx: EngineParseContext = { sourceId: source.id, url, type: source.type, options: withSource, source };
  if (source.engine && !findEngine(source.engine)) {
    throw new Error(t('data.loaderEngineDisabled', { engine: source.engine }));
  }
  const engine = engineForSource(source);
  if (engine) return engine.parse(ctx);
  return loadSourceContent(source.id, url, source.type, withSource);
}
