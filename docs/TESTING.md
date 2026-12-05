# Тестирование модулей без телевизора / Testing modules without a TV

Два способа проверить модуль до установки на ТВ: юнит-тест в jsdom (быстро,
воспроизводимо, мок сети) и живая установка в dev-сервер браузера.
Two ways to check a module before installing it on a TV: a jsdom unit test
(fast, reproducible, mocked network) and a live install into the browser dev
server.

## 1. Юнит-тест автора (копируемый шаблон) / Author unit test (copyable template)

Готовый файл: `modules/_templates/plugin/test.example.ts` — `new.mjs`
подставляет ваш id. Скопируйте его в `app/tests/unit/<id>.test.ts` и запустите:

```bash
cd app
npx vitest run tests/unit/<id>.test.ts
```

Рабочий образец, с которого снят шаблон: `app/tests/unit/torrserve-module.test.ts`.
Ещё примеры: `jsonapi-module.test.ts` (движок + декларативные конфиги),
`installer-extras.test.ts` (requires/minApi/manifest.settings),
`modules-cli.test.ts` (validate.mjs/new.mjs через child_process).

### Как это работает / How it works

1. Папка модуля zip-уется `fflate.zipSync` (manifest.json + main.js).
   **Важно:** `zipSync` проверяет `instanceof Uint8Array` — Node `Buffer` из
   другой «среды» не подходит, копируйте байты: `new Uint8Array(readFileSync(...))`.
2. `installModuleZip(bytes, deps)` — тот же путь, что на ТВ: валидация
   манифеста, requires, запись в IndexedDB (fake-indexeddb), активация.
3. Код модуля исполняется тестовым хуком **`window.__spTestExec`**: jsdom не
   умеет выполнять blob:-скрипты, поэтому `app/tests/setup.ts` ставит хук,
   который выполняет код через `new Function(code)()`. Продакшен-путь
   (`loader.ts`, blob + `<script>` + handshake) не меняется. Хук должен
   выполнить код синхронно — модуль обязан вызвать
   `window.__spModuleRegister(register)` во время выполнения.
4. Дальше — обычные assert'ы по реестрам: `engines`, `parsers`, `urlHandlers`,
   `infoProviders`, `gates`, `menuItems`, `settingsSections`, `moduleRecords`
   (`app/src/modules/registry.ts`) и сценарии через `loadSourceContent` /
   `engine.parse` / `handler.open` с мок-`fetch` (`vi.stubGlobal('fetch', …)`).

### Самодостаточный тест / Self-contained test

Если файл запускается вне `app/tests` (свой раннер), поставьте хук сами:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { zipSync } from 'fflate';
import type { HostApiDeps } from '../../src/modules/host-api';
import { installModuleZip, uninstallModule } from '../../src/modules/installer';
import { settingsSections, menuItems } from '../../src/modules/registry';

// jsdom не исполняет blob:-скрипты — ставим тестовый хук загрузчика.
// jsdom cannot execute blob: scripts — install the loader's test hook.
const win = globalThis as unknown as Record<string, unknown>;
if (typeof win.__spTestExec !== 'function') {
  win.__spTestExec = (code: string) => { new Function(code)(); };
}

const MODULE_ID = 'sp.plugin.mytool';
const MODULE_DIR = join(process.cwd(), '..', 'modules', MODULE_ID);

function buildZip(): Uint8Array {
  return zipSync({
    'manifest.json': new Uint8Array(readFileSync(join(MODULE_DIR, 'manifest.json'))),
    'main.js': new Uint8Array(readFileSync(join(MODULE_DIR, 'main.js'))),
  }, { level: 6 });
}

// Список заглушек хоста / the host stub list:
const stubDeps: HostApiDeps = {
  ui: {
    toast: () => {},                 // или vi.fn() для проверки вызовов
    confirm: async () => false,      // возвращает выбор пользователя
    select: async () => null,        // value выбранного пункта или null
    input: async () => null,         // введённая строка или null (отмена)
  },
  openPlayer: () => {},              // (items, index, sourceId, sourceName) — плеер
  listSources: () => [],             // [{id,name,url,type}] настроенных источников
  // необязательные / optional:
  // fetchProxied: async (url) => { throw new Error('no proxy in tests'); },
  // proxyTemplate: () => '', timeoutSec: () => 25,
};

describe(MODULE_ID, () => {
  it('installs and registers', async () => {
    await uninstallModule(MODULE_ID);
    const result = await installModuleZip(buildZip(), stubDeps);
    expect(result.ok).toBe(true);
    expect(settingsSections.value.some((s) => s.moduleId === MODULE_ID)).toBe(true);
    expect(menuItems.value.some((m) => m.moduleId === MODULE_ID)).toBe(true);
  });
});
```

Для сценариев с сетью подменяйте глобальный fetch (как в
`torrserve-module.test.ts`): `vi.stubGlobal('fetch', vi.fn(async (url) => new Response(fixture)))`
и `vi.unstubAllGlobals()` в `afterEach`. `sp.http.fetchText` внутри модуля
пойдёт через этот мок.

Полный список полей `HostApiDeps` — `app/src/modules/host-api.ts`; реальные
зависимости (диалоги/плеер) собирает `createHostDeps()` в
`app/src/modules/deps.ts` — их можно использовать вместо заглушек, если тест
не против реальных диалогов.

## 2. Проверка CLI / CLI checks

```bash
node modules/validate.mjs modules/<id>     # манифест, entry, синтаксис JS, скин, match
node modules/validate.mjs modules/dist/<id>-1.0.0.zip
node tools/validate-skin.mjs skin.json     # отдельный JSON-скин (--en для англ. причин)
node modules/build.mjs <id>                # сборка (валидирует перед zip)
```

## 3. Живая проверка в браузере (dev-сервер) / Live browser check

Сценарий «dev-сервер → Модули → Установить по URL localhost»:

```bash
# терминал 1: приложение / terminal 1: the app
cd app
npm run dev                      # http://127.0.0.1:5173

# терминал 2: отдаём zip с CORS / terminal 2: serve the zip with CORS
cd modules/dist
npx http-server -p 8000 --cors
# (python -m http.server не отдаёт CORS-заголовки — загрузка архива из
#  браузера упадёт; нужен сервер с Access-Control-Allow-Origin)
```

1. Откройте `http://127.0.0.1:5173`, войдите в рейл **«Модули»**.
2. «Установить модуль» → вставьте `http://localhost:8000/<id>-1.0.0.zip`.
   Загрузка архива идёт `fetch` с `credentials: 'omit'`; сервер должен отдавать
   `Access-Control-Allow-Origin: *` (у `http-server` это флаг `--cors`).
3. Модуль появится в списке: включите/выключите, откройте «О модуле»,
   проверьте его настройки/меню/источники. Ошибки активации видны в чипе
   «ошибка» и в консоли DevTools (F12) — префикс `[sp4:<id>]`.
4. Для парсера: «Источники → Добавить» → URL сайта (тип «Auto») → каталог
   должен открыться через ваш парсер.

Замечания / notes:

- Вне webOS `sp.http.fetchProxied` недоступен («Прокси недоступен») — модули с
  `proxyHosts` в браузере тестируйте с мок-fetch или своим CORS-релеем.
- localStorage/IndexedDB dev-сервера отдельные от ТВ: состояние чистое.
- E2E-инфраструктура проекта: `app/tests/e2e/helpers.ts`
  (`buildModuleZipBytes(id)`, `installModuleForTest(page, id)` через
  `window.__asp.installModuleForTest`) — для сценариев Playwright + Edge.

## 4. Что проверяют тесты репозитория / What the repo tests cover

| Файл / File | Покрытие / Coverage |
|---|---|
| `torrserve-module.test.ts` | установка zip, движок, magnet-перехват, оверлей, lifecycle |
| `page-engine.test.ts` | связка движок↔парсеры, отключение движка, proxyHosts |
| `jsonapi-module.test.ts` | декларативные конфиги: root/page, пагинация `nextPagePath` и `{page}`, битый JSON, requires |
| `module-events.test.ts` | эмиты source/playback/settings, guard ядерных событий, emitLocal/onLocal, отписка changed |
| `module-strings.test.ts` | sp.t/sp.locale, ru/en переключение, fallback, паритет ключей манифестов |
| `installer-extras.test.ts` | requires, minApi, manifest.settings, причины отказа скина |
| `modules-cli.test.ts` | validate.mjs good/bad фикстуры, new.mjs scaffolder (execSync) |
| `gate-parental.test.ts`, `eim-module.test.ts` | сценарии PIN-гейта и EIM |