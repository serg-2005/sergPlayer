// Inserts cloud.err.* keys + cloud.redeemDesc into i18n.ts (RU and EN blocks).
// The file contains literal \n escape sequences inside single-quoted strings,
// which the Edit tool cannot match; this script handles them explicitly.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'D:/test/webos/aSergPlayer4/app/src/core/i18n.ts';
let src = readFileSync(FILE, 'utf8');
const before = src;

function replaceOnce(haystack, needle, replacement) {
  const first = haystack.indexOf(needle);
  if (first === -1) throw new Error('NOT FOUND: ' + JSON.stringify(needle.slice(0, 60)));
  if (haystack.indexOf(needle, first + 1) !== -1) throw new Error('NOT UNIQUE: ' + JSON.stringify(needle.slice(0, 60)));
  return haystack.slice(0, first) + replacement + haystack.slice(first + needle.length);
}

// ---- RU ----
src = replaceOnce(
  src,
  "  'cloud.redeemPlaceholder': 'Код с другого устройства (10 символов)',",
  "  'cloud.redeemDesc': 'Подключить это устройство по коду привязки с другого устройства',\n" +
    "  'cloud.redeemPlaceholder': 'Код с другого устройства (4 или 10 символов)',"
);

const ruErr = [
  'cloud.err.noCrypto', 'WebCrypto недоступен на этом устройстве',
  'cloud.err.noAccount', 'Облачный аккаунт не создан',
  'cloud.err.noRefresh', 'Нет токена обновления облака',
  'cloud.err.enterPairCode', 'Введите код привязки с другого устройства',
  'cloud.err.enterRecoveryCode', 'Введите код восстановления (16 символов)',
  'cloud.err.codeNotFound', 'Код привязки не найден',
  'cloud.err.codeExpired', 'Код привязки истёк — создайте новый',
  'cloud.err.tooManyAttempts', 'Слишком много попыток — повторите позже',
  'cloud.err.rateLimited', 'Слишком много попыток, повторите позже',
  'cloud.err.recoveryNotFound', 'Код восстановления не подошёл',
  'cloud.err.recoveryBlocked', 'Возвращение по коду восстановления заблокировано',
  'cloud.err.deviceRevoked', 'Устройство отключено от семейной группы',
  'cloud.err.cannotRemoveSelf', 'Нельзя удалить это устройство',
  'cloud.err.deviceNotFound', 'Устройство не найдено',
  'cloud.err.unauthorized', 'Требуется повторный вход в облако',
  'cloud.err.conflict', 'Конфликт синхронизации — повторите позже',
  'cloud.err.deleteProfile', 'Не удалось удалить профиль',
  'cloud.err.http', 'Ошибка облака ({status}){detail}',
];
const ruErrLines = [];
for (let i = 0; i < ruErr.length; i += 2) ruErrLines.push(`  '${ruErr[i]}': '${ruErr[i + 1]}',`);

// old RU recoveryText contains literal \n\n escape: '...приложение:\n\n{code}'
const ruRecOld = "  'cloud.recoveryText': 'Сохраните этот код. Он понадобится, если переустановить приложение:\\n\\n{code}',";
const ruRecNew =
  "  'cloud.recoveryText': 'Сохраните этот код. Он понадобится после переустановки программы либо для подключения удалённых устройств:\\n\\n{code}',\n" +
  ruErrLines.join('\n');
src = replaceOnce(src, ruRecOld, ruRecNew);

// ---- EN ----
src = replaceOnce(
  src,
  "  'cloud.redeemPlaceholder': 'Code from another device (10 characters)',",
  "  'cloud.redeemDesc': 'Link this device using a pairing code from another device',\n" +
    "  'cloud.redeemPlaceholder': 'Code from another device (4 or 10 characters)',"
);

const enErr = [
  'cloud.err.noCrypto', 'WebCrypto is unavailable on this device',
  'cloud.err.noAccount', 'Cloud account is not created',
  'cloud.err.noRefresh', 'Missing cloud refresh token',
  'cloud.err.enterPairCode', 'Enter the pairing code from another device',
  'cloud.err.enterRecoveryCode', 'Enter the 16-character recovery code',
  'cloud.err.codeNotFound', 'Pairing code not found',
  'cloud.err.codeExpired', 'Pairing code expired — create a new one',
  'cloud.err.tooManyAttempts', 'Too many attempts — try again later',
  'cloud.err.rateLimited', 'Too many requests, try again later',
  'cloud.err.recoveryNotFound', 'Recovery code did not match',
  'cloud.err.recoveryBlocked', 'Rejoining via recovery code is blocked',
  'cloud.err.deviceRevoked', 'Device was removed from the family group',
  'cloud.err.cannotRemoveSelf', 'Cannot remove this device',
  'cloud.err.deviceNotFound', 'Device not found',
  'cloud.err.unauthorized', 'Cloud sign-in required again',
  'cloud.err.conflict', 'Sync conflict — try again later',
  'cloud.err.deleteProfile', 'Failed to delete profile',
  'cloud.err.http', 'Cloud error ({status}){detail}',
];
const enErrLines = [];
for (let i = 0; i < enErr.length; i += 2) enErrLines.push(`  '${enErr[i]}': '${enErr[i + 1]}',`);

const enRecOld = "  'cloud.recoveryText': 'Keep this code. You will need it after reinstalling the app:\\n\\n{code}',";
const enRecNew =
  "  'cloud.recoveryText': 'Keep this code. You will need it after reinstalling the app or to connect remote devices:\\n\\n{code}',\n" +
  enErrLines.join('\n');
src = replaceOnce(src, enRecOld, enRecNew);

if (src === before) throw new Error('no changes made');
writeFileSync(FILE, src, 'utf8');
console.log('OK: RU placeholder/desc replaced, RU recoveryText updated + ' + ruErrLines.length + ' err keys');
console.log('OK: EN placeholder/desc replaced, EN recoveryText updated + ' + enErrLines.length + ' err keys');
console.log('size', before.length, '->', src.length);
