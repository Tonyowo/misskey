/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/vue';
import { defineComponent, h } from 'vue';
import Explore from '@/pages/explore.vue';
import { i18n } from '@/i18n.js';

const env = vi.hoisted(() => ({ replace: vi.fn(), guest: false }));
vi.mock('@/i.js', () => ({ get $i() { return env.guest ? null : { id: 'alice' }; } }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ replace: env.replace, currentRoute: { value: { path: '/explore' } } }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/pages/explore.featured.vue', () => ({ default: { template: '<div data-testid="featured"/>' } }));
vi.mock('@/pages/explore.users.vue', () => ({ default: { template: '<div data-testid="users"/>' } }));
vi.mock('@/pages/explore.roles.vue', () => ({ default: { template: '<div data-testid="roles"/>' } }));
vi.mock('@/pages/explore.topics.vue', () => ({ default: { props: ['subscriptions'], template: '<div data-testid="topics" :data-subscribed="subscriptions"/>' } }));

const PageHeader = defineComponent({
	props: ['tabs', 'tab'],
	emits: ['update:tab'],
	setup(props, { slots, emit }) {
		return () => h('section', [
			...props.tabs.map((tab: { key: string; title: string }) => h('button', { onClick: () => emit('update:tab', tab.key) }, tab.title)),
			slots.default?.(),
		]);
	},
});

function open(initialTab: string) {
	return render(Explore, { props: { initialTab }, global: { stubs: { PageWithHeader: PageHeader } } });
}

afterEach(() => {
	cleanup();
	env.guest = false;
	vi.clearAllMocks();
});

test('tab changes update the hash without overwriting the cached page', async () => {
	const view = open('topics');
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.subscriptions }));
	expect(env.replace).toHaveBeenCalledWith('/explore', { hash: 'subscriptions' });
	expect(view.getByTestId('topics').getAttribute('data-subscribed')).toBe('false');
	await view.rerender({ initialTab: 'subscriptions' });
	expect(view.getByTestId('topics').getAttribute('data-subscribed')).toBe('true');
	await view.rerender({ initialTab: 'users' });
	expect(view.getByTestId('users')).toBeTruthy();
	await view.rerender({ initialTab: 'roles' });
	expect(view.getByTestId('roles')).toBeTruthy();
});

test('a shared subscriptions URL falls back to public discovery for a guest', () => {
	env.guest = true;
	const view = open('subscriptions');
	expect(view.getByTestId('featured')).toBeTruthy();
	expect(view.queryByRole('button', { name: i18n.ts._community.subscriptions })).toBeNull();
});
