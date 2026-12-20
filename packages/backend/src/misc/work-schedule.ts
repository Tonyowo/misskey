/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { DataSource } from 'typeorm';
import type { MiCommunityWork } from '@/models/CommunityWork.js';
import { compatibleEdition, type Edition } from './work-details.js';
import { record, releaseDay } from './work-source.js';

export const scheduleSchema = {
	type: 'array', optional: false, nullable: false,
	items: {
		type: 'object', optional: false, nullable: false,
		properties: {
			n: { type: 'number', optional: false, nullable: false },
			day: { type: 'string', optional: false, nullable: false },
		},
	},
} as const;

type Snapshot = NonNullable<MiCommunityWork['episodeSchedule']> & { titles?: Record<number, string> };

// Reject partial responses before replacing the previous good snapshot. An explicit
// empty page or blank airdate, on the other hand, can withdraw a schedule.
export async function bangumiSchedule(subject: string, request: (url: string) => Promise<unknown>): Promise<Snapshot> {
	const limit = 200;
	const fetchPage = async (offset: number) => {
		const page = record(await request('https://api.bgm.tv/v0/episodes?subject_id=' + subject + '&type=0&limit=' + limit + '&offset=' + offset));
		const total = page.total;
		if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < offset || page.offset !== offset ||
			!Array.isArray(page.data) || page.data.length !== Math.min(limit, total - offset)) throw new Error('Incomplete episode list');
		return { total, data: page.data as unknown[] };
	};
	let page = await fetchPage(0);
	// Long-running series only need the latest page. Cap requests even for malformed totals.
	if (page.total > limit) {
		const tail = await fetchPage(page.total - limit);
		if (tail.total !== page.total) throw new Error('Episode list changed during fetch');
		page = tail;
	}
	const dates = new Map<number, string>();
	const titles: Record<number, string> = {};
	for (const value of page.data) {
		const row = record(value);
		if (row.subject_id != null && row.subject_id !== Number(subject)) throw new Error('Mismatched episode subject');
		if (typeof row.type !== 'number') throw new Error('Missing episode type');
		if (row.type !== 0) continue;
		// ep is season-local; sort can continue numbering from a previous season.
		const n = row.ep ?? row.sort;
		if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 9999) continue;
		if (typeof row.airdate !== 'string') throw new Error('Missing airdate');
		// Bangumi may give only the planned year or the placeholder 2099.
		// Neither specifies a day. Still reject malformed full dates.
		const normalized = row.airdate.trim()
			.replace(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/, '$1-$2-$3')
			.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})$/, (_, year: string, month: string, date: string) =>
				year + '-' + month.padStart(2, '0') + '-' + date.padStart(2, '0'));
		const airdate = /^(?:19|20)\d{2}$/.test(normalized) ? '' : normalized;
		const day = releaseDay(airdate);
		if (airdate && !day) throw new Error('Invalid episode date');
		if (dates.has(n) && dates.get(n) !== day) throw new Error('Conflicting episode dates');
		dates.set(n, day);
		// Keep plot summaries out of the catalogue and titles out of calendar alerts.
		for (const name of [row.name_cn, row.name]) {
			if (typeof name !== 'string') continue;
			const title = Array.from(name.replaceAll(String.fromCharCode(0), '').trim()).slice(0, 160).join('');
			if (title) {
				titles[n] = title;
				break;
			}
		}
	}
	if (page.total && !dates.size) throw new Error('No usable regular episodes');
	return {
		checkedAt: new Date().toISOString(),
		...(Object.keys(titles).length ? { titles } : {}),
		dates: [...dates].filter(([, day]) => day).map(([n, day]) => ({ n, day })).sort((a, b) => a.day.localeCompare(b.day) || a.n - b.n),
	};
}

// Resolve only visible, explicitly linked sources at read time. Unlinking or hiding a
// provider immediately removes its dates without copying them onto the primary work.
export async function workSchedules(db: DataSource, works: Pick<MiCommunityWork, 'id' | 'episodes' | 'nextEpisodeDate' | 'total'>[]) {
	const result = new Map<string, Snapshot & { guide: { n: number; day: string; title: string }[] }>();
	if (!works.length) return result;
	const sources = await db.query<{ id: string; own: boolean; snapshot: Snapshot; main: Edition; source: Edition }[]>(`
		SELECT w.id, s.id = w.id AS own, s."episodeSchedule" AS snapshot,
			json_build_object('title', w.title, 'category', w.category, 'year', w.year, 'total', w.total, 'mediaInfo', w."mediaInfo") AS main,
			json_build_object('title', s.title, 'category', s.category, 'year', s.year, 'total', s.total, 'mediaInfo', s."mediaInfo") AS source
		FROM community_work w JOIN community_work s ON (s.id = w.id OR (s."matchState" = 'linked' AND s."matchId" = w.id))
		WHERE w.id = ANY($1::uuid[]) AND w.visible AND w."matchState" IN ('single', 'separate')
			AND w.category = 'anime' AND s.visible AND s.category = 'anime'
			AND s."sourceUrl" LIKE 'https://bgm.tv/subject/%' AND s."episodeSchedule" IS NOT NULL
		ORDER BY w.id, (s.id = w.id) DESC, s.id`, [works.map(w => w.id)]);
	const byId = new Map(works.map(w => [w.id, w]));
	for (const { id, own, snapshot, main, source } of sources) {
		const work = byId.get(id)!;
		if (result.has(id) || (!own && !compatibleEdition(main, source))) continue;
		result.set(id, scheduleDetails(work, snapshot));
	}
	return result;
}

export function scheduleDetails(work: Pick<MiCommunityWork, 'episodes' | 'nextEpisodeDate' | 'total'>, snapshot: Snapshot) {
	const dates = snapshot.dates.filter(({ n, day }) => n > work.episodes && (!work.total || n <= work.total) &&
		(!work.nextEpisodeDate || (n > work.episodes + 1 && day >= work.nextEpisodeDate)));
	const days = new Map(snapshot.dates.map(ep => [ep.n, ep.day]));
	const numbers = new Set([...days.keys(), ...Object.keys(snapshot.titles ?? {}).map(Number)]);
	const guide = [...numbers].filter(n => Number.isInteger(n) && n > 0 && n <= (work.total || 9999))
		.sort((a, b) => a - b)
		.map(n => ({ n, day: days.get(n) ?? '', title: snapshot.titles?.[n] ?? '' }));
	return { checkedAt: snapshot.checkedAt, dates, guide };
}
