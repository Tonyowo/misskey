/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test } from 'vitest';
import { localHistory } from '@/utility/community-history.js';
import { readSearch, saveSearch } from '@/utility/search-session.js';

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
