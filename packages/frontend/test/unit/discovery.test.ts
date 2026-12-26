/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/vue';
import { defineComponent, h, ref } from 'vue';
import Explore from '@/pages/explore.vue';
import { i18n } from '@/i18n.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => ({})), misskeyApiGet: vi.fn(async () => []) }));
vi.mock('@/os.js', () => ({ popupMenu: vi.fn() }));
const env = vi.hoisted(() => ({ replace: vi.fn(), guest: false, embedded: false }));
vi.mock('@/i.js', () => ({ get $i() { return env.guest ? null : { id: 'alice', policies: { chatAvailability: 'available' } }; } }));
vi.mock('@/router.js', () => {
	const mainRouter = { replace: env.replace, currentRoute: { value: { path: '/explore' } } };
	return { mainRouter, useRouter: () => env.embedded ? { ...mainRouter } : mainRouter };
});
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/ui/_common_/home-sidebar.vue', () => ({ default: { template: `<button type="button" data-testid="sidebar" @click="$emit('expand')"/>` } }));
vi.mock('@/pages/explore.events.vue', () => ({ default: { template: '<div/>' } }));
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
			slots.header?.(),
			slots.default?.(),
		]);
	},
});

function open(initialTab: string, community = false, mobile = false) {
	return render(Explore, { props: { initialTab }, global: {
		provide: { communityHome: ref(community), communityMobileLayout: ref(mobile), communitySidebarSearch: ref(community && !mobile) },
		stubs: { PageWithHeader: PageHeader, MkPageHeader: { template: '<div data-testid="discovery-tabs"/>' }, MkA: true },
	} });
}

afterEach(() => {
	cleanup();
	env.guest = false;
	env.embedded = false;
	window.history.replaceState(null, '');
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

test.each(['users', 'groups', 'events'])('back from %s returns to the originating page', async tab => {
	const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
	window.history.replaceState({ fromApp: true }, '');
	const view = open(tab, true, true);
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.goBack }));
	expect(back).toHaveBeenCalledOnce();
	expect(env.replace).not.toHaveBeenCalled();
});

test('back collapses the expanded people list before leaving discovery', async () => {
	const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
	window.history.replaceState({ fromApp: true }, '');
	const view = open('users', true);
	await fireEvent.click(view.getByTestId('sidebar'));
	expect(view.getByTestId('users')).toBeTruthy();
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.goBack }));
	expect(view.getByTestId('sidebar')).toBeTruthy();
	expect(back).not.toHaveBeenCalled();
	expect(env.replace).not.toHaveBeenCalled();
});

test.each([false, true])('direct or embedded links fall back to discovery (embedded=%s)', async embedded => {
	const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
	env.embedded = embedded;
	window.history.replaceState(embedded ? { fromApp: true } : null, '');
	const view = open('users', true);
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.goBack }));
	expect(back).not.toHaveBeenCalled();
	expect(env.replace).toHaveBeenCalledWith('/explore', { hash: undefined });
});

test('tab changes update the hash without overwriting the cached page', async () => {
	const view = open('topics');
	expect(view.getByRole('button', { name: i18n.ts._community.followingTopic }).getAttribute('aria-pressed')).toBe('false');
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.followingTopic }));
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
	expect(view.getByTestId('topics').getAttribute('data-subscribed')).toBe('false');
	expect(view.queryByRole('button', { name: i18n.ts._community.followingTopic })).toBeNull();
});

test('old channel links open topics and keep groups separate', async () => {
	const view = open('groups');
	expect(view.getByRole('button', { name: i18n.ts._community.publicRooms }).getAttribute('aria-pressed')).toBe('true');
	expect(view.queryByRole('button', { name: i18n.ts.channel })).toBeNull();
	await view.rerender({ initialTab: 'channels' });
	expect(env.replace).toHaveBeenCalledWith('/explore', { hash: 'topics' });
	expect(view.getByTestId('topics')).toBeTruthy();
	expect(view.queryByTestId('featured')).toBeNull();
	cleanup();
	env.guest = true;
	const guest = open('groups');
	expect(guest.queryByRole('button', { name: i18n.ts._community.publicRooms })).toBeNull();
	expect(guest.getByTestId('users')).toBeTruthy();
});

test.each(['categories', 'featured'])('routes old %s links to discovery without a category tab', key => {
	const view = open(key);
	expect(view.queryByRole('button', { name: i18n.ts._community.interestTab })).toBeNull();
	expect(env.replace).toHaveBeenCalledWith('/explore', { hash: 'topics' });
	expect(view.getByTestId('topics')).toBeTruthy();
});

test('desktop keeps recommendations and ranking help without a duplicate title row', async () => {
	const view = open('hot', true);
	expect(view.queryByTestId('discovery-tabs')).toBeNull();
	expect(view.getByTestId('featured')).toBeTruthy();
	expect(view.queryByText(i18n.ts._communityGrowth.weekRange)).toBeNull();
	await view.rerender({ initialTab: 'week' });
	expect(view.getByTestId('featured')).toBeTruthy();
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._communityGrowth.rankingRule }));
	expect(view.getByText(i18n.ts._communityGrowth.rank)).toBeTruthy();
	await view.rerender({ initialTab: 'topics' });
	expect(view.queryByText(i18n.ts._communityGrowth.rank)).toBeNull();
	expect(view.getByText(i18n.ts._community.topicLaunch)).toBeTruthy();
	expect(view.queryByTestId('discovery-tabs')).toBeNull();
});

test('mobile keeps the primary navigation above the active controls', async () => {
	const view = open('hot', true, true);
	expect(view.getByTestId('discovery-tabs')).toBeTruthy();
	await view.rerender({ initialTab: 'topics' });
	expect(view.getByTestId('discovery-tabs')).toBeTruthy();
	expect(view.getByText(i18n.ts._community.findTopics)).toBeTruthy();
});
