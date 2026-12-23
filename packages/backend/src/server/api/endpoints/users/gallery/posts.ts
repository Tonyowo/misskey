/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import type { GalleryPostsRepository } from '@/models/_.js';
import { QueryService } from '@/core/QueryService.js';
import { GalleryPostEntityService } from '@/core/entities/GalleryPostEntityService.js';
import { DI } from '@/di-symbols.js';
import { creationSchema } from '../../gallery/creation.js';

export const meta = {
	tags: ['users', 'gallery'],
	requireCredential: false,

	description: 'Show all gallery posts by the given user.',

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
		order: { type: 'string', enum: ['portfolio', 'showcase', 'series'] },
		kind: creationSchema.properties.kind,
		userId: { type: 'string', format: 'misskey:id' },
		excludeId: { type: 'string', format: 'misskey:id' },
		series: { type: 'string', minLength: 1, maxLength: 60, pattern: '^[^\\x00]+$' },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
		sinceId: { type: 'string', format: 'misskey:id' },
		untilId: { type: 'string', format: 'misskey:id' },
		sinceDate: { type: 'integer' },
		untilDate: { type: 'integer' },
	},
	required: ['userId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.galleryPostsRepository)
		private galleryPostsRepository: GalleryPostsRepository,

		private galleryPostEntityService: GalleryPostEntityService,
		private queryService: QueryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const builder = this.galleryPostsRepository.createQueryBuilder('post');
			const query = this.queryService.makePaginationQuery(builder, ps.order ? undefined : ps.sinceId, ps.order ? undefined : ps.untilId, ps.sinceDate, ps.untilDate)
				.andWhere('post.userId = :userId', { userId: ps.userId });

			query.innerJoinAndSelect('post.user', 'user');
			if (ps.excludeId) query.andWhere('post.id != :excludeId', { excludeId: ps.excludeId });
			if (ps.series) query.andWhere(`post.creation ->> 'series' = :series`, { series: ps.series });

			query.andWhere('user.isSuspended = FALSE AND user.isDeleted = FALSE');
			if (ps.kind) query.andWhere(`post.creation ->> 'kind' = :kind`, { kind: ps.kind });
			if (me) {
				this.queryService.generateBlockQueryForUsers(query, me);
			}

			// Use the same composite key for the directory and adjacent works. Keep the
			// default chronological API unchanged for subscriptions and older clients.
			if (ps.order) {
				const series = ps.order === 'series';
				if (series && !ps.series) return [];
				const rank = series
					? "COALESCE((post.creation ->> 'seriesOrder')::int, 10000)"
					: ps.order === 'showcase'
						? "CASE WHEN post.creation ->> 'showcase' = 'true' THEN 2 WHEN post.creation ->> 'pinned' = 'true' THEN 1 ELSE 0 END"
						: "CASE WHEN post.creation ->> 'pinned' = 'true' THEN 1 ELSE 0 END";
				for (const [key, id] of [['since', ps.sinceId], ['until', ps.untilId]] as const) {
					if (!id || id === '0') continue;
					const cursor = query.clone().select(rank, 'rank').andWhere('post.id = :cursor', { cursor: id });
					const row = await cursor.getRawOne<{ rank: number }>();
					if (!row) return [];
					query.andWhere(`(${rank}, post.id) ${key === 'since' ? '>' : '<'} (:${key}Rank, :${key}Cursor)`, {
						[key + 'Rank']: row.rank, [key + 'Cursor']: id,
					});
				}
				const direction = ps.sinceId ? 'ASC' : 'DESC';
				query.orderBy(rank, direction).addOrderBy('post.id', direction);
			}

			const posts = await query
				.limit(ps.limit)
				.getMany();

			return await this.galleryPostEntityService.packMany(posts, me);
		});
	}
}
