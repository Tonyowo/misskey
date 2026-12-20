/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { catalogueCategory } from '@/misc/work-catalogue.js';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { scheduleSchema, workSchedules } from '@/misc/work-schedule.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { workIdParam } from '@/misc/work-ratings.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;
const flag = { type: 'boolean', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			today: text,
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						id: text, tag: text, title: text, category: text, categoryName: text, cover: text,
						episodes: number, watched: number, tracking: flag, enabled: flag,
						schedule: scheduleSchema, scheduleCheckedAt: { type: 'string', optional: false, nullable: false },
						releaseDate: text, nextEpisodeDate: text, episodeDay: text, unread: text, receipt: text,
					},
				},
			},
		},
	},
} as const;

export const paramDef = { type: 'object', properties: { workId: workIdParam }, required: [] } as const;

type Row = {
	id: string; tag: string; title: string; category: string; categoryName: string; cover: string;
	total: number; episodes: number; watched: number; tracking: boolean; enabled: boolean;
	releaseDate: string; nextEpisodeDate: string; episodeDay: string; seen: unknown; batch: unknown;
};

// Pick the latest shelf state before filtering. An explicit bell also works without a rating.
const calendar = `WITH shelf AS (
	SELECT DISTINCT ON (w.id) w.id, r.status FROM work_rating r
	JOIN community_work s ON s.id = r."workId" AND s.visible AND s."matchState" <> 'pending'
	JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
	WHERE r."userId" = $1 ORDER BY w.id, r."updatedAt" DESC, r."workId"
), prefs AS (
	SELECT DISTINCT ON (key) key, value FROM registry_item
	WHERE "userId" = $1 AND domain IS NULL AND scope = '{client,community,work_calendar}'
	ORDER BY key, "updatedAt" DESC, id DESC
), tracking AS (
	SELECT DISTINCT ON (key) key, (value->>'watched')::int AS watched FROM registry_item
	WHERE "userId" = $1 AND domain IS NULL AND scope = '{client,community,watchlist}'
		AND jsonb_typeof(value->'watched') = 'number' AND value->>'watched' ~ '^[0-9]{1,4}$'
	ORDER BY key, "updatedAt" DESC, id DESC
), bells AS (
	SELECT DISTINCT ON (CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END) CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END AS id, p.value
	FROM prefs p JOIN community_work s ON p.key = s.id::text
	WHERE s."matchState" IN ('single','separate','linked') AND jsonb_typeof(p.value) = 'boolean'
	ORDER BY CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END, (s."matchState" = 'linked'), s.id
)
SELECT w.id, w.tag, w.title, ${catalogueCategory('w')} AS category, w."categoryName", w.cover, w.episodes, w.total,
	w."releaseDate", w."episodeDay", w."nextEpisodeDate", COALESCE(t.watched, 0) AS watched,
	t.key IS NOT NULL AS tracking, COALESCE(b.value::boolean, t.key IS NOT NULL AND COALESCE(shelf.status, 'none') NOT IN ('paused', 'dropped')) AS enabled,
	seen.value AS seen, (SELECT value FROM prefs WHERE key = '*')->w.id::text AS batch
FROM community_work w LEFT JOIN shelf ON shelf.id = w.id
LEFT JOIN tracking t ON t.key = w.tag LEFT JOIN bells b ON b.id = w.id
LEFT JOIN prefs seen ON seen.key = 'seen:' || w.id
WHERE w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single','separate')
	AND CASE WHEN $2::uuid IS NOT NULL THEN w.id = (
			SELECT CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END FROM community_work s
			WHERE s.id = $2 AND s.visible AND s."matchState" <> 'pending'
		)
		ELSE shelf.status IN ('want','doing') OR t.key IS NOT NULL OR b.value = 'true'::jsonb END
ORDER BY w.position, w.id`;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			const now = Date.now() + 8 * 3600000;
			const today = new Date(now).toISOString().slice(0, 10);
			const recent = new Date(now - 6 * 86400000).toISOString().slice(0, 10);
			const rows = await db.query<Row[]>(calendar, [me.id, ps.workId ?? null]);
			const schedules = await workSchedules(db, rows);
			const items = rows.map(({ seen, batch, total, ...row }) => {
				const snapshot = schedules.get(row.id);
				const schedule = snapshot?.dates ?? [];
				// A planned episode never advances progress or unlocks spoiler protection.
				const stamp = [
					row.releaseDate >= recent && row.releaseDate <= today ? 'release:' + row.releaseDate : '',
					...schedule.filter(ep => ep.day === today && ep.n > row.watched).map(ep => 'plan:' + today + ':' + ep.n),
					row.nextEpisodeDate === today && row.episodes + 1 > row.watched ? 'plan:' + today + ':' + (row.episodes + 1) : '',
					row.episodes > row.watched && row.episodeDay >= recent && row.episodeDay <= today ? 'episode:' + row.episodeDay + ':' + row.episodes : '',
				].filter(Boolean);
				const unread = !row.enabled ? '' : stamp.filter(event => ![seen, batch].some(value => typeof value === 'string' && value.split('|').includes(event))).join('|');
				return { ...row, schedule, scheduleCheckedAt: snapshot?.checkedAt ?? '', unread, receipt: stamp.join('|') };
			});
			return { today, items };
		});
	}
}
