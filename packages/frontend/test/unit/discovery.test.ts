/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/vue';
import { defineComponent, h } from 'vue';
import Explore from '@/pages/explore.vue';
import { i18n } from '@/i18n.js';

vi.mock('@/os.js', () => ({ popupMenu: vi.fn(items => items.find((item: { text: string }) => item.text === i18n.ts._community.subscriptions)?.action()) }));
const env = vi.hoisted(() => ({ replace: vi.fn(), guest: false }));
vi.mock('@/i.js', () => ({ get $i() { return env.guest ? null : { id: 'alice', policies: { chatAvailability: 'available' } }; } }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ replace: env.replace, currentRoute: { value: { path: '/explore' } } }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/ui/_common_/home-sidebar.vue', () => ({ default: { template: '<div data-testid="sidebar"/>' } }));
vi.mock('@/pages/explore.featured.vue', () => ({ default: { template: '<div data-testid="featured"/>' } }));
vi.mock('@/pages/explore.users.vue', () => ({ default: { template: '<div data-testid="users"/>' } }));
vi.mock('@/pages/explore.roles.vue', () => ({ default: { template: '<div data-testid="roles"/>' } }));
vi.mock('@/pages/explore.topics.vue', () => ({ default: { props: ['subscriptions'], template: '<div data-testid="topics" :data-subscribed="subscriptions"/>' } }));

const PageHeader = defineComponent({
	props: ['tabs', 'tab'],
	emits: ['update:tab'],
	setup(props, { slots, emit }) {
		return () => h('section', [
			...props.tabs.map((tab: { key: string; title: string; onClick?: (event: MouseEvent) => void }) => h('button', { onClick: tab.onClick ?? (() => emit('update:tab', tab.key)) }, tab.title)),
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
	expect(view.queryByRole('button', { name: i18n.ts._community.subscriptions })).toBeNull();
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.more }));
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

test('room and channel links select the community tab, without a guest chat dead end', async () => {
	const view = open('groups');
	expect(view.getByRole('button', { name: i18n.ts._community.publicRooms }).getAttribute('aria-pressed')).toBe('true');
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.channel }));
	expect(env.replace).toHaveBeenCalledWith('/explore', { hash: 'channels' });
	cleanup();
	env.guest = true;
	const guest = open('groups');
	expect(guest.queryByRole('button', { name: i18n.ts._community.publicRooms })).toBeNull();
	expect(guest.getByTestId('users')).toBeTruthy();
});
