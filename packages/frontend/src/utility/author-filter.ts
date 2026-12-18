/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reactive } from 'vue';

// Apply successful changes to already loaded cards. New requests are filtered by the server.
export function createAuthorFilter() {
	const blocked = reactive(new Set<string>());
	const muted = reactive(new Set<string>());
	const timers = new Map<string, number>();

	function setMuted(id: string, active: boolean, expiresAt: number | null = null) {
		window.clearTimeout(timers.get(id));
		timers.delete(id);
		if (!active) {
			muted.delete(id);
			return;
		}
		muted.add(id);
		if (expiresAt != null) {
			timers.set(id, window.setTimeout(() => setMuted(id, false), Math.max(0, expiresAt - Date.now())));
		}
	}

	return {
		setMuted,
		setBlocked(id: string, active: boolean) {
			if (active) blocked.add(id);
			else blocked.delete(id);
		},
		excludes: (id: string) => muted.has(id) || blocked.has(id),
	};
}

export const authorFilter = createAuthorFilter();
