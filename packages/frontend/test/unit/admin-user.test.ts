/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { nextTick } from 'vue';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { i18n } from '@/i18n.js';
import AdminUser from '@/pages/admin-user.vue';

const { api, state, alert, confirm, write, inputText } = vi.hoisted(() => ({
	api: vi.fn(), state: { admin: false }, alert: vi.fn(), confirm: vi.fn(), write: vi.fn(), inputText: vi.fn(),
}));

vi.mock('@/i.js', () => ({ ensureSignin: () => ({ id: 'me' }), get iAmAdmin() { return state.admin; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ alert, toast: vi.fn(), confirm, apiWithDialog: write, inputText }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkVerification.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/components/MkDiscipline.vue', () => ({ default: { template: '<section data-testid="discipline"/>' } }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { template: '<section><slot name="label"/><slot/></section>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"/>`,
} }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<button @click="$emit('update:modelValue', !modelValue)"><slot/></button>`,
} }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/form/link.vue', () => ({ default: { template: '<div><slot/></div>' } }));

const t = i18n.ts._communityPanel;

function mockUser(user = {}, info: object | null = {}) {
	api.mockResolvedValueOnce([{ id: 'member', username: 'member', host: null, notesCount: 2, ...user }]);
	if (info === null) api.mockRejectedValueOnce({ code: 'PROTECTED_ACCOUNT' });
	else api.mockResolvedValueOnce({ moderationNote: '', roles: [], roleAssigns: [], email: 'test@example.org', ...info });
}

async function openPage(user = {}, info: object | null = {}) {
	mockUser(user, info);
	const page = render({
		components: { AdminUser },
		props: ['active'],
		data: () => ({ id: 'id' in user ? user.id : 'member' }),
		template: '<div><KeepAlive><Suspense><AdminUser v-if="active" :userId="id" initialTab="raw"/></Suspense></KeepAlive></div>',
	}, { props: { active: true }, global: { stubs: {
		PageWithHeader: { template: '<main><slot/></main>' },
		MkAvatar: true, MkUserName: true, MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' }, MkTime: true, MkLoading: true,
	} } });
	await page.findByRole('main');
	return page;
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	state.admin = false;
});

test('legacy links open the single overview and only fetch IP records on administrator request', async () => {
	state.admin = true;
	const page = await openPage();
	expect(page.getByTestId('discipline')).toBeTruthy();
	expect(page.queryByText(i18n.ts.charts)).toBeNull();
	expect(api.mock.calls.map(c => c[0])).toEqual(['users/show', 'admin/show-user']);
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ ip: '192.0.2.1', createdAt: '2026-03-01' }]);
	await fireEvent.click(page.getByText(i18n.ts._communityProtection.showIp));
	await fireEvent.click(await page.findByText(i18n.ts.retry));
	expect(await page.findByText('192.0.2.1')).toBeTruthy();
	await fireEvent.click(page.getByText(i18n.ts._communityProtection.hideIp));
	expect(page.queryByText('192.0.2.1')).toBeNull();
});

test('moderator cannot see credentials or assign protected roles, even for official accounts', async () => {
	const page = await openPage({ verification: { kind: 'official' } });
	expect(page.getByText(t.noManagement)).toBeTruthy();
	expect(page.getByText(i18n.ts._accountVerification.official)).toBeTruthy();
	expect(page.getByTestId('discipline')).toBeTruthy();
	expect(page.queryByText('test@example.org')).toBeNull();
	expect(page.queryByText(i18n.ts._communityProtection.showIp)).toBeNull();
	expect(page.queryByText(i18n.ts.deleteAccount)).toBeNull();
	expect(page.queryByRole('link')).toBeNull();
	expect(page.queryByText(i18n.ts.assign)).toBeNull();
	expect(page.queryByText(i18n.ts.roles)).toBeNull();
});

const labels = i18n.ts._accountVerification;
test.each([
	[{}, {}, labels.grant],
	[{ verification: { kind: 'official', description: 'Publisher' } }, {}, labels.edit],
	[{ verification: { kind: 'organization' } }, { isSuspended: true }, labels.revoke],
] as const)('admin shortcuts point to the exact user (%j)', async (user, info, label) => {
	state.admin = true;
	const page = await openPage(user, info);
	expect(page.getByRole('link', { name: label }).getAttribute('href')).toBe('/admin/verification?userId=member');
	expect(page.queryByText(i18n.ts.roles)).toBeNull();
	expect(page.queryByText(i18n.ts.assign)).toBeNull();
	expect(api).toHaveBeenCalledWith('users/show', { userIds: ['member'] });
});

test('team appointment and account verification are distinct even on a verified moderator', async () => {
	state.admin = true;
	const page = await openPage({ verification: { kind: 'personal', description: 'Artist' }, canPublishSubtitles: true }, { isModerator: true });
	expect(page.getByRole('link', { name: t.staff }).getAttribute('href')).toBe('/admin/team');
	expect(page.getByRole('link', { name: labels.edit })).toBeTruthy();
	expect(page.getByText('Artist')).toBeTruthy();
	expect(page.getByText(i18n.ts._subtitles.permission)).toBeTruthy();
	expect(page.queryByTestId('discipline')).toBeNull();
});

test.each([
	[{ username: 'system.account' }, {}],
	[{ isDeleted: true }, {}],
	[{}, { isSuspended: true }],
	[{}, null],
	[{ host: 'remote.example' }, {}],
])('no grant link for unavailable or remote targets (%j, %j)', async (user, info) => {
	state.admin = true;
	const page = await openPage(user, info);
	expect(page.queryByRole('link')).toBeNull();
});

test.each([
	[{ id: 'me' }, {}],
	[{}, { isAdministrator: true }],
	[{ username: 'system.account' }, {}],
	[{}, { isModerator: true }],
	[{}, null],
])('protected targets have no moderation controls (%j, %j)', async (user, info) => {
	const page = await openPage(user, info);
	expect(page.queryByTestId('discipline')).toBeNull();
	expect(page.queryByText(i18n.ts.assign)).toBeNull();
	expect(page.queryByText(i18n.ts._discipline.lock)).toBeNull();
	expect(page.queryByRole('textbox')).toBeNull();
});

test('remote accounts keep the instance link without local access controls', async () => {
	state.admin = true;
	const page = await openPage({ host: 'example.org' });
	expect(page.getByText(i18n.ts.instanceInfo)).toBeTruthy();
	expect(page.queryByTestId('discipline')).toBeNull();
	expect(page.queryByText(i18n.ts.resetPassword)).toBeNull();
	expect(page.queryByText(i18n.ts.assign)).toBeNull();
});

test('failed note saves keep the draft and let staff retry without refetching the account', async () => {
	const page = await openPage();
	const draft = page.getByRole('textbox') as HTMLTextAreaElement;
	await fireEvent.update(draft, 'review later');
	expect(api).toHaveBeenCalledTimes(2);
	api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
	await fireEvent.click(page.getByText(i18n.ts.save));
	await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
	expect(draft.value).toBe('review later');
	await fireEvent.click(page.getByText(i18n.ts.save));
	await waitFor(() => expect(page.queryByText(i18n.ts.save)).toBeNull());
	expect(api).toHaveBeenLastCalledWith('admin/update-user-note', { userId: 'member', text: 'review later' });
});

test.each([
	i18n.ts.resetPassword, i18n.ts.unsetMfa, i18n.ts._discipline.lock,
	i18n.ts.unsetUserAvatar, i18n.ts.unsetUserBanner, i18n.ts.deleteAccount,
])('ignores a stale %s confirmation after navigating away and returning', async label => {
	state.admin = true;
	const user = { bannerUrl: '/banner' };
	const page = await openPage(user);
	const pending = Promise.withResolvers<{ canceled: boolean }>();
	confirm.mockReturnValueOnce(pending.promise);
	await fireEvent.click(page.getByText(label));
	expect(confirm).toHaveBeenCalledOnce();
	await page.rerender({ active: false });
	mockUser(user);
	await page.rerender({ active: true });
	await page.findByRole('main');
	expect(api).toHaveBeenCalledTimes(4);
	pending.resolve({ canceled: false });
	await pending.promise;
	await nextTick();
	expect(write).not.toHaveBeenCalled();
	expect(inputText).not.toHaveBeenCalled();
});

test('the typed delete confirmation expires when leaving the account page', async () => {
	state.admin = true;
	const page = await openPage();
	const pending = Promise.withResolvers<{ canceled: boolean; result: string }>();
	confirm.mockResolvedValueOnce({ canceled: false });
	inputText.mockReturnValueOnce(pending.promise);
	await fireEvent.click(page.getByText(i18n.ts.deleteAccount));
	expect(inputText).toHaveBeenCalledOnce();
	page.unmount();
	pending.resolve({ canceled: false, result: 'member' });
	await pending.promise;
	await nextTick();
	expect(write).not.toHaveBeenCalled();
});

test('a new confirmation after a cached return still works', async () => {
	state.admin = true;
	const page = await openPage();
	await page.rerender({ active: false });
	mockUser();
	await page.rerender({ active: true });
	confirm.mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(await page.findByText(i18n.ts.unsetMfa));
	expect(write).toHaveBeenCalledWith('admin/unset-mfa', { userId: 'member' });
});
