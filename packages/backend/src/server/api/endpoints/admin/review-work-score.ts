/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';
import { workIdParam } from '@/misc/work-ratings.js';
import { MiWorkScoreEvent } from '@/models/WorkScoreEvent.js';
import { MiWorkScoreDecision } from '@/models/WorkScoreDecision.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'write:admin:meta',
	errors: {
		conflict: { message: 'Score decision unavailable or changed.', code: 'SCORE_DECISION_CONFLICT', id: '172ea497-d358-4789-95f0-6d64318f57fe' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		eventId: workIdParam,
		expected: { type: 'integer', minimum: 0 },
		excluded: { type: 'boolean' },
		reason: { type: 'string', minLength: 1, maxLength: 300, pattern: '^[^\\u0000]*$' },
	},
	required: ['eventId', 'expected', 'excluded', 'reason'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => db.transaction(async manager => {
			const event = await manager.findOne(MiWorkScoreEvent, { where: { id: ps.eventId }, lock: { mode: 'pessimistic_write' } });
			const reason = ps.reason.trim();
			if (!event?.score || !reason || event.userId === me.id) throw new ApiError(meta.errors.conflict);
			const repo = manager.getRepository(MiWorkScoreDecision);
			const last = await repo.findOne({ where: { eventId: event.id }, order: { id: 'DESC' } });
			if ((last?.id ?? 0) !== ps.expected || last?.excluded === ps.excluded) throw new ApiError(meta.errors.conflict);
			await repo.insert({ eventId: event.id, adminId: me.id, reason, createdAt: new Date(), excluded: ps.excluded });
		}));
	}
}
