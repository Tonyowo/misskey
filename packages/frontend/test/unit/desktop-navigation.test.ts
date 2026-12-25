/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { getDesktopNavigationItems, navigationSection } from '@/utility/desktop-navigation.js';

describe('desktop community navigation', () => {
	test('compact mode shows the same destinations for legacy and community accounts', () => {
		const menu = Object.freeze(['notifications', 'drive', 'channels']);
		expect(getDesktopNavigationItems(menu, true)).toEqual(['hot', 'topics', 'kuping', '-', 'messages', 'profile']);
		expect(getDesktopNavigationItems(menu, false)).toEqual(['notifications', 'drive']);
		expect(menu).toContain('channels');
	});

	test('keeps search out of the community left rail across routes and retains it in the horizontal menu', () => {
		expect(getDesktopNavigationItems(['search'], true)).not.toContain('search');
		expect(getDesktopNavigationItems([], true, true)).toContain('search');
		expect(getDesktopNavigationItems(['search'], false, true)).toEqual(['search']);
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
		expect(getDesktopNavigationItems(['publish', '-', 'messages', '-', 'profile', '-', 'announcements', '-', 'chat', 'profile'])).toEqual(['messages', '-', 'profile', '-', 'announcements']);
	});
});

test('navigation follows details without double-selecting parent and pinned items', () => {
	const menu = getDesktopNavigationItems([], true);
	const section = (path: string, pins: string[] = []) => navigationSection(path, [...menu, ...pins], false, true);
	expect(section('/notes/:noteId/:initialTab?')).toBe('home');
	expect(section('/timeline')).toBe('home');
	expect(navigationSection('/explore', menu, false, false)).toBe('hot');
	for (const tab of ['topics', 'subscriptions', 'categories', 'anime']) {
		expect(navigationSection('/explore', menu, false, false, tab)).toBe('topics');
	}
	expect(section('/tags/:tag')).toBe('topics');
	expect(section('/my/favorites')).toBe('profile');
	expect(section('/my/favorites', ['favorites'])).toBe('favorites');
	expect(section('/announcements')).toBe('messages');
	expect(section('/announcements', ['announcements'])).toBe('announcements');
	expect(section('/works/library')).toBe('kuping');
	expect(section('/my/notifications')).toBe('messages');
	expect(section('/chat/room/:roomId')).toBe('messages');
	expect(section('/my/notifications', ['notifications'])).toBe('notifications');
	expect(section('/channels/:channelId')).toBe('topics');
	expect(section('/channels/:channelId', ['channels'])).toBe('topics');
	expect(section('/my/drive/folder/:folder')).toBe('profile');
	expect(section('/my/drive/folder/:folder', ['drive'])).toBe('drive');
	expect(section('/explore', ['events'])).toBe('events');
	expect(section('/@:acct/:page?')).toBeNull();
	expect(navigationSection('/@:acct/:page?', menu, true, false)).toBe('profile');
});
