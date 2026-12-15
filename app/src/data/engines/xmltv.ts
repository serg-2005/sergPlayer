/**
 * Built-in XMLTV engine: marks the payload as an EPG guide. A TV guide is not
 * a media source, so parsing one here always fails with a friendly pointer to
 * the EPG field of the source form.
 */
import type { EngineRegistration } from '../../modules/types';
import { t } from '../../core/i18n';

type EngineDef = Omit<EngineRegistration, 'moduleId' | 'builtin'>;

export const xmltvEngine: EngineDef = {
  id: 'xmltv',
  name: 'XMLTV (EPG)',
  kind: 'epg',
  matchSource: ({ type }) => type === 'xmltv',
  detect(text) {
    const head = text.slice(0, 4096).replace(/^\uFEFF/, '').trim();
    if (!head) return null;
    if (/<tv[\s>]/i.test(head) && /<programme[\s>]/i.test(head)) return 'xmltv';
    return null;
  },
  async parse() {
    throw new Error(t('data.xmltv.wrongField'));
  },
  meta: {
    label: 'XMLTV',
    icon: 'xmltv',
    get description() {
      return t('data.xmltv.desc');
    },
  },
};
