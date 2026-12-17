/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { communityPeriods } from '@/misc/community-periods.js';

const value = { type: 'integer', nullable: true, optional: false } as const;
const text = { type: 'string', nullable: false, optional: false } as const;
export const meta = {
	tags: ['admin'], requireCredential: true, requireModerator: true, secure: true,
	limit: { duration: 60000, max: 15 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				start: text, end: text, version: text,
				covered: { type: 'boolean', nullable: false, optional: false },
				signups: value, mature: value, activated: value, first: value, answered: value,
				eligible: value, opened: value, read: value, posted: value,
				impressions: value, overlaps: value, hides: value, reports: value, batches: value, authors: value,
				entries: value, shown: value, withdrawn: value, disputes: value,
				filed: value, resolved: value, reviewed: value, changed: value, rated: value, helpful: value,
				minutes: value, sampled: value, valid: value, memo: text, decision: text, revision: value,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object', properties: {}, required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, ids: IdService) {
		super(meta, paramDef, async () => communityPeriods(db, ids, Date.now()));
	}
}
