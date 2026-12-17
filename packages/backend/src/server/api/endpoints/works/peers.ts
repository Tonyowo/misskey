/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiMeta } from '@/models/Meta.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { latestVotes, peerVotes, pickedVotes, reviewAccess } from '@/misc/work-ratings.js';

const text = { type: 'string', optional: false, nullable: false } as const;
const work = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: text, title: text, category: text, cover: text, reviewId: text,
		score: { type: 'number', optional: false, nullable: false },
	},
} as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 20 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				user: { type: 'object', ref: 'UserDetailed', optional: false, nullable: false },
				count: { type: 'number', optional: false, nullable: false },
				common: { type: 'array', optional: false, nullable: false, items: work },
				picks: { type: 'array', optional: false, nullable: false, items: work },
			},
		},
	},
} as const;

export const paramDef = { type: 'object', properties: {}, required: [] } as const;

type PickedWork = { id: string; title: string; category: string; cover: string; reviewId: string; score: number };

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, @Inject(DI.meta) settings: MiMeta, users: UserEntityService) {
		super(meta, paramDef, async (_ps, me) => {
			// Resolve aliases and the last score before checking for a public review.
			// Private shelf entries can only suppress suggestions for their owner.
			const rows = await db.query<{ userId: string; count: number; common: PickedWork[]; picks: PickedWork[] }[]>(latestVotes('member') + `,
				mine AS (SELECT primary_id, score, review <> '' AND score >= 8 AS favorite FROM latest),
				shared AS (${peerVotes}),
				matches AS (
					SELECT r."userId", COUNT(*)::int AS count, SUM(abs(r.score - m.score)) AS distance
					FROM shared r JOIN mine m ON m.primary_id = r.primary_id AND m.favorite
					JOIN "user" u ON u.id = r."userId" AND u.host IS NULL AND u."isExplorable" AND NOT u."isLocked" AND u."movedToUri" IS NULL
					WHERE r."userId" <> $2 AND r.review <> '' AND r.score >= 8 ${reviewAccess}
					AND NOT EXISTS (SELECT 1 FROM following f WHERE f."followerId" = $2 AND f."followeeId" = r."userId")
					AND NOT EXISTS (SELECT 1 FROM follow_request f WHERE f."followerId" = $2 AND f."followeeId" = r."userId")
					GROUP BY r."userId" ORDER BY count DESC, distance, r."userId" LIMIT 12
				), selected AS (${pickedVotes}), favorites AS (
					SELECT r."userId", m.favorite, r.score, r."reviewedAt",
						json_build_object('id', w.id, 'title', w.title, 'category', w.category, 'cover', w.cover,
							'reviewId', r."reviewId", 'score', r.score) AS item
					FROM selected r
					JOIN community_work w ON w.id = r.primary_id
					LEFT JOIN mine m ON m.primary_id = r.primary_id
					WHERE r.review <> '' AND r.score >= 8 AND (m.favorite OR m.primary_id IS NULL)
				)
				SELECT p."userId", p.count,
					ARRAY(SELECT item FROM favorites WHERE "userId" = p."userId" AND favorite
						ORDER BY score DESC, "reviewedAt" DESC LIMIT 3) AS common,
					ARRAY(SELECT item FROM favorites WHERE "userId" = p."userId" AND favorite IS NULL
						ORDER BY score DESC, "reviewedAt" DESC LIMIT 2) AS picks
				FROM matches p ORDER BY count DESC, distance, p."userId"`, [me.id, me.id, settings.ugcVisibilityForVisitor]);
			const members = await users.packMany(rows.map(row => row.userId), me, { schema: 'UserDetailed' });
			return rows.flatMap(({ userId, count, common, picks }) => {
				const user = members.find(member => member.id === userId);
				return user ? [{ user, count, common, picks }] : [];
			});
		});
	}
}
