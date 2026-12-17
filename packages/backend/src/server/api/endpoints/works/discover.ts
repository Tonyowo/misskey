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
			const [result] = await db.query<{ hot: string[]; reviews: (Pick<MiWorkRating, 'userId' | 'score' | 'spoiler' | 'review' | 'reviewId'> & {
				primary_id: string; reviewedAt: string;
			})[] }[]>(latestVotes('category') + `,
				recent AS (
					${hotWorks} LIMIT 5
				), previews AS (
					SELECT primary_id, "userId", "reviewId", score, spoiler, "reviewedAt", CASE WHEN spoiler THEN '' ELSE review END AS review
					FROM latest r WHERE review <> '' ${reviewAccess}
					ORDER BY "reviewedAt" DESC, "userId", primary_id LIMIT 4
				)
				SELECT ARRAY(SELECT primary_id FROM recent) AS hot, ARRAY(SELECT row_to_json(previews) FROM previews) AS reviews`,
			[ps.category || null, me?.id ?? null, settings.ugcVisibilityForVisitor]);
			const { hot, reviews: rows } = result;
			const works = await db.manager.findBy(MiCommunityWork, {
				id: In([...hot, ...rows.map(row => row.primary_id)]), visible: true, matchState: In(['single', 'separate']),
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
			return { hot: hot.flatMap(id => scored.filter(work => work.id === id)), reviews };
		});
	}
}
