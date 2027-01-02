# Handoff: облачная синхронизация sergPlayer — что осталось сделать

## Что уже сделано (не переделывать)
- Новый Cloudflare-аккаунт `bd767c4b6f393eb1f5ec122182f7d543` (subdomain `sergplayer-cloud`).
- Задеплоены два воркера (папка `aSergPlayer4/tools/cloud-sync/`):
  - `https://sergplayer-auth.sergplayer-cloud.workers.dev` → D1 `sergplayer-auth-db` (`86180d92-32a7-4f8d-9000-ba00e681b483`)
  - `https://sergplayer-sync.sergplayer-cloud.workers.dev` → D1 `sergplayer-sync-db` (`f6248fcb-11b7-43ff-871a-13e069d7bfcf`)
- Схемы D1 применены, в обоих воркерах установлен одинаковый секрет `AUTH_JWT_SECRET` (значение не хранится в репо; **не менять его только в одном воркере** — иначе синк получит 401).
- API проверено: `/health`, `/v1/accounts`, pairing create/redeem (повтор 404), refresh (ротация), sync put/get/manifest/conflict.
- Клиенты уже указывают на боевые URL:
  - `aSergPlayer5/rust-core/src/cloud_sync.rs`: `CLOUD_AUTH_BASE`, `CLOUD_SYNC_BASE`
  - `aSergPlayer4/app/src/data/cloud-sync.ts`: `CLOUD_AUTH_BASE`, `CLOUD_SYNC_BASE`
- Исходники всех 7 edge-шлюзов уже содержат хосты `sergplayer-auth.sergplayer-cloud.workers.dev` и `sergplayer-sync.sergplayer-cloud.workers.dev` в allowlist (и `Authorization` в CORS).

## Задача 1 (обязательно): передеплоить edge-шлюзы
Задеплоенные старые версии шлюзов отклоняют новые хосты (`{"ok":false,"error":"Disallowed target host"}`). Нужны доступы к аккаунтам шлюзов (Cloudflare `sp-edge-net`, Vercel, Netlify, Supabase).

Передеплоить из `aSergPlayer4/tools/edge-gateways/`:
1. Cloudflare:
   ```bash
   cd cloudflare
   npx wrangler deploy -c wrangler.gw1.jsonc
   npx wrangler deploy -c wrangler.gw2.jsonc
   ```
2. Vercel — задеплоить обновлённый `vercel/api/gw.mjs` в проекты `sp-edge-gw-se/uk/de` (по `vercel/README`, если есть).
3. Netlify — задеплоить `netlify/netlify/edge-functions/gw.ts` в `sp-edge-gw-nf`.
4. Supabase — задеплоить `supabase/functions/proxy/index.ts` в оба проекта (`npx supabase functions deploy proxy --no-verify-jwt`).

Проверка fallback (должно вернуть `{"ok":true,"worker":"sergplayer-auth"}`):
```bash
curl -s "https://sp-edge-gw1.sp-edge-net.workers.dev/proxy?k=sp4gw_9f3c7a2e5b1d8046&url=$(python -c "import urllib.parse;print(urllib.parse.quote('https://sergplayer-auth.sergplayer-cloud.workers.dev/health',safe=''))")"
# и аналогично для sergplayer-sync.../health, а также для остальных шлюзов
```
Важно: подменять/трогать catalog-worker и другие воркеры/аккаунты не нужно; деплоить только перечисленные шлюзы из обновлённых исходников.

## Задача 2 (желательно): сборка и живая проверка клиентов
1. webOS: `cd aSergPlayer4/app && npm run build` (или их скрипт сборки IPK), проверить на ТВ/эмуляторе:
   - первый запуск сам создаёт облачный аккаунт (статус «Синхронизировано»);
   - «Подключить устройство» → код → на втором устройстве «Ввести код привязки» (работает без LAN, через интернет);
   - проверить, что на старом webOS есть `crypto.subtle`; если нет — добавить fallback (сейчас `cloud-sync.ts` вернёт ошибку WebCrypto);
   - локальный бэкап/LAN-QR работают, WebDAV-настроек нет.
2. Android: `cd aSergPlayer5/android && ./gradlew assembleDebug` (или `build-all.bat`), проверить:
   - `cloud.status` / `cloud.syncNow`, автозапуск синка (старт/onResume/смена профиля/выход из плеера);
   - одновременный просмотр одного фильма на двух устройствах одного профиля: позиции сходятся к max, «Начать заново» сбрасывает, сериалы — union/дальний эпизод;
   - выключение питания ТВ во время фильма: «Продолжить» с последней позиции (локально ≤5 с, облако ≤30 с);
   - оффлайн → досинк при сети.
3. Проверить в D1 (`wrangler d1 execute sergplayer-sync-db --remote --command "SELECT ..."`) что в `profiles.blob` только шифротекст (envelope `{v:1,n,c}`).

## Задача 3 (опционально, из плана не реализовано)
- PIN профилей: пока хранится локально как раньше и попадает в E2E-зашифрованный payload; хеширование PIN (`pinHash`, PBKDF2) и миграция старых 4-значных PIN-ов не сделаны.
- Unit-тесты самих воркеров (mock D1) не написаны; есть только проверка API вручную и клиентские тесты (`cloud_sync.rs`, `sync_v1.rs`, webOS vitest).
- В webOS `service/phone-service.js` остались неиспользуемые webdav-хелперы (UI/транспорт WebDAV удалены).
- Тестовый аккаунт и строка `default` с dummy-blob могли остаться в D1 `sergplayer-sync-db` после деплой-проверки — при желании удалить.

## Правила безопасности
- Не печатать токены/секреты в чат и логи; не коммитить `cf_token.txt`/`cloud_jwt_secret.txt` (локальные файлы с токеном уже удалены, оставлен только несекретный `_diag_tmp/cf_account.txt`).
- Не менять `AUTH_JWT_SECRET` в одном воркере: при ротации обновлять оба (`wrangler secret put AUTH_JWT_SECRET` в `auth-worker` и `sync-worker`).
- Не менять URL в коде без необходимости; при смене subdomain обновить обе платформы и allowlist шлюзов.
