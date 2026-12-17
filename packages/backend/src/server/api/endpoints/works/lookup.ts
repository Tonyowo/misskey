/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { WorkSyncService } from '@/core/WorkSyncService.js';
import { providers } from '@/models/WorkSync.js';

const string = { type: 'string', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	secure: true,
	limit: { duration: 60000, max: 12 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				ticket: string, workId: { ...string, nullable: true }, title: string, aliases: string, category: string, mediaInfo: string,
				year: { type: 'number', optional: false, nullable: false }, cover: string, categoryName: string,
			},
		},
	},
	errors: {
		unavailable: {
			message: 'Work source unavailable.',
			code: 'WORK_SOURCE_UNAVAILABLE',
			id: 'b7e9605b-34ca-481d-947b-945d932fa8bb',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		provider: { type: 'string', enum: providers },
		query: { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^\\u0000]*$' },
		category: { type: 'string', maxLength: 40 },
	},
	required: ['provider', 'query'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private service: WorkSyncService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const results = await this.service.lookup(me.id, ps.provider, ps.query.trim(), ps.category).catch(() => null);
			if (!results) throw new ApiError(meta.errors.unavailable);
			return results;
		});
	}
}
