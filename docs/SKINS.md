# Скины sergPlayer

В приложении десять встроенных оформлений и поддержка своих скинов. Скин — это
только цвета, радиусы, шрифт, тип фона и необязательная картинка фона с
затемнением. Никакой JavaScript или произвольный CSS с сервера не исполняется.

## Встроенные скины

| ID | Название | Фон | Особенности |
|---|---|---|---|
| `default` | sergPlayer Dark | градиент | Базовый тёмный, синий акцент |
| `oled` | OLED Black | ровный чёрный | Чистый чёрный, без свечения |
| `midnight` | Midnight Blue | ночной город | Синий, голубой акцент, круглые углы |
| `graphite` | Graphite Orange | графика | Графит, оранжевый акцент, резкие углы |
| `forest` | Deep Forest | лес | Тёмно-зелёный, лаймовый акцент |
| `ocean` | Ocean Teal | океан | Бирюзовый, плавные углы |
| `wine` | Wine Rose | винный фон | Винный, розово-красный акцент, серифный шрифт |
| `sand` | Desert Sand | песчаные дюны | Песочный, янтарный акцент, резкие углы |
| `classic` | **ForkPlayer** | оригинальный синий фон ForkPlayer | Georgia, полностью прозрачные блоки без рамок, плотные строки каталога, красный прогресс |
| `neon` | Neon Night | неоновые огни | Неон, розовый и циан, круглые углы |

Выбор: **Настройки → Интерфейс → Скин**. У каждого встроенного скина свой
фоновый рисунок и затемняющая подложка (`scrim`), поэтому интерфейс не только
меняет цвет акцента, но и выглядит по-разному. Картинки лежат в `app/public`
(`classic-background.jpg`, `skin-midnight.jpg`, `skin-graphite.jpg`,
`skin-forest.jpg`, `skin-ocean.jpg`, `skin-wine.jpg`, `skin-sand.jpg`,
`skin-neon.jpg`).

![Галерея встроенных скинов](screenshots/guide/skin-gallery.png)

## Свой скин

1. Положите JSON-файл на HTTP(S)-сервер с CORS.
2. В приложении: **Настройки → Интерфейс → Скин → «Добавить свой скин по URL…»**.
3. Укажите URL файла. Скин появится в списке и сразу применится.
4. Удалить свой скин можно там же: **Скин → «Удалить свой скин…»**.

Минимальный пример:

```json
{
  "schema": 1,
  "id": "my-skin",
  "name": "Мой скин",
  "description": "Тёмный скин с зелёным акцентом",
  "author": "you",
  "radius": "soft",
  "font": "sans",
  "body": "gradient",
  "backgroundImage": "https://example.com/wallpaper.jpg",
  "tokens": {
    "bg0": "#03110b",
    "bg1": "#061b12",
    "bg2": "#0a2a1b",
    "surface": "rgba(120, 255, 180, 0.06)",
    "surface2": "rgba(120, 255, 180, 0.10)",
    "surface3": "rgba(120, 255, 180, 0.16)",
    "stroke": "rgba(120, 255, 180, 0.16)",
    "strokeStrong": "rgba(120, 255, 180, 0.28)",
    "text": "#f0fff6",
    "text2": "#b0d0be",
    "text3": "#7b9b87",
    "accent": "#34d399",
    "accent2": "#22d3ee",
    "accentSoft": "rgba(52, 211, 153, 0.32)",
    "danger": "#f05252",
    "ok": "#34d399",
    "warn": "#fbbf24",
    "glow1": "rgba(52, 211, 153, 0.16)",
    "glow2": "rgba(34, 211, 238, 0.12)",
    "glow3": "transparent"
  }
}
```

Обязательны `schema`, `id`, `name`, `tokens` и `tokens.accent`. Остальные токены
подставляются из базового скина. Если `accentSoft`/`glow1`/`glow2` не заданы,
они выводятся из `accent`/`accent2`.

### Поля

- `id` — латиница, цифры, `_`, `-`, до 40 символов; не должен совпадать со
  встроенным ID;
- `name` — до 60 символов;
- `radius`: `sharp`, `soft`, `round`;
- `font`: `sans`, `serif`, `mono`;
- `body`: `gradient` (цветные пятна) или `flat` (ровный фон); если задан `backgroundImage`, используется картинка с затемнением `scrim`;
- `backgroundImage` — необязательный URL фонового изображения (`https://…` или `./файл`); картинка растягивается на весь экран (`cover`);
- `scrim` — необязательный цвет затемнения поверх картинки, например `rgba(0, 8, 24, 0.3)`. Нужен, чтобы текст оставался читаемым на светлых участках; по умолчанию `rgba(0, 0, 0, 0.28)`;
- `tokens`: цвета в `#rrggbb`, `#rgb`, `rgba(...)`, `rgb(...)`, `hsla(...)`
  или `transparent`. Значения с `url(...)`, `;` и `}` отклоняются.

Готовый пример: [`examples/skin-example.json`](examples/skin-example.json).

## Скин как модуль (zip) / Skin as a module

Скин можно распространять не только JSON-файлом по URL, но и **модулем**
(kind `skin`) — он установится с телефона или из «Модули → Установить по URL»,
попадёт в резервную копию и будет управляться как остальные модули
(включить/выключить/удалить). Код не исполняется: `config` — тот же
SkinDefinition, что выше.

```json
{
  "schema": 1,
  "kind": "skin",
  "id": "skin.mytheme",
  "name": { "ru": "Моя тема", "en": "My theme" },
  "version": "1.0.0",
  "minApi": 1,
  "config": {
    "schema": 1,
    "id": "mytheme",
    "name": "My Theme",
    "radius": "soft",
    "font": "sans",
    "body": "gradient",
    "tokens": { "bg0": "#03110b", "text": "#f0fff6", "accent": "#34d399" }
  }
}
```

Обратите внимание: `id` модуля (`skin.mytheme`, с точками) и `config.id`
скина (`mytheme`, **без точек**, до 40 символов, не совпадает со встроенными)
— разные поля. Выбор скина после установки: **Настройки → Интерфейс → Скин**.

Быстрый путь / quick path:

```bash
node modules/new.mjs skin skin.mytheme        # каркас из _templates/skin
node modules/validate.mjs modules/skin.mytheme  # проверка токенов и манифеста
node tools/validate-skin.mjs skin.json        # отдельный JSON-скин (--en — англ. причины)
node modules/build.mjs skin.mytheme           # zip в modules/dist/
```

Валидация (`validateSkin` в `app/src/core/skins.ts`, зеркало —
`tools/validate-skin.mjs`) показывает **причины** отказа: некорректный цвет
в `tokens.<key>`, отсутствие `tokens.accent`, занятый id, плохой
`backgroundImage`/`scrim` и т. д. Цвета: `#rgb`, `#rrggbb`, `#rrggbbaa`,
`rgb()/rgba()`, `hsl()/hsla()`, `transparent`; значения с `url(...)`, `;`,
`}` отклоняются.

### Промпт для ИИ / AI prompt

```text
Сделай скин-модуль для sergPlayer 4. Схема: docs/SKINS.md и
modules/_templates/skin/manifest.json; валидатор токенов —
app/src/core/skins.ts (validateSkin, COLOR_RE) и tools/validate-skin.mjs.
Требования: kind 'skin', schema 1, minApi 1; config — SkinDefinition
(schema 1, id без точек до 40 символов, не из встроенных: default, oled,
midnight, graphite, forest, ocean, wine, sand, classic, neon; name;
radius sharp|soft|round; font sans|serif|mono; body gradient|flat;
tokens — цвета #rgb/#rrggbb/rgba()/hsla()/transparent, tokens.accent
обязателен; backgroundImage только http(s):// или ./путь без пробелов и
кавычек; scrim — цвет затемнения). Кода нет вообще. Проверь:
node modules/validate.mjs modules/<id> && node modules/build.mjs <id>.
```

Подробнее о модулях: [docs/PLUGINS.md](PLUGINS.md) (§3, §9),
[docs/MODULES.md](MODULES.md).

## Ограничения

- Скин не может менять расположение элементов, добавлять кнопки или выполнять
  код.
- Свои шрифты не загружаются: доступны системные `sans`, `serif`, `mono`.
- Если файл не загрузился (CORS/404/неверный JSON), остаётся текущий скин.
- Максимум 20 своих скинов; одинаковые `id` заменяются. Скины-модули
  устанавливаются сверх этого списка как модули (zip до 5 МБ, до 25 МБ после
  распаковки) и живут в «Модули» и резервной копии; их `config.id` тоже не
  должен совпадать со встроенными.
- Встроенный `classic` специально сделан похожим на старую aSergPlayer:
  оригинальный синий фон `classic-background.jpg` из старой aSergPlayer/ForkPlayer, серифный шрифт Georgia, полностью прозрачные блоки без рамок, плотные строки каталога (на экран помещается больше названий) и красный прогресс. Выбранный элемент подсвечивается целиком, как в старой версии.
