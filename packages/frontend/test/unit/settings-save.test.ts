/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { defineComponent, h, nextTick, ref, Suspense } from 'vue';
import Notifications from '@/pages/settings/notifications.vue';
import { i18n } from '@/i18n.js';
import Privacy from '@/pages/settings/privacy.vue';
import Security from '@/pages/settings/security.vue';

const { save, confirm, session } = vi.hoisted(() => ({
	save: vi.fn(),
	confirm: vi.fn(),
	session: vi.fn(() => true),
}));

vi.mock('@/i.js', () => ({ $i: null, iAmModerator: false, iAmAdmin: false, ensureSignin: () => ({
	isLocked: true, hideOnlineStatus: false,
	followingVisibility: 'public', followersVisibility: 'private',
	policies: { chatAvailability: 'unavailable' },
	notificationRecieveConfig: { chatRoomInvitationReceived: { type: 'never' }, workReply: { type: 'list', userListId: 'old' } },
}) }));
vi.mock('@/os.js', () => ({ apiWithDialog: save, confirm }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'none' } }));
const historyItems = ref<string[]>([]);
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {
	items = historyItems;
	order = ref('newest');
	searchQuery = ref('');
} }));
vi.mock('@/pages/settings/2fa.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn().mockResolvedValue([]) }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: { devMode: { value: false } }, model: () => false } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/pages/settings/session.js', () => ({ settingsSession: () => session }));
vi.mock('@/pages/user/relationship-cache.js', () => ({ invalidateRelationships: vi.fn() }));
vi.mock('@/pages/settings/account-panel.vue', () => ({ default: { template: '<main><slot/></main>' } }));

const global = {
	stubs: {
		SearchMarker: { inheritAttrs: false, template: '<div><slot :isParentOfTarget="false"/></div>' },
		SearchLabel: { template: '<span><slot/></span>' },
		MkPreferenceContainer: true, MkButton: true, MkA: true, MkPagination: true, MkTime: true,
		SearchText: true, MkInfo: true, FormSlot: true, FormSection: true, MkSwitch: true,
	},
} as const;

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

test('privacy settings show save only while modified, keep a failed draft and submit changed fields only', async () => {
	const view = render(Privacy, { global });
	const toggle = view.getByRole('switch', { name: i18n.ts.hideOnlineStatus });
	const action = () => view.queryByRole('button', { name: i18n.ts._communityAccount.save });
	expect(action()).toBeNull();
	await fireEvent.click(toggle);
	expect(action()).toBeTruthy();
	await fireEvent.click(toggle);
	expect(action()).toBeNull();
	expect(save).not.toHaveBeenCalled();
	await fireEvent.click(toggle);
	save.mockRejectedValueOnce(new Error('offline'));
	await fireEvent.click(action()!);
	expect(save).toHaveBeenCalledExactlyOnceWith('i/update', { hideOnlineStatus: true });
	expect(action()).toBeTruthy();
	await fireEvent.click(action()!);
	await waitFor(() => expect(action()).toBeNull());
	expect(save).toHaveBeenCalledTimes(2);
});

test('canceling account unlock and a stale session both prevent saving', async () => {
	const view = render(Privacy, { global });
	const name = i18n.ts._communityAccount.save;
	await fireEvent.click(view.getByRole('switch', { name: i18n.ts._communityAccount.approve }));
	confirm.mockResolvedValueOnce({ canceled: true });
	await fireEvent.click(view.getByRole('button', { name }));
	expect(save).not.toHaveBeenCalled();
	confirm.mockResolvedValueOnce({ canceled: false });
	session.mockReturnValueOnce(false);
	await fireEvent.click(view.getByRole('button', { name }));
	expect(confirm).toHaveBeenCalledTimes(2);
	expect(session).toHaveBeenCalledOnce();
	expect(save).not.toHaveBeenCalled();
	expect(view.getByRole('button', { name })).toBeTruthy();
});

test('notification changes preserve unavailable lists and hidden chat settings', async () => {
	const view = render(defineComponent({
		setup: () => () => h('main', [h(Suspense, null, { default: () => h(Notifications) })]),
	}), { global });
	const reply = await view.findByRole('combobox', { name: i18n.ts._communityPreferences.reply });
	const name = i18n.ts._communityAccount.save;
	expect(view.queryByRole('button', { name })).toBeNull();
	await fireEvent.change(reply, { target: { selectedIndex: 1 } });
	const next = {
		reply: { type: 'following' },
		chatRoomInvitationReceived: { type: 'never' },
		workReply: { type: 'list', userListId: 'old' },
	};
	save.mockResolvedValueOnce({ notificationRecieveConfig: next });
	await fireEvent.click(view.getByRole('button', { name }));
	expect(save).toHaveBeenCalledExactlyOnceWith('i/update', { notificationRecieveConfig: next });
	await waitFor(() => expect(view.queryByRole('button', { name })).toBeNull());
});

test('sign-in history hides empty actions but still allows closing a filter with no matches', async () => {
	const view = render(Security, { global });
	const filter = () => view.queryByRole('button', { name: i18n.ts.filter });
	const showIp = () => view.queryByRole('button', { name: i18n.ts._communityProtection.showIp });
	expect(filter()).toBeNull();
	expect(showIp()).toBeNull();
	historyItems.value = ['entry'];
	await nextTick();
	expect(showIp()).toBeTruthy();
	await fireEvent.click(filter()!);
	historyItems.value = [];
	await nextTick();
	expect(showIp()).toBeNull();
	expect(filter()?.getAttribute('aria-expanded')).toBe('true');
	await fireEvent.click(filter()!);
	expect(filter()).toBeNull();
});
