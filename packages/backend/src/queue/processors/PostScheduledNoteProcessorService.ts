/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DelayedError } from 'bullmq';
import { restricted } from '@/misc/discipline.js';
import { DI } from '@/di-symbols.js';
import type { NoteDraftsRepository } from '@/models/_.js';
import type Logger from '@/logger.js';
import { NotificationService } from '@/core/NotificationService.js';
import { bindThis } from '@/decorators.js';
import { NoteCreateService, PublishingCooldown } from '@/core/NoteCreateService.js';
import { QueueLoggerService } from '../QueueLoggerService.js';
import type * as Bull from 'bullmq';
import type { PostScheduledNoteJobData } from '../types.js';

@Injectable()
export class PostScheduledNoteProcessorService {
	private logger: Logger;

	constructor(
		@Inject(DI.noteDraftsRepository)
		private noteDraftsRepository: NoteDraftsRepository,

		private noteCreateService: NoteCreateService,
		private notificationService: NotificationService,
		private queueLoggerService: QueueLoggerService,
	) {
		this.logger = this.queueLoggerService.logger.createSubLogger('post-scheduled-note');
	}

	@bindThis
	public async process(job: Bull.Job<PostScheduledNoteJobData>): Promise<void> {
		const draft = await this.noteDraftsRepository.findOne({
			where: { id: job.data.noteDraftId },
			relations: { user: true },
		});
		if (draft == null || draft.user == null || draft.scheduledAt == null || !draft.isActuallyScheduled ||
			(job.data.revision != null && job.data.revision !== draft.revision)) {
			return;
		}

		try {
			if (draft.user.isSuspended || await restricted(this.noteDraftsRepository.manager, draft.userId, 'publish')) {
				this.notificationService.createNotification(draft.userId, 'scheduledNotePostFailed', { noteDraftId: draft.id });
				return;
			}
			const note = await this.noteCreateService.fetchAndCreate(draft.user, {
				createdAt: new Date(),
				fileIds: draft.fileIds,
				poll: draft.hasPoll ? {
					choices: draft.pollChoices,
					multiple: draft.pollMultiple,
					expiresAt: draft.pollExpiredAfter ? new Date(Date.now() + draft.pollExpiredAfter) : draft.pollExpiresAt ? new Date(draft.pollExpiresAt) : null,
				} : null,
				text: draft.text ?? null,
				replyId: draft.replyId,
				renoteId: draft.renoteId,
				cw: draft.cw,
				localOnly: draft.localOnly,
				reactionAcceptance: draft.reactionAcceptance,
				visibility: draft.visibility,
				privateAudience: draft.privateAudience,
				visibleUserIds: draft.visibleUserIds,
				channelId: draft.channelId,
			});

			// Posting succeeded. A cleanup failure must not report the post as failed.
			await this.noteDraftsRepository.delete({ id: draft.id, userId: draft.userId, revision: draft.revision })
				.catch(err => this.logger.error(err));

			// await不要
			this.notificationService.createNotification(draft.userId, 'scheduledNotePosted', {
				noteId: note.id,
			});
		} catch (err) {
			if (err instanceof PublishingCooldown) {
				// Keep the same locked job, including across repeated cooldowns and worker restarts.
				try {
					if (job.data.revision == null) await job.updateData({ ...job.data, revision: draft.revision });
					await job.moveToDelayed(Math.max(Date.now() + 1000, err.resetMs + 1000), job.token);
				} catch (queueError) {
					this.notificationService.createNotification(draft.userId, 'scheduledNotePostFailed', { noteDraftId: draft.id });
					throw queueError;
				}
				throw new DelayedError();
			}
			this.notificationService.createNotification(draft.userId, 'scheduledNotePostFailed', {
				noteDraftId: draft.id,
			});
		}
	}
}
