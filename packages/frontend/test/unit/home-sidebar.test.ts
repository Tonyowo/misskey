/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import { globalEvents } from '@/events.js';
import HomeSidebar from '@/ui/_common_/home-sidebar.vue';
import { i18n } from '@/i18n.js';

const { getUsers, getTrends } = vi.hoisted(() => ({ getUsers: vi.fn(), getTrends: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: getUsers, misskeyApiGet: getTrends }));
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
	test('retains follow state across batches, including the last incomplete batch', async () => {
		getUsers.mockResolvedValueOnce({ 'tag:art': 'art' }).mockResolvedValue(['alice', 'bob', 'carol', 'dave'].map(username => ({ user: { id: username, username, host: null }, tag: null, note: null })));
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
		expect(getUsers).toHaveBeenCalledTimes(2);
		expect(getUsers).toHaveBeenLastCalledWith('users/discovery', expect.objectContaining({ interests: ['art'] }), undefined, expect.anything());
		expect(view.getByText('春の旅').closest('a')?.getAttribute('href')).toBe('/tags/' + encodeURIComponent('春の旅'));
	});

	test('refreshes after topic changes and drops excluded creators and deleted previews', async () => {
		const user = { id: 'artist', username: 'artist', host: null };
		const note = { id: 'post1', user, userId: user.id, text: 'sketch', tags: ['art'] };
		getTrends.mockResolvedValue([]);
		getUsers.mockResolvedValueOnce({}).mockResolvedValueOnce([{ user, tag: null, note: null }])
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

	test('keeps discovery links when either request fails', async () => {
		getUsers.mockRejectedValue(new Error('offline'));
		getTrends.mockRejectedValue(new Error('offline'));
		const view = render(HomeSidebar, options);
		await nextTick();
		expect(view.queryByRole('button', { name: i18n.ts._communityGrowth.next })).toBeNull();
		for (const href of ['/search', '/explore#topics', '/explore#users']) {
			expect(view.container.querySelector('a[href="' + href + '"]')).toBeTruthy();
		}
	});
});
