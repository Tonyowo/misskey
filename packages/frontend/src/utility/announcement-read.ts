/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { reactive } from 'vue';
import type { entities } from 'misskey-js';
import { updateCurrentAccount } from '@/accounts.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

export const pendingAnnouncementReads = reactive(new Set<string>());

const acknowledged = reactive(new Set<string>());

export function isAnnouncementRead(target: entities.Announcement): boolean {
	return !!target.isRead || acknowledged.has(`${$i?.id}:${target.id}`);
}

export function noticePlacement(item: entities.Announcement) {
	if (item.silence || item.display === 'dialog' || isAnnouncementRead(item)) return null;
	if (item.display === 'banner' && (item.icon === 'warning' || item.icon === 'error')) return 'global';
	if (!item.forYou && item.title.startsWith('【活动】')) return null;
	return 'home';
}

export async function acknowledgeAnnouncement(target: entities.Announcement): Promise<boolean> {
	const user = $i;
	if (!user || pendingAnnouncementReads.has(target.id)) return false;
	pendingAnnouncementReads.add(target.id);
	try {
		if (target.needConfirmationToRead) {
			const result = await os.confirm({
				type: 'question',
				title: i18n.ts._announcement.readConfirmTitle,
				text: i18n.tsx._announcement.readConfirmText({ title: target.title }),
			});
			if (result.canceled) return false;
		}
		if ($i?.id !== user.id) return false;
		try {
			await misskeyApi('i/read-announcement', { announcementId: target.id }, undefined, AbortSignal.timeout(15000));
		} catch {
			os.toast(window.navigator.onLine ? i18n.ts.tryAgain : i18n.ts._communityRecovery.offline);
			return false;
		}
		if ($i?.id !== user.id) return false;
		acknowledged.add(`${user.id}:${target.id}`);
		const unreadAnnouncements = $i.unreadAnnouncements.filter(a => a.id !== target.id);
		updateCurrentAccount({ unreadAnnouncements, hasUnreadAnnouncement: unreadAnnouncements.length > 0 });
		return true;
	} finally {
		pendingAnnouncementReads.delete(target.id);
	}
}
