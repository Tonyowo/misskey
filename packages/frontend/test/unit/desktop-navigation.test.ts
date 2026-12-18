/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { getDesktopNavigationItems } from '@/utility/desktop-navigation.js';

describe('desktop community navigation', () => {
	test('compact mode shows the same destinations for legacy and community accounts', () => {
		const menu = Object.freeze(['notifications', 'drive', 'channels']);
		expect(getDesktopNavigationItems(menu, true)).toEqual(['explore', 'kuping', 'search', 'messages', 'profile']);
		expect(getDesktopNavigationItems(menu, false)).toEqual(menu);
	});

	test('combines inbox shortcuts without changing saved preferences', () => {
		const items = Object.freeze(['explore', 'publish', 'messages', 'profile', '-', 'favorites', 'search', 'chat', 'drive', 'followRequests']);
		expect(getDesktopNavigationItems(items)).toEqual(['explore', 'messages', 'profile', '-', 'favorites', 'search', 'drive', 'followRequests']);
		expect(items).toContain('publish');
		expect(items).toContain('profile');
		expect(items).toContain('chat');
	});

	test('keeps legacy chat and notification links alongside the dedicated publish button', () => {
		const items = ['notifications', 'profile', 'publish', '-', 'chat', 'announcements', 'search'];
		expect(getDesktopNavigationItems(items)).toEqual(['notifications', 'profile', '-', 'chat', 'announcements', 'search']);
		expect(items).toContain('publish');
	});

	test('keeps custom items in order and removes empty sections left by duplicate entries', () => {
		expect(getDesktopNavigationItems(['publish', '-', 'messages', '-', 'profile', '-', 'announcements', '-', 'chat'])).toEqual(['messages', '-', 'profile', '-', 'announcements']);
	});
});
