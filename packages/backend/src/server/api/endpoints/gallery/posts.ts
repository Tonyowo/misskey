/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { GalleryPostsRepository } from '@/models/_.js';
import { IdService } from '@/core/IdService.js';
import { QueryService } from '@/core/QueryService.js';
import { GalleryPostEntityService } from '@/core/entities/GalleryPostEntityService.js';
import { DI } from '@/di-symbols.js';
import { creationSchema } from './creation.js';

export const meta = {
	tags: ['gallery'],
	requireCredential: false,
	limit: { duration: 60000, max: 120 },

	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			ref: 'GalleryPost',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		discovery: { type: 'string', enum: ['picks', 'day', 'week'] },
		kind: creationSchema.properties.kind,
		topic: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[^\\x00]+$' },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		sinceDate: { type: 'integer' },
		untilDate: { type: 'integer' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.galleryPostsRepository)
		private galleryPostsRepository: GalleryPostsRepository,

		private galleryPostEntityService: GalleryPostEntityService,
		private idService: IdService,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const query = this.queryService.makePaginationQuery(this.galleryPostsRepository.createQueryBuilder('post'), ps.sinceId, ps.untilId, ps.sinceDate, ps.untilDate)
				.innerJoinAndSelect('post.user', 'user');

			if (ps.topic) query.andWhere(`(post.creation ->> 'work' = :topic OR post.creation ->> 'character' = :topic)`, { topic: ps.topic });

			query.andWhere('user.isSuspended = FALSE AND user.isDeleted = FALSE');
			if (ps.kind) query.andWhere(`post.creation ->> 'kind' = :kind`, { kind: ps.kind });
			if (me) {
				this.queryService.generateBlockQueryForUsers(query, me);
				this.queryService.generateMutedUserQueryForUsers(query, me);
			}

			// Opt-in discovery only. Explicit browsing and chronology stay unchanged.
			if (ps.discovery) {
				if (!me) return [];
				const now = Date.now();
				const picks = ps.discovery === 'picks';
				const days = picks ? 14 : ps.discovery === 'day' ? 1 : 7;
				query.andWhere('post.id > :cutoff AND post.userId <> :viewer', { cutoff: this.idService.gen(now - days * 86400000), viewer: me.id })
					.andWhere('user.host IS NULL AND user.isExplorable AND NOT user.isLocked AND NOT user.isBot')
					.andWhere(`"user".verification ->> 'kind' IS DISTINCT FROM 'official'`)
					.andWhere(`NOT post.isSensitive AND post.creation ->> 'spoiler' = 'false'
						AND post.creation ->> 'rights' IN ('original', 'fan')
						AND post.creation ->> 'kind' IN ('art', 'photo', 'cos', 'comic')
						AND cardinality(post."fileIds") > 0
						AND NOT EXISTS (SELECT 1 FROM unnest(post."fileIds") AS attachment(id)
							LEFT JOIN drive_file f ON f.id = attachment.id
							WHERE f.id IS NULL OR f."isSensitive" OR f."userId" IS DISTINCT FROM post."userId"
							OR (f.type NOT LIKE 'image/%' AND f.type NOT LIKE 'video/%'))`);
				if (!picks) query.andWhere('post.likedCount > 0');
				// Bound a prolific author's share before applying the global candidate cap.
				const candidates = query.clone().select('post.id', 'id')
					.addSelect(`row_number() OVER (PARTITION BY post."userId" ORDER BY ${picks ? '' : 'post."likedCount" DESC, '}post.id DESC)`, 'position')
					.orderBy();
				const pool = await this.galleryPostsRepository.createQueryBuilder('post')
					.innerJoin('(' + candidates.getQuery() + ')', 'pool', 'pool.id = post.id AND pool.position <= 3')
					.setParameters(candidates.getParameters())
					.select(['post.id', 'post.userId', 'post.likedCount', 'post.creation', 'post.description'])
					.orderBy(picks ? 'post.id' : 'post.likedCount', 'DESC').addOrderBy('post.id', 'DESC').limit(120).getMany();
				const score = (row: typeof pool[number]): number => {
					if (!picks) return row.likedCount;
					const hours = (now - this.idService.parse(row.id).date.getTime()) / 3600000;
					const context = Number(!!row.creation?.work || new Set(row.description?.trim()).size >= 12);
					return (2 + context + Number(row.creation?.rights === 'original') + 1 / (1 + row.likedCount)) / (1 + hours / 72);
				};
				const authors = new Set<string>();
				const ids = pool.sort((a, b) => score(b) - score(a) || b.id.localeCompare(a.id)).filter(row => {
					if (authors.has(row.userId)) return false;
					authors.add(row.userId);
					return true;
				}).slice(0, Math.min(8, ps.limit)).map(row => row.id);
				if (!ids.length) return [];
				const posts = await query.andWhere('post.id IN (:...ids)', { ids })
					.orderBy('array_position(CAST(:rank AS varchar[]), post.id)', 'ASC').setParameter('rank', ids).getMany();
				return await this.galleryPostEntityService.packMany(posts, me);
			}

			const posts = await query.limit(ps.limit).getMany();

			return await this.galleryPostEntityService.packMany(posts, me);
		});
	}
}
