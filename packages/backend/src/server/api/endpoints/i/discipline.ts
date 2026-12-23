/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { MiDiscipline } from '@/models/Discipline.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { disciplineResponse, history } from '@/server/api/discipline.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 60 },
	errors: {
		conflict: {
			message: 'Action unavailable or record changed.',
			code: 'DISCIPLINE_CONFLICT',
			id: '7301f3e7-f4af-4be1-99f4-25a27b567a33',
			httpStatusCode: 409,
		},
	},
	res: disciplineResponse,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		untilId: { type: 'string', format: 'misskey:id' },
		recordId: { type: 'string', format: 'misskey:id' },
		reason: { type: 'string', minLength: 1, maxLength: 500, pattern: '^[^\\u0000]*$' },
		action: { type: 'string', enum: ['list', 'appeal'] },
	},
	required: ['action'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			if (ps.action === 'appeal') {
				const reason = ps.reason?.trim();
				if (!ps.recordId || !reason) throw new ApiError(meta.errors.conflict);
				const change = await db.createQueryBuilder().update(MiDiscipline)
					.set({ appeal: reason, appealedAt: new Date() })
					.where({ id: ps.recordId, userId: me.id })
					.andWhere('"appealedAt" IS NULL AND "revokedAt" IS NULL')
					.execute();
				if (change.affected !== 1) throw new ApiError(meta.errors.conflict);
			}
			return history(db.manager, me.id, undefined, ps.untilId);
		});
	}
}
