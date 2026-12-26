/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { i18n } from '@/i18n.js';
import Team from '@/pages/admin/team.vue';

const { api, state, choose, confirm, write, alert } = vi.hoisted(() => ({
	api: vi.fn(), state: { admin: true }, choose: vi.fn(), confirm: vi.fn(), write: vi.fn(), alert: vi.fn(),
}));

vi.mock('@/i.js', () => ({ $i: { id: 'me' }, get iAmAdmin() { return state.admin; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ alert, selectUser: choose, confirm, apiWithDialog: write }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/cache.js', () => ({ rolesCache: { delete: vi.fn() } }));
vi.mock('@/utility/id.js', () => ({ genId: () => 'condition' }));
vi.mock('@/components/MkVerification.vue', () => ({ default: { template: '<span/>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { template: '<div><slot name="label"/></div>' } }));

const t = i18n.ts._team;
const me = { id: 'me', username: 'me', host: null };
const member = { id: 'member', username: 'member', host: null };
const owner = { id: 'root', username: 'owner', host: null };
const newcomer = { id: 'new', username: 'new', host: null };
const staff = { id: 's', name: t.staff, target: 'manual', isModerator: true, isAdministrator: false, policies: {} };
const admin = { ...staff, id: 'a', name: 'Admin grant', isModerator: false, isAdministrator: true };
const rule = { ...staff, id: 'rule', name: 'By condition', target: 'conditional' };

function renderTeam() {
	api.mockImplementation((endpoint, params) => {
		if (endpoint === 'admin/roles/list') return [staff, admin, rule];
		if (endpoint === 'admin/show-users') return [owner];
		if (endpoint === 'admin/roles/users' && params.roleId === 's') return [{ id: 'staff', user: member }, { id: 'owner-grant', user: owner }];
		if (endpoint === 'admin/roles/users' && params.roleId === 'a') return [{ id: 'own', user: me }];
		throw new Error(endpoint);
	});
	return render(defineComponent({
		components: { Team },
		props: ['active'],
		template: '<KeepAlive><Team v-if="active"/></KeepAlive>',
	}), { props: { active: true }, global: { stubs: {
		PageWithHeader: { template: '<main><slot/></main>' },
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
		MkUserName: { props: ['user'], template: '<span>{{ user.username }}</span>' },
		MkAvatar: true, MkLoading: true, MkError: true,
	} } });
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	state.admin = true;
});

test('non-admins cannot read or change the team', () => {
	state.admin = false;
	const page = renderTeam();
	expect(page.getByText(i18n.ts.permissionDeniedErrorDescription)).toBeTruthy();
	expect(page.queryByRole('button')).toBeNull();
	expect(api).not.toHaveBeenCalled();
});

test('lists only the owner and effective manual staff, even with legacy grants', async () => {
	const page = renderTeam();
	expect(await page.findByText(t.owner)).toBeTruthy();
	expect(page.queryByText(rule.name)).toBeNull();
	expect(page.getByText(i18n.ts.administrator + ' · 1')).toBeTruthy();
	expect(page.getByText(t.staff + ' · 1')).toBeTruthy();
	expect(page.getAllByRole('link').map(a => a.getAttribute('href')).sort()).toEqual(['/admin/user/member', '/admin/user/root']);
	expect(page.getByText(t.admin)).toBeTruthy();
	const actions = page.getAllByText(t.remove);
	expect(actions).toHaveLength(1);
	confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
	await fireEvent.click(actions[0]);
	expect(write).not.toHaveBeenCalled();
	expect(api).toHaveBeenCalledTimes(3);
	await fireEvent.click(actions[0]);
	await waitFor(() => expect(write).toHaveBeenCalledWith('admin/roles/unassign', { roleId: 's', userId: 'member' }));
	expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ text: t.revoked }));
});

test('prevents duplicate appointments and never offers administrator access when switching users', async () => {
	const page = renderTeam();
	choose.mockResolvedValueOnce(member).mockResolvedValueOnce(newcomer);
	await fireEvent.click(await page.findByText(t.add));
	expect(choose).toHaveBeenCalledWith({ localOnly: true });
	expect((await page.findByText(t.duplicate)).hasAttribute('disabled')).toBe(true);
	expect(page.queryByRole('button', { name: i18n.ts.administrator })).toBeNull();
	await fireEvent.click(page.getByText(t.select));
	await page.findByText('@new');
	expect(page.queryByRole('button', { name: i18n.ts.administrator })).toBeNull();
	expect(page.getByText(t.add).hasAttribute('disabled')).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

test('uses only a matching manual grant with default policies after confirmation', async () => {
	const page = renderTeam();
	choose.mockResolvedValue(newcomer);
	confirm.mockResolvedValue({ canceled: false });
	write.mockResolvedValueOnce([{ ...staff, id: 'custom', policies: { extra: { useDefault: false } } }, staff]);
	await fireEvent.click(await page.findByText(t.add));
	await page.findByText('@new');
	await fireEvent.click(page.getByText(t.add));
	await waitFor(() => expect(write).toHaveBeenCalledWith('admin/roles/assign', { roleId: 's', userId: 'new', expiresAt: null }));
	expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '@new · ' + t.staff }));
});

test('administrator roles with a matching name cannot be reused for an appointment', async () => {
	const page = renderTeam();
	choose.mockResolvedValueOnce(newcomer);
	confirm.mockResolvedValueOnce({ canceled: false });
	write.mockResolvedValueOnce([{ ...admin, name: t.staff, isModerator: true }]).mockResolvedValueOnce(staff);
	await fireEvent.click(await page.findByText(t.add));
	await page.findByText('@new');
	await fireEvent.click(page.getByText(t.add));
	await waitFor(() => expect(write).toHaveBeenCalledWith('admin/roles/create', expect.objectContaining({
		isAdministrator: false, isModerator: true, target: 'manual', preserveAssignmentOnMoveAccount: false,
	})));
	expect(write).toHaveBeenCalledWith('admin/roles/assign', { roleId: staff.id, userId: newcomer.id, expiresAt: null });
});

test.each([me, owner, { ...newcomer, username: 'system.account' }, { ...newcomer, host: 'remote.example' }, { ...newcomer, isSuspended: true }, { ...newcomer, isDeleted: true }])('rejects unavailable targets (%j)', async target => {
	const page = renderTeam();
	choose.mockResolvedValueOnce(target);
	await fireEvent.click(await page.findByText(t.add));
	expect(alert).toHaveBeenCalled();
	expect(page.queryByText(i18n.ts.period)).toBeNull();
	expect(write).not.toHaveBeenCalled();
});

test('rechecks the account before assigning a team permission', async () => {
	const page = renderTeam();
	const user = { ...newcomer };
	choose.mockResolvedValueOnce(user);
	await fireEvent.click(await page.findByText(t.add));
	await page.findByText('@new');
	user.username = 'system.account';
	await fireEvent.click(page.getByText(t.add));
	expect(confirm).not.toHaveBeenCalled();
	expect(write).not.toHaveBeenCalled();
});

test.each(['confirm', 'lookup', 'revoke', 'picker'])('cached navigation refreshes the team and invalidates an outstanding %s', async stage => {
	const page = renderTeam();
	const pending = Promise.withResolvers<unknown>();
	choose.mockResolvedValue(stage === 'picker' ? pending.promise : newcomer);
	confirm.mockResolvedValue(stage === 'lookup' ? { canceled: false } : pending.promise);
	write.mockResolvedValueOnce(pending.promise);
	await page.findByText(t.add);
	if (stage === 'revoke') {
		await fireEvent.click(page.getAllByText(t.remove)[0]);
	} else {
		await fireEvent.click(page.getByText(t.add));
		if (stage !== 'picker') {
			await page.findByText('@new');
			await fireEvent.click(page.getByText(t.add));
		}
	}
	if (stage === 'lookup') expect(write).toHaveBeenCalledWith('admin/roles/list', {});
	if (stage === 'confirm' || stage === 'revoke') expect(confirm).toHaveBeenCalledOnce();
	const signal = api.mock.calls[0][3];
	await page.rerender({ active: false });
	expect(signal.aborted).toBe(true);
	await page.rerender({ active: true });
	await page.findByText(t.add);
	pending.resolve(stage === 'lookup' ? [staff] : stage === 'picker' ? newcomer : { canceled: false });
	await pending.promise;
	await nextTick();
	expect(api.mock.calls.filter(call => call[0] === 'admin/roles/list')).toHaveLength(2);
	expect(write.mock.calls.map(call => call[0])).toEqual(stage === 'lookup' ? ['admin/roles/list'] : []);
	expect(page.queryByText('@new')).toBeNull();
	expect(page.getByText(t.add).hasAttribute('disabled')).toBe(false);
});
