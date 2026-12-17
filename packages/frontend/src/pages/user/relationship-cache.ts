/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onUnmounted } from 'vue';
import { useStream } from '@/stream.js';

let revision = 0;

export function invalidateRelationships() {
	revision++;
}

// RouterView retains a separate instance for each relationship tab. Keep the
// scroll position and loaded pages unless a relationship actually changed.
export function useRelationshipRefresh(refresh: () => void) {
	let seen = revision;
	let dirty = false;
	const connection = useStream().useChannel('main');
	const mark = () => { dirty = true; };
	connection.on('follow', mark);
	connection.on('unfollow', mark);
	connection.on('followed', mark);
	onUnmounted(() => connection.dispose());
	onActivated(() => {
		if (!dirty && seen === revision) return;
		dirty = false;
		seen = revision;
		refresh();
	});
}
