/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import type { entities } from 'misskey-js';
import Announcements from '@/pages/admin/announcements.vue';
import UserDialog from '@/components/MkUserAnnouncementEditDialog.vue';
import { i18n } from '@/i18n.js';

const { api, write, popup, selectUser, confirm } = vi.hoisted(() => ({
	api: vi.fn(), write: vi.fn(), popup: vi.fn(), selectUser: vi.fn(), confirm: vi.fn(),
}));
vi.mock('@/i.js', () => ({ iAmModerator: true, iAmAdmin: false }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/instance.js', () => ({ instance: { interestCategories: [] } }));
vi.mock('@/os.js', () => ({ selectUser, popupAsyncWithDialog: popup, alert: vi.fn(), apiWithDialog: write, confirm }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: { enableInfiniteScroll: { value: false } } } }));
vi.mock('@/components/MkPaginationControl.vue', () => ({ default: {} }));
vi.mock('@/components/MkPullToRefresh.vue', () => ({ default: {} }));
vi.mock('@/components/MkModalWindow.vue', () => ({ default: { template: '<main><slot/><slot name="footer"/></main>', methods: { close: vi.fn() } } }));
vi.mock('@/components/MkUserCardMini.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkInput.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">`,
} }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"/>`,
} }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkRadios.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { template: '<section><slot name="label"/><slot/></section>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/pages/admin/event-target.vue', () => ({ default: {} }));

const user = { id: 'member', host: null, username: 'member' } as entities.UserLite;
const active = { id: 'a1', title: 'Only for member', text: 'message', icon: 'info', userId: user.id, isActive: true, reads: 0 } as entities.AdminAnnouncementsListResponse[number];
const archived = { ...active, isActive: false, autoArchiveAt: '2020-01-01T00:00:00Z' };
const read = { ...archived, reads: 1 };

function openPanel() {
	return render(Announcements, { global: {
		directives: { appear: {} },
		stubs: {
			PageWithHeader: { props: ['actions'], template: '<main><button :disabled="actions[0].disabled" @click="actions[0].handler()">new</button><slot/></main>' },
			MkLoading: true, MkTime: true, MkA: true, MkResult: true, MkError: true,
		},
	} });
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

test('global drafts stay separate from user-specific announcements, including after a modal save and archive change', async () => {
	api.mockResolvedValueOnce([]).mockResolvedValueOnce([active, { ...active, id: 'other', title: 'Different recipient', userId: 'other' }])
		.mockResolvedValueOnce([active]).mockResolvedValueOnce([read]);
	popup.mockResolvedValue({ dispose: vi.fn() });
	selectUser.mockResolvedValueOnce(user);
	const page = openPanel();
	const add = page.getByText('new');
	await waitFor(() => expect(add.hasAttribute('disabled')).toBe(false));
	await fireEvent.click(add);
	await fireEvent.update(page.getAllByRole('textbox')[0], 'Global draft');
	await fireEvent.click(page.getByText(i18n.ts._visibility.specified));
	expect(await page.findByText(active.title)).toBeTruthy();
	expect(page.queryByText('Different recipient')).toBeNull();
	expect(page.queryByText(i18n.ts._communitySeason.create)).toBeNull();
	expect(selectUser).toHaveBeenCalledWith({ localOnly: true });
	expect(api.mock.calls[1][1]).toMatchObject({ userId: user.id, status: 'active' });
	await fireEvent.click(add);
	expect(popup.mock.calls[0][1]).toMatchObject({ user, announcement: undefined });
	popup.mock.calls[0][2].done();
	await fireEvent.click(await page.findByText(active.title));
	expect(popup.mock.calls[1][1]).toMatchObject({ user, announcement: active });
	await fireEvent.click(page.getByText(i18n.ts.archived));
	expect(await page.findByText(i18n.ts.messageRead, { exact: false })).toBeTruthy();
	expect(api.mock.lastCall?.[1]).toMatchObject({ userId: user.id, status: 'archived' });
	expect(add.hasAttribute('disabled')).toBe(true);
	await fireEvent.click(page.getByText(i18n.ts.global));
	expect(page.getByDisplayValue('Global draft')).toBeTruthy();
	expect(page.queryByText(active.title)).toBeNull();
});

test.each([{ host: 'remote.test' }, { isStaff: true }, { username: 'system.account' }])('does not load a protected or remote recipient %j', async target => {
	api.mockResolvedValueOnce([]);
	selectUser.mockResolvedValueOnce({ ...user, ...target });
	const page = openPanel();
	await fireEvent.click(page.getByText(i18n.ts._visibility.specified));
	expect(api).toHaveBeenCalledTimes(1);
	expect(page.queryByText(i18n.ts.global)).toBeNull();
});

test('creation has an explicit recipient, blocks empty input, and retains drafts on failure', async () => {
	const page = render(UserDialog, { props: { user } });
	const create = page.getByText(i18n.ts.create);
	expect(create.hasAttribute('disabled')).toBe(true);
	await fireEvent.update(page.getAllByRole('textbox')[0], active.title);
	await fireEvent.update(page.getAllByRole('textbox')[1], active.text);
	write.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({});
	await fireEvent.click(create);
	expect(page.emitted().done).toBeUndefined();
	await fireEvent.click(create);
	expect(write.mock.lastCall?.[0]).toBe('admin/announcements/create');
	expect(write.mock.lastCall?.[1]).toMatchObject({ userId: user.id, text: active.text, title: active.title });
	expect(page.emitted().done).toHaveLength(1);
});

test('edits keep read announcements archived without overwriting the image or recipient', async () => {
	const page = render(UserDialog, { props: { user, announcement: read } });
	expect(page.queryByText(i18n.ts.unarchive)).toBeNull();
	await fireEvent.click(page.getByText(i18n.ts.update));
	expect(write.mock.lastCall?.[1]).toMatchObject({ id: read.id, isActive: false });
	expect(write.mock.lastCall?.[1]).not.toHaveProperty('imageUrl');
	expect(write.mock.lastCall?.[1]).not.toHaveProperty('userId');
});

test.each([active, archived])('archive toggle confirms and clears an expired deadline only on restore ($isActive)', async announcement => {
	const page = render(UserDialog, { props: { user, announcement } });
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	const button = page.getByText(announcement.isActive ? i18n.ts.archive : i18n.ts.unarchive);
	await fireEvent.click(button);
	expect(write).not.toHaveBeenCalled();
	await fireEvent.click(button);
	expect(write).toHaveBeenCalledWith('admin/announcements/update', {
		id: announcement.id, isActive: !announcement.isActive, autoArchiveAt: announcement.isActive ? undefined : null,
	});
});

test('a recipient mismatch cannot update or delete an announcement', async () => {
	const page = render(UserDialog, { props: { user, announcement: { ...active, userId: 'other' } } });
	confirm.mockResolvedValue({ canceled: false });
	await fireEvent.click(page.getByText(i18n.ts.update));
	await fireEvent.click(page.getByText(i18n.ts.delete));
	expect(write).not.toHaveBeenCalled();
});

test('deleting a targeted announcement requires confirmation and only sends the selected id', async () => {
	const page = render(UserDialog, { props: { user, announcement: archived } });
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(page.getByText(i18n.ts.delete));
	expect(write).not.toHaveBeenCalled();
	await fireEvent.click(page.getByText(i18n.ts.delete));
	expect(write).toHaveBeenCalledWith('admin/announcements/delete', { id: archived.id });
	expect(page.emitted().done).toHaveLength(1);
});
