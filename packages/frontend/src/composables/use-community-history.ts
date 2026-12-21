/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, ref } from 'vue';
import { localHistory } from '@/utility/community-history.js';
import type { HistoryEntry, HistoryKind } from '@/utility/community-history.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';

export function useCommunityHistory(userId: string | undefined, kind: HistoryKind) {
	const items = ref<HistoryEntry[]>([]);
	const enabled = ref(false);
	const failed = ref(false);
	const storage = userId ? localHistory(userId, kind) : null;

	function sync(action: (store: ReturnType<typeof localHistory>) => { items: HistoryEntry[]; enabled: boolean }) {
		if (!storage) return;
		try {
			const result = action(storage);
			if (JSON.stringify(items.value) !== JSON.stringify(result.items)) items.value = result.items;
			enabled.value = result.enabled;
			failed.value = false;
		} catch {
			failed.value = true;
		}
	}

	function refresh() {
		sync(store => store.read());
	}

	function changed(event: StorageEvent) {
		if (event.key === storage?.key || event.key == null) refresh();
	}

	refresh();
	onActivated(refresh);
	window.addEventListener('storage', changed);
	onBeforeUnmount(() => window.removeEventListener('storage', changed));

	return {
		items, enabled, failed, refresh,
		add: (value: string) => sync(store => store.add(value)),
		remove: (value: string) => sync(store => store.remove(value)),
		removeEntries: (entries: readonly HistoryEntry[]) => sync(store => store.removeEntries(entries)),
		toggle: () => sync(store => store.toggle()),
		async clear(text: string) {
			if (!(await os.confirm({ type: 'warning', danger: true, okText: i18n.ts.clear, text })).canceled) sync(store => store.clear());
		},
	};
}
