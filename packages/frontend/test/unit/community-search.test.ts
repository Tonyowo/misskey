/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import Search from '@/pages/search.vue';

const permissions = vi.hoisted(() => ({ notesSearchAvailable: false, usersSearchAvailable: true }));
vi.mock('@/utility/check-permissions.js', () => permissions);
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/pages/search.community.vue', () => ({ __esModule: true, default: { template: '<button data-testid="advanced" @click="$emit(\'advanced\', \'\')"/>' } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkInfo.vue', () => ({ __esModule: true, default: { template: '<div data-testid="warning"/>' } }));
vi.mock('@/pages/search.user.vue', () => ({ __esModule: true, default: { template: '<div data-testid="people"/>' } }));
vi.mock('@/pages/search.note.vue', () => ({ __esModule: true, default: { template: '<div data-testid="posts"/>' } }));
vi.mock('@/pages/explore.topics.vue', () => ({ __esModule: true, default: { template: '<div data-testid="topics"/>' } }));

const global = { stubs: { PageWithHeader: { template: '<div><slot/></div>' } } };
afterEach(cleanup);

test.each([
	[false, true, '', 'people'],
	[true, true, '', 'posts'],
	[false, false, '', 'topics'],
	[false, true, '周末', 'warning'],
] as const)('respects search policies %s / %s for query "%s"', async (notes, users, query, result) => {
	permissions.notesSearchAvailable = notes;
	permissions.usersSearchAvailable = users;
	const view = render(Search, { global, props: { query } });
	if (!query) (await view.findByTestId('advanced')).click();
	expect(await view.findByTestId(result)).toBeTruthy();
});
