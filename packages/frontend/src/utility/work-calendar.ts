/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export type CalendarItem = entities.WorksCalendarResponse['items'][number];

export function calendarUpdates(items: CalendarItem[]) {
	const seen = new Set<string>();
	const latest = (stamp: string) => stamp.split('|', 1)[0].split(':')[1] ?? '';
	return items.flatMap(item => {
		if (!item.enabled || !item.unread || seen.has(item.id)) return [];
		const stamps = [...new Set(item.unread.split('|').filter(Boolean))];
		if (!stamps.length) return [];
		seen.add(item.id);
		stamps.sort((a, b) => latest(b).localeCompare(latest(a)));
		return [{ ...item, unread: stamps.join('|') }];
	}).sort((a, b) => latest(b.unread).localeCompare(latest(a.unread)));
}

export function shiftDate(day: string, offset: number) {
	const date = new Date(day);
	date.setUTCDate(date.getUTCDate() + offset);
	return date.toISOString().slice(0, 10);
}

export function calendarWeek(today: string, offset: number) {
	const monday = offset * 7 - (new Date(today).getUTCDay() + 6) % 7;
	return Array.from({ length: 7 }, (_, index) => shiftDate(today, monday + index));
}

export function calendarEvents(items: CalendarItem[], days?: string[]) {
	const seen = new Set<string>();
	return items.flatMap(item => [
		{ day: item.releaseDate, kind: 'release' as const, n: 0, item },
		{ day: item.episodeDay, kind: 'episode' as const, n: item.episodes, item },
		{ day: item.nextEpisodeDate, kind: 'plan' as const, n: item.episodes + 1, item },
		...item.schedule.filter(ep => !days || days.includes(ep.day)).map(ep => ({ ...ep, kind: 'plan' as const, item })),
	]).filter(event => {
		if (!event.day || (days && !days.includes(event.day))) return false;
		const key = [event.item.id, event.kind, event.day, event.n].join(':');
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	}).sort((a, b) => a.day.localeCompare(b.day));
}
