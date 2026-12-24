/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, shallowRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { miLocalStorage } from '@/local-storage.js';
import { usersSearchAvailable } from '@/utility/check-permissions.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { topicNames } from '@/utility/community-topics.js';
import { searchTerms } from '@/utility/search-session.js';

export function hiddenTopics() {
	const hidden = $i && miLocalStorage.getItemAsJson(`topicPicks:${$i.id}`)?.hidden;
	return Array.isArray(hidden) ? topicNames(hidden) : [];
}

export function useSearchSuggestions(input: () => string, scope: () => string, trends: () => string[]) {
	const users = shallowRef<entities.UserLite[]>([]);
	const works = shallowRef<entities.WorksSearchResponse>([]);
	const matches = shallowRef<string[]>([]);
	const terms = computed(() => searchTerms(input()));
	const topics = computed(() => {
		const { tag, handle } = terms.value;
		if (!tag || handle || !['all', 'topics'].includes(scope())) return [];
		return [...new Set([...matches.value, ...trends().filter(name => name.includes(tag))])].slice(0, 3);
	});

	watch([terms, scope, usersSearchAvailable], ([term, tab, allowed], _, cleanup) => {
		users.value = [];
		works.value = [];
		matches.value = [];
		const { text, tag, handle, hashtag } = term;
		if (!$i || !text || text.length > 100 || /https?:\/\//iu.test(text)) return;
		const controller = new AbortController();
		const signal = controller.signal;
		const timer = window.setTimeout(() => {
			// Each source can fail independently. Never reuse results from an older input.
			if (allowed && !hashtag && (tab === 'all' || tab === 'users')) {
				const origin = instance.federation === 'none' || !handle ? 'local' : 'combined';
				void misskeyApi('users/search', { query: text, origin, limit: 3, detail: false }, undefined, signal).then(rows => {
					if (!signal.aborted) users.value = rows;
				}).catch(() => {});
			}
			if (!handle && !hashtag && (tab === 'all' || tab === 'works') && (text.length >= 2 || tab === 'works')) {
				void misskeyApi('works/search', { query: term.workQuery, limit: 2 }, undefined, signal).then(rows => {
					if (!signal.aborted) works.value = rows;
				}).catch(() => {});
			}
			if (!handle && tag && (tab === 'all' || tab === 'topics')) {
				void misskeyApi('hashtags/discover', { query: tag, limit: 4 }, undefined, signal).then(rows => {
					if (signal.aborted) return;
					const hidden = hiddenTopics();
					matches.value = topicNames(rows.map(row => row.tag)).filter(name => !hidden.includes(name));
				}).catch(() => {});
			}
		}, 320);
		cleanup(() => {
			window.clearTimeout(timer);
			controller.abort();
		});
	}, { immediate: true });

	return { users, works, topics };
}
