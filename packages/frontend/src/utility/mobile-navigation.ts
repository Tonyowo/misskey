/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getInboxItems } from '@/utility/inbox-navigation.js';

export function getMobileNavigationItems(items: readonly string[], withFooter = false): string[] {
	if (withFooter) {
		const covered = new Set(['explore', 'publish', 'messages', 'profile', 'notifications', 'chat', '-']);
		return [...new Set(['search', ...getMobileNavigationItems([...items, 'messages']).filter(item => !covered.has(item))])];
	}

	if (!items.includes('messages')) return [...items];

	const menu = getInboxItems(items).filter(item => item !== 'publish');
	const extraItems = ['announcements', 'channels', 'clips', 'lists', 'antennas', 'pages', 'play', 'gallery', 'achievements', 'games', 'ui']
		.filter(item => !menu.includes(item));
	if (extraItems.length === 0) return menu;
	return [...menu, ...(menu.at(-1) === '-' ? [] : ['-']), ...extraItems];
}
