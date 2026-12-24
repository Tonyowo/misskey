/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { awardBallots, awardWindow, minimum, nominees } from '@/misc/work-awards.js';
import { scoredWorkSchema } from '@/misc/work-ratings.js';

const number = { type: 'number', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			year: number, currentYear: number, minimum: number,
			phase: { type: 'string', enum: ['nomination', 'vote', 'count', 'result'], optional: false, nullable: false },
			ballots: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						category: { type: 'string', optional: false, nullable: false },
						workId: { type: 'string', optional: false, nullable: false },
					},
				},
			},
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						work: scoredWorkSchema,
						category: { type: 'string', optional: false, nullable: false },
						mine: { type: 'boolean', optional: false, nullable: false },
						votes: { ...number, nullable: true },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { year: { type: 'integer', minimum: 2026, maximum: 9999 } },
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource) {
		super(meta, paramDef, async (ps, me, token) => db.transaction('REPEATABLE READ', async manager => {
			const now = Date.now();
			const currentYear = awardWindow(now).year;
			const window = awardWindow(now, Math.min(ps.year ?? currentYear, currentYear));
			const ballots = me && !token ? await manager.query<{ category: string; workId: string }[]>(awardBallots +
				' SELECT category, "workId" FROM ballots', [window.year, me.id]) : [];
			// Retain personal ballot receipts, but do not calculate nominees or publish a result.
			if (window.cancelled) return { year: window.year, currentYear, minimum, ballots, phase: window.phase, items: [] };
			const rows = await nominees(manager, window);
			const works = new Map((await manager.findBy(MiCommunityWork, { id: In(rows.map(row => row.id)) })).map(work => [work.id, work]));
			const votes = await manager.query<{ id: string; category: string; mine: boolean; votes: number }[]>(awardBallots + `
				SELECT CASE WHEN s."matchState" = 'linked' THEN s."matchId" ELSE s.id END AS id, v.category,
					COALESCE(bool_or(v."userId" = $3), false) AS mine, COUNT(*)::int AS votes
				FROM ballots v JOIN "user" u ON u.id = v."userId"
				JOIN community_work s ON s.id = v."workId" AND s.visible AND s."matchState" <> 'pending'
				WHERE NOT u."isDeleted" AND NOT u."isSuspended" AND NOT u."isBot"
					AND ($4 OR v."userId" = $3)
				GROUP BY 1, 2`, [window.year, window.phase === 'result' ? null : me?.id ?? '', token ? null : me?.id ?? null, window.phase === 'result']);
			const tally = new Map(votes.map(row => [row.id + row.category, row]));
			const items = rows.map(row => {
				const valid = tally.get(row.id + row.category);
				return {
					work: { ...works.get(row.id)!, average: row.average, count: row.count },
					category: row.category, mine: valid?.mine ?? false,
					votes: window.phase === 'result' ? valid?.votes ?? 0 : null,
				};
			});
			return { year: window.year, currentYear, minimum, ballots, phase: window.phase, items };
		}));
	}
}
