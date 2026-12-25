/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { matchesSession } from '@/utility/account-session.js';
import { miLocalStorage } from '@/local-storage.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

export function settingsSession({ id, token }: { id: string; token: string }) {
	return () => {
		if (matchesSession({ id, token }, () => miLocalStorage.getItemAsJson('account'))) return true;
		void os.alert({ type: 'warning', text: i18n.ts._communityAccount.stale });
		return false;
	};
}
