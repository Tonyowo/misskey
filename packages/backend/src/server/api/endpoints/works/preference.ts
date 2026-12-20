/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { catalogueCategory, inCatalogue } from '@/misc/work-catalogue.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { MiWorkPreference } from '@/models/WorkPreference.js';
import { workGroup, workIdParam } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 60 },
	errors: {
		invalid: { message: 'Invalid preference or unavailable target.', code: 'INVALID_WORK_PREFERENCE', id: 'db3c2b68-fd94-4d6d-936d-ced956414e12' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		action: { type: 'string', enum: ['prefer', 'less', 'normal', 'hide', 'restore'] },
		workId: workIdParam,
		category: { type: 'string', minLength: 1, maxLength: 40, pattern: '^[^\\u0000]*$' },
	},
	required: ['action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			const repo = db.getRepository(MiWorkPreference);
			const userId = me.id;
			let key: string;
			if (ps.action === 'hide' || ps.action === 'restore') {
				if (!ps.workId || ps.category) throw new ApiError(meta.errors.invalid);
				if (ps.action === 'restore') {
					// Include offline aliases: their feedback still suppresses the canonical work.
					await db.query(`DELETE FROM work_preference WHERE "userId" = $1 AND key IN (
						SELECT 'work:' || s.id FROM community_work s JOIN community_work w ON w.id = $2
						WHERE CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END =
							CASE WHEN w."matchState" = 'linked' THEN w."matchId" ELSE w.id END
					)`, [userId, ps.workId]);
					return;
				}
				const ids = await workGroup(db.manager, ps.workId);
				if (!ids) throw new ApiError(meta.errors.invalid);
				key = 'work:' + ids[0];
			} else {
				if (!ps.category || !inCatalogue(ps.category) || ps.workId) throw new ApiError(meta.errors.invalid);
				key = 'category:' + ps.category;
				if (ps.action === 'normal') {
					await repo.delete({ userId, key });
					return;
				}
				if (!await db.manager.createQueryBuilder(MiCommunityWork, 'w').where({ visible: true, matchState: In(['single', 'separate']) })
					.andWhere(`${catalogueCategory('w')} = :category`, { category: ps.category }).getExists()) {
					throw new ApiError(meta.errors.invalid);
				}
			}
			// Independent rows keep simultaneous feedback on different works intact.
			await repo.upsert({ userId, key, value: ps.action, updatedAt: new Date() }, ['userId', 'key']);
		});
	}
}
