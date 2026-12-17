/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 5 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: { workId: { type: 'string', optional: false, nullable: false } },
	},
	errors: {
		pending: {
			message: 'Work awaiting review.',
			code: 'WORK_REVIEW_PENDING',
			id: '55f4c450-15d2-4c92-a068-15d75ba3c76c',
		},
		expired: {
			message: 'Candidate expired or no longer available.',
			code: 'WORK_CANDIDATE_UNAVAILABLE',
			id: 'd08c720c-713d-4561-897a-917c132fffa1',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		ticket: { type: 'string', pattern: '^[a-f0-9-]{36}$' },
	},
	required: ['ticket'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private service: WorkSyncService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const workId = await this.service.importWork(me.id, ps.ticket).catch(() => null);
			if (workId === 'pending') throw new ApiError(meta.errors.pending);
			if (!workId) throw new ApiError(meta.errors.expired);
			return { workId };
		});
	}
}
