/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { workRevision } from '@/misc/community-works.js';
import { MiCommunityWork, workFields } from '@/models/CommunityWork.js';
import { communityWorkSchema } from '@/models/json-schema/community-work.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

const states = ['pending', 'linked', 'separate', 'single'] as const;

export const meta = {
	tags: ['works'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'read:admin:meta',
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				work: communityWorkSchema,
				revision: { type: 'string', optional: false, nullable: false },
				lockedFields: { type: 'array', optional: false, nullable: false, items: { type: 'string', enum: workFields } },
				hidden: { type: 'boolean', optional: false, nullable: false },
				target: { ...communityWorkSchema, nullable: true },
				state: { type: 'string', enum: states, optional: false, nullable: false },
				explicit: { type: 'boolean', optional: false, nullable: false },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		state: { type: 'string', enum: states },
		query: { type: 'string', maxLength: 120, pattern: '^[^\\u0000]*$' },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
		hidden: { type: 'boolean', default: false },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
	},
	required: ['state'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const query = this.db.getRepository(MiCommunityWork).createQueryBuilder('w')
				.leftJoinAndMapOne('w.target', MiCommunityWork, 't', 't.id = w.matchId')
				.addSelect(['w.bangumiRef', 't.bangumiRef', 'w.visible', 'w.matchState', 'w.matchId',
					'w.adminHidden', 'w.sourceBlocked', 'w.lockedFields'])
				.where('w.sourceUrl IS NOT NULL');
			if (ps.hidden) query.andWhere('w.adminHidden = true');
			else query.andWhere('w.matchState = :state AND w.visible = true', { state: ps.state });
			if (ps.query?.trim()) query.andWhere('(w.searchText LIKE :term OR t.searchText LIKE :term)', {
				term: '%' + sqlLikeEscape(ps.query.trim().normalize('NFKC').toLowerCase()) + '%',
			});
			const rows = await query.orderBy('w.id', 'ASC').offset(ps.offset).limit(ps.limit).getMany();
			return rows.map((work: MiCommunityWork & { target?: MiCommunityWork }) => {
				const { target, lockedFields, matchState, adminHidden, ...entry } = work;
				const explicit = !!target && (entry.bangumiRef != null && entry.bangumiRef === target.sourceUrl || target.bangumiRef === entry.sourceUrl);
				return { work: entry, target: target ?? null, state: matchState, explicit, hidden: adminHidden, lockedFields, revision: workRevision(work) };
			});
		});
	}
}
