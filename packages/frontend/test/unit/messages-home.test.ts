/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import ChatHome from '@/pages/chat/home.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';
import { emitChatHomeInvalidated } from '@/pages/chat/state.js';
import { updateCurrentAccount } from '@/accounts.js';
import { useRouter } from '@/router.js';

vi.mock('@/i.js', async () => {
	const { reactive } = await import('vue');
	return { $i: reactive({ policies: { chatAvailability: 'available' } }) };
});
vi.mock('@/router.js', () => {
	const router = { currentRoute: { value: { path: '/my/messages' } }, replace: vi.fn(), push: vi.fn() };
	return { useRouter: () => router };
});
vi.mock('@/os.js', () => ({ confirm: vi.fn(), apiWithDialog: vi.fn() }));
vi.mock('@/pages/chat/state.js', () => ({ emitChatHomeInvalidated: vi.fn() }));
vi.mock('@/events.js', () => ({ useGlobalEvent: vi.fn(), globalEvents: { emit: vi.fn() } }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/components/MkStreamingNotificationsTimeline.vue', () => ({
	default: { props: ['excludeTypes'], template: '<div data-testid="activity" :data-excluded="excludeTypes?.join()"/>' },
}));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn().mockResolvedValue({ invitations: 0, myRequests: 0, pendingRequests: 0 }) }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class { constructor(public endpoint: string, public options: unknown) {} } }));
vi.mock('@/pages/chat/home.home.vue', () => ({ default: { template: '<div data-testid="conversations"><slot name="tools"/><slot/></div>' } }));
vi.mock('@/pages/chat/home.groups.vue', () => ({ default: { template: '<div data-testid="groups"/>' } }));
vi.mock('@/components/MkNotesTimeline.vue', () => ({ default: { props: ['paginator'], template: '<div data-testid="private-notes" :data-visibility="paginator.options.params.visibility"/>' } }));

const PageHeader = {
	props: ['tab', 'tabs', 'actions'],
	template: '<section class="_pageScrollable"><slot name="header"/><slot/></section>',
};
const options = { global: { stubs: { XSeriesUpdates: true, XWorkAlerts: true, PageWithHeader: PageHeader, MkInfo: true, MkA: true } } };
afterEach(() => { cleanup(); vi.clearAllMocks(); $i!.hasUnreadNotification = false; $i!.policies.chatAvailability = 'available'; });

describe('message destination', () => {
	test('only a complete unread snapshot splits badges and a reply mentioning the viewer counts once', async () => {
		vi.useFakeTimers();
		$i!.policies.chatAvailability = 'unavailable';
		$i!.hasUnreadNotification = true;
		$i!.unreadNotificationsCount = 3;
		const rows = [
			{ id: '1', isRead: false, type: 'mention', note: { id: 'post' } },
			{ id: '2', isRead: false, type: 'reply', note: { id: 'post' } },
			{ id: '3', isRead: false, type: 'login' },
		];
		try {
			vi.mocked(misskeyApi).mockResolvedValueOnce(rows as never).mockResolvedValueOnce(rows as never);
			const view = render(ChatHome, options);
			await vi.advanceTimersByTimeAsync(500);
			expect(misskeyApi).toHaveBeenCalledWith('i/notifications', { limit: 100, markAsRead: false }, undefined, expect.anything());
			for (const title of [i18n.ts._community.interactions, i18n.ts.notifications]) {
				expect(view.getByText(title).closest('button')?.textContent).toContain('1');
			}
			$i!.unreadNotificationsCount = 4;
			await vi.advanceTimersByTimeAsync(500);
			expect(misskeyApi).toHaveBeenCalledTimes(2);
			expect(view.queryAllByText('1')).toHaveLength(0);
			expect(view.getByRole('button', { name: i18n.ts._communityContent.readAll })).toBeTruthy();
			expect(os.apiWithDialog).not.toHaveBeenCalled();
		} finally {
			$i!.unreadNotificationsCount = 0;
			vi.useRealTimers();
		}
	});

	test('a late chat summary cannot restore the unread badge after a confirmed receipt', async () => {
		const pending = Promise.withResolvers<never>();
		vi.mocked(misskeyApi).mockReturnValueOnce(pending.promise);
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: false });
		$i!.hasUnreadChatMessages = true;
		try {
			const view = render(ChatHome, options);
			await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.readChats }));
			await vi.waitFor(() => expect(emitChatHomeInvalidated).toHaveBeenCalledTimes(1));
			pending.resolve({ unreadConversations: 5 } as never);
			await new Promise(resolve => setTimeout(resolve, 0));
			expect(view.queryByText('5')).toBeNull();
			expect(updateCurrentAccount).toHaveBeenCalledExactlyOnceWith({ hasUnreadChatMessages: false });
		} finally {
			$i!.hasUnreadChatMessages = false;
		}
	});

	test('a failed chat receipt preserves its badge and retry action without clearing notifications', async () => {
		vi.mocked(misskeyApi).mockResolvedValueOnce({ unreadConversations: 3 } as never);
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: false });
		vi.mocked(os.apiWithDialog).mockRejectedValueOnce(new Error('offline'));
		const view = render(ChatHome, options);
		const read = await view.findByRole('button', { name: i18n.ts._community.readChats });
		await fireEvent.click(read);
		await new Promise(resolve => setTimeout(resolve, 0));
		expect(os.apiWithDialog).toHaveBeenCalledExactlyOnceWith('chat/read-all', {});
		expect(view.getByText('3').closest('button')).toBe(view.getByText(i18n.ts._communityContent.chat).closest('button'));
		expect(emitChatHomeInvalidated).not.toHaveBeenCalled();
		expect(updateCurrentAccount).not.toHaveBeenCalledWith({ hasUnreadChatMessages: false });
		expect(view.getByRole('button', { name: i18n.ts._community.readChats })).toBe(read);
	});

	test('keeps one header and panel while clearing the previous scroll offset on primary tab changes', async () => {
		vi.mocked(misskeyApi).mockResolvedValueOnce({ unreadConversations: 123 } as never);
		const view = render(ChatHome, { ...options, props: { filter: 'unread', q: 'example' } });
		const chat = view.getByText(i18n.ts._communityContent.chat);
		const panel = view.container.firstElementChild!;
		const layout = panel.className;
		const page = panel.querySelector('._pageScrollable')!;
		expect(await view.findByText('99+')).toBeTruthy();
		expect(view.queryByText(i18n.ts._messageCenter.pickChat)).toBeNull();
		for (const title of [i18n.ts._community.interactions, i18n.ts.notifications, i18n.ts._communityContent.chat]) {
			page.scrollTop = 320;
			await fireEvent.click(view.getByText(title));
			expect(page.scrollTop).toBe(0);
			expect(panel.className).toBe(layout);
			expect(view.getByText(i18n.ts._communityContent.chat)).toBe(chat);
			expect(view.getByText(title).closest('button')?.getAttribute('aria-pressed')).toBe('true');
		}
		expect(useRouter().replace).toHaveBeenCalledWith('/my/messages', { query: { tab: 'notifications', filter: 'unread', q: 'example' } });
		expect(os.apiWithDialog).not.toHaveBeenCalled();
	});

	test('leaves the conversation list mounted when opening activity or groups from a chat detail sidebar', async () => {
		const view = render(ChatHome, { ...options, props: { side: true, filter: 'direct' } });
		const list = view.getByTestId('conversations');
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.interactions }));
		expect(useRouter().push).toHaveBeenCalledWith('/my/messages', { query: { tab: 'interactions', filter: 'direct' } });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._messageCenter.groupHub }));
		expect(useRouter().push).toHaveBeenCalledWith('/my/messages', { query: { tab: 'groups', filter: 'direct' } });
		expect(view.getByTestId('conversations')).toBe(list);
		expect(useRouter().replace).not.toHaveBeenCalled();
	});

	test('separates notifications and interactions and retains group and direct post shortcuts', async () => {
		const view = render(ChatHome, options);
		expect(view.getByTestId('conversations')).toBeTruthy();
		expect(view.queryByRole('button', { name: i18n.ts._communityContent.direct })).toBeNull();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._messageCenter.groupHub }));
		expect(view.getByTestId('groups')).toBeTruthy();
		expect(useRouter().replace).toHaveBeenCalledWith('/my/messages', { query: { tab: 'groups' } });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts.notifications }));
		expect(view.getByTestId('activity').getAttribute('data-excluded')).toContain('reaction');
		expect(view.getByTestId('activity').getAttribute('data-excluded')).not.toContain('app');
		expect(view.queryByRole('button', { name: i18n.ts._communityContent.direct })).toBeNull();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.interactions }));
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.mentions }));
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityContent.direct }));
		expect(view.getByTestId('private-notes').getAttribute('data-visibility')).toBe('specified');
		expect(view.queryByTestId('activity')).toBeNull();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.interactions }));
		expect(useRouter().replace).toHaveBeenCalledWith('/my/messages', { query: { tab: 'interactions' } });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.likes }));
		expect(view.getByTestId('activity').getAttribute('data-excluded')).not.toContain('reaction');
		expect(view.getByTestId('activity').getAttribute('data-excluded')).toContain('mention');
		expect(view.queryByTestId('private-notes')).toBeNull();
	});
	test('chat-disabled accounts retain private notes without requesting unavailable chat APIs', async () => {
		$i!.policies.chatAvailability = 'unavailable';
		const view = render(ChatHome, options);
		expect(view.getByTestId('activity')).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts.notifications }));
		expect(view.getByTestId('activity').getAttribute('data-excluded')).toContain('reaction');
		expect(view.getByTestId('activity').getAttribute('data-excluded')).not.toContain('app');
		expect(view.queryByRole('button', { name: i18n.ts._communityContent.direct })).toBeNull();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.interactions }));
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.mentions }));
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityContent.direct }));
		expect(view.getByTestId('private-notes')).toBeTruthy();
		expect(view.queryByTestId('conversations')).toBeNull();
		expect(view.queryByTestId('groups')).toBeNull();
		expect(misskeyApi).not.toHaveBeenCalled();
	});

	test('links directly to a real pending queue and returns without losing the conversation filter', async () => {
		vi.mocked(misskeyApi).mockResolvedValueOnce({ pendingRequests: 2, invitations: 0, myRequests: 0 } as never);
		const view = render(ChatHome, { ...options, props: { filter: 'unread' } });
		await fireEvent.click(await view.findByText(i18n.ts._community.approvals));
		expect(useRouter().replace).toHaveBeenLastCalledWith('/my/messages', { query: { tab: 'groups', focus: 'approvals', filter: 'unread' } });
		await fireEvent.click(view.getByText(i18n.ts._messageCenter.backToChats));
		expect(view.getByTestId('conversations')).toBeTruthy();
	});

	test('keeps the comments category in the activity URL, not in a chat task', async () => {
		const view = render(ChatHome, { ...options, props: { tab: 'interactions', category: 'comments' } });
		expect(view.getByTestId('activity').getAttribute('data-excluded')).not.toContain('reply');
		await fireEvent.click(view.getByText(i18n.ts._community.likes));
		expect(useRouter().replace).toHaveBeenLastCalledWith('/my/messages', { query: { tab: 'interactions', category: 'likes' } });
	});

	test('read-only chat permits a confirmed chat read without starting a conversation or clearing activity', async () => {
		$i!.policies.chatAvailability = 'readonly';
		vi.mocked(misskeyApi).mockResolvedValueOnce({ unreadConversations: 1 } as never);
		vi.mocked(os.confirm).mockResolvedValue({ canceled: false });
		const view = render(ChatHome, options);
		expect(view.queryByRole('button', { name: i18n.ts._community.startChat })).toBeNull();
		expect(view.queryByText(i18n.ts._community.approvals)).toBeNull();
		const read = await view.findByRole('button', { name: i18n.ts._community.readChats });
		read.click();
		read.click();
		await vi.waitFor(() => expect(emitChatHomeInvalidated).toHaveBeenCalledTimes(1));
		expect(os.confirm).toHaveBeenCalledWith(expect.objectContaining({ text: i18n.ts._messageCenter.chatReadScope }));
		expect(os.apiWithDialog).toHaveBeenCalledExactlyOnceWith('chat/read-all', {});
	});

	test('work reminders use a separate receipt and do not clear chat messages', async () => {
		$i!.policies.chatAvailability = 'unavailable';
		const receipt = 'release:2026-12-16';
		vi.mocked(misskeyApi).mockResolvedValueOnce({ items: [{ title: '星空', id: 'work', unread: receipt, receipt, enabled: true }] } as never)
			.mockResolvedValueOnce(undefined as never).mockResolvedValueOnce({ items: [] } as never);
		vi.mocked(os.confirm).mockResolvedValue({ canceled: false });
		const view = render(ChatHome, {
			global: { stubs: { ...options.global.stubs, XWorkAlerts: false } },
			props: { tab: 'notifications' },
		});
		await fireEvent.click(await view.findByRole('button', { name: i18n.ts._communityContent.readAll }));
		await vi.waitFor(() => expect(misskeyApi).toHaveBeenCalledWith('i/registry/set', {
			scope: ['client', 'community', 'work_calendar'], key: '*', value: { work: receipt },
		}, undefined, expect.anything()));
		expect(emitChatHomeInvalidated).not.toHaveBeenCalled();
	});

	test('series-only unread state can be cleared without touching chats', async () => {
		$i!.policies.chatAvailability = 'unavailable';
		vi.mocked(misskeyApi).mockResolvedValueOnce([{ postId: 'p1', userId: 'u1', username: 'artist', series: '夜行' }] as never);
		vi.mocked(os.confirm).mockResolvedValue({ canceled: false });
		const view = render(ChatHome, {
			global: { stubs: { ...options.global.stubs, XSeriesUpdates: false } },
			props: { tab: 'notifications' },
		});
		await fireEvent.click(await view.findByRole('button', { name: i18n.ts._communityContent.readAll }));
		await vi.waitFor(() => expect(view.queryByText(i18n.ts._watchlist.read)).toBeNull());
		expect(misskeyApi).toHaveBeenCalledWith('i/registry/set', {
			scope: ['client', 'community', 'gallery_seen'], key: '*', value: { postId: 'p1' },
		}, undefined, expect.anything());
		expect(emitChatHomeInvalidated).not.toHaveBeenCalled();
	});

	test('cancel leaves all scopes unchanged and a confirmed activity read excludes chat', async () => {
		$i!.hasUnreadNotification = true;
		vi.mocked(os.confirm).mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
		const view = render(ChatHome, { ...options, props: { tab: 'notifications' } });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityContent.readAll }));
		expect(os.apiWithDialog).not.toHaveBeenCalled();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityContent.readAll }));
		expect(os.confirm).toHaveBeenCalledWith(expect.objectContaining({ text: i18n.ts._messageCenter.activityReadScope }));
		expect(os.apiWithDialog).toHaveBeenCalledExactlyOnceWith('notifications/mark-all-as-read', {});
		expect(updateCurrentAccount).toHaveBeenCalledWith({ hasUnreadNotification: false, unreadNotificationsCount: 0 });
		expect(emitChatHomeInvalidated).not.toHaveBeenCalled();
	});
});

test('security and achievements are distinct from interaction activity', async () => {
	const view = render(ChatHome, { ...options, props: { tab: 'notifications' } });
	const excludes = () => view.getByTestId('activity').getAttribute('data-excluded')?.split(',');
	await fireEvent.click(view.getByText(i18n.ts.security));
	expect(excludes()).not.toContain('login');
	expect(excludes()).not.toContain('createToken');
	expect(excludes()).toContain('achievementEarned');
	await fireEvent.click(view.getByText(i18n.ts.achievements));
	expect(excludes()).not.toContain('achievementEarned');
	expect(excludes()).toContain('login');
	expect(excludes()).toContain('reaction');
});
