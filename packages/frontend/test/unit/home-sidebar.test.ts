/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick, ref } from 'vue';
import { globalEvents } from '@/events.js';
import HomeSidebar from '@/ui/_common_/home-sidebar.vue';
import { i18n } from '@/i18n.js';

const { getUsers, getTrends } = vi.hoisted(() => ({ getUsers: vi.fn(), getTrends: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: getUsers, misskeyApiGet: getTrends }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer', mutedWords: [], hardMutedWords: [] } }));
vi.mock('@/composables/use-note.js', () => ({ checkNoteWordMute: () => false }));
vi.mock('@/composables/use-note-capture.js', () => ({ useNoteCapture: () => ({ subscribe: vi.fn() }) }));
vi.mock('@/composables/use-watchlist.js', () => ({ useEpisodeWarning: () => false }));
vi.mock('@/os.js', () => ({ alert: vi.fn() }));
vi.mock('@/utility/temporary-hide.js', () => ({ hideList: () => null, matchHiddenNote: () => null }));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/components/MkFollowButton.vue', () => ({
	default: {
		props: ['user'],
		data: () => ({ following: false }),
		template: '<button :aria-label="user.username" :aria-pressed="following" @click="following = true"></button>',
	},
}));

const options = {
	global: {
		stubs: {
			MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
			MkAvatar: true,
			MkUserName: true,
			MkAcct: true,
		},
	},
};

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('community home sidebar', () => {
	test('quick search opens in place and removes only the selected recent term', async () => {
		getUsers.mockResolvedValue([]);
		const key = 'communityHistory:viewer:searches';
		localStorage.setItem(key, JSON.stringify({ enabled: true, items: ['first', 'second'].map(value => ({ value, time: 1 })) }));
		try {
			const view = render(HomeSidebar, options);
			const field = view.getByRole('searchbox');
			field.focus();
			await nextTick();
			await fireEvent.click(view.getByRole('button', { name: i18n.ts.remove + ' first' }));
			expect(view.queryByText('first')).toBeNull();
			expect(view.getByText('second')).toBeTruthy();
			await fireEvent.keyDown(field, { key: 'Escape' });
			expect(view.queryByText('second')).toBeNull();
			expect(document.activeElement).toBe(field);
		} finally {
			localStorage.removeItem(key);
		}
	});

	test('retains follow state across batches, including the last incomplete batch', async () => {
		getUsers.mockImplementation(async endpoint => endpoint === 'hashtags/discover' ? [{ tag: '春の旅', authors: 4, posts: 6 }] : endpoint === 'i/registry/get-all' ? { 'tag:art': 'art' } : ['alice', 'bob', 'carol', 'dave'].map(username => ({ user: { id: username, username, host: null }, tag: null, note: null })));
		getTrends.mockResolvedValue([{ tag: '春の旅', usersCount: 4 }]);
		const view = render(HomeSidebar, options);
		await nextTick();
		const next = await view.findByRole('button', { name: i18n.ts._communityGrowth.next });
		const alice = view.getByRole('button', { name: 'alice' });
		await fireEvent.click(alice);
		await fireEvent.click(next);
		expect(view.queryByRole('button', { name: 'alice' })).toBeNull();
		expect(view.getByRole('button', { name: 'dave' })).toBeTruthy();
		await fireEvent.click(next);
		expect(view.getByRole('button', { name: 'alice' }).getAttribute('aria-pressed')).toBe('true');
		expect(getUsers).toHaveBeenCalledTimes(3);
		expect(getUsers).toHaveBeenLastCalledWith('users/discovery', expect.objectContaining({ interests: ['art'] }), undefined, expect.anything());
		expect(view.getByText('春の旅').closest('a')?.getAttribute('href')).toBe('/tags/' + encodeURIComponent('春の旅'));
	});

	test('refreshes after topic changes and drops excluded creators and deleted previews', async () => {
		const user = { id: 'artist', username: 'artist', host: null };
		const note = { id: 'post1', user, userId: user.id, text: 'sketch', tags: ['art'] };
		getTrends.mockResolvedValue([]);
		getUsers.mockResolvedValueOnce([]).mockResolvedValueOnce({}).mockResolvedValueOnce([{ user, tag: null, note: null }])
			.mockResolvedValue([{ user, tag: 'art', note }]);
		const view = render(HomeSidebar, options);
		await view.findByRole('button', { name: 'artist' });
		globalEvents.emit('communityTopicsChanged', ['art']);
		const reason = await view.findByText(/#art/);
		expect(reason.closest('a')?.getAttribute('href')).toBe('/notes/post1');
		globalEvents.emit('noteDeleted', note.id);
		await nextTick();
		expect(view.queryByText(/#art/)).toBeNull();
		globalEvents.emit('communityTopicsChanged', ['art']);
		await view.findByText(/#art/);
		globalEvents.emit('authorExcluded', user.id);
		await nextTick();
		expect(view.queryByRole('button', { name: 'artist' })).toBeNull();
	});

	test('shows public rooms only when allowed and skips duplicate trends on discovery', async () => {
		getUsers.mockImplementation(async endpoint => endpoint === 'chat/rooms/discover'
			? [{ id: 'room1', name: 'Drawing', memberCount: 2, joinRequestExists: true }]
			: []);
		const view = render(HomeSidebar, { ...options, props: { discovering: true, roomsEnabled: false } });
		await vi.waitFor(() => expect(getUsers).toHaveBeenCalledTimes(2));
		expect(getUsers.mock.calls.map(call => call[0])).toEqual(['i/registry/get-all', 'users/discovery']);
		await view.rerender({ discovering: true, roomsEnabled: true });
		expect((await view.findByText('Drawing')).closest('a')?.getAttribute('href')).toBe('/chat/room/room1');
		expect(getTrends).not.toHaveBeenCalled();
		await view.rerender({ discovering: true, roomsEnabled: false });
		expect(view.queryByText('Drawing')).toBeNull();
	});

	test('only recommends matching creators and removes the current topic from subscriptions', async () => {
		const sidebarTopic = ref('art');
		getUsers.mockImplementation(async endpoint => endpoint === 'i/registry/get-all' ? { a: 'art', b: 'anime' } : []);
		const view = render(HomeSidebar, { props: { discovering: true }, global: { ...options.global, provide: { sidebarTopic } } });
		await view.findByText('#anime');
		expect(view.queryByText('#art')).toBeNull();
		expect(getUsers).toHaveBeenCalledWith('users/discovery', expect.objectContaining({ interests: ['art'], onlyInterests: true }), undefined, expect.anything());
		sidebarTopic.value = 'anime';
		await view.findByText('#art');
		expect(view.queryByText('#anime')).toBeNull();
	});

	test('removes post links when the visible note changes', async () => {
		const readingContext = ref<{ userId: string; tags: string[] } | null>({ userId: 'viewer', tags: ['art'] });
		getUsers.mockResolvedValue(null);
		const view = render(HomeSidebar, { global: { ...options.global, provide: { readingNote: ref(true), readingContext } } });
		await view.findByText('#art');
		readingContext.value = null;
		await nextTick();
		expect(view.queryByText('#art')).toBeNull();
		expect(getUsers.mock.calls.some(([endpoint]) => endpoint === 'hashtags/discover')).toBe(false);
	});

	test('keeps discovery links when either request fails', async () => {
		getUsers.mockRejectedValue(new Error('offline'));
		getTrends.mockRejectedValue(new Error('offline'));
		const view = render(HomeSidebar, options);
		await nextTick();
		expect(view.queryByRole('button', { name: i18n.ts._communityGrowth.next })).toBeNull();
		expect(view.getByRole('searchbox')).toBeTruthy();
		for (const href of ['/explore#topics', '/explore#users']) {
			expect(view.container.querySelector('a[href="' + href + '"]')).toBeTruthy();
		}
	});
});

test('profile shortcuts use only the current account and keep subscriptions private to the owner', async () => {
	const sidebarProfile = ref({ id: 'viewer', username: 'bob', host: null as string | null });
	getUsers.mockResolvedValue({ 'tag:art': 'art' });
	const view = render(HomeSidebar, { global: { ...options.global, provide: { sidebarProfile } } });
	await view.findByText('#art');
	expect(view.container.querySelector('a[href="/@bob/achievements"]')).toBeTruthy();
	sidebarProfile.value = { id: 'remote', username: 'alice', host: 'example.org' };
	await nextTick();
	expect(view.container.querySelector('a[href="/@alice@example.org/about"]')).toBeTruthy();
	expect(view.container.querySelector('a[href$="/achievements"]')).toBeNull();
	expect(view.queryByText('#art')).toBeNull();
	expect(getUsers.mock.calls.some(([endpoint]) => endpoint === 'users/discovery')).toBe(false);
});
