/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MiMeta } from '@/models/Meta.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { interactions, latest, reviewAccess, workIdParam, missingWork, workGroup } from '@/misc/work-ratings.js';
import type { MiWorkRating } from '@/models/WorkRating.js';

const number = { type: 'number', optional: false, nullable: false } as const;
const text = { type: 'string', optional: false, nullable: false } as const;

// Only signed-in first-party viewers can query their follow graph. Anonymous
// votes and private library states never identify a member to their followers.
const followed = `EXISTS (SELECT 1 FROM following f WHERE f."followerId" = $2 AND f."followeeId" = r."userId")`;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	errors: { missingWork },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			followingReviews: number, followingVotes: number, followingAverage: number,
			count: number, average: number, distribution: { type: 'array', optional: false, nullable: false, items: number },
			reviews: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						user: { type: 'object', ref: 'UserLite', optional: false, nullable: false },
						reviewId: text, likes: number, replies: number, liked: { type: 'boolean', optional: false, nullable: false },
						score: number, review: text, spoiler: { type: 'boolean', optional: false, nullable: false },
						updatedAt: { ...text, format: 'date-time' },
					},
				},
			},
			more: { type: 'boolean', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: workIdParam,
		sort: { type: 'string', enum: ['latest', 'hot', 'following'], default: 'latest' },
		reviewId: workIdParam,
		reviewUserId: { type: 'string', format: 'misskey:id' },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: ['workId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, users: UserEntityService, @Inject(DI.meta) settings: MiMeta) {
		super(meta, paramDef, async (ps, me, token) => {
			const ids = await workGroup(db.manager, ps.workId);
			if (!ids) throw new ApiError(meta.errors.missingWork);
			const viewer = token ? null : me?.id ?? null;
			const groups = await db.query<{ score: number; votes: number; friends: number }[]>(latest + `
				SELECT score, COUNT(*)::int AS votes,
					COUNT(*) FILTER (WHERE review <> '' AND ${followed} ${reviewAccess})::int AS friends
				FROM latest r GROUP BY score`, [ids, viewer, settings.ugcVisibilityForVisitor]);
			const distribution = [0, 0, 0, 0, 0];
			let count = 0;
			let sum = 0;
			let followingReviews = 0;
			let followingVotes = 0;
			let followingSum = 0;
			for (const group of groups) {
				followingReviews += group.friends;
				if (!group.score) continue;
				followingVotes += group.friends;
				followingSum += group.score * group.friends;
				distribution[Math.ceil(group.score / 2) - 1] += group.votes;
				count += group.votes;
				sum += group.score * group.votes;
			}
			const followingAverage = followingVotes ? Math.round(followingSum * 10 / followingVotes) / 10 : 0;
			const rows = await db.query<(MiWorkRating & { likes: number; replies: number; liked: boolean })[]>(latest + `,
				stats AS (
					SELECT "reviewId", COUNT(*) FILTER (WHERE kind = 'like')::int AS likes,
						COUNT(*) FILTER (WHERE kind = 'reply')::int AS replies,
						COUNT(DISTINCT "userId") AS participants,
						BOOL_OR("userId" = $8 AND kind = 'like') AS liked
					FROM (${interactions}) i WHERE "reviewId" IN (SELECT "reviewId" FROM latest)
					GROUP BY "reviewId"
				)
				SELECT r.*, COALESCE(likes, 0) AS likes, COALESCE(replies, 0) AS replies, COALESCE(liked, false) AS liked
				FROM latest r LEFT JOIN stats USING ("reviewId") WHERE review <> ''
				${reviewAccess}
				${ps.sort === 'following' ? viewer ? 'AND ' + followed : 'AND false' : ''}
				ORDER BY ("reviewId" = $7) DESC, ("userId" = $5) DESC, CASE WHEN $6 THEN COALESCE(participants, 0) END DESC,
					"reviewedAt" DESC, "userId" LIMIT 21 OFFSET $4`, [ids, me?.id ?? null, settings.ugcVisibilityForVisitor, ps.offset, ps.reviewUserId ?? null, ps.sort === 'hot', ps.reviewId ?? null, viewer]);
			const more = rows.length > 20;
			const page = rows.slice(0, 20);
			const authors = await users.packMany(page.map(row => row.userId), me, { schema: 'UserLite' });
			const byId = new Map(authors.map(user => [user.id, user]));
			const reviews = page.flatMap(({ userId, reviewId, likes, replies, liked, score, review, spoiler, reviewedAt }) => {
				const user = byId.get(userId);
				return user ? [{ user, reviewId, likes, replies, liked, score, review, spoiler, updatedAt: reviewedAt.toISOString() }] : [];
			});
			return { followingReviews, followingVotes, followingAverage, count, average: count ? Math.round(sum * 10 / count) / 10 : 0, distribution, reviews, more };
		});
	}
}
