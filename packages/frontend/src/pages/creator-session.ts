/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch } from 'vue';

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
	const next = [...items];
	if (from >= 0 && to >= 0 && from < next.length && to < next.length) {
		next.splice(to, 0, ...next.splice(from, 1));
	}
	return next;
}

// A tab owns its own unfinished work. Never sync this data or reuse it across accounts.
export function useCreatorSession<T>(owner: string | undefined, type: 'article' | 'gallery', snapshot: () => T | null, restore: (draft: T) => void) {
	const status = ref<'saved' | 'failed' | null>(null);
	const key = `wowcool:creator:1:${owner}:${type}`;
	if (owner) {
		try {
			const raw = sessionStorage.getItem(key);
			if (raw) {
				restore(JSON.parse(raw));
				status.value = 'saved';
			}
		} catch {
			status.value = 'failed';
		}
	}

	function clear() {
		if (!owner) return;
		try {
			sessionStorage.removeItem(key);
			status.value = null;
		} catch {
			status.value = 'failed';
		}
	}

	watch(snapshot, value => {
		if (!owner) return;
		if (value == null) return clear();
		try {
			sessionStorage.setItem(key, JSON.stringify(value));
			status.value = 'saved';
		} catch {
			status.value = 'failed';
		}
	}, { deep: true });

	return { status, clear };
}
