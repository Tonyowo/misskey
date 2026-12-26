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
const route = ref({ route: { path: '/' }, props: new Map<string, string>() });
vi.mock('@/router.js', () => ({ useRouter: () => ({ currentRef: route, push: vi.fn() }) }));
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

function room(name: string, memberCount = 2) {
	return { id: name, name, memberCount, maxMembers: 200, ownerId: 'someone', discoverability: 'public', joinPolicy: 'request_required', allowJoinRequest: true };
}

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
			await fireEvent.keyDown(field, { key: 'ArrowDown', isComposing: true });
			expect(document.activeElement).toBe(field);
			await fireEvent.keyDown(field, { key: 'ArrowDown' });
			expect(document.activeElement).toBe(view.getByText('first').closest('button'));
			await fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
			expect(document.activeElement).toBe(view.getByText('second').closest('button'));
			await fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
			expect(document.activeElement).toBe(view.getByText('first').closest('button'));
			await fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
			expect(document.activeElement).toBe(field);
			await fireEvent.click(field);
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

	test('keeps ranked topics alongside eligible groups and respects chat permissions', async () => {
		getUsers.mockImplementation(async endpoint => {
			if (endpoint === 'hashtags/discover') return [{ tag: 'art', authors: 4, posts: 6 }];
			if (endpoint === 'chat/rooms/discover') return ['test', '测试群', 'Drawing', 'Films', 'Game', 'Books'].map((name, id) => ({ ...room(name), id: String(id) }));
			return [];
		});
		const view = render(HomeSidebar, options);
		expect((await view.findByText('art')).closest('a')?.querySelector('b')?.textContent).toBe('1');
		expect(getUsers.mock.calls.some(([endpoint]) => endpoint.startsWith('chat/rooms/'))).toBe(false);
		await view.rerender({ roomsEnabled: true });
		expect((await view.findByText('Drawing')).closest('a')?.getAttribute('href')).toBe('/chat/room/2');
		expect(view.container.querySelectorAll('a[href^="/chat/room/"]')).toHaveLength(3);
		expect(view.queryByText('测试群')).toBeNull();
		expect(view.queryByText('test')).toBeNull();
		await view.rerender({ roomsEnabled: false });
		expect(view.queryByText('Drawing')).toBeNull();
		route.value = { route: { path: '/explore' }, props: new Map([['initialTab', 'topics']]) };
		await nextTick();
		expect(view.queryByText('art')).toBeNull();
		expect(view.getByText(i18n.ts._community.myTopics)).toBeTruthy();
		route.value = { route: { path: '/' }, props: new Map() };
		await nextTick();
		expect(view.getByText('art')).toBeTruthy();
		expect(getUsers.mock.calls.filter(([endpoint]) => endpoint === 'hashtags/discover')).toHaveLength(1);
	});

	test('ranks accessible public rooms by size, including owned and joined rooms, with one request per source', async () => {
		getUsers.mockImplementation(async endpoint => {
			if (endpoint === 'chat/rooms/discover') return [
				room('Small'), { ...room('Member', 114), isJoined: true, maxMembers: 114 },
				{ ...room('Waiting', 16), joinRequestExists: true }, room('Apply', 13),
				{ ...room('Closed', 140), allowJoinRequest: false }, { ...room('Full', 200) },
				{ ...room('Paused', 160), isJoined: true, isPaused: true },
				{ ...room('Locked', 170), joinPolicy: 'invite_only' },
			];
			if (endpoint === 'chat/rooms/owned') return [
				{ ...room('Owner', 151), ownerId: 'viewer', isJoined: true },
				{ ...room('Private', 199), ownerId: 'viewer', discoverability: 'private' },
				{ ...room('Unlisted', 199), ownerId: 'viewer', discoverability: 'unlisted' },
				{ ...room('Archived', 199), ownerId: 'viewer', isPaused: true },
				{ ...room('Foreign', 199), ownerId: 'stranger' },
			];
			return [];
		});
		const view = render(HomeSidebar, { ...options, props: { roomsEnabled: true } });
		const displayed = () => Array.from(view.container.querySelectorAll('a[href^="/chat/room/"] strong'), item => item.textContent);
		await view.findByText('Owner');
		expect(displayed()).toEqual(['Owner', 'Member', 'Waiting']);
		expect(view.getAllByText(i18n.ts._communityLayout.joinedRoom, { exact: false })).toHaveLength(2);
		expect(view.getByText(i18n.ts._communityLayout.pendingRoom, { exact: false }).closest('a')?.getAttribute('href')).toBe('/chat/room/Waiting');
		globalEvents.emit('chatJoinRequestResolved', { roomId: 'Waiting', accepted: true });
		await nextTick();
		expect(view.getAllByText(i18n.ts._communityLayout.joinedRoom, { exact: false })).toHaveLength(3);
		globalEvents.emit('chatRoomUpdated', { roomId: 'Owner', patch: { discoverability: 'private' } });
		await nextTick();
		expect(displayed()).toEqual(['Member', 'Waiting', 'Apply']);
		expect(view.getByText(i18n.ts._communityLayout.requestRoom, { exact: false }).closest('a')?.getAttribute('href')).toBe('/chat/room/Apply');
		globalEvents.emit('chatHomeInvalidated', { reason: 'room-deleted', roomId: 'Waiting' });
		await nextTick();
		expect(displayed()).toEqual(['Member', 'Apply', 'Small']);
		globalEvents.emit('authorExcluded', 'someone');
		await nextTick();
		expect(displayed()).toEqual([]);
		expect(getUsers.mock.calls.filter(([endpoint]) => endpoint.startsWith('chat/rooms/')).map(([endpoint, params]) => [endpoint, params])).toEqual([
			['chat/rooms/discover', { limit: 30 }], ['chat/rooms/owned', { limit: 12 }],
		]);
	});

	test('join and leave change the count once per transition, preferring explicit room totals', async () => {
		getUsers.mockImplementation(async endpoint => endpoint === 'chat/rooms/discover'
			? [{ ...room('Drawing', 16), isJoined: false, maxMembers: 17, joinRequestExists: true }]
			: []);
		const view = render(HomeSidebar, { ...options, props: { roomsEnabled: true } });
		await view.findByText('Drawing');
		const count = (n: number) => view.getByText(i18n.tsx.nUsers({ n }), { exact: false });
		for (let i = 0; i < 2; i++) globalEvents.emit('chatJoinRequestResolved', { roomId: 'Drawing', accepted: true });
		await nextTick();
		expect(count(17)).toBeTruthy();
		for (let i = 0; i < 2; i++) globalEvents.emit('chatHomeInvalidated', { roomId: 'Drawing', reason: 'room-left' });
		await nextTick();
		expect(count(16)).toBeTruthy();
		globalEvents.emit('chatRoomUpdated', { roomId: 'Drawing', patch: { isJoined: true, memberCount: 14 } });
		await nextTick();
		expect(count(14)).toBeTruthy();
	});

	test('a failed owned-room request does not hide the public directory or expose link-only rooms', async () => {
		getUsers.mockImplementation(async endpoint => {
			if (endpoint === 'chat/rooms/owned') throw new Error('offline');
			if (endpoint === 'chat/rooms/discover') return [room('Public'), { ...room('Hidden'), discoverability: 'unlisted' }];
			return [];
		});
		const view = render(HomeSidebar, { ...options, props: { roomsEnabled: true } });
		await view.findByText('Public');
		expect(view.queryByText('Hidden')).toBeNull();
	});

	test('keeps the same suggestions and search box across reading and profile changes', async () => {
		const sidebarTopic = ref('art');
		const readingNote = ref(false);
		const sidebarProfile = ref<string>();
		getUsers.mockImplementation(async endpoint => endpoint === 'users/discovery' ? [{ user: { id: 'alice', username: 'alice', host: null }, tag: null, note: null }] : []);
		const view = render(HomeSidebar, { global: { ...options.global, provide: { sidebarTopic, readingNote, sidebarProfile } } });
		const field = view.getByRole('searchbox');
		const person = await view.findByRole('button', { name: 'alice' });
		const requests = getUsers.mock.calls.length;
		sidebarTopic.value = 'movie';
		readingNote.value = true;
		await nextTick();
		readingNote.value = false;
		sidebarProfile.value = 'viewer';
		await nextTick();
		expect(view.getByRole('searchbox')).toBe(field);
		expect(view.getByRole('button', { name: 'alice' })).toBe(person);
		expect(getUsers).toHaveBeenCalledTimes(requests);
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
