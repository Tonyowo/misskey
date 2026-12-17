/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { MiMeta } from '@/models/Meta.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { interactions, visibleReview, workIdParam, missingWork } from '@/misc/work-ratings.js';
import type { MiWorkInteraction } from '@/models/WorkInteraction.js';

export const meta = {
	tags: ['works'],
	requireCredential: false,
	errors: { missingWork },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				id: { type: 'string', optional: false, nullable: false },
				user: { type: 'object', ref: 'UserLite', optional: false, nullable: false },
				body: { type: 'string', optional: false, nullable: false },
				spoiler: { type: 'boolean', optional: false, nullable: false },
				createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: workIdParam, reviewId: workIdParam,
		replyId: workIdParam,
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: ['workId', 'reviewId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, users: UserEntityService, @Inject(DI.meta) settings: MiMeta) {
		super(meta, paramDef, async (ps, me) => {
			const viewer = me?.id ?? null;
			const policy = settings.ugcVisibilityForVisitor;
			const review = await visibleReview(db.manager, ps.workId, ps.reviewId, viewer, policy);
			if (!review) throw new ApiError(meta.errors.missingWork);
			const rows = await db.query<MiWorkInteraction[]>(interactions + `
				AND r."reviewId" = $1 AND kind = 'reply' ORDER BY (id = $5) DESC, "createdAt" DESC, id LIMIT 20 OFFSET $4`,
			[ps.reviewId, viewer, policy, ps.offset, ps.replyId ?? null]);
			const authors = await users.packMany([...new Set(rows.map(row => row.userId))], me, { schema: 'UserLite' });
			return rows.flatMap(row => {
				const user = authors.find(item => item.id === row.userId);
				return user ? [{ user, id: row.id, body: row.body, spoiler: review.spoiler || row.spoiler, createdAt: row.createdAt.toISOString() }] : [];
			});
		});
	}
}
