/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { eventTopic, rankPosts, reportStatus, startOfPeriod } from '@/utility/community-growth.js';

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
