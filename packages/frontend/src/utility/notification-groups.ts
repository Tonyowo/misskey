/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';
import { excludedNotificationTypes } from './notification-categories.js';

export type NotificationGroup = { notification: entities.Notification; sourceIds: string[] };

function subject(item: entities.Notification) {
	if (item.type === 'renote' || item.type === 'renote:grouped') return item.note.renoteId ?? item.note.id;
	return item.type === 'reaction' || item.type === 'reaction:grouped' ? item.note.id : undefined;
}

// A stream reconnect can replay the last events. Keep a bounded window per consumer.
export function recentEventIds() {
	const ids = new Set<string>();
	return (id: string) => {
		if (ids.has(id)) return false;
		ids.add(id);
		if (ids.size > 256) ids.delete(ids.values().next().value!);
		return true;
	};
}

export function notificationKey(item: entities.Notification) {
	if (item.type === 'reply' || item.type === 'mention' || item.type === 'quote') return 'note:' + item.note.id;
	return 'id:' + item.id;
}

export function groupNotifications(items: entities.Notification[], enabled: boolean): NotificationGroup[] {
	const groups: NotificationGroup[] = [];
	const byEvent = new Map<string, NotificationGroup>();
	const seen = new Set<string>();
	for (const item of items) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		const key = notificationKey(item);
		const existing = byEvent.get(key);
		if (existing) {
			const primary = existing.notification.type === 'mention' ? item : existing.notification;
			existing.notification = { ...primary, isRead: existing.notification.isRead && item.isRead };
			existing.sourceIds.push(item.id);
			continue;
		}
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
		const row = { notification: item, sourceIds: [item.id] };
		byEvent.set(key, row);
		groups.push(row);
	}
	return groups;
}

// The server sends the notification first and the unread signal two seconds later.
// A receipt in between already includes every notification delivered before it.
export function unreadSignals() {
	const first = recentEventIds();
	const pending = new Set<string>();
	return {
		delivered(id: string) {
			pending.add(id);
			if (pending.size > 256) pending.delete(pending.values().next().value!);
		},
		receipt(ids: string[]) {
			for (const id of pending) first(id);
			for (const id of ids) first(id);
			pending.clear();
		},
		unread(id: string) {
			pending.delete(id);
			return first(id);
		},
	};
}

const system = new Set<string>(excludedNotificationTypes('interactions'));

export function unreadGroups(items: entities.Notification[], total: number, grouped: boolean) {
	if (items.filter(item => !item.isRead).length !== total) return null;
	const count = (isSystem: boolean) => groupNotifications(items.filter(item => system.has(item.type) === isSystem), grouped)
		.filter(row => !row.notification.isRead).length;
	return { activity: count(false), system: count(true) };
}
