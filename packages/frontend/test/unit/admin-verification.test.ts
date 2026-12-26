/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineComponent, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { i18n } from '@/i18n.js';
import Verification from '@/pages/admin/verification.vue';

const { api, state, confirm, write } = vi.hoisted(() => ({
	api: vi.fn(), state: { admin: true }, confirm: vi.fn(), write: vi.fn(),
}));

vi.mock('@/i.js', () => ({ get iAmAdmin() { return state.admin; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ confirm, apiWithDialog: write }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkVerification.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button type="button"><slot/></button>' } }));
vi.mock('@/components/MkInput.vue', () => ({ default: {
	props: ['modelValue'],
	template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">`,
} }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: {
	props: ['modelValue'],
	template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)"></textarea>',
} }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: {
	props: ['modelValue'],
	template: '<input type="checkbox" :checked="modelValue"/>',
} }));

const labels = i18n.ts._accountVerification;
const user = {
	id: 'exact', username: 'artist', host: null, verificationRevision: 'previous',
	verification: { kind: 'organization', description: 'Creators' }, canPublishSubtitles: true,
};

function openPage(userId: string | null = 'exact') {
	return render(defineComponent({
		components: { Verification },
		props: ['active', 'userId'],
		template: '<KeepAlive><Verification v-if="active" :userId="userId"/></KeepAlive>',
	}), { props: { active: true, userId }, global: { stubs: {
		PageWithHeader: { template: '<main><slot/></main>' },
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
		MkUserName: true, MkAvatar: true, MkLoading: true, MkError: true,
	} } });
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	state.admin = true;
});

test('non-admins cannot list accounts or open a verification editor', () => {
	state.admin = false;
	const page = openPage();
	expect(page.getByText(i18n.ts.permissionDeniedErrorDescription)).toBeTruthy();
	expect(page.queryByRole('button')).toBeNull();
	expect(api).not.toHaveBeenCalled();
});

test('opens one exact account and preserves its subtitle grant and revision on description edits', async () => {
	api.mockResolvedValue([user]);
	confirm.mockResolvedValue({ canceled: false });
	const page = openPage();
	const input = await page.findByDisplayValue('Creators');
	expect(api.mock.calls[0].slice(0, 2)).toEqual(['users/show', { userIds: ['exact'] }]);
	expect(page.getByText(i18n.ts.save).hasAttribute('disabled')).toBe(true);
	await fireEvent.click(page.getByText(labels.official));
	expect(page.queryByRole('checkbox')).toBeNull();
	await fireEvent.click(page.getByText(labels.organization));
	expect((page.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
	await fireEvent.update(input, ' New ');
	await fireEvent.click(page.getByText(i18n.ts.save));
	await waitFor(() => expect(write).toHaveBeenCalledOnce());
	expect(write.mock.calls[0].slice(0, 2)).toEqual(['admin/update-verification', {
		userId: 'exact', revision: 'previous', kind: 'organization', description: 'New', canPublishSubtitles: true,
	}]);
});

test('edits personal identities on separate lines, validating the stored length without changing permissions', async () => {
	api.mockResolvedValue([{ ...user, verification: { kind: 'personal', description: '特效字幕大神 · 酷漫字幕组成员' } }]);
	confirm.mockResolvedValue({ canceled: false });
	const page = openPage();
	const input = await page.findByRole('textbox') as HTMLTextAreaElement;
	expect(input.value).toBe('特效字幕大神\n酷漫字幕组成员');
	const submit = page.getByText(i18n.ts.save);
	expect(submit.hasAttribute('disabled')).toBe(true);
	await fireEvent.update(input, '字'.repeat(57) + '\n字');
	expect(submit.hasAttribute('disabled')).toBe(true);
	await fireEvent.update(input, ' 特效字幕大神 \n\n 翻译 ');
	await fireEvent.click(submit);
	await waitFor(() => expect(write).toHaveBeenCalledOnce());
	expect(write.mock.calls[0][1]).toEqual({
		userId: 'exact', revision: 'previous', kind: 'personal', description: '特效字幕大神 · 翻译', canPublishSubtitles: true,
	});
});

test.each([null, { ...user, id: 'other' }, { ...user, host: 'remote.example' }])('no fallback to a similar or remote account (%j)', async candidate => {
	api.mockResolvedValue(candidate ? [candidate] : []);
	const page = openPage();
	expect(await page.findByText(labels.conflict)).toBeTruthy();
	expect(page.queryByRole('button')).toBeNull();
	expect(api).toHaveBeenCalledOnce();
});

test.each([{ username: 'system.user' }, { isDeleted: true }, { isSuspended: true, verification: null }])('unavailable targets have no write controls (%j)', async patch => {
	api.mockResolvedValue([{ ...user, ...patch }]);
	const page = openPage();
	await page.findByText('@' + ('username' in patch ? patch.username : user.username));
	expect(page.queryByRole('button')).toBeNull();
});

test('suspended verified user permits only revocation, explains subtitle loss, and refreshes after conflict', async () => {
	api.mockResolvedValueOnce([{ ...user, isSuspended: true }]).mockResolvedValueOnce([]);
	confirm.mockResolvedValue({ canceled: false });
	write.mockRejectedValueOnce({ code: 'VERIFICATION_CHANGED' });
	const page = openPage();
	await fireEvent.click(await page.findByText(labels.revoke));
	expect(await page.findByText(labels.conflict)).toBeTruthy();
	expect(confirm.mock.calls[0][0].text).toContain(labels.subtitleWarning);
	expect(write.mock.calls[0][1]).toMatchObject({ kind: 'revoke', canPublishSubtitles: false, revision: 'previous' });
	expect(write).toHaveBeenCalledOnce();
});

test('leaving and returning invalidates an old confirmation', async () => {
	api.mockResolvedValue([user]);
	const pending = Promise.withResolvers<unknown>();
	confirm.mockResolvedValueOnce(pending.promise);
	const page = openPage();
	await fireEvent.click(await page.findByText(labels.revoke));
	expect(confirm).toHaveBeenCalledOnce();
	await page.rerender({ active: false });
	await page.rerender({ active: true });
	await page.findByDisplayValue('Creators');
	pending.resolve({ canceled: false });
	await nextTick();
	expect(write).not.toHaveBeenCalled();
	expect(api).toHaveBeenCalledTimes(2);
});

test('the main list retains local search and limits identity choices to three types', async () => {
	api.mockResolvedValue([user]);
	const page = openPage(null);
	await page.findByText(labels.edit);
	expect(page.queryByText(i18n.ts._team.title)).toBeNull();
	expect(api.mock.calls[0][1]).toMatchObject({ state: 'verified', origin: 'local' });
	await fireEvent.update(page.getByRole('searchbox'), '@art');
	await fireEvent.click(page.getByText(i18n.ts.search));
	expect(api.mock.calls[1][1]).toMatchObject({ state: 'all', origin: 'local', username: 'art' });
	await fireEvent.click(await page.findByText(labels.edit));
	expect(page.getByRole('group').querySelectorAll('button')).toHaveLength(3);
});
