/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue';
import { useStream } from '@/stream.js';

const revision = ref(0);

export function invalidateRelationships() {
	revision.value++;
}

// RouterView retains a separate instance for each relationship tab. Keep the
// scroll position and loaded pages unless a relationship actually changed.
export function useRelationshipRefresh(refresh: () => void, live = false) {
	let active = true;
	let dirty = false;
	let timer: number | undefined;
	const connection = useStream().useChannel('main');

	function flush() {
		window.clearTimeout(timer);
		if (!active || !dirty) return;
		dirty = false;
		refresh();
	}

	function mark() {
		dirty = true;
		if (live && active) {
			window.clearTimeout(timer);
			timer = window.setTimeout(flush, 150);
		}
	}

	watch(revision, mark, { flush: 'sync' });
	connection.on('follow', mark);
	connection.on('unfollow', mark);
	connection.on('followed', mark);
	onUnmounted(() => {
		window.clearTimeout(timer);
		connection.dispose();
	});
	onDeactivated(() => {
		active = false;
		window.clearTimeout(timer);
	});
	onActivated(() => {
		active = true;
		flush();
	});
}
