/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { notificationTypes } from 'misskey-js';
import type { ChatHistoryItem } from '@/pages/chat/history-items.js';
import { conversationKey, pinnedFirst } from '@/pages/chat/history-items.js';
import { availableChatHomeTab } from '@/pages/chat/home.route.js';
import { excludedNotificationTypes } from '@/utility/notification-categories.js';
import { appendTopics, discussionTopic, isTallImage, orderComments, otherComments, postTextLength, recentTopics, removeActivityNote } from '@/utility/community-content.js';

test('counts the complete post in Unicode code points, including topics', () => {
	expect(postTextLength('字'.repeat(2999) + '😀')).toBe(3000);
	expect(postTextLength('字'.repeat(3000) + '😀')).toBe(3001);
	expect(postTextLength(appendTopics('😀', '游戏'))).toBe(appendTopics('字', '游戏').length);
});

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
	expect(system).toContain('receiveFollowRequest');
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

test('removing the last loaded activity refills only when older items may remain', () => {
	const items = ref(['one', 'two'].map(id => ({ id: 'entry-' + id, createdAt: '', note: { id } })));
	const paginator = {
		items, canFetchNewer: ref(false), order: ref<'oldest' | 'newest'>('newest'), canFetchOlder: ref(true), reload: vi.fn(),
		removeItem: (id: string) => { items.value = items.value.filter(entry => entry.id !== id); },
	};
	removeActivityNote(paginator, 'one');
	expect(items.value.map(item => item.note.id)).toEqual(['two']);
	expect(paginator.reload).not.toHaveBeenCalled();
	removeActivityNote(paginator, 'two');
	removeActivityNote(paginator, 'two');
	expect(paginator.reload).toHaveBeenCalledOnce();
	paginator.canFetchOlder.value = false;
	items.value = [{ id: 'entry-three', createdAt: '', note: { id: 'three' } }];
	removeActivityNote(paginator, 'three');
	expect(paginator.reload).toHaveBeenCalledOnce();
	paginator.order.value = 'oldest';
	paginator.canFetchNewer.value = true;
	items.value = [{ id: 'entry-four', createdAt: '', note: { id: 'four' } }];
	removeActivityNote(paginator, 'four');
	expect(paginator.reload).toHaveBeenCalledTimes(2);
});

test('reply gates cannot inflate the popular comment order', () => {
	const gated = { reactionCount: 0, repliesCount: 99, hasReplyVisibleContent: true };
	const normal = { reactionCount: 0, repliesCount: 1 };
	expect(orderComments([gated, normal], true)).toEqual([normal, gated]);
});

test('reserves the linked reply even when its fresh lookup has no result', () => {
	const items = [{ id: 'linked' }, { id: 'other' }];
	expect(otherComments(items, 'linked')).toEqual([items[1]]);
	expect(otherComments(items, 'other')).toEqual([items[0]]);
	expect(otherComments(items)).toBe(items);
});

test('only links a single explicit discussion topic and preserves seasons', () => {
	expect(discussionTopic(['番剧资讯', '作品第二季'])).toBe('作品第二季');
	expect(discussionTopic(['游戏资讯'])).toBeNull();
	expect(discussionTopic(['电影', '甲', '乙'])).toBeNull();
	expect(discussionTopic(['甲', '甲_ep2'])).toBeNull();
});

test('a long conversation cannot crowd out comments with broader reactions', () => {
	const thread = { reactionCount: 0, repliesCount: 50 };
	const voted = { reactionCount: 4, repliesCount: 0 };
	expect(orderComments([thread, voted], true)).toEqual([voted, thread]);
});
