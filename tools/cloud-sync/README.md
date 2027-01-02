# sergPlayer Cloud Sync (Cloudflare Workers + D1)

Два независимых воркера на **новом аккаунте Cloudflare** (существующий аккаунт `alconet` не используется):

- `auth-worker` → `sergplayer-auth` — аккаунты, устройства, одноразовые коды привязки, коды восстановления, refresh-токены; своя D1 `sergplayer-auth-db`.
- `sync-worker` → `sergplayer-sync` — E2E-шифрованные профили (`blob`) с ревизиями и CAS-обновлением; своя D1 `sergplayer-sync-db`; проверяет access JWT локально по общему секрету `AUTH_JWT_SECRET`.

Все эндпоинты — `POST` JSON, чтобы их можно было проксировать через существующие edge-шлюзы (`/proxy?url=...&method=POST`).

## Деплой (новый аккаунт)

1. Создать новый аккаунт Cloudflare, выбрать subdomain (например, `sergplayer-cloud`), создать API Token с правами `Workers Scripts: Edit`, `D1: Edit` и взять Account ID.
2. В `auth-worker/`:
   ```bash
   npx wrangler login
   npx wrangler d1 create sergplayer-auth-db
   # подставить database_id в wrangler.jsonc
   npx wrangler d1 execute sergplayer-auth-db --file schema.sql --remote
   npx wrangler secret put AUTH_JWT_SECRET
   npx wrangler deploy
   ```
3. В `sync-worker/`:
   ```bash
   npx wrangler d1 create sergplayer-sync-db
   # подставить database_id в wrangler.jsonc
   npx wrangler d1 execute sergplayer-sync-db --file schema.sql --remote
   npx wrangler secret put AUTH_JWT_SECRET   # тот же секрет, что в auth-worker
   npx wrangler deploy
   ```
4. Прописать полученные URL (`https://sergplayer-auth.<subdomain>.workers.dev`, `https://sergplayer-sync.<subdomain>.workers.dev`) в один клиентский конфиг (webOS и Android) и добавить хосты в allowlist edge-шлюзов.

Проверка: `curl -X POST https://sergplayer-auth.<subdomain>.workers.dev/v1/accounts -H 'Content-Type: application/json' -d '{"deviceName":"test"}'`; аналогично `/health` у обоих воркеров.

Секреты для GitHub Actions нового аккаунта: `CLOUDFLARE_API_TOKEN_CLOUD`, `CLOUDFLARE_ACCOUNT_ID_CLOUD` (не переиспользовать секреты старого аккаунта).

## Подключённые устройства и очистка (обновление воркеров)

- `auth-worker`: новый POST `/v1/devices/list` (Bearer access token) возвращает компактный список устройств аккаунта: `id`, `name`, `createdAt`, `lastSeenAt`, `current`; обновляет `last_seen_at` текущего устройства. `last_seen_at` также обновляется при `/v1/token/refresh` и сохранении ключа восстановления/создании кода привязки.
- `scheduled` (cron) в обоих воркерах: `auth-worker` удаляет аккаунты без активности устройств более 365 дней (вместе с `devices`, `account_keys`, `pairings`), старые отозванные устройства, истёкшие коды и старые `rate_limits`; `sync-worker` удаляет профили с `updated_at` старше 365 дней и старые `rate_limits`.
- После изменения воркеров нужен повторный деплой на новый аккаунт Cloudflare:
  ```bash
  cd auth-worker && npx wrangler deploy
  cd ../sync-worker && npx wrangler deploy
  ```
  (нужен `CLOUDFLARE_API_TOKEN`/логин от аккаунта `sergplayer-cloud`, не от старого `alconet`).

## Управление устройствами и безопасность (обновление воркеров)

- **JWT и доступ**:
  - `AUTH_JWT_SECRET` обязателен (≥16 символов, fail-closed без дефолтного секрета), `exp` обязателен в обоих воркерах; TTL access-токена — 5 минут (`300` с).
  - Все защищённые маршруты `auth-worker` (`/v1/account/recovery`, `/v1/pairings`, `/v1/pairings/status`, `/v1/devices/status`, `/v1/devices/list`, `/v1/devices/remove`, `/v1/devices/self`) проверяют `revoked_at IS NULL` и возвращают `401 {error:'device_revoked', revokedBy}` для отозванного устройства.
- **Быстрое подключение**:
  - `POST /v1/pairings` не перезаписывает активный `code_hash` чужого аккаунта (`409 code_in_use`), держит 1 активный код на аккаунт, возвращает `pairingId`, защищён атомарным rate limit.
  - `POST /v1/pairings/status` (`{pairingId}`) возвращает `pending | redeemed | expired` для точного статуса «Подключено».
  - `POST /v1/pairings/redeem` ограничивает перебор после 5 неудачных попыток (`429 too_many_attempts`).
- **Удаление устройств и блокировка recovery**:
  - `POST /v1/devices/remove` (`{deviceId, byDeviceName, deviceFp}`) отзывает чужое устройство (`revoked_at`, `revoked_by_name`) и очищает активные pairing-коды аккаунта. Себя удалить нельзя (`cannot_remove_self`).
  - `POST /v1/recover` блокирует возврат по коду восстановления для удалённого устройства по `device_fp` (SHA-256 стабильного ID устройства) и `deviceId` (`403 {error:'recovery_blocked', revokedBy}`), не затрагивая другие устройства той же модели. Вернуться можно только через быстрое подключение.
  - Миграция колонок `revoked_by_name` и `device_fp` (и индекса `idx_devices_account_fp`) выполняется автоматически при первом запросе к `auth-worker`.
- **Очистка (cron)**:
  - `auth-worker` удаляет аккаунты без активности устройств более 365 дней; строки удалённых чужим устройством устройств (`revoked_by_name IS NOT NULL`) сохраняются, пока жив аккаунт.
  - `sync-worker` удаляет только целиком неактивные >365 дней аккаунты (`HAVING MAX(updated_at) < cutoff`), не удаляя отдельные редко меняющиеся профили активной семьи.
