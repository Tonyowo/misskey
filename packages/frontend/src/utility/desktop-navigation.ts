/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getInboxItems } from '@/utility/inbox-navigation.js';

export function getDesktopNavigationItems(items: readonly string[], compact = false, horizontal = false): string[] {
	if (compact) return ['hot', 'topics', 'kuping', ...(horizontal ? ['search'] : []), '-', 'messages', 'profile'];

	// Keep the stored menu intact so mobile navigation and legacy custom menus are preserved.
	const unified = items.includes('messages');

	const menu: string[] = [];
	for (const item of getInboxItems(items)) {
		if (item === 'channels' || item === 'publish' || (unified && item === 'chat')) continue;
		if (item !== '-' && menu.includes(item)) continue;
		if (item === '-' && (menu.length === 0 || menu.at(-1) === '-')) continue;
		menu.push(item);
	}
	if (menu.at(-1) === '-') menu.pop();
	return menu;
}

/** Select one section even when a custom shortcut is more specific than its parent. */
export function navigationSection(path: string, menu: readonly string[], ownProfile: boolean, events: boolean, tab?: string): string | null {
	if (path === '/' || path === '/timeline' || path.startsWith('/timeline/') || path.startsWith('/notes/')) return 'home';
	if (path === '/explore' && events && menu.includes('events')) return 'events';
	if (menu.includes('hot') && menu.includes('topics')) {
		if (path.startsWith('/tags/')) return 'topics';
		if (path === '/explore') {
			if (tab === 'groups') return 'messages';
			if (tab === 'users') return 'search';
			return !tab || ['hot', 'week', 'events', 'polls'].includes(tab) ? 'hot' : 'topics';
		}
	}
	if (path === '/explore' || path.startsWith('/tags/')) return 'explore';
	if (path === '/channels' || path.startsWith('/channels/')) return menu.includes('topics') ? 'topics' : 'explore';
	if (path === '/works' || path.startsWith('/works/')) return 'kuping';
	if (path === '/search') return 'search';
	if (path.startsWith('/announcements')) return menu.includes('announcements') ? 'announcements' : 'messages';
	if (path === '/my/notifications' && menu.includes('notifications')) return 'notifications';
	if (path === '/chat' || path.startsWith('/chat/') || path === '/my/messages' || path === '/my/notifications') {
		return menu.includes('messages') ? 'messages' : 'chat';
	}
	if ((ownProfile && path.startsWith('/@:acct')) || path === '/my') return 'profile';
	if (path.startsWith('/my/') || path.startsWith('/clips/')) {
		const key = path.startsWith('/clips/') ? 'clips' : path.split('/')[2];
		const item = key === 'follow-requests' ? 'followRequests' : key;
		return menu.includes(item) ? item : 'profile';
	}
	return null;
}
