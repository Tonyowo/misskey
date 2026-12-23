/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { AbuseUserReportsRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireModerator: true,
	limit: { duration: 60000, max: 60 },
	kind: 'read:admin:abuse-user-reports',
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			unresolved: { type: 'integer', optional: false, nullable: false },
			reviewable: { type: 'integer', optional: false, nullable: false },
			resolved: { type: 'integer', optional: false, nullable: false },
			averageSeconds: { type: 'number', optional: false, nullable: true },
			reviewed: { type: 'integer', optional: false, nullable: false },
			changed: { type: 'integer', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.abuseUserReportsRepository)
		private reports: AbuseUserReportsRepository,
	) {
		super(meta, paramDef, async (_ps, me) => {
			// Queue sizes are current. Use the timestamp of each action for its own 30-day window.
			const since = new Date(Date.now() - 30 * 86400000);
			const stats = await this.reports.createQueryBuilder('report')
				.select('COUNT(*) FILTER (WHERE NOT report.resolved)', 'unresolved')
				.addSelect('COUNT(*) FILTER (WHERE report.resolved AND report.resolvedAt IS NOT NULL AND report.reviewedAt IS NULL AND report.assigneeId IS DISTINCT FROM :me)', 'reviewable')
				.addSelect('COUNT(*) FILTER (WHERE report.resolvedAt >= :since)', 'resolved')
				.addSelect('AVG(report.resolutionSeconds) FILTER (WHERE report.resolvedAt >= :since)', 'average')
				.addSelect('COUNT(*) FILTER (WHERE report.reviewedAt >= :since)', 'reviewed')
				.addSelect('COUNT(*) FILTER (WHERE report.reviewedAt >= :since AND report.initialResolvedAs IS DISTINCT FROM report.resolvedAs)', 'changed')
				.where('report.targetUserId IS DISTINCT FROM :actor AND report.reporterId IS DISTINCT FROM :actor')
				.setParameters({ actor: me.id, me: me.id, since })
				.getRawOne<Record<string, string | null>>();

			return {
				unresolved: Number(stats?.unresolved ?? 0),
				reviewable: Number(stats?.reviewable ?? 0),
				resolved: Number(stats?.resolved ?? 0),
				averageSeconds: stats?.average == null ? null : Math.round(Number(stats.average)),
				reviewed: Number(stats?.reviewed ?? 0),
				changed: Number(stats?.changed ?? 0),
			};
		});
	}
}
