/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getInboxItems } from '@/utility/inbox-navigation.js';

export const communityExtras = ['help', 'about'] as const;

export function getMobileNavigationItems(saved: readonly string[], withFooter = false): string[] {
	const items = saved.filter((item, index) => item !== 'channels' && (item === '-' || saved.indexOf(item) === index));
	if (withFooter) {
		const covered = new Set(['explore', 'publish', 'messages', 'profile', 'notifications', 'chat', '-']);
		const isDefault = items.filter(item => item !== 'publish').join(',') === 'explore,messages,profile,-,favorites,search';
		const pinned = isDefault ? [] : items.filter(item => !covered.has(item));
		return [...new Set(['search', ...pinned, ...communityExtras])];
	}

	if (!items.includes('messages')) return [...items];

	const menu = getInboxItems(items).filter(item => item !== 'publish');
	const extraItems = ['announcements']
		.filter(item => !menu.includes(item));
	if (extraItems.length === 0) return menu;
	return [...menu, ...(menu.at(-1) === '-' ? [] : ['-']), ...extraItems];
}
