/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { MiMeta } from '@/models/Meta.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { hotWorks, latestVotes, reviewAccess, scoredWorkSchema, scoreWorks } from '@/misc/work-ratings.js';
import type { MiWorkRating } from '@/models/WorkRating.js';

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			hot: { type: 'array', optional: false, nullable: false, items: scoredWorkSchema },
			season: { type: 'array', optional: false, nullable: false, items: scoredWorkSchema },
			fresh: { type: 'array', optional: false, nullable: false, items: {
				...scoredWorkSchema,
				properties: { ...scoredWorkSchema.properties, releaseDate: { type: 'string', optional: false, nullable: false } },
			} },
			daily: { type: 'array', optional: false, nullable: false, items: scoredWorkSchema },
			categories: { type: 'array', optional: false, nullable: false, items: {
				type: 'object', optional: false, nullable: false,
				properties: {
					id: { type: 'string', optional: false, nullable: false },
					count: { type: 'number', optional: false, nullable: false },
				},
			} },
			reviews: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						work: scoredWorkSchema,
						user: { type: 'object', ref: 'UserLite', optional: false, nullable: false },
						score: { type: 'number', optional: false, nullable: false },
						reviewId: { type: 'string', optional: false, nullable: false },
						review: { type: 'string', optional: false, nullable: false },
						spoiler: { type: 'boolean', optional: false, nullable: false },
						updatedAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { category: { type: 'string', maxLength: 40, pattern: '^[^\\u0000]*$' } },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, users: UserEntityService, @Inject(DI.meta) settings: MiMeta) {
		super(meta, paramDef, async (ps, me) => {
			// One shared snapshot for the hot list and review previews.
			const [result] = await db.query<{ hot: string[]; season: string[]; fresh: string[]; daily: string[];
				categories: { id: string; count: number }[];
				reviews: (Pick<MiWorkRating, 'userId' | 'score' | 'spoiler' | 'review' | 'reviewId'> & {
				primary_id: string; reviewedAt: string;
			})[] }[]>(latestVotes('category') + `,
				recent AS (
					${hotWorks} LIMIT 5
				), catalogue AS (
					SELECT id, category, parent, featured, position, "releaseDate" AS day, cover <> '' AS illustrated
					FROM community_work WHERE visible AND "matchState" IN ('single', 'separate')
				), counts AS (
					SELECT id, count(*)::int AS count FROM (
						SELECT category AS id FROM catalogue UNION ALL
						SELECT parent FROM catalogue WHERE parent <> '' AND parent <> category
					) groups GROUP BY id
				), pool AS (
					SELECT *, (now() AT TIME ZONE 'Asia/Shanghai')::date AS today FROM catalogue
					WHERE ($1::varchar IS NULL OR category = $1 OR parent = $1)
						AND id NOT IN (SELECT primary_id FROM recent)
				), seasonal AS (
					SELECT *, row_number() OVER (PARTITION BY category ORDER BY featured DESC, position, illustrated DESC, day DESC, id) AS slot
					FROM pool WHERE featured OR day BETWEEN to_char(date_trunc('quarter', today), 'YYYY-MM-DD') AND to_char(today, 'YYYY-MM-DD')
				), picks AS (
					SELECT id FROM seasonal
					ORDER BY featured DESC, slot, position, illustrated DESC, day DESC, id
					LIMIT (SELECT LEAST(3, GREATEST(count(*) FILTER (WHERE featured OR day < to_char(today - 89, 'YYYY-MM-DD')), count(*) / 2)) FROM seasonal)
				), releases AS (
					SELECT id FROM pool WHERE id NOT IN (SELECT id FROM picks)
						AND day BETWEEN to_char(today - 89, 'YYYY-MM-DD') AND to_char(today, 'YYYY-MM-DD')
					ORDER BY day DESC, illustrated DESC, id LIMIT 5
				), rotation AS (
					SELECT id, illustrated, md5(id::text || today::text) AS seed,
						row_number() OVER (PARTITION BY category ORDER BY illustrated DESC, md5(id::text || today::text)) AS slot
					FROM pool WHERE NOT EXISTS (SELECT 1 FROM recent)
						AND id NOT IN (SELECT id FROM picks UNION ALL SELECT id FROM releases)
				), previews AS (
					SELECT primary_id, "userId", "reviewId", score, spoiler, "reviewedAt", CASE WHEN spoiler THEN '' ELSE review END AS review
					FROM latest r WHERE review <> '' ${reviewAccess}
					ORDER BY "reviewedAt" DESC, "userId", primary_id LIMIT 4
				)
				SELECT ARRAY(SELECT primary_id FROM recent) AS hot,
					ARRAY(SELECT id FROM picks) AS season, ARRAY(SELECT id FROM releases) AS fresh,
					ARRAY(SELECT id FROM rotation ORDER BY slot, illustrated DESC, seed LIMIT 5) AS daily,
					ARRAY(SELECT row_to_json(counts) FROM counts) AS categories,
					ARRAY(SELECT row_to_json(previews) FROM previews) AS reviews`,
			[ps.category || null, me?.id ?? null, settings.ugcVisibilityForVisitor]);
			const { hot, season, fresh, daily, categories, reviews: rows } = result;
			const works = await db.manager.findBy(MiCommunityWork, {
				id: In([...hot, ...season, ...fresh, ...daily, ...rows.map(row => row.primary_id)]), visible: true, matchState: In(['single', 'separate']),
			});
			const scored = await scoreWorks(db.manager, works);
			const authors = await users.packMany([...new Set(rows.map(row => row.userId))], me, { schema: 'UserLite' });
			const reviews = rows.flatMap(row => {
				const work = scored.find(item => item.id === row.primary_id);
				const user = authors.find(item => item.id === row.userId);
				return work && user ? [{
					work, user, reviewId: row.reviewId, score: row.score, review: row.review, spoiler: row.spoiler, updatedAt: new Date(row.reviewedAt).toISOString(),
				}] : [];
			});
			const collect = (ids: string[]) => ids.flatMap(id => scored.filter(work => work.id === id));
			return { hot: collect(hot), season: collect(season), fresh: collect(fresh), daily: collect(daily), categories, reviews };
		});
	}
}
