/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { workQuery } from '@/misc/work-query.js';
import { catalogueCategory } from '@/misc/work-catalogue.js';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { MiCommunityWork } from '@/models/CommunityWork.js';
import { scoredWorkSchema, scoreWorks } from '@/misc/work-ratings.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';

export const meta = {
	tags: ['works'],
	requireCredential: false,
	res: { type: 'array', optional: false, nullable: false, items: scoredWorkSchema },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', pattern: '^[^\\u0000]*$', maxLength: 120 },
		category: { type: 'string', pattern: '^[^\\u0000]*$', maxLength: 40 },
		featured: { type: 'boolean' },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 24 },
		offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
	) {
		super(meta, paramDef, async (ps) => {
			const query = this.db.getRepository(MiCommunityWork).createQueryBuilder('work')
				.where("work.visible = true AND work.matchState IN ('single', 'separate')")
				.andWhere(`${catalogueCategory('work')} IS NOT NULL`);
			const { title: term, words, year } = workQuery(ps.query ?? '');
			if (term) {
				for (const [i, word] of words.entries()) {
					const key = 'term' + i;
					const linked = query.subQuery().select('1').from(MiCommunityWork, 'alt')
						.where("alt.matchId = work.id AND alt.matchState = 'linked' AND alt.visible = true")
						.andWhere(`(alt.searchText LIKE :${key} OR alt.castSearch LIKE :${key})`).getQuery();
					query.andWhere(`(work.searchText LIKE :${key} OR work.castSearch LIKE :${key} OR EXISTS ${linked})`, { [key]: '%' + sqlLikeEscape(word) + '%' });
				}
				// A number can also be part of the title, e.g. Blade Runner 2049.
				if (year) query.andWhere('(work.year = :year OR work.title LIKE :number OR work.aliases LIKE :number)', { year, number: '%' + year + '%' });
				query.addSelect(`CASE WHEN LOWER(work.title) = :exact OR work.tag = :exact THEN 0
					WHEN LOWER(work.title) LIKE :prefix THEN 1 WHEN LOWER(work.title) LIKE :contains THEN 2 ELSE 3 END`, 'match_rank')
					.setParameters({ exact: term, prefix: sqlLikeEscape(term) + '%', contains: '%' + sqlLikeEscape(term) + '%' })
					.orderBy('match_rank', 'ASC');
			}
			if (ps.category) query.andWhere(`${catalogueCategory('work')} = :category`, { category: ps.category });
			if (ps.featured != null) query.andWhere('work.featured = :featured', { featured: ps.featured });

			const works = await query.addOrderBy('work.position', 'ASC').addOrderBy('work.id', 'ASC')
				.offset(ps.offset).limit(ps.limit).getMany();
			return scoreWorks(this.db.manager, works);
		});
	}
}
