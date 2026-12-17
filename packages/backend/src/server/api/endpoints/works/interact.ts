/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { MiMeta } from '@/models/Meta.js';
import { MiWorkInteraction } from '@/models/WorkInteraction.js';
import { MiWorkRating } from '@/models/WorkRating.js';
import { NotificationService } from '@/core/NotificationService.js';
import { RoleService } from '@/core/RoleService.js';
import { lockWorkLinks } from '@/core/WorkSyncService.js';
import { visibleReview, workGroup, workIdParam } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 30 },
	errors: {
		unavailable: { message: 'Review or action unavailable.', code: 'REVIEW_UNAVAILABLE', id: 'aa6c7d10-24e5-4655-a101-f87178ba9c0b' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		workId: workIdParam, reviewId: workIdParam,
		action: { type: 'string', enum: ['like', 'unlike', 'reply', 'deleteReply', 'moderate'] },
		replyId: workIdParam,
		body: { type: 'string', maxLength: 500, pattern: '^[^\\u0000]*$' },
		spoiler: { type: 'boolean' },
	},
	required: ['workId', 'reviewId', 'action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) db: DataSource,
		@Inject(DI.meta) settings: MiMeta,
		roles: RoleService,
		notifications: NotificationService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const moderator = (ps.action === 'moderate' || ps.action === 'deleteReply') && await roles.isModerator(me);
			const author = await db.transaction(async manager => {
				await lockWorkLinks(manager);
				const withdrawing = ps.action === 'deleteReply' || ps.action === 'unlike' || ps.action === 'moderate';
				const review = withdrawing ? await manager.findOneBy(MiWorkRating, { reviewId: ps.reviewId })
					: await visibleReview(manager, ps.workId, ps.reviewId, me.id, settings.ugcVisibilityForVisitor);
				if (!review || me.isBot || (withdrawing && review.workId !== ps.workId && !(await workGroup(manager, ps.workId))?.includes(review.workId))) {
					throw new ApiError(meta.errors.unavailable);
				}
				const repo = manager.getRepository(MiWorkInteraction);
				const reviewId = ps.reviewId;
				if (ps.action === 'moderate') {
					if (!moderator) throw new ApiError(meta.errors.unavailable);
					await repo.delete({ reviewId });
					const row = await manager.findOneByOrFail(MiWorkRating, { reviewId });
					if (!row.score && !row.memo && row.status === 'none') await manager.delete(MiWorkRating, { reviewId });
					else await manager.update(MiWorkRating, { reviewId }, {
						reviewId: randomUUID(), version: randomUUID(), review: '', spoiler: false, showcase: false,
					});
					return;
				}
				if (ps.action === 'deleteReply') {
					if (!ps.replyId) throw new ApiError(meta.errors.unavailable);
					const reply = await repo.findOneBy({ id: ps.replyId, kind: 'reply', reviewId });
					if (!reply || (!moderator && reply.userId !== me.id)) throw new ApiError(meta.errors.unavailable);
					// Retain the idempotency key, never the deleted text.
					await repo.update({ id: reply.id }, { active: false, body: '' });
					return;
				}
				const base = { reviewId, userId: me.id, createdAt: new Date(), active: true };
				if (ps.action === 'reply') {
					const body = ps.body?.trim();
					if (!ps.replyId || !body) throw new ApiError(meta.errors.unavailable);
					const previous = await repo.findOneBy({ id: ps.replyId });
					if (previous) {
						if (previous.reviewId === reviewId && previous.userId === me.id && previous.kind === 'reply' && previous.body === body && previous.active) return;
						throw new ApiError(meta.errors.unavailable);
					}
					await repo.insert({ ...base, id: ps.replyId, kind: 'reply', body, spoiler: review.spoiler || !!ps.spoiler });
				} else {
					if (me.id === review.userId) throw new ApiError(meta.errors.unavailable);
					const previous = await repo.findOneBy({ reviewId, userId: me.id, kind: 'like' });
					if (previous) {
						await repo.update({ id: previous.id }, { active: ps.action === 'like' });
						return;
					}
					if (ps.action === 'unlike') return;
					await repo.insert({ ...base, id: randomUUID(), kind: 'like', body: '', spoiler: false });
				}
				return review.userId;
			});
			if (!author || author === me.id) return;
			const workPath = '/works/' + ps.workId + '?review=' + ps.reviewId;
			if (ps.action === 'reply') notifications.createNotification(author, 'workReply', { workPath: workPath + '&reply=' + ps.replyId }, me.id);
			else notifications.createNotification(author, 'workLike', { workPath }, me.id);
		});
	}
}
