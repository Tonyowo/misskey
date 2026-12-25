/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { recommendationFeed, editorialRun, catchUp, discussionPicks, rankInterests } from '@/utility/discussion-picks.js';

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

test('only suggests discussion on a local official streak without moving the posts', () => {
	const account = { user: { username: 'movie', host: null, verification: { kind: 'official' } } };
	const list = Array(4).fill(account);
	expect(editorialRun(list)).toBe(true);
	expect(editorialRun(list.slice(1))).toBe(false);
	expect(editorialRun([{ user: { username: 'other', host: null } }, ...list])).toBe(false);
	expect(editorialRun([{ user: { ...account.user, host: 'test.example' } }, ...list])).toBe(false);
	expect(editorialRun([{ ...account, renoteId: 'id' }, ...list])).toBe(false);
});

test('combines charts with original discussion without losing the author or repeating the same link', () => {
	const a = { ...pool[0], text: 'https://example.org/news?utm_source=test' };
	const b = { ...pool[1], text: 'https://example.org/news' };
	const options = { interests: ['game'], hidden: ['anime'], viewed: new Set<string>() };
	expect(recommendationFeed([a, ...pool.slice(2)], [b, a], options).map(n => n.id)).toEqual(['3', '0']);
	expect(recommendationFeed([a, ...pool.slice(2)], [b, a], { ...options, reduced: new Set(['game']) }).map(n => n.id)).toEqual(['0', '3']);
	expect(recommendationFeed([a, ...pool.slice(2)], [b, a], { ...options, viewed: new Set(['3']) }).map(n => n.id)).toEqual(['0', '3']);
});

test('adds unseen subscriptions without displacing the first discussion or repeating its source', () => {
	const options = { interests: ['film'], hidden: ['anime'], reduced: new Set(['game']), viewed: new Set(['read']) };
	const chart = { ...pool[0], text: 'https://example.org/story' };
	const extra = ['read', 'new', 'another', 'third', 'fourth'].map(id => ({ ...pool[0], userId: id, id }));
	const result = recommendationFeed([chart], [pool[1]], options, [
		{ ...chart, id: 'same', text: chart.text + '?utm_source=press' },
		{ ...pool[3], tags: ['game_ep12'] }, pool[2], ...extra,
	]);
	expect(result.map(post => post.id)).toEqual(['0', '1', 'new', 'another', 'third']);
});

test('gives unanswered originals a chance within a shared interest only', () => {
	const base = { ...returning[0], repliesCount: 0 };
	const news = { ...base, user: { verification: { kind: 'official' } } };
	const peer = { ...base, id: 'peer', user: { isBot: false } };
	const posts = [news, { ...peer, id: 'quote', renoteId: 'other' }, { ...peer, id: 'locked', hasReplyVisibleContent: true, repliesCount: 99 }, peer];
	expect(rankInterests(posts, ['tag0'], [], now)[0]).toBe(peer);
	expect(rankInterests(posts, [], [], now)[0]).toBe(news);
});
