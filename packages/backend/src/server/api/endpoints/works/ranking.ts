/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { MiMeta } from '@/models/Meta.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { minimum, prior, periodVotes } from '@/misc/work-awards.js';
import { hotWorks, latestVotes, scoredWorkSchema, scoreWorks } from '@/misc/work-ratings.js';

const number = { type: 'number', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'object', optional: false, nullable: false,
		properties: {
			minimum: number, prior: number,
			period: { type: 'string', optional: false, nullable: false },
			items: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: { work: scoredWorkSchema, participants: number, weighted: { ...number, nullable: true } },
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		board: { type: 'string', enum: ['top', 'hot', 'month', 'year'], default: 'top' },
		category: { type: 'string', maxLength: 40, pattern: '^[^\\u0000]*$' },
		periodOffset: { type: 'integer', minimum: 0, maximum: 11, default: 0 },
	},
	required: [],
} as const;

const highScores = `, votes AS (
	SELECT primary_id, COUNT(*)::int AS participants, SUM(score) AS total
	FROM latest WHERE score > 0 GROUP BY primary_id
), weighted AS (
	SELECT *, (total + ${prior} * SUM(total) OVER () / SUM(participants) OVER ()) / (participants + ${prior}) AS weight
	FROM votes
)
SELECT primary_id, participants, ROUND(weight, 2)::float8 AS weighted, ROUND(total::numeric / participants, 1)::float8 AS average
FROM weighted WHERE participants >= ${minimum}
ORDER BY weight DESC, participants DESC, primary_id LIMIT 50`;

type Rank = { primary_id: string; participants: number; weighted?: number; average?: number };

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) db: DataSource, @Inject(DI.meta) settings: MiMeta) {
		super(meta, paramDef, async (ps, me) => {
			const category = ps.category || null;
			let period = '';
			let rows: Rank[];
			if (ps.board === 'hot') {
				rows = await db.query<Rank[]>(latestVotes('category') + hotWorks + ' LIMIT 50',
					[category, me?.id ?? null, settings.ugcVisibilityForVisitor]);
			} else if (ps.board === 'top') {
				rows = await db.query<Rank[]>(latestVotes('category') + highScores, [category]);
			} else {
				const offset = 8 * 3600000;
				const now = new Date(Date.now() + offset);
				const annual = ps.board === 'year';
				const year = now.getUTCFullYear() - (annual ? ps.periodOffset : 0);
				const month = annual ? 0 : now.getUTCMonth() - ps.periodOffset;
				const start = Date.UTC(year, month, 1);
				const end = Date.UTC(year, month + (annual ? 12 : 1), 1);
				period = new Date(start).toISOString().slice(0, annual ? 4 : 7);
				rows = await db.query<Rank[]>(periodVotes + highScores, [category, new Date(start - offset), new Date(end - offset)]);
			}
			const works = await db.manager.findBy(MiCommunityWork, {
				id: In(rows.map(row => row.primary_id)), visible: true, matchState: In(['single', 'separate']),
			});
			const scored = ps.board === 'hot' ? await scoreWorks(db.manager, works) : [];
			const items = rows.flatMap(row => {
				const source = works.find(work => work.id === row.primary_id);
				const work = row.average != null && source ? { ...source, average: row.average, count: row.participants }
					: scored.find(item => item.id === row.primary_id);
				return work ? [{ work, participants: row.participants, weighted: row.weighted ?? null }] : [];
			});
			return { minimum, prior, period, items };
		});
	}
}
