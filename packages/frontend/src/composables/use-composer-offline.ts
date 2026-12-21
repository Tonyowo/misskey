/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onBeforeUnmount, onMounted, ref } from 'vue';

export function useComposerOffline() {
	const offline = ref(window.navigator.onLine === false);

	function sync() {
		offline.value = window.navigator.onLine === false;
	}

	const events = ['online', 'offline', 'pageshow'];
	onMounted(() => {
		for (const event of events) window.addEventListener(event, sync);
		sync();
	});
	onBeforeUnmount(() => {
		for (const event of events) window.removeEventListener(event, sync);
	});
	return offline;
}
