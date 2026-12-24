/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { localHistory } from '@/utility/community-history.js';
import { matchingHistory, quickSearchTopics, readSearch, saveSearch, searchTerms } from '@/utility/search-session.js';

const tabs = [{ key: 'notes' }];
afterEach(() => {
	window.history.replaceState(null, '');
	window.localStorage.clear();
});

test('only restores a permitted record for this account, without copying the term to history.state', () => {
	const store = localHistory('a', 'searches');
	const { items } = store.add('星海旅人');
	window.history.replaceState({ other: 1 }, '');
	saveSearch('a', items[0].id + ':notes:media');
	expect(window.history.state.other).toBe(1);
	expect(JSON.stringify(window.history.state)).not.toContain('星海旅人');
	expect(readSearch('a', items, tabs)).toEqual({ term: '星海旅人', tab: 'notes', filter: 'media' });
	expect(readSearch('b', items, tabs)).toBeNull();
	expect(readSearch('a', items, [])).toBeNull();
	expect(readSearch('a', store.remove('星海旅人').items, tabs)).toBeNull();
	expect(readSearch('a', store.add('星海旅人').items, tabs)).toBeNull();
});

test('opting out invalidates old history references, even after opting in again', () => {
	const store = localHistory('a', 'searches');
	saveSearch('a', store.add('漫画').items[0].id + ':notes:popular');
	store.toggle();
	store.toggle();
	expect(readSearch('a', store.add('漫画').items, tabs)).toBeNull();
	saveSearch('a', 'unknown:notes:invalid');
	expect(readSearch('a', store.read().items, tabs)).toBeNull();
});

test('quick topics expire and never cross accounts', async () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
	const load = vi.fn(async () => ['夏天']);
	const { signal } = new AbortController();
	try {
		await quickSearchTopics('a', load, signal);
		await quickSearchTopics('a', load, signal);
		expect(load).toHaveBeenCalledTimes(1);
		clock.mockReturnValue(30100);
		await quickSearchTopics('a', load, signal);
		await quickSearchTopics('b', load, signal);
		expect(load).toHaveBeenCalledTimes(3);
	} finally {
		clock.mockRestore();
	}
});

test('aborted and failed quick topics are retried', async () => {
	const abort = new AbortController();
	const load = vi.fn(async () => ['夏天']);
	const request = quickSearchTopics('c', load, abort.signal);
	abort.abort();
	await request;
	const { signal } = new AbortController();
	load.mockRejectedValueOnce(new Error('offline'));
	await expect(quickSearchTopics('c', load, signal)).rejects.toThrow('offline');
	await quickSearchTopics('c', load, signal);
	expect(load).toHaveBeenCalledTimes(3);
});

test('matches book titles, full-width handles and balanced hashtag markers without losing season numbers', () => {
	expect(searchTerms('《星际穿越》')).toMatchObject({ tag: '星际穿越', text: '星际穿越' });
	expect(searchTerms('＃巨人 第二季＃')).toMatchObject({ tag: '巨人第二季', hashtag: true });
	expect(searchTerms('＠alice＠example.org')).toMatchObject({ text: '@alice@example.org', tag: null, handle: true });
	expect(searchTerms('#摄影 夜景')).toMatchObject({ text: '#摄影 夜景', tag: null });
	expect(searchTerms('《Blade Runner 2049》')).toMatchObject({ workQuery: '《Blade Runner 2049》', text: 'Blade Runner 2049' });
	expect(searchTerms('C++').text).toBe('C++');
	expect(searchTerms('#').text).toBe('');
});

test('ranks prefixes above substring matches and omits the active term', () => {
	const entries = ['my game', 'Game', 'Game 2'].map(value => ({ value, time: 1 }));
	expect(matchingHistory(entries, ' ＧＡＭＥ ')).toEqual(['Game 2', 'my game']);
	expect(matchingHistory(entries, '')).toEqual(entries.map(item => item.value));
});
