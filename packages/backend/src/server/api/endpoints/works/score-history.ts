/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { DI } from '@/di-symbols.js';
import { MiWorkScoreEvent } from '@/models/WorkScoreEvent.js';
import { missingWork, workGroup, workIdParam } from '@/misc/work-ratings.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	errors: { missingWork },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				score: { type: 'number', optional: false, nullable: false },
				baseline: { type: 'boolean', optional: false, nullable: false },
				createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { workId: workIdParam },
	required: ['workId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me) => {
			const ids = await workGroup(db.manager, ps.workId);
			if (!ids) throw new ApiError(meta.errors.missingWork);
			const events = await db.manager.find(MiWorkScoreEvent, {
				where: { workId: In(ids), userId: me.id },
				order: { createdAt: 'DESC', id: 'DESC' }, take: 20,
			});
			return events.map(({ score, baseline, createdAt }) => ({ score, baseline, createdAt: createdAt.toISOString() }));
		});
	}
}
