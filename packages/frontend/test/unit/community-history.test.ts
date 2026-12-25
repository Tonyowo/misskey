/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test } from 'vitest';
import type { entities } from 'misskey-js';
import { canRemember, localHistory, normalizeQuery } from '@/utility/community-history.js';
import { topicName } from '@/utility/community-topics.js';

afterEach(() => window.localStorage.clear());

test('normalizes paired Chinese hashtags and full-width mentions', () => {
	expect(topicName(normalizeQuery('　＃周末Ａ＃ '))).toBe('周末a');
	expect(normalizeQuery('＠ｌｉｎ')).toBe('@lin');
});

test('separate bounded histories per account, newest first without duplicates', () => {
	const searches = localHistory('a', 'searches');
	const views = localHistory('a', 'views');
	for (let i = 0; i < 110; i++) {
		searches.add(String(i));
		views.add(String(i));
	}
	expect(views.read().items).toHaveLength(100);
	expect(searches.add('100').items).toHaveLength(20);
	expect(searches.add('https://example.com/').items[0].value).toBe('100');
	expect(searches.remove('100').items).toHaveLength(19);
	expect(localHistory('b', 'searches').read().items).toEqual([]);
	searches.toggle();
	searches.clear();
	expect(localHistory('a', 'searches').add('test')).toEqual({ enabled: false, items: [] });
	expect(views.read().enabled).toBe(true);
});

test('recovers damaged records without re-enabling tracking', () => {
	const views = localHistory('a', 'views');
	window.localStorage.setItem(views.key, '{');
	expect(views.clear()).toEqual({ enabled: false, items: [] });
});

test('only public, non-sensitive posts can be remembered', () => {
	const post = { visibility: 'public' } as entities.Note;
	expect(canRemember(post)).toBe(true);
	for (const change of [
		{ visibility: 'specified' }, { visibility: 'followers' }, { visibility: 'home' },
		{ isHidden: true }, { hasReplyVisibleContent: true }, { cw: 'warning' },
		{ files: [{ isSensitive: true }] }, { channel: { isSensitive: true } },
		{ renoteId: 'a', renote: { visibility: 'followers' } },
	]) expect(canRemember({ ...post, ...change } as entities.Note)).toBe(false);
});

test('invalid timestamps cannot break the history list', () => {
	const views = localHistory('a', 'views');
	window.localStorage.setItem(views.key, JSON.stringify({ items: [
		{ value: 'bad', time: Number.MAX_SAFE_INTEGER },
		{ value: 'good', time: 1234 },
	] }));
	expect(views.read().items).toEqual([{ value: 'good', time: 1234 }]);
});

test('search history merges width, spacing and case variants without changing view IDs', () => {
	const searches = localHistory('account', 'searches');
	const first = searches.add('Blue Sky').items[0];
	const entries = searches.add(normalizeQuery(' ＢＬＵＥ   sky ')).items;
	expect(entries).toEqual([expect.objectContaining({ id: first.id, value: 'BLUE sky' })]);
	const views = localHistory('account', 'views');
	views.add('Ab');
	expect(views.add('ab').items).toHaveLength(2);
});

test('batch removal keeps revisits made while confirming and preserves paused history', () => {
	const views = localHistory('a', 'views');
	views.add('first');
	const entries = views.add('second').items;
	views.toggle();
	const snapshot = entries.map(entry => entry.value === 'first' ? { ...entry, time: entry.time - 1 } : entry);
	expect(views.removeEntries(snapshot)).toEqual({ enabled: false, items: [entries[1]] });
});

test('legacy duplicate views do not displace other records or duplicate row keys', () => {
	const views = localHistory('a', 'views');
	window.localStorage.setItem(views.key, JSON.stringify({ enabled: false, items: [
		...Array.from({ length: 100 }, (_, index) => ({ value: 'same', time: 101 - index })),
		{ value: 'older', time: 1 },
	] }));
	expect(views.read()).toEqual({ enabled: false, items: [{ value: 'same', time: 101 }, { value: 'older', time: 1 }] });
});
