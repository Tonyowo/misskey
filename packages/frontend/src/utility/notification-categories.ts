/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { notificationTypes } from 'misskey-js';

const categories = {
	followers: ['follow', 'receiveFollowRequest', 'followRequestAccepted'], comments: ['reply', 'workReply'], mentions: ['mention'], likes: ['reaction', 'workLike'], reposts: ['renote', 'quote'],
} as const;
export function excludedNotificationTypes(tab: string, includeTypes: string[] | null = null) {
	if (tab === 'security') return notificationTypes.filter(type => type !== 'login' && type !== 'createToken');
	if (tab === 'achievements') return notificationTypes.filter(type => type !== 'achievementEarned');
	if (tab === 'all') return includeTypes ? notificationTypes.filter(t => !includeTypes.includes(t)) : null;
	if (tab === 'interactions') return notificationTypes.filter(type => !Object.values(categories).some(types => (types as readonly string[]).includes(type)));
	if (tab === 'system') return notificationTypes.filter(type => Object.values(categories).some(types => (types as readonly string[]).includes(type)));
	const included = categories[tab as keyof typeof categories] as readonly string[] | undefined;
	return included ? notificationTypes.filter(type => !included.includes(type)) : null;
}
