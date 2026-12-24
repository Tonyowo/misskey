/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import type { entities } from 'misskey-js';
import { groupNotifications, recentEventIds, unreadGroups, unreadSignals } from '@/utility/notification-groups.js';
import Timeline from '@/components/MkStreamingNotificationsTimeline.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { updateCurrentAccount } from '@/accounts.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn().mockResolvedValue({ unreadCount: 1 }) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {} } }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({ useChannel: () => ({ on: vi.fn(), dispose: vi.fn() }) }) }));
vi.mock('@/components/MkNote.vue', () => ({ default: {} }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: {} }));
vi.mock('@/components/MkNotification.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/utility/paginator.js', async () => {
	const { ref } = await import('vue');
	return {
		Paginator: class {
			fetching = ref(false);
			error = ref(null);
			canFetchOlder = ref(false);
			fetchingOlder = ref(false);
			fetchOlderFailed = ref(false);
			items = ref<{ id: string; type: string; isRead: boolean; createdAt: string }[]>([]);
			init() {
				this.items.value = ['first', 'second', 'below'].map(id => ({ id, type: 'follow', isRead: false, createdAt: '2026-12-01T10:00:00Z' }));
			}
		},
	};
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test.each([true, false])('only marks visible rows in the inbox, previewOnly=%s', async previewOnly => {
	vi.clearAllMocks();
	vi.useFakeTimers();
	const observed = new Set<Element>();
	let intersect: (entries: { target: Element; isIntersecting: boolean }[]) => void;
	vi.stubGlobal('IntersectionObserver', class {
		constructor(callback: typeof intersect) { intersect = callback; }
		observe(el: Element) { observed.add(el); }
		unobserve(el: Element) { observed.delete(el); }
		disconnect() { observed.clear(); }
	});
	render(Timeline, { props: { previewOnly }, global: { directives: { appear: {} }, stubs: { MkResult: true, MkLoading: true, MkError: true } } });
	await nextTick();
	expect(observed.size).toBe(3);
	intersect!([...observed].map(target => ({ target, isIntersecting: target.getAttribute('data-scroll-anchor') !== 'below' })));
	await vi.advanceTimersByTimeAsync(250);
	expect(misskeyApi).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(150);
	if (previewOnly) {
		expect(misskeyApi).not.toHaveBeenCalled();
		return;
	}
	expect(misskeyApi).toHaveBeenCalledExactlyOnceWith('notifications/read', { notificationIds: ['first', 'second'] });
	expect(updateCurrentAccount).toHaveBeenCalledWith({ hasUnreadNotification: true, unreadNotificationsCount: 1 });
});

const event = (id: string, user: string, type: 'reaction' | 'renote', target: string) => ({
	id, type, user: { id: user }, createdAt: '2026-12-01T12:00:00Z', isRead: id === 'new',
	note: type === 'renote' ? { id, renoteId: target } : { id: target }, reaction: id,
} as entities.Notification);

test.each(['reaction', 'renote'] as const)('groups %s by original subject while retaining every read ID', type => {
	const items = [event('new', 'a', type, 'post'), event('middle', 'b', type, 'post'), event('old', 'a', type, 'post'), event('other', 'b', type, 'comment')];
	const grouped = groupNotifications(items, true);
	expect(grouped).toHaveLength(2);
	expect(grouped[0].sourceIds).toEqual(['new', 'middle', 'old']);
	expect(grouped[0].notification).toMatchObject({ id: 'new', isRead: false, type: type + ':grouped', note: { id: type === 'reaction' ? 'post' : 'new' } });
	const first = grouped[0].notification;
	if (first.type === 'reaction:grouped') expect(first.reactions.map(entry => entry.reaction)).toEqual(['new', 'middle']);
	if (first.type === 'renote:grouped') expect(first.users.map(user => user.id)).toEqual(['a', 'b']);
	expect(groupNotifications(items, false)).toHaveLength(4);
	expect(items[0].isRead).toBe(true);
});

test('repeated reactions by one person keep the latest reaction without a duplicate avatar', () => {
	const [group] = groupNotifications([event('new', 'a', 'reaction', 'post'), event('old', 'a', 'reaction', 'post')], true);
	expect(group.notification).toMatchObject({ type: 'reaction', reaction: 'new', isRead: false });
	expect(group.sourceIds).toEqual(['new', 'old']);
});

test('keeps a single reply for a simultaneous mention and retains distinct read receipts', () => {
	const note = { id: 'reply' };
	const mention = { id: 'a', type: 'mention', note, isRead: false } as entities.Notification;
	const reply = { id: 'b', type: 'reply', note, isRead: true } as entities.Notification;
	const other = { ...mention, id: 'c', note: { id: 'other' } } as entities.Notification;
	const rows = groupNotifications([mention, other, reply, mention], false);
	expect(rows).toHaveLength(2);
	expect(rows[0]).toMatchObject({ notification: { type: 'reply', isRead: false }, sourceIds: ['a', 'b'] });
	expect(reply.isRead).toBe(true);
});

test('suppresses replay without accumulating IDs indefinitely', () => {
	const first = recentEventIds();
	expect(first('message')).toBe(true);
	expect(first('message')).toBe(false);
	for (let n = 0; n < 256; n++) first(String(n));
	expect(first('message')).toBe(true);
});

test('a partial receipt already counts pending unread events from the stream', () => {
	const signals = unreadSignals();
	signals.delivered('a');
	signals.delivered('b');
	signals.receipt(['a']);
	expect(signals.unread('b')).toBe(false);
	expect(signals.unread('a')).toBe(false);
	signals.delivered('c');
	expect(signals.unread('c')).toBe(true);
	expect(signals.unread('c')).toBe(false);
});

test('unread headers group within their own timeline and keep read separators', () => {
	const a = event('first', 'a', 'reaction', 'post');
	const b = event('last', 'b', 'reaction', 'post');
	const separator = { id: 'middle', type: 'follow', isRead: true } as entities.Notification;
	const login = { id: 'login', type: 'login', isRead: false } as entities.Notification;
	expect(unreadGroups([a, login, b], 3, true)).toEqual({ activity: 1, system: 1 });
	expect(unreadGroups([a, separator, b], 2, true)).toEqual({ activity: 2, system: 0 });
	expect(unreadGroups([a, b], 3, true)).toBeNull();
});
