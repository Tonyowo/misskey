/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { getMobileNavigationItems } from '@/utility/mobile-navigation.js';

describe('mobile full menu', () => {
	test('supplements the footer and leaves favorites in the personal menu', () => {
		expect(getMobileNavigationItems(['explore', 'publish', 'messages', 'profile', '-', 'favorites', 'search'], true)).toEqual([
			'search', 'kuping', 'help', 'about',
		]);
		expect(getMobileNavigationItems(['explore', 'messages', 'profile', '-', 'favorites', 'search'], true)).not.toContain('favorites');
		expect(getMobileNavigationItems(['favorites', 'help', 'events'], true).filter(key => key === 'favorites')).toHaveLength(1);
	});

	test('the drawer supplements the community footer without losing custom tools', () => {
		const menu = getMobileNavigationItems(['notifications', 'messages', 'chat', 'publish', 'explore', 'profile', 'drive', 'search'], true);
		expect(menu).toContain('drive');
		expect(menu.filter(item => item === 'search')).toHaveLength(1);
		for (const item of ['notifications', 'messages', 'chat', 'publish', 'explore', 'profile']) expect(menu).not.toContain(item);
	});

	test('makes original feature destinations reachable without changing stored preferences', () => {
		const items = Object.freeze(['explore', 'publish', 'messages', 'profile', '-', 'favorites', 'search', 'chat', 'drive', 'followRequests']);
		const menu = getMobileNavigationItems(items);
		for (const item of ['messages', 'profile', 'favorites', 'search', 'drive', 'followRequests', 'announcements', 'clips', 'lists', 'antennas', 'ui']) expect(menu).toContain(item);
		for (const item of ['games', 'play', 'gallery', 'pages', 'achievements']) expect(menu).not.toContain(item);
		expect(menu).not.toContain('publish');
		expect(menu).not.toContain('chat');
		expect(menu).not.toContain('notifications');
		expect(items).toContain('publish');
	});

	test('does not duplicate custom feature shortcuts', () => {
		const menu = getMobileNavigationItems(['messages', 'channels', '-', 'announcements', 'ui']);
		expect(menu).not.toContain('channels');
		expect(getMobileNavigationItems(['channels'], true)).not.toContain('channels');
		expect(getMobileNavigationItems(['channels'])).toEqual([]);
		for (const item of ['announcements', 'ui']) expect(menu.filter(x => x === item)).toHaveLength(1);
	});

	test('keeps legacy user menus unchanged', () => {
		const items = ['notifications', 'chat', '-', 'drive'];
		expect(getMobileNavigationItems(items)).toEqual(items);
	});
});
