/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { calendarWeek, calendarEvents } from '@/utility/work-calendar.js';
import type { CalendarItem } from '@/utility/work-calendar.js';

test('calendar keeps weeks Monday to Sunday through leap days and year boundaries', () => {
	expect(calendarWeek('2027-01-03', 0)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
	expect(calendarWeek('2024-03-04', -1)[3]).toBe('2024-02-29');
	expect(calendarWeek('2026-12-31', 1)[0]).toBe('2027-01-04');
});

test('missing dates never generate events and scheduled episodes remain separate', () => {
	const item: CalendarItem = {
		id: 'work', tag: 'test', title: '测试', cover: '', category: 'tv', categoryName: '剧集',
		watched: 2, episodes: 3, enabled: true, tracking: true, receipt: '', unread: '',
		episodeDay: '', releaseDate: '', nextEpisodeDate: '', schedule: [], scheduleCheckedAt: '',
	};
	expect(calendarEvents([item])).toEqual([]);
	const planned = { ...item, nextEpisodeDate: '2026-12-19', episodeDay: '2026-12-18', releaseDate: '2026-12-01' };
	expect(calendarEvents([planned]).map(row => row.kind)).toEqual(['release', 'episode', 'plan']);
	const schedule = [{ day: '2026-12-20', n: 5 }, { day: '2026-12-20', n: 6 }];
	expect(calendarEvents([{ ...planned, schedule }], ['2026-12-20']).map(row => row.n)).toEqual([5, 6]);
	const overlap = { ...planned, schedule: [{ day: planned.nextEpisodeDate, n: 4 }, ...schedule] };
	expect(calendarEvents([overlap]).filter(e => e.kind === 'plan').map(e => e.n)).toEqual([4, 5, 6]);
	expect(planned.watched).toBe(2);
});
