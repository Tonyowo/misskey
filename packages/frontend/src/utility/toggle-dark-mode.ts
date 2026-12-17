/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { confirm } from '@/os.js';
import { store } from '@/store.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

let isDarkModeConfirmShowing = false;

export async function toggleDarkMode() {
	const value = !store.s.darkMode;
	if (prefer.s.syncDeviceDarkMode) {
		if (isDarkModeConfirmShowing) return;
		isDarkModeConfirmShowing = true;
		const { canceled } = await confirm({
			type: 'question',
			text: i18n.tsx.switchDarkModeManuallyWhenSyncEnabledConfirm({ x: i18n.ts.syncDeviceDarkMode }),
		}).finally(() => {
			isDarkModeConfirmShowing = false;
		});
		if (canceled) return;

		prefer.commit('syncDeviceDarkMode', false);
	}
	store.set('darkMode', value);
}
