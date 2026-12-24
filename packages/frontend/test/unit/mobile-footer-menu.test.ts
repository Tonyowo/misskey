/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { nextTick, ref } from 'vue';
import { preferReactive } from '../setup.unit.js';
import MobileFooterMenu from '@/ui/_common_/mobile-footer-menu.vue';
import { mainRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';

vi.mock('@/router.js', async () => {
	const { shallowRef } = await import('vue');
	return { mainRouter: { currentRef: shallowRef({ props: new Map([['acct', 'alice']]) }), currentRoute: shallowRef({ path: '/' }), getCurrentFullPath: () => '/', push: vi.fn() } };
});
vi.mock('@/os.js', () => ({ post: vi.fn() }));
vi.mock('@/navbar.js', async () => {
	const { reactive, computed } = await import('vue');
	const { $i } = await import('@/i.js');
	return { navbarItemDef: reactive({
		messages: { indicated: computed(() => $i!.hasUnreadNotification || $i!.hasUnreadChatMessages) },
		chat: { indicated: computed(() => $i!.hasUnreadChatMessages) },
	}) };
});
vi.mock('@/i.js', async () => {
	const { reactive } = await import('vue');
	return { $i: reactive({ username: 'alice', hasUnreadNotification: true, unreadNotificationsCount: 123, hasUnreadChatMessages: true }) };
});

const options = { global: { directives: { tooltip: {} } } };
afterEach(() => {
	cleanup(); vi.clearAllMocks(); delete preferReactive.communityMobileNavigation;
	$i!.hasUnreadNotification = true;
	$i!.hasUnreadChatMessages = true;
});

describe('mobile community navigation', () => {
	test('opens the five labeled destinations without depending on the desktop sidebar', async () => {
		preferReactive.communityMobileNavigation = ref(true);
		const view = render(MobileFooterMenu, options);
		const labels = i18n.ts._community;
		const buttons = view.getAllByRole('button');
		expect(buttons.map(button => button.textContent?.trim())).toEqual([
			labels.home, labels.discover, labels.publish, labels.messages, labels.myProfile,
		]);
		for (const button of buttons) await fireEvent.click(button);
		expect(mainRouter.push).toHaveBeenCalledWith('/');
		expect(mainRouter.push).toHaveBeenCalledWith('/explore');
		expect(mainRouter.push).toHaveBeenCalledWith('/my/messages');
		expect(mainRouter.push).toHaveBeenCalledWith('/my');
		expect(os.post).toHaveBeenCalledOnce();
	});

	test('keeps the old drawer, notifications and widgets when disabled', async () => {
		preferReactive.communityMobileNavigation = ref(true);
		const view = render(MobileFooterMenu, options);
		expect(view.queryByRole('navigation')).not.toBeNull();
		preferReactive.communityMobileNavigation.value = false;
		await nextTick();
		expect(view.queryByRole('navigation')).toBeNull();
		const buttons = view.getAllByRole('button');
		expect(buttons[2].textContent?.trim()).toBe('99+');
		for (const button of buttons) await fireEvent.click(button);
		expect(view.emitted('update:drawerMenuShowing')[0]).toEqual([true]);
		expect(view.emitted('update:widgetsShowing')[0]).toEqual([true]);
		expect(mainRouter.push).toHaveBeenCalledWith('/my/notifications');
	});

	test('retains the drawer in Deck even with community navigation enabled', () => {
		preferReactive.communityMobileNavigation = ref(true);
		const view = render(MobileFooterMenu, { ...options, props: { legacy: true } });
		expect(view.getByRole('button', { name: i18n.ts.widgets })).toBeTruthy();
		expect(view.getByRole('button', { name: i18n.ts.menu })).toBeTruthy();
	});

	test('tracks the selected page and flags either kind of unread message without adding their counts', async () => {
		preferReactive.communityMobileNavigation = ref(true);
		mainRouter.currentRoute.value = { path: '/', component: {} };
		const view = render(MobileFooterMenu, options);
		const messages = view.getByRole('button', { name: i18n.ts._community.messages });
		const home = view.getByRole('button', { name: i18n.ts._community.home });
		expect(home.getAttribute('aria-current')).toBe('page');
		mainRouter.currentRoute.value = { path: '/@:acct/:page?', component: {} };
		await nextTick();
		expect(view.getByRole('button', { name: i18n.ts._community.myProfile }).getAttribute('aria-current')).toBe('page');
		for (const path of ['/tags/:tag', '/search', '/channels/:channelId', '/explore']) {
			mainRouter.currentRoute.value = { path, component: {} };
			await nextTick();
			expect(view.getByRole('button', { name: i18n.ts._community.discover }).getAttribute('aria-current')).toBe('page');
			expect(view.container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
		}
		for (const path of ['/my/messages', '/my/notifications', '/chat']) {
			mainRouter.currentRoute.value = { path, component: {} };
			await nextTick();
			expect(messages.getAttribute('aria-current')).toBe('page');
			expect(home.hasAttribute('aria-current')).toBe(false);
		}
		for (const [chat, notifications] of [[true, false], [false, true], [true, true], [false, false]]) {
			$i!.hasUnreadChatMessages = chat;
			$i!.hasUnreadNotification = notifications;
			await nextTick();
			expect(messages.querySelector('._indicatorCircle') != null).toBe(chat || notifications);
			expect(messages.textContent?.trim()).toBe(i18n.ts._community.messages);
		}
	});
});

test('keeps one footer across detail visits and releases its spacing while hidden', async () => {
	preferReactive.communityMobileNavigation = ref(true);
	const previous = document.body.style.getPropertyValue('--MI-minBottomSpacing');
	const view = render(MobileFooterMenu, options);
	await nextTick();
	const nav = view.getByRole('navigation');
	await view.rerender({ concealed: true });
	expect(view.queryByRole('navigation')).toBeNull();
	expect(document.body.style.getPropertyValue('--MI-minBottomSpacing')).toBe(previous);
	await view.rerender({ concealed: false });
	expect(view.getByRole('navigation')).toBe(nav);
	expect(document.body.style.getPropertyValue('--MI-minBottomSpacing')).toBe('var(--MI-minBottomSpacingMobile)');
});
