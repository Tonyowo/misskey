/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { eventTopic, seasonCategories } from '@/utility/community-growth.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';

export type TopicCover = { image: string | null; label: string; description?: string };

export function useTopicCovers() {
	const covers = shallowRef(new Map<string, TopicCover>());
	misskeyApi('announcements', { communityEvents: true, isActive: true, limit: 50 }).then(events => {
		const items = new Map<string, TopicCover>();
		for (const event of events) {
			const kind = seasonCategories.find(category => event.title.startsWith(category.prefix));
			if (event.forYou || !event.title.startsWith('【活动】')) continue;
			const tag = eventTopic(event.text, event.eventTarget);
			if (tag && !items.has(tag)) items.set(tag, { image: event.imageUrl ?? null, label: kind ? i18n.ts._communitySeason[kind.key] : event.title.slice(4).trim(), description: event.text.trim().slice(0, 240) });
		}
		covers.value = items;
	}).catch(() => { /* The topic icon remains available without event artwork. */ });
	return covers;
}
