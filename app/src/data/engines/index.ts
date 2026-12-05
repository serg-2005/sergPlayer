/**
 * Built-in parser engines bundled with the app (M3U, Xtream, FXML/XML, JSON,
 * XMLTV-EPG). Each engine registers with the module registry under the
 * reserved owner `builtin:<id>` — the bootstrap (modules/bootstrap.ts) does
 * the actual registration, so this module only assembles the definitions.
 * External engines are installed as modules and register through the host API.
 */
import { builtinOwnerId } from '../../modules/registry';
import type { EngineRegistration } from '../../modules/types';
import { m3uEngine } from './m3u';
import { fxmlEngine, jsonEngine } from './portal';
import { xmltvEngine } from './xmltv';
import { xtreamEngine } from './xtream';

type EngineDef = Omit<EngineRegistration, 'moduleId' | 'builtin'>;

/** Bundled engine definitions without the reserved owner id. */
export function builtinEngineDefs(): EngineDef[] {
  // Order matters: engineForContent returns the first engine whose detector
  // claims the payload. XMLTV comes after FXML on purpose — the FXML sniff
  // explicitly skips `<tv>` guides, so the EPG engine still wins them.
  // The `page` engine (catalog sites) ships as the external module
  // sp.engine.page; its site parsers are external modules too.
  return [m3uEngine, fxmlEngine, jsonEngine, xmltvEngine, xtreamEngine];
}

export function registerBuiltinEngines(): EngineRegistration[] {
  return builtinEngineDefs().map((def) => ({ ...def, moduleId: builtinOwnerId(def.id), builtin: true }));
}
