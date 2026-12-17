/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { CalendarItem } from '@/utility/work-calendar.js';
import { i18n } from '@/i18n.js';

export function calendarLabel(item: CalendarItem, kind: string, n: number) {
	const kp = i18n.ts._kuping;
	if (kind === 'episode') return i18n.tsx._kuping.calendarNew({ n: item.episodes });
	if (kind === 'plan') return i18n.tsx._kuping.calendarPlan({ n }) + (item.schedule.some(ep => ep.n === n) ? ' · Bangumi' : '');
	if (item.category === 'film') return kp.calendarMovie;
	if (item.category === 'game') return kp.calendarGame;
	if (item.category === 'anime' || item.category === 'tv') return kp.calendarShow;
	return kp.calendarRelease;
}

export function unreadLabels(item: CalendarItem) {
	return item.unread.split('|').map(stamp => {
		const [kind, day, n] = stamp.split(':');
		return day + ' · ' + calendarLabel(item, kind, Number(n));
	}).join(' / ');
}
