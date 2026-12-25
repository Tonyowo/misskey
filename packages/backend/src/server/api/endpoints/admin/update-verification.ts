/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiUser } from '@/models/User.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	errors: {
		conflict: {
			message: 'User unavailable or verification changed.',
			code: 'VERIFICATION_CHANGED',
			id: '1b0d1509-97a6-4e95-92c3-1cbc757bafca',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		userId: { type: 'string', format: 'misskey:id' },
		revision: { type: 'string', nullable: true, maxLength: 36 },
		kind: { type: 'string', enum: ['personal', 'organization', 'official', 'revoke'] },
		canPublishSubtitles: { type: 'boolean' },
		description: { type: 'string', maxLength: 60, pattern: '^[^\\u0000-\\u001f\\u007f]*$' },
	},
	required: ['userId', 'revision', 'kind', 'description'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) db: DataSource,
		logs: ModerationLogService,
		events: GlobalEventService,
		users: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const user = await db.transaction(async manager => {
				const target = await manager.findOne(MiUser, { where: { id: ps.userId }, lock: { mode: 'pessimistic_write' } });
				const description = ps.description.trim();
				if (!target || target.host !== null || target.isDeleted || (target.verification?.revision ?? null) !== ps.revision ||
					(ps.kind === 'revoke' ? !target.verification?.kind : !description || target.isSuspended)) {
					throw new ApiError(meta.errors.conflict);
				}
				const canPublishSubtitles = (ps.kind === 'personal' || ps.kind === 'organization') &&
					(ps.canPublishSubtitles ?? (ps.kind === target.verification?.kind && target.verification.canPublishSubtitles === true));
				const verification = ps.kind === 'revoke' ? { kind: null, description: '', revision: randomUUID() } : { kind: ps.kind, description, canPublishSubtitles, revision: randomUUID() };
				await manager.update(MiUser, target.id, { verification });
				await logs.log(me, 'updateVerification', {
					userId: target.id, userUsername: target.username, userHost: null,
					before: target.verification?.kind ? target.verification.kind + ' · ' + target.verification.description + (target.verification.canPublishSubtitles ? ' · subtitles' : '') : null,
					after: verification?.kind ? verification.kind + ' · ' + verification.description + (canPublishSubtitles ? ' · subtitles' : '') : null,
				}, manager);
				return target;
			});
			events.publishInternalEvent('localUserUpdated', { id: user.id });
			events.publishMainStream(user.id, 'meUpdated', await users.pack(user.id, user, { schema: 'MeDetailed' }));
		});
	}
}
