/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import Search from '@/pages/search.vue';

const permissions = await vi.hoisted(async () => {
	const { ref } = await import('vue');
	return { notesSearchAvailable: ref(false), usersSearchAvailable: ref(true), accountRefreshState: ref('ready'), refreshCurrentAccount: vi.fn() };
});
vi.mock('@/utility/check-permissions.js', () => permissions);
vi.mock('@/i.js', () => ({ $i: { id: 'reader' } }));
vi.mock('@/accounts.js', () => permissions);
vi.mock('@/pages/search.community.vue', () => ({ __esModule: true, default: { template: '<button data-testid="advanced" @click="$emit(\'advanced\', \'\')"/>' } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkInfo.vue', () => ({ __esModule: true, default: { template: '<div data-testid="warning"/>' } }));
vi.mock('@/pages/search.user.vue', () => ({ __esModule: true, default: { template: '<div data-testid="people"/>' } }));
vi.mock('@/pages/search.note.vue', () => ({ __esModule: true, default: { template: '<div data-testid="posts"/>' } }));
vi.mock('@/pages/explore.topics.vue', () => ({ __esModule: true, default: { template: '<div data-testid="topics"/>' } }));

const global = { stubs: { MkLoading: true, MkError: { template: '<button data-testid="retry" @click="$emit(\'retry\')"/>' }, PageWithHeader: { template: '<div><slot/></div>' } } };
afterEach(cleanup);

test.each([
	[false, true, '', 'people'],
	[true, true, '', 'posts'],
	[false, false, '', 'topics'],
	[false, true, '周末', 'warning'],
] as const)('respects search policies %s / %s for query "%s"', async (notes, users, query, result) => {
	permissions.notesSearchAvailable.value = notes;
	permissions.usersSearchAvailable.value = users;
	const view = render(Search, { global, props: { query } });
	if (!query) (await view.findByTestId('advanced')).click();
	expect(await view.findByTestId(result)).toBeTruthy();
});

test('rechecks available scopes when opening advanced search and when access is revoked', async () => {
	permissions.notesSearchAvailable.value = true;
	permissions.usersSearchAvailable.value = true;
	const view = render(Search, { global });
	const open = await view.findByTestId('advanced');
	permissions.notesSearchAvailable.value = false;
	open.click();
	expect(await view.findByTestId('people')).toBeTruthy();
	permissions.usersSearchAvailable.value = false;
	expect(await view.findByTestId('warning')).toBeTruthy();
	expect(view.queryByTestId('people')).toBeNull();
});

test.each(['', '星海旅人'])('defers cached and explicit searches until account policies are fresh (%s)', async query => {
	permissions.accountRefreshState.value = 'pending';
	permissions.notesSearchAvailable.value = true;
	permissions.refreshCurrentAccount.mockClear();
	const view = render(Search, { global, props: { query } });
	expect(view.queryByTestId('advanced')).toBeNull();
	expect(view.queryByTestId('posts')).toBeNull();
	permissions.accountRefreshState.value = 'failed';
	(await view.findByTestId('retry')).click();
	expect(permissions.refreshCurrentAccount).toHaveBeenCalledTimes(1);
	permissions.notesSearchAvailable.value = false;
	permissions.accountRefreshState.value = 'ready';
	expect(await view.findByTestId(query ? 'warning' : 'advanced')).toBeTruthy();
	expect(view.queryByTestId('posts')).toBeNull();
});
