/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { catchUp, discussionPicks, rankInterests } from '@/utility/discussion-picks.js';

const pool = ['film', 'film', 'anime', 'game'].map((tag, i) => ({ id: String(i), userId: String(i), tags: [tag] }));

test('prefers unread posts and a different topic, retaining the full feed', () => {
	const result = discussionPicks(pool, { limit: 4, viewed: new Set(['3']) });
	expect(result.map(post => post.id)).toEqual(['0', '2', '1', '3']);
	expect(pool[1].id).toBe('1');
});

test('suppresses duplicate articles across cards, keeping distinct episodes', () => {
	const posts = ['1&utm_source=test', '1', '2', '2&fbclid=x'].map((q, i) => ({ ...pool[i], text: 'https://example.org/watch?episode=' + q }));
	expect(discussionPicks(posts, { displayed: [posts[0]], limit: 2 })).toEqual([posts[2]]);
});

test('respects hidden episode series and repeated text even when authors differ', () => {
	const text = '这是同一篇反复发布的文章，虽然来自不同账号，也只需要展示一条完整的内容。';
	const posts = pool.map(item => ({ ...item, text }));
	posts[0].tags = ['film_ep12'];
	expect(discussionPicks(posts, { hidden: ['film'], limit: 2 })).toEqual([posts[2]]);
});

const now = Date.parse('2026-12-23T12:00:00Z');
const day = 86400000;
const returning = Array.from({ length: 7 }, (_, i) => ({
	id: String(i), userId: String(i), tags: ['tag' + i], createdAt: new Date(now - i * 3600000).toISOString(), repliesCount: i === 3 ? 4 : 1,
}));

test('catch-up stays quiet on short visits, small backlogs or stale feeds', () => {
	expect(catchUp(returning, now - 3600000, new Set(), [], now)).toEqual([]);
	expect(catchUp(returning.slice(0, 4), now - day, new Set(), [], now)).toEqual([]);
	expect(catchUp(returning, now - day, new Set(['1', '2', '3']), [], now)).toEqual([]);
	expect(catchUp(returning, now - day, new Set(), [], now + 8 * day)).toEqual([]);
	expect(catchUp(returning.map(row => ({ ...row, repliesCount: 0 })), now - day, new Set(), [], now)).toEqual([]);
});

test('catch-up excludes read and hidden discussions and leaves chronology intact', () => {
	expect(catchUp(returning, now - day, new Set(['0']), ['tag3'], now).map(row => row.id)).toEqual(['2', '4']);
	expect(catchUp(returning, now - day, new Set(), [], now)[0].id).toBe('3');
	expect(returning[0].id).toBe('0');
});

test('recent participation matters, explicit follows weigh more, stale popularity fades', () => {
	const posts = [...returning.slice(0, 3), { ...returning[3], repliesCount: 500, createdAt: new Date(now - day * 30).toISOString() }];
	expect(rankInterests(posts, ['tag2', 'tag3'], ['tag1'], now).map(row => row.id)).toEqual(['2', '1', '0', '3']);
});
