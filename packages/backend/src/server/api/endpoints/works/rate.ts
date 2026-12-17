/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { MiWorkScoreEvent } from '@/models/WorkScoreEvent.js';
import { MiWorkRating, interestStates } from '@/models/WorkRating.js';
import { lockWorkLinks } from '@/core/WorkSyncService.js';
import { journalFields } from '@/misc/work-journal.js';
import { workIdParam, missingWork, workGroup } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 30 },
	errors: {
		missingWork,
		conflict: {
			message: 'The rating was changed.',
			code: 'RATING_CHANGED',
			id: 'db804ed1-04ed-4d64-9454-fcd67511551f',
		},
	},
	res: {
		type: 'object', optional: false, nullable: false,
		properties: { reviewId: { type: 'string', optional: false, nullable: true }, version: { type: 'string', optional: false, nullable: true } },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: workIdParam,
		version: { ...workIdParam, nullable: true },
		status: { type: 'string', enum: interestStates },
		score: { type: 'integer', minimum: 0, maximum: 10 },
		review: { type: 'string', maxLength: 500, pattern: '^[^\\u0000]*$' },
		spoiler: { type: 'boolean' },
		showcase: { type: 'boolean' },
	},
	required: ['workId', 'version', 'status', 'score', 'review', 'spoiler'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => db.transaction(async manager => {
			await lockWorkLinks(manager);
			const ids = await workGroup(manager, ps.workId);
			if (!ids) throw new ApiError(meta.errors.missingWork);
			const repo = manager.getRepository(MiWorkRating);
			const where = { userId: me.id, workId: In(ids) };
			const [old, ...others] = await repo.find({ where, order: { updatedAt: 'DESC', workId: 'ASC' } });
			if ((old?.version ?? null) !== ps.version) throw new ApiError(meta.errors.conflict);
			const review = ps.review.trim();
			const workId = old?.workId ?? ids[0];
			const removing = !review && !ps.score && ps.status === 'none' && !old?.memo;
			const spoiler = !!review && ps.spoiler;
			const privateEdit = old && !removing && old.score === ps.score && old.review === review && old.spoiler === spoiler;
			// Normal edits must leave threads from the other catalog intact after a split.
			const retiring = removing || !!old?.review && !review || !!old?.score && !ps.score && !review;
			if (retiring && others.length) {
				await repo.delete({ userId: me.id, workId: In(others.map(item => item.workId)) });
				// Removing a public thread must not erase a different edition's private journal.
				for (const other of others) {
					if (!other.memo && !other.startedOn && !other.finishedOn) continue;
					await repo.insert({
						...other, version: randomUUID(), reviewId: randomUUID(), score: 0, review: '', showcase: false, spoiler: false,
					});
				}
			}
			const keep = old && !removing && (!old.review || !!review);
			if (old && !keep) await repo.delete({ userId: me.id, workId });
			const version = randomUUID();
			const updatedAt = new Date();
			// Preserve source ownership on private edits. Retire superseded votes on an explicit replacement.
			if (retiring) {
				for (const other of others) {
					if (other.score) await manager.insert(MiWorkScoreEvent, {
						id: randomUUID(), userId: me.id, workId: other.workId, createdAt: updatedAt, score: 0, baseline: false, retired: true,
					});
				}
			}
			if ((old?.score ?? 0) !== ps.score) {
				await manager.insert(MiWorkScoreEvent, {
					id: version, userId: me.id, workId, createdAt: updatedAt, score: ps.score, baseline: false,
				});
			}
			if (removing) return { version: null, reviewId: null };
			const reviewedAt = old && (privateEdit || (!review && old.score === ps.score)) ? old.reviewedAt : updatedAt;
			const fields = {
				...journalFields(old, ps.status),
				version, updatedAt, reviewedAt, status: ps.status, score: ps.score, review, spoiler,
				showcase: !!review && (ps.showcase ?? old?.showcase ?? false),
			};
			const reviewId = keep ? old.reviewId : randomUUID();
			if (keep) await repo.update({ userId: me.id, workId }, fields);
			else await repo.insert({ userId: me.id, workId, reviewId, ...fields });
			return { version, reviewId: review ? reviewId : null };
		}));
	}
}
