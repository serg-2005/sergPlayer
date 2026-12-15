/**
 * Built-in Xtream Codes engine. Credentials come from the source config
 * (username/password fields) or from query parameters of the URL itself.
 * Xtream panels are API endpoints, not catalogs, so there is no loadPage.
 */
import type { EngineRegistration } from '../../modules/types';
import type { LoadedPlaylist } from '../models';
import { t } from '../../core/i18n';
import { fetchXtream, normalizeBaseUrl, parseXtreamInput } from '../parsers/xtream';

type EngineDef = Omit<EngineRegistration, 'moduleId' | 'builtin'>;

export const xtreamEngine: EngineDef = {
  id: 'xtream',
  name: 'Xtream Codes',
  kind: 'playlist',
  matchSource: ({ type, url }) => type === 'xtream' || /player_api\.php|get\.php\?/i.test(url),
  async parse(ctx): Promise<LoadedPlaylist> {
    const creds = parseXtreamInput(ctx.url, ctx.source?.username, ctx.source?.password);
    if (!creds) throw new Error(ctx.source ? t('data.xtream.needCredsSource') : t('data.xtream.needCreds'));
    return fetchXtream(creds, ctx.sourceId, {
      includeVod: ctx.options.includeVod ?? true,
      timeoutMs: ctx.options.timeoutMs,
      // The source form stores credentials separately, so identity routing
      // through the phone-service proxy is enabled for configured sources.
      identity: ctx.source ? true : false,
      source: ctx.source,
    });
  },
  // A bare host:port is a valid Xtream address (the parser adds http://);
  // the generic http(s)-only check used to reject it.
  meta: {
    label: 'Xtream',
    icon: 'xtream',
    get description() {
      return t('data.xtream.desc');
    },
    validateUrl: (value: string) => (normalizeBaseUrl(value) ? null : t('data.xtream.badUrl')),
  },
};
