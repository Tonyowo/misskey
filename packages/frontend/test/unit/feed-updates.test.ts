/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test } from 'vitest';
import type { entities } from 'misskey-js';
import { feedState, isFresh } from '@/composables/use-feed-updates.js';
import { localHistory, viewedPosts } from '@/utility/community-history.js';
import { miLocalStorage } from '@/local-storage.js';
import { calendarUpdates, type CalendarItem } from '@/utility/work-calendar.js';

afterEach(() => window.localStorage.clear());

const post = { id: 'post', userId: 'b', visibility: 'public', createdAt: new Date(2000).toISOString() } as entities.Note;

test('first visit does not relabel history, private content or reposts as new', () => {
	const seen = feedState('a', 1000);
	expect(isFresh(post, 'a', seen)).toBe(true);
	expect(isFresh(post, 'b', seen)).toBe(false);
	expect(isFresh(post, 'c', feedState('c', 2000))).toBe(false);
	for (const change of [{ renoteId: 'id' }, { cw: 'spoiler' }, { visibility: 'followers' }, { isHidden: true }]) {
		expect(isFresh({ ...post, ...change } as entities.Note, 'a', seen)).toBe(false);
	}
});

test('impressions suppress repeats without polluting history and follow account privacy controls', () => {
	const history = localHistory('a', 'views');
	miLocalStorage.setItemAsJson('feedSeen:a', { since: 1000, ids: ['post'], times: [2000] });
	expect(isFresh(post, 'a', feedState('a'))).toBe(false);
	expect(viewedPosts('a').has('post')).toBe(true);
	expect(viewedPosts('b').size).toBe(0);
	expect(history.read().items).toEqual([]);
	const entries = history.add('post').items;
	history.removeEntries(entries);
	expect(viewedPosts('a').size).toBe(0);
	history.clear();
	expect(viewedPosts('a').size).toBe(0);
	history.toggle();
	expect(feedState('a')).toBeNull();
	expect(miLocalStorage.getItem('feedSeen:a')).toBeNull();
});

test('updates respect muted bells, collapse duplicate schedules and keep separate seasons', () => {
	const work = { id: 's1', title: '同名', enabled: true, unread: 'plan:2026-12-01:2|plan:2026-12-01:2', receipt: 'original' } as CalendarItem;
	const next = { ...work, id: 's2', unread: 'release:2026-12-02' };
	const updates = calendarUpdates([work, work, next, { ...work, id: 'off', enabled: false }, { ...work, id: 'seen', unread: '' }]);
	expect(updates.map(row => row.id)).toEqual(['s2', 's1']);
	expect(updates[1].unread).toBe('plan:2026-12-01:2');
	expect(updates[1].receipt).toBe('original');
});
