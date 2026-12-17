/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { entities } from 'misskey-js';

export type CalendarItem = entities.WorksCalendarResponse['items'][number];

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
	return items.flatMap(item => [
		{ day: item.releaseDate, kind: 'release' as const, n: 0, item },
		{ day: item.episodeDay, kind: 'episode' as const, n: item.episodes, item },
		{ day: item.nextEpisodeDate, kind: 'plan' as const, n: item.episodes + 1, item },
		...item.schedule.filter(ep => !days || days.includes(ep.day)).map(ep => ({ ...ep, kind: 'plan' as const, item })),
	]).filter(event => event.day && (!days || days.includes(event.day))).sort((a, b) => a.day.localeCompare(b.day));
}
