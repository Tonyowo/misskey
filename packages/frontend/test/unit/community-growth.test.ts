/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { eventTopic, rankPosts, reportStatus, seasonHighlights, startOfPeriod } from '@/utility/community-growth.js';

test('activity discussion uses the first real hashtag, not a URL fragment', () => {
	expect(eventTopic('https://example.org/#test ＃城市漫步＃ #出游')).toBe('城市漫步');
	expect(eventTopic('活动安排见 https://example.org/#test')).toBeNull();
	expect(eventTopic('没有指定话题')).toBeNull();
});

test('today begins at local midnight, week spans seven days', () => {
	const now = new Date(2026, 11, 14, 13, 0);
	expect(startOfPeriod(false, now)).toBe(new Date(2026, 11, 14).getTime());
	expect(startOfPeriod(true, now)).toBe(now.getTime() - 7 * 86400000);
});

test('ranking excludes older posts and uses recency to break ties without changing the source list', () => {
	const items = [0, 1, 2, 3].map(i => ({
		createdAt: new Date(i * 1000).toISOString(),
		reactionCount: [50, 2, 1, 0][i], repliesCount: i === 2 ? 1 : 0, renoteCount: i === 3 ? 4 : 0,
	}));
	expect(rankPosts(items, 1000)).toEqual([items[3], items[2], items[1]]);
	expect(items[0].reactionCount).toBe(50);
});

test('report results distinguish unresolved reports and closed reports without a decision', () => {
	expect(reportStatus({ resolved: false, resolvedAs: null })).toBe('pending');
	expect(reportStatus({ resolved: true, resolvedAs: null })).toBe('resolved');
	expect(reportStatus({ resolved: true, resolvedAs: 'reject' })).toBe('rejected');
	expect(reportStatus({ resolved: true, resolvedAs: 'accept' })).toBe('accepted');
});

test('season cards collapse without named public picks', () => {
	const item = { id: '1', title: '【活动】【番剧】 ', text: '#剧透' };
	expect(seasonHighlights([]).cards).toEqual([]);
	expect(seasonHighlights([item, { ...item, title: '【活动】【游戏】秘密', forYou: true }])).toEqual({ cards: [], eventTitle: undefined });
});

test('season picks keep category order, one newest title, internal links and no bodies', () => {
	const result = seasonHighlights([
		{ id: '6', title: '【活动】 周末', text: '' },
		{ id: '5', title: '【活动】【游戏】游戏', text: 'https://example.org/channels/abc' },
		{ id: '4', title: '【活动】【同人】画室', text: '/channels/abc123\r\n#别的' },
		{ id: '3', title: '【活动】【番剧】 新番', text: '剧情 ＃星河＃' },
		{ id: '2', title: '【活动】【番剧】旧番', text: '#旧番' },
	]);
	expect(result.eventTitle).toBe('周末');
	expect(result.cards.map(({ title, to }) => [title, to])).toEqual([
		['新番', '/tags/' + encodeURIComponent('星河')],
		['画室', '/channels/abc123'],
		['游戏', '/announcements/5'],
	]);
	expect(JSON.stringify(result)).not.toContain('剧情');
});
