/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { AbuseUserReportsRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AbuseReportService } from '@/core/AbuseReportService.js';

export const meta = {
	tags: ['admin'],

	requireCredential: true,
	requireModerator: true,
	prohibitMoved: true,
	limit: { duration: 60000, max: 60 },
	kind: 'write:admin:resolve-abuse-user-report',

	errors: {
		alreadyResolved: {
			message: 'This report was already resolved.',
			code: 'ALREADY_RESOLVED',
			id: 'cd45d1fe-03cc-4a8c-a4cc-b41420c15e63',
			httpStatusCode: 409,
		},
		noSuchAbuseReport: {
			message: 'No such abuse report.',
			code: 'NO_SUCH_ABUSE_REPORT',
			id: 'ac3794dd-2ce4-d878-e546-73c60c06b398',
			kind: 'server',
			httpStatusCode: 404,
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		reason: { type: 'string', maxLength: 1024 },
		reportId: { type: 'string', format: 'misskey:id' },
		resolvedAs: { type: 'string', enum: ['accept', 'reject', null], nullable: true },
	},
	required: ['reportId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.abuseUserReportsRepository)
		private abuseUserReportsRepository: AbuseUserReportsRepository,
		private abuseReportService: AbuseReportService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const report = await this.abuseUserReportsRepository.findOneBy({ id: ps.reportId });
			if (!report || report.targetUserId === me.id || report.reporterId === me.id) {
				throw new ApiError(meta.errors.noSuchAbuseReport);
			}

			const count = await this.abuseReportService.resolve([{
				reportId: report.id, resolvedAs: ps.resolvedAs ?? null, reason: ps.reason,
			}], me);
			if (!count) throw new ApiError(meta.errors.alreadyResolved);
		});
	}
}
