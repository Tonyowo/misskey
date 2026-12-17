/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { AbuseUserReportsRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['account'], requireCredential: true, secure: true,
	errors: {
		unavailable: { message: 'Report unavailable or changed.', code: 'REPORT_UNAVAILABLE', id: '5654432d-f94f-48b4-b4d3-4b412b2f4964' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		reportId: { type: 'string', format: 'misskey:id' },
		reviewedAt: { type: 'string', maxLength: 32, nullable: true },
		helpful: { type: 'boolean', nullable: true },
	},
	required: ['reportId', 'reviewedAt', 'helpful'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.abuseUserReportsRepository) reports: AbuseUserReportsRepository) {
		super(meta, paramDef, async (ps, me) => {
			if (ps.reviewedAt !== null && !Number.isFinite(Date.parse(ps.reviewedAt))) throw new ApiError(meta.errors.unavailable);
			const result = await reports.update({
				id: ps.reportId, reporterId: me.id, resolved: true,
				reviewedAt: ps.reviewedAt ? new Date(ps.reviewedAt) : IsNull(),
			}, { helpful: ps.helpful });
			if (!result.affected) throw new ApiError(meta.errors.unavailable);
		});
	}
}
