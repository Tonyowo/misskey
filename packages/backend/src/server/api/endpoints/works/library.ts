/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { workQuery } from '@/misc/work-query.js';
import { catalogueCategory } from '@/misc/work-catalogue.js';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { interestStates } from '@/models/WorkRating.js';
import type { MiWorkRating } from '@/models/WorkRating.js';
import { communityWorkSchema } from '@/models/json-schema/community-work.js';
import { workIdParam } from '@/misc/work-ratings.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const number = { type: 'number', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			want: number, doing: number, done: number, paused: number, dropped: number, rated: number,
			categories: {
				type: 'array', optional: false, nullable: false,
				items: { type: 'object', optional: false, nullable: false, properties: { id: text, name: text } },
			},
			more: { type: 'boolean', optional: false, nullable: false },
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						work: communityWorkSchema, status: { ...text, enum: interestStates }, score: number,
						showcase: { type: 'boolean', optional: false, nullable: false },
						review: text, spoiler: { type: 'boolean', optional: false, nullable: false },
						startedOn: text, finishedOn: text, memo: text, version: text, updatedAt: { ...text, format: 'date-time' },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: workIdParam,
		filter: { type: 'string', enum: ['all', 'want', 'doing', 'done', 'paused', 'dropped', 'rated', 'showcase'], default: 'all' },
		category: { type: 'string', maxLength: 80, pattern: '^[^\\u0000]*$' },
		query: { type: 'string', maxLength: 120, pattern: '^[^\\u0000]*$' },
		sort: { type: 'string', enum: ['recent', 'score', 'finished', 'started'], default: 'recent' },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: [],
} as const;

const latest = `WITH latest AS (
	SELECT DISTINCT ON (w.id) r.*, w.id AS primary_id, ${catalogueCategory('w')} AS category, w."categoryName", w."searchText", w.year, w.title, w.aliases FROM work_rating r
	JOIN community_work s ON s.id = r."workId" AND s.visible AND s."matchState" <> 'pending'
	JOIN community_work w ON w.id = CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END
		AND w.visible AND ${catalogueCategory('w')} IS NOT NULL AND w."matchState" IN ('single', 'separate')
	WHERE r."userId" = $1 ORDER BY w.id, r."updatedAt" DESC, r."workId"
)`;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			const [counts] = await db.query<(Record<'want' | 'doing' | 'done' | 'paused' | 'dropped' | 'rated', number> & { categories: { id: string; name: string }[] })[]>(latest + `
				SELECT COALESCE((SELECT json_agg(json_build_object('id', category, 'name', name) ORDER BY name)
					FROM (SELECT category, MIN("categoryName") AS name FROM latest GROUP BY category) c), '[]') AS categories,
					COUNT(*) FILTER (WHERE status = 'want')::int AS want,
					COUNT(*) FILTER (WHERE status = 'doing')::int AS doing,
					COUNT(*) FILTER (WHERE status = 'paused')::int AS paused,
					COUNT(*) FILTER (WHERE status = 'dropped')::int AS dropped,
					COUNT(*) FILTER (WHERE status = 'done')::int AS done,
					COUNT(*) FILTER (WHERE score > 0)::int AS rated FROM latest`, [me.id]);
			const { raw, words, year } = workQuery(ps.query ?? '');
			const rows = await db.query<(MiWorkRating & { primary_id: string })[]>(latest + `
				SELECT * FROM latest WHERE ($2::uuid IS NULL OR primary_id = $2)
				AND ($3 = 'all' OR status = $3 OR ($3 = 'rated' AND score > 0) OR ($3 = 'showcase' AND showcase AND review <> ''))
				AND ($5 = '' OR category = $5)
				AND ($6 = '' OR strpos(lower(memo), $6) > 0 OR (
					($9::int = 0 OR year = $9 OR strpos(title, $9::text) > 0 OR strpos(aliases, $9::text) > 0)
					AND NOT EXISTS (SELECT 1 FROM unnest($8::text[]) AS word WHERE strpos("searchText", word) = 0
						AND NOT EXISTS (SELECT 1 FROM community_work alt WHERE alt."matchId" = latest.primary_id
							AND alt."matchState" = 'linked' AND alt.visible AND strpos(alt."searchText", word) > 0))
				))
				ORDER BY CASE WHEN $7 = 'score' THEN score END DESC,
					CASE WHEN $7 = 'finished' THEN "finishedOn" WHEN $7 = 'started' THEN "startedOn" END DESC,
					"updatedAt" DESC, primary_id LIMIT 25 OFFSET $4`,
			[me.id, ps.workId ?? null, ps.filter, ps.offset, ps.category ?? '', raw, ps.sort, words, year]);
			const page = rows.slice(0, 24);
			const works = await db.manager.findBy(MiCommunityWork, {
				id: In(page.map(row => row.primary_id)), visible: true, matchState: In(['single', 'separate']),
			});
			const items = page.flatMap(({ primary_id, status, score, review, spoiler, showcase, startedOn, finishedOn, memo, version, updatedAt }) => {
				const work = works.find(item => item.id === primary_id);
				return work ? [{ work, status, score, review, spoiler, showcase, startedOn, finishedOn, memo, version, updatedAt: updatedAt.toISOString() }] : [];
			});
			return { ...counts, items, more: rows.length > 24 };
		});
	}
}
