/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { AbuseReportService } from '@/core/AbuseReportService.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireModerator: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 60 },
	kind: 'write:admin:resolve-abuse-user-report',
	errors: {
		notReviewable: {
			message: 'This report is not available for independent review.',
			code: 'REPORT_NOT_REVIEWABLE',
			id: 'e18b90cd-34a0-4a70-985a-427ebb0245f4',
			httpStatusCode: 409,
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		reportId: { type: 'string', format: 'misskey:id' },
		resolvedAs: { type: 'string', enum: ['accept', 'reject', null], nullable: true },
		reason: { type: 'string', minLength: 1, maxLength: 1024, pattern: '\\S' },
	},
	required: ['reportId', 'resolvedAs', 'reason'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private abuseReportService: AbuseReportService) {
		super(meta, paramDef, async (ps, me) => {
			const changed = await this.abuseReportService.review(ps.reportId, ps.resolvedAs, ps.reason, me);
			if (!changed) throw new ApiError(meta.errors.notReviewable);
		});
	}
}
