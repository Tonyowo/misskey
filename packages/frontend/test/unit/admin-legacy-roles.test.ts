/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { i18n } from '@/i18n.js';
import RoleDetails from '@/pages/admin/roles.role.vue';
import RoleEdit from '@/pages/admin/roles.edit.vue';

const { api, write, state } = vi.hoisted(() => ({
	api: vi.fn(), write: vi.fn(), state: { admin: true },
}));

vi.mock('@/i.js', () => ({ $i: { id: 'owner' }, get iAmAdmin() { return state.admin; } }));
vi.mock('@/instance.js', () => ({ instance: { policies: {} } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ apiWithDialog: write }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/cache.js', () => ({ rolesCache: { delete: vi.fn() } }));
vi.mock('@/accounts.js', () => ({ refreshCurrentAccount: vi.fn() }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {} }));
vi.mock('@/utility/id.js', () => ({ genId: () => 'condition' }));
vi.mock('@/components/MkUserCardMini.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkPagination.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkFolder.vue', () => ({ default: { template: '<section><slot/></section>' } }));
vi.mock('@/components/MkColorInput.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: {
	props: ['items'],
	template: '<select><option v-for="item in items" :key="item.value">{{ item.label }}</option></select>',
} }));
vi.mock('@/pages/admin/roles.policy-editor.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/pages/admin/RolesEditorFormula.vue', () => ({ default: { template: '<div/>' } }));

const ordinary = { id: 'role', name: 'Regular', isModerator: false, isAdministrator: false, target: 'manual', policies: {} };

async function open(mode: 'create' | 'edit' | 'details', role = ordinary) {
	api.mockResolvedValue(role);
	const page = render({
		components: { RoleDetails, RoleEdit },
		template: mode === 'details' ? '<div><Suspense><RoleDetails id="role"/></Suspense></div>' : mode === 'create'
			? '<div><Suspense><RoleEdit/></Suspense></div>' : '<div><Suspense><RoleEdit id="role"/></Suspense></div>',
	}, { global: { stubs: {
		MkResult: true, MkTime: true,
		PageWithHeader: { template: '<main><slot/><slot name="footer"/></main>' },
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	} } });
	await page.findByRole('main');
	return page;
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	state.admin = true;
});

test.each(['edit', 'details'] as const)('legacy administrator %s links are read-only', async mode => {
	const page = await open(mode, { ...ordinary, isAdministrator: true });
	expect(page.getByText(i18n.ts._team.admin)).toBeTruthy();
	expect(page.queryByRole('button')).toBeNull();
	expect(write).not.toHaveBeenCalled();
});

test.each(['edit', 'details'] as const)('legacy moderator %s links lead to team appointments', async mode => {
	const page = await open(mode, { ...ordinary, isModerator: true });
	expect(page.getByRole('link').getAttribute('href')).toBe('/admin/team');
	expect(page.queryByRole('button')).toBeNull();
});

test.each(['create', 'edit'] as const)('normal %s flow exposes no privileged choice and keeps both flags off', async mode => {
	write.mockResolvedValueOnce(ordinary);
	const page = await open(mode);
	expect(page.getByText(i18n.ts.normalUser)).toBeTruthy();
	expect(page.queryByText(i18n.ts.administrator)).toBeNull();
	expect(page.queryByText(i18n.ts.moderator)).toBeNull();
	await fireEvent.click(page.getByText(i18n.ts.save));
	await waitFor(() => expect(write).toHaveBeenCalledWith(mode === 'create' ? 'admin/roles/create' : 'admin/roles/update',
		expect.objectContaining({ isAdministrator: false, isModerator: false })));
});

test('ordinary member management remains available for an authorized moderator', async () => {
	state.admin = false;
	const role = { ...ordinary, canEditMembersByModerator: true };
	const page = await open('details', role);
	expect(page.getByText(i18n.ts.assign)).toBeTruthy();
	expect(page.queryByText(i18n.ts.edit)).toBeNull();
	expect(page.queryByText(i18n.ts.delete)).toBeNull();
});
