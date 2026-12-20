/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityPerson } from '@/models/CommunityPerson.js';
import { findPersonWorks } from '@/misc/work-person-works.js';
import { normalizePersonTerm } from '@/misc/work-people.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

const text = { type: 'string', optional: false, nullable: false } as const;

export const meta = {
	tags: ['works'],
	requireCredential: false,
	limit: { duration: 60000, max: 60 },
	res: {
		type: 'array', optional: false, nullable: false,
		items: {
			type: 'object', optional: false, nullable: false,
			properties: {
				key: text, name: text, image: text,
				jobs: { type: 'array', optional: false, nullable: false, items: text },
				workId: text, workTitle: text,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^\\u0000]*$' },
		limit: { type: 'integer', minimum: 1, maximum: 24, default: 8 },
	},
	required: ['query'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(@Inject(DI.db) private db: DataSource) {
		super(meta, paramDef, async (ps) => {
			const term = normalizePersonTerm(ps.query);
			if (!term) return [];
			const escaped = sqlLikeEscape(term);
			const rows = await this.db.getRepository(MiCommunityPerson).createQueryBuilder('person')
				.where('person.searchText LIKE :term', { term: '%' + escaped + '%' })
				.orderBy('CASE WHEN person.searchText LIKE :prefix THEN 0 ELSE 1 END', 'ASC')
				.addOrderBy('person.name', 'ASC').addOrderBy('person.key', 'ASC')
				.setParameters({ prefix: escaped + '%' })
				.limit(Math.min(ps.limit * 3, 72)).getMany();
			const result: { key: string; name: string; image: string; jobs: string[]; workId: string; workTitle: string }[] = [];
			for (const row of rows) {
				const associations = await findPersonWorks(this.db, row.key, { limit: 1 });
				const work = associations.works[0];
				if (!work) continue;
				result.push({
					key: row.key,
					name: row.name || associations.identity?.name || '',
					image: row.image || associations.identity?.image || '',
					jobs: associations.jobs, workId: work.id, workTitle: work.title,
				});
				if (result.length >= ps.limit) break;
			}
			return result;
		});
	}
}
