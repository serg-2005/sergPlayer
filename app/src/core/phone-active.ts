/**
 * The server info of the currently open phone dialog. PhoneImportDialogView
 * publishes its started server here so the backup panel (F1b) can poll
 * `pendingPhoneImport` on the SAME room the user sees in the dialog QR.
 */
import { signal } from '@preact/signals';
import type { PhoneServerInfo } from './phone-add';

export const activePhoneServer = signal<PhoneServerInfo | null>(null);
