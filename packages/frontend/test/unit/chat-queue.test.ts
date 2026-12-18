/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import Groups from '@/pages/chat/home.groups.vue';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({
	user: { policies: { chatAvailability: 'available' } },
	api: vi.fn(), submit: vi.fn(),
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/i.js', () => ({ $i: mocks.user, ensureSignin: () => mocks.user }));
vi.mock('@/os.js', () => ({ apiWithDialog: mocks.submit }));
vi.mock('@/router.js', () => ({ useRouter: () => ({}) }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { template: '<section><slot name="label"/><slot/><slot name="footer"/></section>' } }));
vi.mock('@/components/MkUserCardMini.vue', () => ({ default: { props: ['user'], template: '<span>{{ user.username }}</span>' } }));
vi.mock('@/components/MkInput.vue', () => ({ default: {} }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/pages/chat/XRoom.vue', () => ({ default: {} }));

function queue(count = 0) {
	return render(Groups, {
		props: { focusTarget: 'approvals', tasks: count ? [{ target: 'approvals', label: '待审批', count }] : [], summaryFailed: false },
		global: { stubs: { MkA: { template: '<div><slot/></div>' }, MkLoading: true, MkResult: { props: ['text'], template: '<p>{{ text }}</p>' } } },
	});
}

const room = { id: 'r', name: '画社', canManageJoinRequests: true, pendingRequestCount: 31 };
const request = (id: number) => ({ id: String(id), createdAt: '2026-01-01T12:00:00Z', user: { username: 'artist' + id }, userId: 'user' + id });
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	mocks.user.policies.chatAvailability = 'available';
});

test('does not open the approval API for a room without approval permission', async () => {
	mocks.api.mockResolvedValueOnce([{ ...room, canManageJoinRequests: false }]).mockResolvedValueOnce([]);
	const view = queue();
	await view.findByText(i18n.ts._messageCenter.noTasks);
	expect(mocks.api.mock.calls.map(call => call[0])).toEqual(['chat/rooms/owned', 'chat/rooms/joining']);
});

test('opens the first authorized queue, paginates by request ID and suppresses writes for read-only accounts', async () => {
	mocks.user.policies.chatAvailability = 'readonly';
	mocks.api.mockResolvedValueOnce([room]).mockResolvedValueOnce([])
		.mockResolvedValueOnce(Array.from({ length: 30 }, (_, i) => request(31 - i))).mockResolvedValueOnce([request(1)]);
	const view = queue();
	await view.findByText('artist31');
	await fireEvent.click(view.getByText(i18n.ts.loadMore));
	await view.findByText('artist1');
	expect(mocks.api).toHaveBeenLastCalledWith('chat/rooms/requests/list', { roomId: 'r', limit: 30, untilId: '2' });
	expect(view.queryByText(i18n.ts._messageCenter.accept)).toBeNull();
	expect(view.queryByText(i18n.ts._messageCenter.decline)).toBeNull();
	expect(view.queryByText(i18n.ts.loadMore)).toBeNull();
});

test('retries a failed queue and locks both decisions during a pending approval', async () => {
	mocks.api.mockResolvedValueOnce([room]).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([request(1)]);
	mocks.submit.mockReturnValue(new Promise(() => {}));
	const view = queue();
	await fireEvent.click(await view.findByText(i18n.ts.retry));
	const accept = await view.findByText(i18n.ts._messageCenter.accept);
	accept.click();
	view.getByText(i18n.ts._messageCenter.decline).click();
	expect(mocks.submit).toHaveBeenCalledTimes(1);
	expect(mocks.submit.mock.calls[0].slice(0, 2)).toEqual(['chat/rooms/requests/accept', { roomId: 'r', userId: 'user1', requestId: '1' }]);
});

test('clears the open queue when another moderator resolves the last request', async () => {
	mocks.api.mockResolvedValueOnce([{ ...room, pendingRequestCount: 1 }]).mockResolvedValueOnce([])
		.mockResolvedValueOnce([request(1)]).mockResolvedValueOnce([{ ...room, pendingRequestCount: 0 }]).mockResolvedValueOnce([]);
	const view = queue(1);
	await view.findByText('artist1');
	await view.rerender({ tasks: [] });
	await view.findByText(i18n.ts._messageCenter.noTasks);
	expect(view.queryByText('artist1')).toBeNull();
});
