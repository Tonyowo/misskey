/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import type { InjectionKey } from 'vue';
import type { entities } from 'misskey-js';
import type { MenuItem } from '@/types/menu.js';
import { miLocalStorage } from '@/local-storage.js';

export const pickMenu: InjectionKey<(note: entities.Note) => MenuItem[]> = Symbol('pickMenu');
type Feedback = { post: string; tag?: string; until: number };

export function recommendationFeedback(account: string) {
	const key = `recommendationFeedback:${account}` as const;
	const items = shallowRef<Feedback[]>([]);

	function read() {
		const raw = miLocalStorage.getItemAsJson(key);
		return Array.isArray(raw) ? raw.filter((row): row is Feedback => typeof row?.post === 'string' &&
			(row.tag === undefined || typeof row.tag === 'string') && Number.isSafeInteger(row.until) && row.until > Date.now()).slice(0, 100) : [];
	}

	function save(next: Feedback[]) {
		if (next.length) miLocalStorage.setItemAsJson(key, next);
		else miLocalStorage.removeItem(key);
		items.value = next;
	}

	function refresh() {
		try {
			items.value = read();
		} catch { /* Storage may be disabled. */ }
	}

	refresh();
	return {
		items, refresh,
		reset: () => save([]),
		add(post: string, tag?: string) {
			const rule = { post, tag, until: Date.now() + 7 * 86400000 };
			save([rule, ...read()].slice(0, 100));
			return () => save(read().filter(row => row.post !== post || row.until !== rule.until));
		},
	};
}
