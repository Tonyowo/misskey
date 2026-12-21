/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export type NotificationGroup = { notification: entities.Notification; sourceIds: string[] };

function subject(item: entities.Notification) {
	if (item.type === 'renote' || item.type === 'renote:grouped') return item.note.renoteId ?? item.note.id;
	return item.type === 'reaction' || item.type === 'reaction:grouped' ? item.note.id : undefined;
}

export function groupNotifications(items: entities.Notification[], enabled: boolean): NotificationGroup[] {
	const groups: NotificationGroup[] = [];
	for (const item of items) {
		const previous = groups.at(-1);
		const groupable = enabled && (item.type === 'reaction' || item.type === 'renote');
		if (groupable && previous && subject(previous.notification) === subject(item)
			&& previous.notification.createdAt.slice(0, 10) === item.createdAt.slice(0, 10)) {
			const base = previous.notification;
			// Repeated actions by one person should keep the newest action and a single avatar.
			if (item.type === base.type && (base.type === 'reaction' || base.type === 'renote') && base.user.id === item.user.id) {
				previous.notification = { ...base, isRead: base.isRead && item.isRead };
				previous.sourceIds.push(item.id);
				continue;
			}
			if (item.type === 'reaction' && (base.type === 'reaction' || base.type === 'reaction:grouped')) {
				previous.notification = {
					id: base.id, createdAt: base.createdAt, isRead: base.isRead && item.isRead,
					type: 'reaction:grouped', note: base.note,
					reactions: base.type === 'reaction' ? [{ user: base.user, reaction: base.reaction }] : [...base.reactions],
				};
				if (!previous.notification.reactions.some(entry => entry.user.id === item.user.id)) {
					previous.notification.reactions.push({ user: item.user, reaction: item.reaction });
				}
				previous.sourceIds.push(item.id);
				continue;
			}
			if (item.type === 'renote' && (base.type === 'renote' || base.type === 'renote:grouped')) {
				previous.notification = {
					id: base.id, createdAt: base.createdAt, isRead: base.isRead && item.isRead,
					type: 'renote:grouped', note: base.note,
					users: base.type === 'renote' ? [base.user] : [...base.users],
				};
				if (!previous.notification.users.some(user => user.id === item.user.id)) previous.notification.users.push(item.user);
				previous.sourceIds.push(item.id);
				continue;
			}
		}
		groups.push({ notification: item, sourceIds: [item.id] });
	}
	return groups;
}
