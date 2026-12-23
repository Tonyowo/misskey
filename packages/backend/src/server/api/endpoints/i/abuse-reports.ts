/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { AbuseUserReportsRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';

export const meta = {
	tags: ['account'],
	requireCredential: true,
	secure: true,
	description: 'List the current account’s own reports and their latest outcomes.',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				id: { type: 'string', format: 'id', optional: false, nullable: false },
				createdAt: { type: 'string', format: 'date-time', optional: false, nullable: false },
				comment: { type: 'string', optional: false, nullable: false },
				helpful: { type: 'boolean', optional: false, nullable: true },
				resolved: { type: 'boolean', optional: false, nullable: false },
				resolvedAs: { type: 'string', enum: ['accept', 'reject'], optional: false, nullable: true },
				resolvedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
				reviewedAt: { type: 'string', format: 'date-time', optional: false, nullable: true },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		reportId: { type: 'string', format: 'misskey:id' },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
		untilId: { type: 'string', format: 'misskey:id' },
		sinceId: { type: 'string', format: 'misskey:id' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.abuseUserReportsRepository)
		private reports: AbuseUserReportsRepository,
		private queryService: QueryService,
		private idService: IdService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const query = this.queryService.makePaginationQuery(this.reports.createQueryBuilder('report'), ps.sinceId, ps.untilId);
			if (ps.reportId) query.andWhere('report.id = :id', { id: ps.reportId });
			const reports = await query.andWhere('report.reporterId = :me', { me: me.id })
				.select(['report.id', 'report.comment', 'report.resolved', 'report.resolvedAs', 'report.resolvedAt', 'report.reviewedAt', 'report.helpful'])
				.limit(ps.limit).getMany();

			// The moderator serializer includes private notes and staff identities.
			return reports.map(report => ({
				id: report.id,
				createdAt: this.idService.parse(report.id).date.toISOString(),
				comment: report.comment,
				resolved: report.resolved,
				helpful: report.helpful ?? null,
				resolvedAs: report.resolved ? report.resolvedAs : null,
				resolvedAt: report.resolvedAt?.toISOString() ?? null,
				reviewedAt: report.reviewedAt?.toISOString() ?? null,
			}));
		});
	}
}
