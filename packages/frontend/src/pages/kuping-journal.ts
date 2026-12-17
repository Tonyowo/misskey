/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as os from '@/os.js';
import XJournal from './kuping-journal.vue';

export function openJournal(workId: string, refresh: () => Promise<void>) {
	let changed = false;
	const { dispose } = os.popup(XJournal, { workId }, {
		saved: () => { changed = true; },
		closed: () => {
			dispose();
			if (changed) void refresh();
		},
	});
}
