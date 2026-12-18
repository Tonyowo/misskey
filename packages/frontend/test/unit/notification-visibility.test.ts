/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { nextTick } from 'vue';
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
	if (previewOnly) {
		expect(misskeyApi).not.toHaveBeenCalled();
		return;
	}
	expect(misskeyApi).toHaveBeenCalledExactlyOnceWith('notifications/read', { notificationIds: ['first', 'second'] });
	expect(updateCurrentAccount).toHaveBeenCalledWith({ hasUnreadNotification: true, unreadNotificationsCount: 1 });
});
