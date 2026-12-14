/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { notificationTypes } from 'misskey-js';
import type { ChatHistoryItem } from '@/pages/chat/history-items.js';
import { conversationKey, pinnedFirst } from '@/pages/chat/history-items.js';
import { availableChatHomeTab } from '@/pages/chat/home.route.js';
import { excludedNotificationTypes } from '@/utility/notification-categories.js';
import { appendTopics, isTallImage, orderComments, recentTopics } from '@/utility/community-content.js';

test('pins follow peers and rooms across new messages without disturbing chronological order', () => {
	const dm = { id: 'old', other: { id: 'same' }, message: {} } as ChatHistoryItem;
	const room = { id: 'latest', message: { toRoomId: 'same' } } as ChatHistoryItem;
	const next = { ...dm, id: 'new' };
	const other = { ...room, message: { ...room.message, toRoomId: 'other' } };
	const items = [room, other, next];
	expect(pinnedFirst(items, [conversationKey(dm)])).toEqual([next, room, other]);
	expect(pinnedFirst(items, [])).toEqual([room, other, next]);
});

test('interactions and system notifications partition all types, including when chat is disabled', () => {
	expect(availableChatHomeTab('notifications', false)).toBe('notifications');
	const social = excludedNotificationTypes('interactions')!;
	const system = excludedNotificationTypes('system')!;
	for (const type of notificationTypes) expect(social.includes(type)).not.toBe(system.includes(type));
	expect(system).toContain('follow');
	expect(social).toContain('abuseReportResolved');
	expect(social).toContain('receiveFollowRequest');
});

test('popular comments use stable ties without changing pagination order', () => {
	const items = [{ reactionCount: 0, repliesCount: 0 }, { reactionCount: 1, repliesCount: 2 }, { reactionCount: 3, repliesCount: 0 }];
	expect(orderComments(items, true)).toEqual([items[1], items[2], items[0]]);
	expect(orderComments(items, false)).toBe(items);
	expect(items[0].reactionCount).toBe(0);
});

test('formats paired hashtags without changing body whitespace', () => {
	expect(appendTopics('周末\n', ' ＃城市漫步＃　#摄影#  ')).toBe('周末\n#城市漫步 #摄影');
	expect(appendTopics('你好', '读书')).toBe('你好 #读书');
	expect(appendTopics('你好', '  ')).toBe('你好');
});

test('tall images require reliable dimensions', () => {
	expect(isTallImage({ width: 200, height: 400 })).toBe(true);
	expect(isTallImage({ width: 0, height: 400 })).toBe(false);
	expect(isTallImage({ width: 400, height: 300 })).toBe(false);
});

test('recent topics stay within one account and are bounded', () => {
	expect(recentTopics('alice', Array.from({ length: 25 }, (_, i) => String(i)))).toHaveLength(20);
	expect(recentTopics('alice', ['5', '5']).slice(0, 2)).toEqual(['5', '0']);
	expect(recentTopics('bob')).toEqual([]);
	window.localStorage.removeItem('recentTopics:alice');
});
